// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, doc, setDoc, getDoc, addDoc, getDocs, writeBatch } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';
import { generateRandomTOTPSecret, hashInput, auth, calcPrice } from '../../core/firebase-init.js';

// ===== المدير: التدرّج شركات ← قادة ← أعضاء =====
window._teamCompanyId = null;
window._teamCompanyName = '';

window.renderTeamCompanyGrid = () => {
    const box = document.getElementById('teamCompanyGrid');
    if (!box) return;
    const q = (document.getElementById('teamCompanySearch')?.value || '').trim().toLowerCase();
    const subs = window.subscribers || [];
    const members = window.teamMembers || [];
    const leaderToCompany = {};
    const companies = {};
    subs.forEach(s => {
        const cId = s.companyId || s.id;
        if (!companies[cId]) companies[cId] = { id: cId, name: s.companyName || s.ownerName || cId, leaders: 0, members: 0 };
        if (s.isCompanyOwner === true && (s.companyName || s.ownerName)) companies[cId].name = s.companyName || s.ownerName;
        companies[cId].leaders++;
        leaderToCompany[s.id] = cId;
    });
    members.forEach(m => {
        const cId = leaderToCompany[m.parentKey];
        if (cId && companies[cId]) companies[cId].members++;
    });
    let list = Object.values(companies).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
    const total = list.length;
    if (q) list = list.filter(c => String(c.name).toLowerCase().includes(q));
    const cnt = document.getElementById('teamCompanyCount');
    if (cnt) cnt.textContent = (q ? list.length + ' / ' : '') + total + ' شركة';
        if (list.length === 0) {
        box.innerHTML = '<div class="tm-none" style="grid-column:1/-1">لا توجد شركات</div>';
        return;
    }
    box.innerHTML = list.map(c => {
        const initial = String(c.name || '؟').trim().charAt(0).toUpperCase();
        return `
        <button type="button" class="tm-co" onclick="window.selectTeamCompany('${c.id}')">
            <span class="tm-co-av">${esc(initial)}</span>
            <span class="tm-co-name">${esc(c.name)}</span>
            <span class="tm-co-meta"><span>🎖️ ${c.leaders}</span><span>👤 ${c.members}</span></span>
        </button>`;
    }).join('');
};

window.showTeamCompanyStage = () => {
    window._teamCompanyId = null;
    window._teamCompanyName = '';
    window.currentViewingLeader = '';
    const $ = id => document.getElementById(id);
    const hide = id => { $(id)?.classList.add('hidden'); $(id)?.classList.remove('flex'); };
    const show = id => { $(id)?.classList.remove('hidden'); $(id)?.classList.add('flex'); };
    if ($('teamWinTitle')) $('teamWinTitle').innerHTML = 'إدارة الفريق';
    hide('leaderSidebarCol'); hide('teamDetailContent'); hide('teamDetailEmptyState');
    show('teamCompanyStage');
    window.renderTeamCompanyGrid();
};

window.selectTeamCompany = (companyId) => {
    const subs = window.subscribers || [];
    const owner = subs.find(s => (s.companyId || s.id) === companyId && s.isCompanyOwner === true) || subs.find(s => (s.companyId || s.id) === companyId);
    window._teamCompanyId = companyId;
    window._teamCompanyName = owner ? (owner.companyName || owner.ownerName || '') : '';
    window.currentViewingLeader = '';
    const $ = id => document.getElementById(id);
    const hide = id => { $(id)?.classList.add('hidden'); $(id)?.classList.remove('flex'); };
    const show = id => { $(id)?.classList.remove('hidden'); $(id)?.classList.add('flex'); };
        if ($('teamWinTitle')) $('teamWinTitle').innerHTML = `إدارة الفريق <span class="tm-crumb">‹ ${esc(window._teamCompanyName)}</span>`;
    hide('teamCompanyStage'); hide('teamDetailContent');
    show('leaderSidebarCol'); show('teamDetailEmptyState');
    if ($('leaderSidebarSearch')) $('leaderSidebarSearch').value = '';
    window.renderLeaderSidebar();
};

window.backToTeamCompanies = () => window.showTeamCompanyStage();

