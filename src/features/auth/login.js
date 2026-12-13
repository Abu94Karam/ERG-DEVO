// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { doc, getDoc, updateDoc, signInWithCustomToken, signInWithEmailAndPassword, signOut } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';
import { hashInput, auth } from '../../core/firebase-init.js';

// ===== الدخول عبر بوابة الخادم (Vercel) للقائد والعضو =====
// مرحلة انتقالية: يعمل فقط إذا فُعّل للتجربة (localStorage.erg_srv_login = '1') أو إذا صارت القيمة الافتراضية true.
// عند تعذّر الخادم (غير منشور/لا اتصال/خطأ 5xx) يرجع تلقائياً إلى الطريقة القديمة.
window.SERVER_LOGIN_DEFAULT = false;

window.askCompanyOtpCode = () => new Promise((resolve) => {
    window._companyOtp = { collect: true, resolve };
    const t = document.getElementById('otpModalTitle');
    const s2 = document.getElementById('otpModalSubtitle');
    if (t) t.textContent = '🛡️ تأكيد دخول الشركة';
    if (s2) s2.textContent = 'أدخل الرمز من تطبيق Google Authenticator';
    const inp = document.getElementById('otpInput');
    if (inp) inp.value = '';
    document.getElementById('otpModal')?.classList.replace('hidden', 'flex');
    const watch = setInterval(() => {
        if (!window._companyOtp) { clearInterval(watch); return; }
        const m = document.getElementById('otpModal');
        if (m && m.classList.contains('hidden')) {
            clearInterval(watch);
            const c = window._companyOtp; window._companyOtp = null; c.resolve(false);
        }
    }, 300);
});


// ===== دخول الإدارة بالرمز عبر الخادم (/api/admin-login) =====
window.adminApi = async (payload) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
        const r = await fetch('/api/admin-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: ctrl.signal });
        let j = {}; try { j = await r.json(); } catch (e) {}
        return { status: r.status, body: j };
    } catch (e) { return { status: 0, body: { error: 'network' } }; }
    finally { clearTimeout(timer); }
};
// الخدمة غير منشورة (404) أو لا اتصال: نعود للطريقة المحلية القديمة (تعمل فقط حين legacyMode = true)
window.adminApiMissing = (r) => r.status === 404 || r.status === 0;
window.adminApiFail = (r) => {
    const e = (r.body && r.body.error) || '';
    const msgs = {
        invalid: '⛔ كود الإدارة غير صحيح',
        bad_otp: '⛔ رمز المصادقة غير صحيح',
        stage_required: '⛔ أعد التحقق من البداية',
        too_many_attempts: '⛔ محاولات خاطئة كثيرة. أعد المحاولة بعد ' + ((r.body && r.body.retryAfter) || 900) + ' ثانية',
        not_configured: '⛔ إعدادات الخادم غير مكتملة',
        no_admin_uid: '⛔ لم يُحدَّد حساب المدير على الخادم'
    };
    if (e === 'invalid' || e === 'bad_otp') window._loginGuard.fail();
    const msg = msgs[e] || '⛔ تعذّر الدخول';
    const label = document.getElementById('loginMsg'); if (label) label.innerText = msg;
    window.showNotif(msg, 'error');
};
window.adminOtpOpen = (phase) => {
    window._adminOtpPhase = phase;
    const t = document.getElementById('otpModalTitle'), s = document.getElementById('otpModalSubtitle');
    if (t) t.textContent = phase === 1 ? '🔐 التحقق الأول' : '🛡️ التحقق النهائي';
    if (s) s.textContent = phase === 1 ? 'أدخل كود Google Authenticator للمتابعة' : 'أدخل كود Google Authenticator للدخول النهائي';
    document.getElementById('otpInput').value = '';
    document.getElementById('otpModal').classList.replace('hidden', 'flex');
};
window.adminFinish = async (token) => {
    try { await signInWithCustomToken(auth, token); }
    catch (e) { window.showNotif('⛔ تعذّر إكمال الدخول', 'error'); return; }
    window._adminStage = '';
    window._loginGuard.reset();
    window.activeKey = 'MASTER_SESSION';
    return window.launchOS('master', 'MASTER_SESSION', 'دخول الدعم والصيانة - الإدارة');
};

