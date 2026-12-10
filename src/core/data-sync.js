// ES module — يعتمد على firebase-sdk.js، ويكشف ما تحتاجه الملفات الأخرى عبر window (انظر README).
import { collection, onSnapshot, doc, query, getDocs, where } from './firebase-sdk.js';
import { appId } from './firebase.js';
import { auth } from './firebase-init.js';

const _rawOnSnapshot = onSnapshot;
async function startDataSync() {
    (window._syncUnsubs || []).forEach(u => { try { u(); } catch (e) {} });
    window._syncUnsubs = [];
    const onSnapshot = (...args) => { const u = _rawOnSnapshot(...args); window._syncUnsubs.push(u); return u; };
    if (!auth.currentUser) return;

    // إظهار مؤشر التحميل
    const showLoader = (msg) => {
        const el = document.getElementById('syncLoader');
        if (el) {
            el.textContent = msg;
            el.classList.remove('hidden');
        }
    };
    const hideLoader = () => {
        const el = document.getElementById('syncLoader');
        if (el) el.classList.add('hidden');
    };

    showLoader("⚙️ جاري مزامنة سجل المواد...");
       window.renderSkeletonCards('reportFeedCont', 4);
    window.renderSkeletonCards('archiveLog', 4);

    // تحميل فوري من الذاكرة المحلية ليعمل التطبيق قبل وصول السحابة
    window.ergIdbGet('materials').then(a => { if (Array.isArray(a) && a.length && !(window.appData && window.appData.length)) { window.appData = a; hideLoader(); const c = document.getElementById('dataCount'); if (c) c.textContent = `${a.length} سجل (من الذاكرة المحلية)`; } });

    // 1. مزامنة سجل المواد الموحد
    onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'erg_full_registry'), (snapshot) => {
        window.appData = snapshot.docs.map(d => {
            const data = d.data();
            return {
                ...data,
                un: data.un || data.UN,
                name: data.name || data.Name,
                guide: data.guide || data.Guide,
                isolation: data.isolation || data.Isolation || {}
            };
        });
        
        const countEl = document.getElementById('dataCount');
        if (countEl) countEl.textContent = `${window.appData.length} سجل مفعّل ميدانياً`;
        
hideLoader();


        if(window.activeMaterial) {
            const updated = window.appData.find(m => m.un === window.activeMaterial.un);
            if(updated) {
                window.activeMaterial = updated;
                window.renderMaterialUI(updated);
            }
        }
    }, (err) => { console.error('registry sync error:', err); hideLoader(); window.showNotif('⚠️ تعذّرت مزامنة سجل المواد، يعمل التطبيق بالنسخة المحلية', 'error'); window.loadLocalCache?.(); });

    // 2. مزامنة بروتوكولات الأدلة (الـ 4 نقاط الأساسية)
    onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'erg_guides'), (snapshot) => {
        snapshot.docs.forEach(d => {
            const g = d.data();
            window.guideData[d.id] = {
                ...g,
                Usage: g.Usage || g.uses || g.uses_ar,
                Hazards: g.Hazards || (g.hazards ? g.hazards.health : null) || g.hazards_ar,
                Spill: g.Spill || (g.response ? g.response.spill : null) || g.spill_ar,
                Fire: g.Fire || (g.response ? g.response.fire : null) || g.fire_ar
            };
        });
        if(window.activeMaterial) window.renderMaterialUI(window.activeMaterial);
    });



// دالة تجيب كل مفاتيح القادة التابعين لنفس الشركة (لو كان المستخدم مالك شركة)
window.getMyScopeKeys = async () => {
    if (window.userRole !== 'leader') return [window.activeKey];
    if (!window.isCompanyOwner || !window.myCompanyId) return [window.activeKey];
    try {
        const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'subscribers'), where('companyId', '==', window.myCompanyId));
        const snap = await getDocs(q);
        const keys = snap.docs.map(d => d.id);
        return keys.length > 0 ? keys : [window.activeKey];
    } catch(e) { return [window.activeKey]; }
};

