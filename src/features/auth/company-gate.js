// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { doc, getDoc, signInWithCustomToken } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';
import { auth } from '../../core/firebase-init.js';
import { getDeviceId } from '../companies/leader-sidebar-team.js';

// ===== بوابة الشركات: الرمز التعريفي ← قائد/عضو ← الكود =====
// الرمز التعريفي يبقى في الذاكرة فقط (لا يُحفظ في المتصفح) ويُرسل للخادم مع كل محاولة.
window._gate = { company: '', type: '' };

window.gateFormatCode = (el) => {
    const raw = String(el.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    el.value = (raw.match(/.{1,4}/g) || []).join('-');
};

window.gateStep = (n) => {
    [1, 2, 3].forEach(i => document.getElementById('gateStep' + i)?.classList.toggle('hidden', i !== n));
    const sub = document.getElementById('gateSub');
    if (sub) sub.textContent = n === 1 ? 'أدخل الرمز التعريفي لشركتك' : (n === 2 ? 'اختر نوع الحساب' : (window._gate.type === 'leader' ? 'أدخل كود القائد' : 'أدخل كود العضو'));
    const m = document.getElementById('gateMsg'); if (m) m.innerText = '';
};

window.showCompanyGate = () => {
    document.getElementById('entryOptions')?.classList.add('hidden');
    ['loginFields', 'subFields', 'trialFields'].forEach(id => document.getElementById(id)?.classList.add('hidden'));
    document.getElementById('companyGate')?.classList.remove('hidden');
    document.getElementById('gateEmailBox')?.classList.add('hidden');
    window._gate = { company: '', type: '' };
    const c = document.getElementById('gateCompanyCode'); if (c) c.value = '';
    window.gateStep(1);
    setTimeout(() => c?.focus(), 50);
};

window.gateNext1 = () => {
    const code = String(document.getElementById('gateCompanyCode').value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 6) { const m = document.getElementById('gateMsg'); if (m) m.innerText = 'أدخل الرمز التعريفي كاملاً'; return; }
    window._gate.company = code;
    window.gateStep(2);
};

window.gatePickType = (t) => {
    window._gate.type = t;
    window.gateStep(3);
    const k = document.getElementById('gateKeySuffix'); if (k) { k.value = ''; setTimeout(() => k.focus(), 50); }
};

window.gateBack = () => {
    const s3 = !document.getElementById('gateStep3')?.classList.contains('hidden');
    const s2 = !document.getElementById('gateStep2')?.classList.contains('hidden');
    if (s3) { window.gateStep(2); }
    else if (s2) { window._gate.type = ''; window.gateStep(1); }
    else { window.resetEntryUI(); }
};

// عند الرجوع للشاشة الرئيسية نخفي البوابة ونمسح ما أُدخل
const _resetEntryBeforeGate = window.resetEntryUI;
window.resetEntryUI = () => {
    document.getElementById('companyGate')?.classList.add('hidden');
    window._gate = { company: '', type: '' };
    ['gateCompanyCode', 'gateKeySuffix', 'gateEmail', 'gatePass'].forEach(id => { const e = document.getElementById(id); if (e) e.value = ''; });
    _resetEntryBeforeGate();
};

window.gateToggleEmail = () => document.getElementById('gateEmailBox')?.classList.toggle('hidden');

// دخول الإدارة: يفتح النموذج القديم نفسه (بلا أي تغيير في منطقه) مع تحديد «الإدارة» مباشرة
window.showAdminLogin = () => {
    document.getElementById('companyGate')?.classList.add('hidden');
    window.showLoginFields();
    window.selectLoginType('admin');
};

// ---- الدخول عبر الخادم v2 (لا رجوع للطريقة القديمة نهائياً) ----
window.serverLoginV2 = async (type, companyCode, key) => {
    window._serverVerified = false;
    const callApi = async (otp) => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 10000);
        try {
            const r = await fetch('/api/login-v2', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ type, companyCode, key, deviceId: getDeviceId(), otp }),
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
            if (!code) return { ok: false, msg: '' };
            res = await callApi(code);
        }
        if (res.status === 200 && res.body && res.body.ok && res.body.token) {
            await signInWithCustomToken(auth, res.body.token);
            window._serverVerified = true;
            return { ok: true, id: res.body.id };
        }
        const e = (res.body && res.body.error) || '';
        const msgs = {
            invalid: '⛔ بيانات الدخول غير صحيحة',
            bad_request: '⛔ أكمل البيانات المطلوبة',
            inactive: '⛔ الاشتراك غير مفعل أو منتهي',
            expired: '⛔ الاشتراك غير مفعل أو منتهي',
            device_limit: '⛔ تم الوصول للحد الأقصى من الأجهزة (2). تواصل مع الإدارة.',
            device_locked: '⛔ الكود مقفل على جهاز آخر. تواصل مع الإدارة.',
            bad_otp: '⛔ رمز المصادقة غير صحيح',
            no_totp: '⛔ لم يُفعَّل مفتاح المصادقة لهذه الشركة. تواصل مع الإدارة.',
            not_configured: '⛔ الخدمة غير مهيأة، تواصل مع الإدارة.',
            too_many_attempts: '⛔ محاولات خاطئة كثيرة. أعد المحاولة بعد ' + Math.ceil(((res.body && res.body.retryAfter) || 900) / 60) + ' دقيقة'
        };
        if (e === 'invalid' || e === 'bad_otp') window._loginGuard.fail();
        return { ok: false, msg: msgs[e] || '⛔ تعذّر الدخول' };
    } catch (err) {
        console.warn('serverLoginV2:', err && err.message);
        return { ok: false, msg: '⛔ تعذّر الاتصال بالخادم، تحقق من الإنترنت وأعد المحاولة' };
    }
};

