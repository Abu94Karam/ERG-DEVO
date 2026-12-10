// ES module — يعتمد على firebase-sdk.js، ويكشف ما تحتاجه الملفات الأخرى عبر window (انظر README).
import { initializeApp, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, getFirestore, collection, doc, setDoc, getDoc, query, getDocs, where, getAuth } from './firebase-sdk.js';
import { firebaseConfig, appId } from './firebase.js';

// ===== إعدادات EmailJS =====
const EMAILJS_SERVICE_ID = "service_994erg";
const EMAILJS_PUBLIC_KEY = "wQ1UP5TJ8C4gv3Afp";
emailjs.init(EMAILJS_PUBLIC_KEY);

window.sendEmail = async function(templateId, toEmail, toName, extraParams = {}) {
    if (!toEmail || !toEmail.includes('@')) return false;
    try {
        await emailjs.send(EMAILJS_SERVICE_ID, templateId, {
            to_email: toEmail,
            to_name: toName,
            ...extraParams
        });
        return true;
    } catch(e) {
        console.warn('❌ فشل إرسال البريد:', e);
        return false;
    }
}

function generateRandomTOTPSecret() {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let secret = "";
    const array = new Uint8Array(16);
    window.crypto.getRandomValues(array);
    for (let i = 0; i < array.length; i++) {
        secret += chars[array[i] % chars.length];
    }
    return secret;
}
window.generateRandomTOTPSecret = generateRandomTOTPSecret;





// ===== الرمز التعريفي للشركة ومساحة الأسماء (nsId) =====
// الرمز التعريفي: 12 حرفاً عشوائياً بلا أحرف ملتبسة، يُخزَّن في company_secrets/{nsId}
// معرّف وثيقة القائد/العضو = SHA-256( nsId | الكود + salt ) فيتكرر الكود بين الشركات بلا تعارض
const _CA_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
window.normAccessCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
window.fmtAccessCode = (s) => (window.normAccessCode(s).match(/.{1,4}/g) || []).join('-');
window.genAccessCode = () => {
    const a = new Uint32Array(12); crypto.getRandomValues(a);
    return Array.from(a, v => _CA_ALPHABET[v % _CA_ALPHABET.length]).join('');
};
window.nsDocId = (nsId, key) => hashInput(nsId + '|' + key, MASTER_SALT);
const _csRef = (nsId) => doc(db, 'artifacts', appId, 'public', 'data', 'company_secrets', nsId);
const _csCol = () => collection(db, 'artifacts', appId, 'public', 'data', 'company_secrets');

// رمز فريد بين كل الشركات (للإدارة العليا فقط)
window._newUniqueAccessCode = async () => {
    for (let i = 0; i < 6; i++) {
        const code = window.genAccessCode();
        const dup = await getDocs(query(_csCol(), where('accessCode', '==', code)));
        if (dup.empty) return code;
    }
    throw new Error('تعذر توليد رمز تعريفي فريد');
};

// ينشئ الرمز إن لم يوجد ويعيده منسّقاً للعرض (للإدارة العليا فقط)
window.ensureCompanyAccess = async (nsId, name) => {
    const snap = await getDoc(_csRef(nsId));
    if (snap.exists() && snap.data().accessCode) return window.fmtAccessCode(snap.data().accessCode);
    const code = await window._newUniqueAccessCode();
    await setDoc(_csRef(nsId), { accessCode: code, name: name || '', createdAt: Date.now() }, { merge: true });
    return window.fmtAccessCode(code);
};

window.rotateCompanyAccess = async (nsId) => {
    if (window.userRole !== 'master') return;
    if (!confirm('سيتوقف الرمز الحالي فوراً ويجب تزويد الشركة بالرمز الجديد. متابعة؟')) return;
    try {
        const code = await window._newUniqueAccessCode();
        await setDoc(_csRef(nsId), { accessCode: code, rotatedAt: Date.now() }, { merge: true });
        window.logActivity?.('access_rotated', 'تدوير الرمز التعريفي لشركة: ' + nsId);
        window.showNotif('✅ تم توليد رمز تعريفي جديد', 'success');
        window.showCompanyAccessModal(nsId);
    } catch (e) { console.error(e); window.showNotif('⛔ فشل تدوير الرمز', 'error'); }
};

