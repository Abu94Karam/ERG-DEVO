// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { doc, getDoc, signOut } from '../core/firebase-sdk.js';
import { appId } from '../core/firebase.js';
import { hashInput, app, auth } from '../core/firebase-init.js';

// ===== Dark / Light Mode Engine =====
window.toggleTheme = () => {
    const isLight = document.body.classList.toggle('light-mode');
    const btn = document.getElementById('themeBtn');
    if (btn) btn.textContent = isLight ? '☀️' : '🌙';
    window.savePref('erg_theme', isLight ? 'light' : 'dark');
    window.showNotif(
        isLight ? 'تم التحويل للوضع الفاتح ☀️' : 'تم التحويل للوضع المظلم 🌙',
        'info'
    );
};

// تطبيق الثيم المحفوظ عند تحميل الصفحة
window.addEventListener('DOMContentLoaded', () => {
    if (localStorage.getItem('erg_theme') === 'light') {
        document.body.classList.add('light-mode');
        const btn = document.getElementById('themeBtn');
        if (btn) btn.textContent = '☀️';
    }
});


// ===== نظام قفل الخمول — يُفعَّل بعد ساعتين من عدم التفاعل =====
window._idleTimeoutMs = 2 * 60 * 60 * 1000; // ساعتان
window._idleTimer = null;

window.resetIdleTimer = () => {
    if (!document.body.classList.contains('desktop-active')) return; // يعمل فقط بعد تسجيل الدخول
    if (!document.getElementById('idleLockScreen')?.classList.contains('hidden')) return; // متوقف أثناء القفل نفسه
    clearTimeout(window._idleTimer);
    window._idleTimer = setTimeout(window.triggerIdleLock, window._idleTimeoutMs);
};

window.triggerIdleLock = () => {
    document.getElementById('idleLockScreen')?.classList.remove('hidden');
};

window.idleUnlock = async () => {
    const input = document.getElementById('idleUnlockInput');
    const msg = document.getElementById('idleUnlockMsg');
    const raw = input?.value.trim();
    if (!raw) return;
    if (msg) { msg.textContent = 'جاري التحقق...'; msg.style.color = '#94a3b8'; }

    try {
        if (window.userRole === 'master') {
            const inputHash = await hashInput(raw, MASTER_SALT);
            if (inputHash !== MASTER_HASH) { if(msg){msg.textContent='⛔ كلمة مرور خاطئة'; msg.style.color='#ef4444';} return; }
        } else {
            const prefix = (window.userRole === 'leader') ? 'LDR-' : 'MEM-';
            const key = raw.toUpperCase().startsWith(prefix) ? raw.toUpperCase() : (prefix + raw.toUpperCase());
            const inputHash = await hashInput(key, MASTER_SALT);
            if (inputHash !== window.activeKey && key !== window.activeKey) {
                if(msg){msg.textContent='⛔ الرمز لا يطابق الحساب الحالي'; msg.style.color='#ef4444';}
                return;
            }
        }
        document.getElementById('idleLockScreen')?.classList.add('hidden');
        if (input) input.value = '';
        if (msg) msg.textContent = '';
        window.resetIdleTimer();
        window.showNotif('✅ تم فتح القفل — أهلاً بعودتك', 'success');
    } catch(e) {
        if (msg) { msg.textContent = '⛔ حدث خطأ، حاول مجدداً'; msg.style.color = '#ef4444'; }
    }
};

['mousemove','keydown','click','touchstart','scroll'].forEach(evt => {
    document.addEventListener(evt, window.resetIdleTimer, { passive: true });
});



window.goHome = () => {
    // يعيد إلى سطح المكتب فقط — لا يسجّل الخروج أبداً
    if (!document.body.classList.contains('desktop-active')) return; // قبل تسجيل الدخول لا شيء
    // إغلاق نوافذ إدارة القادة المفتوحة عند الرجوع للرئيسية
    window.closeAddLeaderModal?.(); window.closeLeaderEditModal?.();
    document.querySelectorAll('.app-window').forEach(w => {
        if (w.id !== 'os_desktop') w.classList.add('hidden');
    });
    document.getElementById('os_desktop')?.classList.remove('hidden');
};