window.gateLogin = async () => {
    const msg = document.getElementById('gateMsg');
    const btn = document.getElementById('gateLoginBtn');
    const type = window._gate.type, company = window._gate.company;
    const input = document.getElementById('gateKeySuffix');
    const suffix = (input ? input.value : '').trim();
    if (!company || !type || !suffix) return;
    const lock = window._loginGuard.remaining();
    if (lock > 0) { window.showNotif('⛔ محاولات خاطئة كثيرة. أعد المحاولة بعد ' + lock + ' ثانية', 'error'); return; }

    const key = (type === 'leader' ? 'LDR-' : 'MEM-') + suffix;
    if (btn) { btn.textContent = '⏳ جاري التحقق...'; btn.setAttribute('disabled', ''); }
    if (msg) { msg.innerText = 'جاري فحص بروتوكول الوصول...'; msg.style.color = '#06b6d4'; }
    try {
        const r = await window.serverLoginV2(type, company, key);
        if (!r.ok) {
            if (msg) { msg.style.color = ''; msg.innerText = r.msg || ''; }
            if (r.msg) window.showNotif(r.msg, 'error');
            return;
        }
        if (type === 'leader') {
            const subSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', r.id));
            if (!subSnap.exists()) throw new Error('subscriber doc missing');
            const subData = subSnap.data();
            window.activeKey = subSnap.id;
            window.myLeaderName = subData.ownerName || 'قائد ميداني';
            window.myFeatures = subData.features || null;
           window.myMemberFeatures = null;
            window._leaderSubKey = subSnap.id;
            window.myCompanyId = subData.companyId || subSnap.id;
            window.myNsId = subData.nsId || '';
            window.isTrial = subData.isTrial === true;
            window.trialDaysLeft = subData.expiryDate ? Math.max(0, Math.ceil((new Date(subData.expiryDate) - new Date()) / 86400000)) : 0;
            window.isCompanyOwner = subData.isCompanyOwner === true;
            window.myCompanyName = subData.companyName || subData.ownerName || '';
            window.isCompanyAccountOnly = (subData.isCompanyOwner === true && subData.isLeader === false);
            window.listenLeaderEmergencies(subSnap.id);
            return window.launchOS('leader', subSnap.id, 'تم التحقق: أهلاً بك أيها القائد');
        }
        const memSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', r.id));
        if (!memSnap.exists()) throw new Error('member doc missing');
        const d = memSnap.data();
        window.activeKey = memSnap.id;
        window.myMemberName = d.memberName || 'عضو ميداني';
        window.activeParentKey = d.parentKey;
        window.myNsId = d.nsId || '';
        window.myFeatures = null; window.myMemberFeatures = null; window.myOwnFeatures = d.features || null;
        try {
            const _ls = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', d.parentKey));
            if (_ls.exists()) {
                window.myFeatures = _ls.data().features || null;
                window.myMemberFeatures = _ls.data().memberFeatures || null;
            }
        } catch (e) { console.warn('تعذر تحميل صلاحيات العضو', e); }
        return window.launchOS('member', memSnap.id, 'تم التحقق: دخول العضو الميداني');
    } catch (e) {
        console.error('gateLogin error:', e);
        if (msg) { msg.style.color = ''; msg.innerText = 'حدث خطأ في النظام، حاول مجدداً'; }
        window.showNotif('خطأ في الاتصال أو التحقق', 'error');
    } finally {
        if (btn) { btn.textContent = 'دخول ←'; btn.removeAttribute('disabled'); }
        if (input) input.value = '';
    }
};

// دخول الشركة بالبريد (للحسابات التي فعّلتها الإدارة فقط): يعيد استخدام مسار البريد الحالي مع قيد «حسابات الشركات فقط»
window.gateEmailLogin = async () => {
    const e = (document.getElementById('gateEmail').value || '').trim();
    const p = document.getElementById('gatePass').value || '';
    if (!e || !p) { window.showNotif('أدخل البريد وكلمة المرور', 'error'); return; }
    document.getElementById('loginEmailInput').value = e;
    document.getElementById('activationInput').value = p;
    window._gateEmail = true;
    try { await window.activateAppByEmail(); }
    finally {
        window._gateEmail = false;
        document.getElementById('gatePass').value = '';
        document.getElementById('activationInput').value = '';
        document.getElementById('loginEmailInput').value = '';
    }
};