// ربط المدير بمرحلة الشركات عند فتح نافذة الفريق
const _origOpenTeamWinDirect = window.openTeamWinDirect;
window.openTeamWinDirect = async (...args) => {
    await _origOpenTeamWinDirect(...args);
    if (window.userRole === 'master') window.showTeamCompanyStage();
};

// عند الوصول لفريق قائد من نافذة أخرى: اضبط الشركة تلقائياً
const _origManageLeaderTeam = window.manageLeaderTeam;
window.manageLeaderTeam = (leaderId, leaderName) => {
    if (window.userRole === 'master') {
        const l = (window.subscribers || []).find(s => s.id === leaderId);
        window._teamCompanyId = l ? (l.companyId || l.id) : null;
        const owner = (window.subscribers || []).find(s => (s.companyId || s.id) === window._teamCompanyId && s.isCompanyOwner === true) || l;
        window._teamCompanyName = owner ? (owner.companyName || owner.ownerName || '') : '';
        document.getElementById('teamCompanyStage')?.classList.add('hidden');
        document.getElementById('teamCompanyStage')?.classList.remove('flex');
    }
    return _origManageLeaderTeam(leaderId, leaderName);
};

// تذكّر من أين فُتحت نافذة الفريق (من إدارة الشركات أم من سطح المكتب)
const _openWinBase = window.openWin;
window.openWin = (id) => {
    if (id === 'winTeam') {
                const subsEl = document.getElementById('winSubs');
        const coEl = document.getElementById('winCo');
        window._teamReturnTo = ((subsEl && !subsEl.classList.contains('hidden')) || (coEl && !coEl.classList.contains('hidden'))) ? 'winSubs' : null;
    }
    _openWinBase(id);
};

// دالة إغلاق نافذة الفريق الذكية
window.closeTeamWin = () => {
    if (window.userRole === 'master' && window._teamReturnTo === 'winSubs') {
        window._teamReturnTo = null;
        window.openWin('winSubs'); // فُتحت من إدارة الشركات ← ارجع إليها
    } else {
        window._teamReturnTo = null;
        window.closeWin('winTeam'); // فُتحت من سطح المكتب ← ارجع للسطح
    }
};




// جلب إعدادات الأمان السحابية (منظفة من كلمة المرور)
async function fetchSecurityConfig() {
    if (!auth.currentUser) return;
    try {
        const snap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'config', 'admin_settings'));
        if(snap.exists()) {
            const data = snap.data();
            
            if (data.masterHash) MASTER_HASH = data.masterHash;
            if (data.masterSalt) MASTER_SALT = data.masterSalt;
            
            window.AUTH_APP_ENABLED = data.authAppEnabled !== undefined ? data.authAppEnabled : window.AUTH_APP_ENABLED;
            if (data.totpSecret) MASTER_TOTP_SECRET = data.totpSecret;
            
            if (document.getElementById('otpToggle')) document.getElementById('otpToggle').checked = AUTH_APP_ENABLED;
            
            const keyDisplay = document.getElementById('currentMasterKeyDisplay');
            if (keyDisplay) {
                // إزالة الكود الصريح ووضع رسالة تحذيرية بدلاً منه
                keyDisplay.textContent = data.masterHash ? "🔒 ENCRYPTED (SHA-256)" : "⚠️ غير مشفر (يجب التحديث)";
            }
const totpDisplay = document.getElementById('totpSecretDisplay');
            if (totpDisplay) totpDisplay.textContent = MASTER_TOTP_SECRET;
        }
    } catch (e) { 
        console.warn("Security Syncing...", e); 
    }
}
window.fetchSecurityConfig = fetchSecurityConfig;