window.serverLogin = async (type, key) => {
    window._serverVerified = false;
    let on = window.SERVER_LOGIN_DEFAULT === true;
    try { if (localStorage.getItem('erg_srv_login') === '1') on = true; } catch (e) {}
    if (!on) return 'legacy';

    const callApi = async (otp) => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        try {
            const r = await fetch('/api/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ type, key, deviceId: getDeviceId(), otp }),
                signal: ctrl.signal
            });
            let j = {};
            try { j = await r.json(); } catch (e) {}
            return { status: r.status, body: j };
        } finally { clearTimeout(timer); }
    };

    try {
        let res = await callApi();
        if (res.status === 200 && res.body && res.body.needOtp) {
            const code = await window.askCompanyOtpCode();
            if (!code) return 'fail';
            res = await callApi(code);
        }
        if (res.status === 200 && res.body && res.body.ok && res.body.token) {
            await signInWithCustomToken(auth, res.body.token);
            window._serverVerified = true;
            return 'ok';
        }
        if (res.status === 401 || res.status === 403 || res.status === 429) {
            const e = (res.body && res.body.error) || '';
            const msgs = {
                invalid: type === 'leader' ? 'كود القائد غير صحيح' : 'كود العضو غير صحيح',
                inactive: '⛔ الاشتراك غير مفعل أو منتهي',
                expired: '⛔ الاشتراك غير مفعل أو منتهي',
                device_limit: '⛔ تم الوصول للحد الأقصى من الأجهزة (2). تواصل مع الإدارة.',
                device_locked: '⛔ الكود مقفل على جهاز آخر. تواصل مع الإدارة.',
                bad_otp: '⛔ رمز المصادقة غير صحيح',
                no_totp: '⛔ لم يُفعَّل مفتاح المصادقة لهذه الشركة. تواصل مع الإدارة.',
                too_many_attempts: '⛔ محاولات خاطئة كثيرة. أعد المحاولة بعد ' + ((res.body && res.body.retryAfter) || 900) + ' ثانية'
            };
            if (e === 'invalid' || e === 'bad_otp') window._loginGuard.fail();
            const msgLabel = document.getElementById('loginMsg');
            if (msgLabel) msgLabel.innerText = msgs[e] || '⛔ تعذّر الدخول';
            window.showNotif(msgs[e] || '⛔ تعذّر الدخول', 'error');
            return 'fail';
        }
        return 'legacy';   // 404 / 5xx / رد غير مفهوم → الطريقة القديمة
    } catch (e) {
        console.warn('serverLogin fallback:', e && e.message);
        return 'legacy';   // لا اتصال بالخادم → الطريقة القديمة
    }
};





// رمز المصادقة الثنائية لحساب الشركة (Google Authenticator)
window.requestCompanyOtp = (secret) => new Promise((resolve) => {
    window._companyOtp = { secret, resolve };
    const t = document.getElementById('otpModalTitle');
    const s = document.getElementById('otpModalSubtitle');
    if (t) t.textContent = '🛡️ تأكيد دخول الشركة';
    if (s) s.textContent = 'أدخل الرمز من تطبيق Google Authenticator';
    const inp = document.getElementById('otpInput');
    if (inp) inp.value = '';
    document.getElementById('otpModal')?.classList.replace('hidden', 'flex');
    const watch = setInterval(() => {
        if (!window._companyOtp) { clearInterval(watch); return; }
        const m = document.getElementById('otpModal');
        if (m && m.classList.contains('hidden')) {
            clearInterval(watch);
            const c = window._companyOtp; window._companyOtp = null; c.resolve(false);
        }
    }, 300);
});