// إعادة ربط مستمعي الأعضاء والبلاغات بنطاق الشركة الحالي
// (يلتقط القادة الجدد، ويتجاوز حد 30 عنصراً في استعلام in بتقسيمه)
window.refreshCompanyScope = async () => {
    if (window.userRole !== 'leader' || window.isCompanyOwner !== true) return;
    const keys = await window.getMyScopeKeys();
    window._myScopeKeys = keys;
    try { window._teamUnsub?.(); window._reportsUnsub?.(); } catch (e) {}
    (window._teamUnsubs || []).forEach(u => { try { u(); } catch (e) {} });
    (window._reportsUnsubs || []).forEach(u => { try { u(); } catch (e) {} });
    const chunks = [];
    for (let i = 0; i < keys.length; i += 30) chunks.push(keys.slice(i, i + 30));
    const start = (coll, handler) => {
        if (!handler) return [];
        const ch = coll === 'reports' ? keys.map(k => [k]) : chunks;
        const parts = ch.map(() => []);
        return ch.map((chunk, idx) => onSnapshot(
        query(collection(db, 'artifacts', appId, 'public', 'data', coll), ...(coll === 'team_keys' ? [where('nsId', '==', window.myCompanyId), where('parentKey', 'in', chunk)] : [where('parentKey', '==', chunk[0])])),
            (snap) => {
                parts[idx] = snap.docs;
                handler({ docs: parts.flat(), docChanges: () => snap.docChanges() });
            },
            (err) => console.warn('scope listener error:', coll, err)
        ));
    };
    window._teamUnsubs = start('team_keys', window._teamHandler);
    window._reportsUnsubs = start('reports', window._reportsHandler);
};

// مراقبة قادة الشركة لحظياً: أي قائد يُضاف أو يُحذف (من المدير أو من المالك) يُحدَّث نطاق الفريق والبلاغات فوراً
window.watchCompanyLeaders = () => {
    if (window.userRole !== 'leader' || window.isCompanyOwner !== true || !window.myCompanyId) return;
    try { window._companyWatchUnsub?.(); } catch (e) {}
    window._companyWatchUnsub = onSnapshot(
        query(collection(db, 'artifacts', appId, 'public', 'data', 'subscribers'), where('companyId', '==', window.myCompanyId)),
        (snap) => {
            const ids = snap.docs.map(d => d.id).sort().join('|');
            const current = [...(window._myScopeKeys || [])].sort().join('|');
            if (ids && ids !== current) window.refreshCompanyScope?.();
        },
        (err) => console.warn('company watch error:', err)
    );
};

// 3. مزامنة البلاغات الميدانية الحية (نسخة الإنذار الذكي المفلتر)
window._myScopeKeys = await window.getMyScopeKeys();
const reportsListenerRef = collection(db, 'artifacts', appId, 'public', 'data', 'reports');
const reportsListenerQuery = (window.userRole === 'master')
    ? query(reportsListenerRef)
    : query(reportsListenerRef, where("parentKey", "==", window.activeKey));
