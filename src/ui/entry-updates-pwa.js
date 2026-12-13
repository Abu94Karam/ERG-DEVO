// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { doc, getDoc, updateDoc, signInAnonymously, onAuthStateChanged } from '../core/firebase-sdk.js';
import { appId } from '../core/firebase.js';
import { syncServerTime } from '../core/storage.js';
import { auth, calcPrice } from '../core/firebase-init.js';
import { fetchSecurityConfig } from '../features/companies/admin-tree.js';

// ===== تحديث بيانات القائد =====
window.updateSub = async () => {
    const docId = window._editingSubId;
    if (!docId) return window.showNotif("لا يوجد قائد محدد للتعديل", "error");

    const n = document.getElementById('new_ln')?.value.trim();
    const ex = document.getElementById('new_lexp')?.value;
    const maxSel = document.getElementById('new_lmax');
    const max = maxSel?.value === 'custom'
        ? (parseInt(document.getElementById('new_lmax_custom')?.value) || 5)
        : (parseInt(maxSel?.value) || 5);

    if (!n) return window.showNotif("أدخل اسم القائد", "error");

    const payStatus = document.getElementById('new_lpaystatus')?.value || 'paid';
    const payMethod = document.getElementById('new_lpaymethod')?.value || '-';
    const price = calcPrice(max, 1);

    const features = {};
    window.FEATURE_CATALOG.forEach(f => { features[f] = document.getElementById('new_lfeat_' + f)?.checked || false; });

    try {
        await updateDoc(
            doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', docId),
            { 
                ownerName: n, 
                expiryDate: ex, 
                maxMembers: max, 
                paymentStatus: payStatus,
                paymentMethod: payMethod,
                isPaid: payStatus === 'paid' || payStatus === 'comp',
                pricePaid: price,
                features: features,
                updatedAt: Date.now() 
            }
        );
        window.logActivity('subscription_payment', `تعديل بيانات قائد: ${n} — ${max} أعضاء — ${price}$ (${payMethod}) — الحالة: ${payStatus}`);
        window.showNotif(`✅ تم تحديث بيانات: ${n}`, "success");
        window._editingSubId = null;
        ['new_ln', 'new_lk', 'new_lexp', 'new_lmax_custom'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
        const lmax = document.getElementById('new_lmax');
        if (lmax) lmax.value = '5';
        document.getElementById('customMembersSubRow')?.classList.add('hidden');
        window.updateSubPriceLive?.();
        document.getElementById('addSubBtn')?.classList.remove('hidden');
        document.getElementById('updateSubBtn')?.classList.add('hidden');
        window.closeSubFormModal();
    } catch (e) {
        window.showNotif("فشل في التحديث السحابي", "error");
        console.error(e);
    }
};

// ===== تحديث بيانات العضو =====
window.updateMember = async () => {
    const docId = window._editingMemberId;
    if (!docId) return window.showNotif("لا يوجد عضو محدد للتعديل", "error");

    const name = document.getElementById('new_mn')?.value.trim();
    if (!name) return window.showNotif("أدخل اسم العضو", "error");

    try {
        await updateDoc(
            doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', docId),
            { memberName: name, updatedAt: Date.now() }
        );
        window.showNotif(`✅ تم تحديث بيانات: ${name}`, "success");
        window._editingMemberId = null;
        document.getElementById('new_mn').value = '';
        document.getElementById('new_mk').value = '';
        document.getElementById('addMemBtn')?.classList.remove('hidden');
        document.getElementById('updateMemBtn')?.classList.add('hidden');
        window.closeMemberFormModal();
    } catch (e) {
        window.showNotif("فشل في التحديث السحابي", "error");
        console.error(e);
    }
};





     


// 3. دوال التعديل السريع (للقادة والأعضاء)
window.startEditSub = (k) => { 
    const s = window.subscribers.find(x => x.id === k); 
    if(s) {
        window._editingSubId = k;
        document.getElementById('linkCompanyFieldWrap')?.classList.add('hidden');
        document.getElementById('newCompanyNameWrap')?.classList.add('hidden');
        document.getElementById('new_ln').value = s.ownerName; 
        document.getElementById('new_lk').value = s.subKey;
        document.getElementById('new_lexp').value = s.expiryDate; 

        // تعبئة عدد الأعضاء (قياسي أو مخصص)
        const maxSel = document.getElementById('new_lmax');
        const customRow = document.getElementById('customMembersSubRow');
        const customInput = document.getElementById('new_lmax_custom');
        const stdValues = ['5', '10', '20'];
        const currentMax = String(s.maxMembers || 5);
        if (maxSel) {
            if (stdValues.includes(currentMax)) {
                maxSel.value = currentMax;
                customRow?.classList.add('hidden');
            } else {
                maxSel.value = 'custom';
                customRow?.classList.remove('hidden');
                if (customInput) customInput.value = currentMax;
            }
        }

        // تعبئة حالة وطريقة الدفع الحاليتين
        const payStatusSel = document.getElementById('new_lpaystatus');
        if (payStatusSel) payStatusSel.value = s.paymentStatus || 'paid';
        const payMethodSel = document.getElementById('new_lpaymethod');
        if (payMethodSel) payMethodSel.value = s.paymentMethod || '-';

        // تصفير اختيار الباقة الجاهزة (التعديل يدوي دائمًا، الباقة غير مرتبطة دائمًا بالقائد)
        const pkgSel = document.getElementById('new_lpackageSelect');
        if (pkgSel) pkgSel.value = '';

        // تعبئة مربعات المزايا حسب الحالة المحفوظة فعليًا لهذا القائد (بلا قيود = الكل مفعّل)
        window.renderNewLeaderFeatCheckboxes();
        window.FEATURE_CATALOG.forEach(f => {
            const cb = document.getElementById('new_lfeat_' + f);
            if (cb) cb.checked = window.featChecked(s.features, f);
        });

        window.updateSubPriceLive();

        const titleEl = document.getElementById('subFormModalTitle');
        if (titleEl) titleEl.textContent = '✏️ تعديل بيانات القائد: ' + s.ownerName;

        const addBtn = document.getElementById('addSubBtn');
        if(addBtn) addBtn.classList.add('hidden');
        const updateBtn = document.getElementById('updateSubBtn');
        if(updateBtn) updateBtn.classList.remove('hidden');

        const modal = document.getElementById('subFormModal');
        if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
        
        window.showNotif("تنبيه: لا يمكن تعديل الشفرة، يمكنك تعديل بقية البيانات والمزايا ثم الضغط تحديث", "info"); 
    } 
};

// حماية تعديل الأعضاء
window.startEditMember = (k) => { 
    const m = window.teamMembers.find(x => x.id === k); 
    if(m) {
        window._editingMemberId = k;
        document.getElementById('new_mn').value = m.memberName; 
        document.getElementById('new_mk').value = m.teamKey;

        const titleEl = document.getElementById('memberFormModalTitle');
        if (titleEl) titleEl.textContent = '✏️ تعديل بيانات العضو: ' + m.memberName;

        const addBtn = document.getElementById('addMemBtn');
        if(addBtn) addBtn.classList.add('hidden');
        const updateBtn = document.getElementById('updateMemBtn');
        if(updateBtn) updateBtn.classList.remove('hidden');

        const modal = document.getElementById('memberFormModal');
        if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
        
        window.showNotif("تنبيه: لا يمكن تعديل الشفرة، يمكنك تعديل الاسم فقط", "info"); 
    } 
};


// --- بروتوكول القفل التلقائي (Auto-Lock Protocol) ---
const setupInactivityTimer = () => {
    let time;
    
    // إعادة ضبط المؤقت عند أي حركة
    const resetTimer = () => {
        clearTimeout(time);
        // 900,000 مللي ثانية = 15 دقيقة
        time = setTimeout(autoLogout, 900000); 
    };

    const autoLogout = () => {
        // نطبق القفل على المدير والقائد فقط (العضو الميداني قد يترك الهاتف مفتوحاً للمراقبة)
        if(window.userRole === 'master' || window.userRole === 'leader') {
            window.showNotif("⚠️ تم قفل الجلسة تلقائياً بسبب عدم النشاط للحماية", "error");
            setTimeout(() => { 
                localStorage.removeItem('app_activation_key');
                window.activeSubKey = null;
                location.reload(); 
            }, 3000);
        }
    };

    // مراقبة نشاط المستخدم (كمبيوتر + موبايل)
    document.addEventListener('mousemove', resetTimer, false);
    document.addEventListener('mousedown', resetTimer, false);
    document.addEventListener('keypress', resetTimer, false);
    document.addEventListener('touchmove', resetTimer, false);
    resetTimer(); // تشغيل المؤقت فوراً
};
setupInactivityTimer();

// --- تشغيل Splash المطور ---
(function initSplash() {
    const msgs = [
        'Initializing Secure Protocol...',
        'Loading Firebase Database...',
        'Syncing ERG Registry...',
        'Securing Encrypted Channel...',
        'System Ready — Standing By...'
    ];
    const bar = document.getElementById('splashBar');
    const msg = document.getElementById('splashMsg');
    let i = 0, pct = 0;
    const iv = setInterval(() => {
        pct = Math.min(pct + 20, 95);
        if (bar) bar.style.width = pct + '%';
        if (msg && msgs[i]) { msg.textContent = msgs[i]; i++; }
        if (i >= msgs.length) clearInterval(iv);
    }, 450);
    window._splashInterval = iv;
})();


// --- المحرك النهائي لربط النظام وبدء التشغيل ---
        window.onload = async () => {

// ===== فحص رابط QR العام =====
const _urlParams = new URLSearchParams(location.search);
const _unParam = _urlParams.get('un');
if (_unParam) {
    // أخفِ كل شيء فوراً
    document.body.style.overflow = 'hidden';
    const _hideAll = document.createElement('style');
    _hideAll.textContent = '#splashScreen ~ *, .app-window, #entryOptions, #loginFields, #subFields, #trialFields { display:none !important; } #splashScreen { opacity:0 !important; }';
    document.head.appendChild(_hideAll);
    // أخفِ Splash وأظهر صفحة المادة العامة
    setTimeout(() => {
        const splash = document.getElementById('splashScreen');
        if (splash) { splash.style.opacity = '0'; setTimeout(() => splash.remove(), 500); }
    }, 800);
    // حاول جلب بيانات المادة من الكاش أو Firebase
    setTimeout(async () => {
        let mat = null;
        // أولاً من الكاش
        try {
            const cached = null; const _arr0 = await window.ergIdbGet('materials'); if (_arr0) mat = _arr0.find(m => (m.un||m.UN||'').toString() === _unParam);
            if (cached) {
                const arr = JSON.parse(cached);
                mat = arr.find(m => (m.un||m.UN||'').toString() === _unParam);
            }
        } catch(e) {}
        // إذا لم يوجد في الكاش، جلب من Firebase
        if (!mat) {
            try {
                await signInAnonymously(auth);
                const snap = { docs: [] }; const _s = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'erg_full_registry', String(_unParam))); if (_s.exists()) { const x = _s.data(); snap.docs.push({ data: () => ({ ...x, un: x.un || x.UN, name: x.name || x.Name, guide: x.guide || x.Guide, isolation: x.isolation || x.Isolation || {} }) }); }
                const arr = snap.docs.map(d => d.data());
                mat = arr.find(m => (m.un||m.UN||'').toString() === _unParam);
            } catch(e) {}
        }
        window.showPublicHazmatCard(mat, _unParam);
    }, 1000);
    return; // لا تكمل تحميل التطبيق الكامل
}
// ===== نهاية فحص QR =====

