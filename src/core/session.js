// ES module — يعتمد على firebase-sdk.js، ويكشف ما تحتاجه الملفات الأخرى عبر window (انظر README).
import { initializeApp, deleteApp, doc, setDoc, getDoc, updateDoc, getAuth, createUserWithEmailAndPassword, signOut } from './firebase-sdk.js';
import { firebaseConfig, appId } from './firebase.js';
import { hashInput } from './firebase-init.js';

// ===== أداة ترحيل الحسابات الحالية إلى Firebase Authentication =====
// تُستخدم مرة واحدة لكل حساب قديم (قائد/عضو/إدارة)، من داخل Console (F12) وأنت مسجّل دخولاً كـ Master.
window.migrateAccountToAuth = async (opts) => {
    // opts = { email, password, role, docId }
    // role: 'master' | 'leader' | 'member'
    // docId: مطلوب لـ leader/member فقط = معرّف مستنده الحالي في subscribers/team_keys (window.activeKey سابقاً)
    if (!opts || !opts.email || !opts.password || !opts.role) {
        console.error('استخدم: window.migrateAccountToAuth({email, password, role, docId})');
        return;
    }
    const secondaryApp = initializeApp(firebaseConfig, 'migration_' + Date.now());
    const secondaryAuth = getAuth(secondaryApp);
    try {
        const cred = await createUserWithEmailAndPassword(secondaryAuth, opts.email, opts.password);
        const uid = cred.user.uid;
        const membershipData = { role: opts.role, createdAt: Date.now() };
        if (opts.role !== 'master') membershipData.docId = opts.docId;
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'memberships', uid), membershipData);
        await signOut(secondaryAuth);
        console.log('✅ تم إنشاء الحساب وربطه:', opts.email, '-> uid:', uid);
        return uid;
    } catch (e) {
        console.error('❌ فشل الترحيل:', opts.email, e.code || e.message);
    } finally {
        await deleteApp(secondaryApp).catch(() => {});
    }
};

// ===== تعيين/تغيير كود تسجيل الخروج لقائد أو عضو (تُستخدم من واجهة الشركة لاحقاً) =====
window.setLogoutCode = async (role, docId, newCode) => {
    const collName = role === 'member' ? 'team_keys' : 'subscribers';
    const ref = doc(db, 'artifacts', appId, 'public', 'data', collName, docId);
    const snap = await getDoc(ref);
    if (!snap.exists()) { window.showNotif('⛔ الحساب غير موجود', 'error'); return; }
    const data = snap.data();
    const isFirstTime = !data.logoutCodeHash;
    const allowed = typeof data.logoutChangesAllowed === 'number' ? data.logoutChangesAllowed : 1;

    if (!isFirstTime && allowed <= 0) {
        window.showNotif('⛔ استُنفد التغيير المجاني. تواصل مع مدير النظام لمنحك تغييراً إضافياً.', 'error');
        return;
    }

    const codeHash = await hashInput(newCode, MASTER_SALT);
    const update = { logoutCodeHash: codeHash };
    if (!isFirstTime) update.logoutChangesAllowed = allowed - 1;
    else update.logoutChangesAllowed = allowed;

    await updateDoc(ref, update);
    window.showNotif(isFirstTime ? '✅ تم تعيين كود الخروج' : `✅ تم تغيير كود الخروج (تبقّى ${allowed - 1} تغيير مجاني)`, 'success');
};

window.promptSetMyLogoutCode = () => {
    const code = prompt('أدخل كود الخروج الجديد (لن تتمكن من تغييره إلا بعدد محدود من المرات):');
    if (code === null || !code.trim()) return;
    window.setLogoutCode('leader', window.activeKey, code.trim());
};

// ===== منح تغييرات إضافية لكود الخروج (الإدارة فقط) =====
window.grantLogoutChanges = async (role, docId, extraChanges) => {
    const collName = role === 'member' ? 'team_keys' : 'subscribers';
    const ref = doc(db, 'artifacts', appId, 'public', 'data', collName, docId);
    const snap = await getDoc(ref);
    if (!snap.exists()) { window.showNotif('⛔ الحساب غير موجود', 'error'); return; }
    const current = snap.data().logoutChangesAllowed || 0;
    await updateDoc(ref, { logoutChangesAllowed: current + Number(extraChanges) });
    window.showNotif(`✅ أصبح لديه الآن ${current + Number(extraChanges)} تغيير متاح`, 'success');
};



// --- إدارة النوافذ المركزية ---
window.openWin = (id) => {

    document.getElementById('radialOverlay')?.classList.add('hidden');

    document.querySelectorAll('.app-window').forEach(w => w.classList.add('hidden'));

    document.getElementById('os_desktop')?.classList.add('hidden');

    const win = document.getElementById(id);

    if (win) { win.classList.remove('hidden'); win.classList.add('flex'); }

    if (id === 'winMap') setTimeout(window.initMap, 300);

    if (id === 'winImport') setTimeout(window.loadImportStats, 400);

    if (id === 'winConfig') setTimeout(window.loadSecurityLog, 400);

};

window.closeWin = (id) => {
    document.getElementById(id)?.classList.add('hidden');
    // winPayment يُغلق فقط دون goHome لأن التتبع يفتح بعده مباشرة
    if (id === 'winPayment') return;
    window.goHome();
};

window.radialSections = [
    { app:'app_erg', win:'winERG', label:'نظام الاستجابة', color:'#3b82f6', icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z"/>' },
    { app:'app_reps', win:'winReports', label:'سجل البلاغات', color:'#10b981', icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0"/>', badge:'reportsBadge' },
    { app:'app_map', win:'winMap', label:'رادار المواقع', color:'#0891b2', icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z"/>' },
    { app:'app_subs', win:'winSubs', label:'إدارة الشركات', color:'#e11d48', icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M15 9h3.75M15 12h3.75M15 15h3.75M4.5 19.5h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5zm6-10.125a1.875 1.875 0 11-3.75 0 1.875 1.875 0 013.75 0zm1.294 6.336a6.721 6.721 0 01-3.17.789 6.721 6.721 0 01-3.168-.789 3.376 3.376 0 016.338 0z"/>' },
    { app:'app_team', win:'winTeam', label:'إدارة الفريق', color:'#4f46e5', icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z"/>' },
    { app:'app_finance', win:'winFinance', label:'المالية والاشتراكات', color:'#10b981', icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z"/>' },
    { app:'app_import', win:'winUploadHub', label:'رفع البيانات', color:'#22d3ee', icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"/>' },
    { app:'app_cameo', win:'winCameo', label:'توافق التخزين-CAMEO', color:'#f59e0b', icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M9.75 3.104v5.714a2.25 2.25 0 01-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 014.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.393A9.065 9.065 0 0112 15a9.065 9.065 0 00-6.23-.693L5 14.5m14.8.8l1.402 1.402c1.232 1.232.65 3.318-1.067 3.611A48.309 48.309 0 0112 21c-2.773 0-5.491-.235-8.135-.687-1.718-.293-2.3-2.379-1.067-3.61L5 14.5"/>' },
    { app:'app_risk', win:'winRiskPermits', label:'تقييم مخاطر', color:'#f97316', icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25z"/>' },
    { app:'app_cloud', win:'winCloud', label:'الأرشيف الرقمي', color:'#64748b', icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 5.625c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125"/>' },
    { app:'app_config', win:'winConfig', label:'أمان النظام', color:'#ea580c', icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"/>' },
    { app:'app_dashboard', win:'winDashboard', label:'لوحة الإحصاء', color:'#8b5cf6', icon:'<path stroke-linecap="round" stroke-linejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"/>' }
];
