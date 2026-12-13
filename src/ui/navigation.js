// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { doc, setDoc, getDoc, query } from '../core/firebase-sdk.js';
import { appId } from '../core/firebase.js';

// ===== مزامنة إعدادات المستخدم مع Firestore: user_prefs/{docId} =====
window.PREF_SYNC_PREFIXES = ['erg_theme', 'erg_onboarding_seen_', 'chat_seen_'];
window._isSyncPref = (k) => window.PREF_SYNC_PREFIXES.some(p => k === p || k.startsWith(p));
window._prefId = () => (window.userRole === 'master') ? 'MASTER' : (window.activeSubKey || '');
window._prefDirty = {};
window._prefTimer = null;

window.savePref = (k, v) => {
    try { localStorage.setItem(k, v); } catch (e) {}
    if (!window._isSyncPref(k)) return;
    const id = window._prefId();
    if (!id) return;
    window._prefDirty[k] = String(v);
    clearTimeout(window._prefTimer);
    window._prefTimer = setTimeout(async () => {
        const data = window._prefDirty; window._prefDirty = {};
        try {
            await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'user_prefs', id),
                { ...data, updatedAt: Date.now() }, { merge: true });
        } catch (e) { console.warn('prefs push failed', e); }
    }, 3000);
};

window.pullPrefs = async () => {
    const id = window._prefId();
    if (!id) return;
    try {
        const snap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'user_prefs', id));
        if (!snap.exists()) {
            // أول مرة: ارفع الموجود محلياً ليصبح أساساً للمزامنة
            Object.keys(localStorage).forEach(k => { if (window._isSyncPref(k)) window.savePref(k, localStorage.getItem(k)); });
            return;
        }
        const d = snap.data();
        Object.keys(d).forEach(k => {
            if (!window._isSyncPref(k)) return;
            const local = localStorage.getItem(k);
            if (k.startsWith('chat_seen_')) { if (!local || Number(d[k]) > Number(local)) localStorage.setItem(k, d[k]); }
            else localStorage.setItem(k, d[k]);
        });
        const light = localStorage.getItem('erg_theme') === 'light';
        document.body.classList.toggle('light-mode', light);
        const btn = document.getElementById('themeBtn');
        if (btn) btn.textContent = light ? '☀️' : '🌙';
    } catch (e) { console.warn('prefs pull failed', e); }
};


// صفارة إنذار مولَّدة داخل التطبيق (لا تعتمد على رابط خارجي)
window.playAlertSiren = () => {
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        window._sirenCtx = window._sirenCtx || new Ctx();
        const ctx = window._sirenCtx;
        if (ctx.state === 'suspended') ctx.resume();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        gain.gain.value = 0.0001;
        osc.connect(gain);
        gain.connect(ctx.destination);
        const t0 = ctx.currentTime, dur = 3;
        for (let i = 0; i < 3; i++) {
            osc.frequency.setValueAtTime(600, t0 + i);
            osc.frequency.linearRampToValueAtTime(1100, t0 + i + 0.5);
            osc.frequency.linearRampToValueAtTime(600, t0 + i + 1);
        }
        gain.gain.exponentialRampToValueAtTime(0.25, t0 + 0.05);
        gain.gain.setValueAtTime(0.25, t0 + dur - 0.2);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.start(t0);
        osc.stop(t0 + dur);
    } catch (e) { console.warn('تعذر تشغيل الإنذار', e); }
};
// المتصفح يمنع الصوت قبل أول نقرة: نفعّل السياق عند أول لمسة أو نقرة
['click', 'touchstart', 'keydown'].forEach(ev => document.addEventListener(ev, () => {
    try {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!window._sirenCtx && C) window._sirenCtx = new C();
        if (window._sirenCtx && window._sirenCtx.state === 'suspended') window._sirenCtx.resume();
    } catch (e) {}
}, { once: true }));