window.activateApp = async () => {
    const emailField = document.getElementById('loginEmailInput');
    const emailVal = emailField ? emailField.value.trim() : '';
    if (emailVal) {
        return window.activateAppByEmail();
    }
    const loginType = window._loginType;
    if (!loginType) return;

    let key = "";
    if (loginType === 'admin') {
        key = document.getElementById('activationInput').value.trim();
    } else {
        const suffix = document.getElementById('activationInputSuffix').value.trim();
        if (!suffix) return;
        const prefix = (loginType === 'leader') ? 'LDR-' : 'MEM-';
        key = prefix + suffix;
    }

    const msgLabel = document.getElementById('loginMsg'); 
    if(!key) return;
    const _lockSec = window._loginGuard.remaining();
    if (_lockSec > 0) { window.showNotif('⛔ محاولات خاطئة كثيرة. أعد المحاولة بعد ' + _lockSec + ' ثانية', 'error'); return; }

    // مؤشر تحميل على الزر
    const loginBtn = document.querySelector('[onclick="window.activateApp()"]');
    if (loginBtn) { loginBtn.textContent = '⏳ جاري التحقق...'; loginBtn.setAttribute('disabled',''); }
    
    if(msgLabel) {
        msgLabel.innerText = "جاري فحص بروتوكول الوصول والتشفير...";
        msgLabel.style.color = "#06b6d4";
    }

    try {
        // === مسار الإدارة فقط ===
        if (loginType === 'admin') {
            if (!window._adminServerOff) {
                const r = await window.adminApi({ step: 2, code: key, stage: window._adminStage || '' });
                if (window.adminApiMissing(r)) { window._adminServerOff = true; }
                else {
                    if (loginBtn) { loginBtn.textContent = 'دخول ←'; loginBtn.removeAttribute('disabled'); }
                    if (r.status === 200 && r.body && r.body.ok && r.body.needOtp) {
                        window._adminStage = r.body.stage || '';
                        window.adminOtpOpen(2);
                    } else if (r.status === 200 && r.body && r.body.ok && r.body.token) {
                        return window.adminFinish(r.body.token);
                    } else if (r.body && r.body.error === 'stage_required') {
                        window.showNotif('⛔ ابدأ بالتحقق الأول بتطبيق المصادقة', 'error');
                        window.adminOtpOpen(1);
                    } else {
                        window.adminApiFail(r);
                    }
                    return;
                }
            }
            let inputHash = "";
            const saltExists = typeof MASTER_SALT !== 'undefined' && MASTER_SALT !== "";
            const hashExists = typeof MASTER_HASH !== 'undefined' && MASTER_HASH !== "";

            if (saltExists) {
                inputHash = await hashInput(key, MASTER_SALT);
            }

            if (!saltExists || !hashExists) {
                if(msgLabel) msgLabel.innerText = "⏳ يرجى الانتظار، جاري تحميل إعدادات الأمان...";
                window.showNotif("النظام لم يكتمل تحميله بعد، أعد المحاولة بعد ثانية", "error");
                if (loginBtn) { loginBtn.textContent = 'دخول ←'; loginBtn.removeAttribute('disabled'); }
                return;
            }

            if (inputHash === MASTER_HASH) {
                const isAuthEnabled = window.AUTH_APP_ENABLED || false;
                if (isAuthEnabled) {
                    window._adminOtpPhase = 2;
                    const otpTitle = document.getElementById('otpModalTitle');
                    const otpSub = document.getElementById('otpModalSubtitle');
                    if (otpTitle) otpTitle.textContent = '🛡️ التحقق النهائي';
                    if (otpSub) otpSub.textContent = 'أدخل كود Google Authenticator للدخول النهائي';
                    document.getElementById('otpInput').value = '';
                    document.getElementById('otpModal').classList.replace('hidden', 'flex');
                } else {
                    return window.launchOS('master', 'MASTER_SESSION', "دخول الدعم والصيانة - الإدارة");
                }
                return;
            }

            if(msgLabel) msgLabel.innerText = "⛔ كود الإدارة غير صحيح";
            window._loginGuard.fail();
            window.showNotif("كود الإدارة غير صحيح", "error");
            if (loginBtn) { loginBtn.textContent = 'دخول ←'; loginBtn.removeAttribute('disabled'); }
            return;
        }

        // === مسار القائد فقط ===
        if (loginType === 'leader') {
            const inputHash = await hashInput(key, MASTER_SALT);
const _sv = await window.serverLogin('leader', key);
            if (_sv === 'fail') return;
            let subRef = doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', inputHash || "NO_HASH");
            let subSnap = await getDoc(subRef);

            if(!subSnap.exists()) {
                subRef = doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', key);
                subSnap = await getDoc(subRef);
            }

            if(subSnap.exists()){
                const subData = subSnap.data();
                if (!subData.isPaid || subData.status !== 'active') {
                    if(msgLabel) msgLabel.innerText = "⛔ الاشتراك غير مفعل. تواصل مع المدير.";
                    window.showNotif("⛔ الاشتراك غير مفعل أو منتهي", "error");
                    return;
                }

                // تأكيد ثانٍ لحساب الشركة الإداري برمز Google Authenticator
                if (!window._serverVerified && subData.isCompanyOwner === true && subData.isLeader === false) {
                    if (!subData.totpSecret) {
                        window.showNotif("⛔ لم يُفعَّل مفتاح المصادقة لهذه الشركة. تواصل مع الإدارة.", "error");
                        if (loginBtn) { loginBtn.textContent = 'دخول ←'; loginBtn.removeAttribute('disabled'); }
                        return;
                    }
                    if (msgLabel) msgLabel.innerText = "🔐 أدخل رمز Google Authenticator...";
                    const _okT = await window.requestCompanyOtp(subData.totpSecret);
                    if (!_okT) {
                        if (loginBtn) { loginBtn.textContent = 'دخول ←'; loginBtn.removeAttribute('disabled'); }
                        return;
                    }
                }
                // فحص بصمة الجهاز — يسمح بحد أقصى جهازين لكل قائد
                const myDeviceId = getDeviceId();
                const registeredDevices = Array.isArray(subData.deviceIds) ? subData.deviceIds : (subData.deviceId ? [subData.deviceId] : []);

                if (!registeredDevices.includes(myDeviceId)) {
                    if (registeredDevices.length >= 2) {
                        if(msgLabel) msgLabel.innerText = "⛔ هذا الكود مستخدم على جهازين بالفعل. تواصل مع الدعم والصيانة لتصفير أحد الأجهزة.";
                        window.showNotif("⛔ تم الوصول للحد الأقصى من الأجهزة (2). تواصل مع الإدارة.", "error");
                        return;
                    }
                    const updatedDevices = [...registeredDevices, myDeviceId];
                    try {
                        await updateDoc(subRef, { deviceIds: updatedDevices });
                    } catch(e) { console.warn('فشل تسجيل بصمة الجهاز', e); }
                }

                window.activeKey = subSnap.id;
                window.myLeaderName = subData.ownerName || "قائد ميداني";
                window.myFeatures = subData.features || null;
                window._leaderSubKey = subSnap.id;
                window.myMemberFeatures = null;
                window.myCompanyId = subData.companyId || subSnap.id;
                window.isCompanyOwner = subData.isCompanyOwner === true;
                window.myCompanyName = subData.companyName || subData.ownerName || "";
                window.isCompanyAccountOnly = (subData.isCompanyOwner === true && subData.isLeader === false);
                window.listenLeaderEmergencies(subSnap.id);
                return window.launchOS('leader', subSnap.id, "تم التحقق: أهلاً بك أيها القائد");
            }

            if(msgLabel) msgLabel.innerText = "⛔ كود القائد غير صحيح أو غير مسجل";
            window._loginGuard.fail();
            window.showNotif("كود القائد غير صحيح", "error");
            return;
        }

        // === مسار العضو الميداني فقط ===
        if (loginType === 'member') {
            const inputHash = await hashInput(key, MASTER_SALT);
const _sv = await window.serverLogin('member', key);
            if (_sv === 'fail') return;
            let memRef = doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', inputHash || "NO_HASH");
            let memSnap = await getDoc(memRef);

            if(!memSnap.exists()) {
                memRef = doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', key);
                memSnap = await getDoc(memRef);
            }

            if(memSnap.exists()){
                const d = memSnap.data();

                const myDeviceId = getDeviceId();
                if (d.deviceId && d.deviceId !== myDeviceId) {
                    if(msgLabel) msgLabel.innerText = "⛔ هذا الكود مرتبط بجهاز آخر. تواصل مع الدعم والصيانة لتصفيره.";
                    window.showNotif("⛔ الكود مقفل على جهاز آخر. تواصل مع الإدارة.", "error");
                    return;
                }
                if (!d.deviceId) {
                    try {
                        await updateDoc(memRef, { deviceId: myDeviceId });
                    } catch(e) { console.warn('فشل تسجيل بصمة جهاز العضو', e); }
                }

                window.activeKey = memSnap.id; 
                window.myMemberName = d.memberName || "عضو ميداني";
                // صلاحيات العضو = باقة قائده ∧ صلاحيات الأعضاء المحددة له ∧ قيوده الفردية
                window.myFeatures = null; window.myMemberFeatures = null; window.myOwnFeatures = d.features || null;
                try {
                    const _ls = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', d.parentKey));
                    if (_ls.exists()) {
                        window.myFeatures = _ls.data().features || null;
                        window.myMemberFeatures = _ls.data().memberFeatures || null;
                    }
                } catch (e) { console.warn('تعذر تحميل صلاحيات العضو', e); }
                window.activeParentKey = d.parentKey; 
                return window.launchOS('member', memSnap.id, "تم التحقق: دخول العضو الميداني");
            }

            if(msgLabel) msgLabel.innerText = "⛔ كود العضو غير صحيح أو غير مسجل";
            window._loginGuard.fail();
            window.showNotif("كود العضو غير صحيح", "error");
            return;
        }

    } catch (e) { 
        console.error("System Error during Login:", e);
        if(msgLabel) msgLabel.innerText = "حدث خطأ في النظام، راجع الكونسول";
        window.showNotif("خطأ في الاتصال أو التحقق", "error"); 
    } finally {
        const loginBtn = document.querySelector('[onclick="window.activateApp()"]');
        if (loginBtn) { loginBtn.textContent = 'دخول ←'; loginBtn.removeAttribute('disabled'); }
    }
};