window._reportsUnsub = onSnapshot(reportsListenerQuery, window._reportsHandler = (snapshot) => {
    
    snapshot.docChanges().forEach((change) => {
        if (change.type === "added") {
            const data = change.doc.data();
            
            // --- التعديل الجوهري: التحقق من التبعية ---
            // القائد لا يسمع الإنذار إلا إذا كان العضو يتبع له (parentKey)
            // المدير (Master) يسمع كافة الإنذارات
            const shouldAlert = ((window.userRole === 'master') || (window._myScopeKeys || [window.activeKey]).includes(data.parentKey)) && window.featOn('liveAlerts');
            
            if (shouldAlert && data.priority === "high" && (Date.now() - data.timestamp) < 10000) {
                         window.playAlertSiren();
    window.showNotif(`🚨 إشارة عاجلة من: ${data.memberName}`, "info");
window.sendPushNotif(
    'إشارة عاجلة!',
    `${data.memberName} — المادة: ${data.materialName || '--'}`,
    '🚨'
);

                
                // إيقاف الإنذار آلياً بعد 10 ثوانٍ
                setTimeout(() => { 
                    /* الصفارة تتوقف تلقائياً بعد 3 ثوانٍ */
                }, 10000); 
            }
        }
    });

    // تحديث السجل المرئي مع فلترة البلاغات حسب الصلاحية
const filteredReports = window.userRole === 'master' 
        ? snapshot.docs.map(d => d.data()) 
        : snapshot.docs.map(d => d.data()).filter(r => 
            (window._myScopeKeys || [window.activeKey]).includes(r.parentKey) || 
            window.teamMembers.some(m => (window._myScopeKeys || [window.activeKey]).includes(m.parentKey) && m.id === r.parentKey)
          );



    window.livePositions = filteredReports.filter(r => r.type === 'position');
    window.allReports = filteredReports.filter(r => r.type !== 'position').sort((a, b) => b.timestamp - a.timestamp);
    window.saveLocalCache?.();
    window.filterReports();

    // تحديث عداد البلاغات على الأيقونة
    const badge = document.getElementById('reportsBadge');
    if (badge) {
        const count = window.allReports.length;
        if (count > 0) {
            badge.textContent = count > 99 ? '99+' : count;
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
        }
    }

    if (window.refreshMapMarkers) window.refreshMapMarkers();
    if (window.renderArchive) window.renderArchive();

});




    // 4. مزامنة أعضاء الفريق (حسب الرتبة)
    const teamRef = collection(db, 'artifacts', appId, 'public', 'data', 'team_keys');
        const teamQuery = (window.userRole === 'leader' || window.userRole === 'sub')
        ? ((window.isCompanyOwner === true && window.myCompanyId)
            ? query(teamRef, where("nsId", "==", window.myCompanyId))
            : query(teamRef, where("parentKey", "in", (window._myScopeKeys || [window.activeKey]).slice(0, 30))))
        : teamRef;

    window._teamUnsub = onSnapshot(teamQuery, window._teamHandler = (snapshot) => {
        window.teamMembers = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        if (window.renderTeamTable) window.renderTeamTable();
        if (window.renderTeamExecStats) window.renderTeamExecStats();
        if (window.renderLeaderSidebar) window.renderLeaderSidebar();
    });

    // شركة فيها أكثر من 30 قائداً: ربط المستمعين على دفعات
    if (window.isCompanyOwner === true) window.refreshCompanyScope?.();
    window.watchCompanyLeaders?.(); // تحديث لحظي عند إضافة/حذف قادة الشركة

    // 5. مزامنة المشتركين (للمدير فقط)
    if(window.userRole === 'master') {
        onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'subscribers'), (snapshot) => { 
            window.subscribers = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
            if (window.renderSubTable) window.renderSubTable();
        });
        onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'companies'), (snapshot) => {
            window.companiesRaw = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
            if (window.renderSubTable) window.renderSubTable();
        });
    }


// 6. مزامنة الطلبات المعلقة مع إشعار فوري للمدير
if(window.userRole === 'master') {
    let isFirstPendingLoad = true;
    onSnapshot(
        collection(db, 'artifacts', appId, 'public', 'data', 'pending_requests'),
        (snapshot) => {
            const pending = snapshot.docs
                .map(d => ({ id: d.id, ...d.data() }))
                .filter(r => r.status === 'Pending Payment Verification');

            // تحديث badge أيقونة المالية
            const financeBtn = document.getElementById('app_finance');
            if (financeBtn && pending.length > 0) {
                let badge = financeBtn.querySelector('.finance-badge');
                if (!badge) {
                    badge = document.createElement('span');
                    badge.className = 'finance-badge absolute -top-2 -right-2 w-6 h-6 bg-amber-500 text-black text-[10px] font-black rounded-full flex items-center justify-center shadow-lg border-2 border-black animate-pulse z-10';
                    financeBtn.style.position = 'relative';
                    financeBtn.appendChild(badge);
                }
                badge.textContent = pending.length;
                badge.style.display = 'flex';
            } else {
                const badge = document.getElementById('app_finance')?.querySelector('.finance-badge');
                if (badge) badge.style.display = 'none';
            }

            // إشعار فوري عند وصول طلب جديد (ليس عند التحميل الأول)
            if (!isFirstPendingLoad) {
                snapshot.docChanges().forEach(change => {
                    if (change.type === 'added') {
                        const r = change.doc.data();
                        if (r.status === 'Pending Payment Verification') {
                            // إشعار داخل التطبيق
                            window.showNotif(`🔔 طلب اشتراك جديد من: ${r.name}`, 'info');

                            // صوت تنبيه
                            try {
                                const ctx = new AudioContext();
                                const osc = ctx.createOscillator();
                                const gain = ctx.createGain();
                                osc.connect(gain);
                                gain.connect(ctx.destination);
                                osc.frequency.setValueAtTime(880, ctx.currentTime);
                                osc.frequency.setValueAtTime(660, ctx.currentTime + 0.1);
                                gain.gain.setValueAtTime(0.3, ctx.currentTime);
                                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
                                osc.start(ctx.currentTime);
                                osc.stop(ctx.currentTime + 0.4);
                            } catch(e) {}

                            // تحديث اللوحة تلقائياً
                            window.openWin('winFinance');
            setTimeout(() => { window.financeTab('pending'); window.loadFinanceStats(); }, 300);
                        }
                    }
                });
            }
            isFirstPendingLoad = false;
        }
    );
}

}
window.startDataSync = startDataSync;