// نافذة عرض الرمز: المدير يراه ويدوّره، ومالك الشركة يراه فقط
window.showCompanyAccessModal = async (nsId) => {
    if (!nsId) return window.showNotif('لا يوجد معرّف شركة', 'error');
    let code = '';
    try {
        if (window.userRole === 'master') code = await window.ensureCompanyAccess(nsId, '');
        else { const s = await getDoc(_csRef(nsId)); code = s.exists() ? window.fmtAccessCode(s.data().accessCode) : ''; }
    } catch (e) { console.error(e); return window.showNotif('⛔ تعذّرت قراءة الرمز التعريفي', 'error'); }
    if (!code) return window.showNotif('لم يُنشأ رمز تعريفي لهذه الشركة بعد، تواصل مع الإدارة', 'error');
    document.getElementById('accessCodeModal')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'accessCodeModal';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.72);padding:16px;';
    wrap.innerHTML = `
        <div style="max-width:420px;width:100%;background:#0d1117;border:1px solid rgba(255,255,255,.12);border-radius:20px;padding:22px;text-align:center;color:#fff;">
            <p style="font-weight:900;font-size:14px;margin-bottom:4px;">🔑 الرمز التعريفي للشركة</p>
            <p style="font-size:11px;color:#94a3b8;margin-bottom:14px;">سرّي جداً: يُسلَّم لمسؤول الشركة فقط، ولا يُشارَك مع قادتها وأعضائها خارج الإطار اللازم.</p>
            <div style="font-family:monospace;font-size:22px;font-weight:900;letter-spacing:2px;direction:ltr;padding:14px;border-radius:14px;background:rgba(245,158,11,.1);border:1px solid rgba(245,158,11,.35);color:#fbbf24;user-select:all;">${code}</div>
            <div style="display:flex;gap:8px;margin-top:14px;">
                <button id="acmCopy" style="flex:1;padding:10px;border-radius:12px;font-weight:900;font-size:12px;background:rgba(16,185,129,.18);border:1px solid rgba(16,185,129,.4);color:#6ee7b7;">📋 نسخ</button>
                ${window.userRole === 'master' ? '<button id="acmRotate" style="flex:1;padding:10px;border-radius:12px;font-weight:900;font-size:12px;background:rgba(244,63,94,.15);border:1px solid rgba(244,63,94,.4);color:#fda4af;">♻️ تدوير</button>' : ''}
                <button id="acmClose" style="flex:1;padding:10px;border-radius:12px;font-weight:900;font-size:12px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);color:#cbd5e1;">إغلاق</button>
            </div>
        </div>`;
    document.body.appendChild(wrap);
    wrap.querySelector('#acmClose').onclick = () => wrap.remove();
    wrap.querySelector('#acmCopy').onclick = () => { navigator.clipboard?.writeText(code); window.showNotif('📋 تم نسخ الرمز', 'success'); };
    const rot = wrap.querySelector('#acmRotate'); if (rot) rot.onclick = () => window.rotateCompanyAccess(nsId);
};





// --- دالة التشفير المساعدة ---
async function hashInput(text, salt) {
    if (!salt) {
        // عدم وجود salt يعني فشل تحميل إعدادات الأمان — لا نُعيد النص الخام أبداً
        console.error("hashInput: MASTER_SALT غير محمّل، رفض العملية للأمان");
        return "__SALT_NOT_LOADED__" + Math.random();
    }
    const encoder = new TextEncoder();
    const data = encoder.encode(text + salt);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}
window.hashInput = hashInput;

const app = initializeApp(firebaseConfig);
window.app = app;
const auth = getAuth(app);
window.auth = auth;


// --- تفعيل التخزين المؤقت المتقدم بأمان (مع خطة طوارئ) ---
window.db = undefined;
try {
    db = initializeFirestore(app, { 
        localCache: persistentLocalCache({tabManager: persistentMultipleTabManager()}) 
    });
} catch (e) {
    console.warn("تم حظر وضع عدم الاتصال (ربما بسبب المتصفح). تم تشغيل الوضع العادي.");
    db = getFirestore(app); // العودة للوضع السحابي القياسي تلقائياً
}


// 1. زر الصاعقة ⚡ الخاص بالمدير (توليد وتشفير تلقائي دون إظهار الكود للمستخدم)
window.initiatePaidActivation = async () => {
    if (window.userRole === 'master') {
        const ownerNameInput = document.getElementById('new_ln');
        const ownerName = ownerNameInput ? ownerNameInput.value.trim() : "";
        
        if (!ownerName) return window.showNotif("⚠️ يرجى كتابة اسم القائد أولاً", "error");
        
        // توليد الشفرة العشوائية ووضعها في الحقل المخفي
        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        let k = "";
        for (let i = 0; i < 6; i++) k += chars.charAt(Math.floor(Math.random() * chars.length));
        const generatedKey = "LDR-" + k;
        
        const keyInput = document.getElementById('new_lk');
        if (keyInput) keyInput.value = generatedKey;
    }
};

// حساب السعر: عدد القادة × سعر القائد + (مجموع الأعضاء × سعر العضو) — يقرأ السعر الديناميكي أولاً
function calcPrice(members, leaders) {
    const m = parseInt(members) || 5;
    const l = parseInt(leaders) || 1;
    const pl = (window.pricingConfig && window.pricingConfig.pricePerLeader) || 300;
    const pm = (window.pricingConfig && window.pricingConfig.pricePerMember) || 30;
    return (l * pl) + (m * pm);
}
window.calcPrice = calcPrice;

export { generateRandomTOTPSecret, hashInput, app, auth, calcPrice };