window.activateAppByEmail = async () => {
    const msgLabel = document.getElementById('loginMsg');
    const loginBtn = document.querySelector('[onclick="window.activateApp()"]');
    const email = document.getElementById('loginEmailInput').value.trim();
    const password = document.getElementById('activationInput').value;
    if (!email || !password) { window.showNotif('أدخل البريد وكلمة المرور', 'error'); return; }

    const _lockSec = window._loginGuard.remaining();
    if (_lockSec > 0) { window.showNotif('⛔ محاولات خاطئة كثيرة. أعد المحاولة بعد ' + _lockSec + ' ثانية', 'error'); return; }

    if (loginBtn) loginBtn.setAttribute('disabled', '');
    try {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        const uid = cred.user.uid;
        const memSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'memberships', uid));
        if (!memSnap.exists()) {
            await signOut(auth);
            window._loginGuard.fail();
            window.showNotif('⛔ هذا الحساب غير مُفعَّل في النظام. تواصل مع الإدارة.', 'error');
            return;
        }
        const m = memSnap.data();
        if (window._gateEmail === true ? m.role !== 'leader' : m.role !== 'master') {
            await signOut(auth);
            window.showNotif('⛔ هذا الدخول مخصص لحسابات الشركات فقط', 'error');
            return;
        }
        window._loginGuard.reset();

        if (m.role === 'master') {
            window.activeKey = 'MASTER_SESSION';
        return window.launchOS('master', 'MASTER_SESSION', 'دخول الإدارة');
        }
        if (m.role === 'leader') {
            const subSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', m.docId));
            const subData = subSnap.exists() ? subSnap.data() : {};
            if (window._gateEmail === true && subData.isCompanyOwner !== true) {
                await signOut(auth);
                window.showNotif('⛔ الدخول بالبريد متاح لحسابات الشركات فقط', 'error');
                return;
            }
            if (!subData.isPaid || subData.status !== 'active') {
                await signOut(auth);
                window.showNotif('⛔ الاشتراك غير مفعل', 'error');
                return;
            }
            if (subData.expiryDate && Math.ceil((new Date(subData.expiryDate) - new Date()) / 86400000) < 0) {
                await signOut(auth);
                window.showNotif('⛔ الاشتراك منتهي. تواصل مع الإدارة للتجديد.', 'error');
                return;
            }
            // فحص بصمة الجهاز — حد أقصى جهازين لكل قائد (نفس منطق الدخول بالمفتاح)
            const myDeviceId = getDeviceId();
            const registeredDevices = Array.isArray(subData.deviceIds) ? subData.deviceIds : (subData.deviceId ? [subData.deviceId] : []);
            if (!registeredDevices.includes(myDeviceId)) {
                if (registeredDevices.length >= 2) {
                    await signOut(auth);
                    window.showNotif('⛔ تم الوصول للحد الأقصى من الأجهزة (2). تواصل مع الإدارة.', 'error');
                    return;
                }
                try {
                    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', m.docId),
                        { deviceIds: [...registeredDevices, myDeviceId] });
                } catch (e) { console.warn('فشل تسجيل بصمة الجهاز', e); }
            }
            window.activeKey = m.docId;
            window.myLeaderName = subData.ownerName || 'قائد ميداني';
            window.myFeatures = subData.features || null;
            window._leaderSubKey = m.docId;
            window.myMemberFeatures = subData.memberFeatures || null;
            window.myCompanyId = subData.companyId || m.docId;
            window.isCompanyOwner = subData.isCompanyOwner === true;
            window.myCompanyName = subData.companyName || subData.ownerName || '';
            window.isCompanyAccountOnly = (subData.isCompanyOwner === true && subData.isLeader === false);
            window.listenLeaderEmergencies(m.docId);
            return window.launchOS('leader', m.docId, 'أهلاً بك أيها القائد');
        }
        if (m.role === 'member') {
            const memDocSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', m.docId));
            const d = memDocSnap.exists() ? memDocSnap.data() : {};
            const myDeviceId = getDeviceId();
            if (d.deviceId && d.deviceId !== myDeviceId) {
                await signOut(auth);
                window.showNotif('⛔ الكود مقفل على جهاز آخر. تواصل مع الإدارة.', 'error');
                return;
            }
            if (!d.deviceId) {
                try {
                    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', m.docId),
                        { deviceId: myDeviceId });
                } catch (e) { console.warn('فشل تسجيل بصمة جهاز العضو', e); }
            }
            window.activeKey = m.docId;
            window.myMemberName = d.memberName || 'عضو ميداني';
            window.activeParentKey = d.parentKey;
            return window.launchOS('member', m.docId, 'دخول العضو الميداني');
        }
        await signOut(auth);
        window.showNotif('⛔ دور الحساب غير معروف', 'error');
    } catch (e) {
        window._loginGuard.fail();
        const known = { 'auth/invalid-credential': 'بيانات الدخول غير صحيحة', 'auth/user-not-found': 'الحساب غير موجود', 'auth/wrong-password': 'كلمة المرور غير صحيحة', 'auth/too-many-requests': 'محاولات كثيرة، أعد المحاولة لاحقاً' };
        window.showNotif(known[e.code] || 'تعذر تسجيل الدخول', 'error');
    } finally {
        if (loginBtn) loginBtn.removeAttribute('disabled');
    }
};