// --- محرك تشغيل النظام والواجهة (محدث بقوة الإظهار) ---
window.launchOS = (role, key, msg) => {
    window._loginGuard?.reset();
    // تحديد نوع الجلسة
    // تحديد نوع الجلسة
    const _keepTrial = window.isTrial === true;
    window.isTrial = _keepTrial;
    if (!window.trialDaysLeft) window.trialDaysLeft = 0;

// فحص انتهاء صلاحية الاشتراك
    if (role === 'leader') {
        const sub = window.subscribers?.find(s => s.id === key || s.secretKey === key);
        if (sub && sub.expiryDate) {
            const expiry = new Date(sub.expiryDate);
            const now = new Date();
            const daysLeft = Math.ceil((expiry - now) / (1000 * 60 * 60 * 24));
            if (daysLeft < 0) {
                window.showNotif("⛔ انتهت صلاحية اشتراكك. تواصل مع المدير لتجديده.", "error");
                return;
            } else if (daysLeft <= 7) {
                setTimeout(() => {
                    window.showNotif(`⚠️ تنبيه: ينتهي اشتراكك خلال ${daysLeft} أيام`, "error");
                }, 2000);
            }
        }
    }




    // جدولة فحص دوري كل ساعة للتحقق من انتهاء الصلاحية
    if (role === 'leader') {
        if (window._expiryCheckInterval) clearInterval(window._expiryCheckInterval);
        window._expiryCheckInterval = setInterval(async () => {
            try {
                const subRef = doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', key);
                const subSnap = await getDoc(subRef);
                if (subSnap.exists()) {
                    const data = subSnap.data();
                    if (!data.isPaid || data.status !== 'active') {
                        clearInterval(window._expiryCheckInterval);
                        window.showNotif("⛔ تم إيقاف اشتراكك. سيتم تسجيل الخروج.", "error");
                        window.sendPushNotif('انتهاء الاشتراك', 'تم إيقاف اشتراكك من قِبل المدير');
                        setTimeout(() => {
                            localStorage.removeItem('app_activation_key');
                            location.reload();
                        }, 3000);
                        return;
                    }
                    if (data.expiryDate) {
                        const daysLeft = Math.ceil((new Date(data.expiryDate) - new Date()) / (1000 * 60 * 60 * 24));
                        if (daysLeft < 0) {
                            clearInterval(window._expiryCheckInterval);
                            window.showNotif("⛔ انتهت صلاحية اشتراكك. سيتم تسجيل الخروج.", "error");
                            setTimeout(() => { location.reload(); }, 3000);
                        } else if (daysLeft <= 3) {
                            window.showNotif(`⚠️ تحذير: ينتهي اشتراكك خلال ${daysLeft} أيام`, "error");
                        }
                    }
                }
            } catch(e) { console.warn('Expiry check failed'); }
        }, 3600000); // كل ساعة
    }




    window.userRole = role; 
    window.activeSubKey = key; 
    localStorage.setItem('erg_sub_key', key); 
    
    // إخفاء شاشة الدخول بقوة لمنع أي تداخل بصري
    const lockScreen = document.getElementById('lockScreen') || document.getElementById('winLogin');
    if(lockScreen) {
        lockScreen.classList.replace('flex', 'hidden');
        lockScreen.style.display = 'none';
        document.body.classList.add('desktop-active'); 
    }
    window.showNotif(msg, "success");
    setTimeout(() => {
        if (window.logActivity) window.logActivity('login', `دخول ${role} — ${new Date().toLocaleString('ar-SA')}`);
    }, 500);

    // تطبيق الصلاحيات
    window.applyOSUI();
    // تحديث لوحة الترحيب باسم المستخدم الصحيح
    const _nameEl = document.getElementById('welcomeName');
    const _roleEl = document.getElementById('welcomeRole');
    if (_nameEl) {
        if (role === 'master') _nameEl.textContent = 'الدعم والصيانة - الإدارة';
        else if (role === 'leader') _nameEl.textContent = (window.isCompanyOwner === true ? window.myCompanyName : window.myLeaderName) || 'القائد الميداني';
        else _nameEl.textContent = window.myMemberName || 'العضو الميداني';
    }
    if (_roleEl) {
        if (role === 'master') _roleEl.textContent = '⚡ Master — Full System Access';
        else if (role === 'leader') _roleEl.textContent = '🎖️ Field Leader — Command Active';
        else _roleEl.textContent = '👤 Field Member — ERG Access';
    }

    // التوجيه: العضو يذهب فوراً للنظام، المدير والقائد لسطح المكتب الرئيسي
                window.renderLauncher?.();   // إظهار الأيقونات الصحيحة حسب الصلاحية — لكل الأدوار (قائد، مالك، مدير، عضو)
    if(role === 'member') {
        window.openWin('winERG');
    } else {
        window.openWin('os_desktop');
    }

    window.pullPrefs().finally(() => setTimeout(() => window.showOnboardingTour?.(role), 700));
// شريط تنبيه التجربة
    if (role === 'leader' && window.isTrial) {
        setTimeout(() => {
            const bar = document.getElementById('trialBar');
            if (bar) {
                bar.classList.remove('hidden');
                document.getElementById('trialDaysLeftDisplay').textContent = window.trialDaysLeft;
            }
        }, 1000);
    }

    // إظهار زر التجديد إذا كان الاشتراك ينتهي خلال 30 يوم
    if (role === 'leader') {
        setTimeout(() => {
            const sub = window.subscribers?.find(s => s.id === key);
            if (sub?.expiryDate) {
                const daysLeft = Math.ceil((new Date(sub.expiryDate) - new Date()) / (1000*60*60*24));
                if (daysLeft <= 30 && (window.isCompanyOwner || window.myCompanyId === key)) {
                    document.getElementById('renewalBtn')?.classList.remove('hidden');
                }
            }
        }, 2000);
    }

window.initAutoLock();


    if(typeof startDataSync === "function") startDataSync(); 
// فحص الاشتراكات المنتهية للمدير
if (window.userRole === 'master') {
    setTimeout(window.checkExpiringSubscriptions, 3000);
}


};