// تسجيل الخروج — منفصل عن زر الرئيسية
window.logoutSession = async () => {
    const fullLogout = () => {
        localStorage.removeItem('app_activation_key');
        window.activeSubKey = null;
        window.activeKey = null;
        window.userRole = null;

        const inputField = document.getElementById('activationInput');
        if(inputField) inputField.value = '';

        document.body.classList.remove('desktop-active');
if (window._serverVerified) { try { signOut(auth); } catch (e) {} }
        window.showNotif("تم تصفير الجلسة بنجاح", "success");
        setTimeout(() => { location.reload(); }, 1000);
    };

    // 1. القائد (غير مالك شركة) والعضو: يتطلب كود خروج معتمد من الشركة
    if (window.userRole === 'member' || (window.userRole === 'leader' && !window.isCompanyOwner)) {
        const collName = window.userRole === 'member' ? 'team_keys' : 'subscribers';
        const docSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', collName, window.activeKey));
        const codeHash = docSnap.exists() ? docSnap.data().logoutCodeHash : null;

        if (!codeHash) {
            window.showNotif("⛔ لم يُعيَّن كود تسجيل خروج بعد. تواصل مع الشركة أو الإدارة.", "error");
            return;
        }

        window._logoutCheckHash = codeHash;
        window._logoutCheckActive = true;
        document.getElementById('otpModalTitle').textContent = '🔑 كود تسجيل الخروج';
        document.getElementById('otpModalSubtitle').textContent = 'أدخل كود الخروج الذي زوّدتك به الشركة';
        document.getElementById('otpInput').value = '';
        document.getElementById('otpModal').classList.replace('hidden', 'flex');
        return;
    }

    // 2. حالة المدير أو الشركة (القائد المالك)
    const activeApps = document.querySelectorAll('.app-window:not(.hidden)');
    let hasOpenApp = false;
    activeApps.forEach(app => {
        if(app.id !== 'os_desktop' && app.id !== 'auth_screen') {
            hasOpenApp = true;
        }
    });

    if (false) { // قديم: الرجوع لسطح المكتب انتقل إلى goHome
        document.querySelectorAll('.app-window').forEach(w => {
            if(w.id !== 'os_desktop') w.classList.add('hidden');
        });
        document.getElementById('os_desktop')?.classList.remove('hidden');
    } else {

        window.showConfirm(
            "تسجيل الخروج",
            "هل تريد تسجيل الخروج تماماً؟",
            () => fullLogout()
        );

    }
};






// --- 1. تعريف المتغيرات الجوية العالمية (المعطيات التكتيكية) ---
window.windDirection = 0;
window.windSpeed = 10;
window.ambientTemp = 25;

// ===== نظام إشعارات Push للهاتف =====
window.initPushNotifications = async () => {
    if (!('Notification' in window)) return;
    if (Notification.permission === 'default') {
        await Notification.requestPermission();
    }
};

window.sendPushNotif = (title, body, icon = '🚨') => {
    if (Notification.permission !== 'granted') return;
    try {
        new Notification(`${icon} ${title}`, {
            body,
            icon: 'https://cdn-icons-png.flaticon.com/512/1680/1680784.png',
            badge: 'https://cdn-icons-png.flaticon.com/512/1680/1680784.png',
            vibrate: [200, 100, 200],
            tag: 'erg-notif',
            renotify: true
        });
    } catch(e) { console.warn('Push failed:', e); }
};


// ===== نظام Offline Mode =====
window.isOnline = navigator.onLine;

window.initOfflineMode = () => {
    // حفظ البيانات محلياً عند كل تحديث
    window.saveLocalCache = () => {
        try {
            if (window.appData && window._matSavedRef !== window.appData) { window._matSavedRef = window.appData; window.ergIdbPut('materials', window.appData); }
            localStorage.removeItem('erg_cache_materials');
            localStorage.setItem('erg_cache_reports',   JSON.stringify(window.allReports || []));
            localStorage.setItem('erg_cache_members',   JSON.stringify(window.teamMembers || []));
            localStorage.setItem('erg_cache_time',      Date.now().toString());
        } catch(e) { console.warn('Cache save failed'); }
    };

    // استعادة البيانات المحلية عند انقطاع الاتصال
    window.loadLocalCache = () => {
        try {
            const mats = null; window.ergIdbGet('materials').then(a => { if (Array.isArray(a) && a.length && !(window.appData && window.appData.length)) window.appData = a; });
            const reps = localStorage.getItem('erg_cache_reports');
            const mems = localStorage.getItem('erg_cache_members');
            const time = localStorage.getItem('erg_cache_time');
            if (mats) window.appData     = JSON.parse(mats);
            if (reps) window.allReports  = JSON.parse(reps);
            if (mems) window.teamMembers = JSON.parse(mems);
            if (time) {
                const ago = Math.round((Date.now() - parseInt(time)) / 60000);
                window.showNotif(`📦 وضع Offline — آخر مزامنة منذ ${ago} دقيقة`, "error");
            }
        } catch(e) { console.warn('Cache load failed'); }
    };

    // مراقبة حالة الاتصال
    window.addEventListener('online', () => {
        window.isOnline = true;
        window.showNotif("✅ عاد الاتصال بالشبكة — جاري المزامنة...", "success");
        window.sendPushNotif('اتصال مُستعاد', 'تم استعادة الاتصال بالسحابة');
        const indicator = document.getElementById('offlineIndicator');
        if (indicator) indicator.classList.add('hidden');
    });

    window.addEventListener('offline', () => {
        window.isOnline = false;
        window.showNotif("⚠️ انقطع الاتصال — تم تفعيل وضع Offline", "error");
        window.sendPushNotif('انقطاع الاتصال', 'النظام يعمل بوضع Offline');
        window.loadLocalCache();
        const indicator = document.getElementById('offlineIndicator');
        if (indicator) indicator.classList.remove('hidden');
    });

    // تحميل الكاش فوراً إذا كان offline عند البدء
    if (!navigator.onLine) window.loadLocalCache();
};