window.revealKey = (type, docId) => {
    // القائد يرى شفرة عضوه مباشرة بدون OTP
    if (window.userRole === 'leader' && type === 'member') {
        const path = 'team_keys';
        getDoc(doc(db, 'artifacts', appId, 'public', 'data', path, docId)).then(snap => {
            if (snap.exists() && snap.data().secretKey) {
                window.showKeyAlert(
                    `🔓 الشفرة الأصلية — ${snap.data().memberName || ''}`,
                    snap.data().secretKey
                );
            } else {
                window.showNotif("الشفرة الأصلية غير مسجلة لهذا الحساب", "error");
            }
        }).catch(() => window.showNotif("فشل الاتصال بقاعدة البيانات", "error"));
        return;
    }

    // المدير: يرى الشفرة مباشرة بدون OTP
    const path = type === 'sub' ? 'subscribers' : 'team_keys';
    getDoc(doc(db, 'artifacts', appId, 'public', 'data', path, docId)).then(snap => {
        if (snap.exists() && snap.data().secretKey) {
            window.showKeyAlert(
                `🔓 الشفرة الأصلية — ${snap.data().ownerName || snap.data().memberName || ''}`,
                snap.data().secretKey
            );
        } else {
            window.showNotif("الشفرة الأصلية غير مسجلة لهذا الحساب", "error");
        }
    }).catch(() => window.showNotif("فشل الاتصال بقاعدة البيانات", "error"));
};