window.generateNewTOTPSecret = async () => {
    window.showConfirm(
        "توليد سر OTP جديد",
        "سيتم إنشاء سر مصادقة جديد بالكامل. يجب عليك مسح/إعادة إدخال هذا السر في تطبيق المصادقة (Authenticator) فورًا، وإلا ستفقد القدرة على استخدام OTP حتى يتم ذلك. هل تريد الاستمرار؟",
        async () => {
            try {
                const newSecret = generateRandomTOTPSecret();
                MASTER_TOTP_SECRET = newSecret;

                await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'config', 'admin_settings'), {
                    totpSecret: newSecret,
                    updatedAt: Date.now()
                }, { merge: true });

                const totpDisplay = document.getElementById('totpSecretDisplay');
                if (totpDisplay) totpDisplay.textContent = newSecret;

                window.showKeyAlert("🔑 سر OTP الجديد (احفظه الآن)", newSecret);
                window.showNotif("تم توليد وحفظ سر OTP جديد بنجاح", "success");
                window.logActivity('totp_regen', 'توليد سر OTP جديد للمصادقة الثنائية');
                window.loadSecurityLog?.();
            } catch (e) {
                window.showNotif("فشل حفظ سر OTP الجديد", "error");
            }
        }
    );
};

// --- محرك تحديث أمان النظام (المنظومة المتكاملة) ---
window.updateMasterSecurity = async () => {
    const newKey = document.getElementById('newMasterKeyInput').value.trim();
    const authStatus = document.getElementById('otpToggle').checked;
    
    // إذا لم يكتب شفرة جديدة وكان يريد فقط تحديث حالة الـ OTP
    if(!newKey) {
        try {
            await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'config', 'admin_settings'), {
                masterHash: MASTER_HASH, // نحافظ على البصمة القديمة
                masterSalt: MASTER_SALT, // نحافظ على الملح القديم
                authAppEnabled: authStatus,
                totpSecret: MASTER_TOTP_SECRET,
                updatedAt: Date.now()
            }, { merge: true });
            
            window.AUTH_APP_ENABLED = authStatus;
            window.logActivity('master_key_change', `تحديث إعدادات المصادقة الثنائية (TOTP: ${authStatus ? 'مفعّل' : 'معطّل'})`);
            window.loadSecurityLog?.();
            return window.showNotif("تم تحديث إعدادات المصادقة بنجاح", "success");
        } catch(e) {
            return window.showNotif("خطأ في مزامنة الإعدادات", "error");
        }
    }

    // --- سيناريو تغيير الشفرة بالكامل ---
    try {
        window.showNotif("جاري توليد مفاتيح التشفير السيادية...", "info");

        // 1. توليد "ملح" (Salt) عشوائي جديد كلياً
        const array = new Uint8Array(16);
        window.crypto.getRandomValues(array);
        const newSalt = MASTER_SALT || Array.from(array).map(b => b.toString(16).padStart(2, '0')).join('');

        // 2. تشفير الشفرة الجديدة التي كتبها المدير مع الملح الجديد
        const newHash = await hashInput(newKey, newSalt);

        // 3. رفع البصمة المشفرة والملح فقط إلى السحابة (لا نرفع الكود النصي أبداً)
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'config', 'admin_settings'), {
            masterHash: newHash,
            masterSalt: newSalt,
            authAppEnabled: authStatus,
            totpSecret: MASTER_TOTP_SECRET,
            updatedAt: Date.now()
        });

        // 4. تحديث متغيرات الجلسة الحالية
        MASTER_HASH = newHash;
        MASTER_SALT = newSalt;
        window.AUTH_APP_ENABLED = authStatus;

        window.showNotif("تم تحديث وتشفير شفرة المدير بنجاح 🔒", "success");
        window.logActivity('master_key_change', 'تم تغيير الشفرة السيادية للمدير الأعلى');
        window.loadSecurityLog?.();

        // تفريغ الحقل وتحديث العرض البصري
        document.getElementById('newMasterKeyInput').value = '';
        const keyDisplay = document.getElementById('currentMasterKeyDisplay');
        if (keyDisplay) keyDisplay.textContent = "🔒 ENCRYPTED (SHA-256)";

    } catch(e) { 
        console.error("Encryption Error:", e);
        window.showNotif("خطأ في تشفير ومزامنة البيانات", "error"); 
    }
};



// المزامنة اليدوية الشاملة
window.forceCloudSync = async () => {
    window.showNotif("جاري سحب البيانات السيادية...", "info");
    document.getElementById('syncIcon')?.classList.add('animate-spin');
    try { await startDataSync(); setTimeout(() => { document.getElementById('syncIcon')?.classList.remove('animate-spin'); window.showNotif("تمت المزامنة بنجاح", "success"); }, 1000); }
    catch (e) { window.showNotif("خطأ اتصال", "error"); document.getElementById('syncIcon')?.classList.remove('animate-spin'); }
};