// إخفاء شاشة Splash بعد التحميل
setTimeout(() => {
    const splash = document.getElementById('splashScreen');
    if (splash) {
        splash.style.opacity = '0';
        splash.style.transform = 'scale(1.05)';
        setTimeout(() => splash.remove(), 700);
    }
}, 1800);


            try { 
                // تسجيل دخول مجهول للهوية للاتصال بـ Firebase
                await signInAnonymously(auth); 
// PWA - زر التثبيت
let _pwaPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    _pwaPrompt = e;
    const btn = document.getElementById('pwaInstallBtn');
    if (btn) btn.classList.remove('hidden');
});
window.installPWA = async () => {
    if (!_pwaPrompt) return window.showNotif('افتح التطبيق من متصفح Chrome أو Edge', 'info');
    _pwaPrompt.prompt();
    const { outcome } = await _pwaPrompt.userChoice;
    if (outcome === 'accepted') {
        window.showNotif('✅ تم تثبيت التطبيق بنجاح!', 'success');
        document.getElementById('pwaInstallBtn')?.classList.add('hidden');
    }
    _pwaPrompt = null;
};

                window.startHUDTracking();
                window.initPushNotifications();
                window.initOfflineMode();

                onAuthStateChanged(auth, async (user) => { 
                    if (user) { 
                        // جلب إعدادات المفاتيح والأمان من السحابة
                        await fetchSecurityConfig(); 
                        await syncServerTime(); 
                        
                        // إذا كان المستخدم مسجلاً دخول سابقاً، يتم تفعيله تلقائياً
                        if (window.activeSubKey) { 
                            const input = document.getElementById('activationInput');
                            if(input) input.value = window.activeSubKey; 
                           // window.activateApp(); 
                        } 
                    } 
                }); 
            } catch (e) { 
                console.error("Firebase Auth Error:", e); 
            } 
            
            // تشغيل الساعة الرقمية في الشريط العلوي
            setInterval(() => { 
                const clockEl = document.getElementById('digitalClock');
                if(clockEl) clockEl.textContent = new Date().toLocaleTimeString('ar-SA'); 
            }, 1000); 
        };



// دالة نسخ موحّدة — تعمل على HTTPS وعلى file:// (للملفات المحلية) بدون أخطاء
window.copyText = (text) => {
    if (!text) return;

    const fallbackCopy = () => {
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            const ok = document.execCommand('copy');
            document.body.removeChild(ta);
            if (ok) window.showNotif('✅ تم نسخ الكود', 'success');
            else window.showNotif('⚠️ فشل النسخ، حدّد النص يدوياً (Ctrl+C)', 'error');
        } catch (e) {
            window.showNotif('⚠️ فشل النسخ، حدّد النص يدوياً (Ctrl+C)', 'error');
        }
    };

    if (navigator.clipboard && location.protocol !== 'file:' && window.isSecureContext) {
        navigator.clipboard.writeText(text)
            .then(() => window.showNotif('✅ تم نسخ الكود', 'success'))
            .catch(fallbackCopy);
    } else {
        fallbackCopy();
    }
};
