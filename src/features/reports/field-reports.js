// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { doc, setDoc } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';
import { auth } from '../../core/firebase-init.js';
import { getIsoValue } from '../subscriptions/renewal-trial.js';

// ===== البلاغ الميداني + مشاركة الموقع المباشر (وظيفتان منفصلتان) + علامات الفريق على الرادار =====
window._fieldReportBusy = false;
window._posWatch = null;
window._posRef = null;

window.setReportPriority = (p) => {
    const hid = document.getElementById('repPrioritySelect');
    if (hid) hid.value = p;
    const hi = document.getElementById('repPrioHigh');
    const no = document.getElementById('repPrioNormal');
    const on = (el, bg, bd) => { if (el) { el.style.background = bg; el.style.borderColor = bd; el.style.color = '#fff'; } };
    const off = (el) => { if (el) { el.style.background = 'rgba(255,255,255,0.05)'; el.style.borderColor = 'rgba(255,255,255,0.12)'; el.style.color = '#94a3b8'; } };
    if (p === 'high') { on(hi, 'rgba(220,38,38,0.85)', '#ef4444'); off(no); }
    else { off(hi); on(no, 'rgba(16,185,129,0.85)', '#10b981'); }
};

// هوية المرسِل: العضو → قائده، القائد → نفسه (وتصل لشركته عبر نطاقها)، المدير → MASTER
window._fieldIdentity = () => {
    const role = window.userRole;
    const parentKey = role === 'member' ? (window.activeParentKey || '') : (role === 'leader' ? window.activeKey : 'MASTER');
    const memberName = role === 'member' ? (window.myMemberName || 'عضو ميداني')
        : (role === 'leader' ? (window.myLeaderName || 'القائد') : 'الإدارة');
    return { role, parentKey, memberName };
};

// ---------- 1) البلاغ: إرسال مرة واحدة مع لقطة لموقعك الحالي ----------
window.sendFieldReport = async (opts = {}) => {
    if (window._fieldReportBusy) return;
    if (!auth.currentUser || !window.activeKey) { window.showNotif('⛔ سجّل الدخول أولاً', 'error'); return; }
    const { parentKey, memberName } = window._fieldIdentity();
    if (!parentKey) { window.showNotif('⛔ حسابك غير مرتبط بقائد، تواصل مع الإدارة.', 'error'); return; }

    // الزر العائم: تأكيد واحد لتفادي الضغط بالخطأ، ثم يبدأ بلاغاً عاجلاً + مشاركة الموقع
    if (opts.quick && !opts.confirmed) {
        window.showConfirm('🚨 بلاغ ميداني', 'سيُرسل بلاغ عاجل بموقعك الآن لقائدك المسؤول، وتبدأ مشاركة موقعك المباشر. هل تريد المتابعة؟',
            () => window.sendFieldReport({ quick: true, confirmed: true }));
        return;
    }

    window._fieldReportBusy = true;
    const btn = document.getElementById('btnLiveReport');
    if (btn) { btn.disabled = true; btn.innerHTML = '⏳ جاري تحديد الموقع والإرسال...'; }
    const restore = (ms) => setTimeout(() => {
        window._fieldReportBusy = false;
        if (btn) { btn.disabled = false; btn.innerHTML = '🚨 إرسال البلاغ'; }
    }, ms);

    try {
        const priority = opts.quick ? 'high' : (document.getElementById('repPrioritySelect')?.value || 'high');
        const notes = document.getElementById('repNotes')?.value?.trim() || '';
        const mat = window.activeMaterial;
        const materialName = mat ? (mat.name || mat.NAME || 'غير محددة') : 'غير محددة';
        const un = mat ? (mat.un || mat.UN || '—') : '—';

        const pos = navigator.geolocation
            ? await new Promise(res => navigator.geolocation.getCurrentPosition(res, () => res(null), { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }))
            : null;
        const c = pos ? { lat: pos.coords.latitude, lng: pos.coords.longitude } : null;

        const now = Date.now();
        const ref = doc(db, 'artifacts', appId, 'public', 'data', 'reports', `${window.activeKey}_${now}`);
        await setDoc(ref, {
            type: 'emergency', status: 'new', priority, notes, materialName, un, memberName,
            memberKey: window.activeKey, parentKey,
            coords: c, location: c ? { ...c, acc: pos.coords.accuracy } : null,
            startedAt: now, timestamp: now
        });

        const last = document.getElementById('fieldReportLast');
        if (last) last.textContent = 'آخر بلاغ أُرسل: ' + new Date(now).toLocaleTimeString('ar-SA') + ' ✓' + (c ? '' : ' (بدون موقع)');
        const notesEl = document.getElementById('repNotes'); if (notesEl) notesEl.value = '';
        if (btn) btn.innerHTML = '✅ تم إرسال البلاغ';
        setTimeout(() => window.closeFieldReportModal?.(), 1500);
        window.showNotif(c ? '🚨 تم إرسال البلاغ مع موقعك لقائدك' : '⚠️ أُرسل البلاغ بدون موقع — فعّل GPS ثم أعد الإرسال', c ? 'success' : 'error');
        if (navigator.vibrate) navigator.vibrate([80, 40, 80]);
        if (opts.quick && window._posWatch == null) window._startLocationShare(true);
        restore(3000);
    } catch (e) {
        console.error('field report failed:', e);
        window.showNotif('❌ تعذّر إرسال البلاغ، تحقق من الاتصال وأعد المحاولة', 'error');
        restore(0);
    }
};