// تحديث السجل يدوياً عبر JSON (محرك الرفع الصاروخي المطور)
window.manualRegistryUpload = async () => {

    const rawJson = document.getElementById('manualJsonTextarea')?.value.trim();

    if (!rawJson) return window.showNotif('يرجى لصق كود JSON أولاً', 'error');

    try {

        const parsed = JSON.parse(rawJson);

        // دعم صيغتين: {"erg":[...]} أو [...]

        const data = Array.isArray(parsed) ? parsed : (parsed.erg || null);

        if (!data || data.length === 0) return window.showNotif('البيانات فارغة أو غير صالحة', 'error');

        const validData = data.filter(i => i.un || i.UN);

        if (validData.length === 0) return window.showNotif('لا توجد مواد بحقل UN صالح', 'error');

        window.showNotif(`جاري رفع ${validData.length} مادة...`, 'info');

        let batch = writeBatch(db); let count = 0;

        for (const item of validData) {

            const ref = doc(db, 'artifacts', appId, 'public', 'data', 'erg_full_registry', String(item.un || item.UN));

            batch.set(ref, item); count++;

            if (count === 500) { await batch.commit(); batch = writeBatch(db); count = 0; }

        }

        if (count > 0) await batch.commit();

        window.appData = validData;

        window.showNotif(`✅ تم رفع ${validData.length} مادة بنجاح 🚀`, 'success');

        window.logActivity('erg_upload', `رفع ${validData.length} مادة يدوياً`);

        document.getElementById('manualJsonTextarea').value = '';

        window.loadImportStats?.();

    } catch(e) { console.error(e); window.showNotif('JSON غير صالح أو خطأ اتصال', 'error'); }

};

// --- دالة اختيار المادة وعرض البيانات ---
window.pickMat = (un) => {
    // 1. البحث عن المادة في السجل
    const material = window.appData.find(x => (x.un || x.UN).toString() === un.toString());
    if (material) {
        window.activeMaterial = material;

        // تسجيل عملية البحث في Firebase
        if (window.userRole === 'member' || window.userRole === 'leader') {
            addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'search_logs'), {
                userName: window.myMemberName || window.myLeaderName || 'مستخدم',
                userRole: window.userRole,
                parentKey: window.activeParentKey || window.activeSubKey || '',
                materialName: material.name || material.Name || '',
                unNumber: material.un || material.UN || '',
                timestamp: Date.now()
            }).catch(() => {});
        }

        // 2. تحديث واجهة المستخدم
        document.getElementById('sInput').value = material.name || material.Name;
        document.getElementById('drop').classList.add('hidden'); // إخفاء القائمة فور الاختيار
        
        // 3. تفعيل قسم النتائج (resView) والمحاكي
        const resView = document.getElementById('resView');
        if (resView) resView.classList.remove('hidden');
        
        // 4. استدعاء محركات الرسم والبيانات
        if (typeof window.renderMaterialUI === 'function') window.renderMaterialUI(material);
        if (typeof window.drawPlume === 'function') window.drawPlume(material);
        
        // 5. تمرير الشاشة للأعلى لرؤية النتائج بوضوح
        document.getElementById('winERG').scrollTo({ top: 400, behavior: 'smooth' });
        
        window.showNotif(`تم تحميل بيانات: ${material.name || material.Name}`, "success");
    }
};