// ===== ملء الشاشة (زر دائم في الشريط العلوي + دخول تلقائي بعد تسجيل الدخول) =====
window.fsSupported = () => !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
window.fsActive = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
window._fsStandalone = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;

window.fsEnter = () => {
    const el = document.documentElement;
    try {
        const p = (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
        return (p && p.then) ? p.then(() => true).catch(() => false) : Promise.resolve(true);
    } catch (e) { return Promise.resolve(false); }
};
window.fsExit = () => {
    try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) {}
};
window.toggleFullscreen = () => {
    window._fsDisarm();
    if (window.fsActive()) window.fsExit(); else window.fsEnter();
};

// تحديث شكل الزر حسب الحالة
window.fsSync = () => {
    const on = window.fsActive();
    document.getElementById('fsIconEnter')?.classList.toggle('hidden', on);
    document.getElementById('fsIconExit')?.classList.toggle('hidden', !on);
    const b = document.getElementById('fsBtn');
    if (b) { b.title = on ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'; b.setAttribute('aria-label', b.title); }
};
document.addEventListener('fullscreenchange', window.fsSync);
document.addEventListener('webkitfullscreenchange', window.fsSync);
// الأجهزة التي لا تدعم الميزة (مثل متصفح iPhone) لا يظهر فيها الزر
if (!window.fsSupported()) document.getElementById('fsBtn')?.classList.add('hidden');

// المتصفحات تشترط لمسة حديثة من المستخدم: إن رُفض الطلب نكرره عند أول نقرة/لمسة/مفتاح
window._fsDisarm = () => {
    if (!window._fsHandler) return;
    ['click', 'touchend', 'keydown'].forEach(t => document.removeEventListener(t, window._fsHandler, true));
    window._fsHandler = null;
};
window._fsArm = () => {
    window._fsDisarm();
    window._fsHandler = (e) => {
        window._fsDisarm();
        if (e.target && e.target.closest && e.target.closest('#fsBtn')) return; // الزر نفسه يتولى الأمر
        if (!window.fsActive()) window.fsEnter();
    };
    ['click', 'touchend', 'keydown'].forEach(t => document.addEventListener(t, window._fsHandler, true));
};
window.autoFullscreen = async () => {
    if (!window.fsSupported() || window.fsActive() || window._fsStandalone()) return;
    if (await window.fsEnter()) return;
    window._fsArm();
};

// كل مسارات الدخول (مدير، قائد، شركة، عضو) تمر عبر launchOS: نلفّها لطلب ملء الشاشة في أول لحظة
const _origLaunchOS = window.launchOS;
window.launchOS = (role, key, msg) => {
    window.autoFullscreen();
    return _origLaunchOS(role, key, msg);
};



window.applyOSUI = () => {
    window.applyFeatureVisibility?.();
    const b = document.getElementById('roleBadge');
    const desktop = document.getElementById('os_desktop');
    const statusDot = document.getElementById('statusDot');
    
    // قائمة بجميع الأيقونات
    const allAppIds = ['app_erg', 'app_reps', 'app_map', 'app_subs', 'app_team', 'app_cloud', 'app_config', 'app_import', 'app_dashboard', 'app_finance', 'app_cameo', 'app_risk'];

    // 1. إخفاء جميع الأيقونات كإجراء أمني وافتراضي باستخدام (Style) مباشر
    allAppIds.forEach(id => {
        const el = document.getElementById(id);
        if(el) el.style.display = 'none';
    });

    // --- 1. بروتوكول العضو الميداني (دخول مباشر لشاشة العمل) ---
    if(window.userRole === 'member') {
        if(b) {
            b.className = "px-5 py-1.5 rounded-full font-black italic text-[10px] bg-cyan-600 text-white shadow-[0_0_15px_rgba(6,182,212,0.4)] uppercase tracking-widest animate-pulse";
            b.textContent = "عضو استجابة نشط";
        }
        if(statusDot) statusDot.className = "w-2 h-2 rounded-full bg-cyan-500 animate-pulse shadow-[0_0_10px_#06b6d4]";
        document.body.setAttribute('data-role', 'member');
        if(desktop) desktop.style.background = `
            radial-gradient(ellipse at 50% 0%, rgba(6, 182, 212, 0.25) 0%, transparent 55%),
            radial-gradient(ellipse at 0% 100%, rgba(37, 99, 235, 0.20) 0%, transparent 50%),
            radial-gradient(ellipse at 100% 50%, rgba(6, 182, 212, 0.12) 0%, transparent 40%),
            linear-gradient(160deg, #050f1a 0%, #071426 40%, #050f1a 100%)`;
const ergCloseBtn = document.querySelector('#winERG button[onclick*="goHome"]');
        if(ergCloseBtn) ergCloseBtn.style.display = 'none';

        // إظهار بانر الترحيب الشخصي
        const banner = document.getElementById('memberWelcomeBanner');
        const nameEl = document.getElementById('memberWelcomeName');
        if(banner) banner.classList.replace('hidden', 'flex');
        if(nameEl) nameEl.textContent = window.myMemberName || 'عضو ميداني';


setTimeout(() => {
    document.getElementById('chatBtn')?.classList.remove('hidden');
    // عداد الفريق
    const sub = window.subscribers?.find(s => s.id === window.activeSubKey);
    if (sub) {
        const counter = document.getElementById('leaderTeamCounter');
        const countEl = document.getElementById('leaderMemberCount');
        const maxEl = document.getElementById('leaderMaxCount');
        const myTeam = (window.teamMembers || []).filter(m => m.parentKey === window.activeSubKey);
        if (counter) counter.classList.remove('hidden');
        if (countEl) countEl.textContent = myTeam.length;
        if (maxEl) maxEl.textContent = sub.maxMembers || 5;
    }
}, 1500);

    }



    // --- 2. بروتوكول القائد (الاستجابة، البلاغات، الرادار فقط) ---
    else if(window.userRole === 'leader') {
        document.body.setAttribute('data-role', 'leader');
        if(desktop) desktop.style.background = `
            radial-gradient(ellipse at 50% 0%, rgba(16, 185, 129, 0.25) 0%, transparent 55%),
            radial-gradient(ellipse at 0% 100%, rgba(5, 150, 105, 0.20) 0%, transparent 50%),
            radial-gradient(ellipse at 100% 50%, rgba(6, 182, 212, 0.12) 0%, transparent 40%),
            linear-gradient(160deg, #071a10 0%, #0a1f14 40%, #071a10 100%)`;

// إظهار أيقونات القائد بالكامل حسب مزايا باقته — كل تطبيق (حالي أو مستقبلي) مرتبط تلقائيًا بميزة
        const feats = window.myFeatures; // null = اشتراك يدوي = كل مزايا القائد العادية متاحة (لا تشمل أيقونات المدير أبداً)
        const hasFeature = (key) => !feats || feats[key] === true;
        window.FEATURE_APPS.forEach(f => {
            const el = document.getElementById(f.app);
            if (el) el.style.display = hasFeature(f.key) ? 'flex' : 'none';
        });

        // إجراء أمني قطعي: إخفاء أيقونات المدير حتماً عن أي قائد، بغض النظر عن أي خطأ محتمل بالبيانات
        (window.MASTER_ONLY_APPS || ['app_subs','app_finance','app_cloud','app_config','app_import']).forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });

        if(b) {
            b.className = "px-5 py-1.5 rounded-full font-black italic text-[10px] bg-emerald-600 text-white shadow-[0_0_15px_rgba(16,185,129,0.5)] uppercase tracking-widest";
            b.textContent = (window.isCompanyAccountOnly === true) ? "حساب الشركة" : "قائد وحدة ميدانية";
                        if (!document.getElementById('companyOnlyCss')) {
                const st = document.createElement('style'); st.id = 'companyOnlyCss';
                st.textContent = '.company-only button[onclick*="openAddMemberModal"]{display:none !important;}';
                document.head.appendChild(st);
            }
        }
        if(statusDot) statusDot.className = "w-2 h-2 rounded-full bg-emerald-500 animate-pulse shadow-[0_0_10px_#10b981]";
        setTimeout(() => {
    document.getElementById('chatBtn')?.classList.remove('hidden');
}, 500);

        document.querySelectorAll('.app-icon-wrapper').forEach(w => w.style.borderColor = "rgba(16, 185, 129, 0.3)");
    }

    // --- 3. بروتوكول الدعم والصيانة - الإدارة (صلاحيات كاملة) ---
    else if(window.userRole === 'master') {
        document.body.setAttribute('data-role', 'master');
        if(desktop) desktop.style.background = `
            radial-gradient(ellipse at 50% 0%, rgba(245, 158, 11, 0.25) 0%, transparent 55%),
            radial-gradient(ellipse at 0% 100%, rgba(220, 38, 38, 0.18) 0%, transparent 50%),
            radial-gradient(ellipse at 100% 50%, rgba(251, 191, 36, 0.12) 0%, transparent 40%),
            linear-gradient(160deg, #1a1205 0%, #1f1708 40%, #1a1205 100%)`;

        // إظهار كافة الأيقونات للمدير (باستثناء فريق الأعضاء الذي دمجناه سابقاً)
        allAppIds.forEach(id => {
            if(id !== 'app_team') {
                const el = document.getElementById(id);
                if(el) el.style.display = 'flex';
            }
        });

        if(b) {
            b.className = "px-5 py-1.5 rounded-full font-black italic text-[10px] bg-amber-500 text-black shadow-[0_0_15px_rgba(245,158,11,0.5)] uppercase tracking-widest";
            b.textContent = "الدعم والصيانة - الإدارة";
        }
        if(statusDot) statusDot.className = "w-2 h-2 rounded-full bg-amber-500 animate-pulse shadow-[0_0_10px_#fbbf24]";
        
        document.querySelectorAll('.app-icon-wrapper').forEach(w => w.style.borderColor = "rgba(245, 158, 11, 0.3)");
    }

    // إظهار زر الإغلاق للمدير والقائد فقط للتنقل بين النوافذ
    if(window.userRole !== 'member') {
        const ergCloseBtn = document.querySelector('#winERG button[onclick*="goHome"]');
        if(ergCloseBtn) ergCloseBtn.style.display = 'flex';
    }
};