window.confirmRevealKey = async () => {
    const ctx = window._revealContext;
    if (!ctx) return;

    const input = document.getElementById('otpRevealInput');
    const code = input ? input.value.trim() : '';
    if (!code) return window.showNotif("أدخل كود OTP أولاً", "error");

    const totp = new OTPAuth.TOTP({ 
        secret: MASTER_TOTP_SECRET, 
        algorithm: "SHA1", digits: 6, period: 30 
    });

    if (totp.validate({ token: code, window: 2, timestamp: window.getTotpNow() }) !== null) {
        window.closeOtpRevealModal();

        const path = ctx.type === 'sub' ? 'subscribers' : 'team_keys';
        try {
            const docRef = doc(db, 'artifacts', appId, 'public', 'data', path, ctx.docId);
            const snap = await getDoc(docRef);

            if (snap.exists() && snap.data().secretKey) {
                const secret = snap.data().secretKey;
                window.showKeyAlert(
                    `🔓 الشفرة الأصلية — ${snap.data().ownerName || snap.data().memberName || ''}`,
                    secret
                );
                // إعادة رسم الجدول بعد 15 ثانية
                setTimeout(() => {
                    if (ctx.type === 'sub') window.renderSubTable?.();
                    else window.renderTeamTable?.();
                }, 15000);
            } else {
                window.showNotif("الشفرة الأصلية غير مسجلة لهذا الحساب", "error");
            }
        } catch (e) {
            window.showNotif("فشل الاتصال بقاعدة البيانات", "error");
        }
    } else {
        window.showNotif("كود OTP غير صحيح!", "error");
        document.getElementById('otpRevealInput')?.focus();
    }
};