window.drawPlacard = (matClass) => {
    const container = document.getElementById('placardContainer');
    if(!container) return;
    let color = "bg-slate-700", textColor = "text-white", symbol = "⚠️", label = "خطر";
    const cls = String(matClass).toLowerCase();
    if (cls.includes("2.1") || cls.includes("3")) { color = "bg-red-600"; symbol = "🔥"; label = "مشتعل"; }
    else if (cls.includes("2.3") || cls.includes("6.1")) { color = "bg-white"; textColor = "text-black"; symbol = "💀"; label = "سام"; }
    else if (cls.includes("8")) { color = "bg-slate-800"; symbol = "🧪"; label = "أكال"; }
    else if (cls.includes("5.1")) { color = "bg-yellow-500"; textColor = "text-black"; symbol = "⭕"; label = "مؤكسد"; }
    else if (cls.includes("2.2")) { color = "bg-green-600"; symbol = "💨"; label = "غاز مستقر"; }
    container.innerHTML = `<div class='${color} ${textColor} w-32 h-32 rotate-45 flex items-center justify-center border-4 border-black shadow-[0_20px_50px_rgba(0,0,0,0.5)] mx-auto'><div class='-rotate-45 text-center font-black'><span class='text-4xl block'>${symbol}</span><span class='text-[9px] uppercase tracking-tighter block mt-2 leading-none'>${label}</span><span class='text-[12px] block leading-none mt-1'>${matClass.split(' ')[0]}</span></div></div>`;
};




window.updateSubPriceLive = () => {
    const sel = document.getElementById('new_lmax');
    const customRow = document.getElementById('customMembersSubRow');
    const display = document.getElementById('subLivePriceDisplay');
    if (!sel || !display) return;

    let members;
    if (sel.value === 'custom') {
        customRow?.classList.remove('hidden');
        members = parseInt(document.getElementById('new_lmax_custom')?.value) || 0;
    } else {
        customRow?.classList.add('hidden');
        members = parseInt(sel.value) || 5;
    }

    const price = calcPrice(members, 1); // قائد واحد لكل سجل في هذه الشاشة
    display.textContent = `${price} $`;
};


window.loadPackagesForAdminAdd = async () => {
    const sel = document.getElementById('new_lpackageSelect');
    if (!sel) return;
    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'packages'));
        window._adminAddPackagesCache = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => p.active !== false);
        sel.innerHTML = '<option value="">-- بدون باقة (حدد المزايا يدويًا) --</option>' +
            window._adminAddPackagesCache.map(p => `<option value="${esc(p.id)}">${esc(p.title)} (${esc(p.price)}$)</option>`).join('');
    } catch (e) {}
};

window.renderNewLeaderFeatCheckboxes = () => {
    const box = document.getElementById('new_lfeatContainer');
    if (!box) return;
    const cat = window.FEATURE_CATALOG;
    const label = (f) => window.FEATURE_LABELS[f] || (window.FEATURE_APPS.find(a => a.key === f) || {}).label || f;
    const card = (f) => `
        <label class="lf-fc"><input type="checkbox" id="new_lfeat_${f}">
            <span class="lf-fc-b"><span class="lf-fc-i">${window.FEATURE_ICONS[f] || '⚙️'}</span><span class="lf-fc-l">${label(f)}</span><span class="lf-sw"></span></span>
        </label>`;
    const group = (title, keys) => keys.length ? `<div class="lf-fg"><div class="lf-fh">${title}</div><div class="lf-fgrid">${keys.map(card).join('')}</div></div>` : '';
    const groups = window._FEAT_GROUPS || {};
    const appKeys = window.FEATURE_APPS.map(a => a.key).filter(k => cat.includes(k));
    const used = new Set(appKeys);
    let html = group('🖥️ تطبيقات سطح المكتب', appKeys);
    Object.keys(groups).forEach(g => {
        const ks = window.FEATURE_REGISTRY.filter(f => f.group === g && cat.includes(f.key)).map(f => f.key);
        ks.forEach(k => used.add(k));
        html += group(groups[g], ks);
    });
    html += group('⚙️ أخرى', cat.filter(k => !used.has(k))); // حتى لا تضيع أي ميزة غير مصنفة
    box.innerHTML = html;
};



window._lfTab = 'basic';
window._lfOrder = ['basic', 'plan', 'pay', 'feat'];
window.lfTab = (t) => {
    if (!window._lfOrder.includes(t)) t = 'basic';
    window._lfTab = t;
    document.querySelectorAll('#subFormModal .lf-step').forEach(b => b.classList.toggle('is-active', b.dataset.t === t));
    document.querySelectorAll('#subFormModal .lf-pane').forEach(p => p.classList.toggle('hidden', p.dataset.p !== t));
    const i = window._lfOrder.indexOf(t);
    const prev = document.getElementById('lfPrev'), next = document.getElementById('lfNext');
    if (prev) prev.disabled = i === 0;
    if (next) next.disabled = i === window._lfOrder.length - 1;
};
window.lfStep = (d) => {
    const i = window._lfOrder.indexOf(window._lfTab || 'basic');
    window.lfTab(window._lfOrder[Math.min(window._lfOrder.length - 1, Math.max(0, i + d))]);
};
window.lfFeatAll = (v) => document.querySelectorAll('#new_lfeatContainer input[type=checkbox]').forEach(cb => { cb.checked = v; });