window.renderLauncher = () => { 
    const M = window.userRole === 'master', 
          L = window.userRole === 'leader',
          MB = window.userRole === 'member'; 

    const D = (i, c) => { 
        const e = document.getElementById(i); 
        if (e) e.style.display = c ? 'flex' : 'none'; 
    }; 

    // المدير: كل الأيقونات
    // القائد: ERG + فريقه + بلاغاته + خريطته + تقاريره فقط
    // العضو: ERG فقط
    D('app_erg',       true);           // الجميع
    D('app_team',      M || L);         // مدير وقائد (كل قائد يرى فريقه فقط)
    D('app_reps',      M || L);         // مدير وقائد (كل قائد يرى بلاغاته فقط)
    D('app_map',       M || L);         // مدير وقائد (كل قائد يرى موقع فريقه فقط)
       D('app_subs',      M);              // مدير فقط
    D('app_finance',   M);              // مدير فقط
    D('app_cloud',     M);              // مدير فقط
    D('app_config',    M);              // مدير فقط
    D('app_import',    M);              // مدير فقط
    D('app_dashboard', M);              // مدير فقط
    D('app_emergency', MB);             // العضو فقط — بلاغ طارئ
    D('app_myCompany', L && window.isCompanyOwner === true); // مالك الشركة فقط
    D('app_myProfile', L); // يظهر لكل قائد — مالك أو تابع (المحتوى يختلف حسب الحالة)
        // تحديث لوحة الترحيب
    const nameEl = document.getElementById('welcomeName');
    const roleEl = document.getElementById('welcomeRole');
    if (nameEl) {
        if (M) nameEl.textContent = 'الدعم والصيانة - الإدارة';
        else if (L) nameEl.textContent = (window.isCompanyOwner === true ? window.myCompanyName : window.myLeaderName) || 'القائد الميداني';
        else nameEl.textContent = window.myMemberName || 'العضو الميداني';
    }
    if (roleEl) {
        if (M) roleEl.textContent = '⚡ Master — Full System Access';
        else if (L) roleEl.textContent = (window.isCompanyAccountOnly === true) ? '🏢 Company Account — Administration' : '🎖️ Field Leader — Command Active';
        else roleEl.textContent = '👤 Field Member — ERG Access';
    }
// تحميل إحصائيات سطح المكتب
    setTimeout(window.loadDesktopStats, 600);
};