// --- إدارة البحث والخرائط والأدلة ---
window.clearSearch = () => { 
    document.getElementById('sInput').value = ''; 
    ['drop', 'resView', 'sideQuickNav'].forEach(id => document.getElementById(id)?.classList.add('hidden'));
    window.activeMaterial = null; 
};

window.setSearchMode = (m) => {
    window.searchMode = m;
    const labels = {
        'un': '🔢 ابحث برقم UN...',
        'name': '🔤 ابحث باسم المادة...',
        'class': '⚠️ ابحث بتصنيف الخطر...',
        'cas': '🧪 ابحث برقم CAS...'
    };
    const input = document.getElementById('sInput');
    if (input) {
        input.placeholder = labels[m] || 'ابحث...';
        input.focus();
    }
    window.showNotif(`وضع البحث: ${labels[m] || m}`, "info");
};


window.viewGuide = () => {
    if (!window.activeMaterial) return;
    const m = window.activeMaterial;
    const g = window.guideData ? (window.guideData[m.guide || m.Guide] || {}) : {};

    // دعم الصيغتين: الحقول الجديدة (lowercase) والقديمة (Capitalized)
    const hazardsText = g.hazards || g.Hazards || "راجع الدليل العام";

    // حقل emergency الجديد يحتوي على الحريق والتسرب معاً مفصولين بـ |
    let fireText  = g.Fire || "إخلاء المنطقة فوراً";
    let spillText = g.spill || g.Spill || "احتواء المادة فوراً";

    if (g.emergency) {
        const parts = g.emergency.split('|').map(s => s.trim());
        const firePart  = parts.find(p => p.includes('مكافحة الحريق') || p.includes('الحريق'));
        if (firePart) fireText = firePart.replace(/^مكافحة الحريق\s*:?\s*/, '');
        else if (!g.spill && !g.Spill) fireText = g.emergency;
    }


    const ppeText      = g.ppe || "";
    const firstaidText = g.firstaid || "";

    document.getElementById('gTitle').textContent = `دليل الاستجابة رقم ${m.guide || m.Guide}`;
    document.getElementById('gBody').innerHTML = `
        <div class="space-y-8 text-right" style="direction:rtl">
            <div class="p-6 bg-orange-600/10 border-r-8 border-orange-600 rounded-3xl">
                <h4 class="text-orange-500 font-black text-2xl mb-3 underline">المخاطر المحتملة</h4>
                <p class="text-white text-xl leading-relaxed font-bold">${hazardsText}</p>
            </div>
            <div class="p-6 bg-red-600/10 border-r-8 border-red-600 rounded-3xl">
                <h4 class="text-red-500 font-black text-2xl mb-3 underline">إجراءات مكافحة الحريق</h4>
                <p class="text-white text-xl leading-relaxed font-bold">${fireText}</p>
            </div>
            <div class="p-6 bg-blue-600/10 border-r-8 border-blue-600 rounded-3xl">
                <h4 class="text-blue-500 font-black text-2xl mb-3 underline">إجراءات التسرب والانسكاب</h4>
                <p class="text-white text-xl leading-relaxed font-bold">${spillText}</p>
            </div>
            ${ppeText ? `
            <div class="p-6 bg-purple-600/10 border-r-8 border-purple-600 rounded-3xl">
                <h4 class="text-purple-500 font-black text-2xl mb-3 underline">معدات الحماية الشخصية (PPE)</h4>
                <p class="text-white text-xl leading-relaxed font-bold">${ppeText}</p>
            </div>` : ''}
            ${firstaidText ? `
            <div class="p-6 bg-emerald-600/10 border-r-8 border-emerald-600 rounded-3xl">
                <h4 class="text-emerald-500 font-black text-2xl mb-3 underline">الإسعافات الأولية</h4>
                <p class="text-white text-xl leading-relaxed font-bold">${firstaidText}</p>
            </div>` : ''}
        </div>`;
    window.openWin('winGuide');
};

export { startDataSync };