window.closeAllSubModals = () => {
    ['subFormModal', 'subDetailModal', 'companyDetailModal', 'companyAddModal'].forEach(id => {
        const m = document.getElementById(id);
        if (m) { m.classList.add('hidden'); m.classList.remove('flex'); }
    });
};




window.openAddSubModal = () => {
    window.closeAllSubModals();
    window._subFormReturnToCompany = null;
    window._editingSubId = null;
    window.populateLinkCompanyDropdown();
    ['new_ln', 'new_lk', 'new_lexp', 'new_lmax_custom'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    const lmax = document.getElementById('new_lmax');
    if (lmax) lmax.value = '5';
    document.getElementById('customMembersSubRow')?.classList.add('hidden');
    const payStatusSel = document.getElementById('new_lpaystatus');
    if (payStatusSel) payStatusSel.value = 'paid';
    const payMethodSel = document.getElementById('new_lpaymethod');
    if (payMethodSel) payMethodSel.value = 'CliQ';
    const pkgSel = document.getElementById('new_lpackageSelect');
    if (pkgSel) pkgSel.value = '';
    window.renderNewLeaderFeatCheckboxes();
    window.FEATURE_CATALOG.forEach(f => {
        const cb = document.getElementById('new_lfeat_' + f);
        if (cb) cb.checked = false;
    });
    window.updateSubPriceLive();

    const titleEl = document.getElementById('subFormModalTitle');
    if (titleEl) titleEl.textContent = '➕ إضافة شركة جديدة';
    document.getElementById('addSubBtn')?.classList.remove('hidden');
    document.getElementById('updateSubBtn')?.classList.add('hidden');
    document.getElementById('linkCompanyFieldWrap')?.classList.add('hidden');

    const modal = document.getElementById('subFormModal');
    if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
};

window.openAddLeaderForCompany = (companyId) => {
    window.openAddSubModal();
    window._subFormReturnToCompany = companyId;
    const sel = document.getElementById('new_l_linkCompany');
    if (sel) {
        if (![...sel.options].some(o => o.value === companyId)) {
            const opt = document.createElement('option');
            opt.value = companyId;
            opt.textContent = (window._companiesIndex || {})[companyId]?.name || companyId;
            sel.appendChild(opt);
        }
        sel.value = companyId;
    }
    document.getElementById('linkCompanyFieldWrap')?.classList.add('hidden');
    document.getElementById('newCompanyNameWrap')?.classList.add('hidden');
    const c = (window._companiesIndex || {})[companyId];
    const titleEl = document.getElementById('subFormModalTitle');
    if (titleEl) titleEl.textContent = `➕ إضافة قائد إلى: ${c ? c.name : ''}`;
};

window.closeSubFormModal = () => {
    if (window.lfTab) window.lfTab('basic');
    const modal = document.getElementById('subFormModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
    window._editingSubId = null;

    const returnTo = window._subFormReturnToCompany;
    window._subFormReturnToCompany = null;
        if (returnTo) {
        window.openCompanyDetail(returnTo);
    } else if (window.ldRestore) {
        window.ldRestore(350);   // بعد التعديل أو الإلغاء: نرجع لنافذة القائد (تأخير بسيط لتصل البيانات المحدّثة)
    }
};



window.openCompanyDetail = (companyId) => {
    window.closeAllSubModals();
    const c = (window._companiesIndex || {})[companyId];
    if (!c) return;
    window._activeCompanyId = companyId;
    document.getElementById('companyRenameWrap')?.classList.add('hidden');
    document.getElementById('companyQuotaWrap')?.classList.add('hidden');
    document.getElementById('companyBillingWrap')?.classList.add('hidden');
    const raw = (window.companiesRaw || []).find(x => x.id === companyId) || {};
    const latestExp = c.leaders.map(l => l.expiryDate).filter(Boolean).sort().pop() || 'غير محدد';
    const infoEl = document.getElementById('companyDetail_info');
    if (infoEl) infoEl.innerHTML = `
        <div class="grid grid-cols-2 gap-2.5 text-right">
            <div class="company-info-chip">
                <span class="company-info-icon" style="background:rgba(245,158,11,0.15); color:#fbbf24;">📅</span>
                <div><p class="company-info-label">ينتهي</p><p class="company-info-value" style="color:#fbbf24;">${esc(latestExp)}</p></div>
            </div>
            <div class="company-info-chip">
                <span class="company-info-icon" style="background:rgba(16,185,129,0.15); color:#34d399;">💳</span>
                <div><p class="company-info-label">سعر الاشتراك</p><p class="company-info-value" style="color:#34d399;">${raw.planPrice ? esc(raw.planPrice) + ' $' : '—'}</p></div>
            </div>
            ${raw.phone ? `<div class="company-info-chip">
                <span class="company-info-icon" style="background:rgba(59,130,246,0.15); color:#60a5fa;">📞</span>
                <div><p class="company-info-label">الهاتف</p><p class="company-info-value" style="color:#fff;">${esc(raw.phone)}</p></div>
            </div>` : ''}
            ${raw.email ? `<div class="company-info-chip">
                <span class="company-info-icon" style="background:rgba(139,92,246,0.15); color:#a78bfa;">✉️</span>
                <div class="min-w-0"><p class="company-info-label">البريد</p><p class="company-info-value truncate" style="color:#fff;">${esc(raw.email)}</p></div>
            </div>` : ''}
        </div>`;
    window.loadCompanyPayments(companyId);
document.getElementById('companyDetail_name').textContent = c.name;
    document.getElementById('companyDetail_count').textContent = `${c.leaders.length} قائد`;
    const list = document.getElementById('companyDetail_leadersList');
    list.innerHTML = c.leaders.map(l => {
        const isExpired = l.expiryDate && new Date(l.expiryDate) < new Date();
        const isOwner = l.isCompanyOwner === true;
        return `
        <div class="flex items-center justify-between bg-white/3 border border-white/5 rounded-xl px-4 py-3 cursor-pointer hover:bg-white/6"
             onclick="window.closeCompanyDetailModal(); window.openSubDetail('${l.id}')">
            <div class="text-right">
                <p class="text-white text-xs font-black">${isOwner ? '👑' : '🎖️'} ${esc(l.ownerName)}${isOwner ? ' <span class="text-amber-400 text-[10px]">(المالك)</span>' : ''}</p>
                <p class="text-slate-500 text-[10px]">${l.maxMembers || 5} أعضاء${l.expiryDate ? ' · ينتهي ' + esc(l.expiryDate) : ''}</p>
            </div>
            <div class="flex items-center gap-2">
                ${(isOwner && l.isLeader === false) ? `<button onclick="event.stopPropagation(); window.showCompanyTotp('${l.id}')" class="shrink-0 text-[10px] px-2 py-1 rounded-lg font-black text-sky-300" style="background:rgba(56,189,248,0.12); border:1px solid rgba(56,189,248,0.3);">🔑 مصادقة</button><button onclick="event.stopPropagation(); window.regenCompanyTotp('${l.id}')" class="shrink-0 text-[10px] px-2 py-1 rounded-lg font-black text-amber-300" style="background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.3);">♻️</button>` : ''}${isOwner ? '' : `<button onclick="event.stopPropagation(); window.setCompanyOwner('${l.id}')"
                    class="text-[10px] px-2 py-1 rounded-lg font-black text-amber-300"
                    style="background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.3);">👑 تعيين كمالك</button>`}
                <span class="text-[10px] px-2 py-0.5 rounded-full font-black ${isExpired ? 'bg-rose-500/20 text-rose-400' : 'bg-emerald-500/20 text-emerald-400'}">
                    ${isExpired ? '⛔ منتهي' : '✅ نشط'}
                </span>
            </div>
        </div>`;
    }).join('');
    const modal = document.getElementById('companyDetailModal');
    if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
};

export { fetchSecurityConfig };