// --- محرك البحث الذكي (UN & Name) ---
window.handleSearch = () => {
    const query = document.getElementById('sInput').value.trim().toLowerCase();
    const dropdown = document.getElementById('drop');
    
    if (query.length < 1) {
        dropdown.classList.add('hidden');
        return;


    }

    // 2. تصفية البيانات (البحث برقم الأمم المتحدة أو اسم المادة)
const mode = window.searchMode || 'un';
    const results = window.appData.filter(m => {
        if (mode === 'un')    return (m.un   || m.UN   || '').toString().toLowerCase().includes(query);
        if (mode === 'name')  return (m.name || m.Name || '').toLowerCase().includes(query);
        if (mode === 'class') return (m.class|| m.Class|| '').toLowerCase().includes(query);
        if (mode === 'cas')   return (m.cas  || m.CAS  || '').toString().toLowerCase().includes(query);
        // افتراضي: بحث شامل
        return (m.un || m.UN || '').toString().includes(query) ||
               (m.name || m.Name || '').toLowerCase().includes(query);
    });
    const filteredForDisplay = results; // للاستخدام أدناه

    // 3. بناء قائمة النتائج
    if (results.length > 0) {
        dropdown.innerHTML = results.map(item => `
            <div onclick="window.pickMat('${escJs(item.un || item.UN)}')" 
                 class="p-5 border-b border-white/5 cursor-pointer hover:bg-white/10 flex justify-between items-center transition-all group">
                <span class="bg-blue-600/20 text-blue-400 group-hover:bg-blue-600 group-hover:text-white px-4 py-1.5 rounded-full text-[11px] font-black tracking-widest font-mono">
                    UN ${esc(item.un || item.UN)}
                </span>
                <span class="text-sm font-bold text-white group-hover:text-blue-400 transition-colors italic">
                    ${esc(item.name || item.Name)}
                </span>
            </div>
        `).join('');
        dropdown.classList.remove('hidden');
    } else {
        dropdown.innerHTML = `<div class="p-6 text-center text-slate-500 italic">لا توجد نتائج مطابقة..</div>`;
        dropdown.classList.remove('hidden');
    }
};