// ---------- 2) مشاركة الموقع المباشر: تشغيل/إيقاف مستقل عن البلاغ ----------
window._locShareUI = (active) => {
    const btn = document.getElementById('btnLocShare');
    const chip = document.getElementById('locShareStatus');
    if (btn) {
        btn.textContent = active ? '⏹ إيقاف' : '▶ تشغيل';
        btn.style.background = active ? 'linear-gradient(135deg,#475569,#334155)' : 'linear-gradient(135deg,#0891b2,#0e7490)';
        btn.style.borderBottomColor = active ? '#1e293b' : '#164e63';
    }
    if (chip) {
        chip.textContent = active ? '🟢 نشطة' : '⚪ متوقفة';
        chip.style.background = active ? 'rgba(16,185,129,0.18)' : 'rgba(148,163,184,0.15)';
        chip.style.color = active ? '#34d399' : '#94a3b8';
    }
};

window._startLocationShare = (silent) => {
    if (window._posWatch != null) return;
    if (!auth.currentUser || !window.activeKey) { window.showNotif('⛔ سجّل الدخول أولاً', 'error'); return; }
    const { parentKey, memberName } = window._fieldIdentity();
    if (!parentKey) { window.showNotif('⛔ حسابك غير مرتبط بقائد، تواصل مع الإدارة.', 'error'); return; }
    if (!navigator.geolocation) { window.showNotif('⚠️ جهازك لا يدعم تحديد الموقع', 'error'); return; }

    const ref = doc(db, 'artifacts', appId, 'public', 'data', 'reports', `${window.activeKey}_pos`);
    window._posRef = ref;
    let last = 0, first = true;
    window._posWatch = navigator.geolocation.watchPosition(async (pos) => {
        const t = Date.now();
        if (t - last < 10000) return;          // تحديث واحد كل 10 ثوانٍ كحد أقصى
        last = t;
        try {
            await setDoc(ref, {
                type: 'position', status: 'sharing', priority: 'normal', memberName,
                memberKey: window.activeKey, parentKey,
                coords: { lat: pos.coords.latitude, lng: pos.coords.longitude }, acc: pos.coords.accuracy, timestamp: t
            }, { merge: true });
            if (first) { first = false; if (!silent) window.showNotif('📍 بدأت مشاركة موقعك مع قائدك', 'success'); }
        } catch (e) { console.warn('position update failed'); }
    }, (err) => {
        if (err && err.code === 1) {
            window.showNotif('⛔ لم تسمح بتحديد الموقع — فعّله من إعدادات المتصفح ثم أعد التشغيل', 'error');
            window._stopLocationShare(true);
        } else {
            window.showNotif('⚠️ تعذّر الحصول على الموقع حالياً', 'error');
        }
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
    window._locShareUI(true);
};

window._stopLocationShare = async (silent) => {
    if (window._posWatch != null) { try { navigator.geolocation.clearWatch(window._posWatch); } catch (e) {} }
    window._posWatch = null;
    const ref = window._posRef;
    window._posRef = null;
    window._locShareUI(false);
    try { if (ref) await setDoc(ref, { status: 'ended', endedAt: Date.now() }, { merge: true }); } catch (e) {}
    if (!silent) window.showNotif('تم إيقاف مشاركة الموقع', 'info');
};

window.toggleLocationShare = () => (window._posWatch != null ? window._stopLocationShare() : window._startLocationShare());

// توافق مع أي استدعاء قديم
window.sendLiveReport = (...a) => window.sendFieldReport(...a);

// ===== الشريط الجانبي: حالة زر بث الموقع + نافذة البلاغ + مشاركة واتساب + الصلاحيات =====
window._locShareUI = (active) => {
    const btn = document.getElementById('sideBtnLoc');
    if (!btn) return;
    btn.classList.toggle('loc-active', !!active);
    const ic = btn.querySelector('.sb-ic'), lb = btn.querySelector('.sb-lb');
    if (ic) ic.textContent = active ? '⏹' : '📍';
    if (lb) lb.textContent = active ? 'إيقاف البث' : 'بث موقعي';
    btn.title = active ? 'إيقاف بث موقعي' : 'بث موقعي';
};

// الشريط الجانبي يظهر فقط داخل نظام الاستجابة وعند عرض مادة، ويختفي مع أي نافذة أخرى
window.syncSideNav = () => {
    const nav = document.getElementById('sideQuickNav');
    if (!nav) return;
    const erg = document.getElementById('winERG');
    const rv = document.getElementById('resView');
    const show = !!(erg && !erg.classList.contains('hidden') && rv && !rv.classList.contains('hidden'));
    nav.classList.toggle('hidden', !show);
};
(function () {
    const obs = new MutationObserver(() => window.syncSideNav());
    const hook = () => {
        document.querySelectorAll('.app-window, #resView').forEach(el => obs.observe(el, { attributes: true, attributeFilter: ['class'] }));
        window.syncSideNav();
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook); else hook();
})();

window.applySideFeatures = () => {
    const map = { sideBtnLoc: 'locShare', sideBtnReport: 'fieldReport', sideBtnPdf: 'pdfExport', sideBtnWa: 'waShare', sideBtnVoice: 'voiceBrief' };
    Object.entries(map).forEach(([id, key]) => {
        const el = document.getElementById(id);
        if (el) el.style.display = window.sideFeatureOn(key) ? '' : 'none';
    });
    window._locShareUI(window._posWatch != null);
};

window.openFieldReportModal = () => {
    if (!window.sideFeatureOn('fieldReport')) { window.showNotif('🔒 هذه الميزة غير متاحة لحسابك. تواصل مع الإدارة.', 'error'); return; }
    const m = document.getElementById('fieldReportModal');
    if (!m) return;
    window.setReportPriority('high');
    const mat = window.activeMaterial;
    const t = document.getElementById('fieldReportMatName');
    if (t) t.textContent = mat ? `🧪 ${mat.name || mat.NAME || ''} — UN ${mat.un || mat.UN || ''}` : '';
    m.classList.remove('hidden'); m.classList.add('flex');
};
window.closeFieldReportModal = () => {
    const m = document.getElementById('fieldReportModal');
    if (m) { m.classList.add('hidden'); m.classList.remove('flex'); }
};

window.shareMaterialWhatsApp = () => {
    if (!window.sideFeatureOn('waShare')) { window.showNotif('🔒 هذه الميزة غير متاحة لحسابك. تواصل مع الإدارة.', 'error'); return; }
    const m = window.activeMaterial;
    if (!m) { window.showNotif('اختر مادة أولاً', 'error'); return; }
    const txt = (id) => (document.getElementById(id)?.textContent || '').trim();
    const list = (a) => (Array.isArray(a) ? a : (typeof a === 'string' ? a.split('\n') : [])).map(x => String(x).trim()).filter(Boolean);
    const hz = list(m.hazards).slice(0, 3).map(x => '• ' + x).join('\n');
    const who = window._fieldIdentity ? window._fieldIdentity().memberName : '';
    const msg = [
        '☣️ *ERG SYSTEM — بيانات مادة خطرة*',
        '━━━━━━━━━━━━━━━━',
        `🧪 *المادة:* ${m.name || m.Name || '--'}`,
        `🔢 *UN:* ${m.un || m.UN || '--'}${m.formula ? '   🧬 ' + m.formula : ''}`,
        `⚠️ *التصنيف:* ${m.class || '--'}`,
        `📖 *دليل الاستجابة:* GUIDE ${m.guide || m.Guide || '--'}`,
        `🚧 *مسافة العزل:* أولية ${txt('iso_initial') || '--'} | نهاراً ${txt('iso_day') || '--'} | ليلاً ${txt('iso_night') || '--'}`,
        hz ? `☠️ *المخاطر:*\n${hz}` : '',
        m.extinguishingAgent ? `🧯 *الإطفاء:* ${m.extinguishingAgent}` : '',
        m.ppe ? `🦺 *الوقاية:* ${m.ppe}` : '',
        who ? `👤 *المُرسِل:* ${who}` : '',
        `🕐 ${new Date().toLocaleString('ar-SA')}`
    ].filter(Boolean).join('\n');
    window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank');
};

// ---------- 3) علامات أعضاء الفريق المباشرة على الرادار ----------
window.refreshPositionMarkers = () => {
    if (typeof map === 'undefined' || !map) return;
    if (window._posLayer) map.removeLayer(window._posLayer);
    window._posLayer = L.layerGroup();
    const now = Date.now();
    (window.livePositions || []).forEach(p => {
        if (p.status === 'ended' || !p.coords || !p.coords.lat) return;
        if (now - (p.timestamp || 0) > 5 * 60 * 1000) return;    // توقف البث منذ أكثر من 5 دقائق
        const icon = L.divIcon({
            className: '',
            html: '<div style="width:16px;height:16px;border-radius:50%;background:#22d3ee;border:3px solid #fff;box-shadow:0 0 0 6px rgba(34,211,238,0.25),0 0 14px rgba(34,211,238,0.8);"></div>',
            iconSize: [16, 16], iconAnchor: [8, 8]
        });
        L.marker([p.coords.lat, p.coords.lng], { icon })
            .bindTooltip(esc(p.memberName), { permanent: true, direction: 'top', offset: [0, -10] })
            .bindPopup(`<div dir="rtl" style="text-align:right"><b>${esc(p.memberName)}</b><br>آخر تحديث: ${new Date(p.timestamp).toLocaleTimeString('ar-SA')}</div>`)
            .addTo(window._posLayer);
    });
    window._posLayer.addTo(map);
    window._mapMarkers = [...(window.markersLayer ? window.markersLayer.getLayers() : []), ...window._posLayer.getLayers()];
    const cnt = document.getElementById('mapMembersCount');
    if (cnt) cnt.textContent = window._posLayer.getLayers().length + ' عضو على الخريطة';
    if (!window._mapCentered && window._posLayer.getLayers().length) {
        map.fitBounds(L.featureGroup(window._posLayer.getLayers()).getBounds().pad(0.3), { maxZoom: 15 });
        window._mapCentered = true;
    }
};







window.activeTrackingId = null; // متغير لحفظ حالة التتبع

window._oldSendLiveReport = async () => {
    if(!window.activeMaterial || !auth.currentUser) return;
    
    const btn = document.getElementById('btnLiveReport'); // يجب إعطاء الزر هذا الـ ID

    // إذا كان البث يعمل بالفعل، نوقفه
    if (window.activeTrackingId) {
        navigator.geolocation.clearWatch(window.activeTrackingId);
        window.activeTrackingId = null;
        if(btn) {
            btn.innerHTML = "📡 بث GPS";
            btn.classList.replace('bg-rose-600', 'bg-emerald-600');
            btn.classList.replace('border-rose-900', 'border-emerald-900');
        }
        window.showNotif("تم إيقاف البث الحي للموقع", "info");
        return;
    }

    // بدء البث الحي
    window.showNotif("جاري فتح قناة تتبع مستمرة مع الأقمار الصناعية...", "info");
    if(btn) {
        btn.innerHTML = "🛑 إيقاف البث الحي";
        btn.classList.replace('bg-emerald-600', 'bg-rose-600');
        btn.classList.replace('border-emerald-900', 'border-rose-900');
    }

    window.activeTrackingId = navigator.geolocation.watchPosition(async (pos) => {
const report = {
            materialName: window.activeMaterial.name,
            un: window.activeMaterial.un,
            timestamp: Date.now(),
            coords: { lat: pos.coords.latitude, lng: pos.coords.longitude },
            memberName: window.myMemberName || "عضو ميداني",
            parentKey: window.activeSubKey || "MASTER",
            priority: document.getElementById('repPrioritySelect')?.value || "high",
            notes: document.getElementById('repNotes')?.value?.trim() || "",
            status: "active"
        };


        try {
            // نستخدم setDoc مع معرف ثابت (ID) لكل عضو لكي لا تمتلئ السحابة بملايين البلاغات
            // بل يتم تحديث موقع العضو نفسه باستمرار على الخريطة
            const reportId = `${window.activeKey}_live`; 
            await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'reports', reportId), report);
            
            if (navigator.vibrate) navigator.vibrate(50); // نبضة خفيفة للهاتف لتأكيد الإرسال
        } catch(e) { console.error("Tracking update failed"); }
    }, (error) => {
        window.showNotif("فقدان إشارة الـ GPS! تأكد من التفعيل.", "error");
        if(btn) btn.click(); // إيقاف الزر برمجياً
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 5000 });
};