window.closeOtpRevealModal = () => {
    const m = document.getElementById('otpRevealModal');
    if (m) m.style.display = 'none';
    window._revealContext = null;
};






// مؤشر نقاط OTP
document.addEventListener('DOMContentLoaded', () => {
    const otpInput = document.getElementById('otpInput');
    if (!otpInput) return;
    otpInput.addEventListener('input', () => {
        const len = otpInput.value.length;
        for (let i = 1; i <= 6; i++) {
            const dot = document.getElementById('otp_d' + i);
            if (dot) {
                dot.style.background = i <= len
                    ? 'rgba(59,130,246,0.9)'
                    : 'rgba(59,130,246,0.2)';
                dot.style.transform = i <= len ? 'scale(1.3)' : 'scale(1)';
                dot.style.transition = 'all 0.15s ease';
            }
        }
    });
});

// دالة التحقق من الرمز الثاني للمدير (محدثة لتتوافق مع التشفير)
window.verifyOTP = async () => {
    const code = document.getElementById('otpInput').value.trim();

    if (window._logoutCheckActive) {
        const inputHash = await hashInput(code, MASTER_SALT);
        if (inputHash === window._logoutCheckHash) {
            window._logoutCheckActive = false;
            window._logoutCheckHash = null;
            document.getElementById('otpModal').classList.replace('flex', 'hidden');
            document.getElementById('otpInput').value = '';
            await signOut(auth).catch(() => {});
            localStorage.removeItem('app_activation_key');
            window.activeSubKey = null;
            window.activeKey = null;
            window.userRole = null;
            document.body.classList.remove('desktop-active');
            window.showNotif("تم تسجيل الخروج", "success");
            setTimeout(() => { location.reload(); }, 800);
        } else {
            window._loginGuard.fail();
            window.showNotif("⛔ كود الخروج غير صحيح", "error");
            document.getElementById('otpInput').value = '';
        }
        return;
    }

    // مسار رمز حساب الشركة
    if (window._companyOtp) {
        const c = window._companyOtp;
if (c.collect) {
            window._companyOtp = null;
            document.getElementById('otpModal').classList.replace('flex', 'hidden');
            document.getElementById('otpInput').value = '';
            c.resolve(code);
            return;
        }
        const totpC = new OTPAuth.TOTP({ secret: c.secret, algorithm: "SHA1", digits: 6, period: 30 });
        if (totpC.validate({ token: code, window: 2, timestamp: window.getTotpNow() }) !== null) {
            window._companyOtp = null;
            document.getElementById('otpModal').classList.replace('flex', 'hidden');
            document.getElementById('otpInput').value = '';
            c.resolve(true);
        } else {
            window._loginGuard.fail();
            window.showNotif("⛔ رمز المصادقة غير صحيح", "error");
            document.getElementById('otpInput').value = '';
        }
        return;
    }

    // مسار دخول الإدارة القديم (تطبيق المصادقة)
    if (window._adminOtpPhase === 1 || window._adminOtpPhase === 2) {
        if (!window._adminServerOff) {
            const ph = window._adminOtpPhase;
            const r = await window.adminApi({ step: ph === 1 ? 1 : 3, otp: code, stage: window._adminStage || '' });
            if (window.adminApiMissing(r)) { window._adminServerOff = true; }
            else {
                document.getElementById('otpInput').value = '';
                if (r.status === 200 && r.body && r.body.ok) {
                    document.getElementById('otpModal').classList.replace('flex', 'hidden');
                    if (ph === 2) { window._adminOtpPhase = 0; return window.adminFinish(r.body.token); }
                    window._adminStage = r.body.stage || '';
                    window._adminOtpPhase = 0;
                    document.getElementById('prefixedInputRow')?.classList.add('hidden');
                    const pw = document.getElementById('activationInput');
                    pw?.classList.remove('hidden');
                    if (pw) { pw.value = ''; pw.focus(); }
                    document.getElementById('codeInputWrap')?.classList.remove('hidden');
                    document.getElementById('loginActionBtns')?.classList.remove('hidden');
                    window.showNotif('✅ التحقق الأول نجح — أدخل رمز الإدارة', 'success');
                } else {
                    window.adminApiFail(r);
                }
                return;
            }
        }
        const totp = new OTPAuth.TOTP({ secret: MASTER_TOTP_SECRET, algorithm: "SHA1", digits: 6, period: 30 });
        if (totp.validate({ token: code, window: 2, timestamp: window.getTotpNow() }) !== null) {
            document.getElementById('otpModal').classList.replace('flex', 'hidden');
            document.getElementById('otpInput').value = '';
            if (window._adminOtpPhase === 1) {
                window._adminOtpPhase = 0;
                const prefixRow = document.getElementById('prefixedInputRow');
                const passwordInput = document.getElementById('activationInput');
                prefixRow?.classList.add('hidden');
                passwordInput?.classList.remove('hidden');
                if (passwordInput) { passwordInput.value = ''; passwordInput.focus(); }
                document.getElementById('codeInputWrap')?.classList.remove('hidden');
                document.getElementById('loginActionBtns')?.classList.remove('hidden');
                window.showNotif("✅ التحقق الأول نجح — أدخل رمز الإدارة", "success");
            } else {
                window._adminOtpPhase = 0;
                window.activeKey = 'MASTER_SESSION';
                window.launchOS('master', 'MASTER_SESSION', "تم التحقق السيادي بنجاح");
            }
        } else {
            window._loginGuard.fail();
            window.showNotif("⛔ رمز المصادقة غير صحيح", "error");
            document.getElementById('otpInput').value = '';
        }
        return;
    }

    window.showNotif("⛔ لا يوجد طلب تحقق نشط", "error");
    document.getElementById('otpModal').classList.replace('flex', 'hidden');
};