// --- ربط إحداثيات HUD بـ GPS حقيقي ---
window.startHUDTracking = () => {
    if (!navigator.geolocation) return;

    navigator.geolocation.watchPosition((pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;

        const latDir = lat >= 0 ? 'N' : 'S';
        const lngDir = lng >= 0 ? 'E' : 'W';
        const latStr = Math.abs(lat).toFixed(4) + '° ' + latDir;
        const lngStr = Math.abs(lng).toFixed(4) + '° ' + lngDir;

        const coordEl = document.getElementById('hudCoords');
        if (coordEl) coordEl.textContent = `${latStr} / ${lngStr}`;

    }, () => {
        // في حال الرفض نبقي الإحداثيات الافتراضية
    }, { enableHighAccuracy: true, maximumAge: 10000 });
};





// --- 2. دوال تحديث الواجهة والمحاكي فورياً ---

// تحديث اتجاه الريح والبوصلة
window.updateWindUI = (val) => {
    window.windDirection = parseInt(val);
    const dirVal = document.getElementById('dirVal');
    const needle = document.getElementById('windNeedle');
    if (dirVal) dirVal.textContent = val;
    if (needle) needle.style.transform = `rotate(${val}deg)`;
    
    // إعادة رسم السحابة بالاتجاه الجديد
    if(window.activeMaterial) window.drawPlume(window.activeMaterial);
};

// تحديث سرعة الرياح
window.updateWindSpeed = (val) => {
    window.windSpeed = parseInt(val);
    const speedVal = document.getElementById('speedVal');
    if (speedVal) speedVal.textContent = val;
    
    if(window.activeMaterial) window.drawPlume(window.activeMaterial);
};

// تحديث درجة الحرارة (التي تؤثر على انتشار السحابة عرضياً)
window.updateTemp = (val) => {
    window.ambientTemp = parseInt(val);
    const tempVal = document.getElementById('tempVal');
    if (tempVal) tempVal.textContent = val;
    
    if(window.activeMaterial) window.drawPlume(window.activeMaterial);
};

// --- 3. محرك مزامنة الطقس الحقيقي عبر GPS (OpenWeather API) ---
window.fetchLiveWeather = () => {
    if (!navigator.geolocation) return window.showNotif("المتصفح لا يدعم نظام GPS", "error");
    
    window.showNotif("جاري الاتصال بالأقمار الصناعية وجلب بيانات الميدان...", "info");
    
    navigator.geolocation.getCurrentPosition(async (pos) => {
        try {
            // استخدام مفتاح API مخصص للمنظومة
            const apiKey = "fc0251d9c7b05cb97cb548ec44aaedd6"; 
            const url = `https://api.openweathermap.org/data/2.5/weather?lat=${pos.coords.latitude}&lon=${pos.coords.longitude}&units=metric&appid=${apiKey}`;
            
            const res = await fetch(url);
            const data = await res.json();
            
            if (data.cod === 200) {
                // مزامنة كافة المعطيات مع المحاكي
                window.updateWindUI(data.wind.deg); // الاتجاه
                window.updateWindSpeed(Math.round(data.wind.speed * 3.6)); // السرعة (تحويل لمتر/ساعة)
                window.updateTemp(Math.round(data.main.temp)); // الحرارة
                
                window.showNotif("تمت مزامنة بيانات الطقس الحقيقية بنجاح", "success");
            }
        } catch (e) {
            window.showNotif("فشل الاتصال بخادم الطقس", "error");
        }
    }, () => {
        window.showNotif("يرجى تفعيل صلاحية الوصول للموقع (GPS)", "error");
    });
};



// وظيفة توليد شفرة عضو تبدأ بـ MEM
window.genMemberKey = (inputId) => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let k = "";
    for (let i = 0; i < 6; i++) {
        k += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    document.getElementById(inputId).value = "MEM-" + k;
};