// دالة العودة للأعلى داخل نافذة المنظومة
window.scrollToWinTop = () => {
    const ergWin = document.getElementById('winERG');
    if (ergWin) {
        ergWin.scrollTo({ top: 0, behavior: 'smooth' });
    }
};



window.speakTactic = () => {
    const m = window.activeMaterial;
    if (!m) return window.showNotif("يرجى اختيار مادة أولاً", "error");

    window.speechSynthesis.cancel();

    // تجهيز النصوص مع إضافة فواصل زمنية (عن طريق النقطة والمسافة)
    const hazards = Array.isArray(m.hazards) ? m.hazards.join(". و ") : (m.hazards || "غير محددة");
    const fire = Array.isArray(m.fire) ? m.fire.join(". و ") : (m.fire || "راجع الدليل");
    const spill = Array.isArray(m.spill) ? m.spill.join(". و ") : (m.spill || "راجع الدليل");
    const usage = Array.isArray(m.uses) ? m.uses.slice(0, 4).join(". و ") : (m.Usage || "غير مسجلة");

    // بناء النص التكتيكي مع "وقفات" واضحة بين الأقسام
    const speechText = `
        تقرير الاستجابة الطارئة. 
        المادة. هي. ${m.name || m.Name}. 
        رقم الأمم المتحدة. هو. ${m.un || m.UN}. 
     
   
        القسم السادس. وقاية الفريق والمعدات. 
        يجب ارتداء. ${m.ppe || 'وقاية كاملة'}.
                القسم الخامس. بروتوكول الاستخدام الفني. 
        النقاط هي. ${usage}. 
 
        القسم الثاني. المخاطر الصحية والجسدية. 
        المخاطر هي. ${hazards}. 
        
        القسم الثالث. إجراءات مكافحة الحريق. 
        الإجراءات هي. ${fire}. 
        
        القسم الرابع. التعامل مع الانسكاب والتسرب. 
        الإجراءات هي. ${spill}. 

        القسم الأول. مسافات العزل. 
        مسافة العزل الأولي المطلوبة هي. ${getIsoValue(m.isolation?.initial)}. 
             
        
        تم الانتهاء من قراءة التقرير بالكامل.
    `; 

    const utterance = new SpeechSynthesisUtterance(speechText);
    utterance.lang = 'ar-SA'; // لغة عربية - السعودية
    utterance.rate = 0.8;      // سرعة واضحة
    utterance.pitch = 1;

    // محاولة اختيار أفضل صوت عربي متاح في الجهاز
    const voices = window.speechSynthesis.getVoices();
    const arabicVoice = voices.find(v => v.lang.startsWith('ar'));
    if (arabicVoice) utterance.voice = arabicVoice;

    window.speechSynthesis.speak(utterance);
    window.showNotif("جاري تفعيل الموجز الصوتي العربي...", "info");
};

// حل مشكلة تأخر تحميل الأصوات في متصفح Chrome
if (window.speechSynthesis.onvoiceschanged !== undefined) {
    window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
}






// --- محرك مزامنة البيانات الميدانية ---
