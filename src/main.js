
// استيراد المكتبات (تمت إضافة getFirestore للعمل كخطة طوارئ)
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, getFirestore, collection, onSnapshot, doc, setDoc, getDoc, updateDoc, query, addDoc, deleteDoc, getDocs, writeBatch, where, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { getAuth, signInAnonymously, onAuthStateChanged, signInWithCustomToken, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";

// --- 1. إعدادات Firebase السيادية المعتمدة ---
const firebaseConfig = {
    apiKey: "AIzaSyBAJnOdr-dD4bOWAbkXDOPl_HN7zF2uj3Q",
    authDomain: "erg2024.firebaseapp.com",
    projectId: "erg2024",
    storageBucket: "erg2024.firebasestorage.app",
    messagingSenderId: "153113293441",
    appId: "1:153113293441:web:e6caf929409d4c15ce9380"
};

const appId = "erg2024"; 

// ===== مخزن IndexedDB لسجل المواد (بديل localStorage الذي حده نحو 5MB) =====
window._ergDbOpen = () => new Promise((res) => {
    try {
        const rq = indexedDB.open('erg_cache', 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
        rq.onsuccess = () => res(rq.result);
        rq.onerror = () => res(null);
    } catch (e) { res(null); }
});
window.ergIdbGet = async (key) => {
    const d = await (window._ergDbP ||= window._ergDbOpen());
    if (!d) return null;
    return new Promise((res) => {
        try {
            const r = d.transaction('kv').objectStore('kv').get(key);
            r.onsuccess = () => res(r.result ?? null);
            r.onerror = () => res(null);
        } catch (e) { res(null); }
    });
};
window.ergIdbPut = async (key, val) => {
    const d = await (window._ergDbP ||= window._ergDbOpen());
    if (!d) return false;
    return new Promise((res) => {
        try {
            const tx = d.transaction('kv', 'readwrite');
            tx.objectStore('kv').put(val, key);
            tx.oncomplete = () => res(true);
            tx.onerror = () => res(false);
        } catch (e) { res(false); }
    });
};


// --- المتغيرات الأمنية الجديدة للمنظومة ---
let MASTER_HASH = ""; 
let MASTER_SALT = ""; 
window.AUTH_APP_ENABLED = true;
window._adminOtpPhase = 0; 
let MASTER_TOTP_SECRET = "";

let _totpTimeOffsetMs = 0;
async function syncServerTime() {
    try {
        const t0 = Date.now();
        const probeRef = doc(db, 'artifacts', appId, 'public', 'data', 'config', '_time_probe');
        await setDoc(probeRef, { ts: serverTimestamp() });
        const snap = await getDoc(probeRef);
        const t1 = Date.now();
        const serverMs = snap.data().ts.toMillis();
        _totpTimeOffsetMs = serverMs - Math.round((t0 + t1) / 2);
    } catch (e) {
        console.warn("تعذرت مزامنة وقت الخادم، سيُعتمد وقت الجهاز المحلي", e);
        _totpTimeOffsetMs = 0;
    }
}
window.getTotpNow = () => Date.now() + _totpTimeOffsetMs;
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

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);


// --- تفعيل التخزين المؤقت المتقدم بأمان (مع خطة طوارئ) ---
let db;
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

// ===== إدارة الأسعار والباقات (لوحة المدير) =====
window.loadPricingSettings = async () => {
    try {
        const priceSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'settings', 'pricing'));
        const cfg = priceSnap.exists() ? priceSnap.data() : { pricePerLeader: 300, pricePerMember: 30 };
        window.pricingConfig = cfg;
        const li = document.getElementById('priceLeaderInput');
        const mi = document.getElementById('priceMemberInput');
        if (li) li.value = cfg.pricePerLeader ?? 300;
        if (mi) mi.value = cfg.pricePerMember ?? 30;
    } catch(e) { window.showNotif('فشل تحميل السعر الأساسي', 'error'); }

    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'packages'));
        window._adminPackagesCache = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        window.renderAdminPackagesList();
    } catch(e) {}
};

window.saveBasePricing = async () => {
    const pl = parseInt(document.getElementById('priceLeaderInput')?.value) || 0;
    const pm = parseInt(document.getElementById('priceMemberInput')?.value) || 0;
    try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'settings', 'pricing'), { pricePerLeader: pl, pricePerMember: pm }, { merge: true });
        window.pricingConfig = { pricePerLeader: pl, pricePerMember: pm };
        window.showNotif('✅ تم حفظ السعر الأساسي', 'success');
    } catch(e) { window.showNotif('فشل الحفظ', 'error'); }
};

// تحقق عام من صلاحية القائد لميزة معينة حسب باقته — المدير والعضو غير متأثرين
window.checkFeatureAccess = (key) => {
    if (window.userRole !== 'leader') return true;
    const feats = window.myFeatures;
    if (!feats) return true; // اشتراك يدوي = كل المزايا متاحة
    if (feats[key] === true) return true;
    window.showNotif('🔒 هذي الميزة غير متاحة بباقتك الحالية. تواصل مع الإدارة للترقية.', 'error');
    return false;
};

window.renderPkgFeatCheckboxes = () => {
    const box = document.getElementById('pkgFeatContainer');
    if (!box) return;
    box.innerHTML = window.FEATURE_CATALOG.map(f => `
        <label class="flex items-center gap-2 text-xs text-slate-300 font-bold rounded-lg p-2" style="background:rgba(255,255,255,0.03);">
            <input type="checkbox" id="pkgFeat_${f}" class="w-4 h-4"> ${window.FEATURE_ICONS[f] || '⚙️'} ${window.FEATURE_LABELS[f] || f}
        </label>
    `).join('');
};

window.resetPackageForm = () => {
    window.renderPkgFeatCheckboxes();
    document.getElementById('pkgEditId').value = '';
    document.getElementById('pkgTitle').value = '';
    document.getElementById('pkgBadge').value = '';
    document.getElementById('pkgLeaders').value = 1;
    document.getElementById('pkgMembers').value = 5;
    document.getElementById('pkgPrice').value = '';
    document.getElementById('pkgCodeChanges').value = 1;
    document.getElementById('pkgFeatured').checked = false;
    window.FEATURE_CATALOG.forEach(f => { const el = document.getElementById('pkgFeat_' + f); if (el) el.checked = false; });
};

window.savePackageForm = async () => {
    const editId = document.getElementById('pkgEditId')?.value;
    const title = document.getElementById('pkgTitle')?.value.trim();
    const badge = document.getElementById('pkgBadge')?.value.trim();
    const leadersCount = parseInt(document.getElementById('pkgLeaders')?.value) || 1;
    const membersPerLeader = parseInt(document.getElementById('pkgMembers')?.value) || 5;
    const price = parseInt(document.getElementById('pkgPrice')?.value) || 0;
    const featured = document.getElementById('pkgFeatured')?.checked || false;
    const leaderCodeChanges = Math.max(0, parseInt(document.getElementById('pkgCodeChanges')?.value) || 0);
    const features = {};
    window.FEATURE_CATALOG.forEach(f => { features[f] = document.getElementById('pkgFeat_' + f)?.checked || false; });

    if (!title || !price) return window.showNotif('يرجى تعبئة اسم الباقة والسعر', 'error');

       const data = { title, badge, leadersCount, membersPerLeader, price, featured, features, leaderCodeChanges, active: true, updatedAt: Date.now() };

    try {
        if (editId) {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'packages', editId), data);
            window.showNotif('✅ تم تحديث الباقة', 'success');
        } else {
            data.createdAt = Date.now();
            await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'packages'), data);
            window.showNotif('✅ تم إضافة الباقة', 'success');
        }
        window.resetPackageForm();
        window.closePackageEditor();
        window.loadPricingSettings();
    } catch(e) { window.showNotif('فشل حفظ الباقة', 'error'); }
};

window.editPackageStart = (id) => {
    const p = (window._adminPackagesCache || []).find(x => x.id === id);
    if (!p) return;
    window.renderPkgFeatCheckboxes();
    document.getElementById('pkgEditId').value = p.id;
    document.getElementById('pkgTitle').value = p.title || '';
    document.getElementById('pkgBadge').value = p.badge || '';
    document.getElementById('pkgLeaders').value = p.leadersCount || 1;
    document.getElementById('pkgMembers').value = p.membersPerLeader || 5;
    document.getElementById('pkgPrice').value = p.price || '';
    document.getElementById('pkgCodeChanges').value = p.leaderCodeChanges ?? 0;
    document.getElementById('pkgFeatured').checked = !!p.featured;
    window.FEATURE_CATALOG.forEach(f => { const el = document.getElementById('pkgFeat_' + f); if (el) el.checked = !!(p.features && window.featChecked(p.features, f)); });
};

window.deletePackageEntry = (id) => {
    window.showConfirm('حذف الباقة', 'هل أنت متأكد من حذف هذي الباقة؟', async () => {
        try {
            await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'packages', id));
            window.showNotif('🗑️ تم حذف الباقة', 'success');
            window.loadPricingSettings();
        } catch(e) { window.showNotif('فشل الحذف', 'error'); }
    });
};

window.togglePackageActive = async (id, current) => {
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'packages', id), { active: !current });
        window.loadPricingSettings();
    } catch(e) {}
};

window.renderAdminPackagesList = () => {
    const box = document.getElementById('adminPackagesList');
    if (!box) return;
    const list = window._adminPackagesCache || [];
        if (!list.length) { box.innerHTML = `<div class="fin-empty"><div class="fe-ico">📦</div><p class="fe-t">لا توجد باقات مضافة بعد</p></div>`; return; }
    box.innerHTML = list.map(p => {
        const on = p.active !== false;
        const icons = window.FEATURE_CATALOG.filter(f => p.features && p.features[f]).map(f => window.FEATURE_ICONS[f] || '⚙️').join(' ');
        return `
        <div class="fin-card ${p.featured ? 'is-featured' : ''} ${on ? '' : 'is-off'}">
            <div class="fc-top">
                <div class="fc-av">${p.featured ? '⭐' : '📦'}</div>
                <div class="fc-info">
                    <p class="fc-name">${esc(p.title)}</p>
                    <p class="fc-co">${p.badge ? esc(p.badge) : 'باقة اشتراك'}</p>
                </div>
                <span class="fin-pill ${on ? 'ok' : 'mute'}">${on ? 'نشطة' : 'موقوفة'}</span>
            </div>
            <div class="fc-stats">
                <div class="fc-stat" style="--k:#34d399"><b>${esc(p.price)} $</b><small>السعر</small></div>
                <div class="fc-stat" style="--k:#818cf8"><b>${esc(p.leadersCount)} × ${esc(p.membersPerLeader)}</b><small>قادة × أعضاء</small></div>
                <div class="fc-stat" style="--k:#fbbf24"><b>${esc(p.leaderCodeChanges ?? 0)}</b><small>تغيير كود</small></div>
            </div>
            <div class="fc-meta"><span class="fc-chip">${icons || 'مزايا أساسية فقط'}</span></div>
            <div class="fc-actions">
                <button class="fa fa-warn" onclick="window.editPackageStart('${p.id}')">✏️ تعديل</button>
                <button class="fa" onclick="window.togglePackageActive('${p.id}', ${on})">${on ? '⏸ إيقاف' : '▶ تفعيل'}</button>
                <button class="fa fa-bad" onclick="window.deletePackageEntry('${p.id}')">🗑️ حذف</button>
            </div>
        </div>`;
    }).join('');
};



window.renderPkgFeatCheckboxes = () => {
    const box = document.getElementById('pkgFeatContainer');
    if (!box) return;
    const label = (f) => window.FEATURE_LABELS[f] || (window.FEATURE_APPS.find(a => a.key === f) || {}).label || f;
    const shown = new Set();
    const card = (f) => { shown.add(f); return `
        <label class="fm-card">
            <input type="checkbox" id="pkgFeat_${f}">
            <span class="fm-card-body">
                <span class="fm-card-ico">${window.FEATURE_ICONS[f] || '⚙️'}</span>
                <span class="fm-card-lbl">${label(f)}</span>
                <span class="fm-switch"></span>
            </span>
        </label>`; };
    const group = (title, keys) => keys.length ? `
        <div class="fm-group">
            <div class="fm-group-h">${title}</div>
            <div class="fm-grid">${keys.map(card).join('')}</div>
        </div>` : '';
    const reg = window.FEATURE_REGISTRY;
    let html = group('🖥️ تطبيقات سطح المكتب', window.FEATURE_APPS.map(a => a.key));
    Object.keys(window._FEAT_GROUPS).forEach(g => { html += group(window._FEAT_GROUPS[g], reg.filter(f => f.group === g).map(f => f.key)); });
    html += group('✨ أخرى', window.FEATURE_CATALOG.filter(f => !shown.has(f)));
    box.innerHTML = html;
};

window.resetPackageForm = () => {
    window.renderPkgFeatCheckboxes();
    document.getElementById('pkgEditId').value = '';
    document.getElementById('pkgTitle').value = '';
    document.getElementById('pkgBadge').value = '';
    document.getElementById('pkgLeaders').value = 1;
    document.getElementById('pkgMembers').value = 5;
    document.getElementById('pkgPrice').value = '';
    document.getElementById('pkgCodeChanges').value = 1;
    document.getElementById('pkgFeatured').checked = false;
    window.FEATURE_CATALOG.forEach(f => { const el = document.getElementById('pkgFeat_' + f); if (el) el.checked = false; });
    const t = document.getElementById('pkgEditorTitle'); if (t) t.textContent = 'باقة جديدة';
    window.pkgUpdate();
};

window.openPackageEditor = () => {
    window.resetPackageForm();
    document.getElementById('pkgEditor')?.classList.add('is-open');
};
window.closePackageEditor = () => document.getElementById('pkgEditor')?.classList.remove('is-open');

window.editPackageStart = (id, asCopy) => {
    const p = (window._adminPackagesCache || []).find(x => x.id === id);
    if (!p) return;
    window.renderPkgFeatCheckboxes();
    document.getElementById('pkgEditId').value = asCopy ? '' : p.id;
    document.getElementById('pkgTitle').value = asCopy ? (p.title || '') + ' (نسخة)' : (p.title || '');
    document.getElementById('pkgBadge').value = p.badge || '';
    document.getElementById('pkgLeaders').value = p.leadersCount || 1;
    document.getElementById('pkgMembers').value = p.membersPerLeader || 5;
    document.getElementById('pkgPrice').value = p.price || '';
    document.getElementById('pkgCodeChanges').value = p.leaderCodeChanges ?? 0;
    document.getElementById('pkgFeatured').checked = asCopy ? false : !!p.featured;
    window.FEATURE_CATALOG.forEach(f => { const el = document.getElementById('pkgFeat_' + f); if (el) el.checked = !!(p.features && window.featChecked(p.features, f)); });
    const t = document.getElementById('pkgEditorTitle'); if (t) t.textContent = asCopy ? 'نسخ باقة: ' + (p.title || '') : 'تعديل: ' + (p.title || '');
    window.pkgUpdate();
    document.getElementById('pkgEditor')?.classList.add('is-open');
};

window.pkgAll = (v) => {
    document.querySelectorAll('#pkgFeatContainer input[type=checkbox]').forEach(cb => { cb.checked = v; });
    window.pkgUpdate();
};

// عدّاد المزايا + مقارنة السعر بالتسعير الأساسي
window.pkgUpdate = () => {
    const all = [...document.querySelectorAll('#pkgFeatContainer input[type=checkbox]')];
    const c = document.getElementById('pkgCount');
    if (c) c.innerHTML = all.length ? `<span dir="ltr">${all.filter(x => x.checked).length} / ${all.length}</span> مفعّلة` : '';
    const h = document.getElementById('pkgHint');
    if (!h) return;
    const L = parseInt(document.getElementById('pkgLeaders')?.value) || 0;
    const M = parseInt(document.getElementById('pkgMembers')?.value) || 0;
    const P = parseFloat(document.getElementById('pkgPrice')?.value) || 0;
    const pl = (window.pricingConfig && window.pricingConfig.pricePerLeader) || 300;
    const pm = (window.pricingConfig && window.pricingConfig.pricePerMember) || 30;
    const base = L * pl + L * M * pm;
    let diff = '';
    if (P && base) {
        const d = Math.round((1 - P / base) * 100);
        diff = d > 0 ? ` · خصم ${d}% عن الأساسي` : d < 0 ? ` · أعلى من الأساسي بـ ${-d}%` : ' · مطابق للأساسي';
    }
    h.textContent = `👥 إجمالي الأعضاء: ${L * M} · 💲 بالتسعير الأساسي: ${base} $${diff}`;
};

window.renderAdminPackagesList = () => {
    const box = document.getElementById('adminPackagesList');
    if (!box) return;
    const list = [...(window._adminPackagesCache || [])]
        .sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (Number(a.price) || 0) - (Number(b.price) || 0));
    const cnt = document.getElementById('pkgListCount'); if (cnt) cnt.textContent = list.length;
    if (!list.length) { box.innerHTML = `<div class="fin-empty"><div class="fe-ico">📦</div><p class="fe-t">لا توجد باقات مضافة بعد</p></div>`; return; }
    box.innerHTML = list.map(p => {
        const on = p.active !== false;
        const keys = window.FEATURE_CATALOG.filter(f => p.features && p.features[f]);
        const icons = keys.slice(0, 10).map(f => window.FEATURE_ICONS[f] || '⚙️').join(' ');
        const more = keys.length > 10 ? `<em>+${keys.length - 10}</em>` : '';
        return `
        <div class="fin-card pk-card ${p.featured ? 'is-featured' : ''} ${on ? '' : 'is-off'}">
            <div class="fc-top">
                <div class="fc-av">${p.featured ? '⭐' : '📦'}</div>
                <div class="fc-info">
                    <p class="fc-name">${esc(p.title)}</p>
                    <p class="fc-co">${p.badge ? esc(p.badge) : 'باقة اشتراك'}</p>
                </div>
                <span class="fin-pill ${on ? 'ok' : 'mute'}">${on ? 'نشطة' : 'موقوفة'}</span>
            </div>
            <div class="pk-price"><b>${esc(p.price)}</b><small>$</small></div>
            <div class="fc-stats">
                <div class="fc-stat" style="--k:#818cf8"><b>${esc(p.leadersCount)}</b><small>قائد</small></div>
                <div class="fc-stat" style="--k:#34d399"><b>${esc(p.membersPerLeader)}</b><small>عضو / قائد</small></div>
                <div class="fc-stat" style="--k:#fbbf24"><b>${esc(p.leaderCodeChanges ?? 0)}</b><small>تغيير كود</small></div>
            </div>
            <div class="pk-feats">${icons ? icons + more : '<em>مزايا أساسية فقط</em>'}<span class="pk-fcount">🧩 ${keys.length}</span></div>
            <div class="fc-actions">
                <button class="fa fa-warn" onclick="window.editPackageStart('${escJs(p.id)}')">✏️ تعديل</button>
                <button class="fa" onclick="window.editPackageStart('${escJs(p.id)}', true)">📋 نسخ</button>
                <button class="fa" onclick="window.togglePackageActive('${escJs(p.id)}', ${on})">${on ? '⏸ إيقاف' : '▶ تفعيل'}</button>
                <button class="fa fa-bad" onclick="window.deletePackageEntry('${escJs(p.id)}')">🗑️ حذف</button>
            </div>
        </div>`;
    }).join('');
};


// 2. دالة انتقال المشترك لشاشة الدفع
window.startPublicPayment = () => {
    const name = document.getElementById('subscribe_name_input')?.value.trim();
    const phone = document.getElementById('subscribe_phone_input')?.value.trim();

    if (!name || !phone) return window.showNotif("يرجى إدخال الاسم ورقم الهاتف بالكامل", "error");

    window.isPublicSubscription = true;

    // استخراج بيانات القادة من الـ rows
    const leadersContainer = document.getElementById('leadersContainer');
    const rows = leadersContainer ? leadersContainer.querySelectorAll('.leader-row') : [];
    
    if (rows.length === 0) {
        window.showNotif("يرجى إضافة قائد واحد على الأقل", "error");
        return;
    }

    let totalMembers = 0;
    let leadersData = [];
    let valid = true;

    rows.forEach((row, i) => {
        const mInput = row.querySelector('.members-per-leader');
        const m = parseInt(mInput?.value) || 0;
        if (m < 5) {
            window.showNotif(`القائد ${i+1}: الحد الأدنى 5 أعضاء`, "error");
            valid = false;
        }
        totalMembers += m;
        leadersData.push({ leaderNum: i+1, members: m });
    });

    if (!valid) return;

    const totalLeaders = rows.length;
    const totalPrice = window._selectedPackagePrice || calcPrice(totalMembers, totalLeaders);
    const priceDisplay = document.getElementById('paymentPriceDisplay');
    if (priceDisplay) priceDisplay.textContent = totalPrice;

    const planSummary = document.getElementById('payPlanSummary');
    if (planSummary) planSummary.textContent = `${totalLeaders} قائد — ${totalMembers} عضو إجمالي`;

    // تخزين البيانات
    window._selectedMembers = totalMembers;
    window._selectedLeaders = totalLeaders;
    window._leadersData = leadersData;


    // تخزين السعر للاستخدام لاحقاً
    window._selectedPrice = totalPrice;

    // تحديث روابط الدفع بالمبلغ الصحيح
    const paypalLink = document.getElementById('paypalLink');
    if (paypalLink) paypalLink.href = `https://paypal.me/momoom1994/${totalPrice}`;

        window.setActiveStep(3);
        window.openWin('winPayment');
};


// 3. دالة تأكيد الدفع وإرسال الطلب للمدير
window.confirmExternalPayment = async () => {
    const name = document.getElementById('subscribe_name_input')?.value.trim();
    const phone = document.getElementById('subscribe_phone_input')?.value.trim();
    const transferRef = document.getElementById('transfer_ref_input')?.value.trim();
    const payMethod = document.getElementById('pay_method_select')?.value || 'CliQ';
    const subEmail = document.getElementById('subscribe_email_input')?.value.trim() || '';
    const subCompany = document.getElementById('subscribe_company_input')?.value.trim() || '';
    const subPlan = window._selectedMembers || 5;
    const subLeaders = window._selectedLeaders || 1;
    const subPrice = window._selectedPrice || calcPrice(subPlan, subLeaders);

    if (!transferRef) return window.showNotif("يرجى إدخال رقم مرجع التحويل أو اسم المرسل", "error");

    window.showNotif("جاري توثيق الطلب وإرساله للقيادة...", "info");

    try {
        const reqId = "REQ-" + Date.now();
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId), {
            name: name,
            phone: phone,
            email: subEmail,
            companyName: subCompany || name,
            plan: subPlan,
            totalLeaders: subLeaders,
            leadersData: window._leadersData || [],
            price: subPrice,
            transferRef: transferRef,
            payMethod: payMethod,
            packageId: window._selectedPackageId || null,
            packageFeatures: window._selectedPackageFeatures || null,
            status: "Pending Payment Verification",
            timestamp: Date.now()
        });

// إشعار المشترك باستلام طلبه
        if (subEmail) {
            window.sendEmail('template_mf871pf', subEmail, name, {
                activation_code: `✅ تم استلام طلب اشتراكك بنجاح\n\nالاسم: ${name}\nعدد القادة: ${subLeaders}\nإجمالي الأعضاء: ${subPlan}\nالمبلغ: ${subPrice}$\n\n⏳ طلبك قيد المراجعة، سيتم إرسال أكواد القادة إليك فور اعتماد الدفع.`
            });
        }

        // إشعار المدير بالبريد
        const notifyTime = new Date().toLocaleString('ar-SA');
        window.sendEmail('template_mf871pf', 'gh247121@gmail.com', 'المدير', {
            activation_code: `طلب اشتراك جديد بانتظار مراجعتك\n\nالاسم: ${name}\nالهاتف: ${phone}\nطريقة الدفع: ${payMethod}\nمرجع التحويل: ${transferRef}\nالوقت: ${notifyTime}`
        });

        window.showNotif("تم رفع الطلب بنجاح! سيتم التواصل معك قريباً", "success");
        window.closeWin('winPayment');
        window.showOrderTracking(reqId, name, phone, transferRef, payMethod, subPlan, subPrice);

    } catch (e) {
        console.error("Payment Confirmation Error:", e);
        window.showNotif("حدث خطأ في الاتصال بالشبكة", "error");
    }
};




// دالة فتح شاشة تتبع الطلب للمشترك
window.showOrderTracking = (reqId, name, phone, transferRef, payMethod, plan, price) => {
    const win = document.getElementById('winOrderTracking');
    if (!win) return;

    document.getElementById('track_req_id').textContent = reqId;
    document.getElementById('track_name').textContent = name;
    document.getElementById('track_phone').textContent = phone;
    document.getElementById('track_ref').textContent = transferRef;
    document.getElementById('track_method').textContent = payMethod;
    document.getElementById('track_time').textContent = new Date().toLocaleString('ar-SA');
    const planEl = document.getElementById('track_plan');
    if (planEl) planEl.textContent = `باقة ${plan || 5} أعضاء — ${price || 200} $`;
    document.getElementById('track_status_label').textContent = '⏳ جاري مراجعة التحويل...';
    document.getElementById('track_status_label').className = 'text-amber-400 font-black text-sm text-center';

    document.querySelectorAll('.app-window').forEach(w => w.classList.add('hidden'));
    win.classList.remove('hidden');
    win.classList.add('flex');

    // تحديث تلقائي كل 15 ثانية
    clearInterval(window._trackingInterval);
    window._trackingInterval = setInterval(() => window.refreshOrderStatus(reqId), 15000);
};

window.refreshOrderStatus = async (reqId) => {
    try {
        const snap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId));
        if (!snap.exists()) return;
        const data = snap.data();
        const statusEl = document.getElementById('track_status_label');
        const step2El = document.getElementById('track_step2');
        const step3El = document.getElementById('track_step3');

        if (data.status === 'Approved') {
            if (statusEl) {
                statusEl.innerHTML = '✅ تمت الموافقة — أكوادك جاهزة أدناه';
                statusEl.className = 'text-emerald-400 font-black text-sm text-center';
            }
            if (step2El) {
                step2El.style.background = 'rgba(16,185,129,0.08)';
                step2El.style.border = '1px solid rgba(16,185,129,0.2)';
                const icon2 = step2El.querySelector('div');
                if (icon2) { icon2.textContent = '✓'; icon2.style.background = '#059669'; icon2.style.border = 'none'; icon2.style.color = '#fff'; icon2.classList.remove('animate-pulse'); }
                const title2 = step2El.querySelector('p');
                if (title2) title2.className = 'text-emerald-400 font-black text-sm';
            }
            if (step3El) {
                step3El.classList.remove('opacity-40');
                step3El.style.background = 'rgba(16,185,129,0.08)';
                step3El.style.border = '1px solid rgba(16,185,129,0.2)';
                const icon3 = step3El.querySelector('div');
                if (icon3) { icon3.textContent = '✓'; icon3.style.background = '#059669'; icon3.style.color = '#fff'; }
                const title3 = step3El.querySelector('p');
                if (title3) title3.className = 'text-emerald-400 font-black text-sm';
                const codesBox = document.getElementById('track_codes_box');
                const resendBtn = document.getElementById('track_resend_btn');
                if (codesBox && Array.isArray(data.assignedKeys) && data.assignedKeys.length) {
                    codesBox.innerHTML = data.assignedKeys.map((k, i) =>
                        `<div class="flex items-center justify-between bg-black/30 rounded-lg px-2 py-1.5 mt-1"><span class="text-cyan-300 font-mono font-black text-xs tracking-widest">${k}</span><span class="text-slate-500 text-[10px]">${i === 0 ? 'حساب الشركة' : 'قائد ' + i}</span></div>`
                    ).join('');
                    codesBox.classList.remove('hidden');
                }
                if (resendBtn) resendBtn.classList.remove('hidden');
            }
            clearInterval(window._trackingInterval);
        } else if (data.status === 'Rejected') {
            if (statusEl) {
                statusEl.textContent = '❌ تم رفض الطلب — تواصل مع الإدارة';
                statusEl.className = 'text-rose-400 font-black text-sm text-center';
            }
            clearInterval(window._trackingInterval);
        }
    } catch(e) { console.warn('Tracking refresh failed'); }
};

window.resendActivationEmail = async (reqId) => {
    try {
        const snap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId));
        if (!snap.exists()) return;
        const data = snap.data();
        if (!data.email || !Array.isArray(data.assignedKeys) || !data.assignedKeys.length) {
            window.showNotif('⛔ لا يوجد بريد أو أكواد مسجلة لهذا الطلب', 'error');
            return;
        }
        let expiryDate = '';
        try {
            const leaderSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', data.assignedKeys[0]));
            if (leaderSnap.exists()) expiryDate = leaderSnap.data().expiryDate || '';
        } catch(e) {}
        const codesText = data.assignedKeys.map((k, i) => (i === 0 ? `حساب الشركة: ${k}` : `قائد ${i}: ${k}`)).join('\n');
        const sent = await sendEmail('template_mf871pf', data.email, data.name || '', {
            activation_code: `${data.assignedKeys.length > 1 ? `أكواد الشركة (حساب الشركة + ${data.assignedKeys.length - 1} قائد)` : 'كود حساب الشركة'}:\n\n${codesText}\n\nتاريخ الانتهاء: ${expiryDate}`
        });
        window.showNotif(sent ? '📧 تم إعادة إرسال الأكواد لبريدك' : '⚠️ فشل الإرسال — الأكواد ظاهرة أعلاه، انسخها يدوياً', sent ? 'success' : 'error');
    } catch(e) {
        window.showNotif('⚠️ تعذّر إعادة الإرسال', 'error');
    }
};


// ===== طلب تجديد الاشتراك =====
window.requestRenewal = () => {
    if (window.myCompanyId && window.myCompanyId !== window.activeKey && !window.isCompanyOwner) {
        return window.showNotif('⛔ طلب التجديد متاح لمالك الشركة فقط', 'error');
    }
    const name = window.myLeaderName || 'قائد';
    window.showConfirm(
        'طلب تجديد الاشتراك 🔄',
        'سيتم إرسال طلب التجديد للإدارة عبر النظام.',
        async () => {
            try {
                await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', 'RNW-' + Date.now()), {
                    name: name,
                    type: 'renewal',
                    leaderKey: window.activeKey,
                    companyId: window.myCompanyId || '',
                    companyName: window.myCompanyName || '',
                    status: 'Pending Payment Verification',
                    timestamp: Date.now()
                });
                window.showNotif('✅ تم إرسال طلب التجديد للإدارة', 'success');
                document.getElementById('renewalBtn')?.classList.add('hidden');
                window.logActivity('renewal_request', `طلب تجديد من: ${name}`);
            } catch(e) {
                window.showNotif('❌ فشل إرسال الطلب', 'error');
            }
        }
    );
};


window.closeOrderTracking = () => {
    clearInterval(window._trackingInterval);
    document.getElementById('winOrderTracking')?.classList.add('hidden');
    document.getElementById('winOrderTracking')?.classList.remove('flex');
    window.resetEntryUI();
    const lock = document.getElementById('lockScreen');
    if (lock) { lock.classList.remove('hidden'); lock.classList.add('flex'); }
};



// --- محرك الإدارة والاستجابة المدمج (محدث لدعم التشفير) ---
window.changeUserKey = (type, oldDocId) => {
    // القائد يغير شفرة عضوه — مرة واحدة فقط بدون OTP (العلامة محفوظة في Firebase)
    if (window.userRole === 'leader' && type === 'member') {
        const m = (window.teamMembers || []).find(x => x.id === oldDocId);
        if (m && m.leaderKeyChanged === true && window.isCompanyOwner !== true) {
            window.showNotif("⛔ لقد نفّذت حقك بتغيير الشفرة — يرجى التواصل مع الدعم والصيانة", "error");
            return;
        }
    }

    // فتح النافذة
    const modal = document.getElementById('changeKeyModal');
    if (!modal) return;
    modal.style.display = 'flex';
    window._changeKeyContext = { type, oldDocId, isLeaderChange: window.userRole === 'leader' && window.isCompanyOwner !== true && type === 'member' };

    // تحديد البادئة حسب النوع
    const prefix = type === 'sub' ? 'LDR-' : 'MEM-';
    const prefixEl = document.getElementById('changeKeyPrefix');
    if (prefixEl) prefixEl.textContent = prefix;

    // تفريغ الحقول
    const suffix = document.getElementById('changeKeySuffix');
    const preview = document.getElementById('changeKeyPreview');
    const hidden = document.getElementById('changeKeyInput');
    if (suffix) { suffix.value = ''; suffix.focus(); }
    if (preview) preview.textContent = prefix + 'XXXXXX';
    if (hidden) hidden.value = '';
};

window._updateFullKey = () => {
    const ctx = window._changeKeyContext;
    const prefix = ctx?.type === 'sub' ? 'LDR-' : 'MEM-';
    const suffix = document.getElementById('changeKeySuffix')?.value.toUpperCase().trim() || '';
    const full = prefix + suffix;
    const preview = document.getElementById('changeKeyPreview');
    if (preview) preview.textContent = suffix ? full : prefix + 'XXXXXX';
    const hidden = document.getElementById('changeKeyInput');
    if (hidden) hidden.value = full;
};


window.confirmChangeKey = async () => {
    const ctx = window._changeKeyContext;
    if (!ctx) return;

    const suffix = document.getElementById('changeKeySuffix')?.value.trim();
    if (!suffix) return window.showNotif("أدخل الجزء الجديد من الشفرة أولاً", "error");
    const prefix = ctx.type === 'sub' ? 'LDR-' : 'MEM-';
    const newPlainKey = prefix + suffix.toUpperCase();


    window.closeChangeKeyModal();

    const path = ctx.type === 'sub' ? 'subscribers' : 'team_keys';

    try {
        const oldRef = doc(db, 'artifacts', appId, 'public', 'data', path, ctx.oldDocId);
        const snap = await getDoc(oldRef);

        if (!snap.exists()) return window.showNotif("الملف غير موجود", "error");
        let data = snap.data();

        // الفحص الحاسم من Firebase: القائد له تغيير واحد فقط
        if (ctx.isLeaderChange && data.leaderKeyChanged === true) {
            return window.showNotif("⛔ لقد نفّذت حقك بتغيير الشفرة — يرجى التواصل مع الدعم والصيانة", "error");
        }
        if (ctx.isLeaderChange) data.leaderKeyChanged = true;   // يُنسخ مع المستند الجديد
        else delete data.leaderKeyChanged;                       // تغيير المدير يعيد الحق للقائد

                const _ns = data.nsId || '';
        if (!_ns) return window.showNotif("⛔ هذا الحساب بلا رمز شركة (nsId)، لا يمكن تغيير شفرته", "error");
        const hashedKey = await window.nsDocId(_ns, newPlainKey);
        const maskedKey = newPlainKey.substring(0, 4) + "***" + newPlainKey.slice(-2);

        if (ctx.type === 'sub') {
            data.subKey = maskedKey;
        } else {
            data.teamKey = maskedKey;
        }
        data.secretKey = newPlainKey;
        data.isEncrypted = true;
        data.updatedAt = Date.now();

        const newRef = doc(db, 'artifacts', appId, 'public', 'data', path, hashedKey);
        if (hashedKey !== ctx.oldDocId) {
            const _dup = await getDoc(newRef);
            const _dupLegacy = newPlainKey !== ctx.oldDocId ? await getDoc(doc(db, 'artifacts', appId, 'public', 'data', path, newPlainKey)) : null;
            if (_dup.exists() || (_dupLegacy && _dupLegacy.exists())) {
                return window.showNotif("⛔ هذه الشفرة غير متاحة، اختر شفرة أخرى", "error");
            }
        }
        await setDoc(newRef, data);

        if (hashedKey !== ctx.oldDocId) {
            await deleteDoc(oldRef);
        }

        window.showNotif("تم تغيير وتشفير الشفرة بنجاح 🔒", "success");
        window.closeMemberDetailModal?.(); window.closeSubDetailModal?.();
        let _tries = 0;
        const _t = setInterval(() => {
            _tries++;
            const list = ctx.type === 'sub' ? (window.subscribers || []) : (window.teamMembers || []);
            if (list.some(x => x.id === hashedKey)) {
                clearInterval(_t);
                if (ctx.type === 'sub') window.openSubDetail(hashedKey); else window.openMemberDetail(hashedKey);
            } else if (_tries > 20) clearInterval(_t);
        }, 300);
    } catch (e) {
        window.showNotif("فشل في تغيير الشفرة", "error");
        console.error(e);
    }
};

window.closeChangeKeyModal = () => {
    const m = document.getElementById('changeKeyModal');
    if (m) m.style.display = 'none';
    window._changeKeyContext = null;
};





const getIsoValue = (val) => {
    if (!val) return "--";
    const parts = String(val).split('/');
    if (window.leakSize === 'small') {
        return parts[0] ? parts[0].trim() : val;
    } else {
        return parts[1] ? parts[1].trim() : (parts[0] ? parts[0].trim() : val);
    }
};





// --- 2. محرك الاستجابة MASTER (المحاكي والملصقات) ---
        window.renderMaterialUI = (m) => {
            document.getElementById('resView')?.classList.remove('hidden');
            document.getElementById('sideQuickNav')?.classList.remove('hidden');
            window.applySideFeatures?.();


// --- تحديث مسافات العزل في التصميم المطور الجديد ---
const isoInit = document.getElementById('iso_initial');
    const isoDay = document.getElementById('iso_day');
    const isoNight = document.getElementById('iso_night');

    if (isoInit && isoDay && isoNight) {
        // استخدام الدالة الذكية getIsoValue لكل حالة
        isoInit.textContent = getIsoValue(m.isolation?.initial);
        isoDay.textContent = getIsoValue(m.isolation?.day);
        isoNight.textContent = getIsoValue(m.isolation?.night);
    }

            
            const safeUpdate = (id, val, isHTML = false) => {
                const el = document.getElementById(id);
                if (el) { if (isHTML) el.innerHTML = val; else el.textContent = val; }
            };

            safeUpdate('resU', m.un || m.UN || "----");
            safeUpdate('resN', m.name || m.Name || "غير معروف");
            safeUpdate('resForm', (m.formula || "--").replace(/(\d+)/g, '<span class="formula-sub">$1</span>'), true);
            safeUpdate('resGuideNum', m.guide || m.Guide || "--");
            safeUpdate('resA', m.extinguishingAgent || "راجع الدليل.");
            safeUpdate('resPpe', m.ppe || "وقاية كاملة.");


// --- الخطوة الجديدة: تحديث نقاط استخدام المادة (4 نقاط) ---
    const usagePointsCont = document.getElementById('usagePoints');
    if (usagePointsCont) {
        // جلب البيانات من حقل 'uses' أو 'Usage' في السحابة
        const points = Array.isArray(m.uses) ? m.uses : (m.Usage ? m.Usage.split('\n') : ["لا توجد بروتوكولات استخدام مسجلة."]);
        usagePointsCont.innerHTML = points.slice(0, 4).map(point => `
            <div class="flex items-start gap-4 p-4 bg-white/5 rounded-2xl border border-white/5 hover:bg-blue-600/5 transition-all">
                <span class="text-blue-500 font-black text-xl">✦</span>
                <p class="text-slate-200 font-bold italic text-lg leading-tight text-right">${point.trim()}</p>
            </div>
        `).join('');
    }


            const lb = (id, data) => { 
                const el = document.getElementById(id);
                if(el) {
                    let pts = Array.isArray(data) ? data : (typeof data === 'string' ? data.split('\n') : []);
                    el.innerHTML = pts.map(t => `<li class='flex gap-3 text-lg font-bold italic text-right'><span class='text-blue-500'>●</span>${t.trim()}</li>`).join('');
                }
            };
            lb('listH', m.hazards); lb('listF', m.fire); lb('listS', m.spill);
            lb('listHandling', m.handling);
            const handlingSec = document.getElementById('handlingSection');
            if (handlingSec) handlingSec.classList.toggle('hidden', !m.handling || m.handling.length === 0);
            if(window.drawPlacard) window.drawPlacard(m.class || "خطر");
            document.getElementById('btnCameoCheck')?.classList.toggle('hidden', !(window.cameoAllowed && window.cameoAllowed()));
                    if(window.drawPlume) window.drawPlume(m);
        };


window.drawPlume = (m) => {
    const canvas = document.getElementById('plumeCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    // تنظيف الكانفاس مع إضافة لمسة تباين
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const cx = canvas.width / 2;
    const cy = canvas.height * 0.75; // رفع نقطة المركز قليلاً للأعلى

    const parse = (s) => { 
        if (!s) return 0; 
        let v = parseFloat(String(s).match(/\d+(\.\d+)?/)?.[0] || 0); 
        return String(s).includes("كم") ? v * 1000 : v; 
    };

    const iVal = window.leakSize === "small" ? parse(m.isolation?.initial?.split('/')[0] || m.isolation?.initial) : parse(m.isolation?.initial?.split('/')[1] || m.isolation?.initial);
    const eVal = window.leakSize === "small" ? parse(m.isolation?.day?.split('/')[0] || m.isolation?.day) : parse(m.isolation?.day?.split('/')[1] || m.isolation?.day);

    const scale = 0.25; // تحسين مقياس الرسم
    const r_iso = Math.max(40, Math.min(iVal * scale, 150)); 
    const l_evac = Math.max(100, Math.min(eVal * scale, 450)); 

    // --- 1. رسم دوائر المدى الرادارية (Background Grid) ---
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = "rgba(0, 209, 255, 0.1)";
    ctx.setLineDash([2, 4]);
    for(let r = 50; r <= 400; r += 50) {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
    }
    
    // رسم خطوط الزوايا (Crosshair)
    ctx.beginPath();
    ctx.moveTo(-canvas.width, 0); ctx.lineTo(canvas.width, 0);
    ctx.moveTo(0, -canvas.height); ctx.lineTo(0, canvas.height);
    ctx.stroke();
    ctx.restore();

    // --- 2. رسم السحابة التكتيكية (The Plume) ---
    ctx.save();
    ctx.translate(cx, cy);
    const angleRad = (window.windDirection - 180) * (Math.PI / 180);
    ctx.rotate(angleRad);

    if (eVal > 0) {
        const spreadWidth = 50 + (window.ambientTemp * 0.5) + (window.windSpeed * 0.2);
        
        ctx.shadowBlur = 20;
        ctx.shadowColor = "rgba(249, 115, 22, 0.5)"; // توهج السحابة

        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(-spreadWidth, -l_evac/3, -spreadWidth/1.5, -l_evac, 0, -l_evac);
        ctx.bezierCurveTo(spreadWidth/1.5, -l_evac, spreadWidth, -l_evac/3, 0, 0);
        
        const grad = ctx.createLinearGradient(0, 0, 0, -l_evac);
        grad.addColorStop(0, 'rgba(249, 115, 22, 0.8)'); // لون برتقالي تكتيكي كثيف
        grad.addColorStop(0.5, 'rgba(249, 115, 22, 0.3)');
        grad.addColorStop(1, 'rgba(249, 115, 22, 0)'); 
        
        ctx.fillStyle = grad;
        ctx.fill();
        
        // رسم حدود السحابة بخط متوهج
        ctx.setLineDash([]);
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(249, 115, 22, 0.6)';
        ctx.stroke();
    }

    // --- 3. منطقة العزل (Danger Zone) ---
    ctx.shadowBlur = 15;
    ctx.shadowColor = "rgba(255, 0, 0, 0.5)";
    ctx.beginPath();
    ctx.arc(0, 0, r_iso, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.2)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#ef4444';
    ctx.stroke();

    // --- 4. نقطة التصادم (Impact Point) ---
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.strokeStyle = "#ff0000";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.restore();

    // --- 5. تسميات البيانات على الكانفاس ---
    ctx.fillStyle = "rgba(0, 209, 255, 0.8)";
    ctx.font = "bold 12px monospace";
    ctx.textAlign = "right";
    ctx.fillText(`RANGE: ${eVal}m`, canvas.width - 20, canvas.height - 20);
    ctx.textAlign = "left";
    ctx.fillText(`ZONE: ${iVal}m`, 20, canvas.height - 20);
    
    // علامة "بؤرة الحادث" التكتيكية
    ctx.fillStyle = "white";
    ctx.font = "900 14px Tajawal";
    ctx.textAlign = "center";
    ctx.shadowBlur = 10;
    ctx.shadowColor = "#000";
    ctx.fillText("⚠️ موقع الحادث", cx, cy + 40);
};




// --- 3. بوابة الدخول السيادية (مقفل تشفيرياً 100%) ---


// ===== نظام الفترة التجريبية =====
window.startTrialMode = () => {
    document.getElementById('entryOptions')?.classList.add('hidden');
    document.getElementById('trialFields')?.classList.remove('hidden');
};

window.requestTrial = async () => {
    const name = document.getElementById('trialNameInput')?.value.trim();
    const phone = document.getElementById('trialPhoneInput')?.value.trim();
    const trialEmail = document.getElementById('trialEmailInput')?.value.trim();
    const msgEl = document.getElementById('trialMsg');

    if (!name || name.length < 3) { if(msgEl){msgEl.textContent='⚠️ أدخل الاسم الكامل';msgEl.style.color='#f59e0b';} return; }
    if (!phone || phone.length < 9) { if(msgEl){msgEl.textContent='⚠️ أدخل رقم هاتف صحيح';msgEl.style.color='#f59e0b';} return; }

    if(msgEl){msgEl.textContent='⏳ جاري إرسال الطلب...';msgEl.style.color='#60a5fa';}

    try {
        // التحقق من الحظر
        const phoneHash = await hashInput(phone, 'TRIAL_SALT_2024');
        const blockedSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'blocked_trials', phoneHash));
        if (blockedSnap.exists()) {
            if(msgEl){msgEl.textContent='⛔ هذا الرقم محظور من التجربة المجانية';msgEl.style.color='#ef4444';}
            return;
        }

        // التحقق من وجود طلب سابق
        const existingSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'trials', phoneHash));
        if (existingSnap.exists()) {
            const d = existingSnap.data();
            if (d.status === 'pending') {
                if(msgEl){msgEl.textContent='⏳ طلبك قيد المراجعة من الإدارة';msgEl.style.color='#f59e0b';}
                return;
            }
            if (d.status === 'active' && d.expiryDate > Date.now()) {
                if (msgEl) { msgEl.textContent = '✅ تجربتك مفعّلة. ادخل من «تسجيل الدخول» برمز الشركة وكود القائد المرسلين لك.'; msgEl.style.color = '#10b981'; }
                return;
                const daysLeft = Math.ceil((d.expiryDate - Date.now()) / (1000*60*60*24));
                window.activeKey = phoneHash;
                window.listenMasterBroadcast?.();
                window.isTrial = true;
                window.trialDaysLeft = daysLeft;
                return window.launchOS('leader', phoneHash, `مرحباً ${name} — تجربتك نشطة (${daysLeft} أيام متبقية)`);
            }
            if (d.status === 'rejected') {
                if(msgEl){msgEl.textContent='❌ تم رفض طلب تجربتك من الإدارة';msgEl.style.color='#ef4444';}
                return;
            }
            if (d.expiryDate && d.expiryDate < Date.now()) {
                if(msgEl){msgEl.textContent='⛔ انتهت فترة تجربتك المجانية';msgEl.style.color='#ef4444';}
                return;
            }
        }

        // حفظ الطلب بحالة pending
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'trials', phoneHash), {
            name, phone, email: trialEmail || '',
            phoneHash, status: 'pending',
            requestedAt: Date.now(),
            expiryDate: null,
            maxMembers: 2
        });

        // إشعار المدير
        const notifyTime = new Date().toLocaleString('ar-SA');
        window.sendEmail('template_mf871pf', 'gh247121@gmail.com', 'المدير', {
            activation_code: `طلب تجربة مجانية جديد\n\nالاسم: ${name}\nالهاتف: ${phone}\nالوقت: ${notifyTime}\n\nيرجى الموافقة أو الرفض من نافذة المالية والاشتراكات`
        });

        if(msgEl){msgEl.textContent='✅ تم إرسال طلبك — انتظر موافقة الإدارة خلال 24 ساعة';msgEl.style.color='#10b981';}

    } catch(e) {
        if(msgEl){msgEl.textContent='❌ خطأ في الإرسال، حاول مجدداً';msgEl.style.color='#ef4444';}
    }
};

// رفض التجربة من المدير
window.rejectTrialByAdmin = async (phoneHash, name) => {
    window.showConfirm('رفض الطلب', `رفض طلب تجربة ${name}؟`, async () => {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'trials', phoneHash), {
            status: 'rejected',
            rejectedAt: Date.now()
        });
        window.showNotif(`❌ تم رفض طلب ${name}`, 'error');
        window.loadTrials();
    });
};
// تفعيل التجربة من المدير — ينشئ حساباً حقيقياً مؤقتاً (مساحة أسماء مستقلة + قائد واحد) بدل جلسة مجهولة
window.activateTrialByAdmin = async (phoneHash, name, phone, email) => {
    try {
        const trialRef = doc(db, 'artifacts', appId, 'public', 'data', 'trials', phoneHash);
        const tSnap = await getDoc(trialRef);
        if (tSnap.exists() && tSnap.data().status === 'active') {
            return window.showNotif('ℹ️ هذه التجربة مفعّلة مسبقاً', 'error');
        }
        const expiryMs = Date.now() + 3 * 24 * 60 * 60 * 1000;
        const expiryStr = new Date(expiryMs).toISOString().split('T')[0];

        // حساب حقيقي مؤقت: رمز تعريفي خاص + قائد واحد (يضيف حتى عضوين)
        const nsId = 'NS-' + window.genAccessCode().slice(0, 8);
        const accessCode = await window.ensureCompanyAccess(nsId, 'تجربة: ' + name);
        const plainKey = 'LDR-' + window.genAccessCode().slice(0, 8);
        const maskedKey = plainKey.substring(0, 4) + '***' + plainKey.slice(-2);
        const hk = await window.nsDocId(nsId, plainKey);
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', hk), {
            ownerName: name,
            phone: phone || '',
            subKey: maskedKey,
            secretKey: plainKey,
            nsId,
            isEncrypted: true,
            isPaid: true,
            paymentStatus: 'comp',
            paymentMethod: 'trial',
            pricePaid: 0,
            status: 'active',
            expiryDate: expiryStr,
            maxMembers: 2,
            features: null,
            companyId: nsId,
            companyName: 'تجربة: ' + name,
            isCompanyOwner: true,
            isLeader: true,
            isTrial: true,
            trialPhoneHash: phoneHash,
            createdAt: Date.now(),
            updatedAt: Date.now()
        });

        await updateDoc(trialRef, {
            status: 'active',
            expiryDate: expiryMs,
            activatedAt: Date.now(),
            maxMembers: 2
        });

        const codesText = 'تجربتك المجانية مفعّلة لمدة 3 أيام (حتى ' + expiryStr + ')\n\n' +
            'للدخول: افتح «تسجيل الدخول» ثم أدخل:\n' +
            '1) الرمز التعريفي: ' + accessCode + '\n' +
            '2) اختر «قائد»\n' +
            '3) الكود: ' + plainKey.replace(/^LDR-/, '');

        // إشعار المشترك: موعد التجربة + بيانات الدخول (إن وُجد بريده)
        if (email) {
            const startDate = new Date().toLocaleDateString('ar-SA');
            const expiryDateStr = new Date(expiryMs).toLocaleDateString('ar-SA');
            window.sendEmail('template_6stfptk', email, name, { start_date: startDate, expiry_date: expiryDateStr });
            window.sendEmail('template_mf871pf', email, name, { activation_code: codesText });
        }

        window.showKeyAlert('✅ تجربة ' + name + ' — أرسل له هذه البيانات', codesText.replace(/\n/g, '   |   '));
        window.logActivity?.('trial_activate', 'تفعيل تجربة مجانية: ' + name);
        window.loadTrials();
    } catch (e) {
        console.error('activateTrialByAdmin error:', e);
        window.showNotif('⛔ فشل تفعيل التجربة', 'error');
    }
};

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



// ===== نظام البلاغات الطارئة =====
window.openEmergencyReport = () => window.sendFieldReport({ quick: true });
window._legacyOpenEmergencyReport = () => {
    const modal = document.getElementById('winEmergencyReport');
    if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
    // تحديد المادة الحالية إن وجدت
    const currentMat = window.currentMaterial;
    if (currentMat) {
        const matEl = document.getElementById('emergencyMaterial');
        if (matEl) matEl.value = currentMat.name || currentMat.NAME || '';
        const unEl = document.getElementById('emergencyUN');
        if (unEl) unEl.value = currentMat.un || currentMat.UN || '';
    }
};


window.sendEmergencyReport = async () => {
    const memberName = window.myMemberName || 'عضو غير معروف';
    const material = document.getElementById('emergencyMaterial')?.value.trim() || 'غير محددة';
    const unNum = document.getElementById('emergencyUN')?.value.trim() || '—';
    const level = document.getElementById('emergencyLevel')?.value || 'متوسط';
    const notes = document.getElementById('emergencyNotes')?.value.trim() || '';

    // الحصول على الموقع الجغرافي
    const getLocation = () => new Promise((resolve) => {
        if (!navigator.geolocation) return resolve(null);
        navigator.geolocation.getCurrentPosition(
            pos => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy }),
            () => resolve(null),
            { timeout: 5000 }
        );
    });

    window.showNotif("📍 جاري تحديد موقعك...", "success");
    const loc = await getLocation();

    const reportData = {
        memberName,
        materialName: material,
        unNum,
        priority: (level === 'عالي' || level === 'حرج') ? 'high' : 'normal',
        notes,
                location: loc,
        coords: loc ? { lat: loc.lat, lng: loc.lng } : null,
        un: unNum,
        material: material,
        parentKey: window.activeParentKey || '',
        timestamp: Date.now(),
        status: 'new',
        type: 'emergency'
    };

    try {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'reports'), reportData);
        window.showNotif("🚨 تم إرسال البلاغ للقائد بنجاح!", "success");
        document.getElementById('winEmergencyReport')?.classList.add('hidden');
        document.getElementById('winEmergencyReport')?.classList.remove('flex');
        // تفريغ الحقول
        ['emergencyMaterial','emergencyUN','emergencyNotes'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
} catch(e) {
        window.showNotif("فشل إرسال البلاغ — تحقق من الاتصال", "error");
    }
};


window.renderSubTable = () => {
    const t = document.getElementById('subTableBody');
    if(!t) return;

    // نبدأ من مجموعة الشركات الحقيقية (تظهر حتى لو بلا قادة)، ثم نُلحق القادة
    const companies = {};
    (window.companiesRaw || []).forEach(c => {
        companies[c.id] = { id: c.id, name: c.name || c.id, phone: c.phone || '', whatsapp: c.whatsapp || '', email: c.email || '', maxLeaders: c.maxLeaders, memberPool: c.memberPool, leaders: [] };
    });
    (window.subscribers || []).forEach(s => {
        const cId = s.companyId || s.id;
        if (!companies[cId]) companies[cId] = { id: cId, name: s.companyName || s.ownerName || cId, leaders: [] };
        companies[cId].leaders.push(s);
    });
    window._companiesIndex = companies;

    t.innerHTML = Object.values(companies).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar')).map(c => {
        const totalMembers = c.leaders.filter(l => l.isLeader !== false).reduce((sum, l) => sum + (l.maxMembers || 5), 0);
        const activeCount = c.leaders.filter(l => !(l.expiryDate && new Date(l.expiryDate) < new Date())).length;
        const allExpired = activeCount === 0;
        return `
        <div class="leader-card cursor-pointer rounded-2xl p-5 text-center transition-all hover:scale-105 hover:-translate-y-1.5"
             data-expired="${allExpired ? 'true' : 'false'}"
             data-search="${esc(c.leaders.map(l => l.ownerName || '').join(' '))}"
             onclick="window.openCompanyDetail('${c.id}')"
             style="background:linear-gradient(160deg,rgba(255,255,255,0.06),rgba(255,255,255,0.015)); border:1.5px solid rgba(255,255,255,0.1); box-shadow:0 6px 22px rgba(0,0,0,0.25), inset 0 1px 0 rgba(255,255,255,0.05);">
            <div class="w-16 h-16 mx-auto mb-3 rounded-2xl flex items-center justify-center text-3xl transition-all" style="background:linear-gradient(135deg,rgba(220,38,38,0.25),rgba(245,158,11,0.1)); border:1.5px solid rgba(245,158,11,0.4); box-shadow:0 4px 14px rgba(220,38,38,0.15), inset 0 1px 0 rgba(255,255,255,0.1);">🏢</div>
            <p class="leader-name text-white font-black text-base truncate">${esc(c.name)}</p>
            <p class="text-[11px] text-slate-400 font-bold truncate mt-1">${(() => {
                const fl = c.leaders.filter(l => l.isLeader !== false);
                const al = fl.reduce((s, l) => s + (parseInt(l.maxMembers) || 0), 0);
                return (c.maxLeaders !== undefined || c.memberPool !== undefined)
                                        ? `${fl.length} قائد (الحد ${c.maxLeaders ?? fl.length}) · ${al} عضو (الحد ${c.memberPool ?? al})`
                    : `${fl.length} قائد · ${totalMembers} عضو`;
            })()}</p>
            <span class="inline-block mt-2.5 text-[11px] px-3 py-1 rounded-full font-black ${allExpired ? 'bg-slate-500/20 text-slate-400 border border-slate-400/30' : 'bg-emerald-500/20 text-emerald-400 border border-emerald-400/30'}">
                ${allExpired ? '⛔ الكل منتهي' : `✅ ${activeCount} نشط`}
            </span>
        </div>`;
    }).join('');

    window.filterSubs();
};

window.openSubDetail = (docId) => {
    window.closeAllSubModals();
    const s = window.subscribers.find(x => x.id === docId);
    if (!s) return;

    document.getElementById('subDetail_name').textContent = s.ownerName || '—';
    const subLineEl = document.getElementById('subDetail_sub');
    if (subLineEl) subLineEl.textContent = `${s.isCompanyOwner === true ? '👑 مالك الشركة' : '🎖️ قائد'} · 🏢 ${s.companyName || s.ownerName || ''}`;
    const avatarInitialEl = document.getElementById('subDetail_avatarInitial');
    if (avatarInitialEl) avatarInitialEl.textContent = (s.ownerName || '؟').trim().charAt(0).toUpperCase();
    const keyEl = document.getElementById('subDetail_key');
    keyEl.innerHTML = s.isEncrypted ? `<span class="text-emerald-400">🔒 ${s.subKey}</span>` : (s.subKey || '—');
    document.getElementById('subDetail_capacity').textContent = (s.maxMembers || 5) + ' أعضاء';
    document.getElementById('subDetail_price').textContent = s.pricePaid ? s.pricePaid + ' $' : '—';

    const statusEl = document.getElementById('subDetail_status');
    if (s.paymentStatus === 'paid') { statusEl.textContent = '✅ مدفوع'; statusEl.className = 'font-black text-sm text-emerald-400'; }
    else if (s.paymentStatus === 'comp') { statusEl.textContent = '🎁 مجاني'; statusEl.className = 'font-black text-sm text-cyan-400'; }
    else if (s.paymentStatus === 'pending') { statusEl.textContent = '⏳ معلّق'; statusEl.className = 'font-black text-sm text-amber-400'; }
    else { statusEl.textContent = '—'; statusEl.className = 'font-black text-sm text-slate-400'; }

    document.getElementById('subDetail_validity').textContent = s.expiryDate || 'غير محدد';

    document.getElementById('subDetail_btnTeam').onclick = () => {
        window._ldRemember(docId);
        try {
            window.openLeaderQuickRoster(docId, s.ownerName);
        } catch(e) {
            alert('خطأ: ' + e.message + '\n' + e.stack);
        }
    };
    document.getElementById('subDetail_btnReveal').onclick = () => window.revealKey('sub', docId);
    document.getElementById('subDetail_btnChangeKey').onclick = () => window.changeUserKey('sub', docId);
        document.getElementById('subDetail_btnEdit').onclick = () => { window._ldRemember(docId); window.closeSubDetailModal(); window.startEditSub(docId); };
    document.getElementById('subDetail_btnReset').onclick = () => window.resetDevice('sub', docId);
        document.getElementById('subDetail_btnDelete').onclick = () => { window._ldRemember(docId); window.closeSubDetailModal(); window.deleteEntry('sub', docId); };
    document.getElementById('subDetail_btnGrantLogout').onclick = () => {
        const extra = prompt('كم عدد التغييرات الإضافية المسموحة لكود الخروج؟', '1');
        if (extra === null) return;
        const n = Number(extra);
        if (!n || n <= 0) { window.showNotif('⛔ أدخل رقمًا صحيحًا أكبر من صفر', 'error'); return; }
        window.grantLogoutChanges('leader', docId, n);
    };

    const modal = document.getElementById('subDetailModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.closeSubDetailModal = () => {
    const modal = document.getElementById('subDetailModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};


window.filterPayments = (query) => {
    const list = document.getElementById('finPaymentsList');
    if (!list) return;
    const q = query.toLowerCase().trim();
    list.querySelectorAll('.payment-item').forEach(item => {
        const text = (item.dataset.search || item.textContent).toLowerCase();
        item.style.display = !q || text.includes(q) ? '' : 'none';
    });
};



// ===== نافذة المالية والاشتراكات =====
window.financeTab = (tab) => {
        ['stats','pending','trials','payments','blocked','pricing'].forEach(t => {
        document.getElementById(`fpanel_${t}`)?.classList.add('hidden');
        document.getElementById(`fpanel_${t}`)?.classList.remove('flex');
        document.getElementById(`ftab_${t}`)?.classList.remove('is-active');
    });
    const panel = document.getElementById(`fpanel_${tab}`);
    panel?.classList.remove('hidden');
    panel?.classList.add('flex');
    document.getElementById(`ftab_${tab}`)?.classList.add('is-active');
    const _titles = { stats:'الإحصائيات', pending:'الطلبات المعلقة', trials:'التجارب المجانية', payments:'سجل الدفعات والمشتركون', blocked:'الأرقام المحظورة', pricing:'الأسعار والباقات' };
    const _ft = document.getElementById('finSectionTitle');
    if (_ft) _ft.textContent = _titles[tab] || '';
    if (tab === 'pending') window.loadFinancePending();
// تحديث badges التبويبات
        const updateBadge = (id, count) => {
            const el = document.getElementById(`ftab_${id}_badge`);
            if (!el) return;
            if (count > 0) { el.textContent = count; el.classList.remove('hidden'); }
            else el.classList.add('hidden');
        };
        // جلب عدد الطلبات المعلقة
        getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'pending_requests'))
            .then(s => updateBadge('pending', s.docs.filter(d => d.data().status === 'Pending Payment Verification').length))
            .catch(() => {});
        // جلب عدد التجارب المعلقة
        getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'trial_requests'))
            .then(s => updateBadge('trials', s.docs.filter(d => d.data().status === 'pending').length))
            .catch(() => {});
        // جلب عدد المحظورين
        getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'blocked_phones'))
            .then(s => updateBadge('blocked', s.size))
            .catch(() => {});
    window.loadFinanceStats();
    if (tab === 'trials') window.loadTrials();
    if (tab === 'payments') window.loadPayments();
    if (tab === 'blocked') window.loadBlocked();
    if (tab === 'pricing') window.loadPricingSettings();
};


window.loadFinanceStats = async () => {
    try {
        const subsSnap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'subscribers'));
        const subs = subsSnap.docs.map(d => d.data()).filter(s => s.isPaid);
        const reqSnap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'pending_requests'));
        const approvedIncome = reqSnap.docs.map(d => d.data())
            .filter(r => r.status === 'Approved')
            .reduce((a, r) => a + (Number(r.price) || 0), 0);
        const manualIncome = subs
            .filter(s => !s.parentRequest && s.paymentStatus === 'paid')
            .reduce((a, s) => a + (Number(s.pricePaid) || 0), 0);
        const totalIncome = approvedIncome + manualIncome;

        const byCompany = {};
        subs.forEach(s => { const k = s.companyId || s.subKey; (byCompany[k] = byCompany[k] || []).push(s); });
        const nowTs = Date.now();
        const isLive = s => s.status === 'active' && !(s.expiryDate && new Date(s.expiryDate).getTime() < nowTs);
        const groups = Object.values(byCompany);
        const activeSubs = groups.filter(g => g.some(isLive)).length;
        const expiredSubs = groups.length - activeSubs;

        const trialsSnap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'trials'));
        const pendingTrials = trialsSnap.docs.filter(d => d.data().status === 'pending').length;
        const activeTrials = trialsSnap.docs.filter(d => d.data().status === 'active').length;

        const statsEl = document.getElementById('financeStats');
                const kpi = (cls, ico, tag, val, lbl, c, soft, unit = '') => `
            <div class="fin-kpi ${cls}" style="--k:${c};--k-soft:${soft}">
                <div class="k-top"><span class="k-ico">${ico}</span><span class="k-tag">${tag}</span></div>
                <div class="k-val">${val}${unit ? `<small>${unit}</small>` : ''}</div>
                <div class="k-lbl">${lbl}</div>
            </div>`;
        if (statsEl) statsEl.innerHTML =
            kpi('is-hero', '💵', 'سنوي', totalIncome,   'إجمالي الدخل',   '#38bdf8', 'rgba(56,189,248,.18)', '$') +
            kpi('',        '✅', 'نشط',  activeSubs,    'شركات نشطة',    '#34d399', 'rgba(52,211,153,.16)') +
            kpi('',        '⛔', 'منتهي', expiredSubs,  'شركات منتهية',  '#fb7185', 'rgba(251,113,133,.16)') +
            kpi('',        '⏳', 'معلق', pendingTrials, 'تجارب معلقة',   '#fbbf24', 'rgba(251,191,36,.16)') +
            kpi('',        '🎯', 'نشط',  activeTrials,  'تجارب نشطة',    '#c084fc', 'rgba(192,132,252,.16)');
    } catch(e) {}
};

window.loadFinancePending = async () => {
    const list = document.getElementById('finPendingList');
    if (!list) return;
    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'pending_requests'));
        const pending = snap.docs.map(d => ({id: d.id, ...d.data()})).filter(r => r.status === 'Pending Payment Verification');
                if (pending.length === 0) { list.innerHTML = `<div class="fin-empty"><div class="fe-ico">✅</div><p class="fe-t">لا توجد طلبات معلقة</p><p class="fe-s">جميع الطلبات تمت معالجتها</p></div>`; return; }
        list.innerHTML = pending.map(r => `
            <div class="fin-card">
                <div class="fc-top">
                    <div class="fc-av">${esc(String(r.name || '?').trim().charAt(0))}</div>
                    <div class="fc-info">
                        <p class="fc-name">${esc(r.name)}</p>
                        <p class="fc-co">🏢 ${esc(r.companyName || r.name)}</p>
                    </div>
                    <span class="fin-pill warn">⏳ بانتظار المراجعة</span>
                </div>
                <div class="fc-stats">
                    <div class="fc-stat" style="--k:#818cf8"><b>${esc(r.payMethod || 'CliQ')}</b><small>طريقة الدفع</small></div>
                    <div class="fc-stat" style="--k:#34d399"><b>${esc(r.price || 0)} $</b><small>المبلغ</small></div>
                    <div class="fc-stat" style="--k:#c084fc"><b>${esc(r.totalLeaders || 1)} قائد</b><small>عدد القادة</small></div>
                </div>
                <div class="fc-meta">
                    <span class="fc-chip">🕒 ${new Date(r.timestamp).toLocaleString('ar-SA')}</span>
                    <span class="fc-chip" dir="ltr">📞 ${esc(r.phone)}</span>
                    <span class="fc-chip" dir="ltr">🔑 ${esc(r.transferRef || '—')}</span>
                </div>
                <div class="fc-actions">
                    <button class="fa fa-ok" onclick="window.approveRequest('${escJs(r.id)}','${escJs(r.name)}','${escJs(r.phone)}')">✅ اعتماد</button>
                    <button class="fa fa-bad" onclick="window.rejectRequest('${escJs(r.id)}','${escJs(r.name)}')">❌ رفض</button>
                </div>
            </div>`).join('');
    } catch(e) { list.innerHTML = '<p class="text-center text-rose-500 text-xs py-10">خطأ في التحميل</p>'; }
};

window.loadTrials = async () => {
    const list = document.getElementById('finTrialsList');
    if (!list) return;
    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'trials'));
        const trials = snap.docs.map(d => ({id: d.id, ...d.data()}));
        if (trials.length === 0) { list.innerHTML = `<div class="fin-empty"><div class="fe-ico">📭</div><p class="fe-t">لا توجد طلبات تجربة</p></div>`; return; }
        list.innerHTML = trials.map(t => {
            const isPending = t.status === 'pending';
            const isRejected = t.status === 'rejected';
            const isActive = t.status === 'active' && t.expiryDate > Date.now();
            const daysLeft = t.expiryDate ? Math.ceil((t.expiryDate - Date.now()) / (1000*60*60*24)) : 0;
            const pill = isPending ? ['warn', '⏳ بانتظار الموافقة']
                : isRejected ? ['bad', '❌ مرفوض']
                : isActive ? ['ok', `✅ نشط — ${daysLeft} أيام`]
                : ['mute', '⛔ منتهي'];
            const actions = isPending ? `
                <button class="fa fa-ok" onclick="window.activateTrialByAdmin('${escJs(t.id)}','${escJs(t.name)}','${escJs(t.phone)}','${escJs(t.email||'')}')">✅ موافقة</button>
                <button class="fa fa-bad" onclick="window.rejectTrialByAdmin('${escJs(t.id)}','${escJs(t.name)}')">❌ رفض</button>
            ` : `
                <button class="fa fa-warn" onclick="window.blockTrial('${escJs(t.id)}','${escJs(t.name)}')">🚫 حظر</button>
                <button class="fa" onclick="window.deleteTrial('${escJs(t.id)}')">🗑️ حذف</button>
            `;
            return `
            <div class="fin-card">
                <div class="fc-top">
                    <div class="fc-av">${esc(String(t.name || '?').trim().charAt(0))}</div>
                    <div class="fc-info">
                        <p class="fc-name">${esc(t.name)}</p>
                        <p class="fc-co fc-ltr">${esc(t.phone)}</p>
                    </div>
                    <span class="fin-pill ${pill[0]}">${pill[1]}</span>
                </div>
                <div class="fc-actions">${actions}</div>
            </div>`;
        }).join('');
    } catch(e) { list.innerHTML = '<p class="text-center text-rose-500 text-xs py-10">خطأ في التحميل</p>'; }
};

window.loadPayments = async () => {
    const list = document.getElementById('finPaymentsList');
    if (!list) return;
    // تجميع المشتركين حسب الشركة: بطاقة واحدة لكل شركة
    const groups = {};
    (window.subscribers || []).forEach(s => { const k = s.companyId || s.id; (groups[k] = groups[k] || []).push(s); });
    const rows = Object.keys(groups).map(cid => ({ cid, arr: groups[cid], name: window._hubName(cid) }))
        .sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
    if (rows.length === 0) { list.innerHTML = `<div class="fin-empty"><div class="fe-ico">📭</div><p class="fe-t">لا يوجد مشتركون</p></div>`; return; }
    list.innerHTML = rows.map(r => {
        const leaders = r.arr.filter(s => s.isCompanyOwner !== true);
        const live = r.arr.some(s => s.status === 'active');
        const ids = new Set(leaders.map(s => s.id));
        const membersCount = (window.teamMembers || []).filter(m => ids.has(m.parentKey)).length;
        const nearest = r.arr.map(s => s.expiryDate).filter(Boolean).sort()[0];
        const search = (r.name + ' ' + r.arr.map(s => (s.ownerName || '') + ' ' + (s.subKey || '')).join(' ')).toLowerCase();
        return `
        <div class="fin-card payment-item" data-search="${esc(search)}">
            <div class="fc-top">
                <div class="fc-av">${esc(String(r.name).trim().charAt(0))}</div>
                <div class="fc-info">
                    <p class="fc-name">🏢 ${esc(r.name)}</p>
                    <p class="fc-co">🎖️ ${leaders.length} قائد · 👥 ${membersCount} عضو</p>
                </div>
                <span class="fin-pill ${live ? 'ok' : 'bad'}">${live ? '✅ نشط' : '⛔ منتهي'}</span>
            </div>
            <div class="fc-meta">
                <span class="fc-chip">📅 أقرب انتهاء: ${esc(nearest || 'غير محدد')}</span>
            </div>
            <div class="fc-actions">
                <button class="fa fa-main" onclick="window.openCompanyHub('${escJs(r.cid)}')">🏢 فتح الشركة</button>
            </div>
        </div>`;
    }).join('');
};

window._FEAT_GROUPS = { tools:'🛠️ الأدوات', field:'📡 الميدان', comms:'💬 التواصل', data:'🗂️ البيانات', admin:'⚙️ الإدارة' };

window.openFeaturesModal = (id) => {
    const s = (window.subscribers || []).find(x => x.id === id);
    if (!s) return;
    document.getElementById('featModal')?.remove();
    const feats = s.features || null; // null = بدون قيود (كل المزايا متاحة)
    const label = (f) => window.FEATURE_LABELS[f] || (window.FEATURE_APPS.find(a => a.key === f) || {}).label || f;
    const card = (cls, f, checked) => `
        <label class="fm-card">
            <input type="checkbox" class="${cls}" data-feat="${f}" ${checked ? 'checked' : ''}>
            <span class="fm-card-body">
                <span class="fm-card-ico">${window.FEATURE_ICONS[f] || '⚙️'}</span>
                <span class="fm-card-lbl">${label(f)}</span>
                <span class="fm-switch"></span>
            </span>
        </label>`;
    const group = (title, keys, cls, isOn) => keys.length ? `
        <div class="fm-group">
            <div class="fm-group-h">${title}</div>
            <div class="fm-grid">${keys.map(k => card(cls, k, isOn(k))).join('')}</div>
        </div>` : '';
    const reg = window.FEATURE_REGISTRY;
    const leaderPane =
        group('🖥️ تطبيقات سطح المكتب', window.FEATURE_APPS.map(a => a.key), 'subFeatCheck', k => window.featChecked(feats, k)) +
        Object.keys(window._FEAT_GROUPS).map(g =>
            group(window._FEAT_GROUPS[g], reg.filter(f => f.group === g).map(f => f.key), 'subFeatCheck', k => window.featChecked(feats, k))
        ).join('');
    const memberPane = Object.keys(window._FEAT_GROUPS).map(g =>
        group(window._FEAT_GROUPS[g], reg.filter(f => f.group === g && f.member).map(f => f.key), 'subMemFeatCheck', k => window.featChecked(s.memberFeatures, k))
    ).join('');

    const m = document.createElement('div');
    m.id = 'featModal';
    m.className = 'fm-overlay';
    m.innerHTML = `
        <div class="fm-box" role="dialog" aria-modal="true">
            <div class="fm-head">
                <div class="fm-head-ico">🧩</div>
                <div class="fm-head-txt">
                    <b>${esc(s.companyName || '')}${s.isCompanyOwner === true ? ' 👑' : ''}</b>
                    <small>${esc(s.ownerName || '')} · <span dir="ltr">${esc(s.subKey || '')}</span></small>
                </div>
                <button class="fm-x" onclick="window.closeFeaturesModal()">✕</button>
            </div>
            <div class="fm-tabs">
                <button class="fm-tab is-active" data-t="leader" onclick="window.fmTab('leader')">👤 مزايا القائد</button>
                <button class="fm-tab" data-t="members" onclick="window.fmTab('members')">👥 صلاحيات الأعضاء التابعين</button>
                <span class="fm-count" id="fmCount"></span>
            </div>
            <div class="fm-body">
                <div class="fm-pane" data-pane="leader">${leaderPane}</div>
                <div class="fm-pane hidden" data-pane="members">${memberPane}</div>
            </div>
            <div class="fm-foot">
                <div class="fm-foot-l">
                    <button class="fm-ghost" onclick="window.fmAll(true)">✔ تحديد الكل</button>
                    <button class="fm-ghost" onclick="window.fmAll(false)">✖ إلغاء الكل</button>
                </div>
                <div class="fm-foot-r">
                    <button class="fm-ghost" onclick="window.closeFeaturesModal()">إلغاء</button>
                    <button class="fm-warn" onclick="window.saveSubscriberFeatures('${id}', true)">🏢 حفظ لكل الشركة</button>
                    <button class="fm-main" onclick="window.saveSubscriberFeatures('${id}')">💾 حفظ</button>
                </div>
            </div>
        </div>`;
    m.addEventListener('click', e => { if (e.target === m) window.closeFeaturesModal(); });
    m.addEventListener('change', () => window.fmUpdateCount());
    document.body.appendChild(m);
    window.fmUpdateCount();
};

window._fmActive = () => document.querySelector('#featModal .fm-tab.is-active')?.dataset.t || 'leader';
window.fmTab = (t) => {
    document.querySelectorAll('#featModal .fm-tab').forEach(b => b.classList.toggle('is-active', b.dataset.t === t));
    document.querySelectorAll('#featModal .fm-pane').forEach(p => p.classList.toggle('hidden', p.dataset.pane !== t));
    window.fmUpdateCount();
};
window.fmAll = (v) => {
    document.querySelectorAll(`#featModal .fm-pane[data-pane="${window._fmActive()}"] input[type=checkbox]`).forEach(cb => { cb.checked = v; });
    window.fmUpdateCount();
};
window.fmUpdateCount = () => {
    const all = [...document.querySelectorAll(`#featModal .fm-pane[data-pane="${window._fmActive()}"] input[type=checkbox]`)];
    const el = document.getElementById('fmCount');
    if (el) el.innerHTML = `<span dir="ltr">${all.filter(c => c.checked).length} / ${all.length}</span> مفعّلة`;
};
window.closeFeaturesModal = () => document.getElementById('featModal')?.remove();

window.saveSubscriberFeatures = async (id, applyAll = false) => {
    const panel = document.getElementById('featModal');
    if (!panel) return;
    const features = {};
    panel.querySelectorAll('.subFeatCheck').forEach(cb => { features[cb.dataset.feat] = cb.checked; });
    const memberFeatures = {};
    panel.querySelectorAll('.subMemFeatCheck').forEach(cb => { memberFeatures[cb.dataset.feat] = cb.checked; });
    const upd = { features };
    if (panel.querySelector('.subMemFeatCheck')) upd.memberFeatures = memberFeatures;
    try {
        const base = (window.subscribers || []).find(s => s.id === id);
        const targets = (applyAll && base)
            ? (window.subscribers || []).filter(s => (s.companyId || s.id) === (base.companyId || base.id))
            : [{ id }];
        const batch = writeBatch(db);
        targets.forEach(t => batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', t.id), upd));
        await batch.commit();
        window.showNotif(applyAll ? `✅ تم تحديث مزايا ${targets.length} قائد في الشركة` : '✅ تم تحديث مزايا هذا المشترك', 'success');
        window.closeFeaturesModal();
    } catch(e) {
        window.showNotif('فشل الحفظ', 'error');
    }
};



// ===== هرم الشركات: شركة ← قادة ← أعضاء (نافذة واحدة بزر رجوع وشريط مسار) =====
window._hub = { cid: null, lid: null, tab: 'leaders' };
window._hubSubs = (cid) => (window.subscribers || []).filter(s => (s.companyId || s.id) === cid);
window._hubName = (cid) => {
    const c = (window._companiesIndex || {})[cid];
    const a = window._hubSubs(cid)[0];
    return (c && c.name) || (a && (a.companyName || a.ownerName)) || cid;
};

// لوحتا المزايا (مزايا + صلاحيات الأعضاء) بنفس منطق النافذة القديمة
window._hubPanes = (feats, memFeats) => {
    const label = (f) => window.FEATURE_LABELS[f] || (window.FEATURE_APPS.find(a => a.key === f) || {}).label || f;
    const card = (cls, f, checked) => `
        <label class="fm-card">
            <input type="checkbox" class="${cls}" data-feat="${f}" ${checked ? 'checked' : ''}>
            <span class="fm-card-body">
                <span class="fm-card-ico">${window.FEATURE_ICONS[f] || '⚙️'}</span>
                <span class="fm-card-lbl">${label(f)}</span>
                <span class="fm-switch"></span>
            </span>
        </label>`;
    const group = (title, keys, cls, isOn) => keys.length ? `
        <div class="fm-group">
            <div class="fm-group-h">${title}</div>
            <div class="fm-grid">${keys.map(k => card(cls, k, isOn(k))).join('')}</div>
        </div>` : '';
    const reg = window.FEATURE_REGISTRY;
    const leaderPart =
        group('🖥️ تطبيقات سطح المكتب', window.FEATURE_APPS.map(a => a.key), 'subFeatCheck', k => window.featChecked(feats, k)) +
        Object.keys(window._FEAT_GROUPS).map(g =>
            group(window._FEAT_GROUPS[g], reg.filter(f => f.group === g).map(f => f.key), 'subFeatCheck', k => window.featChecked(feats, k))
        ).join('');
    const memberPart = Object.keys(window._FEAT_GROUPS).map(g =>
        group(window._FEAT_GROUPS[g], reg.filter(f => f.group === g && f.member).map(f => f.key), 'subMemFeatCheck', k => window.featChecked(memFeats, k))
    ).join('');
    return `<div class="hub-sec">🧩 المزايا</div>${leaderPart}<div class="hub-sec">👥 صلاحيات الأعضاء التابعين</div>${memberPart}`;
};

window.openCompanyHub = (cid) => {
    document.getElementById('coHub')?.remove();
    window._hub = { cid, lid: null, tab: 'leaders' };
    const m = document.createElement('div');
    m.id = 'coHub';
    m.className = 'fm-overlay';
    m.innerHTML = '<div class="fm-box" id="coHubBox" role="dialog" aria-modal="true"></div>';
    m.addEventListener('click', e => { if (e.target === m) window.closeCompanyHub(); });
    m.addEventListener('change', () => window.hubCount());
    document.body.appendChild(m);
    window.hubRender();
};
window.closeCompanyHub = () => document.getElementById('coHub')?.remove();
window.hubGoCompany = (tab) => { window._hub.lid = null; window._hub.tab = tab || 'leaders'; window.hubRender(); };
window.hubGoLeader = (lid) => { window._hub.lid = lid; window._hub.tab = 'lfeat'; window.hubRender(); };
window.hubTab = (t) => { window._hub.tab = t; window.hubRender(); };

window.hubCount = () => {
    const all = [...document.querySelectorAll('#coHub .fm-body input[type=checkbox]')];
    const el = document.getElementById('hubCount');
    if (el) el.innerHTML = all.length ? `<span dir="ltr">${all.filter(c => c.checked).length} / ${all.length}</span> مفعّلة` : '';
};
window.hubAll = (v) => {
    document.querySelectorAll('#coHub .fm-body input[type=checkbox]').forEach(cb => { cb.checked = v; });
    window.hubCount();
};

window.hubRender = () => {
    const box = document.getElementById('coHubBox');
    if (!box) return;
    const h = window._hub;
    const subs = window._hubSubs(h.cid);
    if (!subs.length) { window.closeCompanyHub(); return; }
    const leaders = subs.filter(s => s.isCompanyOwner !== true)
        .sort((a, b) => String(a.ownerName || '').localeCompare(String(b.ownerName || ''), 'ar'));
    const owner = subs.find(s => s.isCompanyOwner === true);
    let leader = h.lid ? subs.find(s => s.id === h.lid) : null;
    if (h.lid && !leader) { h.lid = null; h.tab = 'leaders'; }
    const name = window._hubName(h.cid);
    const members = leader ? (window.teamMembers || []).filter(m => m.parentKey === leader.id) : [];

    const crumb = `<nav class="hub-crumb">
        <a onclick="window.closeCompanyHub()">الشركات</a><i>‹</i>
        ${leader ? `<a onclick="window.hubGoCompany()">${esc(name)}</a><i>‹</i><span>${esc(leader.ownerName || '')}</span>` : `<span>${esc(name)}</span>`}
    </nav>`;

    const tabs = leader
        ? [['lfeat', '🧩 مزايا القائد'], ['members', `👥 الأعضاء (${members.length})`]]
        : [['cofeat', '🧩 مزايا الشركة'], ['leaders', `🎖️ القادة (${leaders.length})`]];

    let body = '', foot = '';
    if (h.tab === 'leaders' && !leader) {
        body = leaders.length ? `<div class="hub-list">${leaders.map(l => {
            const cnt = (window.teamMembers || []).filter(m => m.parentKey === l.id).length;
            const live = l.status === 'active';
            return `<div class="hub-row" onclick="window.hubGoLeader('${escJs(l.id)}')">
                <div class="hub-av">${esc(String(l.ownerName || '?').trim().charAt(0))}</div>
                <div class="hub-info">
                    <b>${esc(l.ownerName || '')}</b>
                    <span><i dir="ltr">🔑 ${esc(l.subKey || '')}</i> · 📅 ${esc(l.expiryDate || 'غير محدد')} · 👥 ${cnt}/${l.maxMembers || 5}</span>
                </div>
                <span class="hub-pill ${live ? 'ok' : 'bad'}">${live ? '✅ نشط' : '⛔ منتهي'}</span>
                <span class="hub-go">‹</span>
            </div>`; }).join('')}</div>`
            : `<div class="hub-empty">لا يوجد قادة في هذه الشركة بعد</div>`;
    } else if (h.tab === 'cofeat' && !leader) {
        const base = owner || leaders[0] || {};
        body = `<p class="hub-note">تُطبَّق هذه الإعدادات دفعة واحدة على جميع قادة الشركة (${subs.length}) وتستبدل ما عُيّن لكل قائد على حدة. للتخصيص لقائد واحد افتح القائد من تبويب القادة.</p>` + window._hubPanes(base.features || null, base.memberFeatures || null);
        foot = `<div class="fm-foot-l"><button class="fm-ghost" onclick="window.hubAll(true)">✔ تحديد الكل</button><button class="fm-ghost" onclick="window.hubAll(false)">✖ إلغاء الكل</button></div>
                <div class="fm-foot-r"><button class="fm-warn" onclick="window.hubSaveCompany()">🏢 تطبيق على كل القادة (${subs.length})</button></div>`;
    } else if (h.tab === 'lfeat' && leader) {
        body = window._hubPanes(leader.features || null, leader.memberFeatures || null);
        foot = `<div class="fm-foot-l"><button class="fm-ghost" onclick="window.hubAll(true)">✔ تحديد الكل</button><button class="fm-ghost" onclick="window.hubAll(false)">✖ إلغاء الكل</button></div>
                <div class="fm-foot-r"><button class="fm-main" onclick="window.hubSaveFeatures('leader')">💾 حفظ</button></div>`;
    } else if (h.tab === 'members' && leader) {
        body = members.length ? `<div class="hub-list">${members.map((m, i) => `
            <div class="hub-row" onclick="window.openMemberDetail('${escJs(m.id)}')">
                <div class="hub-av">${i + 1}</div>
                <div class="hub-info"><b>${esc(m.memberName || '')}</b><span>👤 عضو فريق</span></div>
                <button class="fm-ghost" onclick="event.stopPropagation();window.openMemberPerms('${escJs(m.id)}')">🎛️ الصلاحيات</button>
            </div>`).join('')}</div>`
            : `<div class="hub-empty">لا يوجد أعضاء لهذا القائد</div>`;
    }

    box.innerHTML = `
        <div class="fm-head">
            <div class="fm-head-ico">${leader ? '🎖️' : '🏢'}</div>
            <div class="fm-head-txt">${crumb}<small>${leader ? esc(name) + ' · ' : ''}${subs.some(s => s.status === 'active') ? 'اشتراك نشط' : 'منتهي'}</small></div>
            ${leader ? `<button class="fm-ghost" onclick="window.hubGoCompany()">‹ رجوع</button>` : ''}
            <button class="fm-x" onclick="window.closeCompanyHub()">✕</button>
        </div>
        <div class="fm-tabs">
            ${tabs.map(t => `<button class="fm-tab ${h.tab === t[0] ? 'is-active' : ''}" onclick="window.hubTab('${t[0]}')">${t[1]}</button>`).join('')}
            <span class="fm-count" id="hubCount"></span>
        </div>
        <div class="fm-body">${body}</div>
        ${foot ? `<div class="fm-foot">${foot}</div>` : ''}`;
    window.hubCount();
};

window.hubSaveCompany = () => {
    const n = window._hubSubs(window._hub.cid).length;
    window.showConfirm('تطبيق على كل الشركة', `ستُستبدل مزايا ${n} حساب في هذه الشركة بما حددته هنا. متابعة؟`, () => window.hubSaveFeatures('company'));
};

window.hubSaveFeatures = async (scope) => {
    const box = document.getElementById('coHubBox');
    if (!box) return;
    const features = {}, memberFeatures = {};
    box.querySelectorAll('.subFeatCheck').forEach(cb => { features[cb.dataset.feat] = cb.checked; });
    box.querySelectorAll('.subMemFeatCheck').forEach(cb => { memberFeatures[cb.dataset.feat] = cb.checked; });
    const upd = { features };
    if (box.querySelector('.subMemFeatCheck')) upd.memberFeatures = memberFeatures;
    const h = window._hub;
    const targets = scope === 'company' ? window._hubSubs(h.cid) : (window.subscribers || []).filter(s => s.id === h.lid);
    if (!targets.length) return;
    try {
        const batch = writeBatch(db);
        targets.forEach(t => batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', t.id), upd));
        await batch.commit();
        targets.forEach(t => Object.assign(t, upd));
        window.showNotif(scope === 'company' ? `✅ تم تحديث مزايا ${targets.length} حساب في الشركة` : '✅ تم تحديث مزايا القائد', 'success');
        window.hubRender();
    } catch (e) {
        window.showNotif('فشل الحفظ', 'error');
    }
};

window.exportSubscribersPDF = () => {
    const subs = [...(window.subscribers || [])].sort((a, b) => String(a.companyName || '').localeCompare(String(b.companyName || ''), 'ar'));
    if (subs.length === 0) { window.showNotif('لا يوجد مشتركون للتصدير', 'error'); return; }
    const companiesCount = new Set(subs.map(s => s.companyId || s.id)).size;
    
    let html = `
    <html><head><meta charset="UTF-8">
    <style>
        body { font-family: Arial; direction: rtl; padding: 20px; background: #fff; }
        h1 { color: #e11d48; font-size: 20px; border-bottom: 2px solid #e11d48; padding-bottom: 10px; }
        table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 12px; }
        th { background: #1e1b4b; color: white; padding: 8px; text-align: right; }
        td { padding: 7px; border-bottom: 1px solid #e5e7eb; text-align: right; }
        tr:nth-child(even) { background: #f9fafb; }
        .active { color: #059669; font-weight: bold; }
        .expired { color: #dc2626; font-weight: bold; }
        .footer { margin-top: 20px; font-size: 10px; color: #6b7280; }
    </style></head><body>
    <h1>🛡️ ERG SYSTEM — الشركات وقادتها</h1>
    <p style="color:#6b7280;font-size:11px;">تاريخ التصدير: ${new Date().toLocaleString('ar-SA')}</p>
    <table>
        <thead><tr>
            <th>#</th><th>الشركة</th><th>اسم القائد</th><th>كود الوصول</th><th>السعة</th><th>تاريخ الانتهاء</th><th>الحالة</th>
        </tr></thead>
        <tbody>
        ${subs.map((s, i) => `
            <tr>
                <td>${i+1}</td>
                <td>${esc(s.companyName || '—')}</td>
                <td>${s.isCompanyOwner === true ? '👑 ' : ''}${esc(s.ownerName || '—')}</td>
                <td style="font-family:monospace;font-size:10px;">${s.subKey?.substring(0,8)}***</td>
                <td>${esc(s.maxMembers || 5)} أعضاء</td>
                <td>${s.expiryDate || '—'}</td>
                <td class="${s.status === 'active' ? 'active' : 'expired'}">${s.status === 'active' ? '✅ نشط' : '⛔ منتهي'}</td>
            </tr>`).join('')}
        </tbody>
    </table>
    <div class="footer">ERG SYSTEM — منظومة الاستجابة الميداني الموحد | إجمالي: ${subs.length} قائد في ${companiesCount} شركة</div>
    </body></html>`;
    
    const win = window.open('', '_blank');
    win.document.write(html);
    win.document.close();
    win.print();
};

window.loadBlocked = async () => {
    const list = document.getElementById('finBlockedList');
    if (!list) return;
    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'blocked_trials'));
        const blocked = snap.docs.map(d => ({id: d.id, ...d.data()}));
                if (blocked.length === 0) { list.innerHTML = `<div class="fin-empty"><div class="fe-ico">🛡️</div><p class="fe-t">لا يوجد أرقام محظورة</p></div>`; return; }
        list.innerHTML = blocked.map(b => `
            <div class="fin-card is-bad">
                <div class="fc-top">
                    <div class="fc-av">🚫</div>
                    <div class="fc-info">
                        <p class="fc-name">${esc(b.name)}</p>
                        <p class="fc-co fc-ltr">${esc(b.phone)}</p>
                    </div>
                    <span class="fin-pill bad">محظور</span>
                </div>
                <div class="fc-actions">
                    <button class="fa fa-ok" onclick="window.unblockTrial('${escJs(b.id)}')">✅ رفع الحظر</button>
                </div>
            </div>`).join('');
    } catch(e) {}
};

window.blockTrial = async (id, name) => {
    window.showConfirm('حظر التجربة', `حظر ${name} من استخدام التجربة المجانية مستقبلاً؟`, async () => {
        const trialSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'trials', id));
        if (trialSnap.exists()) {
            await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'blocked_trials', id), trialSnap.data());
        }
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'trials', id));
        window.showNotif(`🚫 تم حظر ${name}`, 'error');
        window.loadTrials();
    });
};

window.deleteTrial = async (id) => {
    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'trials', id));
    window.showNotif('تم حذف التجربة', 'success');
    window.loadTrials();
};

window.unblockTrial = async (id) => {
    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'blocked_trials', id));
    window.showNotif('✅ تم رفع الحظر', 'success');
    window.loadBlocked();
};


// إضافة صف قائد جديد
window._leaderCounter = 0;
window.setActiveStep = (n) => {
    const labels = ['١', '٢', '٣'];
    for (let i = 1; i <= 3; i++) {
        const dot = document.getElementById('stepDot' + i);
        if (!dot) continue;
        if (i < n) {
            dot.textContent = '✓';
            dot.style.background = 'rgba(16,185,129,0.2)';
            dot.style.border = '1px solid rgba(16,185,129,0.4)';
            dot.style.color = '#10b981';
        } else if (i === n) {
            dot.textContent = labels[i - 1];
            dot.style.background = '#10b981';
            dot.style.border = '1px solid #10b981';
            dot.style.color = '#000';
        } else {
            dot.textContent = labels[i - 1];
            dot.style.background = 'rgba(255,255,255,0.04)';
            dot.style.border = '1px solid rgba(255,255,255,0.08)';
            dot.style.color = '#4b5563';
        }
    }
};


window.loadPublicPackages = async () => {
    const box = document.getElementById('publicPackagesRow');
    const divider = document.getElementById('pkgDivider');
    if (!box) return;
    try {
        await signInAnonymously(auth).catch(()=>{});
        const [pkgSnap, priceSnap] = await Promise.all([
            getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'packages')),
            getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'settings', 'pricing'))
        ]);
        if (priceSnap.exists()) window.pricingConfig = priceSnap.data();
        const bld = document.getElementById('basePriceLeaderDisplay');
        const bmd = document.getElementById('basePriceMemberDisplay');
        if (bld) bld.textContent = `${(window.pricingConfig?.pricePerLeader) || 300} $`;
        if (bmd) bmd.textContent = `${(window.pricingConfig?.pricePerMember) || 30} $`;

        const packages = pkgSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => p.active !== false);
        window._publicPackagesCache = packages;

        const manualToggle = document.getElementById('manualToggleLink');
        const manualSection = document.getElementById('manualCustomizeSection');

        if (!packages.length) {
            // ما فيه باقات مضافة بعد — نعرض نموذج التخصيص اليدوي كخطوة مستقلة مباشرة
            box.innerHTML = '';
            document.getElementById('packagesStepView')?.classList.add('hidden');
            manualSection?.classList.remove('hidden');
            window.setActiveStep(2);
            return;
        }

        // فيه باقات — نعرض خطوة الباقات ونخفي نموذج البيانات لحين الاختيار
        window.setActiveStep(1);
        document.getElementById('packagesStepView')?.classList.remove('hidden');
        manualToggle?.classList.remove('hidden');
        manualSection?.classList.add('hidden');
window._featLabels = Object.fromEntries([['radar', '📍 رادار المواقع GPS'], ['cloud', '☁️ الأرشيف الرقمي'], ['dashboard', '📊 لوحة الإحصاء']].concat(window.FEATURE_REGISTRY.filter(f => f.pub).map(f => [f.key, f.icon + ' ' + f.label])));
        const featLabels = window._featLabels;
        box.innerHTML = packages.map(p => {
            const featuresRows = [
                `<div class="feat-row"><span>⚡ نظام الاستجابة</span><span class="fcheck">✓</span></div>`,
                `<div class="feat-row"><span>🔔 سجل البلاغات</span><span class="fcheck">✓</span></div>`,
                `<div class="feat-row"><span>👥 إدارة الفريق</span><span class="fcheck">✓</span></div>`,
                ...Object.entries(featLabels).map(([key, label]) => {
                    const on = p.features && p.features[key] === true;
                    return `<div class="feat-row"><span>${label}</span><span class="${on ? 'fcheck' : 'fdash'}">${on ? '✓' : '—'}</span></div>`;
                })
            ].join('');
            return `
            <div class="veepn-card ${p.featured ? 'featured' : ''}">
                ${p.featured ? `<div class="veepn-ribbon">⭐ ${p.badge || 'الأكثر طلباً'}</div>` : ''}
                ${!p.featured && p.badge ? `<div class="veepn-badge-pill">${p.badge}</div>` : ''}
                <p class="veepn-title">${p.title}</p>
                <p class="veepn-price">${p.price}<span class="cur">$</span></p>
                <p class="veepn-sub">${p.leadersCount} قائد × ${p.membersPerLeader} أعضاء</p>
                <button type="button" class="veepn-cta" onclick="window.selectPackage('${p.id}')">ابدأ الآن 🚀</button>
                <div class="veepn-features">${featuresRows}</div>
            </div>`;
        }).join('');
    } catch(e) { box.innerHTML = ''; divider?.classList.add('hidden'); }
};

window.showManualCustomize = () => {
    document.getElementById('packagesStepView')?.classList.add('hidden');
    document.getElementById('manualCustomizeSection')?.classList.remove('hidden');
    window.setActiveStep(2);

    window._selectedPackagePrice = null;
    window._selectedPackageId = null;
    window._selectedPackageFeatures = null;
    document.getElementById('selectedPackageSummary')?.classList.add('hidden');
    document.getElementById('addLeaderBtn')?.classList.remove('hidden');
    document.getElementById('leadersEditableArea')?.classList.remove('hidden');
    document.getElementById('leadersStaticSummary')?.classList.add('hidden');

    const container = document.getElementById('leadersContainer');
    if (container) container.innerHTML = '';
    window._leaderCounter = 0;
    window.addLeaderRow();
};

window.backToPackagesStep = () => {
    document.getElementById('manualCustomizeSection')?.classList.add('hidden');
    document.getElementById('packagesStepView')?.classList.remove('hidden');
};

window.selectPackage = (id) => {
    const p = (window._publicPackagesCache || []).find(x => x.id === id);
    if (!p) return;
    document.getElementById('packagesStepView')?.classList.add('hidden');
    document.getElementById('manualCustomizeSection')?.classList.remove('hidden');
    window.setActiveStep(2);
    window._applyingPackage = true;
    const container = document.getElementById('leadersContainer');
    if (container) container.innerHTML = '';
    window._leaderCounter = 0;
    for (let i = 0; i < (p.leadersCount || 1); i++) {
        window.addLeaderRow();
        const rows = container.querySelectorAll('.leader-row');
        const lastInput = rows[rows.length - 1]?.querySelector('.members-per-leader');
        if (lastInput) lastInput.value = p.membersPerLeader || 5;
    }
    window._applyingPackage = false;
    window._selectedPackagePrice = p.price;
    window._selectedPackageId = p.id;
    window._selectedPackageFeatures = p.features || {};
    window.updatePlanPrice();

    // ===== تعبئة بطاقة الباقة المختارة =====
    const featLabels = window._featLabels || {};
    const featuresRows = [
        `<div class="feat-row"><span>⚡ نظام الاستجابة</span><span class="fcheck">✓</span></div>`,
        `<div class="feat-row"><span>🔔 سجل البلاغات</span><span class="fcheck">✓</span></div>`,
        `<div class="feat-row"><span>👥 إدارة الفريق</span><span class="fcheck">✓</span></div>`,
        ...Object.entries(featLabels).map(([key, label]) => {
            const on = p.features && p.features[key] === true;
            return `<div class="feat-row"><span>${label}</span><span class="${on ? 'fcheck' : 'fdash'}">${on ? '✓' : '—'}</span></div>`;
        })
    ].join('');
    const badgeEl = document.getElementById('selectedPkgBadge');
    if (badgeEl) {
        if (p.badge) { badgeEl.textContent = p.badge; badgeEl.classList.remove('hidden'); }
        else badgeEl.classList.add('hidden');
    }
    const titleEl = document.getElementById('selectedPkgTitle');
    if (titleEl) titleEl.textContent = p.title;
    const subEl = document.getElementById('selectedPkgSub');
    if (subEl) subEl.textContent = `${p.leadersCount} قائد × ${p.membersPerLeader} أعضاء`;
    const priceEl = document.getElementById('selectedPkgPrice');
    if (priceEl) priceEl.textContent = `${p.price} $`;
    const featEl = document.getElementById('selectedPkgFeatures');
    if (featEl) featEl.innerHTML = featuresRows;
    document.getElementById('selectedPackageSummary')?.classList.remove('hidden');

    // ===== ملخص ثابت للقادة بدل الصفوف القابلة للتعديل =====
    document.getElementById('addLeaderBtn')?.classList.add('hidden');
    document.getElementById('leadersEditableArea')?.classList.add('hidden');
    const staticText = document.getElementById('leadersStaticText');
    if (staticText) staticText.textContent = `${p.leadersCount} قائد × ${p.membersPerLeader} أعضاء`;
    document.getElementById('leadersStaticSummary')?.classList.remove('hidden');

    window.showNotif(`✅ تم اختيار باقة "${p.title}" — يرجى تعبئة بياناتك بالأسفل`, 'success');

    };

window.addLeaderRow = () => {
    if (!window._applyingPackage) { window._selectedPackagePrice = null; window._selectedPackageId = null; window._selectedPackageFeatures = null; }
    window._leaderCounter++;
    const num = window._leaderCounter;
    const container = document.getElementById('leadersContainer');
    if (!container) return;

    const row = document.createElement('div');
    row.className = 'leader-row flex items-center gap-2 rounded-xl p-2 transition-all';
    row.style.cssText = 'background:rgba(16,185,129,0.03); border:1px solid rgba(255,255,255,0.06);';
    row.setAttribute('data-leader', num);
    row.innerHTML = `
        <span class="text-sky-300 font-black text-sm w-20 text-right shrink-0">قائد ${num}</span>
        <input type="number" min="5" value="5"
            class="members-per-leader flex-1 bg-black/60 border border-white/10 p-4 rounded-xl text-right text-white focus:border-sky-400 outline-none text-base italic shadow-inner transition-all"
            placeholder="عدد الأعضاء (5 كحد أدنى)"
            oninput="window.updatePlanPrice()">
        <button type="button" onclick="window.removeLeaderRow(this)"
            class="w-10 h-10 rounded-xl bg-rose-500/10 hover:bg-rose-500/30 text-rose-400 font-black text-base flex items-center justify-center border border-rose-500/20 transition-all shrink-0">✕</button>
    `;
    container.appendChild(row);
    window.updatePlanPrice();
};

window.removeLeaderRow = (btn) => {
    window._selectedPackagePrice = null;
    window._selectedPackageId = null;
    window._selectedPackageFeatures = null;
    const row = btn.closest('.leader-row');
    if (row) {
        row.remove();
        window.updatePlanPrice();
    }
};

window.updatePlanPrice = () => {
    const note = document.getElementById('planPriceNote');
    if (!note) return;

    // احسب الإجماليات من جميع القادة
    const leadersContainer = document.getElementById('leadersContainer');
    if (!leadersContainer) return;

    const rows = leadersContainer.querySelectorAll('.leader-row');
    let totalLeaders = rows.length;
    let totalMembers = 0;

    rows.forEach(row => {
        const mInput = row.querySelector('.members-per-leader');
        const m = parseInt(mInput?.value) || 5;
        totalMembers += m;
    });

    if (totalLeaders === 0) {
        note.textContent = `💰 أضف قائداً واحداً على الأقل`;
        return;
    }

    const pl = (window.pricingConfig && window.pricingConfig.pricePerLeader) || 300;
    const pm = (window.pricingConfig && window.pricingConfig.pricePerMember) || 30;

    if (window._selectedPackagePrice) {
        note.textContent = `💰 المبلغ المطلوب: ${window._selectedPackagePrice} $ — ✨ سعر باقة مخصص`;
    } else {
        const total = calcPrice(totalMembers, totalLeaders);
        note.textContent = `💰 المبلغ المطلوب: ${total} $ — (${totalLeaders} قائد × ${pl}$ + ${totalMembers} عضو × ${pm}$)`;
    }
};

// تعبئة شبكة القادة الجانبية للمدير
window.populateLeaderFilter = () => {
    window.renderLeaderSidebar();
};

window.renderLeaderSidebar = () => {
    const list = document.getElementById('leaderSidebarList');
    if (!list) return;

    let allLeaders = (window._teamScopeLeaders || window.subscribers || []).filter(l => l.isLeader !== false);
    // المدير: عرض قادة الشركة المختارة فقط
    const _inCo = window.userRole === 'master' && !!window._teamCompanyId;
    const _bar = document.getElementById('teamCompanyBackBar');
    if (_bar) { _bar.classList.toggle('hidden', !_inCo); _bar.classList.toggle('flex', _inCo); }
    if (_inCo) {
        allLeaders = allLeaders.filter(l => (l.companyId || l.id) === window._teamCompanyId);
        const _nm = document.getElementById('teamCompanyBackName');
        if (_nm) _nm.textContent = '🏢 ' + (window._teamCompanyName || '');
    }
    // تحديث شبكة الشركات إن كانت ظاهرة (تحديث لحظي مع البيانات)
    if (window.userRole === 'master' && !window._teamCompanyId && !document.getElementById('teamCompanyStage')?.classList.contains('hidden')) {
        window.renderTeamCompanyGrid();
    }
    const allMembers = window.teamMembers || [];

    const searchTerm = (document.getElementById('leaderSidebarSearch')?.value || '').trim().toLowerCase();
    let leaders = allLeaders;
    if (searchTerm) {
        leaders = leaders.filter(l => (l.ownerName || '').toLowerCase().includes(searchTerm));
    }
        if (leaders.length === 0) {
        list.innerHTML = `<div class="tm-none">لا يوجد قادة</div>`;
        return;
    }
    list.innerHTML = leaders.map(l => {
        const count = allMembers.filter(m => m.parentKey === l.id).length;
        const max = parseInt(l.maxMembers || 5);
        const pct = max > 0 ? Math.min(100, Math.round((count / max) * 100)) : 0;
        const barColor = pct >= 100 ? '#f43f5e' : pct >= 70 ? '#f59e0b' : '#10b981';
        const active = window.currentViewingLeader === l.id;
        const initial = (l.ownerName || '؟').trim().charAt(0).toUpperCase();
        return `
        <button type="button" onclick="window.selectLeaderInSidebar('${l.id}')" class="tm-lead ${active ? 'is-active' : ''}">
            <span class="tm-lead-av" style="--c:${barColor};--c-soft:${barColor}26">${initial}</span>
            <span class="tm-lead-tx">
                <span class="tm-lead-name">${esc(l.ownerName)}</span>
                <span class="tm-bar"><i style="width:${pct}%;background:${barColor}"></i></span>
            </span>
            <span class="tm-lead-n">${count}/${max}</span>
        </button>`;
    }).join('');
};

// اختيار قائد من الشريط الجانبي
window.selectLeaderInSidebar = (leaderId) => {
    window.currentViewingLeader = leaderId;
    const leader = (window._teamScopeLeaders || window.subscribers || []).find(s => s.id === leaderId);
    const headerTitle = document.getElementById('teamWinTitle');
    if (headerTitle && leader) {
                headerTitle.innerHTML = `إدارة الفريق <span class="tm-crumb">‹ ${window._teamCompanyName ? esc(window._teamCompanyName) + ' ‹ ' : ''}${esc(leader.ownerName)}</span>`;
    }
    document.getElementById('teamDetailEmptyState')?.classList.add('hidden');
    document.getElementById('teamDetailEmptyState')?.classList.remove('flex');
    document.getElementById('teamDetailContent')?.classList.remove('hidden');
    document.getElementById('teamDetailContent')?.classList.add('flex');
    window.renderLeaderSidebar();
    window.renderTeamTable();
};

// حساب مؤشرات القياس التنفيذية الإجمالية (كل القادة)
window.renderTeamExecStats = () => {
    const leaders = (window._teamScopeLeaders || window.subscribers || []).filter(l => l.isLeader !== false);
    const members = window.teamMembers || [];
    const leaderIds = new Set(leaders.map(l => l.id));
    const totalLeaders = leaders.length;
    const totalMembers = members.length;
    const orphanMembers = members.filter(m => !leaderIds.has(m.parentKey));

    let occSum = 0, fullCount = 0, emptyCount = 0;
    leaders.forEach(l => {
        const count = members.filter(m => m.parentKey === l.id).length;
        const max = parseInt(l.maxMembers || 5);
        const pct = max > 0 ? (count / max) * 100 : 0;
        occSum += pct;
        if (max > 0 && count >= max) fullCount++;
        if (max > 0 && count <= max * 0.2) emptyCount++;
    });
    const avgOcc = totalLeaders > 0 ? Math.round(occSum / totalLeaders) : 0;

    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    set('exec_stat_leaders', totalLeaders);
    set('exec_stat_members', totalMembers);
    set('exec_stat_occupancy', avgOcc + '%');
    set('exec_stat_full', fullCount);
    set('exec_stat_empty', emptyCount);

    window._orphanMembersCache = orphanMembers;
    set('exec_orphan_count', orphanMembers.length);
    const badge = document.getElementById('exec_orphan_badge');
    if (badge) {
        if (orphanMembers.length > 0) badge.classList.remove('hidden');
        else badge.classList.add('hidden');
    }

    // تحديث قائمة نافذة التنظيف تلقائيًا إذا كانت مفتوحة
    const cleanupModal = document.getElementById('orphanCleanupModal');
    if (cleanupModal && !cleanupModal.classList.contains('hidden')) {
        window.renderOrphanCleanupList();
    }
};

// فتح/إغلاق نافذة تنظيف الأعضاء المعلّقين
window.openOrphanCleanupModal = () => {
    window.renderOrphanCleanupList();
    const modal = document.getElementById('orphanCleanupModal');
    if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
};

window.closeOrphanCleanupModal = () => {
    const modal = document.getElementById('orphanCleanupModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
};

window.renderOrphanCleanupList = () => {
    const list = document.getElementById('orphanCleanupList');
    if (!list) return;
    const orphans = window._orphanMembersCache || [];
    const selectAll = document.getElementById('orphanSelectAll');
    if (selectAll) selectAll.checked = false;
        if (orphans.length === 0) {
        list.innerHTML = `<div class="tm-none">لا يوجد أعضاء معلّقون حاليًا 🎉</div>`;
        return;
    }
    list.innerHTML = orphans.map(m => `
        <div class="m-orph">
            <input type="checkbox" class="orphanCheckbox m-cb" value="${m.id}">
            <div class="m-orph-tx">
                <b>${esc(m.memberName || '—')}</b>
                <small>${m.teamKey || m.id} — قائد مفقود: ${m.parentKey || '—'}</small>
            </div>
            <button type="button" class="m-orph-del" title="حذف" onclick="window.deleteEntry('member','${m.id}')">🗑️</button>
        </div>
    `).join('');
};

window.toggleAllOrphans = (checked) => {
    document.querySelectorAll('.orphanCheckbox').forEach(cb => cb.checked = checked);
};

window.deleteSelectedOrphans = () => {
    const ids = Array.from(document.querySelectorAll('.orphanCheckbox:checked')).map(cb => cb.value);
    if (ids.length === 0) return window.showNotif('حدد عضوًا واحدًا على الأقل', 'error');
    window.showConfirm(
        "حذف نهائي جماعي ⚠️",
        `سيتم حذف ${ids.length} عضو معلّق نهائيًا من قاعدة البيانات. هذه العملية لا يمكن التراجع عنها. هل أنت متأكد؟`,
        async () => {
            try {
                for (const id of ids) {
                    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', id));
                }
                window.showNotif(`✅ تم حذف ${ids.length} عضو معلّق`, 'success');
            } catch (e) {
                window.showNotif('فشل حذف بعض السجلات، تحقق من الصلاحيات', 'error');
            }
        }
    );
};


window.filterTeamSearch = () => { window.renderTeamTable(); };

window.refreshTeamData = () => {
    if (window.userRole === 'master') {
        window.populateLeaderFilter();
        window.renderTeamExecStats();
    }
    window.renderTeamTable();
    window.showNotif('✅ تم تحديث قائمة الفريق', 'success');
};

window.renderTeamTable = () => {
    const gridBody = document.getElementById('teamGridBody');
    if (!gridBody) return;

    // التحديث السيادي: تحديد القائد المستهدف (سواء كنت مديراً أو قائداً)
    const targetLeader = (window.userRole === 'master' || (window.isCompanyOwner === true && window.currentViewingLeader)) ? window.currentViewingLeader : window.activeKey;

    // فلترة الأعضاء التابعين لهذا القائد فقط
    let currentTeam = window.teamMembers.filter(m => m.parentKey === targetLeader);

    // تحديث الإحصائيات (يعمل حتى لو الفريق فارغ) — قبل فلترة البحث
    const targetSub = (window._teamScopeLeaders || window.subscribers || []).find(s => s.id === targetLeader);
    let maxM = parseInt(targetSub?.maxMembers || 0);
    if (!targetSub && targetLeader) {
        // القائد العادي: قائمة القادة غير محمّلة عنده، فنقرأ حصته من مستنده مرة واحدة ونحتفظ بها
        const cached = (window._capCache || {})[targetLeader];
        if (cached !== undefined) maxM = cached;
        else if (!window._capLoading) {
            window._capLoading = true;
            getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', targetLeader))
                .then(s => { window._capCache = window._capCache || {}; window._capCache[targetLeader] = s.exists() ? (parseInt(s.data().maxMembers) || 0) : 0; })
                .catch(() => { window._capCache = window._capCache || {}; window._capCache[targetLeader] = 0; })
                .finally(() => { window._capLoading = false; window.renderTeamTable(); });
        }
    }
    const total = currentTeam.length;
    const totalEl = document.getElementById('team_stat_total');
    const activeEl = document.getElementById('team_stat_active');
    const capacityEl = document.getElementById('team_stat_capacity');
    if (totalEl) totalEl.textContent = total;
    if (activeEl) activeEl.textContent = total;
    if (capacityEl) capacityEl.textContent = Math.max(0, maxM - total);
    const countBadge = document.getElementById('teamMembersCount');
    if (countBadge) countBadge.textContent = total + ' عضو';

    // البحث
    const searchTerm = (document.getElementById('teamSearchInput')?.value || '').trim().toLowerCase();
    if (searchTerm) {
        currentTeam = currentTeam.filter(m =>
            (m.memberName || '').toLowerCase().includes(searchTerm) ||
            (m.teamKey || '').toLowerCase().includes(searchTerm) ||
            (m.id || '').toLowerCase().includes(searchTerm)
        );
    }

    // الفرز
    const sortMode = document.getElementById('teamSortSelect')?.value || 'newest';
    currentTeam = [...currentTeam].sort((a, b) => {
        if (sortMode === 'name') return (a.memberName || '').localeCompare(b.memberName || '', 'ar');
        return (b.createdAt || 0) - (a.createdAt || 0);
    });

    if (currentTeam.length === 0) {
        const emptyMsg = (window.userRole === 'master' && !targetLeader)
            ? '👈 اختر قائداً من القائمة أعلاه لعرض أعضاء فريقه'
            : 'لا يوجد أعضاء مطابقين';
        gridBody.innerHTML = `<div class="col-span-full p-10 text-center opacity-40 italic">${emptyMsg}</div>`;
        return;
    }

        gridBody.className = 'tm-grid';

    gridBody.innerHTML = currentTeam.map((member, idx) => {
        const docId = member.id;
        const initial = String(member.memberName || '؟').trim().charAt(0).toUpperCase();
        return `
        <div class="tm-card" onclick="window.openMemberDetail('${docId}')">
            <div class="tm-card-av">${esc(initial)}</div>
            <div class="tm-card-tx">
                <p class="tm-card-name">${esc(member.memberName)}</p>
                <span class="tm-card-tag">👤 عضو فريق</span>
            </div>
            <span class="tm-card-no">#${idx + 1}</span>
        </div>`;
    }).join('');
};

// صلاحيات عضو بعينه: تقييد فقط (لا منح أكثر مما تسمح به باقة قائده)
window.openMemberPerms = async (docId) => {
    if (window.userRole !== 'master' && window.userRole !== 'leader') return;
    const m = (window.teamMembers || []).find(x => x.id === docId);
    if (!m) return;
    let leaderDoc = {};
    try { const ls = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', m.parentKey)); if (ls.exists()) leaderDoc = ls.data(); } catch (e) {}
    const allowed = window.SIDE_FEATURES.filter(k => window.featChecked(leaderDoc.features, k) && window.featChecked(leaderDoc.memberFeatures, k));
    const own = m.features || {};
    document.getElementById('memberPerms_name').textContent = m.memberName || '—';
        document.getElementById('memberPerms_box').innerHTML = allowed.length ? allowed.map(k => `<label class="m-fc"><input type="checkbox" class="mpFeat" data-k="${k}" ${own[k] === false ? '' : 'checked'}><span class="m-fc-b"><span class="m-fc-i">${window.FEATURE_ICONS[k] || '⚙️'}</span><span class="m-fc-l">${window.FEATURE_LABELS[k] || k}</span><span class="m-sw"></span></span></label>`).join('') : '<p class="m-empty">لا توجد مزايا متاحة لأعضاء هذا القائد لتقييدها.</p>';
    document.getElementById('memberPerms_save').onclick = () => window.saveMemberPerms(docId);
    const modal = document.getElementById('memberPermsModal');
    modal.classList.remove('hidden'); modal.classList.add('flex');
};
window.closeMemberPerms = () => {
    const modal = document.getElementById('memberPermsModal');
    modal.classList.add('hidden'); modal.classList.remove('flex');
};
window.saveMemberPerms = async (docId) => {
    const restricted = {};
    document.querySelectorAll('#memberPerms_box .mpFeat').forEach(cb => { if (!cb.checked) restricted[cb.dataset.k] = false; });
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', docId), { features: restricted });
        window.logActivity('member_perms', 'تعديل صلاحيات عضو');
        window.showNotif('✅ تم حفظ صلاحيات العضو', 'success');
        window.closeMemberPerms();
    } catch (e) { window.showNotif('❌ فشل حفظ الصلاحيات', 'error'); }
};

window.openMemberDetail = (docId) => {
    const m = (window.teamMembers || []).find(x => x.id === docId);
    if (!m) return;
    document.getElementById('memberDetail_name').textContent = m.memberName || '—';
    const avatarInitialEl = document.getElementById('memberDetail_avatarInitial');
    if (avatarInitialEl) avatarInitialEl.textContent = (m.memberName || '؟').trim().charAt(0).toUpperCase();
    const keyEl = document.getElementById('memberDetail_key');
    keyEl.innerHTML = m.isEncrypted ? `<span class="text-emerald-400">🔒 ${m.teamKey}</span>` : (m.teamKey || docId);

    const leader = (window.subscribers || []).find(s => s.id === m.parentKey) || (window._teamScopeLeaders || []).find(s => s.id === m.parentKey);
    document.getElementById('memberDetail_leader').textContent = leader?.ownerName || (m.parentKey === window.activeKey ? window.myLeaderName : '') || '—';

    const dateEl = document.getElementById('memberDetail_date');
    dateEl.textContent = m.createdAt ? new Date(m.createdAt).toLocaleDateString('ar-EG') : 'غير محدد';

    document.getElementById('memberDetail_btnReveal').onclick = () => window.revealKey('member', docId);
    document.getElementById('memberDetail_btnChangeKey').onclick = () => window.changeUserKey('member', docId);
    document.getElementById('memberDetail_btnEdit').onclick = () => { window._mdRemember(docId); window.closeMemberDetailModal(); window.startEditMember(docId); };
    document.getElementById('memberDetail_btnReset').onclick = () => window.resetDevice('member', docId);
    document.getElementById('memberDetail_btnPerms').onclick = () => window.openMemberPerms(docId);
    document.getElementById('memberDetail_btnDelete').onclick = () => { window._mdRemember(docId); window.closeMemberDetailModal(); window.deleteEntry('member', docId); };

    const modal = document.getElementById('memberDetailModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.closeMemberDetailModal = () => {
    const modal = document.getElementById('memberDetailModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};




// إضافة عضو جديد للسحابة
window.addNewMember = async () => {
    const name = document.getElementById('new_mn').value.trim();
    const key = document.getElementById('new_mk').value.trim();
    
    if(!name || !key) return window.showNotif("أكمل بيانات العضو أولاً", "error");
    
    // التحديث السيادي: تحديد القائد المسؤول لربط العضو به
    const pKey = (window.userRole === 'master' || (window.isCompanyOwner === true && window.currentViewingLeader && (window._teamScopeLeaders || []).some(l => l.id === window.currentViewingLeader))) ? window.currentViewingLeader : window.activeKey;
    if(!pKey) return window.showNotif("خطأ: لم يتم تحديد القائد المسؤول", "error");

    try {
        const subRef = doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', pKey);
        const subSnap = await getDoc(subRef);
        if (subSnap.exists()) {
            const subData = subSnap.data();
            if (!subData.isPaid) return window.showNotif("اشتراك القائد غير مفعل", "error");
            if (subData.isLeader === false) return window.showNotif("⛔ اختر القائد من القائمة أولاً — الأعضاء يُضافون تحت القادة وليس تحت حساب الشركة", "error");
            const currentMyTeamCount = window.teamMembers.filter(m => m.parentKey === pKey).length;
            const isExistingMember = window.teamMembers.some(m => m.id === key);
    const maxAllowed = window.isTrial ? 2 : (subData.maxMembers ?? 5);
        if (!isExistingMember && currentMyTeamCount >= maxAllowed) {
            if (window.isTrial) {
                window.showNotif("⛔ التجربة المجانية تسمح بـ 2 أعضاء فقط — اشترك للحصول على المزيد", "error");
                setTimeout(() => window.showSubscriptionDetails(), 2000);
            } else {
                if (window.isCompanyOwner === true) {
                    window.showNotif(`⛔ وصل هذا القائد لسقفه (${maxAllowed} أعضاء). ارفع حصته من «إدارة القادة» إن توفرت حصة في الشركة، وإلا تواصل مع الإدارة لزيادة السقف`, "error");
                } else if (window.userRole === 'leader') {
                    window.showNotif(`⛔ وصلت للحد الأقصى (${maxAllowed} أعضاء) — تواصل مع مسؤول شركتك لزيادة حصتك`, "error");
                } else {
                    window.showNotif(`وصلت للحد الأقصى للمشتركين (${maxAllowed})`, "error");
                }
            }
            return;
        }


        }

                const _nsId = subSnap.exists() ? (subSnap.data().nsId || '') : '';
        if (!_nsId) return window.showNotif("⛔ حساب هذا القائد غير مرتبط برمز شركة، أعد إنشاءه من الإدارة", "error");
        const hashedKey = await window.nsDocId(_nsId, key);
        const maskedKey = key.substring(0, 4) + "***" + key.slice(-2);

        const ref = doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', hashedKey);
        if ((await getDoc(ref)).exists() || (await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', key))).exists()) {
            return window.showNotif("⛔ هذا الكود غير متاح، اختر كوداً مختلفاً", "error");
        }
        await setDoc(ref, {
            memberName: name,
                        teamKey: maskedKey,
            nsId: _nsId,
            secretKey: key, 
            isEncrypted: true,
            parentKey: pKey,
            createdAt: Date.now()
        }, { merge: true });
        


window.showNotif(`تم اعتماد العضو ${name} بنجاح`, "success");
        window.showKeyAlert(`✅ تم إنشاء كود العضو: ${name}`, key);


        document.getElementById('new_mn').value = '';
        document.getElementById('new_mk').value = '';

        const addBtn = document.getElementById('addMemBtn');
        const updateBtn = document.getElementById('updateMemBtn');
        if (addBtn) addBtn.classList.remove('hidden');
        if (updateBtn) updateBtn.classList.add('hidden');

        window.closeMemberFormModal();

    } catch (e) {
        window.showNotif("فشل في حفظ البيانات سحابياً", "error");
    }
};

window.openAddMemberModal = () => {
    if (window.featDenied('memberAdd')) return;
    window._editingMemberId = null;
    document.getElementById('new_mn').value = '';
    document.getElementById('new_mk').value = '';

    const titleEl = document.getElementById('memberFormModalTitle');
    if (titleEl) titleEl.textContent = '➕ إضافة عضو جديد';
    document.getElementById('addMemBtn')?.classList.remove('hidden');
    document.getElementById('updateMemBtn')?.classList.add('hidden');

    const modal = document.getElementById('memberFormModal');
    if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
};



window.closeMemberFormModal = () => {
    const modal = document.getElementById('memberFormModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
    window._editingMemberId = null;
    if (window.mdRestore) window.mdRestore(350);   // تعديل أو إلغاء: نرجع لنافذة العضو
};



// --- الحالة العالمية للمنظومة (المجمدة) ---
window.userRole = 'member'; 
window.activeKey = "";      
window.activeSubKey = localStorage.getItem('erg_sub_key') || ""; 
window.activeParentKey = ""; 

window.appData = []; 
window.subscribers = []; 
window.teamMembers = []; 
window.allReports = []; 
window.guideData = {}; 

window.leakSize = 'small'; 
window.searchMode = 'un';
window.activeMaterial = null; 
let map = null;

// --- نظام حماية بصمة الجهاز ---
const getDeviceId = () => {
    let id = localStorage.getItem('fortress_device_signature');
    if(!id) { id = 'DEV-' + crypto.randomUUID(); localStorage.setItem('fortress_device_signature', id); }
    return id;
};





// --- نظام التنبيهات السيادي ---
window._notifHistory = window._notifHistory || [];

window.showNotif = (t, type) => {
    // تسجيل بسجل مركز الإشعارات
    window._notifHistory.unshift({ text: t, type: type || 'info', time: Date.now() });
    if (window._notifHistory.length > 20) window._notifHistory.length = 20;
    const badge = document.getElementById('notifBellBadge');
    if (badge) {
        badge.textContent = window._notifHistory.length > 9 ? '9+' : window._notifHistory.length;
        badge.classList.remove('hidden');
    }
    if (document.getElementById('notifCenterPanel')?.classList.contains('active')) {
        window.renderNotifCenter?.();
    }

    const el = document.getElementById('notif');
    if (!el) return;

    const icons = { success: '✅', error: '❌', info: 'ℹ️' };
    const colors = {
        success: 'bg-emerald-600 border-emerald-400/50',
        error:   'bg-rose-600 border-rose-400/50',
        info:    'bg-blue-600 border-blue-400/50'
    };

    el.innerHTML = `
        <span class="text-xl flex-shrink-0">${icons[type] || '⚠️'}</span>
        <span class="flex-1 text-right">${esc(t)}</span>
        <button onclick="document.getElementById('notif').style.display='none'" 
                class="flex-shrink-0 opacity-40 hover:opacity-100 text-lg leading-none transition-opacity">✕</button>
    `;

    el.className = `fixed bottom-10 left-1/2 -translate-x-1/2 flex items-center gap-4 
                    px-6 py-3 rounded-2xl text-sm font-black shadow-2xl z-[300000] 
                    border text-white transition-all duration-500 
                    ${colors[type] || 'bg-slate-700 border-slate-500/50'}`;

    el.style.cssText = `
        min-width: 260px; 
        max-width: 85vw; 
        opacity: 1;
        display: flex;
        transform: translateX(-50%) translateY(0px);
    `;

    clearTimeout(window._notifTimer);
    window._notifTimer = setTimeout(() => {
        el.style.opacity = '0';
        el.style.transform = 'translateX(-50%) translateY(20px)';
        setTimeout(() => { el.style.display = 'none'; el.style.opacity = '1'; el.style.transform = 'translateX(-50%) translateY(0px)'; }, 500);
    }, 3000);
};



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

// ===== كتالوج المزايا الديناميكي — يُبنى تلقائيًا من قائمة تطبيقات سطح المكتب =====
// أي تطبيق يُستحدث مستقبلاً ويُضاف لقائمة radialSections يصبح ميزة قابلة للتفعيل تلقائيًا بلا أي تعديل إضافي
window.APP_FEATURE_KEY = { app_map: 'radar', app_cloud: 'cloud', app_dashboard: 'dashboard', app_risk: 'risk' }; // مفاتيح قديمة محفوظة للتوافق مع بيانات محفوظة سابقًا
window.FEATURE_ICONS = { radar:'📍', pdfExport:'📄', cloud:'☁️', dashboard:'📊', erg:'🧯', reps:'📋', subs:'👥', team:'🤝', finance:'💰', import:'⬆️', config:'🔐', cameo:'⚗️', voiceBrief:'🔊', locShare:'📡', fieldReport:'🚨', waShare:'💬' };

// هذه الأيقونات حصراً لمدير النظام، ولا يجوز أن تظهر ضمن مزايا أي قائد مهما كان نوع اشتراكه (يدوي أو باقة)
window.MASTER_ONLY_APPS = ['app_subs', 'app_finance', 'app_cloud', 'app_config', 'app_import'];

window.FEATURE_APPS = window.radialSections
    .filter(s => !window.MASTER_ONLY_APPS.includes(s.app))
    .map(s => ({
        app: s.app,
        key: window.APP_FEATURE_KEY[s.app] || s.app.replace(/^app_/, ''),
        label: s.label
    }));

// ===== سجل المزايا الموحَّد — أضف ميزة جديدة بسطر واحد هنا فتظهر في كل النماذج والبطاقات =====
// key: المفتاح المخزَّن | label: الاسم | icon: الأيقونة | group: المجموعة (tools/field/comms/data/admin)
// defaultOn: مفعّلة لمن لم تُحفظ له قيمة | side: زر في الشريط الجانبي | pub: تظهر في بطاقات الباقات للزائر
// (تطبيقات سطح المكتب لا تُضاف هنا: تُشتق تلقائياً من radialSections)
window.FEATURE_REGISTRY = [
    { key: 'pdfExport',   label: 'تصدير تقارير PDF',       icon: '📄', group: 'tools', defaultOn: false, side: true, pub: true },
    { key: 'voiceBrief',  label: 'الموجز الصوتي',           icon: '🔊', group: 'tools', defaultOn: true,  side: true, pub: true },
    { key: 'waShare',     label: 'مشاركة البيانات واتساب',  icon: '💬', group: 'tools', defaultOn: true,  side: true, pub: true },
    { key: 'locShare',    label: 'بث الموقع المباشر',       icon: '📡', group: 'field', defaultOn: true,  side: true, pub: true },
    { key: 'fieldReport', label: 'إرسال بلاغ ميداني',       icon: '🚨', group: 'field', defaultOn: true,  side: true, pub: true }
];
// الدفعة الثانية من المزايا. member: تُمنح للأعضاء أيضاً (وتظهر في صف «صلاحيات الأعضاء»)
window.FEATURE_REGISTRY.forEach(f => { f.member = true; });
window.FEATURE_REGISTRY.push(
    { key: 'voiceSearch',  label: 'البحث الصوتي',          icon: '🎤', group: 'tools', defaultOn: true, member: true,  pub: true  },
    { key: 'qrCode',       label: 'رمز QR للمادة',         icon: '📱', group: 'tools', defaultOn: true, member: true,  pub: false },
    { key: 'placards',     label: 'ملصقات الخطر',          icon: '🏷️', group: 'tools', defaultOn: true, member: true,  pub: true  },
    { key: 'internalChat', label: 'القناة الداخلية',       icon: '🗨️', group: 'comms', defaultOn: true, member: true,  pub: true  },
    { key: 'notifCenter',  label: 'مركز الإشعارات',        icon: '🔔', group: 'comms', defaultOn: true, member: true,  pub: false },
    { key: 'liveAlerts',   label: 'تنبيه البلاغ العاجل',   icon: '📣', group: 'comms', defaultOn: true, member: true,  pub: false },
    { key: 'riskPermit',   label: 'تصاريح العمل (تقييم مخاطر)', icon: '📋', group: 'tools', defaultOn: false, member: true,  pub: false },
    { key: 'memberAdd',    label: 'إضافة الأعضاء',         icon: '➕', group: 'admin', defaultOn: true, member: false, pub: false }
);
window.FEATURE_CATALOG = window.FEATURE_APPS.map(f => f.key).concat(window.FEATURE_REGISTRY.map(f => f.key));

window.FEATURE_LABELS = Object.fromEntries(window.FEATURE_REGISTRY.map(f => [f.key, f.label]));
window.FEATURE_REGISTRY.forEach(f => { window.FEATURE_ICONS[f.key] = f.icon; });

// ===== أزرار الشريط الجانبي الخاضعة للصلاحيات =====
window.SIDE_FEATURES = window.FEATURE_REGISTRY.filter(f => f.member).map(f => f.key);
// المفاتيح الجديدة تُعدّ مفعّلة لمن لم تُحفظ له قيمة بعد (حفاظاً على ما يعمل لديهم الآن)
window.SIDE_DEFAULT_ON = window.FEATURE_REGISTRY.filter(f => f.defaultOn).map(f => f.key);
// فحص عام لأي ميزة (يُستعمل لاحقاً عند كل نقطة استخدام): if (!window.featOn('key')) return;
window.featOn = (key) => window.sideFeatureOn(key);
// يعيد true (ويعرض رسالة) إذا كانت الميزة غير متاحة: if (window.featDenied('key')) return;
window.featDenied = (key) => {
    if (window.featOn(key)) return false;
    window.showNotif('🔒 هذه الميزة غير متاحة لحسابك. تواصل مع الإدارة.', 'error');
    return true;
};
// يخفي كل عنصر يحمل data-feat إذا كانت ميزته معطّلة
window.applyFeatureVisibility = () => {
    document.querySelectorAll('[data-feat]:not(input)').forEach(el => { el.style.display = window.featOn(el.dataset.feat) ? '' : 'none'; });
};
window.featChecked = (feats, key) => !feats ? true : (feats[key] === undefined ? window.SIDE_DEFAULT_ON.includes(key) : feats[key] === true);
// المدير دائماً، القائد/الشركة حسب باقتهم، العضو حسب باقة قائده وصلاحيات الأعضاء المحددة له
window.sideFeatureOn = (key) => {
    const r = window.userRole;
    if (r === 'master') return true;
    if (r === 'leader') return window.featChecked(window.myFeatures, key);
    if (r === 'member') return window.featChecked(window.myFeatures, key) && window.featChecked(window.myMemberFeatures, key) && !(window.myOwnFeatures && window.myOwnFeatures[key] === false);
    return false;
};
window.FEATURE_APPS.forEach(f => { window.FEATURE_LABELS[f.key] = f.label; });

window.renderRadialMenu = () => {
    const grid = document.getElementById('bentoGrid');
    if (grid) {
        grid.innerHTML = '';
        const items = window.radialSections.filter(s => {
            const btn = document.getElementById(s.app);
            return btn && getComputedStyle(btn).display !== 'none';
        });
        items.forEach((s, i) => {
            const el = document.createElement('button');
            el.type = 'button';
            el.className = 'bento-tile' + (i < 2 ? ' hero' : '');
            el.style.setProperty('--tile-color', s.color + '80');
            el.style.background = `linear-gradient(160deg, ${s.color}1c, rgba(255,255,255,0.02))`;
            el.onclick = () => { window.toggleRadialMenu(); setTimeout(() => window.openWin(s.win), 180); };
            const badgeHtml = s.badge ? `<span id="${s.badge}_radial" class="hidden absolute -top-1 -right-1 w-6 h-6 bg-rose-600 text-white text-[10px] font-black rounded-full flex items-center justify-center border-2 border-black">0</span>` : '';
            el.innerHTML = `
                <div class="bt-icon" style="position:relative; background:${s.color}22; border:1px solid ${s.color}55; box-shadow:0 0 16px ${s.color}33;">
                    <svg class="w-6 h-6" style="color:${s.color}" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">${s.icon}</svg>
                    ${badgeHtml}
                </div>
                <span class="bt-label">${s.label}</span>
            `;
            grid.appendChild(el);
            setTimeout(() => el.classList.add('show'), i * 40);
        });
        return;
    }
    const container = document.getElementById('radialItems');
    const particlesBox = document.getElementById('radialParticles');
    const linesBox = document.getElementById('radialLines');
    if (!container) return;
    container.innerHTML = '';
    if (particlesBox) particlesBox.innerHTML = '';
    if (linesBox) linesBox.innerHTML = '';
    const items = window.radialSections.filter(s => {
        const btn = document.getElementById(s.app);
        return btn && getComputedStyle(btn).display !== 'none';
    });
    const total = items.length;
    const isDesktop = window.innerWidth >= 640;
    const radius = isDesktop ? 265 : 125;
    const iconSizeClass = isDesktop ? 'w-9 h-9' : 'w-6 h-6';
    const labelFontSize = isDesktop ? '13px' : '10px';
    const labelMaxWidth = isDesktop ? '100px' : '74px';
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;

    items.forEach((s, i) => {
        const angle = (360 / total) * i - 90;
        const rad = angle * Math.PI / 180;
        const x = Math.cos(rad) * radius;
        const y = Math.sin(rad) * radius;

        if (linesBox) {
            const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            line.setAttribute('x1', cx); line.setAttribute('y1', cy);
            line.setAttribute('x2', cx + x); line.setAttribute('y2', cy + y);
            line.setAttribute('stroke', s.color);
            line.setAttribute('stroke-width', '1.2');
            line.setAttribute('stroke-opacity', '0');
            line.setAttribute('stroke-dasharray', '3 7');
            line.classList.add('erg-energy-line');
            linesBox.appendChild(line);
            setTimeout(() => line.setAttribute('stroke-opacity', '0.32'), 120 + i * 35);
        }

        const el = document.createElement('button');
        el.className = 'radial-item';
        el.style.left = x + 'px';
        el.style.top = y + 'px';
        el.style.transform = `translate(calc(-50% - ${x}px), calc(-50% - ${y}px)) scale(0.25)`;
        el.onclick = () => { window.toggleRadialMenu(); setTimeout(() => window.openWin(s.win), 180); };
        const badgeHtml = s.badge ? `<span id="${s.badge}_radial" class="hidden absolute -top-1 -right-1 w-6 h-6 bg-rose-600 text-white text-[10px] font-black rounded-full flex items-center justify-center border-2 border-black">0</span>` : '';
        el.innerHTML = `
            <div class="radial-icon" style="position:relative; background:${s.color}22; border:1px solid ${s.color}55; box-shadow:0 0 18px ${s.color}33;">
                <svg class="${iconSizeClass}" style="color:${s.color}" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">${s.icon}</svg>
                ${badgeHtml}
            </div>
            <span class="text-white font-black text-center" style="font-size:${labelFontSize}; max-width:${labelMaxWidth};">${s.label}</span>
        `;
        container.appendChild(el);
        setTimeout(() => {
            el.style.opacity = '1';
            el.style.transform = 'translate(-50%,-50%) scale(1)';
        }, i * 35);
    });

    if (particlesBox) {
        for (let p = 0; p < 22; p++) {
            const dot = document.createElement('span');
            dot.className = 'erg-particle';
            const dx = (Math.random() - 0.5) * 120;
            const dy = (Math.random() - 0.5) * 120;
            dot.style.left = (Math.random() * 100) + '%';
            dot.style.top = (Math.random() * 100) + '%';
            dot.style.setProperty('--dx', dx + 'px');
            dot.style.setProperty('--dy', dy + 'px');
            dot.style.animationDuration = (6 + Math.random() * 6) + 's';
            dot.style.animationDelay = (Math.random() * 5) + 's';
            particlesBox.appendChild(dot);
        }
    }
};

window.toggleRadialMenu = () => {
    const overlay = document.getElementById('radialOverlay');
    const icon = document.getElementById('radialTriggerIcon');
    const trigger = document.getElementById('radialTrigger');
    const label = document.getElementById('radialTriggerLabel');
    const burst = document.getElementById('deckBurst');
    if (!overlay) return;
    const isOpen = !overlay.classList.contains('hidden');
    if (!isOpen && burst) {
        burst.classList.remove('burst-active');
        void burst.offsetWidth;
        burst.classList.add('burst-active');
    }
    if (isOpen) {
        overlay.classList.add('hidden');
        icon.style.transform = 'rotate(0deg)';
        trigger?.classList.remove('is-open');
        if (label) label.textContent = 'القائمة';
        if (window._radialParallaxHandler) document.removeEventListener('mousemove', window._radialParallaxHandler);
        const particlesBox = document.getElementById('radialParticles');
        const linesBox = document.getElementById('radialLines');
        if (particlesBox) { particlesBox.innerHTML = ''; particlesBox.style.transform = ''; }
        if (linesBox) { linesBox.innerHTML = ''; linesBox.style.transform = ''; }
    } else {
        window.renderRadialMenu();
        overlay.classList.remove('hidden');
        icon.style.transform = 'rotate(45deg)';
        trigger?.classList.add('is-open');
        if (label) label.textContent = 'إغلاق ✕';
        window._radialParallaxHandler = (e) => {
            const dx = (e.clientX - window.innerWidth / 2) / window.innerWidth;
            const dy = (e.clientY - window.innerHeight / 2) / window.innerHeight;
            const particlesBox = document.getElementById('radialParticles');
            const linesBox = document.getElementById('radialLines');
            if (particlesBox) particlesBox.style.transform = `translate(${-dx * 14}px, ${-dy * 14}px)`;
            if (linesBox) linesBox.style.transform = `translate(${-dx * 6}px, ${-dy * 6}px)`;
        };
        document.addEventListener('mousemove', window._radialParallaxHandler);
    }
};



// المتغير الذي سيحفظ القائد الذي يستعرضه المدير حالياً
window.currentViewingLeader = null;

// فتح شاشة إدارة الفريق مباشرة (من الأيقونة الرئيسية، بدون تحديد قائد مسبق)
window.openTeamWinDirect = async () => {
    const isOwnerView = window.userRole === 'leader' && window.isCompanyOwner === true;

    if (window.userRole === 'master' || isOwnerView) {
        if (isOwnerView) {
            let leaders = [];
            try {
                const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'subscribers'), where('companyId', '==', window.myCompanyId));
                const snap = await getDocs(q);
                leaders = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            } catch(e) { console.warn('فشل تحميل قادة الشركة لعرض الفريق', e); }
            window._teamScopeLeaders = leaders;
        } else {
            window._teamScopeLeaders = window.subscribers || [];
        }

        // المدير أو مالك الشركة: يشوف شريط القياس + شبكة القادة، ويختار قائداً
        window.currentViewingLeader = '';
        const headerTitle = document.getElementById('teamWinTitle');
        if (headerTitle) headerTitle.innerHTML = 'إدارة الفريق';

        document.getElementById('leaderSidebarCol')?.classList.remove('hidden');
        document.getElementById('leaderSidebarCol')?.classList.add('flex');
        document.getElementById('teamExecLeadersBadge')?.classList.remove('hidden');
        document.getElementById('teamExecLeadersBadge')?.classList.add('flex');
        window.renderTeamExecStats();
        window.populateLeaderFilter();

        document.getElementById('teamDetailContent')?.classList.add('hidden');
        document.getElementById('teamDetailContent')?.classList.remove('flex');
        document.getElementById('teamDetailEmptyState')?.classList.remove('hidden');
        document.getElementById('teamDetailEmptyState')?.classList.add('flex');
    } else {
        window._teamScopeLeaders = null;
        // القائد التابع: يرى فريقه هو فقط مباشرة، بدون شريط قياس ولا شبكة قادة
        window.currentViewingLeader = window.activeKey;
        document.getElementById('leaderSidebarCol')?.classList.add('hidden');
        document.getElementById('teamExecLeadersBadge')?.classList.add('hidden');
        document.getElementById('teamExecLeadersBadge')?.classList.remove('flex');
        document.getElementById('teamDetailEmptyState')?.classList.add('hidden');
        document.getElementById('teamDetailContent')?.classList.remove('hidden');
        document.getElementById('teamDetailContent')?.classList.add('flex');
    }
    window.openWin('winTeam');
    window.renderTeamTable();
};




// دالة فتح فريق قائد محدد
window.openLeaderQuickRoster = (leaderId, leaderName) => {
    const isOwnerOwnCompany = window.isCompanyOwner === true && (window._teamScopeLeaders || []).some(l => l.id === leaderId);
    if (window.userRole === 'leader' && leaderId !== window.activeKey && !isOwnerOwnCompany) {
        window.showNotif("⛔ غير مصرح لك برؤية بيانات قائد آخر", "error");
        return;
    }
    window.currentViewingLeader = leaderId;
    const members = (window.teamMembers || []).filter(m => m.parentKey === leaderId);

    const nameEl = document.getElementById('leaderQuickRosterName');
    if (nameEl) nameEl.textContent = leaderName || '—';
    const countEl = document.getElementById('leaderQuickRosterCount');
    if (countEl) countEl.textContent = members.length + ' عضو';

    const grid = document.getElementById('leaderQuickRosterGrid');
    const empty = document.getElementById('leaderQuickRosterEmpty');

    if (members.length === 0) {
        grid.innerHTML = '';
        empty.classList.remove('hidden');
    } else {
                empty.classList.add('hidden');
        grid.className = 'tm-grid';
        grid.innerHTML = members.map((member, idx) => {
            const initial = String(member.memberName || '؟').trim().charAt(0).toUpperCase();
            return `
            <div class="tm-card" onclick="window.openMemberDetail('${member.id}')">
                <div class="tm-card-av">${esc(initial)}</div>
                <div class="tm-card-tx">
                    <p class="tm-card-name">${esc(member.memberName)}</p>
                    <span class="tm-card-tag">👤 عضو فريق</span>
                </div>
                <span class="tm-card-no">#${idx + 1}</span>
            </div>`;
        }).join('');
    }

    const modal = document.getElementById('leaderQuickRosterModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.closeLeaderQuickRosterModal = () => {
    const modal = document.getElementById('leaderQuickRosterModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.manageLeaderTeam = (leaderId, leaderName) => {
    // المدير فقط يستطيع رؤية فريق قائد آخر
    if (window.userRole === 'leader' && leaderId !== window.activeKey) {
        window.showNotif("⛔ غير مصرح لك برؤية بيانات قائد آخر", "error");
        return;
    }

    window.currentViewingLeader = leaderId;
    
    // تحديث عنوان نافذة الفريق ليوضح اسم القائد
    const headerTitle = document.getElementById('teamWinTitle');
    if (headerTitle) {
        headerTitle.innerHTML = `إدارة الفريق <br><span class="text-xl text-indigo-300 opacity-80 mt-2 block">التابع للقائد: ${esc(leaderName)}</span>`;
    }

    if (window.userRole === 'master') {
        document.getElementById('leaderSidebarCol')?.classList.remove('hidden');
        document.getElementById('leaderSidebarCol')?.classList.add('flex');
        document.getElementById('teamExecLeadersBadge')?.classList.remove('hidden');
        document.getElementById('teamExecLeadersBadge')?.classList.add('flex');
        window.renderTeamExecStats();
        window.populateLeaderFilter();
    } else {
        document.getElementById('leaderSidebarCol')?.classList.add('hidden');
        document.getElementById('teamExecLeadersBadge')?.classList.add('hidden');
        document.getElementById('teamExecLeadersBadge')?.classList.remove('flex');
    }

    document.getElementById('teamDetailEmptyState')?.classList.add('hidden');
    document.getElementById('teamDetailContent')?.classList.remove('hidden');
    document.getElementById('teamDetailContent')?.classList.add('flex');

    window.openWin('winTeam');
    window.renderTeamTable();
};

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

// ===== قائمة قادة الشركة: بحث + تصفية + تحميل تدريجي (للأعداد الكبيرة) =====
window._companyLeadersLimit = 30;

window.renderCompanyLeaders = (reset) => {
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    const list = document.getElementById('companyDetail_leadersList');
    if (!c || !list) return;
    if (reset) window._companyLeadersLimit = 30;
    const q = (document.getElementById('companyLeadersSearch')?.value || '').trim().toLowerCase();
    const flt = document.getElementById('companyLeadersFilter')?.value || 'all';
    const now = new Date();
    const isExp = l => !!(l.expiryDate && new Date(l.expiryDate) < now);
 
    // عدد الأعضاء الفعلي لكل قائد (مرور واحد على الأعضاء)
    const counts = {};
    (window.teamMembers || []).forEach(m => { counts[m.parentKey] = (counts[m.parentKey] || 0) + 1; });
 
    // مؤشرات الشركة (حساب الشركة لا يُحسب قائداً ولا من الحصة)
    const fieldLeaders = c.leaders.filter(l => l.isLeader !== false);
    const total = fieldLeaders.length;
    const expiredCount = fieldLeaders.filter(isExp).length;
    let used = 0, allocated = 0;
    fieldLeaders.forEach(l => { used += counts[l.id] || 0; allocated += parseInt(l.maxMembers) || 0; });
    const maxL = (c.maxLeaders !== undefined && c.maxLeaders !== null) ? Number(c.maxLeaders) : null;
    const pool = (c.memberPool !== undefined && c.memberPool !== null) ? Number(c.memberPool) : null;
    const owner = c.leaders.find(l => l.isCompanyOwner === true) || fieldLeaders[0] || null;
    const expiry = owner?.expiryDate || '';
    const daysLeft = expiry ? Math.ceil((new Date(expiry) - now) / 86400000) : null;
 
    // الرأس: الشعار + الحالة
    const av = document.getElementById('companyDetail_avatar');
    if (av) av.textContent = String(c.name || '؟').trim().charAt(0).toUpperCase();
    const countEl = document.getElementById('companyDetail_count');
    if (countEl) {
        const off = daysLeft !== null && daysLeft < 0;
        countEl.textContent = off ? 'الاشتراك منتهٍ' : 'الاشتراك نشط';
        countEl.dataset.state = off ? 'off' : 'on';
    }
 
    // مؤشرات السعة: حلقتان + بطاقة الاشتراك
    const gauge = (val, lim, label, caption) => {
        const noCap = lim === null || isNaN(lim);
        const over = !noCap && val > lim;
        const pct = noCap ? 0 : (lim > 0 ? Math.min(100, Math.round((val / lim) * 100)) : (val > 0 ? 100 : 0));
        const col = over ? 'var(--cd-rose)' : noCap ? 'var(--cd-indigo)' : pct >= 80 ? 'var(--cd-amber)' : 'var(--cd-teal)';
        return `
        <div class="cd-gauge${over ? ' is-over' : ''}">
            <div class="cd-ring" style="--p:${pct}; --c:${col};">
                <div class="cd-ring-in"><b dir="ltr">${val}</b><small>${noCap ? 'بلا سقف مسجّل' : 'من ' + lim}</small></div>
            </div>
            <p class="cd-gauge-label">${label}</p>
            <p class="cd-gauge-cap">${over ? '⚠ تجاوز الحد' : caption}</p>
        </div>`;
    };
    let subHtml;
    if (expiry) {
        const tone = daysLeft < 0 ? 'off' : daysLeft <= 30 ? 'warn' : 'ok';
        const txt = daysLeft < 0 ? `انتهى منذ ${Math.abs(daysLeft)} يوماً` : `متبقٍ ${daysLeft} يوماً`;
        subHtml = `<div class="cd-sub ${tone}"><div><p class="cd-sub-k">ينتهي الاشتراك</p><p class="cd-sub-v" dir="ltr">${esc(expiry)}</p></div><span class="cd-sub-d">${txt}</span></div>`;
    } else {
        subHtml = `<div class="cd-sub"><p class="cd-sub-k">لا يوجد تاريخ انتهاء مسجّل</p></div>`;
    }
    const statsEl = document.getElementById('companyDetail_stats');
    if (statsEl) {
        statsEl.innerHTML =
            `<div class="cd-gauges">` +
                gauge(total, maxL, 'القادة', total === 0 ? 'لا يوجد قادة بعد' : (expiredCount ? `${expiredCount} منتهٍ` : 'جميعهم نشطون')) +
                gauge(allocated, pool, 'حصص الأعضاء', `مستخدم فعلياً ${used}`) +
            `</div>` + subHtml;
    }
 
    // القادة: المالك أولاً ثم أبجدياً
    let leaders = [...c.leaders].sort((a, b) =>
        (b.isCompanyOwner === true) - (a.isCompanyOwner === true) ||
        String(a.ownerName || '').localeCompare(String(b.ownerName || ''), 'ar'));
    if (q) leaders = leaders.filter(l => String(l.ownerName || '').toLowerCase().includes(q));
    if (flt === 'active') leaders = leaders.filter(l => !isExp(l));
    if (flt === 'expired') leaders = leaders.filter(isExp);
 
    const shown = leaders.slice(0, window._companyLeadersLimit);
    list.innerHTML = shown.length ? shown.map(l => {
        const isExpired = isExp(l);
        const isOwner = l.isCompanyOwner === true;
        const isAdminAcc = isOwner && l.isLeader === false;
        const n = counts[l.id] || 0;
        const max = parseInt(l.maxMembers || 5);
        const pct = max > 0 ? Math.min(100, Math.round((n / max) * 100)) : 0;
        const tone = isExpired ? 'var(--cd-rose)' : isOwner ? 'var(--cd-amber)' : 'var(--cd-teal)';
        const fill = (n > max || pct >= 100) ? 'var(--cd-rose)' : pct >= 70 ? 'var(--cd-amber)' : 'var(--cd-teal)';
        const initial = String(l.ownerName || '؟').trim().charAt(0).toUpperCase();
        const slots = (max > 0 && max <= 12)
            ? Array.from({ length: max }, (_, i) => `<i class="cd-slot${i < n ? ' on' : ''}"></i>`).join('')
            : `<span class="cd-bar"><i style="width:${pct}%"></i></span>`;
        const roleTxt = isOwner ? (isAdminAcc ? 'حساب الشركة · ' : 'المالك · ') : '';
        const footer = isAdminAcc
            ? `<div class="cd-tile-actions"><button onclick="event.stopPropagation(); window.showCompanyTotp('${l.id}')" class="cd-mini" style="--t:#5fd4f4; --bg:rgba(95,212,244,.10); --bd:rgba(95,212,244,.34);">🔑 مصادقة</button><button onclick="event.stopPropagation(); window.regenCompanyTotp('${l.id}')" class="cd-mini" style="--t:var(--cd-amber); --bg:rgba(255,180,84,.12); --bd:rgba(255,180,84,.38);">♻️</button></div>`
            : `<div class="cd-capacity"><div class="cd-slots">${slots}</div><span class="cd-count" dir="ltr">${n} / ${max}</span></div>`;
        const hiddenOwnerBtn = isOwner ? '' : `<button onclick="event.stopPropagation(); window.setCompanyOwner('${l.id}')" class="hidden">👑 تعيين كمالك</button>`;
        return `
        <div class="cd-tile" style="--tc:${tone}; --fill:${fill};" onclick="window.closeCompanyDetailModal(); window.openSubDetail('${l.id}')">
            <div class="cd-tile-head">
                <span class="cd-initial">${esc(initial)}</span>
                <div class="cd-tile-id">
                    <p class="cd-tile-name">${isOwner ? '👑 ' : ''}${esc(l.ownerName)}</p>
                    <p class="cd-tile-sub">${roleTxt}${l.expiryDate ? 'ينتهي ' + esc(l.expiryDate) : 'بدون تاريخ انتهاء'}</p>
                </div>
                <span class="cd-state${isExpired ? ' off' : ''}">${isExpired ? 'منتهٍ' : 'نشط'}</span>
            </div>
            ${footer}
            ${hiddenOwnerBtn}
        </div>`;
    }).join('') : '<p class="cd-empty">لا نتائج</p>';
 
    const more = document.getElementById('companyLeadersMore');
    if (more) {
        const rest = leaders.length - shown.length;
        more.classList.toggle('hidden', rest <= 0);
        if (rest > 0) more.textContent = `عرض المزيد (${rest} متبقٍ)`;
    }
};


// تبديل لوحة القادة / لوحة إعدادات الشركة
window.showCompanyPane = (pane) => {
    const toSettings = pane === 'settings';
    const lead = document.getElementById('companyLeadersPane');
    const sett = document.getElementById('companySettingsPane');
    const btn = document.getElementById('companySettingsToggle');
    if (lead) { lead.classList.toggle('hidden', toSettings); lead.classList.toggle('flex', !toSettings); }
    if (sett) { sett.classList.toggle('hidden', !toSettings); sett.classList.toggle('flex', toSettings); }
     if (btn) btn.textContent = toSettings ? '→ العودة للقادة' : '⚙️ إعدادات الشركة';
    const ttl = document.getElementById('companyPaneTitle');
    if (ttl) ttl.textContent = toSettings ? 'إعدادات الشركة' : 'قادة الشركة';
    if (toSettings && window.csTab) window.csTab();
};
window.toggleCompanySettings = () => {
    const sett = document.getElementById('companySettingsPane');
    const inSettings = !!sett && !sett.classList.contains('hidden');
    if (inSettings && window._cdFromCo) { window.companyExitToHub(); return; }
    window.showCompanyPane(inSettings ? 'leaders' : 'settings');
};



// تبويبات إعدادات الشركة: تفتح النموذج وتعبّئه تلقائياً
window._csTab = 'info';
window.csTab = (t) => {
    t = t || window._csTab || 'info';
    window._csTab = t;
    document.querySelectorAll('#companySettingsPane .cs-tab').forEach(b => b.classList.toggle('is-active', b.dataset.t === t));
    document.querySelectorAll('#companySettingsPane .cs-sec').forEach(s => s.classList.toggle('hidden', s.dataset.s !== t));
    const open = (wrapId, fn) => { const w = document.getElementById(wrapId); if (w && w.classList.contains('hidden')) fn(); };
    if (t === 'info') open('companyRenameWrap', window.toggleCompanyRename);
    if (t === 'billing') open('companyBillingWrap', window.toggleCompanyBilling);
    if (t === 'quota') open('companyQuotaWrap', window.toggleCompanyQuota);
    const a = document.activeElement; if (a && a.tagName === 'INPUT') a.blur(); // لا نُظهر لوحة المفاتيح تلقائياً
};


window.companyLeadersShowMore = () => {
    window._companyLeadersLimit += 30;
    window.renderCompanyLeaders(false);
};

// استبدال عرض القادة الافتراضي بالنسخة الجديدة عند فتح تفاصيل الشركة
const _origOpenCompanyDetail = window.openCompanyDetail;
window.openCompanyDetail = (companyId) => {
    window._cdFromCo = false;
    window._csTab = 'info';
    _origOpenCompanyDetail(companyId);
    const s = document.getElementById('companyLeadersSearch'); if (s && !window._keepCompanyLeadersState) s.value = '';
    const f = document.getElementById('companyLeadersFilter'); if (f && !window._keepCompanyLeadersState) f.value = 'all';
    window.showCompanyPane('leaders');
    window.renderCompanyLeaders(true);
};

window.closeCompanyDetailModal = () => {
    const modal = document.getElementById('companyDetailModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
};

// ===== الرجوع بالترتيب: القائد ← الشركة ← الشبكة =====
// ✕ في نافذة الشركة: من الإعدادات يرجع للقادة، ومن القادة يغلق النافذة
window.companyModalBack = () => {
    const sett = document.getElementById('companySettingsPane');
    const inSettings = !!sett && !sett.classList.contains('hidden');
    if (inSettings && window._cdFromCo) window.companyExitToHub();
    else if (inSettings) window.showCompanyPane('leaders');
    else window.closeCompanyDetailModal();
};

// الخروج من إعدادات الشركة إلى شاشة إدارة الشركات الجديدة
window.companyExitToHub = () => {
    window._cdFromCo = false;
    window.closeCompanyDetailModal();
    try { if (window.coRender) window.coRender(); } catch (e) {}
};

// تذكّر الشركة عند فتح قائد منها
const _origCloseCompanyDetail = window.closeCompanyDetailModal;
window.closeCompanyDetailModal = () => {
    const cm = document.getElementById('companyDetailModal');
    const wasOpen = !!cm && !cm.classList.contains('hidden');
    _origCloseCompanyDetail();
    if (wasOpen) {
        window._justClosedCompany = window._activeCompanyId;
        setTimeout(() => { window._justClosedCompany = null; }, 0);
    }
};
const _origOpenSubDetail = window.openSubDetail;
window.openSubDetail = (docId) => {
    const cm = document.getElementById('companyDetailModal');
    const visible = !!cm && !cm.classList.contains('hidden');
    window._subDetailReturn = visible ? window._activeCompanyId : (window._justClosedCompany || null);
    return _origOpenSubDetail(docId);
};

// ✕ في نافذة القائد: يرجع إلى الشركة التي جاء منها (مع حفظ البحث والتصفية)
window.backFromSubDetail = () => {
    window.closeSubDetailModal();
    window._ldBack = null;
    const cid = window._subDetailReturn;
    window._subDetailReturn = null;
    if (cid && (window._companiesIndex || {})[cid]) {
        window._keepCompanyLeadersState = true;
        window.openCompanyDetail(cid);
        window._keepCompanyLeadersState = false;
    }
};




// ===== الرجوع إلى نافذة القائد بعد أي أداة =====
window._ldBack = null;
window._ldRemember = (docId) => { window._ldBack = { id: docId, company: window._subDetailReturn || null }; };
window.ldRestore = (delay = 0) => {
    const b = window._ldBack;
    window._ldBack = null;
    if (!b || !b.id) return;
    setTimeout(() => {
        const m = document.getElementById('subDetailModal');
        if (m && !m.classList.contains('hidden')) return;                  // ما زالت مفتوحة
        if (!(window.subscribers || []).some(x => x.id === b.id)) return;  // القائد لم يعد موجوداً
        window.openSubDetail(b.id);
        window._subDetailReturn = b.company;                               // ✕ يرجع للشركة كما كان
    }, delay);
};
window.confirmCancel = () => { window.closeConfirm(); window.ldRestore(); window.mdRestore(); };



// ===== الرجوع إلى نافذة العضو بعد تعديل أو إلغاء حذف =====
window._mdBack = null;
window._mdRemember = (docId) => { window._mdBack = { id: docId }; };
window.mdRestore = (delay = 0) => {
    const b = window._mdBack;
    window._mdBack = null;
    if (!b) return;
    setTimeout(() => {
        const m = document.getElementById('memberDetailModal');
        if (m && !m.classList.contains('hidden')) return;                    // ما زالت مفتوحة
        if (!(window.teamMembers || []).some(x => x.id === b.id)) return;    // العضو لم يعد موجوداً
        window.openMemberDetail(b.id);
    }, delay);
};



window.addEventListener('load', () => {
    // قائمة الأعضاء: عند إغلاقها نرجع لنافذة القائد
    const origRoster = window.closeLeaderQuickRosterModal;
    if (typeof origRoster === 'function') {
        window.closeLeaderQuickRosterModal = (...a) => { const r = origRoster(...a); window.ldRestore(); return r; };
    }
    // عند تأكيد أي عملية (حذف مثلاً) لا نعيد فتح النافذة
    const origConfirm = window.showConfirm;
    if (typeof origConfirm === 'function') {
        window.showConfirm = (title, msg, onConfirm) =>
            origConfirm(title, msg, (...a) => { window._ldBack = null; window._mdBack = null; return onConfirm && onConfirm(...a); });
    }
});
// ===== سقوف الشركة: القراءة من مستند الشركة، وإن غابت تُحسب من القادة الحاليين =====
window.getCompanyQuota = async (force = false) => {
    const myId = window.myCompanyId || window.activeKey;
    const cached = window._quotaCache;
    if (!force && cached && cached.id === myId && Date.now() - cached.t < 15000) return cached.data;
    let leaders = [];
    try {
        const snap = await getDocs(query(collection(db, 'artifacts', appId, 'public', 'data', 'subscribers'), where('companyId', '==', myId)));
        // حساب الشركة (isLeader:false) لا يُحسب قائداً ولا يُحسب من السقف
        leaders = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(l => l.isLeader !== false);
    } catch (e) { console.warn('فشل تحميل قادة الشركة', e); }
    let co = null;
    try {
        const cs = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'companies', myId));
        if (cs.exists()) co = cs.data();
    } catch (e) {}
    const allocated = leaders.reduce((s, l) => s + (parseInt(l.maxMembers) || 0), 0);
    const maxLeaders = Number(co?.maxLeaders) || leaders.length;
    const memberPool = Number(co?.memberPool) || allocated;
    const result = { leaders, maxLeaders, memberPool, allocated, company: co };
    window._quotaCache = { id: myId, t: Date.now(), data: result };
    return result;
};

window.renderMyCompanyPanel = async () => {
    window._quotaCache = null; // قراءة طازجة عند فتح اللوحة وبعد كل حفظ
    const box = document.getElementById('myCompanyList');
    if (!box) return;
    box.innerHTML = `<p class="text-slate-500 text-xs text-center py-6">جارٍ تحميل بيانات الشركة...</p>`;

    const q = await window.getCompanyQuota();
    const leaders = q.leaders;
    const full = leaders.length >= q.maxLeaders;

    const nameEl = document.getElementById('myCompanyName');
    const summaryEl = document.getElementById('myCompanySummary');
    if (nameEl) nameEl.textContent = window.myCompanyName || q.company?.name || 'شركتي';
        if (summaryEl) summaryEl.textContent = `القادة: ${leaders.length} (الحد ${q.maxLeaders}) · الأعضاء: ${(window.teamMembers || []).length} فعلياً · ${q.allocated} مخصص (الحد ${q.memberPool})`;

    const addBtn = full
        ? `<div class="rounded-xl px-4 py-3 text-center text-[11px] font-black text-amber-400" style="background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.25);">⛔ بلغت الحد الأقصى من القادة — للزيادة تواصل مع الإدارة</div>`
        : `<button onclick="window.openAddLeaderModal()" class="w-full py-3 rounded-xl font-black text-xs text-emerald-300" style="background:rgba(16,185,129,0.15);border:1px solid rgba(16,185,129,0.3);">＋ إضافة قائد (${q.maxLeaders - leaders.length} متاح)</button>`;

    const rows = leaders.length === 0
        ? `<p class="text-slate-500 text-xs text-center py-6">لا يوجد قادة بعد. اضغط «إضافة قائد» للبدء.</p>`
        : leaders.map(l => {
            const memCount = (window.teamMembers || []).filter(m => m.parentKey === l.id).length;
            const isExpired = l.expiryDate && new Date(l.expiryDate) < new Date();
            return `
            <div class="flex items-center justify-between bg-white/3 border border-white/5 rounded-xl px-4 py-3">
                <div class="text-right">
                    <p class="text-white text-xs font-black">🎖️ ${esc(l.ownerName)}</p>
                    <p class="text-slate-500 text-[10px]">${memCount} / ${l.maxMembers || 0} أعضاء</p>
                </div>
                <div class="flex items-center gap-2">
                    <button onclick="window.openLeaderEditModal('${l.id}')" class="text-[10px] px-2 py-1 rounded-lg font-black text-amber-300 border border-amber-500/30">✏️ تعديل</button>
                    <span class="text-[10px] px-2 py-0.5 rounded-full font-black ${isExpired ? 'bg-rose-500/20 text-rose-400' : 'bg-emerald-500/20 text-emerald-400'}">
                        ${isExpired ? '⛔ منتهي' : '✅ نشط'}
                    </span>
                </div>
            </div>`;
        }).join('');

        const _accessBtn = `<button onclick="window.showCompanyAccessModal(window.myCompanyId)" class="w-full py-3 rounded-xl font-black text-xs text-amber-300 mb-3" style="background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.3);">🔑 الرمز التعريفي للشركة</button>`;
    box.innerHTML = `<div class="mb-3">${addBtn}</div>` + _accessBtn + rows;
};

window.openAddLeaderModal = async () => {
    if (window.isCompanyOwner !== true) return;
    const q = await window.getCompanyQuota();
    if (q.leaders.length >= q.maxLeaders) {
        return window.showNotif(`⛔ وصلت للحد الأقصى من القادة (${q.maxLeaders}) — للزيادة تواصل مع الإدارة`, 'error');
    }
    const remaining = Math.max(0, q.memberPool - q.allocated);
    if (remaining < 1) {
        return window.showNotif('⛔ لا يتوفر أعضاء في حصة الشركة — قلّل حصة قائد آخر أو تواصل مع الإدارة', 'error');
    }
    document.getElementById('addLeader_name').value = '';
    document.getElementById('addLeader_members').value = Math.min(remaining, Math.ceil(q.memberPool / q.maxLeaders));
    document.getElementById('addLeader_remaining').textContent = `القادة: ${q.leaders.length} من ${q.maxLeaders} — المتاح للأعضاء: ${remaining} من ${q.memberPool}`;
    const m = document.getElementById('addLeaderModal');
    if (m) { m.classList.remove('hidden'); m.classList.add('flex'); }
};

window.closeAddLeaderModal = () => {
    const m = document.getElementById('addLeaderModal');
    if (m) { m.classList.add('hidden'); m.classList.remove('flex'); }
};

window.saveNewLeader = async () => {
    if (window.isCompanyOwner !== true) return;
    const name = document.getElementById('addLeader_name').value.trim();
    const members = parseInt(document.getElementById('addLeader_members').value) || 0;
    if (!name) return window.showNotif('يرجى كتابة اسم القائد', 'error');
    if (members < 1) return window.showNotif('حدّد عدد أعضاء لهذا القائد (1 على الأقل)', 'error');

    const btn = document.getElementById('addLeader_saveBtn');
    if (btn) btn.disabled = true;
    try {
        // إعادة فحص السقوف من قاعدة البيانات لحظة الحفظ
        window._quotaCache = null;
        const q = await window.getCompanyQuota();
        if (q.leaders.length >= q.maxLeaders) {
            return window.showNotif(`⛔ وصلت للحد الأقصى من القادة (${q.maxLeaders}) — للزيادة تواصل مع الإدارة`, 'error');
        }
        const remaining = q.memberPool - q.allocated;
        if (members > remaining) {
            return window.showNotif(`العدد يتجاوز حصة الشركة (المتاح الآن: ${Math.max(0, remaining)})`, 'error');
        }

        const ownerSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', window.activeKey));
        const o = ownerSnap.exists() ? ownerSnap.data() : {};

        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        let newKey = '';
        for (let attempt = 0; attempt < 5 && !newKey; attempt++) {
            let k = '';
            for (let i = 0; i < 6; i++) k += chars.charAt(Math.floor(Math.random() * chars.length));
            const cand = 'LDR-' + k;
            const ex = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', cand));
            if (!ex.exists()) newKey = cand;
        }
        if (!newKey) return window.showNotif('⛔ تعذر توليد كود فريد، أعد المحاولة', 'error');

                const _nsId = o.nsId || window.myCompanyId;
        const _newId = await window.nsDocId(_nsId, newKey);
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', _newId), {
            ownerName: name,
            phone: o.phone || '',
            secretKey: newKey,
            isEncrypted: true,
            nsId: _nsId,
            subKey: newKey,
            isPaid: true,
            status: 'active',
            maxMembers: members,
            createdAt: Date.now(),
            expiryDate: o.expiryDate || '',
            features: o.features || null,
            companyId: window.myCompanyId,
            companyName: window.myCompanyName || o.companyName || '',
            isCompanyOwner: false,
            isLeader: true,
            paymentStatus: 'paid',
            paymentMethod: o.paymentMethod || '',
            pricePaid: 0,
            packageId: o.packageId || null,
            createdBy: window.activeKey
        });

        window.logActivity('leader_created', `أنشأت الشركة (${window.myCompanyName || ''}) قائداً: ${name} — ${members} أعضاء`);
        window.closeAddLeaderModal();
        window.showKeyAlert(`✅ كود القائد: ${name}`, newKey);
        window.refreshCompanyScope?.(); // التقاط أعضاء القائد الجديد وبلاغاته فوراً
        window.renderMyCompanyPanel();
    } catch (e) {
        console.warn(e);
        window.showNotif('⛔ فشل إنشاء القائد، حاول مجدداً', 'error');
    } finally {
        if (btn) btn.disabled = false;
    }
};

window.renderMyProfilePanel = async () => {
    const box = document.getElementById('myProfileBody');
    if (!box) return;
    box.innerHTML = `<p class="text-slate-500 text-xs text-center py-6">جارٍ تحميل البيانات...</p>`;

    let s = {};
    try {
        const snap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', window.activeKey));
        if (snap.exists()) s = snap.data();
    } catch (e) { console.warn('فشل تحميل البيانات', e); }

    const isExpired = s.expiryDate && new Date(s.expiryDate) < new Date();

    if (window.isCompanyOwner === true) {
        // ملف الشركة (للمالك)
        const quota = await window.getCompanyQuota();
        const leadersCount = quota.leaders.length;
        const daysLeft = s.expiryDate ? Math.ceil((new Date(s.expiryDate) - new Date()) / 86400000) : null;
        const expiryWarn = (!isExpired && daysLeft !== null && daysLeft <= 30)
            ? `<div class="rounded-xl px-4 py-3 text-center text-[11px] font-black text-amber-400" style="background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.25);">⏳ ينتهي اشتراككم خلال ${daysLeft} يوم — تواصل مع الإدارة للتجديد</div>`
            : '';

        box.innerHTML = `
            <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
                <span class="text-slate-500 text-[11px] font-bold">اسم الشركة</span>
                <span class="text-white text-xs font-black">${esc(s.companyName || window.myCompanyName || '—')}</span>
            </div>
            <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
                <span class="text-slate-500 text-[11px] font-bold">كود دخول الشركة</span>
                <span class="text-white text-xs font-black" style="direction:ltr;">${/^[0-9a-f]{64}$/.test(window.activeKey || '') ? 'محفوظ مشفّراً 🔒' : esc(window.activeKey || '—')}</span>
            </div>
            <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
                <span class="text-slate-500 text-[11px] font-bold">حالة الاشتراك</span>
                <span class="text-[10px] px-2 py-0.5 rounded-full font-black ${isExpired ? 'bg-rose-500/20 text-rose-400' : 'bg-emerald-500/20 text-emerald-400'}">
                    ${isExpired ? '⛔ منتهي' : '✅ نشط'}
                </span>
            </div>
            <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
                <span class="text-slate-500 text-[11px] font-bold">ينتهي في</span>
                <span class="text-white text-xs font-black">${esc(s.expiryDate || 'غير محدد')}</span>
            </div>
            <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
                <span class="text-slate-500 text-[11px] font-bold">القادة</span>
                <span class="text-white text-xs font-black">${leadersCount} (الحد الأقصى ${quota.maxLeaders})</span>
            </div>
            <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
                <span class="text-slate-500 text-[11px] font-bold">الأعضاء المخصصون للقادة</span>
                <span class="text-white text-xs font-black">${(window.teamMembers || []).length} فعلياً · ${quota.allocated} مخصص (الحد الأقصى ${quota.memberPool})</span>
            </div>
                `;
        if (expiryWarn) box.insertAdjacentHTML('afterbegin', expiryWarn);
        return;
    }

    // ملف القائد التابع (بدون تغيير عن السابق)
    const memCount = (window.teamMembers || []).filter(m => m.parentKey === window.activeKey).length;
    box.innerHTML = `
        <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
            <span class="text-slate-500 text-[11px] font-bold">الاسم</span>
            <span class="text-white text-xs font-black">${esc(s.ownerName || window.myLeaderName || '—')}</span>
        </div>
        <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
            <span class="text-slate-500 text-[11px] font-bold">كود الدخول</span>
            <span class="text-white text-xs font-black" style="direction:ltr;">${/^[0-9a-f]{64}$/.test(window.activeKey || '') ? 'محفوظ مشفّراً 🔒' : esc(window.activeKey || '—')}</span>
        </div>
        <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
            <span class="text-slate-500 text-[11px] font-bold">حالة الاشتراك</span>
            <span class="text-[10px] px-2 py-0.5 rounded-full font-black ${isExpired ? 'bg-rose-500/20 text-rose-400' : 'bg-emerald-500/20 text-emerald-400'}">
                ${isExpired ? '⛔ منتهي' : '✅ نشط'}
            </span>
        </div>
        <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
            <span class="text-slate-500 text-[11px] font-bold">ينتهي في</span>
            <span class="text-white text-xs font-black">${esc(s.expiryDate || 'غير محدد')}</span>
        </div>
        <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
            <span class="text-slate-500 text-[11px] font-bold">أعضاء الفريق</span>
            <span class="text-white text-xs font-black">${memCount} / ${s.maxMembers || 5}</span>
        </div>
    `;
};






window._editingLeaderId = null;
window._editingLeaderData = null;
window._companyMemberPool = 0;

// يقرأ صلاحيات القائد وأعضائه من نافذة التعديل (دائماً ضمن سقف الشركة)
window._leaderPermsPayload = () => {
    const feats = {}, mem = {};
    document.querySelectorAll('#leaderEdit_featBox .leFeat').forEach(cb => { feats[cb.dataset.k] = cb.checked; });
    document.querySelectorAll('#leaderEdit_memFeatBox .leMemFeat').forEach(cb => { mem[cb.dataset.k] = cb.checked; });
    // ما لا تملكه الشركة لا يُمنح مطلقاً
    window.FEATURE_CATALOG.forEach(k => { if (!window.featChecked(window.myFeatures, k)) feats[k] = false; });
    window.SIDE_FEATURES.forEach(k => { if (!window.featChecked(window.myFeatures, k)) mem[k] = false; });
    return { features: feats, memberFeatures: mem };
};

window.openLeaderEditModal = async (leaderId) => {
    let s = {};
    try {
        const snap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', leaderId));
        if (snap.exists()) s = snap.data();
    } catch(e) { return window.showNotif('تعذر تحميل بيانات القائد', 'error'); }

    window._editingLeaderId = leaderId;
    window._editingLeaderData = s;

    let leaders = [];
    try {
        const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'subscribers'), where('companyId', '==', window.myCompanyId));
        const snap2 = await getDocs(q);
        leaders = snap2.docs.map(d => ({ id: d.id, ...d.data() })).filter(l => l.id !== window.activeKey);
    } catch(e) {}
    const totalPool = (await window.getCompanyQuota()).memberPool;
    const usedByOthers = leaders.filter(l => l.id !== leaderId).reduce((sum, l) => sum + (l.maxMembers || 0), 0);
    window._companyMemberPool = totalPool;

    document.getElementById('leaderEdit_remaining').textContent = `السقف الكلي للشركة: ${totalPool} — المتاح لهذا القائد الآن: ${Math.max(0, totalPool - usedByOthers)} (لرفع السقف الكلي تواصل مع الإدارة)`;
    document.getElementById('leaderEdit_usedByOthers').value = usedByOthers;
    document.getElementById('leaderEdit_name').value = s.ownerName || '';
    {
        const lab = (k, cls, on) => `<label class="flex items-center gap-1.5 text-[11px] text-slate-300 font-bold"><input type="checkbox" class="${cls}" data-k="${k}" ${on ? 'checked' : ''}> ${window.FEATURE_ICONS[k] || '⚙️'} ${window.FEATURE_LABELS[k] || k}</label>`;
        const allowed = window.FEATURE_CATALOG.filter(k => window.featChecked(window.myFeatures, k));
        document.getElementById('leaderEdit_featBox').innerHTML = allowed.map(k => lab(k, 'leFeat', window.featChecked(s.features, k))).join('');
        document.getElementById('leaderEdit_memFeatBox').innerHTML = window.SIDE_FEATURES.filter(k => allowed.includes(k)).map(k => lab(k, 'leMemFeat', window.featChecked(s.memberFeatures, k))).join('');
    }
    document.getElementById('leaderEdit_members').value = s.maxMembers || 0;
    document.getElementById('leaderEdit_code').value = leaderId;
    document.getElementById('leaderEdit_newCode').value = '';
    document.getElementById('leaderEdit_newCode').classList.add('hidden');
    document.getElementById('leaderEdit_codeResetBtn').classList.toggle('hidden', s.codeResetUsed === true);
    document.getElementById('leaderEdit_codeUsedNote').classList.toggle('hidden', s.codeResetUsed !== true);

    const modal = document.getElementById('leaderEditModal');
    if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
};

window.closeLeaderEditModal = () => {
    const modal = document.getElementById('leaderEditModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
};

window.enableLeaderCodeChange = () => {
    document.getElementById('leaderEdit_newCode').classList.remove('hidden');
};

window.saveLeaderEdit = async () => {
    const leaderId = window._editingLeaderId;
    if (!leaderId) return;
    const newName = document.getElementById('leaderEdit_name').value.trim();
    const newMembers = parseInt(document.getElementById('leaderEdit_members').value) || 0;
    const usedByOthers = parseInt(document.getElementById('leaderEdit_usedByOthers').value) || 0;
    const newCodeRaw = document.getElementById('leaderEdit_newCode').value.trim();

    if (!newName) return window.showNotif('يرجى كتابة اسم القائد', 'error');
    if (usedByOthers + newMembers > window._companyMemberPool) {
        return window.showNotif(`العدد يتجاوز سقف الشركة (المتاح الآن: ${window._companyMemberPool - usedByOthers})`, 'error');
    }
const currentCount = (window.teamMembers || []).filter(m => m.parentKey === leaderId).length;
    if (newMembers < currentCount) {
        return window.showNotif(`⛔ لا يمكن جعل الحصة أقل من عدد الأعضاء الحاليين (${currentCount}) — احذف أعضاء أولاً`, 'error');
    }


    const s = window._editingLeaderData || {};
    const wantsCodeChange = !!newCodeRaw && s.codeResetUsed !== true;

    try {
        if (wantsCodeChange) {
            const newId = 'LDR-' + newCodeRaw.replace(/^LDR-/i, '').toUpperCase();
            const existing = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', newId));
            if (existing.exists()) return window.showNotif('هذا الكود مستخدم مسبقاً، اختر كوداً آخر', 'error');

            const batch = writeBatch(db);
            batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', newId), {
                ...s, ownerName: newName, maxMembers: newMembers, codeResetUsed: true, deviceIds: [], ...window._leaderPermsPayload()
            });
            batch.delete(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', leaderId));

            const teamSnap = await getDocs(query(collection(db, 'artifacts', appId, 'public', 'data', 'team_keys'), where('parentKey', '==', leaderId)));
            teamSnap.docs.forEach(d => batch.update(d.ref, { parentKey: newId }));

            await batch.commit();
            window.showNotif('✅ تم تحديث القائد وتغيير كوده بنجاح', 'success');
        } else {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', leaderId), {
                ownerName: newName, maxMembers: newMembers, ...window._leaderPermsPayload()
            });
            window.showNotif('✅ تم تحديث بيانات القائد', 'success');
        }
        window.closeLeaderEditModal();
        window.renderMyCompanyPanel();
    } catch (e) {
        console.warn(e);
        window.showNotif('⛔ فشل الحفظ، حاول مجدداً', 'error');
    }
};





window.toggleCompanyRename = () => {
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    const wrap = document.getElementById('companyRenameWrap');
    const inp = document.getElementById('companyRename_input');
    if (!c || !wrap || !inp) return;
    const raw = (window.companiesRaw || []).find(x => x.id === c.id) || {};
    wrap.classList.toggle('hidden');
    inp.value = c.name;
    document.getElementById('companyEditPhone_input').value = raw.phone || '';
    document.getElementById('companyEditEmail_input').value = raw.email || '';
    if (!wrap.classList.contains('hidden')) inp.focus();
};

window.saveCompanyName = async () => {
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    if (!c) return;
    const newName  = document.getElementById('companyRename_input')?.value.trim() || '';
    const newPhone = document.getElementById('companyEditPhone_input')?.value.trim() || '';
    const newEmail = document.getElementById('companyEditEmail_input')?.value.trim() || '';
    if (!newName) return window.showNotif("اسم الشركة مطلوب", "error");
    if (newPhone && !/^[0-9+\-\s()]{7,20}$/.test(newPhone)) return window.showNotif("رقم الهاتف غير صالح", "error");
    if (newEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) return window.showNotif("البريد الإلكتروني غير صالح", "error");
    try {
        const batch = writeBatch(db);
        c.leaders.forEach(l => {
            batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', l.id),
                { companyName: newName, updatedAt: Date.now() });
        });
        batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'companies', c.id),
            { name: newName, phone: newPhone, email: newEmail }, { merge: true });
        await batch.commit();
        window.showNotif("تم تحديث بيانات الشركة", "success");
        window.closeCompanyDetailModal();
    } catch (e) {
        window.showNotif("فشل تحديث بيانات الشركة، تحقق من الصلاحيات", "error");
    }
};



window.toggleCompanyQuota = () => {
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    const wrap = document.getElementById('companyQuotaWrap');
    if (!c || !wrap) return;
    wrap.classList.toggle('hidden');
    if (wrap.classList.contains('hidden')) return;
    const raw = (window.companiesRaw || []).find(x => x.id === c.id) || {};
    // حساب الشركة (isLeader:false) لا يُحسب من القادة ولا من الحصة
    const fieldLeaders = c.leaders.filter(l => l.isLeader !== false);
    const allocated = fieldLeaders.reduce((s, l) => s + (parseInt(l.maxMembers) || 0), 0);
    document.getElementById('companyQuota_leaders').value = Number(raw.maxLeaders) || fieldLeaders.length;
    document.getElementById('companyQuota_pool').value = Number(raw.memberPool) || allocated;
    document.getElementById('companyQuota_codeChanges').value = Number(raw.codeChangesQuota) || 0;
    document.getElementById('companyQuota_codeUsed').value = Number(raw.codeChangesUsed) || 0;
    document.getElementById('companyQuota_usage').textContent = `المستخدم حالياً: ${fieldLeaders.length} قائد · ${allocated} عضو مخصص لهم`;
};

window.saveCompanyQuota = async () => {
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    if (!c) return;
    const maxLeaders = parseInt(document.getElementById('companyQuota_leaders').value);
    const codeChangesQuota = parseInt(document.getElementById('companyQuota_codeChanges').value) || 0;
    const codeChangesUsed = parseInt(document.getElementById('companyQuota_codeUsed').value) || 0;
    const memberPool = parseInt(document.getElementById('companyQuota_pool').value);
    if (isNaN(maxLeaders) || isNaN(memberPool) || maxLeaders < 0 || memberPool < 0) {
        return window.showNotif('أدخل أرقاماً صحيحة للسقوف', 'error');
    }
    const fieldLeaders = c.leaders.filter(l => l.isLeader !== false);
    const allocated = fieldLeaders.reduce((s, l) => s + (parseInt(l.maxMembers) || 0), 0);
    if (maxLeaders < fieldLeaders.length) {
        return window.showNotif(`⛔ لا يمكن أن يقل عن عدد القادة الحاليين (${fieldLeaders.length}) — احذف قادة أولاً`, 'error');
    }
    if (memberPool < allocated) {
        return window.showNotif(`⛔ لا يمكن أن تقل الحصة عن مجموع حصص القادة (${allocated}) — خفّض حصص القادة أولاً`, 'error');
    }
    try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'companies', c.id),
            { maxLeaders, memberPool, codeChangesQuota, codeChangesUsed, quotaUpdatedAt: Date.now() }, { merge: true });
        window.logActivity('company_quota', `تعديل سقوف شركة ${c.name}: ${maxLeaders} قائد / ${memberPool} عضو`);
        window.showNotif('✅ تم تحديث سقوف الشركة', 'success');
    } catch (e) {
        window.showNotif('⛔ فشل حفظ السقوف، تحقق من الصلاحيات', 'error');
    }
};


window.deleteCompany = () => {
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    if (!c) return;
    const leaderIds = c.leaders.map(l => l.id);
    const orphanMembers = (window.teamMembers || []).filter(m => leaderIds.includes(m.parentKey));
    window.showConfirm(
        "حذف الشركة نهائياً ⚠️",
        `سيتم حذف شركة "${c.name}" وجميع قادتها (${c.leaders.length}) وأعضاء فرقهم (${orphanMembers.length}). لا يمكن التراجع عن هذه العملية.`,
        async () => {
            try {
                const batch = writeBatch(db);
                c.leaders.forEach(l => {
                    batch.delete(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', l.id));
                });
                orphanMembers.forEach(m => {
                    batch.delete(doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', m.id));
                });
                if ((window.companiesRaw || []).some(co => co.id === c.id)) {
                    batch.delete(doc(db, 'artifacts', appId, 'public', 'data', 'companies', c.id));
                }
                await batch.commit();
                window.showNotif("تم حذف الشركة وقادتها وأعضاء فرقهم", "success");
                window.closeCompanyDetailModal();
            } catch (e) {
                window.showNotif("فشل الحذف، تحقق من الصلاحيات", "error");
            }
        }
    );
};



window.loadCompanyPayments = async (companyId) => {
    const box = document.getElementById('companyDetail_payments');
    if (!box) return;
        box.innerHTML = '<p class="cs-pay-empty">جاري التحميل...</p>';
    try {
        const c = (window._companiesIndex || {})[companyId];
        const parents = new Set((c?.leaders || []).map(l => l.parentRequest).filter(Boolean));
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'pending_requests'));
        const rows = snap.docs.map(d => ({ id: d.id, ...d.data() }))
            .filter(r => r.status === 'Approved' && (r.companyId === companyId || parents.has(r.id)))
            .sort((a, b) => (b.approvedAt || b.timestamp || 0) - (a.approvedAt || a.timestamp || 0));
        if (window._activeCompanyId !== companyId) return;
                box.innerHTML = rows.length ? rows.map(r => `
            <div class="cs-pay-row">
                <span class="cs-pay-ico">${r.type === 'renewal' ? '🔄' : '🆕'}</span>
                <span class="cs-pay-meta">${r.type === 'renewal' ? 'تجديد اشتراك' : 'اشتراك جديد'}<small>${new Date(r.approvedAt || r.timestamp || Date.now()).toLocaleDateString('ar-SA')}</small></span>
                <b class="cs-pay-amt">${Number(r.price) || 0} $</b>
            </div>`).join('') : '<p class="cs-pay-empty">لا توجد مدفوعات مسجلة</p>';
    } catch (e) {
        box.innerHTML = '<p class="cs-pay-empty bad">تعذر تحميل السجل</p>';
    }
};

window.toggleCompanyBilling = () => {
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    const wrap = document.getElementById('companyBillingWrap');
    if (!c || !wrap) return;
    wrap.classList.toggle('hidden');
    const raw = (window.companiesRaw || []).find(x => x.id === c.id) || {};
    document.getElementById('companyBilling_price').value = raw.planPrice || '';
    document.getElementById('companyBilling_expiry').value = c.leaders.map(l => l.expiryDate).filter(Boolean).sort().pop() || '';
};

window.saveCompanyBilling = async () => {
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    if (!c) return;
    const price = Number(document.getElementById('companyBilling_price')?.value) || 0;
    const exp = document.getElementById('companyBilling_expiry')?.value || '';
    try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'companies', c.id), { name: c.name, planPrice: price }, { merge: true });
        if (exp) {
            const active = new Date(exp) > new Date();
            c.leaders.forEach(l => {
                batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', l.id),
                    { expiryDate: exp, status: active ? 'active' : 'expired', updatedAt: Date.now() });
            });
        }
        await batch.commit();
        window.logActivity('company_billing', `تحديث اشتراك شركة ${c.name}: ${price}$ — حتى ${exp || 'دون تغيير'}`);
        window.showNotif('✅ تم تحديث بيانات اشتراك الشركة', 'success');
        window.closeCompanyDetailModal();
    } catch (e) {
        window.showNotif('فشل الحفظ، تحقق من الصلاحيات', 'error');
    }
};





window.openCompanyAddModal = () => {
    window.closeAllSubModals();
    ['newCompany_name', 'newCompany_phone', 'newCompany_whatsapp', 'newCompany_email'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    const modal = document.getElementById('companyAddModal');
    if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
};

window.closeCompanyAddModal = () => {
    const modal = document.getElementById('companyAddModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
};

window.saveNewCompany = async () => {
    const name = document.getElementById('newCompany_name')?.value.trim() || '';
    const phone = document.getElementById('newCompany_phone')?.value.trim() || '';
    const whatsapp = document.getElementById('newCompany_whatsapp')?.value.trim() || '';
    const email = document.getElementById('newCompany_email')?.value.trim() || '';
    if (!name) return window.showNotif("اسم الشركة مطلوب", "error");
    try {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'companies'), {
            name, phone, whatsapp, email, createdAt: Date.now()
        });
        window.showNotif("✅ تم إنشاء الشركة", "success");
        window.closeCompanyAddModal();
    } catch (e) {
        window.showNotif("فشل إنشاء الشركة، تحقق من الصلاحيات", "error");
    }
};

window.migrateLegacyLeaderToCompany = async (leaderId, companyName) => {
    try {
        const companyRef = await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'companies'), {
            name: companyName, phone: '', whatsapp: '', email: '', createdAt: Date.now()
        });
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', leaderId), {
            companyId: companyRef.id, companyName: companyName, isCompanyOwner: true, updatedAt: Date.now()
        });
        console.log('✅ تم الترحيل. معرف الشركة:', companyRef.id);
        return companyRef.id;
    } catch (e) {
        console.error('فشل الترحيل', e);
    }
};



window.setCompanyOwner = (leaderId) => {
    window.showNotif("⛔ حساب الشركة حساب إداري مستقل ولا يُسند لقائد ميداني. لتغيير كوده استخدم «تغيير الشفرة» من ملف الحساب", "error");
    return;
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    const target = c?.leaders.find(l => l.id === leaderId);
    if (!c || !target) return;
    window.showConfirm(
        "تغيير مالك الشركة 👑",
        `سيصبح "${target.ownerName}" مالك شركة "${c.name}"، وتُسحب الملكية من المالك الحالي.`,
        async () => {
            try {
                const batch = writeBatch(db);
                c.leaders.forEach(l => {
                    batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', l.id),
                        { isCompanyOwner: l.id === leaderId, updatedAt: Date.now() });
                });
                await batch.commit();
                window.showNotif("تم تغيير مالك الشركة", "success");
                window.closeCompanyDetailModal();
            } catch (e) {
                window.showNotif("فشل تغيير المالك، تحقق من الصلاحيات", "error");
            }
        }
    );
};


window.applyPackageToNewLeaderForm = () => {
    const sel = document.getElementById('new_lpackageSelect');
    const p = (window._adminAddPackagesCache || []).find(x => x.id === sel?.value);
    window.FEATURE_CATALOG.forEach(f => {
        const cb = document.getElementById('new_lfeat_' + f);
        if (cb) cb.checked = !!(p && p.features && window.featChecked(p.features, f));
    });
};

window.populateLinkCompanyDropdown = () => {
    const sel = document.getElementById('new_l_linkCompany');
    if (!sel) return;
    let options = '<option value="">-- اختر شركة --</option>';
    (window.companiesRaw || []).forEach(c => {
        options += `<option value="${esc(c.id)}">${esc(c.name)}</option>`;
    });
    sel.innerHTML = options;
    const cn = document.getElementById('new_l_companyName');
    if (cn) cn.value = '';
    window.toggleCompanyNameField();
};


window.toggleCompanyNameField = () => {
    const linked = document.getElementById('new_l_linkCompany')?.value || '';
    document.getElementById('newCompanyNameWrap')?.classList.toggle('hidden', !!linked);
};

window.addNewSub = async () => {
    const n = document.getElementById('new_ln').value, 
          plainKey = document.getElementById('new_lk').value, 
          ex = document.getElementById('new_lexp').value;

    if(!n || !plainKey) return window.showNotif("بيانات ناقصة", "error");

    const sel = document.getElementById('new_lmax');
    const members = sel.value === 'custom'
        ? (parseInt(document.getElementById('new_lmax_custom')?.value) || 5)
        : (parseInt(sel.value) || 5);

    const payStatus = document.getElementById('new_lpaystatus')?.value || 'paid';
    const payMethod = document.getElementById('new_lpaymethod')?.value || '-';
    const price = calcPrice(members, 1);

    try {
        const hashedKey = await hashInput(plainKey, MASTER_SALT);
        const maskedKey = plainKey.substring(0, 4) + "***" + plainKey.slice(-2);

        const features = {};
        window.FEATURE_CATALOG.forEach(f => { features[f] = document.getElementById('new_lfeat_' + f)?.checked || false; });

        const linkedCompanyId = document.getElementById('new_l_linkCompany')?.value || '';
        const linkedCompany = linkedCompanyId ? ((window.companiesRaw || []).find(c => c.id === linkedCompanyId) || (window._companiesIndex || {})[linkedCompanyId] || null) : null;
        const isFirstLeaderInCompany = linkedCompanyId ? !(window.subscribers || []).some(s => s.companyId === linkedCompanyId) : true;
        const isCompanyAccount = (document.getElementById('new_l_accountType')?.value || 'leader') === 'company';
        if (isCompanyAccount && linkedCompanyId && (window.subscribers || []).some(s => s.companyId === linkedCompanyId && s.isCompanyOwner === true)) {
            return window.showNotif("⛔ هذه الشركة لديها حساب مالك بالفعل", "error");
        }

        const companyNameInput = document.getElementById('new_l_companyName')?.value.trim() || '';
        const companyExpiry = linkedCompanyId
            ? ((window._companiesIndex || {})[linkedCompanyId]?.leaders || []).map(l => l.expiryDate).filter(Boolean).sort().pop() || ''
            : '';
                const _nsId = linkedCompanyId || ('NS-' + window.genAccessCode().slice(0, 8));
        const _accessCode = await window.ensureCompanyAccess(_nsId, linkedCompany ? linkedCompany.name : (companyNameInput || n));
        const _hk = await window.nsDocId(_nsId, plainKey);
        const ref = doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', _hk);
        if ((await getDoc(ref)).exists()) return window.showNotif("⛔ كود القائد مستخدم مسبقاً، ولّد كوداً جديداً", "error");
        await setDoc(ref, { 
            ownerName: n, 
            subKey: maskedKey, 
               secretKey: plainKey,
            nsId: _nsId, 
            isEncrypted: true, 
            isPaid: payStatus === 'paid' || payStatus === 'comp',
            paymentStatus: payStatus,
            paymentMethod: payMethod,
            pricePaid: price,
            status: 'active',
             expiryDate: (companyExpiry && new Date(companyExpiry) > new Date()) ? companyExpiry : ex, 
            maxMembers: isCompanyAccount ? 0 : members, 
            features: features,
            companyId: linkedCompanyId || _hk,
            companyName: linkedCompany ? linkedCompany.name : (companyNameInput || n),
            isCompanyOwner: isCompanyAccount ? true : isFirstLeaderInCompany,
            isLeader: !isCompanyAccount,
            ...(isCompanyAccount ? { totpSecret: (window._newTotp = generateRandomTOTPSecret()) } : {}),
            updatedAt: Date.now() 
        }, { merge: true });

        // تسجيل العملية في السجل المالي
        window.logActivity('subscription_payment', `اعتماد قائد جديد: ${n} — ${members} أعضاء — ${price}$ (${payMethod}) — الحالة: ${payStatus}`);

        window.showNotif("تم تشفير وحفظ بيانات القائد سحابياً", "success");
        window.showKeyAlert(`✅ تم إنشاء كود القائد: ${n}`, (isCompanyAccount ? (plainKey + '   |   مفتاح المصادقة: ' + window._newTotp) : plainKey) + '   |   رمز الشركة: ' + _accessCode);

        ['new_ln', 'new_lk', 'new_lexp', 'new_lmax_custom'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
        if(document.getElementById('new_lmax')) document.getElementById('new_lmax').value = '5';
        document.getElementById('customMembersSubRow')?.classList.add('hidden');
        window.updateSubPriceLive?.();

        const addBtn = document.getElementById('addSubBtn');
        const updateBtn = document.getElementById('updateSubBtn');
        if (addBtn) addBtn.classList.remove('hidden');
        if (updateBtn) updateBtn.classList.add('hidden');

        window.closeSubFormModal();

    } catch (err) { 
        window.showNotif("فشل في المزامنة السحابية", "error"); 
    }
};







window.resetDevice = (type, key) => {
    // قاصر على المدير فقط — الدعم والصيانة (الإدارة)
    if (window.userRole !== 'master') {
        window.requestDeviceReset(type, key);
        return;
    }

    const label = type === 'sub' ? 'القائد (سيُسمح له بجهازين جديدين)' : 'العضو (سيُسمح له بجهاز واحد جديد)';

    window.showConfirm(
        "تصفير بصمة الجهاز",
        `هل تريد تصفير كل الأجهزة المسجلة لهذا ${label}؟ سيُطلب منه تسجيل الدخول من جديد على الأجهزة المطلوبة.`,
        async () => {
            const path = type === 'sub' ? 'subscribers' : 'team_keys';
            try {
                await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', path, key), {
                    deviceId: null,
                    deviceIds: []
                });
                window.logActivity('device_reset', `تصفير بصمة جهاز ${label} — المعرّف: ${key}`);
                window.showNotif("تم تصفير الجهاز بنجاح", "success");
            } catch(e) { window.showNotif("خطأ في الاتصال بالسحابة", "error"); }
        }
    );
};





// طلب تصفير بصمة جهاز → يُرسل للإدارة للموافقة
window.requestDeviceReset = (type, key) => {
    let targetName = '';
    if (type === 'member') targetName = ((window.teamMembers || []).find(x => x.id === key) || {}).memberName || '';
    else targetName = ((window._teamScopeLeaders || window.subscribers || []).find(x => x.id === key) || {}).ownerName || '';
    window.showConfirm(
        "طلب تصفير الجهاز",
        `سيُرسل طلب تصفير بصمة جهاز "${targetName || 'المستخدم'}" إلى الإدارة للموافقة. متابعة؟`,
        async () => {
            try {
                await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', 'DRS-' + Date.now()), {
                    name: 'طلب تصفير جهاز: ' + (targetName || key),
                    type: 'device_reset',
                    targetType: type,
                    targetKey: key,
                    targetName: targetName,
                    requesterKey: window.activeKey,
                    requesterName: window.myLeaderName || '',
                    companyId: window.myCompanyId || '',
                    companyName: window.myCompanyName || '',
                    status: 'Pending Payment Verification',
                    timestamp: Date.now()
                });
                window.logActivity('device_reset_request', `طلب تصفير جهاز: ${targetName || key}`);
                window.showNotif('✅ تم إرسال طلب التصفير للإدارة', 'success');
            } catch (e) { window.showNotif('❌ فشل إرسال الطلب', 'error'); }
        }
    );
};

// اعتماد التصفير (المدير فقط)
window.approveDeviceReset = (reqId, type, key) => {
    if (window.userRole !== 'master') return;
    window.showConfirm("اعتماد تصفير الجهاز", "تصفير كل الأجهزة المسجلة لهذا الحساب؟", async () => {
        try {
            const path = type === 'sub' ? 'subscribers' : 'team_keys';
            const batch = writeBatch(db);
            batch.update(doc(db, 'artifacts', appId, 'public', 'data', path, key), { deviceId: null, deviceIds: [] });
            batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId), { status: 'DeviceResetDone', approvedAt: Date.now() });
            await batch.commit();
            window.logActivity('device_reset', `اعتماد تصفير جهاز — المعرّف: ${key}`);
            window.showNotif("✅ تم تصفير الجهاز", "success");
            window.loadPendingRequests();
        } catch (e) { window.showNotif("❌ فشل التصفير (قد يكون الحساب محذوفاً)", "error"); }
    });
};

// مفتاح Google Authenticator لحساب الشركة (للمدير فقط)
window.showCompanyTotp = async (docId) => {
    if (window.userRole !== 'master') return;
    try {
        const ref = doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', docId);
        const snap = await getDoc(ref);
        if (!snap.exists()) return window.showNotif('⛔ الحساب غير موجود', 'error');
        let secret = snap.data().totpSecret;
        if (!secret) {
            secret = generateRandomTOTPSecret();
            await updateDoc(ref, { totpSecret: secret });
            window.logActivity('company_totp', 'توليد مفتاح مصادقة لحساب شركة');
        }
        window.showKeyAlert('🔑 مفتاح Google Authenticator — ' + (snap.data().ownerName || ''), secret);
    } catch (e) { window.showNotif('❌ تعذر جلب مفتاح المصادقة', 'error'); }
};

window.regenCompanyTotp = (docId) => {
    if (window.userRole !== 'master') return;
    window.showConfirm('مفتاح مصادقة جديد', 'سيتوقف المفتاح القديم فوراً، وعلى الشركة إضافة المفتاح الجديد إلى التطبيق. متابعة؟', async () => {
        try {
            const secret = generateRandomTOTPSecret();
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', docId), { totpSecret: secret });
            window.logActivity('company_totp', 'إعادة توليد مفتاح مصادقة لحساب شركة');
            window.showKeyAlert('🔑 المفتاح الجديد', secret);
        } catch (e) { window.showNotif('❌ فشل التوليد', 'error'); }
    });
};

window.deleteEntry = (type, key) => {
    if (type === 'sub') {
        const s = (window.subscribers || []).find(x => x.id === key);
        const others = s ? (window.subscribers || []).filter(x => (x.companyId || x.id) === (s.companyId || s.id) && x.id !== key) : [];
        if (s && s.isCompanyOwner === true && others.length > 0) {
            return window.showNotif("👑 هذا حساب الشركة: احذف قادته أولاً أو احذف الشركة كاملة", "error");
        }
    }
    window.showConfirm(
        "حذف نهائي ⚠️",
        "هذه العملية لا يمكن التراجع عنها. هل أنت متأكد من الحذف النهائي؟",
        async () => {
            const path = type === 'sub' ? 'subscribers' : 'team_keys';
            try {
                if (type === 'sub') {
                    const orphanMembers = (window.teamMembers || []).filter(m => m.parentKey === key);
                    const batch = writeBatch(db);
                    batch.delete(doc(db, 'artifacts', appId, 'public', 'data', path, key));
                    orphanMembers.forEach(m => batch.delete(doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', m.id)));
                    await batch.commit();
                } else {
                    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', path, key));
                }
                window.showNotif("تم الحذف من السحابة بنجاح", "success");
            } catch(e) { window.showNotif("فشل الحذف، تحقق من الصلاحيات", "error"); }
        }
    );
};





// دالة مسح السجل الذكية (للمدير والقائد)
window.clearAllReports = () => {
    const title = window.userRole === 'master' ? "تصفير الرادار الكامل" : "مسح بلاغات الفريق";
    const msg = window.userRole === 'master'
        ? "سيتم حذف كافة البلاغات من المنظومة بالكامل. لا يمكن التراجع عن هذه العملية."
        : "سيتم مسح جميع بلاغات فريقك فقط. هل أنت متأكد؟";

    window.showConfirm(title, msg, async () => {

    try {
        const reportsRef = collection(db, 'artifacts', appId, 'public', 'data', 'reports');
        let q;

        if (window.userRole === 'master') {
            q = query(reportsRef);
        } else {
            // القائد يمسح فقط بلاغات فريقه بناءً على الرمز النشط
            q = query(reportsRef, where("parentKey", "==", window.activeKey));
        }

        const querySnapshot = await getDocs(q);
        if (querySnapshot.empty) return window.showNotif("السجل فارغ بالفعل", "info");

        const batch = writeBatch(db);
        querySnapshot.forEach((doc) => batch.delete(doc.ref));
        
        await batch.commit();
        window.showNotif("تم تنظيف السجل بنجاح", "success");
} catch(e) {
            window.showNotif("فشل مسح السجل، تحقق من الصلاحيات", "error");
        }
    });
};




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

// ===== أدوات التحكم بالخريطة =====
window.mapLocateMe = () => {
    if (!window.map) return;
    navigator.geolocation.getCurrentPosition(pos => {
        window.map.setView([pos.coords.latitude, pos.coords.longitude], 16);
        L.marker([pos.coords.latitude, pos.coords.longitude])
            .addTo(window.map)
            .bindPopup('📍 موقعك الحالي').openPopup();
    }, () => window.showNotif("تعذّر تحديد موقعك", "error"));
};

window.mapShowAll = () => {
    if (!window.map || !window._mapMarkers?.length) return;
    const group = L.featureGroup(window._mapMarkers);
    window.map.fitBounds(group.getBounds().pad(0.2));
};

window.mapShowReports = async () => {
    if (!window.map) return;
    try {
        const emergencyColl = collection(db, 'artifacts', appId, 'public', 'data', 'emergency_reports');
        const emergencyQ = (window.userRole === 'leader')
            ? query(emergencyColl, where('parentKey', '==', window.activeKey))
            : emergencyColl;
        let snap;
        if (window.userRole === 'leader' && window.isCompanyOwner === true && window.getMyScopeKeys) {
            // مالك الشركة: بلاغات كل قادة شركته (مقسّمة كل 30 مفتاحاً بسبب حد الاستعلام)
            const keys = (await window.getMyScopeKeys()) || [window.activeKey];
            const parts = [];
            for (let i = 0; i < keys.length; i += 30) {
                for (const _k of keys.slice(i, i + 30)) parts.push(await getDocs(query(emergencyColl, where('parentKey', '==', _k))));
            }
            snap = { forEach: (fn) => parts.forEach(p => p.forEach(fn)) };
        } else {
            snap = await getDocs(emergencyQ);
        }
        snap.forEach(doc => {
            const d = doc.data();
            if (d.location?.lat) {
                L.marker([d.location.lat, d.location.lng], {
                    icon: L.divIcon({
                        className: '',
                        html: '<div style="background:#dc2626;width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:16px;border:2px solid white;box-shadow:0 2px 8px rgba(0,0,0,0.5);">🚨</div>',
                        iconSize: [32, 32]
                    })
                }).addTo(window.map)
                  .bindPopup(`<b>${esc(d.memberName)}</b><br>${esc(d.material)}<br>${new Date(d.timestamp).toLocaleString('ar-SA')}`);
            }
        });
        window.showNotif("✅ تم تحميل مواقع البلاغات", "success");
    } catch(e) { window.showNotif("فشل تحميل البلاغات", "error"); }
};

window._mapSatellite = false;
window.toggleMapLayer = () => {
    if (!window.map || !window._darkLayer || !window._satLayer) return;
    window._mapSatellite = !window._mapSatellite;
    if (window._mapSatellite) {
        window.map.removeLayer(window._darkLayer);
        window._satLayer.addTo(window.map);
        window.showNotif("🛰️ وضع القمر الصناعي", "success");
    } else {
        window.map.removeLayer(window._satLayer);
        window._darkLayer.addTo(window.map);
        window.showNotif("🗺️ الخريطة الداكنة", "success");
    }
};


window.initMap = () => { 
    if (map) map.remove(); 
    const el = document.getElementById('mapArea'); 
    if(!el) return; 

    // الطبقة الأساسية (Dark Mode)
    window._darkLayer = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png');
    const darkLayer = window._darkLayer;
    
    // طبقة الأقمار الصناعية المتطورة
window._satLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: 'Esri World Imagery'
    });
    const satelliteLayer = window._satLayer;

    map = L.map('mapArea', {
        center: [24.7136, 46.6753],
        zoom: 5,
        layers: [satelliteLayer] // البدء بالأقمار الصناعية
    });

    const baseMaps = {
        "رادار تكتيكي (Dark)": darkLayer,
        "قمر صناعي (Satellite)": satelliteLayer
    };

    L.control.layers(baseMaps).addTo(map);
    window.map = map; window._mapCentered = false; setTimeout(() => map.invalidateSize(), 250);
    window.refreshMapMarkers();
};

        



// --- محرك الرادار التكتيكي (رسم البلاغات على الخريطة) ---
window.markersLayer = null; // طبقة التحكم بالعلامات

window.refreshMapMarkers = () => {
    setTimeout(() => { if (window.refreshPositionMarkers) window.refreshPositionMarkers(); }, 0);
const myReports = window.userRole === 'master'
        ? window.allReports
        : window.allReports.filter(r => (window._myScopeKeys || [window.activeKey]).includes(r.parentKey));
    const reportsToShow = myReports;

    if (window.markersLayer) {
        map.removeLayer(window.markersLayer);
    }

    if (!map) return; // الخريطة لم تفتح بعد
    
    // تنظيف العلامات القديمة إذا وجدت
    if (window.markersLayer) {
        map.removeLayer(window.markersLayer);
    }
    window.markersLayer = L.layerGroup();
    
    if (window.allReports && window.allReports.length > 0) {
        reportsToShow.forEach(r => {
     if (r.coords && r.coords.lat && r.coords.lng && !(r.status === 'ended' && Date.now() - (r.timestamp || 0) > 86400000)) {
                // تحديد لون النقطة حسب الخطورة
                const markerColor = r.priority === 'high' ? '#e11d48' : '#06b6d4'; // أحمر أو سيان
                
                // تصميم أيقونة تكتيكية نابضة
                const icon = L.divIcon({
                    className: 'custom-radar-icon',
                    html: `<div style="background-color: ${markerColor}; width: 18px; height: 18px; border-radius: 50%; border: 3px solid white; box-shadow: 0 0 15px ${markerColor}; animation: pulse 1.5s infinite;"></div>`,
                    iconSize: [18, 18],
                    iconAnchor: [9, 9]
                });
                
                // إضافة العلامة مع نافذة معلومات
                const marker = L.marker([r.coords.lat, r.coords.lng], {icon: icon})
                    .bindPopup(`
                        <div class="text-right font-tajawal" dir="rtl">
                            <strong style="color:${markerColor}; font-size: 16px;">${esc(r.materialName)} (UN ${esc(r.un)})</strong><br>
                            <b>المصدر:</b> ${esc(r.memberName)}<br>
                            <b>الوقت:</b> ${new Date(r.timestamp).toLocaleTimeString('ar-SA')}<br>
                            <span style="font-size: 11px; color: gray;">الحالة: ${r.priority === 'high' ? 'عاجل ⚠️' : 'نشط 📡'}</span>
                        </div>
                    `);
                window.markersLayer.addLayer(marker);
            }
        });
        
window.markersLayer.addTo(map);

        // رسم دائرة العزل حول آخر بلاغ عاجل
        if (window.isolationCircle) {
            map.removeLayer(window.isolationCircle);
            window.isolationCircle = null;
        }
        if (window.evacuationCircle) {
            map.removeLayer(window.evacuationCircle);
            window.evacuationCircle = null;
        }

        const latestHigh = window.allReports.find(r => r.priority === 'high' && r.coords);
        if (latestHigh && latestHigh.coords) {
            const lat = latestHigh.coords.lat;
            const lng = latestHigh.coords.lng;

            // جلب مسافات العزل من المادة النشطة إن وجدت
            const isoMeters = window.activeMaterial
                ? (() => {
                    const raw = window.activeMaterial.isolation?.initial;
                    if (!raw) return 300;
                    const part = window.leakSize === 'small'
                        ? String(raw).split('/')[0]
                        : String(raw).split('/')[1] || String(raw).split('/')[0];
                    const v = parseFloat(String(part).match(/\d+(\.\d+)?/)?.[0] || 300);
                    return String(part).includes('كم') ? v * 1000 : v;
                })()
                : 300;

            const evacMeters = window.activeMaterial
                ? (() => {
                    const raw = window.activeMaterial.isolation?.day;
                    if (!raw) return 1000;
                    const part = window.leakSize === 'small'
                        ? String(raw).split('/')[0]
                        : String(raw).split('/')[1] || String(raw).split('/')[0];
                    const v = parseFloat(String(part).match(/\d+(\.\d+)?/)?.[0] || 1000);
                    return String(part).includes('كم') ? v * 1000 : v;
                })()
                : 1000;

            // دائرة العزل الأولي (حمراء)
            window.isolationCircle = L.circle([lat, lng], {
                radius: isoMeters,
                color: '#ef4444',
                fillColor: '#ef4444',
                fillOpacity: 0.12,
                weight: 2,
                dashArray: '6, 6'
            }).addTo(map).bindPopup(`
                <div dir="rtl" style="text-align:right; font-weight:bold; color:#ef4444;">
                    🔴 منطقة العزل الأولي<br>
                    <span style="color:#334155; font-size:13px;">نطاق: ${isoMeters} متر</span>
                </div>
            `);

            // دائرة الإخلاء (برتقالية)
            window.evacuationCircle = L.circle([lat, lng], {
                radius: evacMeters,
                color: '#f97316',
                fillColor: '#f97316',
                fillOpacity: 0.06,
                weight: 2,
                dashArray: '10, 5'
            }).addTo(map).bindPopup(`
                <div dir="rtl" style="text-align:right; font-weight:bold; color:#f97316;">
                    🟠 منطقة الإخلاء الوقائي<br>
                    <span style="color:#334155; font-size:13px;">نطاق: ${(evacMeters/1000).toFixed(1)} كم</span>
                </div>
            `);

            if (!window._mapCentered) { map.setView([lat, lng], 13); window._mapCentered = true; }
        } else {
            // تركيز على آخر بلاغ عادي
            const latest = window.allReports[0];
            if (latest && latest.coords) {
                if (!window._mapCentered) { map.setView([latest.coords.lat, latest.coords.lng], 14); window._mapCentered = true; }
            }
        }
    }
};







window.genAutoKey = (t) => { const c = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let k = ""; for (let i = 0; i < 7; i++) k += c.charAt(Math.floor(Math.random() * c.length)); document.getElementById(t).value = (t === 'new_lk' ? 'LDR-' : 'MEM-') + k; };
        
        window.exportRegistryBackup = async () => { const b = new Blob([JSON.stringify({ registry: window.appData, subscribers: window.subscribers, timestamp: Date.now() }, null, 2)], { type: "application/json" }); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `ERG_BACKUP.json`; a.click(); };
        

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


// ===== تصدير PDF للمادة (alias) =====
window.exportMaterialPDF = async () => {
    if (!window.checkFeatureAccess('pdfExport')) return;
    await window.exportPDF();
};

// محرك تصدير التقارير التكتيكية المطور (الخطوة الأولى)
window.exportPDF = async () => {
    const m = window.activeMaterial;
    if (!m) return window.showNotif("يرجى اختيار مادة أولاً", "error");

    window.showNotif("جاري تجهيز التقرير التكتيكي الاحترافي...", "info");

    // لقطة المحاكي
    const canvas = document.getElementById('plumeCanvas');
    const plumeImage = canvas ? canvas.toDataURL('image/png') : null;

    // بناء قوائم البيانات
    const buildList = (data) => {
        const pts = Array.isArray(data) ? data : (typeof data === 'string' ? data.split('\n') : []);
        return pts.filter(Boolean).map(t => `
            <tr>
                <td style="padding:8px 14px; border-bottom:1px solid #1e293b; color:#cbd5e1; font-size:13px; line-height:1.6;">
                    <span style="color:#3b82f6; margin-left:8px;">●</span> ${t.trim()}
                </td>
            </tr>
        `).join('') || `<tr><td style="padding:8px 14px; color:#475569; font-size:12px;">لا توجد بيانات مسجلة.</td></tr>`;
    };

    const now = new Date();
    const dateStr = now.toLocaleDateString('ar-SA', { year:'numeric', month:'long', day:'numeric' });
    const timeStr = now.toLocaleTimeString('ar-SA');
    const reportId = 'RPT-' + Date.now().toString(36).toUpperCase();

    const reportContent = document.createElement('div');
    reportContent.style.cssText = `
        font-family: 'Segoe UI', Arial, sans-serif;
        direction: rtl;
        text-align: right;
        background: #0f172a;
        color: #f8fafc;
        padding: 0;
        width: 210mm;
    `;

    reportContent.innerHTML = `

        <!-- الترويسة -->
        <div style="background: linear-gradient(135deg, #1e3a5f 0%, #0f172a 100%);
                    padding: 32px 40px 24px;
                    border-bottom: 4px solid #3b82f6;
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;">
            <div>
                <div style="font-size: 11px; color:#60a5fa; letter-spacing:4px; text-transform:uppercase; margin-bottom:6px;">
                    ERG SYSTEM — Emergency Response System
                </div>
                <h1 style="font-size:28px; font-weight:900; color:#fff; margin:0 0 4px; letter-spacing:-0.5px;">
                    تقرير الاستجابة الطارئة
                </h1>
                <div style="font-size:12px; color:#94a3b8;">
                    Hazardous Material Incident Report
                </div>
            </div>
            <div style="text-align:left;">
                <div style="background:#1e293b; border:1px solid #334155; border-radius:12px; padding:12px 16px;">
                    <div style="font-size:9px; color:#64748b; letter-spacing:2px; text-transform:uppercase;">Report ID</div>
                    <div style="font-size:14px; font-weight:900; color:#3b82f6; font-family:monospace;">${reportId}</div>
                    <div style="font-size:10px; color:#94a3b8; margin-top:4px;">${dateStr}</div>
                    <div style="font-size:10px; color:#94a3b8;">${timeStr}</div>
                </div>
            </div>
        </div>

        <!-- بطاقة هوية المادة -->
        <div style="padding: 28px 40px; background:#0f172a; border-bottom:1px solid #1e293b;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:20px;">
                <div style="flex:1;">
                    <div style="font-size:11px; color:#ef4444; letter-spacing:3px; text-transform:uppercase; margin-bottom:8px;">
                        ● HAZARDOUS MATERIAL IDENTIFIED
                    </div>
                    <div style="font-size:36px; font-weight:900; color:#fff; line-height:1.1; margin-bottom:8px;">
                        ${esc(m.name || m.Name)}
                    </div>
                    <div style="font-size:16px; color:#60a5fa; font-family:monospace; letter-spacing:2px;">
                        ${(m.formula || '--').replace(/(\d+)/g, '<sub>$1</sub>')}
                    </div>
                    <div style="display:flex; gap:12px; margin-top:14px; flex-wrap:wrap;">
                        <span style="background:#1e293b; border:1px solid #334155; border-radius:8px;
                                     padding:4px 12px; font-size:11px; color:#94a3b8; font-family:monospace;">
                            Class: ${m.class || '--'}
                        </span>
                        <span style="background:#1e293b; border:1px solid #334155; border-radius:8px;
                                     padding:4px 12px; font-size:11px; color:#94a3b8; font-family:monospace;">
                            Guide: ${m.guide || m.Guide || '--'}
                        </span>
                        <span style="background:#ef4444; border-radius:8px;
                                     padding:4px 12px; font-size:11px; color:#fff; font-weight:900; font-family:monospace;">
                            UN ${m.un || m.UN}
                        </span>
                    </div>
                </div>
                <div style="text-align:center; background:#1e293b; border:1px solid #334155;
                            border-radius:16px; padding:20px 28px; min-width:140px;">
                    <div style="font-size:10px; color:#ef4444; letter-spacing:2px; text-transform:uppercase; margin-bottom:8px;">UN Number</div>
                    <div style="font-size:56px; font-weight:900; color:#fff; font-family:monospace; line-height:1;">
                        ${m.un || m.UN}
                    </div>
                </div>
            </div>
        </div>

        <!-- مسافات العزل -->
        <div style="padding: 24px 40px; background:#0a0f1d; border-bottom:1px solid #1e293b;">
            <div style="font-size:11px; color:#f59e0b; letter-spacing:3px; text-transform:uppercase; margin-bottom:14px;">
                ● ISOLATION & PROTECTIVE ACTION DISTANCES
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px;">
                <div style="background:#1e293b; border:1px solid #334155; border-top:3px solid #ef4444;
                            border-radius:12px; padding:16px; text-align:center;">
                    <div style="font-size:10px; color:#94a3b8; text-transform:uppercase; letter-spacing:1px; margin-bottom:6px;">العزل الأولي</div>
                    <div style="font-size:28px; font-weight:900; color:#ef4444;">${getIsoValue(m.isolation?.initial)}</div>
                    <div style="font-size:9px; color:#64748b; margin-top:4px;">Initial Isolation</div>
                </div>
                <div style="background:#1e293b; border:1px solid #334155; border-top:3px solid #f97316;
                            border-radius:12px; padding:16px; text-align:center;">
                    <div style="font-size:10px; color:#94a3b8; text-transform:uppercase; letter-spacing:1px; margin-bottom:6px;">الحماية النهارية</div>
                    <div style="font-size:28px; font-weight:900; color:#f97316;">${getIsoValue(m.isolation?.day)}</div>
                    <div style="font-size:9px; color:#64748b; margin-top:4px;">Protective Action Day</div>
                </div>
                <div style="background:#1e293b; border:1px solid #334155; border-top:3px solid #818cf8;
                            border-radius:12px; padding:16px; text-align:center;">
                    <div style="font-size:10px; color:#94a3b8; text-transform:uppercase; letter-spacing:1px; margin-bottom:6px;">الحماية الليلية</div>
                    <div style="font-size:28px; font-weight:900; color:#818cf8;">${getIsoValue(m.isolation?.night)}</div>
                    <div style="font-size:9px; color:#64748b; margin-top:4px;">Protective Action Night</div>
                </div>
            </div>
        </div>

        <!-- الجدول الرئيسي -->
        <div style="padding: 24px 40px; background:#0f172a; border-bottom:1px solid #1e293b;">

            <!-- مادة الإطفاء + PPE -->
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-bottom:20px;">
                <div style="background:#1e293b; border-radius:12px; overflow:hidden;">
                    <div style="background:#7c3aed; padding:10px 16px;">
                        <div style="font-size:10px; color:#ddd6fe; letter-spacing:2px; text-transform:uppercase; font-weight:700;">
                            🧯 مادة الإطفاء
                        </div>
                    </div>
                    <div style="padding:14px 16px; font-size:13px; color:#cbd5e1; line-height:1.6;">
                        ${m.extinguishingAgent || 'راجع الدليل'}
                    </div>
                </div>
                <div style="background:#1e293b; border-radius:12px; overflow:hidden;">
                    <div style="background:#065f46; padding:10px 16px;">
                        <div style="font-size:10px; color:#6ee7b7; letter-spacing:2px; text-transform:uppercase; font-weight:700;">
                            🛡️ معدات الوقاية PPE
                        </div>
                    </div>
                    <div style="padding:14px 16px; font-size:13px; color:#cbd5e1; line-height:1.6;">
                        ${m.ppe || 'وقاية كاملة'}
                    </div>
                </div>
            </div>

            <!-- المخاطر -->
            <div style="background:#1e293b; border-radius:12px; overflow:hidden; margin-bottom:14px;">
                <div style="background:#7f1d1d; padding:10px 16px;">
                    <div style="font-size:10px; color:#fca5a5; letter-spacing:2px; text-transform:uppercase; font-weight:700;">
                        ☠️ المخاطر الصحية والجسدية — Health Hazards
                    </div>
                </div>
                <table style="width:100%; border-collapse:collapse;">
                    ${buildList(m.hazards)}
                </table>
            </div>

            <!-- الحريق -->
            <div style="background:#1e293b; border-radius:12px; overflow:hidden; margin-bottom:14px;">
                <div style="background:#78350f; padding:10px 16px;">
                    <div style="font-size:10px; color:#fcd34d; letter-spacing:2px; text-transform:uppercase; font-weight:700;">
                        🔥 إجراءات مكافحة الحريق — Fire Response
                    </div>
                </div>
                <table style="width:100%; border-collapse:collapse;">
                    ${buildList(m.fire)}
                </table>
            </div>

            <!-- الانسكاب -->
            <div style="background:#1e293b; border-radius:12px; overflow:hidden; margin-bottom:14px;">
                <div style="background:#1e3a5f; padding:10px 16px;">
                    <div style="font-size:10px; color:#93c5fd; letter-spacing:2px; text-transform:uppercase; font-weight:700;">
                        💧 التعامل مع الانسكاب — Spill Response
                    </div>
                </div>
                <table style="width:100%; border-collapse:collapse;">
                    ${buildList(m.spill)}
                </table>
            </div>

        </div>

        <!-- صورة المحاكي -->
        ${plumeImage ? `
        <div style="padding: 24px 40px; background:#000; border-bottom:1px solid #1e293b;">
            <div style="font-size:11px; color:#00d1ff; letter-spacing:3px; text-transform:uppercase; margin-bottom:14px;">
                ● PLUME DISPERSION SIMULATION — محاكاة انتشار السحابة
            </div>
            <img src="${plumeImage}" alt="محاكاة انتشار السحابة الكيميائية" style="width:100%; border-radius:12px;
                 border:1px solid #334155; display:block;"/>
            <div style="display:flex; justify-content:space-between; margin-top:8px;">
                <span style="font-size:10px; color:#475569; font-family:monospace;">
                    Wind: ${window.windSpeed || '--'} km/h @ ${window.windDirection || '--'}°
                </span>
                <span style="font-size:10px; color:#475569; font-family:monospace;">
                    Temp: ${window.ambientTemp || '--'}°C
                </span>
                <span style="font-size:10px; color:#475569; font-family:monospace;">
                    Leak: ${window.leakSize === 'small' ? 'Small' : 'Large'}
                </span>
            </div>
        </div>` : ''}

        <!-- التذييل -->
        <div style="padding: 20px 40px;
                    background: linear-gradient(135deg, #0a0f1d 0%, #0f172a 100%);
                    border-top: 2px solid #1e293b;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;">
            <div style="font-size:10px; color:#334155; font-family:monospace;">
                ERG SYSTEM v2.0 — CLASSIFIED OPERATIONAL DOCUMENT
            </div>
            <div style="font-size:10px; color:#334155; font-family:monospace;">
                ${reportId} — ${dateStr}
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
                <div style="width:8px; height:8px; background:#22c55e; border-radius:50%;"></div>
                <span style="font-size:10px; color:#22c55e; font-family:monospace; font-weight:700;">VERIFIED</span>
            </div>
        </div>

    `;

    window.showNotif("📄 جاري تجهيز نافذة الطباعة...", "success");

    const printWin = window.open('', '_blank');
    if (!printWin) {
        window.showNotif("يرجى السماح بالنوافذ المنبثقة (Popups) لهذا الموقع من إعدادات المتصفح", "error");
        return;
    }
    printWin.document.open();
    printWin.document.write(`
        <!DOCTYPE html>
        <html dir="rtl" lang="ar">
        <head>
            <meta charset="UTF-8">
            <title>ERG_RPT_UN${m.un || m.UN}</title>
            <style>
                @page { size: A4; margin: 0; }
                * { -webkit-print-color-adjust: exact; print-color-adjust: exact; box-sizing: border-box; }
                body { margin: 0; }
            </style>
        </head>
        <body>${reportContent.outerHTML}</body>
        </html>
    `);
    printWin.document.close();
    printWin.onload = () => {
        setTimeout(() => {
            printWin.focus();
            printWin.print();
        }, 300);
    };
};

// ===== تقرير الحادث الكامل PDF =====
window.exportFullIncidentPDF = async () => {
    const m = window.currentMaterial;
    if (!m) { window.showNotif("افتح مادة أولاً ثم صدّر التقرير", "error"); return; }

    const now = new Date();
    const dateStr = now.toLocaleDateString('ar-SA', { year:'numeric', month:'long', day:'numeric' });
    const timeStr = now.toLocaleTimeString('ar-SA');
    const reportId = `INC-${Date.now()}`;
    const teamName = window.myLeaderName || window.myMemberName || 'فريق الدفاع المدني';

    const content = document.createElement('div');
    content.style.cssText = 'direction:rtl; font-family:Arial,sans-serif; background:#fff; padding:40px; color:#1a1a1a;';
    content.innerHTML = `
        <div style="border-bottom:3px solid #dc2626; padding-bottom:20px; margin-bottom:30px; display:flex; justify-content:space-between; align-items:center;">
            <div>
                <h1 style="font-size:22px; font-weight:900; color:#dc2626; margin:0;">🚨 تقرير حادث ميداني</h1>
                <p style="font-size:12px; color:#666; margin:4px 0;">الدفاع المدني</p>
                <p style="font-size:11px; color:#999;">رقم التقرير: ${reportId}</p>
            </div>
            <div style="text-align:left;">
                <p style="font-size:12px; font-weight:700;">${dateStr}</p>
                <p style="font-size:12px; color:#666;">${timeStr}</p>
            </div>
        </div>

        <table style="width:100%; border-collapse:collapse; margin-bottom:25px;">
            <tr style="background:#dc2626; color:white;">
                <th colspan="2" style="padding:10px; text-align:right; font-size:14px;">معلومات المادة الخطرة</th>
            </tr>
            <tr style="background:#fef2f2;">
                <td style="padding:8px 12px; font-weight:700; width:40%;">اسم المادة</td>
                <td style="padding:8px 12px;">${esc(m.name || m.NAME || '—')}</td>
            </tr>
            <tr>
                <td style="padding:8px 12px; font-weight:700;">رقم UN</td>
                <td style="padding:8px 12px; font-weight:900; color:#dc2626;">${m.un || m.UN || '—'}</td>
            </tr>
            <tr style="background:#fef2f2;">
                <td style="padding:8px 12px; font-weight:700;">درجة الخطورة</td>
                <td style="padding:8px 12px;">${m.hazard_class || m.HAZARD_CLASS || '—'}</td>
            </tr>
        </table>

        <table style="width:100%; border-collapse:collapse; margin-bottom:25px;">
            <tr style="background:#1e40af; color:white;">
                <th colspan="2" style="padding:10px; text-align:right; font-size:14px;">معلومات الفريق</th>
            </tr>
            <tr style="background:#eff6ff;">
                <td style="padding:8px 12px; font-weight:700; width:40%;">القائد / المشرف</td>
                <td style="padding:8px 12px;">${window.myLeaderName || '—'}</td>
            </tr>
            <tr>
                <td style="padding:8px 12px; font-weight:700;">اسم الفريق</td>
                <td style="padding:8px 12px;">${esc(teamName)}</td>
            </tr>
            <tr style="background:#eff6ff;">
                <td style="padding:8px 12px; font-weight:700;">التاريخ والوقت</td>
                <td style="padding:8px 12px;">${dateStr} — ${timeStr}</td>
            </tr>
        </table>

        <div style="background:#f0fdf4; border:1px solid #16a34a; border-radius:8px; padding:15px; margin-bottom:20px;">
            <h3 style="color:#16a34a; margin:0 0 10px; font-size:14px;">✅ الإجراءات المتخذة</h3>
            <ul style="margin:0; padding-right:20px; font-size:12px; line-height:2;">
                <li>تحديد نوع المادة ورقم UN</li>
                <li>تحديد منطقة العزل وإخلاء المنطقة</li>
                <li>ارتداء معدات الوقاية الشخصية المناسبة</li>
                <li>التواصل مع مركز العمليات</li>
                <li>توثيق الحادث في النظام</li>
            </ul>
        </div>

        <div style="background:#fefce8; border:1px solid #ca8a04; border-radius:8px; padding:15px; margin-bottom:20px;">
            <h3 style="color:#ca8a04; margin:0 0 10px; font-size:14px;">⚠️ ملاحظات الحادث</h3>
            <p style="font-size:12px; color:#666; min-height:60px;">${document.getElementById('incidentNotes')?.value || 'لا توجد ملاحظات مدخلة'}</p>
        </div>

        <div style="border-top:2px solid #e5e7eb; padding-top:15px; display:flex; justify-content:space-between; font-size:11px; color:#999;">
            <span>ERG SYSTEM — الدفاع المدني الأردني</span>
            <span>${reportId}</span>
            <span>وثيقة رسمية — سري</span>
        </div>
    `;

    const opt = {
        margin: 0,
        filename: `INCIDENT_REPORT_${reportId}.pdf`,
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };

    content.style.position = 'fixed';
    content.style.top = '0';
    content.style.left = '0';
    content.style.zIndex = '-9999';
    document.body.appendChild(content);

    window.showNotif("📄 جاري تصدير تقرير الحادث...", "success");

    setTimeout(() => {
        html2pdf().set(opt).from(content).save()
            .then(() => document.body.removeChild(content))
            .catch(() => { if (content.parentNode) document.body.removeChild(content); });
    }, 150);
};



window.startVoiceRec = () => {
    if (window.featDenied('voiceSearch')) return;
    const SR = window.webkitSpeechRecognition || window.SpeechRecognition;
    if (!SR) return window.showNotif("المتصفح لا يدعم البحث الصوتي", "error");
    const r = new SR(); r.lang = 'ar-SA'; r.start();
    r.onresult = (e) => { document.getElementById('sInput').value = e.results[0][0].transcript; window.handleSearch(); };
};


// 3. تأكد من تحديث دالة setLeakSize لتعيد تشغيل العرض فوراً
window.setLeakSize = (s) => { 
    window.leakSize = s; 
    
    // تحديث شكل الأزرار في القسم الجديد
    document.querySelectorAll('.leak-btn').forEach(b => {
        b.classList.remove('bg-indigo-600', 'text-white');
        b.classList.add('bg-white/5', 'text-white/50');
    }); 
    
    const activeBtn = (s === 'small') ? document.getElementById('smallBtn') : document.getElementById('largeBtn');
    if (activeBtn) {
        activeBtn.classList.add('bg-indigo-600', 'text-white');
        activeBtn.classList.remove('bg-white/5', 'text-white/50');
    }
    
    if(window.activeMaterial) { 
        window.renderMaterialUI(window.activeMaterial);
    } 
};

        // 2. محرك استعادة النسخ الاحتياطية
        window.importBackup = async (file) => { 
            if(!file) return; 
            const r = new FileReader(); 
            r.onload = async (e) => { 
                try { 
                    const data = JSON.parse(e.target.result); 
                    if(data.registry) {
                        window.showNotif("جاري حقن البيانات سحابياً...", "info");
                        for(let it of data.registry) {
                            await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'erg_full_registry', String(it.un)), it);
                        }
                    } 
                    window.showNotif("تمت استعادة المنظومة بنجاح", "success"); 
                } catch(err) { window.showNotif("ملف النسخة غير صالح", "error"); } 
            }; 
            r.readAsText(file); 
        };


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



// ===== نافذة عرض الكود السري =====
window.showKeyAlert = (title, key) => {
    const modal = document.getElementById('keyAlertModal');
    const titleEl = document.getElementById('keyAlertTitle');
    const keyEl = document.getElementById('keyAlertValue');
if (!modal || !titleEl || !keyEl) {
        window.showNotif(`${title} — ${key}`, "success");
        return;
    }

titleEl.textContent = title;
    keyEl.textContent = key;
    modal.style.display = 'flex';
};

window.closeKeyAlert = () => {
    const m = document.getElementById('keyAlertModal');
    if (m) m.style.display = 'none';
};




// ===== البحث الموحّد بكل النظام =====
window.openCommandPalette = () => {
    const modal = document.getElementById('commandPaletteModal');
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    const input = document.getElementById('cmdPaletteInput');
    input.value = '';
    document.getElementById('cmdPaletteResults').innerHTML = `<div class="empty-state-box"><span class="es-icon">⌨️</span><p class="es-text">ابدأ الكتابة للبحث بكل النظام</p></div>`;
    setTimeout(() => input.focus(), 50);
};
window.closeCommandPalette = () => {
    document.getElementById('commandPaletteModal')?.classList.add('hidden');
};

window.runCommandSearch = (q) => {
    const query = (q || '').trim().toLowerCase();
    const results = document.getElementById('cmdPaletteResults');
    if (!results) return;
    if (query.length < 2) {
        results.innerHTML = `<div class="empty-state-box"><span class="es-icon">⌨️</span><p class="es-text">اكتب حرفين على الأقل للبحث</p></div>`;
        return;
    }

    const members = (window.teamMembers || []).filter(m => (m.name || m.Name || '').toLowerCase().includes(query)).slice(0, 5);
    const leaders = (window.subscribers || []).filter(s => (s.ownerName || '').toLowerCase().includes(query) || (s.companyName || '').toLowerCase().includes(query)).slice(0, 5);
    const companies = Object.values(window._companiesIndex || {}).filter(c => (c.name || '').toLowerCase().includes(query)).slice(0, 5);
    const materials = (window.appData || []).filter(m => (m.name || m.Name || '').toLowerCase().includes(query) || String(m.un || '').includes(query)).slice(0, 5);
    const reports = (window.allReports || []).filter(r => (r.materialName || '').toLowerCase().includes(query) || (r.memberName || '').toLowerCase().includes(query)).slice(0, 5);

    if (!members.length && !leaders.length && !companies.length && !materials.length && !reports.length) {
        results.innerHTML = `<div class="empty-state-box"><span class="es-icon">🔍</span><p class="es-text">لا نتائج مطابقة</p></div>`;
        return;
    }

    let html = '';
    if (members.length) {
        html += `<div class="cmd-result-cat">👤 الأعضاء</div>`;
        html += members.map(m => `<div class="cmd-result-item" onclick="window.cmdGoMember('${escJs(m.id)}')"><span>👤</span><span class="flex-1 text-white text-sm font-bold">${esc(m.name || m.Name)}</span></div>`).join('');
    }
    if (companies.length) {
        html += `<div class="cmd-result-cat">🏢 الشركات</div>`;
        html += companies.map(c => `<div class="cmd-result-item" onclick="window.cmdGoCompany('${escJs(c.id)}')"><span>🏢</span><span class="flex-1 text-white text-sm font-bold">${esc(c.name)} <span class="text-slate-500 text-xs">— ${c.leaders.length} قائد</span></span></div>`).join('');
    }
    if (leaders.length) {
        html += `<div class="cmd-result-cat">🎖️ القادة</div>`;
html += leaders.map(s => `<div class="cmd-result-item" onclick="window.cmdGoLeader('${escJs(s.id)}')"><span>${s.isCompanyOwner === true ? '👑' : '🎖️'}</span><span class="flex-1 text-white text-sm font-bold">${esc(s.ownerName)} <span class="text-slate-500 text-xs">— ${esc(s.companyName || '')}</span></span></div>`).join('');
    }
    if (materials.length) {
        html += `<div class="cmd-result-cat">⚠️ المواد الخطرة</div>`;
        html += materials.map(m => `<div class="cmd-result-item" onclick="window.cmdGoMaterial('${escJs(m.name || m.Name || '')}')"><span>⚠️</span><span class="flex-1 text-white text-sm font-bold">${esc(m.name || m.Name)} <span class="text-slate-500 font-mono text-xs">UN ${esc(m.un || '--')}</span></span></div>`).join('');
    }
    if (reports.length) {
        html += `<div class="cmd-result-cat">🚨 البلاغات</div>`;
        html += reports.map(r => `<div class="cmd-result-item" onclick="window.cmdGoReport()"><span>🚨</span><span class="flex-1 text-white text-sm font-bold">${esc(r.materialName || '--')} <span class="text-slate-500 text-xs">— ${esc(r.memberName || '')}</span></span></div>`).join('');
    }
    results.innerHTML = html;
};

window.cmdGoMember = (id) => { window.closeCommandPalette(); window.openWin('winTeam'); setTimeout(() => window.openMemberDetail?.(id), 300); };
window.cmdGoLeader = (id) => { window.closeCommandPalette(); window.openWin('winSubs'); setTimeout(() => window.openSubDetail?.(id), 300); };
window.cmdGoCompany = (id) => { window.closeCommandPalette(); window.coOpen(); window.coSelect(id); };
window.cmdGoMaterial = (name) => { window.closeCommandPalette(); window.openWin('winERG'); setTimeout(() => { const inp = document.getElementById('sInput'); if (inp) { inp.value = name; window.handleSearch?.(); } }, 300); };
window.cmdGoReport = () => { window.closeCommandPalette(); window.openWin('winReports'); };

// ===== مركز الإشعارات =====
window.renderNotifCenter = () => {
    const list = document.getElementById('notifCenterList');
    if (!list) return;
    if (window._notifHistory.length === 0) {
        list.innerHTML = `<div class="empty-state-box"><span class="es-icon">🔕</span><p class="es-text">لا توجد إشعارات</p></div>`;
        return;
    }
    const icons = { success: '✅', error: '❌', info: 'ℹ️' };
    list.innerHTML = window._notifHistory.map(n => `
        <div class="notif-item">
            <span>${icons[n.type] || '⚠️'} ${esc(n.text)}</span>
            <div class="notif-time">${new Date(n.time).toLocaleTimeString('ar-SA', {hour:'2-digit', minute:'2-digit'})}</div>
        </div>
    `).join('');
};

window.toggleNotifCenter = () => {
    if (window.featDenied('notifCenter')) return;
    const panel = document.getElementById('notifCenterPanel');
    if (!panel) return;
    const willOpen = !panel.classList.contains('active');
    panel.classList.toggle('active');
    if (willOpen) {
        window.renderNotifCenter();
        document.getElementById('notifBellBadge')?.classList.add('hidden');
    }
};

window.clearNotifCenter = () => {
    window._notifHistory = [];
    window.renderNotifCenter();
    document.getElementById('notifBellBadge')?.classList.add('hidden');
};

// ===== الجولة التعريفية للمستخدم الجديد =====
window.ERG_ONBOARD_STEPS = {
    master: [
        {icon:'🖥️', title:'سطح المكتب الرئيسي', desc:'من هنا توصل لكل شاشات النظام: الفرق، التقارير، المالية، الخريطة، والأرشيف.'},
        {icon:'👥', title:'إدارة الفرق', desc:'أضف قادة ميدانيين وتابع أعضاء كل فريق وحالتهم من شاشة إدارة الفرق.'},
        {icon:'💰', title:'الاشتراكات والمالية', desc:'راقب الاشتراكات، الباقات، وطلبات التجديد من شاشة المالية.'},
        {icon:'📊', title:'لوحة الإحصاء', desc:'نظرة شاملة على أداء النظام والبلاغات والفرق النشطة لحظيًا.'}
    ],
    leader: [
        {icon:'🎖️', title:'أهلاً بك أيها القائد', desc:'من سطح المكتب تقدر تدير فريقك وتتابع بلاغاتهم بكل سهولة.'},
        {icon:'👥', title:'فريقك', desc:'أضف أعضاء جدد وتابع حالتهم وموقعهم مباشرة.'},
        {icon:'📍', title:'الرادار الميداني', desc:'راقب مواقع أعضاء فريقك لحظيًا على الخريطة.'},
        {icon:'🚨', title:'البلاغات الطارئة', desc:'استقبل وتابع بلاغات أعضاء فريقك أولًا بأول.'}
    ],
    member: [
        {icon:'👤', title:'أهلاً بك', desc:'هذي شاشتك الرئيسية للعمل الميداني ووصول سريع لكل أدواتك.'},
        {icon:'🚨', title:'البلاغ الميداني المباشر', desc:'اضغط الزر العائم لإرسال موقعك وبلاغك فوراً لقائدك المسؤول، ويستمر البث حتى توقفه.'},
        {icon:'📚', title:'المواد والدليل', desc:'راجع بيانات المواد الخطرة وخطط الإخلاء بأي وقت تحتاجه.'}
    ]
};

window.showOnboardingTour = (role) => {
    const key = `erg_onboarding_seen_${role}`;
    if (localStorage.getItem(key)) return;
    const steps = window.ERG_ONBOARD_STEPS[role] || window.ERG_ONBOARD_STEPS.member;
    let idx = 0;
    const modal = document.getElementById('onboardingTourModal');
    if (!modal) return;

    const render = () => {
        const s = steps[idx];
        document.getElementById('onboardIcon').textContent = s.icon;
        document.getElementById('onboardTitle').textContent = s.title;
        document.getElementById('onboardDesc').textContent = s.desc;
        document.getElementById('onboardStepLabel').textContent = `${idx + 1} / ${steps.length}`;
        document.getElementById('onboardPrevBtn').classList.toggle('hidden', idx === 0);
        document.getElementById('onboardNextBtn').textContent = idx === steps.length - 1 ? 'ابدأ الآن ✓' : 'التالي ←';
        document.getElementById('onboardDots').innerHTML = steps.map((_, i) => `<span class="onboard-dot ${i === idx ? 'active' : ''}"></span>`).join('');
    };

    window.onboardNext = () => {
        if (idx === steps.length - 1) { window.closeOnboardingTour(); return; }
        idx++; render();
    };
    window.onboardPrev = () => { if (idx > 0) { idx--; render(); } };
    window.closeOnboardingTour = () => {
        window.savePref(key, '1');
        modal.classList.add('hidden');
    };

    render();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

// ===== نافذة التأكيد المخصصة =====
window.showConfirm = (title, msg, onConfirm) => {
    const modal = document.getElementById('confirmModal');
    const titleEl = document.getElementById('confirmTitle');
    const msgEl = document.getElementById('confirmMsg');
    const yesBtn = document.getElementById('confirmYesBtn');

if (!modal) {
        window.showNotif(msg, "info");
        return;
    }

    titleEl.textContent = title;
    msgEl.textContent = msg;
    modal.classList.add('active');

    // إزالة أي listener قديم وإضافة الجديد
    const newBtn = yesBtn.cloneNode(true);
    yesBtn.parentNode.replaceChild(newBtn, yesBtn);
    newBtn.addEventListener('click', () => {
        window.closeConfirm();
        onConfirm();
    });
};

window.closeConfirm = () => {
    document.getElementById('confirmModal')?.classList.remove('active');
    // إذا لم تكن هناك أي نافذة مفتوحة بعد الإلغاء، أظهر سطح المكتب
    const anyOpen = [...document.querySelectorAll('.app-window')]
        .some(w => !w.classList.contains('hidden') && w.id !== 'os_desktop');
    if (!anyOpen && window.userRole && window.userRole !== 'member') {
        const desktop = document.getElementById('os_desktop');
        if (desktop) desktop.classList.remove('hidden');
    }
};





// ===== تصدير PDF للوحة الإحصاء =====
window.exportDashboardPDF = () => {
    const reports   = window.allReports   || [];
    const materials = window.appData      || [];
    const members   = window.teamMembers  || [];
    const subs      = window.subscribers  || [];

    const now     = new Date();
    const dateStr = now.toLocaleDateString('ar-SA', { year:'numeric', month:'long', day:'numeric' });
    const timeStr = now.toLocaleTimeString('ar-SA');
    const rptId   = 'DSH-' + Date.now().toString(36).toUpperCase();

    const high   = reports.filter(r => r.priority === 'high').length;
    const medium = reports.filter(r => r.priority === 'medium').length;
    const low    = reports.filter(r => !r.priority || r.priority === 'low').length;

    const roleMap = { master: 'مدير سيادي', leader: 'قائد ميداني', member: 'عضو ميداني' };
    const roleLabel = roleMap[window.userRole] || '--';

    // توزيع المواد حسب التصنيف
    const colors = {
        '1':'#ef4444','2':'#3b82f6','3':'#f59e0b',
        '4':'#8b5cf6','5':'#10b981','6':'#ec4899',
        '7':'#06b6d4','8':'#f97316','9':'#64748b'
    };
    const counts = {};
    materials.forEach(m => {
        const c = String(m.class || '9').charAt(0);
        counts[c] = (counts[c] || 0) + 1;
    });
    const classRows = Object.entries(counts)
        .sort((a,b) => b[1]-a[1])
        .map(([cls, cnt]) => `
            <td style="text-align:center; padding:12px 8px;">
                <div style="background:${colors[cls]||'#64748b'}22;
                            border:1px solid ${colors[cls]||'#64748b'}44;
                            border-radius:12px; padding:12px 8px;">
                    <div style="font-size:28px; font-weight:900;
                                color:${colors[cls]||'#94a3b8'};">${cnt}</div>
                    <div style="font-size:9px; color:#64748b;
                                text-transform:uppercase; margin-top:4px;">Class ${cls}</div>
                </div>
            </td>
        `).join('');

    // آخر البلاغات
    const feedRows = reports.slice(0, 10).map(r => `
        <tr style="border-bottom:1px solid #1e293b;">
            <td style="padding:10px 14px; font-size:12px; color:#cbd5e1;">${esc(r.materialName || '--')}</td>
            <td style="padding:10px 14px; font-size:12px; color:#94a3b8;">${esc(r.memberName || '--')}</td>
            <td style="padding:10px 14px; font-size:11px; color:#64748b; font-family:monospace;">
                ${new Date(r.timestamp).toLocaleString('ar-SA')}
            </td>
            <td style="padding:10px 14px; text-align:center;">
                <span style="background:${r.priority === 'high' ? '#ef444422' : '#10b98122'};
                             color:${r.priority === 'high' ? '#ef4444' : '#10b981'};
                             border:1px solid ${r.priority === 'high' ? '#ef444444' : '#10b98144'};
                             border-radius:8px; padding:2px 10px;
                             font-size:10px; font-weight:900;">
                    ${r.priority === 'high' ? 'عاجل' : 'عادي'}
                </span>
            </td>
        </tr>
    `).join('') || `
        <tr>
            <td colspan="4" style="padding:20px; text-align:center;
                                   color:#475569; font-size:13px;">
                لا توجد بلاغات مسجلة
            </td>
        </tr>
    `;

    // بناء شريط البيانات المرئي
    const maxP  = Math.max(high, medium, low, 1);
    const MAX_H = 80;
    const barH  = (v) => Math.max(8, Math.round((v / maxP) * MAX_H));

    const el = document.createElement('div');
    el.style.cssText = `
        font-family: 'Segoe UI', Arial, sans-serif;
        direction: rtl;
        text-align: right;
        background: #0f172a;
        color: #f8fafc;
        width: 210mm;
        padding: 0;
    `;

    el.innerHTML = `

        <!-- الترويسة -->
        <div style="background:linear-gradient(135deg,#1e1b4b 0%,#0f172a 100%);
                    padding:32px 40px 24px;
                    border-bottom:4px solid #8b5cf6;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start;">
                <div>
                    <div style="font-size:11px; color:#a78bfa;
                                letter-spacing:4px; text-transform:uppercase; margin-bottom:6px;">
                        ERG SYSTEM — Operational Intelligence
                    </div>
                    <h1 style="font-size:30px; font-weight:900; color:#fff; margin:0 0 4px;">
                        تقرير لوحة الإحصاء
                    </h1>
                    <div style="font-size:12px; color:#94a3b8;">
                        Operational Statistics Report
                    </div>
                </div>
                <div style="background:#1e293b; border:1px solid #334155;
                            border-radius:12px; padding:12px 16px; text-align:left;">
                    <div style="font-size:9px; color:#64748b;
                                letter-spacing:2px; text-transform:uppercase;">Report ID</div>
                    <div style="font-size:14px; font-weight:900;
                                color:#8b5cf6; font-family:monospace;">${rptId}</div>
                    <div style="font-size:10px; color:#94a3b8; margin-top:4px;">${dateStr}</div>
                    <div style="font-size:10px; color:#94a3b8;">${timeStr}</div>
                    <div style="font-size:10px; color:#a78bfa; margin-top:4px;
                                font-weight:700; text-transform:uppercase;">${roleLabel}</div>
                </div>
            </div>
        </div>

        <!-- البطاقات الإحصائية الأربع -->
        <div style="padding:24px 40px; background:#0a0f1d;
                    border-bottom:1px solid #1e293b;">
            <div style="font-size:11px; color:#8b5cf6;
                        letter-spacing:3px; text-transform:uppercase; margin-bottom:16px;">
                ● OPERATIONAL SUMMARY
            </div>
            <table style="width:100%; border-collapse:separate; border-spacing:12px 0;">
                <tr>
                    <td style="width:25%; background:#1e293b; border-top:3px solid #ef4444;
                               border-radius:12px; padding:16px; text-align:center;">
                        <div style="font-size:36px; font-weight:900; color:#ef4444;">${reports.length}</div>
                        <div style="font-size:10px; color:#94a3b8; margin-top:4px;
                                    text-transform:uppercase; letter-spacing:1px;">البلاغات</div>
                    </td>
                    <td style="width:25%; background:#1e293b; border-top:3px solid #3b82f6;
                               border-radius:12px; padding:16px; text-align:center;">
                        <div style="font-size:36px; font-weight:900; color:#3b82f6;">${materials.length}</div>
                        <div style="font-size:10px; color:#94a3b8; margin-top:4px;
                                    text-transform:uppercase; letter-spacing:1px;">المواد</div>
                    </td>
                    <td style="width:25%; background:#1e293b; border-top:3px solid #10b981;
                               border-radius:12px; padding:16px; text-align:center;">
                        <div style="font-size:36px; font-weight:900; color:#10b981;">${members.length}</div>
                        <div style="font-size:10px; color:#94a3b8; margin-top:4px;
                                    text-transform:uppercase; letter-spacing:1px;">الأعضاء</div>
                    </td>
                    <td style="width:25%; background:#1e293b; border-top:3px solid #f59e0b;
                               border-radius:12px; padding:16px; text-align:center;">
                        <div style="font-size:36px; font-weight:900; color:#f59e0b;">${subs.length}</div>
                        <div style="font-size:10px; color:#94a3b8; margin-top:4px;
                                    text-transform:uppercase; letter-spacing:1px;">القادة</div>
                    </td>
                </tr>
            </table>
        </div>

        <!-- مخطط الأولويات -->
        <div style="padding:24px 40px; background:#0f172a;
                    border-bottom:1px solid #1e293b;">
            <div style="font-size:11px; color:#f59e0b;
                        letter-spacing:3px; text-transform:uppercase; margin-bottom:16px;">
                ● PRIORITY DISTRIBUTION — توزيع البلاغات حسب الأولوية
            </div>
            <table style="width:100%; border-collapse:separate; border-spacing:20px 0;">
                <tr>
                    <td style="width:33%; text-align:center; vertical-align:bottom; padding-bottom:8px;">
                        <div style="background:#ef4444;
                                    width:80%; margin:0 auto;
                                    height:${barH(high)}px;
                                    border-radius:8px 8px 0 0;"></div>
                    </td>
                    <td style="width:33%; text-align:center; vertical-align:bottom; padding-bottom:8px;">
                        <div style="background:#f59e0b;
                                    width:80%; margin:0 auto;
                                    height:${barH(medium)}px;
                                    border-radius:8px 8px 0 0;"></div>
                    </td>
                    <td style="width:33%; text-align:center; vertical-align:bottom; padding-bottom:8px;">
                        <div style="background:#10b981;
                                    width:80%; margin:0 auto;
                                    height:${barH(low)}px;
                                    border-radius:8px 8px 0 0;"></div>
                    </td>
                </tr>
                <tr style="border-top:2px solid #334155;">
                    <td style="text-align:center; padding-top:10px;">
                        <div style="font-size:22px; font-weight:900; color:#ef4444;">${high}</div>
                        <div style="font-size:10px; color:#94a3b8;
                                    text-transform:uppercase; letter-spacing:1px;">عاجل / High</div>
                    </td>
                    <td style="text-align:center; padding-top:10px;">
                        <div style="font-size:22px; font-weight:900; color:#f59e0b;">${medium}</div>
                        <div style="font-size:10px; color:#94a3b8;
                                    text-transform:uppercase; letter-spacing:1px;">متوسط / Medium</div>
                    </td>
                    <td style="text-align:center; padding-top:10px;">
                        <div style="font-size:22px; font-weight:900; color:#10b981;">${low}</div>
                        <div style="font-size:10px; color:#94a3b8;
                                    text-transform:uppercase; letter-spacing:1px;">عادي / Low</div>
                    </td>
                </tr>
            </table>
        </div>

        <!-- توزيع المواد -->
        ${Object.keys(counts).length > 0 ? `
        <div style="padding:24px 40px; background:#0a0f1d;
                    border-bottom:1px solid #1e293b;">
            <div style="font-size:11px; color:#f97316;
                        letter-spacing:3px; text-transform:uppercase; margin-bottom:16px;">
                ● MATERIAL CLASS DISTRIBUTION — توزيع المواد حسب التصنيف
            </div>
            <table style="width:100%; border-collapse:separate; border-spacing:10px 0;">
                <tr>${classRows}</tr>
            </table>
        </div>` : ''}

        <!-- سجل آخر البلاغات -->
        <div style="padding:24px 40px; background:#0f172a;
                    border-bottom:1px solid #1e293b;">
            <div style="font-size:11px; color:#06b6d4;
                        letter-spacing:3px; text-transform:uppercase; margin-bottom:16px;">
                ● RECENT FIELD REPORTS — آخر البلاغات الميدانية
            </div>
            <table style="width:100%; border-collapse:collapse;
                          background:#1e293b; border-radius:12px; overflow:hidden;">
                <thead>
                    <tr style="background:#0f172a; border-bottom:2px solid #334155;">
                        <th style="padding:12px 14px; font-size:10px; color:#64748b;
                                   text-transform:uppercase; letter-spacing:1px;
                                   text-align:right;">المادة</th>
                        <th style="padding:12px 14px; font-size:10px; color:#64748b;
                                   text-transform:uppercase; letter-spacing:1px;
                                   text-align:right;">المصدر</th>
                        <th style="padding:12px 14px; font-size:10px; color:#64748b;
                                   text-transform:uppercase; letter-spacing:1px;
                                   text-align:right;">الوقت</th>
                        <th style="padding:12px 14px; font-size:10px; color:#64748b;
                                   text-transform:uppercase; letter-spacing:1px;
                                   text-align:center;">الأولوية</th>
                    </tr>
                </thead>
                <tbody>${feedRows}</tbody>
            </table>
        </div>

        <!-- التذييل -->
        <div style="padding:20px 40px;
                    background:linear-gradient(135deg,#0a0f1d 0%,#0f172a 100%);
                    display:flex; justify-content:space-between; align-items:center;">
            <div style="font-size:10px; color:#334155; font-family:monospace;">
                ERG SYSTEM v2.0 — CLASSIFIED OPERATIONAL DOCUMENT
            </div>
            <div style="font-size:10px; color:#334155; font-family:monospace;">
                ${rptId} — ${dateStr}
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
                <div style="width:8px; height:8px;
                            background:#22c55e; border-radius:50%;"></div>
                <span style="font-size:10px; color:#22c55e;
                             font-family:monospace; font-weight:700;">VERIFIED</span>
            </div>
        </div>

    `;

    const opt = {
        margin: 0,
        filename: `ERG_DASHBOARD_${Date.now()}.pdf`,
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#0f172a' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };

    el.style.position = 'fixed';
    el.style.top = '0';
    el.style.left = '0';
    el.style.zIndex = '-9999';
    document.body.appendChild(el);

    window.showNotif("📊 جاري تصدير تقرير لوحة الإحصاء...", "info");

    setTimeout(() => {
        html2pdf().set(opt).from(el).save()
            .then(() => document.body.removeChild(el))
            .catch(() => { if (el.parentNode) document.body.removeChild(el); });
    }, 150);
};


// ===== عرض طلبات الاشتراك المعلقة للمدير =====
window.loadPendingRequests = async () => {
    if (window.userRole !== 'master') return;
    try {
        const snap = await getDocs(
            collection(db, 'artifacts', appId, 'public', 'data', 'pending_requests')
        );
        const requests = snap.docs.map(d => ({ id: d.id, ...d.data() }))
            .filter(r => r.status === 'Pending Payment Verification')
            .sort((a, b) => b.timestamp - a.timestamp);

        const container = document.getElementById('finPendingList');
        if (!container) return;

        if (requests.length === 0) {
            container.innerHTML = `
                <div class="text-center text-slate-500 font-black italic py-10">
                    لا توجد طلبات معلقة
                </div>`;
            return;
        }

        container.innerHTML = requests.map(r => `
    <div class="bg-black/40 border border-amber-500/20 rounded-[2rem] p-6 space-y-4 hover:border-amber-500/50 transition-all">
        
        <!-- الهيدر -->
        <div class="flex justify-between items-start">
            <div>
                <p class="font-black text-white text-lg">👤 ${esc(r.name || '--')}</p>
                <p class="text-slate-400 text-sm font-bold mt-1">📞 ${esc(r.phone || '--')}</p>
<p class="text-indigo-300 text-xs font-black mt-1">🏢 ${esc(r.companyName || r.name || '--')}</p>
            </div>
            <span class="text-xs bg-amber-600/20 text-amber-400 px-3 py-1.5 rounded-full font-black border border-amber-600/30 flex-shrink-0">
                ⏳ بانتظار التحقق
            </span>
        </div>

        <!-- تفاصيل الدفع -->
        <div class="grid grid-cols-2 gap-3">
            <div class="bg-white/5 rounded-xl p-3 text-center">
                <p class="text-[10px] text-slate-500 font-black uppercase tracking-widest mb-1">طريقة الدفع</p>
                <p class="text-cyan-400 font-black text-sm">${esc(r.payMethod || 'غير محدد')}</p>
            </div>
            <div class="bg-white/5 rounded-xl p-3 text-center">
                <p class="text-[10px] text-slate-500 font-black uppercase tracking-widest mb-1">مرجع التحويل</p>
                <p class="text-emerald-400 font-mono font-black text-sm">${esc(r.transferRef || '---')}</p>
            </div>
        </div>

        <!-- الوقت -->
        <p class="text-slate-600 text-xs font-bold text-left">
            🕐 ${new Date(r.timestamp).toLocaleString('ar-SA')}
        </p>

        <!-- الأزرار -->
        <div class="flex gap-3 pt-1">
            ${r.type === 'device_reset' ? `
            <button onclick="window.approveDeviceReset('${escJs(r.id)}', '${escJs(r.targetType || '')}', '${escJs(r.targetKey || '')}')"
                class="flex-1 py-3 bg-sky-600 rounded-2xl font-black text-white text-sm hover:bg-sky-500 transition-all border-b-4 border-sky-900">
                🔄 اعتماد التصفير
            </button>
            ` : r.type === 'renewal' ? `
            <button onclick="window.approveRenewal('${escJs(r.id)}', '${escJs(r.leaderKey || '')}')"
                class="flex-1 py-3 bg-sky-600 rounded-2xl font-black text-white text-sm hover:bg-sky-500 transition-all border-b-4 border-sky-900">
                🔄 اعتماد التجديد
            </button>
            ` : `
            <button onclick="window.approveRequest('${escJs(r.id)}', '${escJs(r.name)}', '${escJs(r.phone)}')"
                class="flex-1 py-3 bg-emerald-600 rounded-2xl font-black text-white text-sm hover:bg-emerald-500 transition-all border-b-4 border-emerald-900">
                ✅ اعتماد وإرسال الكود
            </button>
            `}
            <button onclick="window.rejectRequest('${escJs(r.id)}')"
                class="flex-1 py-3 bg-rose-600/20 rounded-2xl font-black text-rose-400 text-sm hover:bg-rose-600 hover:text-white transition-all border border-rose-600/30">
                ❌ رفض
            </button>
        </div>

    </div>
`).join('');


// إظهار/إخفاء قسم الطلبات تلقائياً
        const ps = null; // تم نقل الطلبات لنافذة المالية
        if (ps) ps.classList.toggle('hidden', requests.length === 0);

        // تحديث العداد
        const badge = null; // تم نقل الـ badge لأيقونة المالية
        if (badge) {
            badge.textContent = requests.length;
            badge.classList.toggle('hidden', requests.length === 0);
        }

    } catch(e) {
        console.error('loadPendingRequests error:', e);
    }
};

window.approveRenewal = async (reqId, leaderKey) => {
    if (!leaderKey) { window.showNotif("⚠️ هذا الطلب لا يحتوي مفتاح القائد — لا يمكن التجديد التلقائي", "error"); return; }
    const base = (window.subscribers || []).find(s => s.id === leaderKey);
    const cId = base ? (base.companyId || base.id) : '';
    const group = base ? (window.subscribers || []).filter(s => (s.companyId || s.id) === cId) : [];
    window.showConfirm(
        "تجديد اشتراك الشركة",
        `سيتم تمديد اشتراك ${group.filter(s => s.isLeader !== false).length || 1} قائد سنة إضافية من تاريخ اليوم. متابعة؟`,
        async () => {
            try {
                const subSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', leaderKey));
                if (!subSnap.exists()) { window.showNotif("⛔ حساب القائد غير موجود", "error"); return; }
                const rq = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId));
                if (rq.exists() && rq.data().status === 'Approved') { window.showNotif("هذا الطلب معتمد مسبقاً", "error"); return; }

                const newExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
                const batch = writeBatch(db);
                (group.length ? group : [{ id: leaderKey }]).forEach(l => {
                    batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', l.id),
                        { expiryDate: newExpiry, isPaid: true, status: 'active' });
                });
                const co = (window.companiesRaw || []).find(x => x.id === cId);
                let codeQuota = Number(co?.codeChangesQuota) || 0;
                if (co?.packageId) {
                    try {
                        const pk = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'packages', co.packageId));
                        if (pk.exists() && pk.data().leaderCodeChanges !== undefined) codeQuota = Number(pk.data().leaderCodeChanges) || 0;
                    } catch (e) {}
                }
                if (cId) batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'companies', cId),
                    { codeChangesQuota: codeQuota, codeChangesUsed: 0 }, { merge: true });
                batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId), {
                    status: 'Approved', approvedAt: Date.now(),
                    companyId: cId, price: Number(co?.planPrice) || 0,
                    renewedUntil: newExpiry, renewedLeaders: group.length || 1
                });
                await batch.commit();

                window.logActivity('renewal_approved', `تم تجديد اشتراك الشركة (${group.length || 1} قائد) حتى ${newExpiry}`);
                window.showNotif("✅ تم تجديد اشتراك الشركة حتى " + newExpiry, "success");
                window.loadPendingRequests();
            } catch(e) {
                window.showNotif("❌ فشل تجديد الاشتراك", "error");
            }
        }
    );
};

window.approveRequest = async (reqId, name, phone) => {
    // دالة توليد كود عشوائي
    const genKey = () => {
        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        let k = "";
        for (let i = 0; i < 6; i++) k += chars.charAt(Math.floor(Math.random() * chars.length));
        return "LDR-" + k;
    };

    window.showConfirm(
        "اعتماد الطلب",
        `اعتماد طلب ${name} وإرسال كود حساب الشركة عبر البريد الإلكتروني؟`,
        async () => {
            try {
                // جلب بيانات الطلب كاملة
                const reqSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId));
                if (!reqSnap.exists()) { window.showNotif("الطلب غير موجود", "error"); return; }
                const reqData = reqSnap.data();
                if (reqData.status === 'Approved') { window.showNotif("هذا الطلب معتمد مسبقاً", "error"); return; }
                const reqEmail = reqData.email || '';
                const leadersData = reqData.leadersData || [];
                const totalLeaders = reqData.totalLeaders || 1;

                // تحديد عدد الأكواد المطلوبة
                const numLeaders = leadersData.length > 0 ? leadersData.length : totalLeaders;
                const expiryDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

                // توليد معرّف شركة موحد يجمع كل القادة تحت هذا الطلب
                const companyId = 'CMP-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).substring(2, 6).toUpperCase();

                const companyName = (reqData.companyName || name || '').trim();
      let codeQuota = 0;
      if (reqData.packageId) {
          try {
              const pk = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'packages', reqData.packageId));
              if (pk.exists()) codeQuota = Number(pk.data().leaderCodeChanges) || 0;
          } catch (e) {}
      }
                await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'companies', companyId), {
                    name: companyName, phone: phone || '', whatsapp: '', email: reqEmail,
                    createdAt: Date.now(), planPrice: Number(reqData.price) || 0, packageId: reqData.packageId || null,
                    maxLeaders: numLeaders,
                    codeChangesQuota: codeQuota, codeChangesUsed: 0,
                    memberPool: leadersData.reduce((s, l) => s + (Number(l.members) || 0), 0) || Number(reqData.plan) || (numLeaders * 5)
                });

                const _accessCode = await window.ensureCompanyAccess(companyId, companyName);

                // توليد كود لكل قائد وحفظه
                const generatedKeys = [];
                // حصة "المالك" الأصلية (كانت هتروح له) تُضاف لأول قائد ميداني حقيقي بدل ما تضيع، والمالك يصير بدون أعضاء (كيان إداري بحت)
                const ownerReservedMembers = leadersData[0]?.members || reqData.plan || 5;
                for (let i = 0; i <= 0; i++) { // i=0: حساب الشركة (إداري)، ثم القادة الفعليون
                    const newKey = genKey();
                    const _totp = (i === 0) ? generateRandomTOTPSecret() : null;
                    const isOwner = (i === 0); // أول قائد بالطلب = مالك الشركة
                    let membersForThisLeader;
                    if (isOwner) {
                        membersForThisLeader = 0; // إذا ما في قادة حقيقيين غيره، يحتفظ بأعضائه استثنائياً
                    } else {
                        membersForThisLeader = leadersData[i - 1]?.members || reqData.plan || 5;
                        // حصة المالك لم تعد تُحوَّل: حساب الشركة إضافي ولا يحتسب من القادة // إضافة حصة المالك لأول قائد ميداني فعلي
                    }

                    await setDoc(
                                               doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', await window.nsDocId(companyId, newKey)),
                        {
                            ownerName: isOwner ? `${name} — حساب الشركة` : `${name} — قائد ${i}`,
                            phone: phone,
                            secretKey: newKey,
                            isEncrypted: true,
                            nsId: companyId,
                            subKey: newKey,
                            isPaid: true,
                            status: 'active',
                            maxMembers: membersForThisLeader,
                            createdAt: Date.now(),
                            expiryDate: expiryDate,
                            parentRequest: reqId,
                            features: reqData.packageFeatures || null,
                            companyId: companyId,
                            companyName: companyName,
                            isCompanyOwner: isOwner,
                            isLeader: !isOwner,
                            ...(isOwner ? { totpSecret: _totp } : {}),
                            paymentStatus: 'paid',
                            paymentMethod: reqData.payMethod || '',
                            pricePaid: isOwner ? (Number(reqData.price) || 0) : 0,
                            packageId: reqData.packageId || null
                        }
                    );
                    generatedKeys.push({ leaderNum: i, key: newKey, members: membersForThisLeader, isOwner, totp: _totp });
                }

                // تحديث حالة الطلب مع جميع الأكواد
                await updateDoc(
                    doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId),
                    {
                        status: 'Approved',
                        approvedAt: Date.now(),
                                                assignedKeys: generatedKeys.map(g => g.key),
                        companyId: companyId,
                        companyName: companyName
                    }
                );

                // إرسال جميع الأكواد في إيميل واحد
                if (reqEmail) {
                    const codesText = 'الرمز التعريفي للشركة: ' + _accessCode + '\n\n' + generatedKeys.map(g =>
                        g.isOwner ? `حساب الشركة (إداري): ${g.key}\nمفتاح Google Authenticator (أضفه بـ«إدخال مفتاح الإعداد»، نوع: قائم على الوقت): ${g.totp}` : `قائد ${g.leaderNum}: ${g.key} (${g.members} عضو)`
                    ).join('\n');

                    const emailSent = await sendEmail('template_mf871pf', reqEmail, name, {
                        activation_code: `كود حساب الشركة:\n\n${codesText}\n\nسعة اشتراككم: ${numLeaders} قائد.\nبعد الدخول بالكود يمكنكم إضافة قادتكم وأعضائكم من أيقونة «إدارة القادة والفريق» ضمن السقف المحدد لباقتكم.\n\nتاريخ الانتهاء: ${expiryDate}`
                    });

                    if (emailSent) {
                        window.showNotif(`📧 تم إرسال ${generatedKeys.length} كود إلى بريد ${name}`, "success");
                    } else {
                        window.showNotif(`⚠️ فشل إرسال البريد — الأكواد محفوظة في النظام`, "error");
                    }
                } else {
                    window.showNotif(`⚠️ لا يوجد بريد إلكتروني — الأكواد محفوظة في النظام`, "error");
                }

                window.showKeyAlert('🔑 الرمز التعريفي للشركة: ' + companyName, _accessCode);
                window.logActivity('approve', `تم اعتماد طلب: ${name} — حساب شركة بسعة ${numLeaders} قائد`);
                window.showNotif(`✅ تم اعتماد ${name} وتوليد كود حساب الشركة (سعة ${numLeaders} قائد)`, "success");
                window.loadPendingRequests();

            } catch(e) {
                console.error(e);
                window.showNotif("فشل في الاعتماد", "error");
            }
        }
    );
};


// ===== تنبيه انتهاء اشتراك القائد =====
window.checkExpiringSubscriptions = () => {
    if (window.userRole !== 'master') return;
    const now = new Date();
    const soon = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const groups = {};
    (window.subscribers || []).forEach(s => {
        if (!s.expiryDate || !s.isPaid) return;
        const k = s.companyId || s.id;
        const exp = new Date(s.expiryDate);
        const g = groups[k] || (groups[k] = { name: s.companyName || s.ownerName || k, exp, count: 0 });
        if (exp > g.exp) g.exp = exp;
        g.count++;
    });
    Object.values(groups).forEach(g => {
        if (g.exp > now && g.exp <= soon) {
            const days = Math.ceil((g.exp - now) / (1000 * 60 * 60 * 24));
            window.showNotif(`⚠️ اشتراك شركة ${g.name} (${g.count} قائد) ينتهي خلال ${days} أيام`, 'error');
            window.sendPushNotif('انتهاء اشتراك قريب', `${g.name} — ${days} أيام متبقية`);
        } else if (g.exp < now) {
            window.showNotif(`⛔ انتهى اشتراك شركة ${g.name}`, 'error');
        }
    });
};




// ===== اختصارات لوحة المفاتيح =====
document.addEventListener('keydown', (e) => {
    // Esc — إغلاق أي نافذة مفتوحة
        if (e.key === 'Escape') {
        if (!document.getElementById('commandPaletteModal')?.classList.contains('hidden')) { window.closeCommandPalette(); return; }
        const wins = document.querySelectorAll('.app-window:not(.hidden):not(#os_desktop)');
        if (wins.length > 0) { window.goHome?.(); return; }
        if (!document.getElementById('winChat')?.classList.contains('hidden')) { window.closeChat?.(); return; }
        if (!document.getElementById('barcodeScannerModal')?.classList.contains('hidden')) { window.closeBarcodeScanner?.(); return; }
    }
    // Enter — تفعيل الدخول
    if (e.key === 'Enter') {
        const loginFields = document.getElementById('loginFields');
        if (loginFields && !loginFields.classList.contains('hidden')) {
            window.activateApp?.();
            return;
        }
        const chatInput = document.getElementById('chatInput');
        if (document.activeElement === chatInput) return; // Enter في الشات يُعالج منفصلاً
    }
        // Ctrl+H — الرجوع لسطح المكتب
    if (e.ctrlKey && e.key === 'h') { e.preventDefault(); window.goHome?.(); }
    // Ctrl+K — فتح البحث الموحّد
    if (e.ctrlKey && e.key === 'k') { e.preventDefault(); window.openCommandPalette?.(); }
    // Ctrl+F — التركيز على البحث
    if (e.ctrlKey && e.key === 'f') {
        e.preventDefault();
        const s = document.getElementById('sInput');
        if (s && !document.getElementById('winERG')?.classList.contains('hidden')) { s.focus(); }
    }
});





// ===== قفل تلقائي بعد الخمول =====
window.initAutoLock = () => {
    let _lockTimer;
    const LOCK_AFTER = 30 * 60 * 1000; // 30 دقيقة
    const resetTimer = () => {
        clearTimeout(_lockTimer);
        _lockTimer = setTimeout(() => {
            if (!window.userRole) return;
            window.showNotif('🔒 تم قفل التطبيق تلقائياً بسبب الخمول', 'info');
            setTimeout(() => { localStorage.removeItem('erg_sub_key'); location.reload(); }, 2000);
        }, LOCK_AFTER);
    };
    ['click','keydown','touchstart','mousemove','scroll'].forEach(e => {
        document.addEventListener(e, resetTimer, { passive: true });
    });
    resetTimer();
};



// ===== بحث وفلتر المشتركين =====
window.filterSubs = () => {
    const query = document.getElementById('subSearchInput')?.value.trim().toLowerCase() || '';
    const status = document.getElementById('subStatusFilter')?.value || 'all';
    const cards = document.querySelectorAll('#subTableBody .leader-card');
    let visible = 0, active = 0, expired = 0;
    cards.forEach(card => {
        const name = ((card.querySelector('.leader-name')?.textContent || '') + ' ' + (card.dataset.search || '')).toLowerCase();
        const isExpired = card.dataset.expired === 'true';
        const matchName = !query || name.includes(query);
        const matchStatus = status === 'all' ||
            (status === 'active' && !isExpired) ||
            (status === 'expired' && isExpired);
        card.style.display = (matchName && matchStatus) ? '' : 'none';
        if (matchName && matchStatus) visible++;
        if (!isExpired) active++; else expired++;
    });
    const empty = document.getElementById('subEmptyMsg');
    if (empty) empty.classList.toggle('hidden', visible > 0);
    // تحديث الإحصائيات
    const total = cards.length;
    const sa = document.getElementById('subs_stat_active');
    const se = document.getElementById('subs_stat_expired');
    const st = document.getElementById('subs_stat_total');
    if (sa) sa.textContent = active;
    if (se) se.textContent = expired;
    if (st) st.textContent = total;
    const sc = document.getElementById('subsCount');
    if (sc) sc.textContent = total + ' شركة';
};



// ===== صفحة المادة العامة (بدون تسجيل دخول) =====
window.showPublicHazmatCard = (mat, un) => {
    const body = document.body;
    body.innerHTML = '';
    body.style.cssText = 'margin:0;padding:0;background:#060a14;font-family:Arial,sans-serif;min-height:100vh;direction:rtl;';

    // أسماء الحقول الصحيحة من قاعدة البيانات
    const name     = mat ? (mat.name || mat.Name || `مادة UN ${un}`) : `مادة UN ${un}`;
    const hazClass = mat ? (mat.class || mat.Class || '—') : '—';
    const guide    = mat ? (mat.guide || mat.Guide || '—') : '—';
    const formula  = mat ? (mat.formula || '') : '';
    const ppe      = mat ? (mat.ppe || '—') : '—';
    const extAgent = mat ? (mat.extinguishingAgent || '—') : '—';

    // حقول مصفوفات
    const _arr = (v) => Array.isArray(v) ? v.join(' • ') : (typeof v === 'string' ? v : '—');
    const fireRisk   = mat ? _arr(mat.fire)    : '—';
    const healthRisk = mat ? _arr(mat.hazards) : '—';
    const spillResp  = mat ? _arr(mat.spill)   : '—';
    const handling   = mat ? _arr(mat.handling): '—';

    // مسافات العزل
    const isoInit  = mat?.isolation?.initial || '—';
    const isoDay   = mat?.isolation?.day     || '—';
    const isoNight = mat?.isolation?.night   || '—';

    // الاستخدامات
    const uses = mat ? (Array.isArray(mat.uses) ? mat.uses : (mat.Usage ? mat.Usage.split('\n') : [])) : [];

    body.innerHTML = `
    <div style="max-width:600px;margin:0 auto;padding:1rem;">

        <!-- الرأس -->
        <div style="background:linear-gradient(135deg,#1a0505,#120808);border:1px solid rgba(220,38,38,0.3);border-top:4px solid #dc2626;border-radius:1.5rem;padding:1.5rem;margin-bottom:1rem;text-align:center;">
            <p style="color:rgba(220,38,38,0.6);font-size:0.625rem;font-family:monospace;text-transform:uppercase;letter-spacing:0.2em;margin-bottom:0.5rem;">⚡ ERG SYSTEM — HAZMAT PUBLIC CARD</p>
            <h1 style="color:white;font-size:1.75rem;font-weight:900;margin:0.25rem 0;">${esc(name)}</h1>
            <div style="display:flex;justify-content:center;gap:0.75rem;margin-top:0.75rem;flex-wrap:wrap;">
                <span style="background:rgba(220,38,38,0.15);border:1px solid rgba(220,38,38,0.4);color:#f87171;padding:0.375rem 1rem;border-radius:2rem;font-weight:900;font-size:1.5rem;font-family:monospace;">UN ${un}</span>
                <span style="background:rgba(245,158,11,0.15);border:1px solid rgba(245,158,11,0.4);color:#fbbf24;padding:0.375rem 0.75rem;border-radius:2rem;font-weight:900;font-size:0.75rem;">CLASS ${hazClass}</span>
                <span style="background:rgba(59,130,246,0.15);border:1px solid rgba(59,130,246,0.4);color:#60a5fa;padding:0.375rem 0.75rem;border-radius:2rem;font-weight:900;font-size:0.75rem;">GUIDE ${guide}</span>
            </div>
        </div>

        <!-- بطاقات خطر الحريق والمخاطر الصحية -->
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;margin-bottom:0.75rem;">
            <div style="background:rgba(220,38,38,0.08);border:1px solid rgba(220,38,38,0.2);border-radius:1rem;padding:1rem;">
                <p style="color:rgba(220,38,38,0.6);font-size:0.625rem;text-transform:uppercase;font-weight:900;margin-bottom:0.5rem;">🔥 خطر الحريق</p>
                <p style="color:white;font-size:0.8rem;font-weight:700;line-height:1.6;">${fireRisk}</p>
            </div>
            <div style="background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.2);border-radius:1rem;padding:1rem;">
                <p style="color:rgba(245,158,11,0.6);font-size:0.625rem;text-transform:uppercase;font-weight:900;margin-bottom:0.5rem;">☣️ المخاطر الصحية</p>
                <p style="color:white;font-size:0.8rem;font-weight:700;line-height:1.6;">${healthRisk}</p>
            </div>
        </div>

        <!-- مسافات العزل -->
        <div style="background:rgba(6,182,212,0.08);border:1px solid rgba(6,182,212,0.2);border-radius:1rem;padding:1rem;margin-bottom:0.75rem;">
            <p style="color:rgba(6,182,212,0.6);font-size:0.625rem;text-transform:uppercase;font-weight:900;margin-bottom:0.75rem;">📏 مسافات العزل</p>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:0.5rem;text-align:center;">
                <div style="background:rgba(0,0,0,0.3);border-radius:0.75rem;padding:0.75rem;">
                    <p style="color:rgba(6,182,212,0.5);font-size:0.55rem;font-weight:900;text-transform:uppercase;margin-bottom:0.25rem;">أولي</p>
                    <p style="color:#22d3ee;font-size:0.875rem;font-weight:900;">${isoInit}</p>
                </div>
                <div style="background:rgba(0,0,0,0.3);border-radius:0.75rem;padding:0.75rem;">
                    <p style="color:rgba(6,182,212,0.5);font-size:0.55rem;font-weight:900;text-transform:uppercase;margin-bottom:0.25rem;">نهاري</p>
                    <p style="color:#22d3ee;font-size:0.875rem;font-weight:900;">${isoDay}</p>
                </div>
                <div style="background:rgba(0,0,0,0.3);border-radius:0.75rem;padding:0.75rem;">
                    <p style="color:rgba(6,182,212,0.5);font-size:0.55rem;font-weight:900;text-transform:uppercase;margin-bottom:0.25rem;">ليلي</p>
                    <p style="color:#22d3ee;font-size:0.875rem;font-weight:900;">${isoNight}</p>
                </div>
            </div>
        </div>

        <!-- معدات الوقاية -->
        <div style="background:rgba(16,185,129,0.08);border:1px solid rgba(16,185,129,0.2);border-radius:1rem;padding:1rem;margin-bottom:0.75rem;">
            <p style="color:rgba(16,185,129,0.6);font-size:0.625rem;text-transform:uppercase;font-weight:900;margin-bottom:0.5rem;">🦺 معدات الوقاية الشخصية</p>
            <p style="color:white;font-size:0.8rem;font-weight:700;line-height:1.6;">${ppe}</p>
        </div>

        <!-- عامل الإطفاء -->
        ${extAgent !== '—' ? `<div style="background:rgba(239,68,68,0.08);border:1px solid rgba(239,68,68,0.2);border-radius:1rem;padding:1rem;margin-bottom:0.75rem;">
            <p style="color:rgba(239,68,68,0.6);font-size:0.625rem;text-transform:uppercase;font-weight:900;margin-bottom:0.5rem;">🚒 عامل الإطفاء</p>
            <p style="color:white;font-size:0.8rem;font-weight:700;line-height:1.6;">${extAgent}</p>
        </div>` : ''}

        <!-- الاستجابة للتسرب -->
        ${spillResp !== '—' ? `<div style="background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.2);border-radius:1rem;padding:1rem;margin-bottom:0.75rem;">
            <p style="color:rgba(245,158,11,0.6);font-size:0.625rem;text-transform:uppercase;font-weight:900;margin-bottom:0.5rem;">🧹 الاستجابة للتسرب</p>
            <p style="color:white;font-size:0.8rem;font-weight:700;line-height:1.6;">${spillResp}</p>
        </div>` : ''}

        <!-- التداول والتخزين -->
        ${handling !== '—' ? `<div style="background:rgba(139,92,246,0.08);border:1px solid rgba(139,92,246,0.2);border-radius:1rem;padding:1rem;margin-bottom:0.75rem;">
            <p style="color:rgba(139,92,246,0.6);font-size:0.625rem;text-transform:uppercase;font-weight:900;margin-bottom:0.5rem;">📦 التداول والتخزين</p>
            <p style="color:white;font-size:0.8rem;font-weight:700;line-height:1.6;">${handling}</p>
        </div>` : ''}

        <!-- الاستخدامات -->
        ${uses.length > 0 ? `<div style="background:rgba(59,130,246,0.08);border:1px solid rgba(59,130,246,0.2);border-radius:1rem;padding:1rem;margin-bottom:0.75rem;">
            <p style="color:rgba(59,130,246,0.6);font-size:0.625rem;text-transform:uppercase;font-weight:900;margin-bottom:0.75rem;">🔬 الاستخدامات الشائعة</p>
            <ul style="margin:0;padding:0;list-style:none;space-y:0.5rem;">
                ${uses.slice(0,4).map(u => `<li style="color:rgba(255,255,255,0.8);font-size:0.8rem;padding:0.4rem 0;border-bottom:1px solid rgba(255,255,255,0.05);">✦ ${u.trim()}</li>`).join('')}
            </ul>
        </div>` : ''}

        <!-- تذييل -->
        <div style="text-align:center;padding:1rem;">
            <p style="color:rgba(255,255,255,0.15);font-size:0.625rem;font-family:monospace;">ERG SYSTEM — الدفاع المدني الأردني</p>
            <p style="color:rgba(220,38,38,0.3);font-size:0.625rem;margin-top:0.25rem;">⚠️ هذه المعلومات للاستخدام الميداني فقط</p>
        </div>
    </div>`;
};



// ===== QR Code للمواد =====
window.generateMaterialQR = (un, name) => {
    if (window.featDenied('qrCode')) return;
    const modal = document.createElement('div');
    modal.id = 'qrModal';
        modal.className = 'lux-modal-cyan';
    modal.style.cssText = 'position:fixed;inset:0;z-index:999999;display:flex;align-items:center;justify-content:center;padding:1rem;';
    const url = `${location.href.split('?')[0]}?un=${un}`;
    modal.innerHTML = `
        <div style="background:linear-gradient(145deg,#0e0b1a,#080814);border:1px solid rgba(139,92,246,0.3);border-radius:2rem;padding:2rem;max-width:340px;width:100%;text-align:center;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.5rem;">
                <button onclick="document.getElementById('qrModal').remove()" style="background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:0.75rem;width:2rem;height:2rem;color:rgba(255,255,255,0.4);cursor:pointer;font-size:0.875rem;">✕</button>
                <div>
                    <p style="color:white;font-weight:900;font-size:0.875rem;">QR المادة الخطرة</p>
                    <p style="color:rgba(139,92,246,0.6);font-size:0.625rem;font-family:monospace;text-transform:uppercase;">Hazmat QR Code</p>
                </div>
                <div style="width:2rem;"></div>
            </div>
            <div id="qrContainer" style="background:white;border-radius:1rem;padding:1rem;margin-bottom:1rem;display:flex;justify-content:center;"></div>
            <p style="color:#a78bfa;font-weight:900;font-size:0.875rem;margin-bottom:0.25rem;">${esc(name)}</p>
            <p style="color:rgba(255,255,255,0.4);font-size:0.75rem;font-family:monospace;">UN ${un}</p>
            <p style="color:rgba(255,255,255,0.2);font-size:0.625rem;margin-top:0.5rem;word-break:break-all;">${url}</p>
            <button onclick="
                const img = document.querySelector('#qrContainer img');
                if (img) {
                    const a = document.createElement('a');
                    a.href = img.src;
                    a.download = 'QR_UN${un}.png';
                    a.click();
                }" style="margin-top:1rem;width:100%;padding:0.75rem;border-radius:1rem;background:rgba(139,92,246,0.2);border:1px solid rgba(139,92,246,0.4);color:#a78bfa;font-weight:900;font-size:0.75rem;cursor:pointer;">
                ⬇️ تحميل QR
            </button>
        </div>`;
    document.body.appendChild(modal);

    // توليد QR باستخدام مكتبة خارجية
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';
    script.onload = () => {
        new QRCode(document.getElementById('qrContainer'), {
            text: url,
            width: 200,
            height: 200,
            colorDark: '#1e1b4b',
            colorLight: '#ffffff',
            correctLevel: QRCode.CorrectLevel.H
        });
    };
    document.head.appendChild(script);
};



// ===== Barcode / QR Scanner =====
window.openBarcodeScanner = () => {
    const modal = document.getElementById('barcodeScannerModal');
    if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
    window.startBarcodeStream();
};

window.closeBarcodeScanner = () => {
    const modal = document.getElementById('barcodeScannerModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
    const video = document.getElementById('barcodeVideo');
    if (video?.srcObject) {
        video.srcObject.getTracks().forEach(t => t.stop());
        video.srcObject = null;
    }
    if (window._barcodeInterval) { clearInterval(window._barcodeInterval); window._barcodeInterval = null; }
};

window.startBarcodeStream = async () => {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        const video = document.getElementById('barcodeVideo');
        if (video) { video.srcObject = stream; video.play(); }

        if (!('BarcodeDetector' in window)) {
            document.getElementById('barcodeScanStatus').textContent = '⚠️ المتصفح لا يدعم المسح التلقائي — أدخل الرقم يدوياً';
            return;
        }

        const detector = new BarcodeDetector({ formats: ['qr_code', 'code_128', 'ean_13', 'code_39'] });
        window._barcodeInterval = setInterval(async () => {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                canvas.getContext('2d').drawImage(video, 0, 0);
                const barcodes = await detector.detect(canvas);
                if (barcodes.length > 0) {
                    const code = barcodes[0].rawValue;
                    document.getElementById('barcodeScanStatus').textContent = `✅ تم المسح: ${code}`;
                    clearInterval(window._barcodeInterval);
                    window.closeBarcodeScanner();
                    // البحث التلقائي بالكود الممسوح
                    const sInput = document.getElementById('sInput');
                    if (sInput) {
                        sInput.value = code;
                        window.handleSearch();
                        window.showNotif(`✅ تم مسح الكود: ${code}`, 'success');
                    }
                }
            } catch(e) {}
        }, 500);
    } catch(e) {
        document.getElementById('barcodeScanStatus').textContent = '⛔ لا يمكن الوصول للكاميرا';
    }
};


window.switchChatRoom = () => {
    const sel = document.getElementById('chatTargetSelect');
    if (!sel) return;
    window._activeChatKey = sel.value;
    window.loadChatMessages(sel.value);
};

window.sendMaintenanceAlert = async () => {
    window.showConfirm('تنبيه صيانة', 'إرسال تنبيه صيانة لجميع القادة؟', async () => {
        try {
            await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'chats', 'MASTER_BROADCAST', 'messages'), {
                text: '🔧 تنبيه: التطبيق قيد الصيانة والتحديث حالياً. نعتذر عن أي انقطاع مؤقت.',
                senderId: 'MASTER',
                senderName: '🛡️ الدعم والصيانة - الإدارة',
                senderRole: 'master',
                timestamp: Date.now()
            });
            window.showNotif('✅ تم إرسال تنبيه الصيانة لجميع القادة', 'success');
        } catch(e) { window.showNotif('❌ فشل الإرسال', 'error'); }
    });
};

window.populateChatLeaders = () => {
    const sel = document.getElementById('chatTargetSelect');
    if (!sel) return;
    const leaders = window.subscribers || [];
    const options = `<option value="MASTER_BROADCAST">📢 جميع القادة (بث عام)</option>` +
        leaders.map(l => `<option value="${esc(l.subKey || l.id)}">👤 ${esc(l.ownerName)}</option>`).join('');
    sel.innerHTML = options;
};

window.toggleChat = () => {
    if (window.featDenied('internalChat')) return;
    const win = document.getElementById('winChat');
    if (win && !win.classList.contains('hidden')) {
        window.closeChat();
    } else {
        window.openChat();
    }
};


// ===== المحادثة الداخلية =====
window.openChat = () => {
    if (!window.featOn('internalChat')) return;
    const win = document.getElementById('winChat');
    if (win) {
        win.classList.remove('hidden');
        win.classList.add('flex');
        win.style.display = 'flex';
    }

    // إظهار شريط التحكم للمدير فقط
    const masterControls = document.getElementById('masterChatControls');
    if (masterControls) {
        if (window.userRole === 'master') {
            masterControls.classList.remove('hidden');
            window.populateChatLeaders();
        } else {
            masterControls.classList.add('hidden');
        }
    }

    if (window.userRole === 'leader') {
        // للقائد: أظهر تبويبين — قناة المدير + قناة الفريق
        window.openLeaderChat('broadcast'); // افتراحياً يبدأ بقناة المدير
    } else {
        const chatTitle = document.getElementById('chatRoomTitle');
        if (chatTitle) chatTitle.textContent = window.userRole === 'master'
            ? '📢 القناة العامة — جميع القادة'
            : '💬 قناة القائد';
        window.loadChatMessages();
    }
};

// فتح قناة محددة للقائد
window.openLeaderChat = (type) => {
// إظهار التبويبين للقائد فقط
    const tabs = document.getElementById('leaderChatTabs');
    if (tabs) tabs.classList.replace('hidden', 'flex');    
    const chatTitle = document.getElementById('chatRoomTitle');

    // تحديث التبويبات
    const tabBroadcast = document.getElementById('leaderChatTabBroadcast');
    const tabTeam = document.getElementById('leaderChatTabTeam');
    if (tabBroadcast && tabTeam) {
        if (type === 'broadcast') {
            tabBroadcast.style.background = 'rgba(16,185,129,0.2)';
            tabBroadcast.style.color = '#10b981';
            tabTeam.style.background = 'transparent';
            tabTeam.style.color = '#6b7280';
        } else {
            tabTeam.style.background = 'rgba(99,102,241,0.2)';
            tabTeam.style.color = '#818cf8';
            tabBroadcast.style.background = 'transparent';
            tabBroadcast.style.color = '#6b7280';
        }
    }

    if (type === 'broadcast') {
        if (chatTitle) chatTitle.textContent = '📢 رسائل الدعم والصيانة - الإدارة';
        window.loadChatMessages('MASTER_BROADCAST');
        // مسح شارة الإشعار
        window.savePref('chat_seen_MASTER_BROADCAST', Date.now());
        const badge = document.getElementById('chatUnreadBadge');
        if (badge) badge.classList.add('hidden');
        const chatBadge = document.getElementById('chatBadge');
        if (chatBadge) chatBadge.classList.add('hidden');
    } else {
        if (chatTitle) chatTitle.textContent = '👥 قناة فريقي';
        window.loadChatMessages(window.activeSubKey);
    }
};


window.closeChat = () => {
    const win = document.getElementById('winChat');
    if (win) {
        win.classList.add('hidden');
        win.classList.remove('flex');
        win.style.display = 'none';
    }
    if (window._chatListener) { window._chatListener(); window._chatListener = null; }
};

window.loadChatMessages = (roomKey = null) => {
    const container = document.getElementById('chatMessages');
    if (!container) return;

    // تحديد غرفة المحادثة
    let chatKey;
    if (window.userRole === 'master') {
        chatKey = 'MASTER_BROADCAST'; // قناة المدير العامة
    } else if (window.userRole === 'leader') {
        chatKey = roomKey || window.activeSubKey; // قناة القائد مع فريقه
    } else if (window.userRole === 'member') {
        chatKey = window.activeParentKey; // القائد الخاص بالعضو
    } else {
        return;
    }
    if (!chatKey) return;
    window._activeChatKey = chatKey;

    if (window._chatListener) window._chatListener();
    let lastSeenTimestamp = parseInt(localStorage.getItem(`chat_seen_${chatKey}`) || '0');

    window._chatListener = onSnapshot(
        query(collection(db, 'artifacts', appId, 'public', 'data', 'chats', chatKey, 'messages')),
        (snap) => {
            const msgs = snap.docs.map(d => d.data()).sort((a, b) => a.timestamp - b.timestamp);
            const myId = window.activeSubKey || window.activeParentKey;
            const chatWin = document.getElementById('winChat');
            const isOpen = chatWin && !chatWin.classList.contains('hidden');

            // حساب الرسائل غير المقروءة
            const unread = msgs.filter(m => m.timestamp > lastSeenTimestamp && m.senderId !== myId);
            if (unread.length > 0 && !isOpen) {
                // تحديث شارة الإشعار
                const badge = document.getElementById('chatUnreadBadge');
                if (badge) { badge.textContent = unread.length; badge.classList.remove('hidden'); }
                // صوت تنبيه خفيف
                try {
                    const ctx = new AudioContext();
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.connect(gain); gain.connect(ctx.destination);
                    osc.frequency.setValueAtTime(520, ctx.currentTime);
                    gain.gain.setValueAtTime(0.1, ctx.currentTime);
                    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
                    osc.start(); osc.stop(ctx.currentTime + 0.3);
                } catch(e) {}
            }
            if (isOpen) {
                // تحديث وقت القراءة
                lastSeenTimestamp = Date.now();
                window.savePref(`chat_seen_${chatKey}`, lastSeenTimestamp);
                const badge = document.getElementById('chatUnreadBadge');
                if (badge) badge.classList.add('hidden');
            }

            container.innerHTML = msgs.map(m => {
                const isMe = m.senderId === myId;
                const isNew = m.timestamp > lastSeenTimestamp && !isMe;
                return `
                <div class="flex ${isMe ? 'justify-start' : 'justify-end'} items-end gap-2">
                    <div class="${isMe ? 'chat-bubble-in' : 'chat-bubble-out'} ${isNew ? 'ring-1 ring-emerald-500/40' : ''}">
                        <p class="text-[10px] font-black ${isMe ? 'text-blue-400' : 'text-emerald-400'} mb-1">${esc(m.senderName||'مجهول')}</p>
                        <p class="font-bold">${esc(m.text)}</p>
                        <p class="chat-time text-left">${new Date(m.timestamp).toLocaleTimeString('ar-SA',{hour:'2-digit',minute:'2-digit'})}</p>
                    </div>
                </div>`;
            }).join('');
            container.scrollTop = container.scrollHeight;
        }
    );
};



window.listenMasterBroadcast = () => {
    if (window.userRole !== 'leader') return;
    window._masterChatListener && window._masterChatListener();
    window._masterChatListener = onSnapshot(
        query(collection(db, 'artifacts', appId, 'public', 'data', 'chats', 'MASTER_BROADCAST', 'messages')),
        (snap) => {
            const msgs = snap.docs.map(d => d.data());
            const lastSeen = parseInt(localStorage.getItem('chat_seen_MASTER_BROADCAST') || '0');
            const unread = msgs.filter(m => m.timestamp > lastSeen && m.senderId !== window.activeSubKey);
            if (unread.length > 0) {
                const badge = document.getElementById('chatBadge');
                if (badge) { badge.textContent = unread.length; badge.classList.remove('hidden'); }
                const chatUnread = document.getElementById('chatUnreadBadge');
                if (chatUnread) { chatUnread.textContent = unread.length; chatUnread.classList.remove('hidden'); }
            }
        }
    );
};

window.sendChatMessage = async () => {
    const input = document.getElementById('chatInput');
    const text = input?.value.trim();
    if (!text) return;
    const chatKey = window._activeChatKey;
    if (!chatKey) return;
    try {
        input.value = '';
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'chats', chatKey, 'messages'), {
            text,
            senderId: window.userRole === 'master' ? 'MASTER' : (window.activeSubKey || window.activeParentKey || 'unknown'),
            senderName: window.userRole === 'master' ? '🛡️ الدعم والصيانة - الإدارة' : (window.myLeaderName || window.myMemberName || 'مستخدم'),
            senderRole: window.userRole,
            timestamp: Date.now()
        });
    } catch(e) { console.warn('Chat error:', e); }
};

// ===== سجل العمليات =====
window.logActivity = async (action, details) => {
    if (!auth.currentUser) return;
    try {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'activity_log'), {
            action: action,
            details: details,
            role: window.userRole || 'unknown',
            timestamp: Date.now()
        });
    } catch(e) { console.warn('Log failed:', e); }
};

window.loadActivityLog = async () => {
    if (window.userRole !== 'master') return;
    const container = document.getElementById('activityLogCont');
    if (!container) return;
    container.innerHTML = `<div class="text-center text-slate-500 py-6 animate-pulse font-black">جاري التحميل...</div>`;
    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'activity_log'));
        const logs = snap.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .sort((a, b) => b.timestamp - a.timestamp)
            .slice(0, 50);
        if (logs.length === 0) {
            container.innerHTML = `<p class="text-slate-500 text-center italic py-6 font-black">لا توجد عمليات مسجلة بعد</p>`;
            return;
        }
        const icons = { login:'🔐', approve:'✅', reject:'❌', add_sub:'➕', delete:'🗑️', edit:'✏️' };
        container.innerHTML = logs.map(log => `
            <div class="flex items-center gap-4 p-4 bg-white/5 rounded-2xl border border-white/5 hover:bg-white/10 transition-all">
                <div class="w-10 h-10 bg-black/40 rounded-xl flex items-center justify-center flex-shrink-0 text-xl">
                    ${icons[log.action] || '📋'}
                </div>
                <div class="flex-1 text-right">
                    <p class="text-white font-black text-sm">${esc(log.details || log.action)}</p>
                    <p class="text-slate-500 text-xs font-bold mt-0.5">${new Date(log.timestamp).toLocaleString('ar-SA')}</p>
                </div>
                <span class="text-[10px] font-black px-2 py-1 rounded-full ${log.role === 'master' ? 'bg-amber-500/20 text-amber-400' : 'bg-emerald-500/20 text-emerald-400'}">
                    ${log.role === 'master' ? 'مدير' : 'قائد'}
                </span>
            </div>
        `).join('');
    } catch(e) {
        container.innerHTML = `<p class="text-rose-400 text-center font-black py-6">فشل في تحميل السجل</p>`;
    }
};


// سجل العمليات الأمنية (لقسم أمان النظام) — يعرض العمليات الحساسة فقط
window.loadSecurityLog = async () => {
    const container = document.getElementById('securityLogCont');
    if (!container) return;
    container.innerHTML = `<div class="text-center text-slate-500 py-6 animate-pulse font-black">جاري التحميل...</div>`;
    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'activity_log'));
        const securityActions = ['master_key_change', 'totp_regen', 'erg_full_wipe', 'erg_upload', 'guides_upload', 'rules_update', 'login'];

        const logs = snap.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .filter(l => securityActions.includes(l.action))
            .sort((a, b) => b.timestamp - a.timestamp)
            .slice(0, 30);

        if (logs.length === 0) {
            container.innerHTML = `<p class="text-slate-500 text-center italic py-6 font-black">لا توجد عمليات أمنية مسجلة بعد</p>`;
            return;
        }

        const icons = {
            master_key_change: '🛡️', totp_regen: '🔑', erg_full_wipe: '🗑️',
            erg_upload: '📥', guides_upload: '📚', rules_update: '⚙️', login: '🔐'
        };

        container.innerHTML = logs.map(log => `
            <div class="flex items-center gap-4 p-4 bg-white/5 rounded-2xl border border-white/5 hover:bg-white/10 transition-all">
                <div class="w-10 h-10 bg-black/40 rounded-xl flex items-center justify-center flex-shrink-0 text-xl">
                    ${icons[log.action] || '📋'}
                </div>
                <div class="flex-1 text-right">
                    <p class="text-white font-black text-sm">${esc(log.details || log.action)}</p>
                    <p class="text-slate-500 text-xs font-bold mt-0.5">${new Date(log.timestamp).toLocaleString('ar-SA')}</p>
                </div>
                <span class="text-[10px] font-black px-2 py-1 rounded-full ${log.role === 'master' ? 'bg-amber-500/20 text-amber-400' : 'bg-emerald-500/20 text-emerald-400'}">
                    ${log.role === 'master' ? 'مدير' : 'قائد'}
                </span>
            </div>
        `).join('');
    } catch(e) {
        container.innerHTML = `<p class="text-rose-400 text-center font-black py-6">فشل في تحميل السجل</p>`;
    }
};

window.rejectRequest = async (reqId) => {
    window.showConfirm(
        "رفض الطلب",
        "هل تريد رفض هذا الطلب نهائياً؟",
        async () => {
            try {
                await updateDoc(
                    doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId),
                    { status: 'Rejected', rejectedAt: Date.now() }
                );
                window.logActivity('reject', `تم رفض الطلب: ${reqId}`);
                window.showNotif("تم رفع الطلب", "info");
                window.loadPendingRequests();

            } catch(e) {
                window.showNotif("فشل في الرفض", "error");
            }
        }
    );

};




// ===== محرك لوحة الإحصاء =====
window.refreshDashboard = async () => {
    // جلب البيانات من Firebase إذا لم تكن محملة (مفلترة حسب الصلاحية)
    if (!window.allReports?.length) {
        try {
            const reportsColl = collection(db, 'artifacts', appId, 'public', 'data', 'reports');
            const reportsQ = (window.userRole === 'leader')
                ? query(reportsColl, where('parentKey', '==', window.activeKey))
                : reportsColl;
            const snap = await getDocs(reportsQ);
             window.allReports = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(r => r.type !== 'position');
        } catch(e) {}
    }
    if (!window.subscribers?.length && window.userRole === 'master') {
        try {
            const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'subscribers'));
            window.subscribers = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        } catch(e) {}
    }
    if (!window.teamMembers?.length) {
        try {
            const teamColl = collection(db, 'artifacts', appId, 'public', 'data', 'team_keys');
            const teamQ = (window.userRole === 'leader')
                ? query(teamColl, where('parentKey', '==', window.activeKey))
                : teamColl;
            const snap = await getDocs(teamQ);
            window.teamMembers = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        } catch(e) {}
    }

    const isLeaderView = window.userRole === 'leader';

    let reports  = window.allReports  || [];
    let members  = window.teamMembers || [];
    const subs     = window.subscribers || [];
    const materials= window.appData     || [];

    // القائد يشوف فقط بيانات فريقه هو — مو بيانات النظام كامل
    if (isLeaderView) {
        reports = reports.filter(r => (window._myScopeKeys || [window.activeKey]).includes(r.parentKey));
        members = members.filter(m => (window._myScopeKeys || [window.activeKey]).includes(m.parentKey));
    }

    const high   = reports.filter(r => r.priority === 'high').length;
    const normal = reports.filter(r => r.priority === 'normal').length;
    const active = members.length;
    const total  = subs.length;

    // إخفاء بطاقة "القادة المفعلون" عن القائد — معلومة إدارية حصرية للمدير
    const subsCard = document.getElementById('dashSubsCard');
    if (subsCard) subsCard.style.display = isLeaderView ? 'none' : '';

    // إخفاء "المواد المسجلة" و"توزيع المواد" عن القائد — بيانات مرجعية عامة للنظام كامل
    const materialsCard = document.getElementById('dashMaterialsCard');
    if (materialsCard) materialsCard.style.display = isLeaderView ? 'none' : '';
    const classesSection = document.getElementById('dashClassesSection');
    if (classesSection) classesSection.style.display = isLeaderView ? 'none' : '';

    const el = (id) => document.getElementById(id);
    const set = (id, val) => { if(el(id)) el(id).textContent = val; };

    set('dash_reports',   reports.length);
    set('dash_high',      high);
    set('dash_normal',    normal);
    set('dash_members',   active);
    set('dash_subs',      total);
    set('dash_materials', materials.length);

    // توزيع المواد حسب التصنيف الدولي (للمدير فقط)
    const classesBox = el('dash_classes');
    if (classesBox && !isLeaderView) {
        const classColors = {
            '1':'#ef4444','2':'#3b82f6','3':'#f59e0b',
            '4':'#8b5cf6','5':'#10b981','6':'#ec4899',
            '7':'#06b6d4','8':'#f97316','9':'#64748b'
        };
        const classCounts = {};
        materials.forEach(m => {
            const c = String(m.class || '9').charAt(0);
            classCounts[c] = (classCounts[c] || 0) + 1;
        });
        const sortedClasses = Object.entries(classCounts).sort((a,b) => b[1]-a[1]);
        classesBox.innerHTML = sortedClasses.length ? sortedClasses.map(([cls, cnt]) => `
            <div class="rounded-2xl p-3 text-center" style="background:${classColors[cls]||'#64748b'}18; border:1px solid ${classColors[cls]||'#64748b'}44;">
                <div class="text-2xl font-black" style="color:${classColors[cls]||'#94a3b8'};">${cnt}</div>
                <div class="text-[9px] font-black uppercase text-slate-500 mt-1">فئة ${cls}</div>
            </div>
        `).join('') : `<div class="col-span-full text-center text-slate-500 italic p-4">لا توجد بيانات مواد بعد</div>`;
    }

    // مؤشر انتهاء الاشتراك (للقائد فقط)
    const subBanner = document.getElementById('dashSubscriptionBanner');
    if (subBanner) {
        if (isLeaderView) {
            const mySub = subs.find(s => s.id === window.activeKey);
            const daysText = document.getElementById('dashSubDaysText');
            const daysBar = document.getElementById('dashSubDaysBar');
            if (mySub && mySub.expiryDate) {
                const daysLeft = Math.ceil((mySub.expiryDate - Date.now()) / (1000*60*60*24));
                subBanner.classList.remove('hidden');
                if (daysLeft < 0) {
                    if (daysText) daysText.textContent = '⛔ الاشتراك منتهي';
                    if (daysBar) { daysBar.style.width = '0%'; daysBar.style.background = '#ef4444'; }
                } else {
                    if (daysText) daysText.textContent = `متبقي ${daysLeft} يوم على انتهاء الاشتراك`;
                    const pct = Math.min(100, Math.max(4, (daysLeft/30)*100));
                    if (daysBar) {
                        daysBar.style.width = pct + '%';
                        daysBar.style.background = daysLeft <= 7
                            ? 'linear-gradient(90deg,#dc2626,#ef4444)'
                            : 'linear-gradient(90deg,#d97706,#f59e0b)';
                    }
                }
            } else {
                subBanner.classList.add('hidden');
            }
        } else {
            subBanner.classList.add('hidden');
        }
    }

    // رسم مخطط البلاغات (دائري)
    const pieCanvas = el('chartPie');
    if (pieCanvas && reports.length > 0) {
        const ctx = pieCanvas.getContext('2d');
        const cx = pieCanvas.width / 2, cy = pieCanvas.height / 2, r = 80;
        ctx.clearRect(0, 0, pieCanvas.width, pieCanvas.height);
        const slices = [
            { value: high,   color: '#ef4444', label: 'عاجل' },
            { value: normal, color: '#22c55e', label: 'عادي' }
        ];
        let start = -Math.PI / 2;
        slices.forEach(s => {
            if (s.value === 0) return;
            const angle = (s.value / reports.length) * 2 * Math.PI;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.arc(cx, cy, r, start, start + angle);
            ctx.closePath();
            ctx.fillStyle = s.color;
            ctx.fill();
            start += angle;
        });
        // دائرة وسط
        ctx.beginPath();
        ctx.arc(cx, cy, 45, 0, 2 * Math.PI);
        ctx.fillStyle = '#020205';
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 20px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(reports.length, cx, cy);
    } else if (pieCanvas) {
        const ctx = pieCanvas.getContext('2d');
        ctx.clearRect(0, 0, pieCanvas.width, pieCanvas.height);
        ctx.beginPath();
        ctx.arc(pieCanvas.width/2, pieCanvas.height/2, 80, 0, 2*Math.PI);
        ctx.fillStyle = '#1e293b';
        ctx.fill();
        ctx.fillStyle = '#475569';
        ctx.font = 'bold 14px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('لا توجد بلاغات', pieCanvas.width/2, pieCanvas.height/2);
    }

    // رسم مخطط النشاط (شريطي - آخر 7 أيام)
    const barCanvas = el('chartBar');
    if (barCanvas) {
        const ctx = barCanvas.getContext('2d');
        ctx.clearRect(0, 0, barCanvas.width, barCanvas.height);
        const days = [];
        for (let i = 6; i >= 0; i--) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            days.push({
                label: d.toLocaleDateString('ar-SA', { weekday: 'short' }),
                count: reports.filter(r => {
                    const rd = new Date(r.timestamp);
                    return rd.toDateString() === d.toDateString();
                }).length
            });
        }
        const maxVal = Math.max(...days.map(d => d.count), 1);
        const barW = (barCanvas.width - 60) / 7;
        const chartH = barCanvas.height - 40;
        days.forEach((d, i) => {
            const barH = (d.count / maxVal) * chartH;
            const x = 30 + i * barW + barW * 0.1;
            const y = chartH - barH;
            const grad = ctx.createLinearGradient(0, y, 0, chartH);
            grad.addColorStop(0, '#6366f1');
            grad.addColorStop(1, '#312e81');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.roundRect(x, y, barW * 0.8, barH, [6, 6, 0, 0]);
            ctx.fill();
            ctx.fillStyle = '#64748b';
            ctx.font = '10px Arial';
            ctx.textAlign = 'center';
            ctx.fillText(d.label, x + barW * 0.4, barCanvas.height - 8);
            if (d.count > 0) {
                ctx.fillStyle = '#fff';
                ctx.fillText(d.count, x + barW * 0.4, y - 6);
            }
        });
    }

    window.showNotif('تم تحديث لوحة الإحصاء', 'success');
};

// تحديث تلقائي عند فتح اللوحة
const _origOpenWin = window.openWin;
window.openWin = (id) => {
    _origOpenWin(id);
if (id === 'winSubs') {
        setTimeout(window.renderNewLeaderFeatCheckboxes, 150);
        setTimeout(window.loadPackagesForAdminAdd, 200);
    }
if (id === 'winFinance') {
        setTimeout(window.renderPkgFeatCheckboxes, 150);
    }
if (id === 'winDashboard') {
        setTimeout(window.refreshDashboard, 200);
        setTimeout(() => {
    window.loadPendingRequests();
    const actSec = document.getElementById('activitySection');
    if (actSec) actSec.classList.toggle('hidden', window.userRole !== 'master');
}, 300);

        // إظهار قسم الطلبات للمدير فقط
        const ps = null; // تم نقل الطلبات لنافذة المالية
        if (ps) ps.classList.toggle('hidden', window.userRole !== 'master');
    }

};

// إضافة اللوحة لقائمة الصلاحيات
const _origRenderLauncher = window.renderLauncher;
window.renderLauncher = () => {
    _origRenderLauncher();
    const D = (i, c) => {
        const e = document.getElementById(i);
        if (e) e.style.display = c ? 'flex' : 'none';
    };
    const M = window.userRole === 'master';
    const L = window.userRole === 'leader';
    // اللوحة تظهر للمدير والقائد فقط
    D('app_dashboard', M || L);
    // المالية للمدير فقط — إخفاء صريح في التجربة وعند القائد
    D('app_finance', M && !window.isTrial);
};



// ===================== تقييم مخاطر · تصاريح العمل (الدفعة 1) =====================
window.RISK_LEVELS = {
    low:      { label: 'منخفض', color: '#10b981', rank: 0, who: 'تلقائي عند اكتمال الشروط' },
    medium:   { label: 'متوسط', color: '#eab308', rank: 1, who: 'القائد' },
    high:     { label: 'عالٍ',  color: '#f97316', rank: 2, who: 'مالك الشركة' },
    critical: { label: 'حرج',   color: '#ef4444', rank: 3, who: 'المدير العام' }
};
window.RISK_ROLE_RANK = { member: 0, leader: 1, owner: 2, master: 3 };
window.RISK_ROLE_LABEL = { member: 'عضو', leader: 'قائد', owner: 'مالك الشركة', master: 'المدير العام' };
window.RISK_DEFAULT_VALIDITY_H = 12;
window.RISK_STATUS = {
    approved: { label: 'ساري', color: '#10b981' },
    pending:  { label: 'بانتظار الاعتماد', color: '#eab308' },
    rejected: { label: 'مرفوض', color: '#ef4444' },
    expired:  { label: 'منتهٍ', color: '#64748b' }
};

// مكتبة أولية مؤقتة — ستُنقل إلى Firestore عندما نبنيها معاً
window.RISK_WORK_TYPES = [
    { key: 'general', label: 'عمل عام روتيني', icon: '🛠️', level: 'low', conditions: [
        'تم إبلاغ المنفذين بخطوات العمل والأخطار المحتملة',
        'معدات الوقاية الشخصية الأساسية متوفرة ومرتداة',
        'منطقة العمل نظيفة ومخارج الطوارئ غير مسدودة',
        'الأدوات والمعدات سليمة وصالحة للاستخدام',
        'وسيلة الاتصال والإبلاغ عن الطوارئ متاحة'
    ] },
    { key: 'height', label: 'عمل بارتفاع', icon: '🪜', level: 'medium', conditions: [
        'خطة العمل بارتفاع وضوابط المخاطر معتمدة',
        'السقالات أو السلالم مفحوصة وثابتة ومؤمَّنة',
        'الحواجز والحافات والفتحات مؤمَّنة',
        'حزام الأمان الكامل ونقاط التثبيت مفحوصة',
        'منع مرور الأفراد أسفل منطقة العمل',
        'الظروف الجوية مناسبة (رياح، مطر)',
        'المنفذون مدرَّبون ومؤهلون للعمل بارتفاع'
    ] },
    { key: 'lifting', label: 'عمليات الرفع', icon: '🏗️', level: 'medium', conditions: [
        'خطة الرفع معدّة ومعتمدة للرفعات الحرجة',
        'الرافعة وملحقاتها لها سجلات فحص سارية',
        'الحبال والجنازير والخطافات مفحوصة قبل الاستخدام',
        'المشغّل ومشرف الرفع والإشاري مؤهلون ومعيَّنون',
        'الحمولة المقدّرة وثبات الأرض ومنطقة الحظر مؤكدة',
        'لا يوجد أي شخص تحت الحمولة المعلّقة'
    ] },
    { key: 'excavation', label: 'أعمال الحفر', icon: '⛏️', level: 'medium', conditions: [
        'تم التحقق من الخدمات المدفونة (كهرباء، مياه، غاز) قبل الحفر',
        'جوانب الحفر مدعومة أو مائلة بما يمنع الانهيار',
        'منطقة الحفر محاطة بحواجز وعلامات تحذير',
        'مواقع الآليات والمواد بعيدة عن حواف الحفر',
        'مدخل ومخرج آمن متوفر للعاملين'
    ] },
    { key: 'electrical', label: 'كهرباء وعزل LOTO', icon: '⚡', level: 'high', conditions: [
        'العزل والقفل والتعليق (LOTO) مطبّق على مصدر الطاقة',
        'تم التأكد من انعدام الجهد بجهاز قياس صالح',
        'الأعمال الكهربائية يؤديها فنيون مؤهلون ومصرّح لهم فقط',
        'الكابلات والأفياش والعدد اليدوية سليمة',
        'التأريض وحماية التيار المتسرب متوفران',
        'اللوحات مؤمّنة ومعرّفة ويمكن الوصول إليها',
        'وسيلة إطفاء مناسبة للحرائق الكهربائية متوفرة'
    ] },
    { key: 'hot', label: 'أعمال ساخنة', icon: '🔥', level: 'high', conditions: [
        'تصريح الأعمال الساخنة واختبار الغازات مكتملان',
        'المواد القابلة للاشتعال أُزيلت أو حُميت من الشرر',
        'طفايات الحريق متوفرة وفي متناول اليد',
        'معدات اللحام والخراطيم وحماية ارتداد اللهب مفحوصة',
        'أسطوانات الغاز مؤمّنة ومفصولة ومعرّفة',
        'مراقب حريق معيَّن ويبقى بعد انتهاء العمل للمدة المحددة'
    ] },
    { key: 'confined', label: 'الأماكن المغلقة', icon: '🕳️', level: 'high', conditions: [
        'تصريح دخول المكان المغلق والعزل مكتملان',
        'تم فحص الجو بجهاز معايَر (أكسجين، غازات سامة، قابلة للاشتعال)',
        'مراقب خارجي معيَّن واتصال دائم مع الداخلين',
        'خطة الإنقاذ ومعدات الإنقاذ جاهزة',
        'التهوية الكافية مؤمّنة',
        'الداخلون مدرَّبون ولائقون للدخول',
        'الإضاءة آمنة ومناسبة للمكان'
    ] }
];

window._risk = { permits: [], unsub: null, wiz: null, memberCompany: '', validityHours: 0 };

window.riskAllowed = () => {
    const r = window.userRole;
    if (r === 'master') return true;
    if (r === 'leader') return window.featOn('risk');
    if (r === 'member') return window.featOn('riskPermit');
    return false;
};

window.riskCtx = () => {
    const r = window.userRole;
    if (r === 'master') return { role: 'master', uid: 'MASTER_SESSION', name: 'المدير العام', companyId: '', leaderId: '' };
    if (r === 'leader') return {
        role: window.isCompanyOwner === true ? 'owner' : 'leader',
        uid: window.activeKey, name: window.myLeaderName || 'قائد',
        companyId: window.myCompanyId || window.activeKey, leaderId: window.activeKey
    };
    return {
        role: 'member', uid: window.activeKey, name: window.myMemberName || 'عضو',
        companyId: window._risk.memberCompany || window.activeParentKey || '', leaderId: window.activeParentKey || ''
    };
};

window.riskAuth = (level, role) => window.RISK_ROLE_RANK[role] >= window.RISK_LEVELS[level].rank;
window.riskStatus = (p) => (p.status === 'approved' && p.expiresAt && p.expiresAt < Date.now()) ? 'expired' : p.status;
window.riskLeft = (p) => {
    const ms = (p.expiresAt || 0) - Date.now();
    if (ms <= 0) return '';
    const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
    return h > 0 ? `${h} س ${m} د` : `${m} د`;
};

window.riskTryOpen = () => {
    if (!window.riskAllowed()) return window.showNotif('هذه الميزة غير مفعّلة في باقتك', 'error');
    window.openWin('winRiskPermits');
};

window.riskClose = () => {
    const el = document.getElementById('winRiskPermits');
    if (window.userRole === 'member') {
        el?.classList.add('hidden'); el?.classList.remove('flex');
        window.openWin('winERG');
    } else {
        window.closeWin('winRiskPermits');
    }
};

window.riskUnlisten = () => { if (window._risk.unsub) { window._risk.unsub(); window._risk.unsub = null; } };

window.riskListen = () => {
    window.riskUnlisten();
    const c = window.riskCtx();
    const col = collection(db, 'artifacts', appId, 'public', 'data', 'risk_permits');
    let q, scope;
    if (c.role === 'master')      { q = col; scope = 'كل الشركات'; }
    else if (c.role === 'owner')  { q = query(col, where('companyId', '==', c.companyId)); scope = 'كل تصاريح شركتك'; }
    else if (c.role === 'leader') { q = query(col, where('leaderId', '==', c.leaderId)); scope = 'تصاريح فريقك'; }
    else                          { q = query(col, where('requesterId', '==', c.uid)); scope = 'تصاريحك'; }
    const lbl = document.getElementById('riskScopeLabel');
    if (lbl) lbl.textContent = scope;
    window._risk.unsub = onSnapshot(q, snap => {
        window._risk.permits = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        window.riskRender();
    }, err => {
        console.warn('risk listen', err);
        window.showNotif('تعذر تحميل التصاريح، تحقق من الصلاحيات', 'error');
    });
    window.riskRender();
};

window.riskOnShow = async () => {
    document.getElementById('riskMemberFab')?.classList.add('hidden');
        if (window.userRole === 'member' && !window._risk.memberCompany) {
        try {
            const t = await auth.currentUser.getIdTokenResult();
            window._risk.memberCompany = t.claims.companyId || '';
        } catch (e) { console.warn('risk member company', e); }
    }
    window.riskListen();
};

window.riskRender = () => {
    const ps = window._risk.permits || [];
    const cnt = { approved: 0, pending: 0, expired: 0, rejected: 0 };
    ps.forEach(p => { const s = window.riskStatus(p); if (cnt[s] !== undefined) cnt[s]++; });
    const st = document.getElementById('riskStats');
    if (st) st.innerHTML = ['approved', 'pending', 'expired', 'rejected'].map(k => {
        const m = window.RISK_STATUS[k];
        return `<div class="rounded-2xl p-4 text-center" style="background:${m.color}1a;border:1px solid ${m.color}40;"><p class="text-2xl font-black" style="color:${m.color}">${cnt[k]}</p><p class="text-[11px] font-black text-slate-300 mt-1">${m.label}</p></div>`;
    }).join('');
    const list = document.getElementById('riskList');
    if (!list) return;
    if (!ps.length) {
        list.innerHTML = '<p class="text-center text-slate-600 text-sm py-12 md:col-span-2">لا توجد تصاريح بعد. اضغط «طلب تصريح جديد» للبدء.</p>';
        return;
    }
    list.innerHTML = ps.map(p => {
        const s = window.riskStatus(p), sm = window.RISK_STATUS[s] || window.RISK_STATUS.pending;
        const lv = window.RISK_LEVELS[p.level] || window.RISK_LEVELS.low;
        const t = window.RISK_WORK_TYPES.find(x => x.key === p.workTypeKey);
        const left = s === 'approved' ? window.riskLeft(p) : '';
        return `<div class="rounded-2xl p-4" style="background:linear-gradient(160deg,rgba(255,255,255,0.06),rgba(255,255,255,0.015));border:1px solid ${sm.color}55;">
            <div class="flex items-center justify-between mb-2">
                <span class="text-[10px] px-2.5 py-1 rounded-full font-black" style="background:${sm.color}26;color:${sm.color}">${sm.label}${left ? ' · ' + left : ''}</span>
                <span class="text-slate-500 text-[10px] font-mono">${esc(p.permitNo || '')}</span>
            </div>
            <p class="text-white font-black text-sm">${t ? t.icon : '📋'} ${esc(p.workTypeLabel || '')}</p>
            <p class="text-slate-400 text-xs mt-1">📍 ${esc(p.location || '—')}</p>
            <div class="flex items-center justify-between mt-2">
                <span class="text-[10px] px-2 py-0.5 rounded-full font-black" style="background:${lv.color}26;color:${lv.color}">خطورة ${lv.label}</span>
                <span class="text-slate-500 text-[10px]">${esc(p.requesterName || '')} · ${window.RISK_ROLE_LABEL[p.requesterRole] || ''}</span>
            </div>
        </div>`;
    }).join('');
};

// ---------- معالج طلب التصريح ----------
window.riskNewPermit = () => {
    if (!window.riskAllowed()) return window.showNotif('هذه الميزة غير مفعّلة في باقتك', 'error');
    window._risk.wiz = { step: 1, typeKey: '', location: '', task: '', desc: '', workers: '', conds: [] };
    const m = document.getElementById('riskWizModal');
    m?.classList.remove('hidden'); m?.classList.add('flex');
    window.riskWizRender();
};

window.riskWizClose = () => {
    const m = document.getElementById('riskWizModal');
    m?.classList.add('hidden'); m?.classList.remove('flex');
    window._risk.wiz = null;
};

window.riskWizType = () => window.RISK_WORK_TYPES.find(t => t.key === (window._risk.wiz || {}).typeKey);

window.riskWizSelect = (key) => {
    const w = window._risk.wiz; if (!w) return;
    const t = window.RISK_WORK_TYPES.find(x => x.key === key); if (!t) return;
    if (w.typeKey !== key) { w.typeKey = key; w.conds = t.conditions.map(x => ({ t: x, s: '' })); }
    window.riskWizRender();
};

window.riskWizSet = (i, s) => {
    const w = window._risk.wiz; if (!w || !w.conds[i]) return;
    w.conds[i].s = s;
    window.riskWizRender();
};

window.riskWizRead = () => {
    const w = window._risk.wiz; if (!w) return;
    w.location = document.getElementById('riskF_loc')?.value || '';
    w.task     = document.getElementById('riskF_task')?.value || '';
    w.desc     = document.getElementById('riskF_desc')?.value || '';
    w.workers  = document.getElementById('riskF_workers')?.value || '';
};

window.riskWizNext = () => {
    const w = window._risk.wiz; if (!w) return;
    if (w.step === 1 && !w.typeKey) return window.showNotif('اختر نوع العمل أولاً', 'error');
    if (w.step === 2) {
        window.riskWizRead();
        if (!w.location.trim() || !w.task.trim()) return window.showNotif('الموقع والمهمة مطلوبان', 'error');
    }
    if (w.step === 3) {
        if (w.conds.some(c => !c.s)) return window.showNotif('أجب عن كل الشروط قبل المتابعة', 'error');
        if (w.conds.some(c => c.s === 'no')) return window.showNotif('لا يمكن المتابعة قبل استيفاء الشروط غير المتوفرة', 'error');
    }
    w.step++;
    window.riskWizRender();
};

window.riskWizBack = () => {
    const w = window._risk.wiz; if (!w) return;
    if (w.step === 2) window.riskWizRead();
    if (w.step > 1) w.step--;
    window.riskWizRender();
};

window.riskWizRender = () => {
    const w = window._risk.wiz; if (!w) return;
    const names = ['نوع العمل', 'المعلومات', 'الشروط', 'المراجعة'];
    document.getElementById('riskWizSteps').innerHTML = names.map((n, i) => {
        const on = (i + 1) <= w.step;
        return `<div class="flex-1 text-center"><div class="h-1.5 rounded-full mb-1" style="background:${on ? '#f97316' : 'rgba(255,255,255,0.1)'}"></div><p class="text-[10px] font-black" style="color:${on ? '#fdba74' : '#64748b'}">${n}</p></div>`;
    }).join('');
    const body = document.getElementById('riskWizBody');
    const nav = document.getElementById('riskWizNav');
    const t = window.riskWizType();
    const btn = (label, fn, primary, disabled) => `<button onclick="${fn}" class="flex-1 py-3 rounded-xl font-black text-sm ${primary ? 'text-black' : 'text-slate-200'}" style="${primary ? 'background:linear-gradient(135deg,#f97316,#fbbf24);' : 'background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.12);'}${disabled ? 'opacity:.4;' : ''}">${label}</button>`;
    const inputCls = 'erg-input lux-field-input text-right w-full mb-3';

    if (w.step === 1) {
        body.innerHTML = window.RISK_WORK_TYPES.map(x => {
            const lv = window.RISK_LEVELS[x.level], sel = x.key === w.typeKey;
            return `<button onclick="window.riskWizSelect('${x.key}')" class="w-full flex items-center justify-between rounded-xl px-4 py-3 mb-2" style="background:${sel ? 'rgba(249,115,22,0.18)' : 'rgba(255,255,255,0.04)'};border:1px solid ${sel ? '#f97316' : 'rgba(255,255,255,0.08)'};"><span class="px-2 py-0.5 rounded-full text-[10px] font-black" style="background:${lv.color}26;color:${lv.color}">${lv.label}</span><span class="text-white text-sm font-black">${x.icon} ${esc(x.label)}</span></button>`;
        }).join('') + (t ? `<p class="text-slate-400 text-xs mt-2">الجهة المخوّلة بالتصريح لهذا النوع: <b class="text-orange-300">${window.RISK_LEVELS[t.level].who}</b></p>` : '');
        nav.innerHTML = btn('التالي ←', 'window.riskWizNext()', true, !t);
    } else if (w.step === 2) {
        body.innerHTML = `
            <p class="text-slate-400 text-xs font-black mb-1">📍 الموقع الدقيق (مبنى، طابق، ورشة، نقطة محددة) *</p>
            <input id="riskF_loc" class="${inputCls}" value="${esc(w.location)}">
            <p class="text-slate-400 text-xs font-black mb-1">🧰 القسم أو المهمة *</p>
            <input id="riskF_task" class="${inputCls}" value="${esc(w.task)}">
            <p class="text-slate-400 text-xs font-black mb-1">📝 وصف موجز للعمل</p>
            <textarea id="riskF_desc" rows="3" class="${inputCls}">${esc(w.desc)}</textarea>
            <p class="text-slate-400 text-xs font-black mb-1">👷 أسماء المنفذين</p>
            <input id="riskF_workers" class="${inputCls}" value="${esc(w.workers)}">`;
        nav.innerHTML = btn('التالي ←', 'window.riskWizNext()', true) + btn('→ السابق', 'window.riskWizBack()', false);
    } else if (w.step === 3) {
        const done = w.conds.filter(c => c.s).length, bad = w.conds.filter(c => c.s === 'no').length;
        const opt = (i, s, label, col, cur) => `<button onclick="window.riskWizSet(${i},'${s}')" class="px-3 py-1.5 rounded-lg text-xs font-black" style="background:${cur === s ? col : 'rgba(255,255,255,0.06)'};color:${cur === s ? '#000' : '#94a3b8'};border:1px solid ${cur === s ? col : 'rgba(255,255,255,0.1)'};">${label}</button>`;
        body.innerHTML = `<p class="text-slate-300 text-xs font-black mb-2">${done} من ${w.conds.length} شروط مُجاب عنها</p>
            <div class="h-1.5 rounded-full mb-3" style="background:rgba(255,255,255,0.08)"><div class="h-1.5 rounded-full" style="width:${Math.round(done / w.conds.length * 100)}%;background:#10b981"></div></div>`
            + w.conds.map((c, i) => `<div class="rounded-xl p-3 mb-2" style="background:${c.s === 'no' ? 'rgba(239,68,68,0.1)' : 'rgba(255,255,255,0.04)'};border:1px solid ${c.s === 'no' ? 'rgba(239,68,68,0.4)' : 'rgba(255,255,255,0.08)'};">
                <p class="text-white text-xs font-bold mb-2 leading-relaxed">${i + 1}. ${esc(c.t)}</p>
                <div class="flex gap-2 justify-end">${opt(i, 'ok', '✅ متوفر', '#10b981', c.s)}${opt(i, 'no', '❌ غير متوفر', '#ef4444', c.s)}${opt(i, 'na', '— لا ينطبق', '#94a3b8', c.s)}</div></div>`).join('')
            + (bad ? `<p class="text-rose-400 text-xs font-black mt-2">⛔ لا يمكن إصدار التصريح أو إرساله قبل استيفاء ${bad} شرط غير متوفر.</p>` : '');
        nav.innerHTML = btn('التالي ←', 'window.riskWizNext()', true, done < w.conds.length || bad > 0) + btn('→ السابق', 'window.riskWizBack()', false);
    } else {
        const c = window.riskCtx(), lv = window.RISK_LEVELS[t.level], self = window.riskAuth(t.level, c.role);
        const row = (k, v) => `<div class="flex justify-between gap-3 py-1.5" style="border-bottom:1px solid rgba(255,255,255,0.06)"><span class="text-white text-xs font-bold text-left">${v}</span><span class="text-slate-500 text-xs font-black shrink-0">${k}</span></div>`;
        body.innerHTML = row('نوع العمل', `${t.icon} ${esc(t.label)}`) + row('مستوى الخطورة', `<span style="color:${lv.color}">${lv.label}</span>`)
            + row('الموقع', esc(w.location)) + row('المهمة', esc(w.task)) + (w.desc.trim() ? row('الوصف', esc(w.desc)) : '') + (w.workers.trim() ? row('المنفذون', esc(w.workers)) : '')
            + row('الشروط', `${w.conds.filter(x => x.s === 'ok').length} متوفر · ${w.conds.filter(x => x.s === 'na').length} لا ينطبق`)
            + `<p class="text-xs font-black mt-3" style="color:${self ? '#34d399' : '#fbbf24'}">${self ? '✅ صلاحيتك تسمح بإصدار هذا التصريح مباشرة.' : '📨 سيُرسل للاعتماد من: ' + lv.who}</p>`;
        nav.innerHTML = btn(self ? '✅ إصدار التصريح' : '📨 إرسال للاعتماد', 'window.riskSubmit()', true) + btn('→ السابق', 'window.riskWizBack()', false);
    }
};

window.riskSubmit = async () => {
    const w = window._risk.wiz, t = window.riskWizType();
    if (!w || !t) return;
    if (w.conds.some(c => c.s !== 'ok' && c.s !== 'na')) return window.showNotif('توجد شروط غير مستوفاة', 'error');
    const c = window.riskCtx(), self = window.riskAuth(t.level, c.role), now = Date.now();
    const hrs = Number(window._risk.validityHours) || window.RISK_DEFAULT_VALIDITY_H;
    const data = {
        permitNo: 'PTW-' + new Date().getFullYear() + '-' + Math.random().toString(36).substring(2, 8).toUpperCase(),
        companyId: c.companyId, leaderId: c.leaderId,
        requesterId: c.uid, requesterName: c.name, requesterRole: c.role,
        workTypeKey: t.key, workTypeLabel: t.label, level: t.level,
        needRole: t.level === 'low' ? 'auto' : (t.level === 'medium' ? 'leader' : (t.level === 'high' ? 'owner' : 'master')),
        location: w.location.trim(), task: w.task.trim(), description: w.desc.trim(), workers: w.workers.trim(),
        conditions: w.conds.map(x => ({ text: x.t, status: x.s })),
        createdAt: now
    };
    if (self) {
        data.status = 'approved'; data.issuedAt = now; data.approvedAt = now; data.expiresAt = now + hrs * 3600000;
        data.approvedBy = t.level === 'low' ? 'auto' : c.name; data.approvedByRole = t.level === 'low' ? 'auto' : c.role;
    } else {
        data.status = 'pending';
    }
    try {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'risk_permits'), data);
        window.riskWizClose();
        window.showNotif(self ? '✅ صدر التصريح ' + data.permitNo : '📨 أُرسل الطلب للاعتماد', 'success');
    } catch (e) {
        console.error('risk submit', e);
        window.showNotif('تعذر حفظ التصريح، تحقق من الصلاحيات', 'error');
    }
};

// زر عضو عائم (الأعضاء يدخلون مباشرة لشاشة العمل دون سطح مكتب)
window.updateRiskFab = () => {
    const f = document.getElementById('riskMemberFab');
    if (!f) return;
    const w = document.getElementById('winRiskPermits');
    const open = w && !w.classList.contains('hidden') && getComputedStyle(w).display !== 'none';
    const on = window.userRole === 'member' && !!window.activeKey && !open && window.featOn('riskPermit');
    f.classList.toggle('hidden', !on);
};
setInterval(() => { try { window.updateRiskFab(); } catch (e) {} }, 1500);

// مراقبة ظهور/إخفاء النافذة من أي مسار (أيقونة، قائمة دائرية، رجوع)
(() => {
    const el = document.getElementById('winRiskPermits');
    if (!el) return;
    let on = false;
    new MutationObserver(() => {
        const shown = !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none';
        if (shown && !on) { on = true; window.riskOnShow(); }
        else if (!shown && on) { on = false; window.riskUnlisten(); }
    }).observe(el, { attributes: true, attributeFilter: ['class'] });
})();






// ===================== تقييم مخاطر — الدفعة 2 =====================
// ملاحظة: تعريفات هذه الكتلة تحل محل التعريفات المماثلة في كتلة الدفعة 1 (الأحدث يغلب).
window._risk.filter = 'all';
window._risk.overrideAllowed = false;
window._risk.unsubs = [];

window.riskFmt = (t) => t ? new Date(t).toLocaleString('ar-EG-u-ca-gregory', { dateStyle: 'short', timeStyle: 'short' }) : '—';

// العضو لا يقرأ وثيقة قائده بقواعدك، فلا نحتاج companyId له (التصاريح تُربط بالقائد)
window.riskCtx = () => {
    const r = window.userRole;
    if (r === 'master') return { role: 'master', uid: 'MASTER_SESSION', name: 'المدير العام', companyId: '', leaderId: '' };
    if (r === 'leader') return {
        role: window.isCompanyOwner === true ? 'owner' : 'leader',
        uid: window.activeKey, name: window.myLeaderName || 'قائد',
        companyId: window.myCompanyId || window.activeKey, leaderId: window.activeKey
    };
    return { role: 'member', uid: window.activeKey, name: window.myMemberName || 'عضو', companyId: '', leaderId: window.activeParentKey || '' };
};

window.riskAuthOverride = (level, role) => role === 'master' || (role === 'owner' && level !== 'critical');

// إعدادات الشركة (مدة الصلاحية + التجاوز) من risk_ctx/{leaderId}
window.riskLoadCtx = async () => {
    const c = window.riskCtx();
    window._risk.validityHours = 0;
    window._risk.overrideAllowed = (c.role === 'master');
    if (c.role === 'master' || !c.leaderId) return;
    try {
        const s = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_ctx', c.leaderId));
        if (s.exists()) {
            const d = s.data();
            window._risk.validityHours = Number(d.validityHours) || 0;
            window._risk.overrideAllowed = d.overrideAllowed === true;
        }
    } catch (e) { console.warn('risk ctx', e); }
};

window.riskUnlisten = () => {
    (window._risk.unsubs || []).forEach(u => { try { u(); } catch (e) {} });
    window._risk.unsubs = [];
    if (window._risk.unsub) { try { window._risk.unsub(); } catch (e) {} window._risk.unsub = null; }
};

window.riskListen = () => {
    window.riskUnlisten();
    const c = window.riskCtx();
    const col = collection(db, 'artifacts', appId, 'public', 'data', 'risk_permits');
    const bucket = {};
    const apply = (key, snap) => {
        bucket[key] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        const seen = {};
        window._risk.permits = [].concat(...Object.values(bucket))
            .filter(p => seen[p.id] ? false : (seen[p.id] = true))
            .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        window.riskRender();
    };
    const err = e => { console.warn('risk listen', e); window.showNotif('تعذر تحميل التصاريح، تحقق من الصلاحيات', 'error'); };
    let scope;
    if (c.role === 'master') {
        scope = 'كل الشركات';
        window._risk.unsubs.push(onSnapshot(col, s => apply('all', s), err));
    } else if (c.role === 'owner') {
        scope = 'كل تصاريح شركتك';
        const keys = Array.from(new Set([c.leaderId].concat(window._myScopeKeys || []))).filter(Boolean).slice(0, 40);
        keys.forEach(k => window._risk.unsubs.push(onSnapshot(query(col, where('leaderId', '==', k)), s => apply(k, s), err)));
    } else if (c.role === 'leader') {
        scope = 'تصاريح فريقك';
        window._risk.unsubs.push(onSnapshot(query(col, where('leaderId', '==', c.leaderId)), s => apply('l', s), err));
    } else {
        scope = 'تصاريحك';
        window._risk.unsubs.push(onSnapshot(query(col, where('requesterId', '==', c.uid)), s => apply('m', s), err));
    }
    const lbl = document.getElementById('riskScopeLabel');
    if (lbl) lbl.textContent = scope;
    window.riskRender();
};

window.riskOnShow = async () => {
    document.getElementById('riskMemberFab')?.classList.add('hidden');
    await window.riskLoadCtx();
    window.riskListen();
};

window.riskCanApprove = (p) => {
    if (!p || p.status !== 'pending') return false;
    const c = window.riskCtx();
    if (c.role === 'master') return true;
    if (p.requesterId === c.uid) return false;
    if (p.needRole === 'leader') return c.role === 'leader' || c.role === 'owner';
    if (p.needRole === 'owner') return c.role === 'owner';
    return false;
};

window.riskSetFilter = (f) => { window._risk.filter = f; window.riskRender(); };

window.riskRender = () => {
    const all = window._risk.permits || [];
    const c = window.riskCtx();
    const cnt = { approved: 0, pending: 0, expired: 0, rejected: 0 };
    all.forEach(p => { const s = window.riskStatus(p); if (cnt[s] !== undefined) cnt[s]++; });
    const st = document.getElementById('riskStats');
    if (st) st.innerHTML = ['approved', 'pending', 'expired', 'rejected'].map(k => {
        const m = window.RISK_STATUS[k];
        return `<div class="rounded-2xl p-4 text-center" style="background:${m.color}1a;border:1px solid ${m.color}40;"><p class="text-2xl font-black" style="color:${m.color}">${cnt[k]}</p><p class="text-[11px] font-black text-slate-300 mt-1">${m.label}</p></div>`;
    }).join('');

    const mine = all.filter(p => window.riskCanApprove(p)).length;
    const f = window._risk.filter;
    const chips = [['all', 'الكل'], ['mine', 'بانتظار اعتمادي' + (mine ? ' (' + mine + ')' : '')], ['active', 'سارية'], ['history', 'منتهية / مرفوضة']];
    const fb = document.getElementById('riskFilters');
    if (fb) fb.innerHTML = chips.map(([k, l]) => `<button onclick="window.riskSetFilter('${k}')" class="px-3 py-1.5 rounded-full text-[11px] font-black" style="background:${f === k ? '#f97316' : 'rgba(255,255,255,0.06)'};color:${f === k ? '#000' : '#94a3b8'};border:1px solid ${f === k ? '#f97316' : 'rgba(255,255,255,0.1)'};">${l}</button>`).join('');
    document.getElementById('riskSettingsBtn')?.classList.toggle('hidden', c.role !== 'owner');

    const ps = all.filter(p => {
        const s = window.riskStatus(p);
        if (f === 'mine') return window.riskCanApprove(p);
        if (f === 'active') return s === 'approved';
        if (f === 'history') return s === 'expired' || s === 'rejected';
        return true;
    });
    const list = document.getElementById('riskList');
    if (!list) return;
    if (!ps.length) {
        list.innerHTML = '<p class="text-center text-slate-600 text-sm py-12 md:col-span-2">لا توجد تصاريح في هذا العرض.</p>';
        return;
    }
    list.innerHTML = ps.map(p => {
        const s = window.riskStatus(p), sm = window.RISK_STATUS[s] || window.RISK_STATUS.pending;
        const lv = window.RISK_LEVELS[p.level] || window.RISK_LEVELS.low;
        const t = window.RISK_WORK_TYPES.find(x => x.key === p.workTypeKey);
        const left = s === 'approved' ? window.riskLeft(p) : '';
        const need = window.riskCanApprove(p);
        return `<div onclick="window.riskOpenPermit('${p.id}')" class="rounded-2xl p-4 cursor-pointer transition-all hover:scale-[1.01]" style="background:linear-gradient(160deg,rgba(255,255,255,0.06),rgba(255,255,255,0.015));border:1px solid ${need ? '#f97316' : sm.color + '55'};">
            <div class="flex items-center justify-between mb-2">
                <span class="text-[10px] px-2.5 py-1 rounded-full font-black" style="background:${sm.color}26;color:${sm.color}">${sm.label}${left ? ' · ' + left : ''}</span>
                <span class="text-slate-500 text-[10px] font-mono">${esc(p.permitNo || '')}</span>
            </div>
            <p class="text-white font-black text-sm">${t ? t.icon : '📋'} ${esc(p.workTypeLabel || '')}${p.overrideRequested ? ' <span class="text-rose-400 text-[10px]">⚠️ تجاوز</span>' : ''}</p>
            <p class="text-slate-400 text-xs mt-1">📍 ${esc(p.location || '—')}</p>
            <div class="flex items-center justify-between mt-2">
                <span class="text-[10px] px-2 py-0.5 rounded-full font-black" style="background:${lv.color}26;color:${lv.color}">خطورة ${lv.label}</span>
                <span class="text-slate-500 text-[10px]">${esc(p.requesterName || '')} · ${window.RISK_ROLE_LABEL[p.requesterRole] || ''}</span>
            </div>
            ${need ? '<p class="text-orange-300 text-[11px] font-black mt-2">⏳ بانتظار اعتمادك</p>' : ''}
        </div>`;
    }).join('');
};

// ---------- معالج الطلب (مع التجاوز الاستثنائي) ----------
window.riskWizSet = (i, s) => {
    const w = window._risk.wiz; if (!w || !w.conds[i]) return;
    w.conds[i].s = s;
    if (!w.conds.some(c => c.s === 'no')) { w.isOverride = false; w.override = ''; }
    window.riskWizRender();
};

window.riskWizOverride = () => {
    const w = window._risk.wiz; if (!w) return;
    if (w.conds.some(c => !c.s)) return window.showNotif('أجب عن كل الشروط أولاً', 'error');
    if ((w.override || '').trim().length < 10) return window.showNotif('اكتب سبب التجاوز (10 أحرف على الأقل)', 'error');
    w.isOverride = true; w.step = 4;
    window.riskWizRender();
};

window.riskWizRender = () => {
    const w = window._risk.wiz; if (!w) return;
    const c = window.riskCtx();
    const names = ['نوع العمل', 'المعلومات', 'الشروط', 'المراجعة'];
    document.getElementById('riskWizSteps').innerHTML = names.map((n, i) => {
        const on = (i + 1) <= w.step;
        return `<div class="flex-1 text-center"><div class="h-1.5 rounded-full mb-1" style="background:${on ? '#f97316' : 'rgba(255,255,255,0.1)'}"></div><p class="text-[10px] font-black" style="color:${on ? '#fdba74' : '#64748b'}">${n}</p></div>`;
    }).join('');
    const body = document.getElementById('riskWizBody');
    const nav = document.getElementById('riskWizNav');
    const t = window.riskWizType();
    const btn = (label, fn, primary, disabled) => `<button onclick="${fn}" class="flex-1 py-3 rounded-xl font-black text-sm ${primary ? 'text-black' : 'text-slate-200'}" style="${primary ? 'background:linear-gradient(135deg,#f97316,#fbbf24);' : 'background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.12);'}${disabled ? 'opacity:.4;' : ''}">${label}</button>`;
    const inputCls = 'erg-input lux-field-input text-right w-full mb-3';

    if (w.step === 1) {
        body.innerHTML = window.RISK_WORK_TYPES.map(x => {
            const lv = window.RISK_LEVELS[x.level], sel = x.key === w.typeKey;
            return `<button onclick="window.riskWizSelect('${x.key}')" class="w-full flex items-center justify-between rounded-xl px-4 py-3 mb-2" style="background:${sel ? 'rgba(249,115,22,0.18)' : 'rgba(255,255,255,0.04)'};border:1px solid ${sel ? '#f97316' : 'rgba(255,255,255,0.08)'};"><span class="px-2 py-0.5 rounded-full text-[10px] font-black" style="background:${lv.color}26;color:${lv.color}">${lv.label}</span><span class="text-white text-sm font-black">${x.icon} ${esc(x.label)}</span></button>`;
        }).join('') + (t ? `<p class="text-slate-400 text-xs mt-2">الجهة المخوّلة بالتصريح لهذا النوع: <b class="text-orange-300">${window.RISK_LEVELS[t.level].who}</b></p>` : '');
        nav.innerHTML = btn('التالي ←', 'window.riskWizNext()', true, !t);
    } else if (w.step === 2) {
        body.innerHTML = `
            <p class="text-slate-400 text-xs font-black mb-1">📍 الموقع الدقيق (مبنى، طابق، ورشة، نقطة محددة) *</p>
            <input id="riskF_loc" class="${inputCls}" value="${esc(w.location)}">
            <p class="text-slate-400 text-xs font-black mb-1">🧰 القسم أو المهمة *</p>
            <input id="riskF_task" class="${inputCls}" value="${esc(w.task)}">
            <p class="text-slate-400 text-xs font-black mb-1">📝 وصف موجز للعمل</p>
            <textarea id="riskF_desc" rows="3" class="${inputCls}">${esc(w.desc)}</textarea>
            <p class="text-slate-400 text-xs font-black mb-1">👷 أسماء المنفذين</p>
            <input id="riskF_workers" class="${inputCls}" value="${esc(w.workers)}">`;
        nav.innerHTML = btn('التالي ←', 'window.riskWizNext()', true) + btn('→ السابق', 'window.riskWizBack()', false);
    } else if (w.step === 3) {
        const done = w.conds.filter(x => x.s).length, bad = w.conds.filter(x => x.s === 'no').length;
        const opt = (i, s, label, col, cur) => `<button onclick="window.riskWizSet(${i},'${s}')" class="px-3 py-1.5 rounded-lg text-xs font-black" style="background:${cur === s ? col : 'rgba(255,255,255,0.06)'};color:${cur === s ? '#000' : '#94a3b8'};border:1px solid ${cur === s ? col : 'rgba(255,255,255,0.1)'};">${label}</button>`;
        const canOvr = bad > 0 && (window._risk.overrideAllowed || c.role === 'master');
        const ovrBy = (t.level === 'critical') ? 'المدير العام' : 'مالك الشركة';
        body.innerHTML = `<p class="text-slate-300 text-xs font-black mb-2">${done} من ${w.conds.length} شروط مُجاب عنها</p>
            <div class="h-1.5 rounded-full mb-3" style="background:rgba(255,255,255,0.08)"><div class="h-1.5 rounded-full" style="width:${Math.round(done / w.conds.length * 100)}%;background:#10b981"></div></div>`
            + w.conds.map((x, i) => `<div class="rounded-xl p-3 mb-2" style="background:${x.s === 'no' ? 'rgba(239,68,68,0.1)' : 'rgba(255,255,255,0.04)'};border:1px solid ${x.s === 'no' ? 'rgba(239,68,68,0.4)' : 'rgba(255,255,255,0.08)'};">
                <p class="text-white text-xs font-bold mb-2 leading-relaxed">${i + 1}. ${esc(x.t)}</p>
                <div class="flex gap-2 justify-end">${opt(i, 'ok', '✅ متوفر', '#10b981', x.s)}${opt(i, 'no', '❌ غير متوفر', '#ef4444', x.s)}${opt(i, 'na', '— لا ينطبق', '#94a3b8', x.s)}</div></div>`).join('')
            + (bad ? `<p class="text-rose-400 text-xs font-black mt-2">⛔ لا يمكن إصدار التصريح قبل استيفاء ${bad} شرط غير متوفر.</p>` : '')
            + (canOvr ? `<div class="rounded-xl p-3 mt-3" style="border:1px dashed #ef4444;background:rgba(239,68,68,0.07);">
                <p class="text-rose-300 text-xs font-black mb-2">⚠️ التجاوز الاستثنائي مفعّل لشركتك. اكتب سبباً واضحاً؛ يُسجَّل باسمك ويراجعه ${ovrBy}.</p>
                <textarea rows="2" class="erg-input lux-field-input text-right w-full mb-2" oninput="window._risk.wiz.override=this.value">${esc(w.override || '')}</textarea>
                <button onclick="window.riskWizOverride()" class="w-full py-2.5 rounded-xl font-black text-xs text-rose-200" style="background:rgba(239,68,68,0.18);border:1px solid rgba(239,68,68,0.5);">طلب تجاوز استثنائي</button></div>` : '');
        nav.innerHTML = btn('التالي ←', 'window.riskWizNext()', true, done < w.conds.length || bad > 0) + btn('→ السابق', 'window.riskWizBack()', false);
    } else {
        const lv = window.RISK_LEVELS[t.level];
        const ov = w.isOverride === true;
        const self = ov ? window.riskAuthOverride(t.level, c.role) : window.riskAuth(t.level, c.role);
        const approver = ov ? ((t.level === 'critical') ? 'المدير العام' : 'مالك الشركة') : lv.who;
        const row = (k, v) => `<div class="flex justify-between gap-3 py-1.5" style="border-bottom:1px solid rgba(255,255,255,0.06)"><span class="text-white text-xs font-bold text-left">${v}</span><span class="text-slate-500 text-xs font-black shrink-0">${k}</span></div>`;
        const failed = w.conds.filter(x => x.s === 'no').map(x => '❌ ' + esc(x.t)).join('<br>');
        body.innerHTML = row('نوع العمل', `${t.icon} ${esc(t.label)}`) + row('مستوى الخطورة', `<span style="color:${lv.color}">${lv.label}</span>`)
            + row('الموقع', esc(w.location)) + row('المهمة', esc(w.task)) + (w.desc.trim() ? row('الوصف', esc(w.desc)) : '') + (w.workers.trim() ? row('المنفذون', esc(w.workers)) : '')
            + row('الشروط', `${w.conds.filter(x => x.s === 'ok').length} متوفر · ${w.conds.filter(x => x.s === 'na').length} لا ينطبق${ov ? ' · <span style="color:#f87171">' + w.conds.filter(x => x.s === 'no').length + ' غير متوفر</span>' : ''}`)
            + (ov ? `<div class="rounded-xl p-3 mt-3" style="background:rgba(239,68,68,0.08);border:1px solid rgba(239,68,68,0.35);"><p class="text-rose-300 text-xs font-black mb-1">⚠️ طلب تجاوز استثنائي</p><p class="text-slate-300 text-[11px] leading-relaxed">${failed}</p><p class="text-slate-400 text-[11px] mt-2">السبب: ${esc(w.override || '')}</p></div>` : '')
            + `<p class="text-xs font-black mt-3" style="color:${self ? '#34d399' : '#fbbf24'}">${self ? '✅ صلاحيتك تسمح بإصدار هذا التصريح مباشرة.' : '📨 سيُرسل للاعتماد من: ' + approver}</p>`;
        nav.innerHTML = btn(self ? '✅ إصدار التصريح' : (ov ? '📨 إرسال طلب التجاوز' : '📨 إرسال للاعتماد'), 'window.riskSubmit()', true) + btn('→ السابق', 'window.riskWizBack()', false);
    }
};

window.riskSubmit = async () => {
    const w = window._risk.wiz, t = window.riskWizType();
    if (!w || !t) return;
    const ov = w.isOverride === true;
    const bad = w.conds.filter(x => x.s === 'no').length;
    if (w.conds.some(x => !x.s)) return window.showNotif('توجد شروط بلا إجابة', 'error');
    if (bad && !ov) return window.showNotif('توجد شروط غير مستوفاة', 'error');
    if (ov && (w.override || '').trim().length < 10) return window.showNotif('سبب التجاوز مطلوب', 'error');
    const c = window.riskCtx(), now = Date.now();
    const self = ov ? window.riskAuthOverride(t.level, c.role) : window.riskAuth(t.level, c.role);
    const hrs = Number(window._risk.validityHours) || window.RISK_DEFAULT_VALIDITY_H;
    const need = ov ? (t.level === 'critical' ? 'master' : 'owner')
        : (t.level === 'low' ? 'auto' : (t.level === 'medium' ? 'leader' : (t.level === 'high' ? 'owner' : 'master')));
    const data = {
        permitNo: 'PTW-' + new Date().getFullYear() + '-' + Math.random().toString(36).substring(2, 8).toUpperCase(),
        companyId: c.companyId, leaderId: c.leaderId,
        requesterId: c.uid, requesterName: c.name, requesterRole: c.role,
        workTypeKey: t.key, workTypeLabel: t.label, level: t.level, needRole: need,
        location: w.location.trim(), task: w.task.trim(), description: w.desc.trim(), workers: w.workers.trim(),
        conditions: w.conds.map(x => ({ text: x.t, status: x.s })),
        validityHours: hrs, createdAt: now
    };
    if (ov) { data.overrideRequested = true; data.overrideReason = w.override.trim(); }
    if (self) {
        data.status = 'approved'; data.issuedAt = now; data.approvedAt = now; data.expiresAt = now + hrs * 3600000;
        data.approvedBy = (t.level === 'low' && !ov) ? 'auto' : c.name; data.approvedByRole = (t.level === 'low' && !ov) ? 'auto' : c.role;
    } else {
        data.status = 'pending';
    }
    try {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'risk_permits'), data);
        window.riskWizClose();
        window.showNotif(self ? '✅ صدر التصريح ' + data.permitNo : '📨 أُرسل الطلب للاعتماد', 'success');
    } catch (e) {
        console.error('risk submit', e);
        window.showNotif('تعذر حفظ التصريح، تحقق من الصلاحيات', 'error');
    }
};

// ---------- الاعتماد والرفض ----------
window.riskApprove = async (id) => {
    const p = (window._risk.permits || []).find(x => x.id === id);
    if (!window.riskCanApprove(p)) return window.showNotif('لا تملك صلاحية اعتماد هذا التصريح', 'error');
    const c = window.riskCtx(), now = Date.now();
    const hrs = Number(p.validityHours) || Number(window._risk.validityHours) || window.RISK_DEFAULT_VALIDITY_H;
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_permits', id), {
            status: 'approved', approvedAt: now, issuedAt: now, expiresAt: now + hrs * 3600000,
            approvedBy: c.name, approvedByRole: c.role
        });
        window.showNotif('✅ تم اعتماد التصريح ' + (p.permitNo || ''), 'success');
        window.riskCloseDetail();
    } catch (e) {
        console.error('risk approve', e);
        window.showNotif('تعذر الاعتماد، تحقق من الصلاحيات', 'error');
    }
};

window.riskReject = async (id) => {
    const p = (window._risk.permits || []).find(x => x.id === id);
    if (!window.riskCanApprove(p)) return window.showNotif('لا تملك صلاحية رفض هذا التصريح', 'error');
    const reason = (document.getElementById('riskRejectReason')?.value || '').trim();
    if (reason.length < 3) return window.showNotif('سبب الرفض مطلوب', 'error');
    const c = window.riskCtx();
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_permits', id), {
            status: 'rejected', rejectReason: reason, rejectedAt: Date.now(),
            approvedBy: c.name, approvedByRole: c.role
        });
        window.showNotif('تم رفض التصريح', 'success');
        window.riskCloseDetail();
    } catch (e) {
        console.error('risk reject', e);
        window.showNotif('تعذر الرفض، تحقق من الصلاحيات', 'error');
    }
};

// ---------- QR + بطاقة التصريح ----------
window.riskMakeQR = (text, size, cb) => {
    const run = () => {
        try {
            const holder = document.createElement('div');
            holder.style.cssText = 'position:fixed;left:-9999px;top:0;';
            document.body.appendChild(holder);
            new QRCode(holder, { text, width: size, height: size, correctLevel: QRCode.CorrectLevel.M });
            setTimeout(() => {
                const url = holder.querySelector('canvas')?.toDataURL() || holder.querySelector('img')?.src || '';
                holder.remove();
                cb(url);
            }, 80);
        } catch (e) { console.warn('qr', e); cb(''); }
    };
    if (window.QRCode) return run();
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';
    s.onload = run; s.onerror = () => cb('');
    document.head.appendChild(s);
};

window.riskQrText = (p) => `${p.permitNo}|${p.workTypeLabel}|${p.status}|${p.expiresAt ? new Date(p.expiresAt).toISOString() : ''}`;

window.riskOpenPermit = (id) => {
    const p = (window._risk.permits || []).find(x => x.id === id);
    if (!p) return;
    window._risk.detailId = id;
    const s = window.riskStatus(p), sm = window.RISK_STATUS[s] || window.RISK_STATUS.pending;
    const lv = window.RISK_LEVELS[p.level] || window.RISK_LEVELS.low;
    const can = window.riskCanApprove(p);
    const row = (k, v) => `<div class="flex justify-between gap-3 py-1.5" style="border-bottom:1px solid rgba(255,255,255,0.06)"><span class="text-white text-xs font-bold text-left">${v}</span><span class="text-slate-500 text-xs font-black shrink-0">${k}</span></div>`;
    const conds = (p.conditions || []).map(x => `<p class="text-[11px] leading-relaxed py-0.5" style="color:${x.status === 'no' ? '#f87171' : '#cbd5e1'}">${x.status === 'ok' ? '✅' : (x.status === 'no' ? '❌' : '➖')} ${esc(x.text)}</p>`).join('');
    document.getElementById('riskDetailBody').innerHTML = `
        <div class="text-center mb-3">
            <p class="text-slate-400 text-[11px] font-mono">${esc(p.permitNo || '')}</p>
            <span class="inline-block mt-1 text-xs px-3 py-1 rounded-full font-black" style="background:${sm.color}26;color:${sm.color}">${sm.label}${s === 'approved' && window.riskLeft(p) ? ' · باقٍ ' + window.riskLeft(p) : ''}</span>
            ${(s === 'approved' || s === 'expired') ? '<div id="riskQrBox" class="mt-3 flex justify-center"></div>' : ''}
        </div>
        ${row('نوع العمل', esc(p.workTypeLabel || ''))}${row('مستوى الخطورة', `<span style="color:${lv.color}">${lv.label}</span>`)}
        ${row('الموقع', esc(p.location || '—'))}${row('المهمة', esc(p.task || '—'))}
        ${p.description ? row('الوصف', esc(p.description)) : ''}${p.workers ? row('المنفذون', esc(p.workers)) : ''}
        ${row('مقدّم الطلب', esc(p.requesterName || '') + ' · ' + (window.RISK_ROLE_LABEL[p.requesterRole] || ''))}
        ${row('تاريخ الطلب', window.riskFmt(p.createdAt))}
        ${p.issuedAt ? row('أُصدر', window.riskFmt(p.issuedAt)) : ''}${p.expiresAt ? row('ينتهي', window.riskFmt(p.expiresAt)) : ''}
        ${p.approvedBy ? row(s === 'rejected' ? 'رفضه' : 'اعتمده', esc(p.approvedBy === 'auto' ? 'تلقائي (اكتمال الشروط)' : p.approvedBy) + (p.approvedByRole && p.approvedByRole !== 'auto' ? ' · ' + (window.RISK_ROLE_LABEL[p.approvedByRole] || '') : '')) : ''}
        ${p.rejectReason ? row('سبب الرفض', esc(p.rejectReason)) : ''}
        ${p.overrideRequested ? `<div class="rounded-xl p-3 mt-3" style="background:rgba(239,68,68,0.08);border:1px solid rgba(239,68,68,0.35);"><p class="text-rose-300 text-xs font-black mb-1">⚠️ تجاوز استثنائي</p><p class="text-slate-300 text-[11px]">${esc(p.overrideReason || '')}</p></div>` : ''}
        <p class="text-slate-500 text-[11px] font-black mt-4 mb-1">الشروط</p>${conds}
        ${can ? `<div class="mt-4"><textarea id="riskRejectReason" rows="2" placeholder="سبب الرفض (مطلوب عند الرفض)" class="erg-input lux-field-input text-right w-full mb-2"></textarea>
            <div class="flex gap-2"><button onclick="window.riskApprove('${p.id}')" class="flex-1 py-3 rounded-xl font-black text-sm text-black" style="background:linear-gradient(135deg,#10b981,#34d399);">✅ اعتماد وإصدار</button>
            <button onclick="window.riskReject('${p.id}')" class="flex-1 py-3 rounded-xl font-black text-sm text-rose-200" style="background:rgba(239,68,68,0.18);border:1px solid rgba(239,68,68,0.5);">❌ رفض</button></div></div>` : ''}
        ${(s === 'approved' || s === 'expired') ? `<button onclick="window.riskPdf('${p.id}')" class="w-full mt-4 py-3 rounded-xl font-black text-sm text-cyan-200" style="background:rgba(34,211,238,0.12);border:1px solid rgba(34,211,238,0.35);">📄 تصدير / طباعة PDF</button>` : ''}`;
    const m = document.getElementById('riskDetailModal');
    m?.classList.remove('hidden'); m?.classList.add('flex');
    if (s === 'approved' || s === 'expired') window.riskMakeQR(window.riskQrText(p), 132, (url) => {
        const box = document.getElementById('riskQrBox');
        if (box && url && window._risk.detailId === id) box.innerHTML = `<img src="${url}" width="132" height="132" style="background:#fff;padding:6px;border-radius:10px;${s === 'expired' ? 'opacity:.35;' : ''}">`;
    });
};

window.riskCloseDetail = () => {
    const m = document.getElementById('riskDetailModal');
    m?.classList.add('hidden'); m?.classList.remove('flex');
    window._risk.detailId = null;
};

window.riskPdf = (id) => {
    const p = (window._risk.permits || []).find(x => x.id === id);
    if (!p) return;
    const lv = window.RISK_LEVELS[p.level] || window.RISK_LEVELS.low;
    const s = window.riskStatus(p), sm = window.RISK_STATUS[s] || window.RISK_STATUS.pending;
    window.riskMakeQR(window.riskQrText(p), 150, (qr) => {
        const w = window.open('', '_blank');
        if (!w) return window.showNotif('اسمح بالنوافذ المنبثقة لتصدير PDF', 'error');
        const tr = (k, v) => `<tr><th>${k}</th><td>${v}</td></tr>`;
        const conds = (p.conditions || []).map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.text)}</td><td style="text-align:center">${x.status === 'ok' ? '✔' : (x.status === 'no' ? '✘' : '—')}</td></tr>`).join('');
        w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(p.permitNo || 'تصريح')}</title>
<style>body{font-family:Tahoma,Arial,sans-serif;margin:24px;color:#111}h1{margin:0 0 4px;font-size:22px}.hd{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #f97316;padding-bottom:10px;margin-bottom:14px}
table{width:100%;border-collapse:collapse;margin-bottom:14px;font-size:13px}th,td{border:1px solid #bbb;padding:6px 8px;text-align:right}th{background:#f3f4f6;width:28%}
.st{display:inline-block;padding:3px 12px;border-radius:12px;background:${sm.color};color:#fff;font-weight:bold;font-size:13px}.sig{display:flex;gap:16px;margin-top:28px}.sig div{flex:1;border-top:1px solid #333;padding-top:6px;text-align:center;font-size:12px}
.ov{border:2px solid #dc2626;padding:8px;margin-bottom:14px;font-size:13px}</style></head><body>
<div class="hd"><div><h1>تصريح عمل — Permit to Work</h1><div>رقم التصريح: <b>${esc(p.permitNo || '')}</b> &nbsp; <span class="st">${sm.label}</span></div></div>${qr ? `<img src="${qr}" width="110" height="110">` : ''}</div>
<table>${tr('نوع العمل', esc(p.workTypeLabel || ''))}${tr('مستوى الخطورة', lv.label)}${tr('الموقع', esc(p.location || '—'))}${tr('القسم / المهمة', esc(p.task || '—'))}${tr('الوصف', esc(p.description || '—'))}${tr('المنفذون', esc(p.workers || '—'))}
${tr('مقدّم الطلب', esc(p.requesterName || '') + ' (' + (window.RISK_ROLE_LABEL[p.requesterRole] || '') + ')')}${tr('تاريخ الطلب', window.riskFmt(p.createdAt))}${tr('تاريخ الإصدار', window.riskFmt(p.issuedAt))}${tr('ينتهي', window.riskFmt(p.expiresAt))}
${tr('المعتمِد', esc(p.approvedBy === 'auto' ? 'تلقائي (اكتمال الشروط)' : (p.approvedBy || '—')))}</table>
${p.overrideRequested ? `<div class="ov"><b>تجاوز استثنائي:</b> ${esc(p.overrideReason || '')}</div>` : ''}
<table><tr><th style="width:36px">#</th><th>الشرط</th><th style="width:60px">الحالة</th></tr>${conds}</table>
<div class="sig"><div>المنفِّذ / مقدّم الطلب</div><div>المعتمِد</div><div>مسؤول السلامة</div></div>
</body></html>`);
        w.document.close();
        setTimeout(() => { try { w.focus(); w.print(); } catch (e) {} }, 500);
    });
};

// ---------- إعدادات الشركة (مدة الصلاحية للمالك) ----------
window.riskOpenSettings = async () => {
    await window.riskLoadCtx();
    const inp = document.getElementById('riskSet_hours');
    if (inp) inp.value = window._risk.validityHours || window.RISK_DEFAULT_VALIDITY_H;
    const m = document.getElementById('riskSettingsModal');
    m?.classList.remove('hidden'); m?.classList.add('flex');
};
window.riskCloseSettings = () => {
    const m = document.getElementById('riskSettingsModal');
    m?.classList.add('hidden'); m?.classList.remove('flex');
};
window.riskSaveSettings = async () => {
    const c = window.riskCtx();
    if (c.role !== 'owner') return;
    const h = Number(document.getElementById('riskSet_hours')?.value);
    if (!h || h < 1 || h > 168) return window.showNotif('المدة بين ساعة و168 ساعة', 'error');
    const keys = Array.from(new Set([c.leaderId].concat(window._myScopeKeys || []))).filter(Boolean).slice(0, 400);
    try {
        const batch = writeBatch(db);
        keys.forEach(k => batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'risk_ctx', k), { validityHours: h, updatedAt: Date.now() }, { merge: true }));
        await batch.commit();
        window._risk.validityHours = h;
        window.showNotif('✅ حُفظت مدة صلاحية التصاريح لقادة الشركة (' + keys.length + ')', 'success');
        window.riskCloseSettings();
    } catch (e) {
        console.error('risk settings', e);
        window.showNotif('تعذر الحفظ، تحقق من الصلاحيات', 'error');
    }
};

// ---------- المدير: تفعيل/تعطيل التجاوز الاستثنائي لشركة (من companyDetailModal) ----------
window.riskToggleOverride = async () => {
    if (window.userRole !== 'master') return;
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    if (!c || !c.leaders || !c.leaders.length) return;
    try {
        const cur = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_ctx', c.leaders[0].id));
        const next = !(cur.exists() && cur.data().overrideAllowed === true);
        const batch = writeBatch(db);
        c.leaders.forEach(l => batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'risk_ctx', l.id), { overrideAllowed: next, updatedAt: Date.now() }, { merge: true }));
        await batch.commit();
        window.showNotif(next ? `🔓 فُعّل التجاوز الاستثنائي لشركة ${c.name}` : `🔒 عُطّل التجاوز الاستثنائي لشركة ${c.name}`, 'success');
    } catch (e) {
        console.error('risk override toggle', e);
        window.showNotif('تعذر التبديل، تحقق من القواعد', 'error');
    }
};




// ===================== تقييم مخاطر — الدفعة 3: مكتبة أنواع العمل في Firestore =====================
window.RISK_SEED_TYPES = window.RISK_SEED_TYPES || (window.RISK_WORK_TYPES || []).slice();
window._risk.libFromDb = false;
window._risk.libEdit = null;

window.riskLoadLibrary = async () => {
    const fallback = () => { window._risk.libFromDb = false; window.RISK_WORK_TYPES = (window.userRole === 'master') ? window.RISK_SEED_TYPES.slice() : []; };
    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'risk_library'));
        const arr = snap.docs.map(d => ({ key: d.id, ...d.data() }))
            .filter(t => t.active !== false && t.label && Array.isArray(t.conditions) && t.conditions.length)
            .map(t => ({ key: t.key, label: t.label, icon: t.icon || '📋', level: window.RISK_LEVELS[t.level] ? t.level : 'medium', conditions: t.conditions, order: Number(t.order) || 0 }))
            .sort((a, b) => (a.order - b.order) || String(a.label).localeCompare(String(b.label), 'ar'));
        if (arr.length) { window.RISK_WORK_TYPES = arr; window._risk.libFromDb = true; }
        else fallback();
    } catch (e) { console.warn('risk library', e); fallback(); }
};

window.riskOnShow = async () => {
    document.getElementById('riskMemberFab')?.classList.add('hidden');
    document.getElementById('riskLibBtn')?.classList.toggle('hidden', window.userRole !== 'master');
    await Promise.all([window.riskLoadCtx(), window.riskLoadLibrary()]);
    window.riskListen();
};

window.riskNewPermit = () => {
    if (!window.riskAllowed()) return window.showNotif('هذه الميزة غير مفعّلة في باقتك', 'error');
    if (!window.RISK_WORK_TYPES.length) return window.showNotif('مكتبة أنواع العمل غير مهيّأة بعد، تواصل مع الإدارة', 'error');
    window._risk.wiz = { step: 1, typeKey: '', location: '', task: '', desc: '', workers: '', conds: [] };
    const m = document.getElementById('riskWizModal');
    m?.classList.remove('hidden'); m?.classList.add('flex');
    window.riskWizRender();
};

// ---------- محرر المكتبة (المدير فقط) ----------
window.riskLibOpen = async () => {
    if (window.userRole !== 'master') return;
    await window.riskLoadLibrary();
    window._risk.libEdit = null;
    const m = document.getElementById('riskLibModal');
    m?.classList.remove('hidden'); m?.classList.add('flex');
    window.riskLibRender();
};
window.riskLibClose = () => {
    const m = document.getElementById('riskLibModal');
    m?.classList.add('hidden'); m?.classList.remove('flex');
    window._risk.libEdit = null;
};
window.riskLibNew = () => {
    window._risk.libEdit = { isNew: true, key: '', label: '', icon: '📋', level: 'medium', condsText: '', order: (window.RISK_WORK_TYPES.length + 1) * 10 };
    window.riskLibRender();
};
window.riskLibEdit = (key) => {
    const t = window.RISK_WORK_TYPES.find(x => x.key === key); if (!t) return;
    window._risk.libEdit = { isNew: false, key: t.key, label: t.label, icon: t.icon, level: t.level, condsText: t.conditions.join('\n'), order: t.order || 0 };
    window.riskLibRender();
};
window.riskLibCancel = () => { window._risk.libEdit = null; window.riskLibRender(); };

window.riskLibRender = () => {
    const body = document.getElementById('riskLibBody'); if (!body) return;
    const e = window._risk.libEdit;
    if (!e) {
        const rows = window.RISK_WORK_TYPES.map(t => {
            const lv = window.RISK_LEVELS[t.level];
            return `<div class="flex items-center justify-between rounded-xl px-3 py-2 mb-2" style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);">
                <div class="flex gap-2"><button onclick="window.riskLibDelete('${t.key}')" class="text-rose-400 text-sm px-2">🗑️</button><button onclick="window.riskLibEdit('${t.key}')" class="text-cyan-300 text-sm px-2">✏️</button></div>
                <div class="text-right"><p class="text-white text-sm font-black">${t.icon} ${esc(t.label)}</p><p class="text-[10px] font-black" style="color:${lv.color}">خطورة ${lv.label} · ${t.conditions.length} شروط</p></div></div>`;
        }).join('');
        body.innerHTML = (window._risk.libFromDb ? '' : `<div class="rounded-xl p-3 mb-3" style="background:rgba(234,179,8,0.1);border:1px solid rgba(234,179,8,0.4);"><p class="text-amber-300 text-xs font-black mb-2">المكتبة في Firestore فارغة، وما تراه الآن هو المكتبة الأولية المؤقتة. استوردها لتصبح قابلة للتعديل ولتعمل القواعد الجديدة للأعضاء والقادة.</p><button onclick="window.riskLibImportSeed()" class="w-full py-2.5 rounded-xl font-black text-xs text-black" style="background:linear-gradient(135deg,#f59e0b,#fbbf24);">⬇️ استيراد المكتبة الأولية (${window.RISK_SEED_TYPES.length} أنواع)</button></div>`)
            + rows + `<button onclick="window.riskLibNew()" class="w-full mt-2 py-3 rounded-xl font-black text-sm text-black" style="background:linear-gradient(135deg,#f97316,#fbbf24);">➕ نوع عمل جديد</button>`;
        return;
    }
    const inputCls = 'erg-input lux-field-input text-right w-full mb-3';
    body.innerHTML = `
        <p class="text-slate-400 text-xs font-black mb-1">اسم نوع العمل *</p>
        <input id="riskLib_label" class="${inputCls}" value="${esc(e.label)}">
        <div class="flex gap-2"><div class="flex-1"><p class="text-slate-400 text-xs font-black mb-1">الرمز (إيموجي)</p><input id="riskLib_icon" class="${inputCls}" value="${esc(e.icon)}"></div>
        <div class="flex-1"><p class="text-slate-400 text-xs font-black mb-1">مستوى الخطورة</p>
        <select id="riskLib_level" class="${inputCls}">${Object.keys(window.RISK_LEVELS).map(k => `<option value="${k}" ${e.level === k ? 'selected' : ''}>${window.RISK_LEVELS[k].label}</option>`).join('')}</select></div></div>
        <p class="text-slate-400 text-xs font-black mb-1">الشروط (شرط في كل سطر، 3 على الأقل) *</p>
        <textarea id="riskLib_conds" rows="9" class="${inputCls}">${esc(e.condsText)}</textarea>
        <p class="text-slate-400 text-xs font-black mb-1">الترتيب في القائمة (رقم أصغر = أعلى)</p>
        <input id="riskLib_order" type="number" class="${inputCls}" value="${esc(e.order)}">
        <div class="flex gap-2 mt-1"><button onclick="window.riskLibSave()" class="flex-1 py-3 rounded-xl font-black text-sm text-black" style="background:linear-gradient(135deg,#f97316,#fbbf24);">حفظ</button>
        <button onclick="window.riskLibCancel()" class="flex-1 py-3 rounded-xl font-black text-sm text-slate-200" style="background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.12);">إلغاء</button></div>`;
};

window.riskLibSave = async () => {
    const e = window._risk.libEdit; if (!e || window.userRole !== 'master') return;
    const label = (document.getElementById('riskLib_label')?.value || '').trim();
    const icon = (document.getElementById('riskLib_icon')?.value || '').trim() || '📋';
    const level = document.getElementById('riskLib_level')?.value || 'medium';
    const conds = (document.getElementById('riskLib_conds')?.value || '').split('\n').map(x => x.trim()).filter(Boolean);
    const order = Number(document.getElementById('riskLib_order')?.value) || 0;
    if (!label) return window.showNotif('اسم نوع العمل مطلوب', 'error');
    if (!window.RISK_LEVELS[level]) return window.showNotif('مستوى الخطورة غير صالح', 'error');
    if (conds.length < 3) return window.showNotif('أدخل 3 شروط على الأقل', 'error');
    const key = e.isNew ? ('t' + Date.now().toString(36)) : e.key;
    try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_library', key),
            { label, icon, level, conditions: conds, order, active: true, updatedAt: Date.now() });
        window.showNotif('✅ حُفظ نوع العمل', 'success');
        window._risk.libEdit = null;
        await window.riskLoadLibrary();
        window.riskLibRender();
    } catch (err) {
        console.error('risk lib save', err);
        window.showNotif('تعذر الحفظ، تحقق من القواعد', 'error');
    }
};

window.riskLibDelete = (key) => {
    const t = window.RISK_WORK_TYPES.find(x => x.key === key); if (!t) return;
    window.showConfirm('حذف نوع عمل', `سيُحذف «${t.label}» من المكتبة. التصاريح القديمة لا تتأثر.`, async () => {
        try {
            await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_library', key));
            window.showNotif('تم الحذف', 'success');
            await window.riskLoadLibrary();
            window.riskLibRender();
        } catch (err) {
            console.error('risk lib delete', err);
            window.showNotif('تعذر الحذف، تحقق من القواعد', 'error');
        }
    });
};

window.riskLibImportSeed = async () => {
    if (window.userRole !== 'master') return;
    try {
        const batch = writeBatch(db);
        window.RISK_SEED_TYPES.forEach((t, i) => batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'risk_library', t.key),
            { label: t.label, icon: t.icon, level: t.level, conditions: t.conditions, order: (i + 1) * 10, active: true, updatedAt: Date.now() }));
        await batch.commit();
        window.showNotif('✅ استُوردت المكتبة الأولية', 'success');
        await window.riskLoadLibrary();
        window.riskLibRender();
    } catch (err) {
        console.error('risk lib import', err);
        window.showNotif('تعذر الاستيراد، تحقق من القواعد', 'error');
    }
};




// ===================== تقييم مخاطر — الدفعة 4: ثنائية اللغة + المرجعية القانونية + القاموس + حزمة المحتوى =====================

// ---- 1) المصطلحات الثنائية (English - عربي) ----
window.RISK_LEVELS.low.label = 'Low - منخفض';
window.RISK_LEVELS.medium.label = 'Medium - متوسط';
window.RISK_LEVELS.high.label = 'High - عالٍ';
window.RISK_LEVELS.critical.label = 'Critical - حرج';
window.RISK_ROLE_LABEL = { member: 'Member - عضو', leader: 'Leader - قائد', owner: 'Owner - مالك الشركة', master: 'Master - المدير العام' };
window.RISK_STATUS.approved.label = 'Approved - ساري';
window.RISK_STATUS.pending.label = 'Pending - بانتظار الاعتماد';
window.RISK_STATUS.rejected.label = 'Rejected - مرفوض';
window.RISK_STATUS.expired.label = 'Expired - منتهٍ';

// ---- 2) المرجعية القانونية: jo (الأردن) / intl (عالمي) / both ----
window._risk.jurisdiction = 'jo';
window.RISK_JUR_LABEL = { jo: 'Jordan - الأردن (القانون المحلي)', intl: 'International - عالمي', both: 'Both - الاثنان معاً' };

window.riskLoadCtx = async () => {
    const c = window.riskCtx();
    window._risk.validityHours = 0;
    window._risk.overrideAllowed = (c.role === 'master');
    if (c.role !== 'master') window._risk.jurisdiction = 'jo';
    if (c.role === 'master' || !c.leaderId) return;
    try {
        const s = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_ctx', c.leaderId));
        if (s.exists()) {
            const d = s.data();
            window._risk.validityHours = Number(d.validityHours) || 0;
            window._risk.overrideAllowed = d.overrideAllowed === true;
            if (window.RISK_JUR_LABEL[d.jurisdiction]) window._risk.jurisdiction = d.jurisdiction;
        }
    } catch (e) { console.warn('risk ctx', e); }
};

window.riskLoadLibrary = async () => {
    const fallback = () => { window._risk.libFromDb = false; window.RISK_WORK_TYPES = (window.userRole === 'master') ? window.RISK_SEED_TYPES.slice() : []; };
    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'risk_library'));
        const arr = snap.docs.map(d => ({ key: d.id, ...d.data() }))
            .filter(t => t.active !== false && t.label && Array.isArray(t.conditions) && t.conditions.length)
            .map(t => ({
                key: t.key, label: t.label, icon: t.icon || '📋',
                level: window.RISK_LEVELS[t.level] ? t.level : 'medium',
                conditions: t.conditions,
                condsJo: Array.isArray(t.conditionsJo) ? t.conditionsJo : [],
                condsIntl: Array.isArray(t.conditionsIntl) ? t.conditionsIntl : [],
                order: Number(t.order) || 0
            }))
            .sort((a, b) => (a.order - b.order) || String(a.label).localeCompare(String(b.label), 'ar'));
        if (arr.length) { window.RISK_WORK_TYPES = arr; window._risk.libFromDb = true; }
        else fallback();
    } catch (e) { console.warn('risk library', e); fallback(); }
};

// الشروط النهائية = الشروط العامة + شروط المرجعية المختارة
window.riskWizConds = (t) => {
    const j = window._risk.jurisdiction || 'jo';
    let extra = [];
    if (j === 'jo' || j === 'both') extra = extra.concat(t.condsJo || []);
    if (j === 'intl' || j === 'both') extra = extra.concat(t.condsIntl || []);
    return (t.conditions || []).concat(extra);
};

window.riskWizSelect = (key) => {
    const w = window._risk.wiz; if (!w) return;
    const t = window.RISK_WORK_TYPES.find(x => x.key === key); if (!t) return;
    if (w.typeKey !== key) { w.typeKey = key; w.conds = window.riskWizConds(t).map(x => ({ t: x, s: '' })); }
    window.riskWizRender();
};

// ---- إعدادات الشركة: المدة + المرجعية ----
const _riskRenderPrev = window.riskRender;
window.riskRender = () => {
    _riskRenderPrev();
    const c = window.riskCtx();
    document.getElementById('riskSettingsBtn')?.classList.toggle('hidden', !(c.role === 'owner' || c.role === 'master'));
};

window.riskOpenSettings = async () => {
    await window.riskLoadCtx();
    const inp = document.getElementById('riskSet_hours');
    if (inp && !document.getElementById('riskSet_jur')) {
        const wrap = document.createElement('div');
        wrap.innerHTML = `<p class="text-slate-400 text-xs font-black mb-1">المرجعية القانونية للشروط - Legal Reference</p>
            <select id="riskSet_jur" class="erg-input lux-field-input text-right w-full mb-4">${Object.keys(window.RISK_JUR_LABEL).map(k => `<option value="${k}">${window.RISK_JUR_LABEL[k]}</option>`).join('')}</select>`;
        inp.insertAdjacentElement('afterend', wrap);
    }
    const sel = document.getElementById('riskSet_jur');
    if (sel) sel.value = window._risk.jurisdiction || 'jo';
    if (inp) inp.value = window._risk.validityHours || window.RISK_DEFAULT_VALIDITY_H;
    const m = document.getElementById('riskSettingsModal');
    m?.classList.remove('hidden'); m?.classList.add('flex');
};

window.riskSaveSettings = async () => {
    const c = window.riskCtx();
    const jur = document.getElementById('riskSet_jur')?.value || 'jo';
    if (!window.RISK_JUR_LABEL[jur]) return;
    if (c.role === 'master') {
        window._risk.jurisdiction = jur;
        window.showNotif('✅ تم تغيير المرجعية لجلسة المدير الحالية فقط', 'success');
        window.riskCloseSettings();
        return;
    }
    if (c.role !== 'owner') return;
    const h = Number(document.getElementById('riskSet_hours')?.value);
    if (!h || h < 1 || h > 168) return window.showNotif('المدة بين ساعة و168 ساعة', 'error');
    const keys = Array.from(new Set([c.leaderId].concat(window._myScopeKeys || []))).filter(Boolean).slice(0, 400);
    try {
        const batch = writeBatch(db);
        keys.forEach(k => batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'risk_ctx', k), { validityHours: h, jurisdiction: jur, updatedAt: Date.now() }, { merge: true }));
        await batch.commit();
        window._risk.validityHours = h; window._risk.jurisdiction = jur;
        window.showNotif('✅ حُفظت إعدادات التصاريح لقادة الشركة (' + keys.length + ')', 'success');
        window.riskCloseSettings();
    } catch (e) {
        console.error('risk settings', e);
        window.showNotif('تعذر الحفظ، تحقق من الصلاحيات', 'error');
    }
};

// ---- 3) محرر المكتبة مع شروط الأردن والعالمية + استيراد الحزمة ----
window.riskLibNew = () => {
    window._risk.libEdit = { isNew: true, key: '', label: '', icon: '📋', level: 'medium', condsText: '', jo: '', intl: '', order: (window.RISK_WORK_TYPES.length + 1) * 10 };
    window.riskLibRender();
};
window.riskLibEdit = (key) => {
    const t = window.RISK_WORK_TYPES.find(x => x.key === key); if (!t) return;
    window._risk.libEdit = { isNew: false, key: t.key, label: t.label, icon: t.icon, level: t.level, condsText: t.conditions.join('\n'), jo: (t.condsJo || []).join('\n'), intl: (t.condsIntl || []).join('\n'), order: t.order || 0 };
    window.riskLibRender();
};

window.riskLibRender = () => {
    const body = document.getElementById('riskLibBody'); if (!body) return;
    const e = window._risk.libEdit;
    if (!e) {
        const rows = window.RISK_WORK_TYPES.map(t => {
            const lv = window.RISK_LEVELS[t.level];
            return `<div class="flex items-center justify-between rounded-xl px-3 py-2 mb-2" style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);">
                <div class="flex gap-2"><button onclick="window.riskLibDelete('${t.key}')" class="text-rose-400 text-sm px-2">🗑️</button><button onclick="window.riskLibEdit('${t.key}')" class="text-cyan-300 text-sm px-2">✏️</button></div>
                <div class="text-right"><p class="text-white text-sm font-black">${t.icon} ${esc(t.label)}</p><p class="text-[10px] font-black" style="color:${lv.color}">${lv.label} · ${t.conditions.length} + ${(t.condsJo || []).length} JO + ${(t.condsIntl || []).length} INTL</p></div></div>`;
        }).join('');
        body.innerHTML = (window._risk.libFromDb ? '' : `<div class="rounded-xl p-3 mb-3" style="background:rgba(234,179,8,0.1);border:1px solid rgba(234,179,8,0.4);"><p class="text-amber-300 text-xs font-black mb-2">المكتبة في Firestore فارغة وما تراه هو المكتبة الأولية المؤقتة. استورد حزمة المحتوى (الزر أدناه) أو المكتبة الأولية.</p><button onclick="window.riskLibImportSeed()" class="w-full py-2.5 rounded-xl font-black text-xs text-black" style="background:linear-gradient(135deg,#f59e0b,#fbbf24);">⬇️ استيراد المكتبة الأولية (${window.RISK_SEED_TYPES.length} أنواع)</button></div>`)
            + `<div class="rounded-xl p-3 mb-3" style="background:rgba(34,211,238,0.08);border:1px solid rgba(34,211,238,0.35);">
                <p class="text-cyan-200 text-xs font-black mb-2">📦 استيراد حزمة محتوى (ملف JSON: أنواع العمل + الشروط + القاموس)</p>
                <input type="file" accept=".json,application/json" onchange="window.riskLibImportPack(this)" class="text-slate-300 text-xs w-full"></div>`
            + rows + `<button onclick="window.riskLibNew()" class="w-full mt-2 py-3 rounded-xl font-black text-sm text-black" style="background:linear-gradient(135deg,#f97316,#fbbf24);">➕ نوع عمل جديد</button>`;
        return;
    }
    const inputCls = 'erg-input lux-field-input text-right w-full mb-3';
    body.innerHTML = `
        <p class="text-slate-400 text-xs font-black mb-1">اسم نوع العمل (English - عربي) *</p>
        <input id="riskLib_label" class="${inputCls}" value="${esc(e.label)}">
        <div class="flex gap-2"><div class="flex-1"><p class="text-slate-400 text-xs font-black mb-1">الرمز (إيموجي)</p><input id="riskLib_icon" class="${inputCls}" value="${esc(e.icon)}"></div>
        <div class="flex-1"><p class="text-slate-400 text-xs font-black mb-1">مستوى الخطورة</p>
        <select id="riskLib_level" class="${inputCls}">${Object.keys(window.RISK_LEVELS).map(k => `<option value="${k}" ${e.level === k ? 'selected' : ''}>${window.RISK_LEVELS[k].label}</option>`).join('')}</select></div></div>
        <p class="text-slate-400 text-xs font-black mb-1">الشروط العامة (شرط في كل سطر، 3 على الأقل) *</p>
        <textarea id="riskLib_conds" rows="7" class="${inputCls}">${esc(e.condsText)}</textarea>
        <p class="text-slate-400 text-xs font-black mb-1">🇯🇴 شروط إضافية للأردن (اختياري)</p>
        <textarea id="riskLib_jo" rows="4" class="${inputCls}">${esc(e.jo)}</textarea>
        <p class="text-slate-400 text-xs font-black mb-1">🌍 شروط إضافية عالمية (اختياري)</p>
        <textarea id="riskLib_intl" rows="4" class="${inputCls}">${esc(e.intl)}</textarea>
        <p class="text-slate-400 text-xs font-black mb-1">الترتيب في القائمة (رقم أصغر = أعلى)</p>
        <input id="riskLib_order" type="number" class="${inputCls}" value="${esc(e.order)}">
        <div class="flex gap-2 mt-1"><button onclick="window.riskLibSave()" class="flex-1 py-3 rounded-xl font-black text-sm text-black" style="background:linear-gradient(135deg,#f97316,#fbbf24);">حفظ</button>
        <button onclick="window.riskLibCancel()" class="flex-1 py-3 rounded-xl font-black text-sm text-slate-200" style="background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.12);">إلغاء</button></div>`;
};

window.riskLibSave = async () => {
    const e = window._risk.libEdit; if (!e || window.userRole !== 'master') return;
    const lines = (id) => (document.getElementById(id)?.value || '').split('\n').map(x => x.trim()).filter(Boolean);
    const label = (document.getElementById('riskLib_label')?.value || '').trim();
    const icon = (document.getElementById('riskLib_icon')?.value || '').trim() || '📋';
    const level = document.getElementById('riskLib_level')?.value || 'medium';
    const conds = lines('riskLib_conds'), jo = lines('riskLib_jo'), intl = lines('riskLib_intl');
    const order = Number(document.getElementById('riskLib_order')?.value) || 0;
    if (!label) return window.showNotif('اسم نوع العمل مطلوب', 'error');
    if (!window.RISK_LEVELS[level]) return window.showNotif('مستوى الخطورة غير صالح', 'error');
    if (conds.length < 3) return window.showNotif('أدخل 3 شروط عامة على الأقل', 'error');
    const key = e.isNew ? ('t' + Date.now().toString(36)) : e.key;
    try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_library', key),
            { label, icon, level, conditions: conds, conditionsJo: jo, conditionsIntl: intl, order, active: true, updatedAt: Date.now() });
        window.showNotif('✅ حُفظ نوع العمل', 'success');
        window._risk.libEdit = null;
        await window.riskLoadLibrary();
        window.riskLibRender();
    } catch (err) {
        console.error('risk lib save', err);
        window.showNotif('تعذر الحفظ، تحقق من القواعد', 'error');
    }
};

window.riskLibImportPack = async (input) => {
    const f = input && input.files && input.files[0];
    if (!f || window.userRole !== 'master') return;
    let pack;
    try { pack = JSON.parse(await f.text()); } catch (e) { input.value = ''; return window.showNotif('ملف الحزمة غير صالح (JSON)', 'error'); }
    const types = Array.isArray(pack.types) ? pack.types : [];
    const gloss = Array.isArray(pack.glossary) ? pack.glossary : [];
    if (!types.length && !gloss.length) { input.value = ''; return window.showNotif('الحزمة لا تحتوي أنواع عمل ولا مصطلحات', 'error'); }
    const now = Date.now(), ops = [];
    types.forEach(t => {
        if (!t || !t.key || !t.label || !Array.isArray(t.conditions) || t.conditions.length < 3) return;
        ops.push([doc(db, 'artifacts', appId, 'public', 'data', 'risk_library', String(t.key)), {
            label: String(t.label), icon: t.icon || '📋', level: window.RISK_LEVELS[t.level] ? t.level : 'medium',
            conditions: t.conditions, conditionsJo: Array.isArray(t.conditionsJo) ? t.conditionsJo : [],
            conditionsIntl: Array.isArray(t.conditionsIntl) ? t.conditionsIntl : [],
            order: Number(t.order) || 0, active: true, updatedAt: now
        }]);
    });
    gloss.forEach((g, i) => {
        if (!g || !g.en || !g.ar) return;
        const slug = String(g.en).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || ('t' + i);
        ops.push([doc(db, 'artifacts', appId, 'public', 'data', 'risk_glossary', (g.cat || 'g') + '-' + slug),
            { en: String(g.en), ar: String(g.ar), fr: String(g.fr || ''), cat: String(g.cat || 'general'), updatedAt: now }]);
    });
    try {
        for (let i = 0; i < ops.length; i += 400) {
            const b = writeBatch(db);
            ops.slice(i, i + 400).forEach(([r, d]) => b.set(r, d));
            await b.commit();
        }
        window._risk.gloss = null;
        window.showNotif(`✅ استُوردت الحزمة: ${types.length} نوع عمل و${gloss.length} مصطلح`, 'success');
        await window.riskLoadLibrary();
        window.riskLibRender();
    } catch (err) {
        console.error('risk pack import', err);
        window.showNotif('تعذر الاستيراد، تحقق من القواعد', 'error');
    }
    input.value = '';
};

// ---- 4) القاموس (للجميع): English - عربي ----
window._risk.gloss = null; window._risk.glossCat = 'all'; window._risk.glossQ = '';
window.RISK_GLOSS_CATS = { all: 'All - الكل', hse: 'HSE - الصحة والسلامة والبيئة', hazard: 'Hazards - الأخطار', audit: 'Audit - التدقيق', permit: 'Permit - التصاريح', report: 'Report - تقرير الحادث', quality: 'Quality - الجودة' };

window.riskGlossOpen = async () => {
    if (!window.riskAllowed()) return window.showNotif('هذه الميزة غير مفعّلة في باقتك', 'error');
    const m = document.getElementById('riskGlossModal');
    m?.classList.remove('hidden'); m?.classList.add('flex');
    const list = document.getElementById('riskGlossList');
    if (!window._risk.gloss) {
        if (list) list.innerHTML = '<p class="text-slate-500 text-xs text-center py-6">جاري التحميل...</p>';
        try {
            const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'risk_glossary'));
            window._risk.gloss = snap.docs.map(d => d.data()).sort((a, b) => String(a.en).localeCompare(String(b.en)));
        } catch (e) { console.warn('risk glossary', e); window._risk.gloss = []; }
    }
    window.riskGlossRender();
};
window.riskGlossClose = () => {
    const m = document.getElementById('riskGlossModal');
    m?.classList.add('hidden'); m?.classList.remove('flex');
};
window.riskGlossSet = (k) => { window._risk.glossCat = k; window.riskGlossRender(); };
window.riskGlossSearch = (v) => { window._risk.glossQ = (v || '').trim().toLowerCase(); window.riskGlossRender(true); };
window.riskGlossRender = (listOnly) => {
    const cats = document.getElementById('riskGlossCats');
    if (cats && !listOnly) cats.innerHTML = Object.keys(window.RISK_GLOSS_CATS).map(k => `<button onclick="window.riskGlossSet('${k}')" class="px-3 py-1.5 rounded-full text-[11px] font-black" style="background:${window._risk.glossCat === k ? '#f97316' : 'rgba(255,255,255,0.06)'};color:${window._risk.glossCat === k ? '#000' : '#94a3b8'};border:1px solid ${window._risk.glossCat === k ? '#f97316' : 'rgba(255,255,255,0.1)'};">${window.RISK_GLOSS_CATS[k]}</button>`).join('');
    const list = document.getElementById('riskGlossList'); if (!list) return;
    const q = window._risk.glossQ, c = window._risk.glossCat;
    const all = window._risk.gloss || [];
    const res = all.filter(g => (c === 'all' || g.cat === c) && (!q || (g.en + ' ' + g.ar + ' ' + (g.fr || '')).toLowerCase().includes(q)));
    if (!all.length) { list.innerHTML = '<p class="text-slate-500 text-xs text-center py-6">القاموس فارغ. يستورده المدير من حزمة المحتوى.</p>'; return; }
    list.innerHTML = res.slice(0, 120).map(g => `<div class="rounded-xl px-3 py-2 mb-2" style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);">
        <p class="text-white text-sm font-black" dir="auto">${esc(g.en)} - ${esc(g.ar)}</p>
        ${g.fr ? `<p class="text-slate-400 text-[11px] mt-0.5" dir="ltr">FR: ${esc(g.fr)}</p>` : ''}</div>`).join('')
        + (res.length > 120 ? `<p class="text-slate-500 text-[11px] text-center">يُعرض أول 120 من ${res.length}. ضيّق البحث.</p>` : '');
};





// ===================== تقييم مخاطر — الدفعة 5: طبقة التعريب الثنائي + PDF ثنائي + استيراد المكتبة الموسعة =====================
// أي نص ثابت عربي في واجهة تقييم المخاطر يُعرض بصيغة: English - عربي  (طبقة ترجمة مركزية تُدار من القاموس أدناه)

window.RISK_TR = {
    '↩ رجوع': '↩ Back - رجوع',
    'تقييم مخاطر · تصاريح العمل': 'Risk Assessment · Permits to Work - تقييم مخاطر · تصاريح العمل',
    '➕ طلب تصريح جديد': '➕ New Permit Request - طلب تصريح جديد',
    '⚙️ إعدادات الشركة': '⚙️ Company Settings - إعدادات الشركة',
    '📚 المكتبة': '📚 Library - المكتبة',
    '📖 القاموس': '📖 Glossary - القاموس',
    '📋 تصاريح العمل': '📋 Work Permits - تصاريح العمل',
    '📋 طلب تصريح عمل': '📋 Work Permit Request - طلب تصريح عمل',
    '📋 بطاقة التصريح': '📋 Permit Card - بطاقة التصريح',
    '⚙️ إعدادات تصاريح الشركة': '⚙️ Company Permit Settings - إعدادات تصاريح الشركة',
    'مدة صلاحية التصريح (بالساعات، من 1 إلى 168)': 'Permit validity (hours, 1 to 168) - مدة صلاحية التصريح (بالساعات، من 1 إلى 168)',
    'حفظ': 'Save - حفظ',
    'إلغاء': 'Cancel - إلغاء',
    'تُطبَّق على كل قادة الشركة الحاليين وأعضائهم. إن أضفت قائداً جديداً لاحقاً فاحفظ الإعداد مرة أخرى ليشمله.': 'Applies to all current company leaders and their members. If you add a new leader later, save again to include them. - تُطبَّق على كل قادة الشركة الحاليين وأعضائهم. إن أضفت قائداً جديداً لاحقاً فاحفظ الإعداد مرة أخرى ليشمله.',
    '📚 مكتبة أنواع العمل والشروط': '📚 Work Types & Conditions Library - مكتبة أنواع العمل والشروط',
    'الكل': 'All - الكل',
    'بانتظار اعتمادي': 'Awaiting my approval - بانتظار اعتمادي',
    'سارية': 'Active - سارية',
    'منتهية / مرفوضة': 'Expired / Rejected - منتهية / مرفوضة',
    'لا توجد تصاريح في هذا العرض.': 'No permits in this view. - لا توجد تصاريح في هذا العرض.',
    'لا توجد تصاريح بعد. اضغط «طلب تصريح جديد» للبدء.': 'No permits yet. Press "New Permit Request" to start. - لا توجد تصاريح بعد. اضغط «طلب تصريح جديد» للبدء.',
    'كل الشركات': 'All companies - كل الشركات',
    'كل تصاريح شركتك': 'All your company permits - كل تصاريح شركتك',
    'تصاريح فريقك': 'Your team permits - تصاريح فريقك',
    'تصاريحك': 'Your permits - تصاريحك',
    '⚠️ تجاوز': '⚠️ Override - تجاوز',
    '⏳ بانتظار اعتمادك': '⏳ Awaiting your approval - بانتظار اعتمادك',
    'نوع العمل': 'Work Type - نوع العمل',
    'المعلومات': 'Information - المعلومات',
    'الشروط': 'Conditions - الشروط',
    'المراجعة': 'Review - المراجعة',
    'الجهة المخوّلة بالتصريح لهذا النوع:': 'Authorised issuer for this type: - الجهة المخوّلة بالتصريح لهذا النوع:',
    'تلقائي عند اكتمال الشروط': 'Automatic once conditions are met - تلقائي عند اكتمال الشروط',
    'القائد': 'Leader - القائد',
    'مالك الشركة': 'Company Owner - مالك الشركة',
    'المدير العام': 'General Manager - المدير العام',
    'التالي ←': 'Next - التالي ←',
    '→ السابق': '→ Previous - السابق',
    '✅ إصدار التصريح': '✅ Issue Permit - إصدار التصريح',
    '📨 إرسال للاعتماد': '📨 Submit for Approval - إرسال للاعتماد',
    '📨 إرسال طلب التجاوز': '📨 Submit Override Request - إرسال طلب التجاوز',
    '📍 الموقع الدقيق (مبنى، طابق، ورشة، نقطة محددة) *': '📍 Exact Location (building, floor, workshop, point) * - الموقع الدقيق (مبنى، طابق، ورشة، نقطة محددة)',
    '🧰 القسم أو المهمة *': '🧰 Department or Task * - القسم أو المهمة',
    '📝 وصف موجز للعمل': '📝 Brief Work Description - وصف موجز للعمل',
    '👷 أسماء المنفذين': '👷 Workers - أسماء المنفذين',
    '✅ متوفر': '✅ OK - متوفر',
    '❌ غير متوفر': '❌ NOT OK - غير متوفر',
    '— لا ينطبق': '— N/A - لا ينطبق',
    'طلب تجاوز استثنائي': 'Request Exceptional Override - طلب تجاوز استثنائي',
    '⚠️ طلب تجاوز استثنائي': '⚠️ Exceptional Override Request - طلب تجاوز استثنائي',
    '⚠️ تجاوز استثنائي': '⚠️ Exceptional Override - تجاوز استثنائي',
    'مستوى الخطورة': 'Risk Level - مستوى الخطورة',
    'الموقع': 'Location - الموقع',
    'المهمة': 'Task - المهمة',
    'الوصف': 'Description - الوصف',
    'المنفذون': 'Workers - المنفذون',
    '✅ صلاحيتك تسمح بإصدار هذا التصريح مباشرة.': '✅ Your authority allows issuing this permit directly. - صلاحيتك تسمح بإصدار هذا التصريح مباشرة.',
    'مقدّم الطلب': 'Requested by - مقدّم الطلب',
    'تاريخ الطلب': 'Request Date - تاريخ الطلب',
    'أُصدر': 'Issued - أُصدر',
    'ينتهي': 'Expires - ينتهي',
    'اعتمده': 'Approved by - اعتمده',
    'رفضه': 'Rejected by - رفضه',
    'سبب الرفض': 'Rejection Reason - سبب الرفض',
    'تلقائي (اكتمال الشروط)': 'Automatic (conditions met) - تلقائي (اكتمال الشروط)',
    '✅ اعتماد وإصدار': '✅ Approve & Issue - اعتماد وإصدار',
    '❌ رفض': '❌ Reject - رفض',
    '📄 تصدير / طباعة PDF': '📄 Export / Print PDF - تصدير / طباعة PDF',
    'سبب الرفض (مطلوب عند الرفض)': 'Rejection reason (required) - سبب الرفض (مطلوب عند الرفض)',
    '🔍 ابحث بالعربي أو English': '🔍 Search in English or Arabic - ابحث بالعربي أو English',
    'جاري التحميل...': 'Loading... - جاري التحميل...',
    'القاموس فارغ. يستورده المدير من حزمة المحتوى.': 'The glossary is empty. The manager imports it from the content pack. - القاموس فارغ. يستورده المدير من حزمة المحتوى.',
    '➕ نوع عمل جديد': '➕ New Work Type - نوع عمل جديد',
    '📦 استيراد حزمة محتوى (ملف JSON: أنواع العمل + الشروط + القاموس)': '📦 Import content pack (JSON files) - استيراد حزمة محتوى (ملفات JSON)',
    'اسم نوع العمل (English - عربي) *': 'Work type name (English - Arabic) * - اسم نوع العمل *',
    'الرمز (إيموجي)': 'Icon (emoji) - الرمز (إيموجي)',
    'الشروط العامة (شرط في كل سطر، 3 على الأقل) *': 'General conditions (one per line, at least 3) * - الشروط العامة (شرط في كل سطر، 3 على الأقل)',
    '🇯🇴 شروط إضافية للأردن (اختياري)': '🇯🇴 Extra Jordan conditions (optional) - شروط إضافية للأردن (اختياري)',
    '🌍 شروط إضافية عالمية (اختياري)': '🌍 Extra international conditions (optional) - شروط إضافية عالمية (اختياري)',
    'الترتيب في القائمة (رقم أصغر = أعلى)': 'List order (smaller = higher) - الترتيب في القائمة (رقم أصغر = أعلى)',
    // رسائل التنبيه
    'هذه الميزة غير مفعّلة في باقتك': 'This feature is not enabled in your package - هذه الميزة غير مفعّلة في باقتك',
    'تعذر تحميل التصاريح، تحقق من الصلاحيات': 'Could not load permits, check permissions - تعذر تحميل التصاريح، تحقق من الصلاحيات',
    'مكتبة أنواع العمل غير مهيّأة بعد، تواصل مع الإدارة': 'Work types library is not set up yet, contact management - مكتبة أنواع العمل غير مهيّأة بعد، تواصل مع الإدارة',
    'اختر نوع العمل أولاً': 'Choose a work type first - اختر نوع العمل أولاً',
    'الموقع والمهمة مطلوبان': 'Location and task are required - الموقع والمهمة مطلوبان',
    'أجب عن كل الشروط قبل المتابعة': 'Answer all conditions before continuing - أجب عن كل الشروط قبل المتابعة',
    'لا يمكن المتابعة قبل استيفاء الشروط غير المتوفرة': 'Cannot continue until unavailable conditions are met - لا يمكن المتابعة قبل استيفاء الشروط غير المتوفرة',
    'أجب عن كل الشروط أولاً': 'Answer all conditions first - أجب عن كل الشروط أولاً',
    'اكتب سبب التجاوز (10 أحرف على الأقل)': 'Write the override reason (at least 10 characters) - اكتب سبب التجاوز (10 أحرف على الأقل)',
    'توجد شروط بلا إجابة': 'Some conditions are unanswered - توجد شروط بلا إجابة',
    'توجد شروط غير مستوفاة': 'Some conditions are not met - توجد شروط غير مستوفاة',
    'سبب التجاوز مطلوب': 'Override reason is required - سبب التجاوز مطلوب',
    '📨 أُرسل الطلب للاعتماد': '📨 Request sent for approval - أُرسل الطلب للاعتماد',
    'تعذر حفظ التصريح، تحقق من الصلاحيات': 'Could not save the permit, check permissions - تعذر حفظ التصريح، تحقق من الصلاحيات',
    'لا تملك صلاحية اعتماد هذا التصريح': 'You are not authorised to approve this permit - لا تملك صلاحية اعتماد هذا التصريح',
    'لا تملك صلاحية رفض هذا التصريح': 'You are not authorised to reject this permit - لا تملك صلاحية رفض هذا التصريح',
    'سبب الرفض مطلوب': 'Rejection reason is required - سبب الرفض مطلوب',
    'تم رفض التصريح': 'Permit rejected - تم رفض التصريح',
    'تعذر الاعتماد، تحقق من الصلاحيات': 'Could not approve, check permissions - تعذر الاعتماد، تحقق من الصلاحيات',
    'تعذر الرفض، تحقق من الصلاحيات': 'Could not reject, check permissions - تعذر الرفض، تحقق من الصلاحيات',
    'المدة بين ساعة و168 ساعة': 'Duration must be between 1 and 168 hours - المدة بين ساعة و168 ساعة',
    'تعذر الحفظ، تحقق من الصلاحيات': 'Could not save, check permissions - تعذر الحفظ، تحقق من الصلاحيات',
    'تعذر التبديل، تحقق من القواعد': 'Could not toggle, check the rules - تعذر التبديل، تحقق من القواعد',
    '✅ تم تغيير المرجعية لجلسة المدير الحالية فقط': '✅ Reference changed for the manager current session only - تم تغيير المرجعية لجلسة المدير الحالية فقط',
    '✅ حُفظ نوع العمل': '✅ Work type saved - حُفظ نوع العمل',
    'اسم نوع العمل مطلوب': 'Work type name is required - اسم نوع العمل مطلوب',
    'أدخل 3 شروط عامة على الأقل': 'Enter at least 3 general conditions - أدخل 3 شروط عامة على الأقل',
    'المكتبة في Firestore فارغة وما تراه هو المكتبة الأولية المؤقتة. استورد حزمة المحتوى (الزر أدناه) أو المكتبة الأولية.': 'The Firestore library is empty; what you see is the temporary initial library. Import the content pack (button below) or the initial library. - المكتبة في Firestore فارغة وما تراه هو المكتبة الأولية المؤقتة. استورد حزمة المحتوى (الزر أدناه) أو المكتبة الأولية.',
    'اسمح بالنوافذ المنبثقة لتصدير PDF': 'Allow pop-ups to export PDF - اسمح بالنوافذ المنبثقة لتصدير PDF',
    'مستوى الخطورة غير صالح': 'Invalid risk level - مستوى الخطورة غير صالح',
    'تعذر الحفظ، تحقق من القواعد': 'Could not save, check the rules - تعذر الحفظ، تحقق من القواعد',
    'تعذر الحذف، تحقق من القواعد': 'Could not delete, check the rules - تعذر الحذف، تحقق من القواعد',
    '✅ استُوردت المكتبة الأولية': '✅ Initial library imported - استُوردت المكتبة الأولية',
    'تعذر الاستيراد، تحقق من القواعد': 'Import failed, check the rules - تعذر الاستيراد، تحقق من القواعد',
    'الحزمة لا تحتوي بيانات صالحة': 'The pack has no valid data - الحزمة لا تحتوي بيانات صالحة',
    'تم الحذف': 'Deleted - تم الحذف'
};

window.RISK_TR_RE = [
    [/^(\d+) من (\d+) شروط مُجاب عنها$/, '$1 of $2 conditions answered - $&'],
    [/^⛔ لا يمكن إصدار التصريح (?:أو إرساله )?قبل استيفاء (\d+) شرط غير متوفر\.$/, '⛔ The permit cannot be issued until $1 unavailable condition(s) are met. - $&'],
    [/^⚠️ التجاوز الاستثنائي مفعّل لشركتك\. اكتب سبباً واضحاً؛ يُسجَّل باسمك ويراجعه (.+)\.$/, '⚠️ Exceptional override is enabled for your company. Write a clear reason; it is logged under your name and reviewed by $1. - $&'],
    [/^📨 سيُرسل للاعتماد من: (.+)$/, '📨 Will be sent for approval to: $1 - $&'],
    [/^السبب: (.*)$/, 'Reason - السبب: $1'],
    [/^بانتظار اعتمادي \((\d+)\)$/, 'Awaiting my approval ($1) - $&'],
    [/^خطورة (.+)$/, 'Risk - خطورة $1'],
    [/^(\d+) متوفر · (\d+) لا ينطبق( ·)?$/, '$1 OK · $2 N/A$3 - $&'],
    [/^(\d+) غير متوفر$/, '$1 NOT OK - $&'],
    [/ · باقٍ /, ' · Left - باقٍ '],
    [/^✅ صدر التصريح (.+)$/, '✅ Permit issued $1 - $&'],
    [/^✅ تم اعتماد التصريح (.*)$/, '✅ Permit approved $1 - $&'],
    [/^✅ حُفظت إعدادات التصاريح لقادة الشركة \((\d+)\)$/, '✅ Permit settings saved for $1 company leaders - $&'],
    [/^🔓 فُعّل التجاوز الاستثنائي لشركة (.+)$/, '🔓 Exceptional override enabled for company $1 - $&'],
    [/^🔒 عُطّل التجاوز الاستثنائي لشركة (.+)$/, '🔒 Exceptional override disabled for company $1 - $&'],
    [/^⬇️ استيراد المكتبة الأولية \((\d+) أنواع\)$/, '⬇️ Import initial library ($1 types) - $&'],
    [/^يُعرض أول 120 من (\d+)\. ضيّق البحث\.$/, 'Showing the first 120 of $1. Narrow your search. - $&'],
    [/^ملف الحزمة غير صالح \(JSON\): (.+)$/, 'Invalid pack file (JSON): $1 - $&'],
    [/^✅ استُوردت الحزمة: (.+)$/, '✅ Content pack imported: $1 - $&']
];

window.riskTr = (s) => {
    if (typeof s !== 'string') return s;
    const t = s.trim();
    if (!t) return s;
    if (Object.prototype.hasOwnProperty.call(window.RISK_TR, t)) { const r = window.RISK_TR[t]; return s.replace(t, () => r); }
    for (const [re, rep] of window.RISK_TR_RE) {
        if (re.test(t)) { const r = t.replace(re, rep); return s.replace(t, () => r); }
    }
    return s;
};

window.riskTrNode = (n) => {
    if (!n) return;
    if (n.nodeType === 3) {
        const p = n.parentNode;
        if (!p || /^(SCRIPT|STYLE|TEXTAREA)$/.test(p.nodeName)) return;
        const v = n.nodeValue, r = window.riskTr(v);
        if (r !== v) n.nodeValue = r;
    } else if (n.nodeType === 1) {
        if (/^(SCRIPT|STYLE)$/.test(n.nodeName)) return;
        ['placeholder', 'title'].forEach(a => {
            const v = n.getAttribute && n.getAttribute(a);
            if (v) { const r = window.riskTr(v); if (r !== v) n.setAttribute(a, r); }
        });
        n.childNodes.forEach(window.riskTrNode);
    }
};

(() => {
    const ids = ['winRiskPermits', 'riskWizModal', 'riskDetailModal', 'riskSettingsModal', 'riskLibModal', 'riskGlossModal', 'riskMemberFab'];
    const obs = new MutationObserver(muts => muts.forEach(m => {
        if (m.type === 'childList') m.addedNodes.forEach(window.riskTrNode);
        else if (m.type === 'characterData') window.riskTrNode(m.target);
    }));
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        window.riskTrNode(el);
        obs.observe(el, { childList: true, subtree: true, characterData: true });
    });
})();

if (!window._riskNotifWrapped) {
    const _sn = window.showNotif;
    window.showNotif = (m, ...rest) => _sn(typeof m === 'string' ? window.riskTr(m) : m, ...rest);
    window._riskNotifWrapped = true;
}

// ---- PDF ثنائي اللغة ----
window.riskPdf = (id) => {
    const p = (window._risk.permits || []).find(x => x.id === id);
    if (!p) return;
    const lv = window.RISK_LEVELS[p.level] || window.RISK_LEVELS.low;
    const s = window.riskStatus(p), sm = window.RISK_STATUS[s] || window.RISK_STATUS.pending;
    window.riskMakeQR(window.riskQrText(p), 150, (qr) => {
        const w = window.open('', '_blank');
        if (!w) return window.showNotif('اسمح بالنوافذ المنبثقة لتصدير PDF', 'error');
        const tr = (k, v) => `<tr><th>${k}</th><td>${v}</td></tr>`;
        const conds = (p.conditions || []).map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.text)}</td><td style="text-align:center">${x.status === 'ok' ? '✔ OK' : (x.status === 'no' ? '✘ NOT OK' : '— N/A')}</td></tr>`).join('');
        w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(p.permitNo || 'Permit')}</title>
<style>body{font-family:Tahoma,Arial,sans-serif;margin:24px;color:#111}h1{margin:0 0 4px;font-size:21px}.hd{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #f97316;padding-bottom:10px;margin-bottom:14px}
table{width:100%;border-collapse:collapse;margin-bottom:14px;font-size:12px}th,td{border:1px solid #bbb;padding:5px 8px;text-align:right}th{background:#f3f4f6;width:32%}
.st{display:inline-block;padding:3px 12px;border-radius:12px;background:${sm.color};color:#fff;font-weight:bold;font-size:13px}.sig{display:flex;gap:16px;margin-top:28px}.sig div{flex:1;border-top:1px solid #333;padding-top:6px;text-align:center;font-size:11px}
.ov{border:2px solid #dc2626;padding:8px;margin-bottom:14px;font-size:12px}</style></head><body>
<div class="hd"><div><h1>Permit to Work - تصريح عمل</h1><div>Permit No. - رقم التصريح: <b>${esc(p.permitNo || '')}</b> &nbsp; <span class="st">${sm.label}</span></div></div>${qr ? `<img src="${qr}" width="110" height="110">` : ''}</div>
<table>${tr('Work Type - نوع العمل', esc(p.workTypeLabel || ''))}${tr('Risk Level - مستوى الخطورة', lv.label)}${tr('Location - الموقع', esc(p.location || '—'))}${tr('Department / Task - القسم / المهمة', esc(p.task || '—'))}${tr('Description - الوصف', esc(p.description || '—'))}${tr('Workers - المنفذون', esc(p.workers || '—'))}
${tr('Requested by - مقدّم الطلب', esc(p.requesterName || '') + ' (' + (window.RISK_ROLE_LABEL[p.requesterRole] || '') + ')')}${tr('Request Date - تاريخ الطلب', window.riskFmt(p.createdAt))}${tr('Issued - تاريخ الإصدار', window.riskFmt(p.issuedAt))}${tr('Expires - ينتهي', window.riskFmt(p.expiresAt))}
${tr('Approved by - المعتمِد', esc(p.approvedBy === 'auto' ? 'Automatic (conditions met) - تلقائي (اكتمال الشروط)' : (p.approvedBy || '—')))}</table>
${p.overrideRequested ? `<div class="ov"><b>Exceptional Override - تجاوز استثنائي:</b> ${esc(p.overrideReason || '')}</div>` : ''}
<table><tr><th style="width:36px">#</th><th>Condition - الشرط</th><th style="width:80px">Status - الحالة</th></tr>${conds}</table>
<div class="sig"><div>Executor / Requester<br>المنفِّذ / مقدّم الطلب</div><div>Approver<br>المعتمِد</div><div>Safety Officer<br>مسؤول السلامة</div></div>
</body></html>`);
        w.document.close();
        setTimeout(() => { try { w.focus(); w.print(); } catch (e) {} }, 500);
    });
};

// ---- استيراد حزمة موسعة: v1 (أنواع + قاموس) و v2 (أخطار، تدقيق، تلقين، مصفوفة، قوالب) ----
window.riskLibImportPack = async (input) => {
    const files = input && input.files ? Array.from(input.files) : [];
    if (!files.length || window.userRole !== 'master') return;
    const base = (col, id) => doc(db, 'artifacts', appId, 'public', 'data', col, String(id));
    const now = Date.now(), ops = [], stats = { types: 0, gloss: 0, hazards: 0, audit: 0, toolbox: 0, meta: 0 };
    for (const f of files) {
        let pack;
        try { pack = JSON.parse(await f.text()); } catch (e) { input.value = ''; return window.showNotif('ملف الحزمة غير صالح (JSON): ' + f.name, 'error'); }
        (Array.isArray(pack.types) ? pack.types : []).forEach(t => {
            if (!t || !t.key || !t.label || !Array.isArray(t.conditions) || t.conditions.length < 3) return;
            ops.push([base('risk_library', t.key), { label: String(t.label), icon: t.icon || '📋', level: window.RISK_LEVELS[t.level] ? t.level : 'medium', conditions: t.conditions, conditionsJo: Array.isArray(t.conditionsJo) ? t.conditionsJo : [], conditionsIntl: Array.isArray(t.conditionsIntl) ? t.conditionsIntl : [], order: Number(t.order) || 0, active: true, updatedAt: now }]); stats.types++;
        });
        (Array.isArray(pack.glossary) ? pack.glossary : []).forEach((g, i) => {
            if (!g || !g.en || !g.ar) return;
            const slug = String(g.en).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || ('t' + i);
            ops.push([base('risk_glossary', (g.cat || 'g') + '-' + slug), { en: String(g.en), ar: String(g.ar), fr: String(g.fr || ''), cat: String(g.cat || 'general'), updatedAt: now }]); stats.gloss++;
        });
        (Array.isArray(pack.hazards) ? pack.hazards : []).forEach(h => { if (h && h.key && h.name) { ops.push([base('risk_hazards', h.key), Object.assign({}, h, { updatedAt: now })]); stats.hazards++; } });
        (Array.isArray(pack.toolbox) ? pack.toolbox : []).forEach(t => { if (t && t.key && t.title) { ops.push([base('risk_toolbox', t.key), Object.assign({}, t, { updatedAt: now })]); stats.toolbox++; } });
        if (pack.audit && Array.isArray(pack.audit.categories)) {
            pack.audit.categories.forEach(c => { if (c && c.key && Array.isArray(c.items)) { ops.push([base('risk_audit', c.key), Object.assign({}, c, { updatedAt: now })]); stats.audit++; } });
            if (pack.audit.scoring) { ops.push([base('risk_meta', 'auditScoring'), { data: pack.audit.scoring, updatedAt: now }]); stats.meta++; }
        }
        ['matrix', 'hierarchy', 'incidentClasses', 'incidentTemplate', 'references', 'gates'].forEach(k => {
            if (pack[k] !== undefined) { ops.push([base('risk_meta', k), { data: pack[k], updatedAt: now }]); stats.meta++; }
        });
    }
    if (!ops.length) { input.value = ''; return window.showNotif('الحزمة لا تحتوي بيانات صالحة', 'error'); }
    try {
        for (let i = 0; i < ops.length; i += 400) {
            const b = writeBatch(db);
            ops.slice(i, i + 400).forEach(([r, d]) => b.set(r, d));
            await b.commit();
        }
        window._risk.gloss = null;
        window.showNotif(`✅ استُوردت الحزمة: ${stats.types} نوع عمل، ${stats.gloss} مصطلح، ${stats.hazards} خطر، ${stats.audit} محور تدقيق، ${stats.toolbox} موضوع، ${stats.meta} إعدادات`, 'success');
        await window.riskLoadLibrary();
        window.riskLibRender();
    } catch (err) {
        console.error('risk pack import', err);
        window.showNotif('تعذر الاستيراد، تحقق من القواعد', 'error');
    }
    input.value = '';
};



// ===================== تقييم مخاطر — الدفعة 7: الحوادث + الإجراءات التصحيحية والوقائية (CAPA) =====================
window.RISK_INC_CLASSES = [['near_miss', 'Near Miss', 'حادث وشيك'], ['first_aid', 'First Aid Case', 'حالة إسعاف أولي'], ['medical', 'Medical Treatment Case', 'حالة علاج طبي'], ['restricted', 'Restricted Work Case', 'حالة عمل مقيّد'], ['lti', 'Lost Time Injury (LTI)', 'إصابة مع فقدان وقت عمل'], ['fatality', 'Fatality', 'وفاة'], ['property', 'Property Damage', 'ضرر بالممتلكات'], ['environmental', 'Environmental Incident', 'حادث بيئي'], ['dangerous', 'Dangerous Occurrence', 'واقعة خطرة']].map(x => ({ key: x[0], label: x[1] + ' - ' + x[2] }));
window.RISK_INC_NEED = { near_miss: 'leader', first_aid: 'leader', medical: 'owner', restricted: 'owner', lti: 'owner', property: 'owner', environmental: 'owner', dangerous: 'owner', fatality: 'master' };
window.RISK_INC_COLOR = { near_miss: '#38bdf8', first_aid: '#10b981', medical: '#eab308', restricted: '#f59e0b', lti: '#f97316', fatality: '#ef4444', property: '#a78bfa', environmental: '#34d399', dangerous: '#fb7185' };
window.RISK_INC_INJURY = ['first_aid', 'medical', 'restricted', 'lti', 'fatality'];
window.RISK_INC_STATUS = { reported: { label: 'Reported - تم الإبلاغ', color: '#eab308' }, investigating: { label: 'Investigating - قيد التحقيق', color: '#38bdf8' }, closed: { label: 'Closed - مغلق', color: '#10b981' } };
window.RISK_RCA_CATS = { human: 'Human factors - عوامل بشرية', equipment: 'Equipment / Machinery - معدات وآلات', procedure: 'Procedure / Method - إجراءات وطرق العمل', training: 'Training / Competence - تدريب وكفاءة', environment: 'Work environment - بيئة العمل', management: 'Management / Supervision - إدارة وإشراف', design: 'Design / Maintenance - تصميم وصيانة' };
window.RISK_CAPA_STATUS = { open: { label: 'Open - مفتوح', color: '#eab308' }, in_progress: { label: 'In Progress - قيد التنفيذ', color: '#38bdf8' }, done: { label: 'Done, to verify - منجز للتحقق', color: '#a78bfa' }, verified: { label: 'Verified - تم التحقق', color: '#10b981' }, cancelled: { label: 'Cancelled - ملغى', color: '#64748b' } };
window.RISK_CTRL_LABELS = { elimination: 'Elimination - الإزالة', substitution: 'Substitution - الاستبدال', engineering: 'Engineering - هندسية', administrative: 'Administrative - إدارية', ppe: 'PPE - معدات الوقاية' };
Object.assign(window._risk, { incidents: [], capas: [], incUnsubs: [], capaUnsubs: [], incFilter: 'all', capaFilter: 'all', inc: null, capaForm: null, errShown: {} });

window.riskToday = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
window.riskIncClassLabel = (k) => (window.RISK_INC_CLASSES.find(x => x.key === k) || { label: k }).label;
window.riskCapaOverdue = (c) => ['open', 'in_progress'].includes(c.status) && c.due && c.due < window.riskToday();

// صلاحية مراجعة الحادث: نفس هرم الصلاحيات (قائد / مالك / مدير حسب تصنيف الحادث)
window.riskIncCanReview = (i) => {
    if (!i || !['reported', 'investigating'].includes(i.status)) return false;
    const c = window.riskCtx();
    if (c.role === 'master') return true;
    if (i.needRole === 'leader') return c.role === 'leader' || c.role === 'owner';
    if (i.needRole === 'owner') return c.role === 'owner';
    return false;
};
window.riskCapaManager = () => ['master', 'owner', 'leader'].includes(window.riskCtx().role);

// ---------- الاستماع (حسب الدور) ----------
window.riskScopedListen = (colName, memberMode, setter, unsubKey) => {
    (window._risk[unsubKey] || []).forEach(u => { try { u(); } catch (e) {} });
    window._risk[unsubKey] = [];
    const c = window.riskCtx();
    if (c.role === 'member' && memberMode === 'none') { setter([]); return; }
    const col = collection(db, 'artifacts', appId, 'public', 'data', colName), bucket = {};
    const apply = (k, snap) => {
        bucket[k] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        const seen = {};
        setter([].concat(...Object.values(bucket)).filter(x => seen[x.id] ? false : (seen[x.id] = true)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
    };
    const err = e => { console.warn(colName, e); if (!window._risk.errShown[colName]) { window._risk.errShown[colName] = true; window.showNotif('Could not load ' + colName + ', check rules - تعذر تحميل البيانات، تحقق من القواعد', 'error'); } };
    const U = window._risk[unsubKey];
    if (c.role === 'master') U.push(onSnapshot(col, s => apply('all', s), err));
    else if (c.role === 'owner') Array.from(new Set([c.leaderId].concat(window._myScopeKeys || []))).filter(Boolean).slice(0, 40).forEach(k => U.push(onSnapshot(query(col, where('leaderId', '==', k)), s => apply(k, s), err)));
    else if (c.role === 'leader') U.push(onSnapshot(query(col, where('leaderId', '==', c.leaderId)), s => apply('l', s), err));
    else U.push(onSnapshot(query(col, where('requesterId', '==', c.uid)), s => apply('m', s), err));
};
window.riskIncListen = () => {
    window.riskScopedListen('risk_incidents', 'own', list => { window._risk.incidents = list; window.riskTabsRefresh(); if (window._risk.tab === 'inc') window.riskIncRender(); }, 'incUnsubs');
    window.riskScopedListen('risk_capa', 'none', list => { window._risk.capas = list; window.riskTabsRefresh(); if (window._risk.tab === 'capa') window.riskCapaRender(); }, 'capaUnsubs');
};
const _riskUnlistenPrev7 = window.riskUnlisten;
window.riskUnlisten = () => { _riskUnlistenPrev7(); ['incUnsubs', 'capaUnsubs'].forEach(k => { (window._risk[k] || []).forEach(u => { try { u(); } catch (e) {} }); window._risk[k] = []; }); };

const _riskShowPrev7 = window.riskOnShow;
window.riskOnShow = async () => {
    await _riskShowPrev7();
    window.riskTabsInit();
    window.riskIncListen();
    try {
        const s = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_meta', 'incidentClasses'));
        if (s.exists() && Array.isArray(s.data().data) && s.data().data.length) window.RISK_INC_CLASSES = s.data().data.map(x => ({ key: x.key, label: x.label }));
    } catch (e) { console.warn('inc classes', e); }
};

// ---------- التبويبات الأربعة ----------
const _riskTabsInitPrev = window.riskTabsInit;
window.riskTabsInit = () => {
    _riskTabsInitPrev();
    const ra = document.getElementById('riskRaPanel'); if (!ra) return;
    if (!document.getElementById('riskIncPanel')) {
        const inc = document.createElement('div'); inc.id = 'riskIncPanel'; inc.className = 'flex-1 overflow-y-auto p-5 hidden';
        ra.insertAdjacentElement('afterend', inc);
        const cp = document.createElement('div'); cp.id = 'riskCapaPanel'; cp.className = 'flex-1 overflow-y-auto p-5 hidden';
        inc.insertAdjacentElement('afterend', cp);
    }
};
window.riskTabsRefresh = () => {
    const tabs = document.getElementById('riskTabs'); if (!tabs) return;
    const R = window._risk, role = window.riskCtx().role;
    const nP = (R.permits || []).filter(p => window.riskCanApprove(p)).length;
    const nA = (R.assessments || []).filter(a => window.riskCanApprove(a)).length;
    const nI = (R.incidents || []).filter(i => window.riskIncCanReview(i)).length;
    const nC = (R.capas || []).filter(c => window.riskCapaOverdue(c)).length;
    const defs = [['permits', 'Permits - التصاريح', nP], ['ra', 'Risk Assessment - تقييم المخاطر', nA], ['inc', 'Incidents - الحوادث', nI]];
    if (role !== 'member') defs.push(['capa', 'CAPA - الإجراءات التصحيحية', nC]);
    tabs.innerHTML = defs.map(([k, l, n]) => { const on = R.tab === k; return `<button onclick="window.riskTabSet('${k}')" class="px-4 py-2 rounded-xl text-xs font-black whitespace-nowrap" style="background:${on ? '#f97316' : 'rgba(255,255,255,0.06)'};color:${on ? '#000' : '#cbd5e1'};border:1px solid ${on ? '#f97316' : 'rgba(255,255,255,0.12)'};">${l}${n ? ` <span class="px-1.5 rounded-full" style="background:#ef4444;color:#fff">${n}</span>` : ''}</button>`; }).join('');
};
window.riskTabSet = (k) => {
    window._risk.tab = k;
    [['permits', 'riskPermitsBox'], ['ra', 'riskRaPanel'], ['inc', 'riskIncPanel'], ['capa', 'riskCapaPanel']].forEach(([key, id]) => document.getElementById(id)?.classList.toggle('hidden', key !== k));
    window.riskTabsRefresh();
    if (k === 'ra') window.riskRaRender();
    if (k === 'inc') window.riskIncRender();
    if (k === 'capa') window.riskCapaRender();
};

// ---------- قائمة الحوادث ----------
window.riskIncSetFilter = (f) => { window._risk.incFilter = f; window.riskIncRender(); };
window.riskIncRender = () => {
    const panel = document.getElementById('riskIncPanel'); if (!panel) return;
    const all = window._risk.incidents || [], f = window._risk.incFilter;
    const open = all.filter(i => i.status !== 'closed').length, mine = all.filter(i => window.riskIncCanReview(i)).length;
    const serious = all.filter(i => ['lti', 'fatality'].includes(i.class)).length;
    const stat = (label, n, color) => `<div class="rounded-2xl p-3 text-center" style="background:${color}1a;border:1px solid ${color}40;"><p class="text-xl font-black" style="color:${color}">${n}</p><p class="text-[10px] font-black text-slate-300 mt-1">${label}</p></div>`;
    const chips = [['all', 'All - الكل'], ['mine', 'Awaiting my action - بانتظار إجرائي' + (mine ? ' (' + mine + ')' : '')], ['open', 'Open - مفتوحة'], ['closed', 'Closed - مغلقة']];
    const list = all.filter(i => f === 'all' ? true : (f === 'mine' ? window.riskIncCanReview(i) : (f === 'open' ? i.status !== 'closed' : i.status === 'closed')));
    panel.innerHTML = `
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">${stat('Total - الإجمالي', all.length, '#38bdf8')}${stat('Open - مفتوحة', open, '#eab308')}${stat('Awaiting my action - بانتظار إجرائي', mine, '#f97316')}${stat('LTI / Fatality - فقدان وقت / وفاة', serious, '#ef4444')}</div>
        <div class="flex items-center justify-between mb-3 gap-3 flex-wrap">
            <button onclick="window.riskIncNew()" class="px-5 py-3 rounded-xl font-black text-sm text-black" style="background:linear-gradient(135deg,#ef4444,#f97316);">🚨 Report Incident - إبلاغ عن حادث</button>
            <div class="flex flex-wrap gap-2">${chips.map(([k, l]) => `<button onclick="window.riskIncSetFilter('${k}')" class="px-3 py-1.5 rounded-full text-[11px] font-black" style="background:${f === k ? '#f97316' : 'rgba(255,255,255,0.06)'};color:${f === k ? '#000' : '#94a3b8'};border:1px solid ${f === k ? '#f97316' : 'rgba(255,255,255,0.1)'};">${l}</button>`).join('')}</div></div>
        <div class="grid gap-3 md:grid-cols-2">${list.length ? list.map(i => {
            const sm = window.RISK_INC_STATUS[i.status] || window.RISK_INC_STATUS.reported, col = window.RISK_INC_COLOR[i.class] || '#94a3b8', need = window.riskIncCanReview(i);
            return `<div onclick="window.riskIncOpen('${i.id}')" class="rounded-2xl p-4 cursor-pointer" style="background:linear-gradient(160deg,rgba(255,255,255,0.06),rgba(255,255,255,0.015));border:1px solid ${need ? '#f97316' : sm.color + '55'};">
                <div class="flex items-center justify-between mb-2"><span class="text-[10px] px-2.5 py-1 rounded-full font-black" style="background:${sm.color}26;color:${sm.color}">${sm.label}</span><span class="text-slate-500 text-[10px] font-mono">${esc(i.incNo || '')}</span></div>
                <p class="text-[11px] font-black" style="color:${col}">● ${esc(window.riskIncClassLabel(i.class))}</p>
                <p class="text-white font-black text-sm mt-1">📍 ${esc(i.location || '—')}</p>
                <p class="text-slate-400 text-xs mt-1">${window.riskFmt(i.dateTime)}</p>
                <p class="text-slate-500 text-[10px] mt-2">${esc(i.requesterName || '')} · ${window.RISK_ROLE_LABEL[i.requesterRole] || ''}</p>
                ${need ? '<p class="text-orange-300 text-[11px] font-black mt-2">⏳ Awaiting your action - بانتظار إجرائك</p>' : ''}</div>`;
        }).join('') : '<p class="text-center text-slate-600 text-sm py-12 md:col-span-2">No incidents in this view. - لا توجد حوادث في هذا العرض.</p>'}</div>`;
};

// ---------- نموذج الإبلاغ عن حادث ----------
window.riskIncNew = () => {
    if (!window.riskAllowed()) return window.showNotif('This feature is not enabled in your package - هذه الميزة غير مفعّلة في باقتك', 'error');
    const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    window._risk.inc = { class: '', dt: now, location: '', task: '', permitId: '', hazardKey: '', injured: '', injFn: '', witnesses: '', informedWho: '', before: '', during: '', after: '', observed: '', heard: '', injuryDesc: '', firstAid: '', secured: false, securedNote: '', alerted: '', statements: '', attach: '', verified: false };
    const m = document.getElementById('riskIncModal'); m?.classList.remove('hidden'); m?.classList.add('flex');
    window.riskIncFormRender();
};
window.riskIncFormClose = () => { const m = document.getElementById('riskIncModal'); m?.classList.add('hidden'); m?.classList.remove('flex'); window._risk.inc = null; };
window.riskIncSet = (k, v) => { if (window._risk.inc) window._risk.inc[k] = v; };
window.riskIncClassPick = (v) => { window._risk.inc.class = v; window.riskIncFormRender(); };

window.riskIncFormRender = () => {
    const f = window._risk.inc, body = document.getElementById('riskIncBody'); if (!f || !body) return;
    const cls = 'erg-input lux-field-input text-right w-full mb-2';
    const L = (t) => `<p class="text-slate-400 text-[11px] font-black mb-1">${t}</p>`;
    const H = (t) => `<p class="text-orange-300 text-xs font-black mt-4 mb-2 pb-1" style="border-bottom:1px solid rgba(249,115,22,0.3)">${t}</p>`;
    const inp = (k, ph) => `<input class="${cls}" value="${esc(f[k])}" ${ph ? `placeholder="${ph}"` : ''} oninput="window.riskIncSet('${k}',this.value)">`;
    const ta = (k, rows) => `<textarea rows="${rows || 2}" class="${cls}" oninput="window.riskIncSet('${k}',this.value)">${esc(f[k])}</textarea>`;
    const injury = window.RISK_INC_INJURY.includes(f.class);
    const permits = (window._risk.permits || []).map(p => `<option value="${p.id}" ${f.permitId === p.id ? 'selected' : ''}>${esc(p.permitNo)} · ${esc(p.workTypeLabel || '')}</option>`).join('');
    const hz = (window._risk.hazards || []).map(h => `<option value="${h.id}" ${f.hazardKey === h.id ? 'selected' : ''}>${esc(h.name)}</option>`).join('');
    body.innerHTML = `
        ${H('1 · General information - معلومات أساسية')}
        ${L('Incident classification - تصنيف الحادث *')}<select class="${cls}" onchange="window.riskIncClassPick(this.value)"><option value="">— Select - اختر —</option>${window.RISK_INC_CLASSES.map(c => `<option value="${c.key}" ${f.class === c.key ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select>
        ${f.class ? `<p class="text-[11px] mb-2" style="color:${window.RISK_INC_COLOR[f.class] || '#94a3b8'}">Reviewed by - يراجعه: ${window.RISK_LEVELS[({ leader: 'medium', owner: 'high', master: 'critical' })[window.RISK_INC_NEED[f.class]]].who}</p>` : ''}
        ${L('Date and time of the incident - تاريخ ووقت الحادث *')}<input type="datetime-local" class="${cls}" value="${esc(f.dt)}" onchange="window.riskIncSet('dt',this.value)">
        ${L('Precise location (building, floor, workshop, zone) - المكان الدقيق *')}${inp('location')}
        ${L('Department or task - القسم أو المهمة')}${inp('task')}
        ${H('2 · Persons concerned - الأشخاص المعنيون')}
        <p class="text-amber-300 text-[10px] mb-2">🛡️ Protect personal data; record only what the company procedure requires. - احمِ البيانات الشخصية ولا تذكر إلا ما تتطلبه إجراءات المؤسسة.</p>
        ${L('Injured person (only necessary details) - المصاب (البيانات الضرورية فقط)')}${inp('injured')}
        ${L('Function and task at the time - الوظيفة والمهمة وقت الحادث')}${inp('injFn')}
        ${L('Witnesses and professional contact - الشهود ووسيلة التواصل المهنية')}${inp('witnesses')}
        ${L('Responsible person informed - المسؤول الذي تم إبلاغه')}${inp('informedWho')}
        ${H('3 · Description of facts - وصف ما حدث')}
        <p class="text-slate-500 text-[10px] mb-2">✅ Precise: "The foot slipped on a wet floor at [time]" - جيد: «انزلقت القدم على أرض مبللة عند الساعة...» &nbsp; ❌ Avoid: "The worker was negligent" - تجنّب: «كان العامل مهملاً»</p>
        ${L('Before the incident - ما جرى قبل الحادث')}${ta('before')}
        ${L('During the incident * - ما جرى أثناء الحادث *')}${ta('during', 3)}
        ${L('After the incident - ما جرى بعد الحادث')}${ta('after')}
        ${L('Observed facts - الوقائع التي شوهدت')}${ta('observed')}
        ${L('Heard or assumed (keep separate) - ما سُمع أو افتُرض (افصله)')}${ta('heard')}
        ${H('4 · Injury and immediate measures - الإصابة والإجراءات الفورية')}
        ${L('Factual injury description, no diagnosis ' + (injury ? '*' : '') + ' - وصف موضوعي للإصابة دون تشخيص ' + (injury ? '*' : ''))}${ta('injuryDesc')}
        ${L('First aid / emergency help and time - الإسعافات أو النجدة ووقت طلبها')}${inp('firstAid')}
        <label class="flex items-center gap-2 text-slate-300 text-xs font-black mb-2"><input type="checkbox" ${f.secured ? 'checked' : ''} onchange="window.riskIncSet('secured',this.checked)"> Area secured / danger removed - تم تأمين المكان أو إيقاف الخطر</label>
        ${inp('securedNote', 'Details - تفاصيل')}
        ${L('Who was alerted and when - من تم إبلاغه ومتى')}${inp('alerted')}
        ${H('5 · Witnesses and attachments - الشهود والمرفقات')}
        ${L('Witness statements (each in their own words) - إفادات الشهود بكلماتهم')}${ta('statements', 3)}
        ${L('Photos / sketch / documents kept (reference) - الصور والمخططات والمستندات المحفوظة (مرجع)')}${inp('attach')}
        <p class="text-amber-300 text-[10px] mb-2">⚠️ Do not alter the scene before documenting it, except to remove immediate danger. - لا تغيّر المشهد قبل توثيقه إلا لإزالة خطر فوري.</p>
        ${H('6 · Link and verification - الربط والمراجعة')}
        ${L('Related permit (optional) - التصريح المرتبط (اختياري)')}<select class="${cls}" onchange="window.riskIncSet('permitId',this.value)"><option value="">— None - بدون —</option>${permits}</select>
        ${L('Related hazard (optional) - الخطر المرتبط (اختياري)')}<select class="${cls}" onchange="window.riskIncSet('hazardKey',this.value)"><option value="">— None - بدون —</option>${hz}</select>
        <label class="flex items-start gap-2 text-slate-200 text-xs font-black mt-2"><input type="checkbox" class="mt-1" ${f.verified ? 'checked' : ''} onchange="window.riskIncSet('verified',this.checked)"> I verified dates, names and facts; unknown items are left blank, not guessed. - راجعتُ التواريخ والأسماء والوقائع، وتركت المجهول فارغاً دون تخمين.</label>
        <div class="flex gap-2 mt-4"><button onclick="window.riskIncSubmit()" class="flex-1 py-3 rounded-xl font-black text-sm text-black" style="background:linear-gradient(135deg,#ef4444,#f97316);">Submit report - إرسال التقرير</button>
        <button onclick="window.riskIncFormClose()" class="flex-1 py-3 rounded-xl font-black text-sm text-slate-200" style="background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.12);">Cancel - إلغاء</button></div>`;
};

window.riskIncSubmit = async () => {
    const f = window._risk.inc; if (!f) return;
    const E = (m) => window.showNotif(m, 'error');
    if (!f.class) return E('Choose the incident classification - اختر تصنيف الحادث');
    if (!f.dt) return E('Date and time are required - التاريخ والوقت مطلوبان');
    if (!f.location.trim()) return E('Location is required - الموقع مطلوب');
    if (f.during.trim().length < 10) return E('Describe what happened during the incident (10+ characters) - صف ما جرى أثناء الحادث (10 أحرف فأكثر)');
    if (window.RISK_INC_INJURY.includes(f.class) && f.injuryDesc.trim().length < 5) return E('Injury description is required - وصف الإصابة مطلوب');
    if (!f.verified) return E('Confirm that you verified the report - أكّد مراجعة التقرير');
    const c = window.riskCtx(), now = Date.now(), p = (window._risk.permits || []).find(x => x.id === f.permitId), hz = (window._risk.hazards || []).find(x => x.id === f.hazardKey);
    const data = {
        incNo: 'INC-' + new Date().getFullYear() + '-' + Math.random().toString(36).substring(2, 8).toUpperCase(),
        companyId: c.companyId, leaderId: c.leaderId, requesterId: c.uid, requesterName: c.name, requesterRole: c.role,
        class: f.class, needRole: window.RISK_INC_NEED[f.class], dateTime: new Date(f.dt).getTime(),
        location: f.location.trim(), task: f.task.trim(), injured: f.injured.trim(), injFn: f.injFn.trim(), witnesses: f.witnesses.trim(), informedWho: f.informedWho.trim(),
        before: f.before.trim(), during: f.during.trim(), after: f.after.trim(), observed: f.observed.trim(), heard: f.heard.trim(),
        facts: [f.before, f.during, f.after].map(x => x.trim()).filter(Boolean).join('\n'),
        injuryDesc: f.injuryDesc.trim(), firstAid: f.firstAid.trim(), secured: f.secured === true, securedNote: f.securedNote.trim(), alerted: f.alerted.trim(),
        statements: f.statements.trim(), attach: f.attach.trim(), verified: true, status: 'reported', createdAt: now
    };
    if (p) { data.permitId = p.id; data.permitNo = p.permitNo; }
    if (hz) { data.hazardKey = hz.id; data.hazard = hz.name; }
    try {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'risk_incidents'), data);
        window.riskIncFormClose();
        window.showNotif('✅ Incident reported ' + data.incNo + ' - تم الإبلاغ عن الحادث', 'success');
    } catch (e) { console.error('inc submit', e); E('Could not save the report, check permissions - تعذر حفظ التقرير، تحقق من الصلاحيات'); }
};

// ---------- بطاقة الحادث + التحقيق + الإغلاق ----------
window.riskIncOpen = (id) => {
    const i = (window._risk.incidents || []).find(x => x.id === id); if (!i) return;
    window._risk.incDetailId = id;
    const sm = window.RISK_INC_STATUS[i.status] || window.RISK_INC_STATUS.reported, can = window.riskIncCanReview(i), col = window.RISK_INC_COLOR[i.class] || '#94a3b8';
    const row = (k, v) => v ? `<div class="flex justify-between gap-3 py-1.5" style="border-bottom:1px solid rgba(255,255,255,0.06)"><span class="text-white text-xs font-bold text-left" style="white-space:pre-wrap">${v}</span><span class="text-slate-500 text-xs font-black shrink-0">${k}</span></div>` : '';
    const caps = (window._risk.capas || []).filter(c => c.sourceType === 'incident' && c.sourceId === id);
    const cls = 'erg-input lux-field-input text-right w-full mb-2';
    const whys = (i.whys || []);
    const invForm = can && i.status === 'investigating' ? `<div class="rounded-xl p-3 mt-3" style="background:rgba(56,189,248,0.07);border:1px solid rgba(56,189,248,0.3);">
        <p class="text-sky-300 text-xs font-black mb-2">🔎 Root cause analysis - تحليل السبب الجذري</p>
        <select id="riskInv_cat" class="${cls}"><option value="">— Root cause category - فئة السبب الجذري —</option>${Object.keys(window.RISK_RCA_CATS).map(k => `<option value="${k}" ${i.rootCauseCategory === k ? 'selected' : ''}>${window.RISK_RCA_CATS[k]}</option>`).join('')}</select>
        ${[0, 1, 2, 3, 4].map(n => `<input id="riskInv_why${n}" class="${cls}" placeholder="Why ${n + 1}? - لماذا ${n + 1}؟" value="${esc(whys[n] || '')}">`).join('')}
        <textarea id="riskInv_contrib" rows="2" class="${cls}" placeholder="Contributing factors - العوامل المساهمة">${esc(i.contributing || '')}</textarea>
        <textarea id="riskInv_root" rows="2" class="${cls}" placeholder="Root cause summary * - ملخص السبب الجذري *">${esc(i.rootCause || '')}</textarea>
        <button onclick="window.riskIncSaveInv('${id}')" class="w-full py-2.5 rounded-xl font-black text-xs text-black mb-2" style="background:linear-gradient(135deg,#38bdf8,#7dd3fc);">💾 Save investigation - حفظ التحقيق</button>
        <button onclick="window.riskCapaNew('incident','${id}','${esc(i.incNo)}','${i.leaderId}')" class="w-full py-2.5 rounded-xl font-black text-xs text-black mb-2" style="background:linear-gradient(135deg,#f97316,#fbbf24);">➕ Create corrective action (CAPA) - إنشاء إجراء تصحيحي</button>
        <textarea id="riskInv_close" rows="2" class="${cls}" placeholder="Closure note - ملاحظة الإغلاق">${esc(i.closureNote || '')}</textarea>
        <button onclick="window.riskIncClose('${id}')" class="w-full py-2.5 rounded-xl font-black text-xs text-black" style="background:linear-gradient(135deg,#10b981,#34d399);">✅ Close incident - إغلاق الحادث</button></div>` : '';
    document.getElementById('riskIncDetailBody').innerHTML = `
        <div class="text-center mb-3"><p class="text-slate-400 text-[11px] font-mono">${esc(i.incNo || '')}</p>
        <span class="inline-block mt-1 text-xs px-3 py-1 rounded-full font-black" style="background:${sm.color}26;color:${sm.color}">${sm.label}</span>
        <p class="text-xs font-black mt-2" style="color:${col}">● ${esc(window.riskIncClassLabel(i.class))}</p></div>
        ${row('Date - التاريخ', window.riskFmt(i.dateTime))}${row('Location - الموقع', esc(i.location || ''))}${row('Task - المهمة', esc(i.task || ''))}
        ${row('Reported by - مقدّم البلاغ', esc(i.requesterName || '') + ' · ' + (window.RISK_ROLE_LABEL[i.requesterRole] || ''))}
        ${row('Injured - المصاب', esc(i.injured || ''))}${row('Function - الوظيفة', esc(i.injFn || ''))}${row('Witnesses - الشهود', esc(i.witnesses || ''))}${row('Informed - أُبلغ', esc(i.informedWho || ''))}
        ${row('Before - قبل', esc(i.before || ''))}${row('During - أثناء', esc(i.during || ''))}${row('After - بعد', esc(i.after || ''))}
        ${row('Observed - المشاهَد', esc(i.observed || ''))}${row('Heard / assumed - المسموع / المفترض', esc(i.heard || ''))}
        ${row('Injury - الإصابة', esc(i.injuryDesc || ''))}${row('First aid - الإسعاف', esc(i.firstAid || ''))}${row('Area secured - تأمين المكان', i.secured ? '✅ ' + esc(i.securedNote || '') : '')}${row('Alerted - تم إبلاغ', esc(i.alerted || ''))}
        ${row('Statements - الإفادات', esc(i.statements || ''))}${row('Attachments - المرفقات', esc(i.attach || ''))}
        ${row('Permit - التصريح', esc(i.permitNo || ''))}${row('Hazard - الخطر', esc(i.hazard || ''))}
        ${i.reviewedBy ? row('Reviewed by - راجعه', esc(i.reviewedBy)) : ''}
        ${i.rootCauseCategory ? row('Root cause category - فئة السبب', window.RISK_RCA_CATS[i.rootCauseCategory] || '') : ''}${whys.length ? row('5 Whys - لماذا الخمسة', whys.map((w, n) => (n + 1) + '. ' + esc(w)).join('<br>')) : ''}
        ${row('Contributing - العوامل المساهمة', esc(i.contributing || ''))}${row('Root cause - السبب الجذري', esc(i.rootCause || ''))}${row('Closure note - ملاحظة الإغلاق', esc(i.closureNote || ''))}
        ${caps.length ? `<p class="text-slate-500 text-[11px] font-black mt-4 mb-1">Linked actions (CAPA) - الإجراءات المرتبطة</p>${caps.map(c => { const cm = window.RISK_CAPA_STATUS[c.status] || window.RISK_CAPA_STATUS.open; return `<div onclick="window.riskCapaOpen('${c.id}')" class="rounded-lg px-3 py-2 mb-1 cursor-pointer text-xs" style="background:rgba(255,255,255,0.04);border:1px solid ${cm.color}55;"><span style="color:${cm.color}" class="font-black">${cm.label}</span> · <span class="text-white">${esc(c.title)}</span></div>`; }).join('')}` : ''}
        ${can && i.status === 'reported' ? `<button onclick="window.riskIncStart('${id}')" class="w-full mt-4 py-3 rounded-xl font-black text-sm text-black" style="background:linear-gradient(135deg,#38bdf8,#7dd3fc);">🔎 Start investigation - بدء التحقيق</button>` : ''}
        ${invForm}
        <button onclick="window.riskIncPdf('${id}')" class="w-full mt-3 py-3 rounded-xl font-black text-sm text-cyan-200" style="background:rgba(34,211,238,0.12);border:1px solid rgba(34,211,238,0.35);">📄 Export / Print report - تصدير / طباعة التقرير</button>`;
    const m = document.getElementById('riskIncDetailModal'); m?.classList.remove('hidden'); m?.classList.add('flex');
};
window.riskIncCloseDetail = () => { const m = document.getElementById('riskIncDetailModal'); m?.classList.add('hidden'); m?.classList.remove('flex'); window._risk.incDetailId = null; };
window.riskIncRef = (id) => doc(db, 'artifacts', appId, 'public', 'data', 'risk_incidents', id);

window.riskIncStart = async (id) => {
    const i = (window._risk.incidents || []).find(x => x.id === id);
    if (!window.riskIncCanReview(i)) return window.showNotif('You are not authorised - لا تملك الصلاحية', 'error');
    const c = window.riskCtx();
    try { await updateDoc(window.riskIncRef(id), { status: 'investigating', reviewedBy: c.name, reviewedByRole: c.role, reviewedAt: Date.now() }); window.showNotif('🔎 Investigation started - بدأ التحقيق', 'success'); window.riskIncCloseDetail(); }
    catch (e) { console.error(e); window.showNotif('Could not update, check permissions - تعذر التحديث، تحقق من الصلاحيات', 'error'); }
};
window.riskIncInvData = () => {
    const v = (id) => (document.getElementById(id)?.value || '').trim();
    return { rootCauseCategory: v('riskInv_cat'), whys: [0, 1, 2, 3, 4].map(n => v('riskInv_why' + n)).filter(Boolean), contributing: v('riskInv_contrib'), rootCause: v('riskInv_root') };
};
window.riskIncSaveInv = async (id) => {
    const i = (window._risk.incidents || []).find(x => x.id === id);
    if (!window.riskIncCanReview(i)) return window.showNotif('You are not authorised - لا تملك الصلاحية', 'error');
    try { await updateDoc(window.riskIncRef(id), Object.assign({ status: 'investigating' }, window.riskIncInvData())); window.showNotif('💾 Investigation saved - حُفظ التحقيق', 'success'); setTimeout(() => window.riskIncOpen(id), 350); }
    catch (e) { console.error(e); window.showNotif('Could not save, check permissions - تعذر الحفظ، تحقق من الصلاحيات', 'error'); }
};
window.riskIncClose = async (id) => {
    const i = (window._risk.incidents || []).find(x => x.id === id);
    if (!window.riskIncCanReview(i)) return window.showNotif('You are not authorised - لا تملك الصلاحية', 'error');
    const inv = window.riskIncInvData();
    if (!inv.rootCause) return window.showNotif('Root cause summary is required to close - ملخص السبب الجذري مطلوب للإغلاق', 'error');
    const caps = (window._risk.capas || []).filter(c => c.sourceType === 'incident' && c.sourceId === id);
    if (!['near_miss', 'first_aid'].includes(i.class) && !caps.length) return window.showNotif('Create at least one corrective action before closing - أنشئ إجراءً تصحيحياً واحداً على الأقل قبل الإغلاق', 'error');
    if (caps.some(c => !['verified', 'cancelled'].includes(c.status))) return window.showNotif('All actions must be verified or cancelled before closing - يجب التحقق من كل الإجراءات أو إلغاؤها قبل الإغلاق', 'error');
    try {
        await updateDoc(window.riskIncRef(id), Object.assign({ status: 'closed', closedAt: Date.now(), closureNote: (document.getElementById('riskInv_close')?.value || '').trim() }, inv));
        window.showNotif('✅ Incident closed - أُغلق الحادث', 'success'); window.riskIncCloseDetail();
    } catch (e) { console.error(e); window.showNotif('Could not close, check permissions - تعذر الإغلاق، تحقق من الصلاحيات', 'error'); }
};

window.riskIncPdf = (id) => {
    const i = (window._risk.incidents || []).find(x => x.id === id); if (!i) return;
    const w = window.open('', '_blank'); if (!w) return window.showNotif('Allow pop-ups to export PDF - اسمح بالنوافذ المنبثقة لتصدير PDF', 'error');
    const tr = (k, v) => v ? `<tr><th>${k}</th><td>${esc(v).replace(/\n/g, '<br>')}</td></tr>` : '';
    const sec = (t) => `<tr><td colspan="2" style="background:#fff3e6;font-weight:bold">${t}</td></tr>`;
    w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(i.incNo || 'Incident')}</title>
<style>body{font-family:Tahoma,Arial,sans-serif;margin:22px;color:#111}h1{margin:0 0 4px;font-size:20px}.hd{border-bottom:3px solid #ef4444;padding-bottom:8px;margin-bottom:12px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #bbb;padding:5px 8px;text-align:right;vertical-align:top}th{background:#f3f4f6;width:30%}.sig{display:flex;gap:16px;margin-top:28px}.sig div{flex:1;border-top:1px solid #333;padding-top:6px;text-align:center;font-size:11px}small{color:#555}</style></head><body>
<div class="hd"><h1>Work Accident Detailed Report - تقرير مفصل عن حادث عمل</h1><div>Ref - المرجع: <b>${esc(i.incNo || '')}</b> &nbsp; Class - التصنيف: ${esc(window.riskIncClassLabel(i.class))} &nbsp; Status - الحالة: ${(window.RISK_INC_STATUS[i.status] || {}).label || ''}</div></div>
<table>${sec('1 · General Information - معلومات أساسية')}${tr('Date and time - التاريخ والوقت', window.riskFmt(i.dateTime))}${tr('Location - المكان', i.location)}${tr('Task - القسم أو المهمة', i.task)}${tr('Report date - تاريخ إعداد التقرير', window.riskFmt(i.createdAt))}${tr('Prepared by - أعدّه', (i.requesterName || '') + ' (' + (window.RISK_ROLE_LABEL[i.requesterRole] || '') + ')')}
${sec('2 · Persons Concerned - الأشخاص المعنيون')}${tr('Injured person - المصاب', i.injured)}${tr('Function - الوظيفة', i.injFn)}${tr('Witnesses - الشهود', i.witnesses)}${tr('Informed - المسؤول المُبلَّغ', i.informedWho)}
${sec('3 · Description of Facts - وصف ما حدث')}${tr('Before - قبل', i.before)}${tr('During - أثناء', i.during)}${tr('After - بعد', i.after)}${tr('Observed - المشاهَد', i.observed)}${tr('Heard / assumed - المسموع / المفترض', i.heard)}
${sec('4 · Injury and Immediate Measures - الإصابة والإجراءات الفورية')}${tr('Injury - الإصابة', i.injuryDesc)}${tr('First aid - الإسعاف', i.firstAid)}${tr('Area secured - تأمين المكان', i.secured ? 'Yes - نعم. ' + (i.securedNote || '') : '')}${tr('Alerted - تم إبلاغ', i.alerted)}
${sec('5 · Witnesses and Attachments - الشهود والمرفقات')}${tr('Statements - الإفادات', i.statements)}${tr('Attachments - المرفقات', i.attach)}
${sec('6 · Investigation - التحقيق')}${tr('Root cause category - فئة السبب', window.RISK_RCA_CATS[i.rootCauseCategory] || '')}${tr('5 Whys - لماذا الخمسة', (i.whys || []).map((x, n) => (n + 1) + '. ' + x).join('\n'))}${tr('Contributing factors - العوامل المساهمة', i.contributing)}${tr('Root cause - السبب الجذري', i.rootCause)}${tr('Closure note - ملاحظة الإغلاق', i.closureNote)}${tr('Reviewed by - راجعه', i.reviewedBy)}</table>
<p><small>This report documents facts and helps prevent recurrence; it does not alone determine legal responsibility. - التقرير يوثق الوقائع ويساعد على منع تكرار الحادث ولا يحدد المسؤولية القانونية وحده.</small></p>
<div class="sig"><div>Reporter<br>مقدّم البلاغ</div><div>Reviewer<br>المراجِع</div><div>Safety Officer<br>مسؤول السلامة</div></div></body></html>`);
    w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (e) {} }, 500);
};

// ---------- الإجراءات التصحيحية والوقائية (CAPA) ----------
window.riskCapaSetFilter = (f) => { window._risk.capaFilter = f; window.riskCapaRender(); };
window.riskCapaRender = () => {
    const panel = document.getElementById('riskCapaPanel'); if (!panel) return;
    const all = window._risk.capas || [], f = window._risk.capaFilter;
    const n = (fn) => all.filter(fn).length;
    const stat = (label, v, color) => `<div class="rounded-2xl p-3 text-center" style="background:${color}1a;border:1px solid ${color}40;"><p class="text-xl font-black" style="color:${color}">${v}</p><p class="text-[10px] font-black text-slate-300 mt-1">${label}</p></div>`;
    const chips = [['all', 'All - الكل'], ['overdue', 'Overdue - متأخرة'], ['open', 'Open / In progress - مفتوحة'], ['done', 'Done, to verify - للتحقق'], ['verified', 'Verified - تم التحقق']];
    const list = all.filter(c => f === 'all' ? true : (f === 'overdue' ? window.riskCapaOverdue(c) : (f === 'open' ? ['open', 'in_progress'].includes(c.status) : c.status === f)));
    panel.innerHTML = `
        <div class="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">${stat('Total - الإجمالي', all.length, '#38bdf8')}${stat('Open - مفتوحة', n(c => ['open', 'in_progress'].includes(c.status)), '#eab308')}${stat('Overdue - متأخرة', n(c => window.riskCapaOverdue(c)), '#ef4444')}${stat('To verify - للتحقق', n(c => c.status === 'done'), '#a78bfa')}${stat('Verified - تم التحقق', n(c => c.status === 'verified'), '#10b981')}</div>
        <div class="flex items-center justify-between mb-3 gap-3 flex-wrap">
            <button onclick="window.riskCapaNew('manual','','','')" class="px-5 py-3 rounded-xl font-black text-sm text-black" style="background:linear-gradient(135deg,#f97316,#fbbf24);">➕ New Action - إجراء جديد</button>
            <div class="flex flex-wrap gap-2">${chips.map(([k, l]) => `<button onclick="window.riskCapaSetFilter('${k}')" class="px-3 py-1.5 rounded-full text-[11px] font-black" style="background:${f === k ? '#f97316' : 'rgba(255,255,255,0.06)'};color:${f === k ? '#000' : '#94a3b8'};border:1px solid ${f === k ? '#f97316' : 'rgba(255,255,255,0.1)'};">${l}</button>`).join('')}</div></div>
        <div class="grid gap-3 md:grid-cols-2">${list.length ? list.map(c => {
            const sm = window.RISK_CAPA_STATUS[c.status] || window.RISK_CAPA_STATUS.open, od = window.riskCapaOverdue(c);
            return `<div onclick="window.riskCapaOpen('${c.id}')" class="rounded-2xl p-4 cursor-pointer" style="background:linear-gradient(160deg,rgba(255,255,255,0.06),rgba(255,255,255,0.015));border:1px solid ${od ? '#ef4444' : sm.color + '55'};">
                <div class="flex items-center justify-between mb-2"><span class="text-[10px] px-2.5 py-1 rounded-full font-black" style="background:${sm.color}26;color:${sm.color}">${sm.label}</span><span class="text-slate-500 text-[10px] font-mono">${esc(c.capaNo || '')}</span></div>
                <p class="text-white font-black text-sm">${esc(c.title || '')}</p>
                <p class="text-slate-400 text-xs mt-1">👤 ${esc(c.owner || '—')} · 📅 <span style="color:${od ? '#f87171' : '#94a3b8'}">${esc(c.due || '—')}${od ? ' ⚠️' : ''}</span></p>
                <div class="flex items-center gap-2 mt-2">${window.riskRaBadge(c.priority)} <span class="text-slate-500 text-[10px]">${esc(c.sourceNo || (c.sourceType === 'manual' ? 'Manual - يدوي' : ''))}</span></div></div>`;
        }).join('') : '<p class="text-center text-slate-600 text-sm py-12 md:col-span-2">No actions in this view. - لا توجد إجراءات في هذا العرض.</p>'}</div>`;
};

window.riskCapaNew = (srcType, srcId, srcNo, leaderId) => {
    if (!window.riskCapaManager()) return window.showNotif('Only leaders and above create actions - الإجراءات ينشئها القائد فما فوق', 'error');
    window._risk.capaForm = { srcType, srcId, srcNo, leaderId: leaderId || window.riskCtx().leaderId, title: '', description: '', type: 'corrective', controlLevel: 'administrative', priority: 'medium', owner: '', due: '' };
    window.riskIncCloseDetail();
    const m = document.getElementById('riskCapaModal'); m?.classList.remove('hidden'); m?.classList.add('flex');
    window.riskCapaFormRender();
};
window.riskCapaFormClose = () => { const m = document.getElementById('riskCapaModal'); m?.classList.add('hidden'); m?.classList.remove('flex'); window._risk.capaForm = null; };
window.riskCapaSet = (k, v) => { if (window._risk.capaForm) window._risk.capaForm[k] = v; };
window.riskCapaFormRender = () => {
    const f = window._risk.capaForm, body = document.getElementById('riskCapaBody'); if (!f || !body) return;
    const cls = 'erg-input lux-field-input text-right w-full mb-2', L = (t) => `<p class="text-slate-400 text-[11px] font-black mb-1">${t}</p>`;
    body.innerHTML = `${f.srcNo ? `<p class="text-cyan-200 text-xs font-black mb-2">Source - المصدر: ${esc(f.srcNo)}</p>` : ''}
        ${L('Action title - عنوان الإجراء *')}<input class="${cls}" value="${esc(f.title)}" oninput="window.riskCapaSet('title',this.value)">
        ${L('Details - التفاصيل')}<textarea rows="3" class="${cls}" oninput="window.riskCapaSet('description',this.value)">${esc(f.description)}</textarea>
        <div class="flex gap-2"><div class="flex-1">${L('Type - النوع')}<select class="${cls}" onchange="window.riskCapaSet('type',this.value)"><option value="corrective" ${f.type === 'corrective' ? 'selected' : ''}>Corrective - تصحيحي</option><option value="preventive" ${f.type === 'preventive' ? 'selected' : ''}>Preventive - وقائي</option></select></div>
        <div class="flex-1">${L('Priority - الأولوية')}<select class="${cls}" onchange="window.riskCapaSet('priority',this.value)">${Object.keys(window.RISK_LEVELS).map(k => `<option value="${k}" ${f.priority === k ? 'selected' : ''}>${window.RISK_LEVELS[k].label}</option>`).join('')}</select></div></div>
        ${L('Control level (hierarchy of controls) - مستوى الضبط (تسلسل الضوابط)')}<select class="${cls}" onchange="window.riskCapaSet('controlLevel',this.value)">${Object.keys(window.RISK_CTRL_LABELS).map(k => `<option value="${k}" ${f.controlLevel === k ? 'selected' : ''}>${window.RISK_CTRL_LABELS[k]}</option>`).join('')}</select>
        <div class="flex gap-2"><div class="flex-1">${L('Responsible person - المسؤول عن التنفيذ *')}<input class="${cls}" value="${esc(f.owner)}" oninput="window.riskCapaSet('owner',this.value)"></div>
        <div class="flex-1">${L('Due date - الموعد النهائي *')}<input type="date" class="${cls}" value="${esc(f.due)}" onchange="window.riskCapaSet('due',this.value)"></div></div>
        <div class="flex gap-2 mt-3"><button onclick="window.riskCapaSubmit()" class="flex-1 py-3 rounded-xl font-black text-sm text-black" style="background:linear-gradient(135deg,#f97316,#fbbf24);">Create - إنشاء</button>
        <button onclick="window.riskCapaFormClose()" class="flex-1 py-3 rounded-xl font-black text-sm text-slate-200" style="background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.12);">Cancel - إلغاء</button></div>`;
};
window.riskCapaSubmit = async () => {
    const f = window._risk.capaForm; if (!f) return;
    if (!f.title.trim()) return window.showNotif('Action title is required - عنوان الإجراء مطلوب', 'error');
    if (!f.owner.trim() || !f.due) return window.showNotif('Responsible person and due date are required - المسؤول والموعد مطلوبان', 'error');
    const c = window.riskCtx();
    const data = {
        capaNo: 'CA-' + new Date().getFullYear() + '-' + Math.random().toString(36).substring(2, 8).toUpperCase(),
        companyId: c.companyId, leaderId: f.leaderId, creatorId: c.uid, creatorName: c.name, creatorRole: c.role,
        sourceType: f.srcType, sourceId: f.srcId, sourceNo: f.srcNo,
        title: f.title.trim(), description: f.description.trim(), type: f.type, controlLevel: f.controlLevel, priority: f.priority,
        owner: f.owner.trim(), due: f.due, status: 'open', createdAt: Date.now()
    };
    try { await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'risk_capa'), data); window.riskCapaFormClose(); window.showNotif('✅ Action created ' + data.capaNo + ' - أُنشئ الإجراء', 'success'); }
    catch (e) { console.error('capa submit', e); window.showNotif('Could not save the action, check permissions - تعذر حفظ الإجراء، تحقق من الصلاحيات', 'error'); }
};

window.riskCapaOpen = (id) => {
    const c = (window._risk.capas || []).find(x => x.id === id); if (!c) return;
    window._risk.capaDetailId = id;
    const sm = window.RISK_CAPA_STATUS[c.status] || window.RISK_CAPA_STATUS.open, od = window.riskCapaOverdue(c), role = window.riskCtx().role;
    const row = (k, v) => v ? `<div class="flex justify-between gap-3 py-1.5" style="border-bottom:1px solid rgba(255,255,255,0.06)"><span class="text-white text-xs font-bold text-left" style="white-space:pre-wrap">${v}</span><span class="text-slate-500 text-xs font-black shrink-0">${k}</span></div>` : '';
    const cls = 'erg-input lux-field-input text-right w-full mb-2', btn = (label, fn, bg, fg) => `<button onclick="${fn}" class="w-full py-2.5 rounded-xl font-black text-xs mb-2" style="background:${bg};color:${fg || '#000'};">${label}</button>`;
    const verifyOk = !['high', 'critical'].includes(c.priority) || role === 'owner' || role === 'master';
    let actions = '';
    if (window.riskCapaManager() && !['verified', 'cancelled'].includes(c.status)) {
        if (c.status === 'open') actions += btn('▶️ Start - بدء التنفيذ', `window.riskCapaStep('${id}','in_progress')`, 'linear-gradient(135deg,#38bdf8,#7dd3fc)');
        if (['open', 'in_progress'].includes(c.status)) actions += `<textarea id="riskCapa_note" rows="2" class="${cls}" placeholder="Completion note (what was done) - ملاحظة الإنجاز (ما الذي نُفِّذ)">${esc(c.completionNote || '')}</textarea>` + btn('✔️ Mark done - تم الإنجاز', `window.riskCapaStep('${id}','done')`, 'linear-gradient(135deg,#a78bfa,#c4b5fd)');
        if (c.status === 'done') {
            if (verifyOk) actions += `<textarea id="riskCapa_note" rows="2" class="${cls}" placeholder="Effectiveness check - التحقق من فعالية الإجراء *"></textarea>` + btn('✅ Verify effectiveness - تحقق وإغلاق', `window.riskCapaStep('${id}','verified')`, 'linear-gradient(135deg,#10b981,#34d399)');
            else actions += '<p class="text-amber-300 text-[11px] font-black mb-2">High/Critical actions are verified by the company owner. - التحقق من الإجراءات العالية والحرجة يتم من مالك الشركة.</p>';
            actions += btn('↩️ Reopen - إعادة فتح', `window.riskCapaStep('${id}','in_progress')`, 'rgba(255,255,255,0.08)', '#e2e8f0');
        }
        actions += `<textarea id="riskCapa_cancel" rows="1" class="${cls}" placeholder="Cancel reason - سبب الإلغاء"></textarea>` + btn('🚫 Cancel action - إلغاء الإجراء', `window.riskCapaStep('${id}','cancelled')`, 'rgba(239,68,68,0.18)', '#fecaca');
    }
    document.getElementById('riskCapaDetailBody').innerHTML = `
        <div class="text-center mb-3"><p class="text-slate-400 text-[11px] font-mono">${esc(c.capaNo || '')}</p><span class="inline-block mt-1 text-xs px-3 py-1 rounded-full font-black" style="background:${sm.color}26;color:${sm.color}">${sm.label}${od ? ' · ⚠️ Overdue - متأخر' : ''}</span></div>
        ${row('Title - العنوان', esc(c.title || ''))}${row('Details - التفاصيل', esc(c.description || ''))}
        ${row('Type - النوع', c.type === 'preventive' ? 'Preventive - وقائي' : 'Corrective - تصحيحي')}${row('Control level - مستوى الضبط', window.RISK_CTRL_LABELS[c.controlLevel] || '')}
        ${row('Priority - الأولوية', window.riskRaBadge(c.priority))}${row('Responsible - المسؤول', esc(c.owner || ''))}${row('Due - الموعد', esc(c.due || ''))}
        ${row('Source - المصدر', esc(c.sourceNo || (c.sourceType === 'manual' ? 'Manual - يدوي' : '')))}${row('Created by - أنشأه', esc(c.creatorName || ''))}
        ${row('Completion - الإنجاز', esc(c.completionNote || ''))}${row('Effectiveness check - فعالية الإجراء', esc(c.verifyNote || ''))}${c.verifiedBy ? row('Verified by - تحقق منه', esc(c.verifiedBy)) : ''}${row('Cancel reason - سبب الإلغاء', esc(c.cancelReason || ''))}
        <div class="mt-4">${actions}</div>`;
    const m = document.getElementById('riskCapaDetailModal'); m?.classList.remove('hidden'); m?.classList.add('flex');
};
window.riskCapaCloseDetail = () => { const m = document.getElementById('riskCapaDetailModal'); m?.classList.add('hidden'); m?.classList.remove('flex'); window._risk.capaDetailId = null; };
window.riskCapaStep = async (id, to) => {
    const c = (window._risk.capas || []).find(x => x.id === id); if (!c || !window.riskCapaManager()) return;
    const me = window.riskCtx(), now = Date.now(), v = (el) => (document.getElementById(el)?.value || '').trim();
    const upd = { status: to };
    if (to === 'in_progress') upd.startedAt = c.startedAt || now;
    if (to === 'done') { if (v('riskCapa_note').length < 5) return window.showNotif('Describe what was done (5+ characters) - صف ما تم تنفيذه (5 أحرف فأكثر)', 'error'); upd.completionNote = v('riskCapa_note'); upd.completedAt = now; }
    if (to === 'verified') {
        if (['high', 'critical'].includes(c.priority) && !['owner', 'master'].includes(me.role)) return window.showNotif('Only the owner verifies high/critical actions - التحقق للمالك فقط', 'error');
        if (v('riskCapa_note').length < 5) return window.showNotif('Effectiveness check is required - التحقق من الفعالية مطلوب', 'error');
        upd.verifyNote = v('riskCapa_note'); upd.verifiedAt = now; upd.verifiedBy = me.name;
    }
    if (to === 'cancelled') { if (v('riskCapa_cancel').length < 3) return window.showNotif('Cancel reason is required - سبب الإلغاء مطلوب', 'error'); upd.cancelReason = v('riskCapa_cancel'); upd.cancelledAt = now; }
    try { await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_capa', id), upd); window.showNotif('✅ Action updated - تم تحديث الإجراء', 'success'); window.riskCapaCloseDetail(); }
    catch (e) { console.error('capa step', e); window.showNotif('Could not update, check permissions - تعذر التحديث، تحقق من الصلاحيات', 'error'); }
};





// ===================== تقييم مخاطر — الدفعة 8: التفتيش والتدقيق + لوحة المؤشرات =====================
window.RISK_AU_RATING = { compliant: { label: 'Compliant - مطابق', color: '#10b981' }, improve: { label: 'Needs improvement - يحتاج تحسين', color: '#eab308' }, non_compliant: { label: 'Non-compliant - غير مطابق', color: '#ef4444' } };
window.RISK_AU_KIND = { audit: 'EHS Compliance Audit - تدقيق امتثال', inspection: 'Site Inspection - تفتيش ميداني' };
Object.assign(window._risk, { audits: [], auUnsubs: [], auditCats: [], auFilter: 'all', au: null, tabInit: false });

window.riskAuRate = (score) => score === null ? '' : (score >= 90 ? 'compliant' : (score >= 75 ? 'improve' : 'non_compliant'));
window.riskAuBadge = (score) => { if (score === null || score === undefined) return '<span class="text-slate-500 text-[10px]">—</span>'; const r = window.RISK_AU_RATING[window.riskAuRate(score)]; return `<span class="px-2 py-0.5 rounded-full text-[10px] font-black" style="background:${r.color}26;color:${r.color}">${score}% · ${r.label}</span>`; };

// ---------- التحميل والاستماع ----------
window.riskLoadAuditCats = async () => {
    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'risk_audit'));
        window._risk.auditCats = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(c => c.letter && Array.isArray(c.items)).sort((a, b) => String(a.letter).localeCompare(String(b.letter)));
    } catch (e) { console.warn('audit cats', e); window._risk.auditCats = []; }
};
window.riskAuListen = () => window.riskScopedListen('risk_audits', 'none', list => { window._risk.audits = list; window.riskTabsRefresh(); if (window._risk.tab === 'audit') window.riskAuRender(); }, 'auUnsubs');
const _riskUnlistenPrev8 = window.riskUnlisten;
window.riskUnlisten = () => { _riskUnlistenPrev8(); (window._risk.auUnsubs || []).forEach(u => { try { u(); } catch (e) {} }); window._risk.auUnsubs = []; };
const _riskShowPrev8 = window.riskOnShow;
window.riskOnShow = async () => { await _riskShowPrev8(); window.riskAuListen(); window.riskLoadAuditCats(); };

// ---------- التبويبات الستة (اللوحة أولاً لغير الأعضاء) ----------
const _riskTabsInitPrev8 = window.riskTabsInit;
window.riskTabsInit = () => {
    if (!window._risk.tabInit) { window._risk.tabInit = true; if (window.riskCtx().role !== 'member') window._risk.tab = 'dash'; }
    _riskTabsInitPrev8();
    const cp = document.getElementById('riskCapaPanel'); if (!cp) return;
    if (!document.getElementById('riskAuPanel')) {
        const au = document.createElement('div'); au.id = 'riskAuPanel'; au.className = 'flex-1 overflow-y-auto p-5 hidden'; cp.insertAdjacentElement('afterend', au);
        const ds = document.createElement('div'); ds.id = 'riskDashPanel'; ds.className = 'flex-1 overflow-y-auto p-5 hidden'; au.insertAdjacentElement('afterend', ds);
    }
    window.riskTabSet(window._risk.tab);
};
window.riskTabsRefresh = () => {
    const tabs = document.getElementById('riskTabs'); if (!tabs) return;
    const R = window._risk, role = window.riskCtx().role, mgr = role !== 'member';
    const nP = (R.permits || []).filter(p => window.riskCanApprove(p)).length;
    const nA = (R.assessments || []).filter(a => window.riskCanApprove(a)).length;
    const nI = (R.incidents || []).filter(i => window.riskIncCanReview(i)).length;
    const nC = (R.capas || []).filter(c => window.riskCapaOverdue(c)).length;
    const defs = [];
    if (mgr) defs.push(['dash', 'Dashboard - اللوحة', 0]);
    defs.push(['permits', 'Permits - التصاريح', nP], ['ra', 'Risk Assessment - تقييم المخاطر', nA], ['inc', 'Incidents - الحوادث', nI]);
    if (mgr) defs.push(['audit', 'Audit - التدقيق والتفتيش', 0], ['capa', 'CAPA - الإجراءات التصحيحية', nC]);
    tabs.innerHTML = defs.map(([k, l, n]) => { const on = R.tab === k; return `<button onclick="window.riskTabSet('${k}')" class="px-4 py-2 rounded-xl text-xs font-black whitespace-nowrap" style="background:${on ? '#f97316' : 'rgba(255,255,255,0.06)'};color:${on ? '#000' : '#cbd5e1'};border:1px solid ${on ? '#f97316' : 'rgba(255,255,255,0.12)'};">${l}${n ? ` <span class="px-1.5 rounded-full" style="background:#ef4444;color:#fff">${n}</span>` : ''}</button>`; }).join('');
    if (R.tab === 'dash') window.riskDashRender();
};
window.riskTabSet = (k) => {
    if (k === 'dash' && window.riskCtx().role === 'member') k = 'permits';
    window._risk.tab = k;
    [['dash', 'riskDashPanel'], ['permits', 'riskPermitsBox'], ['ra', 'riskRaPanel'], ['inc', 'riskIncPanel'], ['audit', 'riskAuPanel'], ['capa', 'riskCapaPanel']].forEach(([key, id]) => document.getElementById(id)?.classList.toggle('hidden', key !== k));
    window.riskTabsRefresh();
    if (k === 'ra') window.riskRaRender();
    if (k === 'inc') window.riskIncRender();
    if (k === 'capa') window.riskCapaRender();
    if (k === 'audit') window.riskAuRender();
    if (k === 'dash') window.riskDashRender();
};

// ---------- قائمة التدقيقات ----------
window.riskAuSetFilter = (f) => { window._risk.auFilter = f; window.riskAuRender(); };
window.riskAuRender = () => {
    const panel = document.getElementById('riskAuPanel'); if (!panel) return;
    const all = window._risk.audits || [], f = window._risk.auFilter, caps = window._risk.capas || [];
    const scored = all.filter(a => a.score !== null && a.score !== undefined);
    const avg = scored.length ? Math.round(scored.reduce((s, a) => s + a.score, 0) / scored.length * 10) / 10 : null;
    const openFind = all.reduce((n, a) => n + (a.items || []).filter(it => it.s === 'no' && !caps.some(c => c.sourceType === 'audit' && c.sourceId === a.id && c.sourceNo === a.refNo + ' #' + it.key && ['verified', 'cancelled'].includes(c.status))).length, 0);
    const stat = (label, v, color) => `<div class="rounded-2xl p-3 text-center" style="background:${color}1a;border:1px solid ${color}40;"><p class="text-xl font-black" style="color:${color}">${v}</p><p class="text-[10px] font-black text-slate-300 mt-1">${label}</p></div>`;
    const chips = [['all', 'All - الكل'], ['non_compliant', 'Non-compliant - غير مطابقة'], ['improve', 'Needs improvement - تحتاج تحسين'], ['compliant', 'Compliant - مطابقة']];
    const list = all.filter(a => f === 'all' ? true : window.riskAuRate(a.score) === f);
    panel.innerHTML = `
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">${stat('Audits - التدقيقات', all.length, '#38bdf8')}${stat('Avg compliance - متوسط الامتثال', avg === null ? '—' : avg + '%', '#10b981')}${stat('Open findings - ملاحظات مفتوحة', openFind, '#f97316')}${stat('Non-compliant - غير مطابقة', all.filter(a => window.riskAuRate(a.score) === 'non_compliant').length, '#ef4444')}</div>
        <div class="flex items-center justify-between mb-3 gap-3 flex-wrap">
            <button onclick="window.riskAuNew()" class="px-5 py-3 rounded-xl font-black text-sm text-black" style="background:linear-gradient(135deg,#38bdf8,#10b981);">☑ New Audit / Inspection - تدقيق أو تفتيش جديد</button>
            <div class="flex flex-wrap gap-2">${chips.map(([k, l]) => `<button onclick="window.riskAuSetFilter('${k}')" class="px-3 py-1.5 rounded-full text-[11px] font-black" style="background:${f === k ? '#f97316' : 'rgba(255,255,255,0.06)'};color:${f === k ? '#000' : '#94a3b8'};border:1px solid ${f === k ? '#f97316' : 'rgba(255,255,255,0.1)'};">${l}</button>`).join('')}</div></div>
        <div class="grid gap-3 md:grid-cols-2">${list.length ? list.map(a => `<div onclick="window.riskAuOpen('${a.id}')" class="rounded-2xl p-4 cursor-pointer" style="background:linear-gradient(160deg,rgba(255,255,255,0.06),rgba(255,255,255,0.015));border:1px solid rgba(255,255,255,0.12);">
            <div class="flex items-center justify-between mb-2">${window.riskAuBadge(a.score)}<span class="text-slate-500 text-[10px] font-mono">${esc(a.refNo || '')}</span></div>
            <p class="text-white font-black text-sm">${esc(a.project || '')}</p>
            <p class="text-slate-400 text-[11px] mt-1">${window.RISK_AU_KIND[a.kind] || ''} · ${window.riskFmt(a.auditAt)}</p>
            <p class="text-slate-400 text-xs mt-1">✅ ${a.okCount} · ❌ ${a.noCount} · ➖ ${a.naCount} ${a.status === 'reviewed' ? '· 🔒 Reviewed - تمت المراجعة' : ''}</p>
            <p class="text-slate-500 text-[10px] mt-2">${esc(a.auditorName || '')} · ${window.RISK_ROLE_LABEL[a.auditorRole] || ''}</p></div>`).join('') : '<p class="text-center text-slate-600 text-sm py-12 md:col-span-2">No audits in this view. - لا توجد تدقيقات في هذا العرض.</p>'}</div>`;
};

// ---------- نموذج التدقيق / التفتيش ----------
window.riskAuNew = () => {
    if (!window.riskCapaManager()) return window.showNotif('Only leaders and above run audits - التدقيق للقائد فما فوق', 'error');
    if (!window._risk.auditCats.length) return window.showNotif('Audit checklist not found: import risk_pack_v2.json first - قائمة التدقيق غير موجودة: استورد الحزمة v2 أولاً', 'error');
    const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16), cats = {}, open = {};
    window._risk.auditCats.forEach(c => { cats[c.letter] = true; });
    open[window._risk.auditCats[0].letter] = true;
    window._risk.au = { kind: 'audit', h: { project: '', principal: '', contractor: '', activity: '', auditAt: now, contractorRep: '', workers: '' }, cats, open, items: {}, observations: '' };
    const m = document.getElementById('riskAuModal'); m?.classList.remove('hidden'); m?.classList.add('flex');
    window.riskAuFormRender();
};
window.riskAuFormClose = () => { const m = document.getElementById('riskAuModal'); m?.classList.add('hidden'); m?.classList.remove('flex'); window._risk.au = null; };
window.riskAuSetH = (k, v) => { if (window._risk.au) window._risk.au.h[k] = v; };
window.riskAuKind = (k) => { const a = window._risk.au; a.kind = k; window._risk.auditCats.forEach(c => { a.cats[c.letter] = (k === 'audit'); }); window.riskAuFormRender(); };
window.riskAuCat = (l, on) => { window._risk.au.cats[l] = on; window.riskAuFormRender(); };
window.riskAuToggle = (l) => { const a = window._risk.au; a.open[l] = !a.open[l]; window.riskAuFormRender(); };
window.riskAuAns = (key, s) => { const a = window._risk.au; (a.items[key] = a.items[key] || { s: '', obs: '', act: '' }).s = s; window.riskAuFormRender(); };
window.riskAuTxt = (key, k, v) => { const a = window._risk.au; (a.items[key] = a.items[key] || { s: '', obs: '', act: '' })[k] = v; };
window.riskAuAllOk = (l) => {
    const a = window._risk.au, c = window._risk.auditCats.find(x => x.letter === l); if (!c) return;
    c.items.forEach((t, n) => { const key = l + (n + 1); const it = (a.items[key] = a.items[key] || { s: '', obs: '', act: '' }); if (!it.s) it.s = 'ok'; });
    window.riskAuFormRender();
};
window.riskAuCalc = () => {
    const a = window._risk.au; let ok = 0, no = 0, na = 0, un = 0; const per = {};
    window._risk.auditCats.filter(c => a.cats[c.letter]).forEach(c => {
        let o = 0, n = 0, x = 0, u = 0;
        c.items.forEach((t, i) => { const s = (a.items[c.letter + (i + 1)] || {}).s; if (s === 'ok') o++; else if (s === 'no') n++; else if (s === 'na') x++; else u++; });
        per[c.letter] = { o, n, x, u, total: c.items.length, score: (o + n) ? Math.round(o / (o + n) * 1000) / 10 : null };
        ok += o; no += n; na += x; un += u;
    });
    return { ok, no, na, un, total: ok + no + na + un, score: (ok + no) ? Math.round(ok / (ok + no) * 1000) / 10 : null, per };
};
window.riskAuFormRender = () => {
    const a = window._risk.au, body = document.getElementById('riskAuBody'); if (!a || !body) return;
    const cls = 'erg-input lux-field-input text-right w-full mb-2', L = (t) => `<p class="text-slate-400 text-[11px] font-black mb-1">${t}</p>`;
    const c = window.riskAuCalc();
    const hi = (k, label, type) => `${L(label)}<input ${type ? `type="${type}"` : ''} class="${cls}" value="${esc(a.h[k])}" ${type ? `onchange` : 'oninput'}="window.riskAuSetH('${k}',this.value)">`;
    const kindBtn = (k, l) => `<button onclick="window.riskAuKind('${k}')" class="flex-1 py-2 rounded-xl text-xs font-black" style="background:${a.kind === k ? '#38bdf8' : 'rgba(255,255,255,0.06)'};color:${a.kind === k ? '#000' : '#cbd5e1'};border:1px solid ${a.kind === k ? '#38bdf8' : 'rgba(255,255,255,0.12)'};">${l}</button>`;
    const catChecks = window._risk.auditCats.map(x => `<label class="flex items-center gap-2 text-[11px] text-slate-300 font-bold mb-1"><input type="checkbox" ${a.cats[x.letter] ? 'checked' : ''} onchange="window.riskAuCat('${x.letter}',this.checked)"> ${x.letter} · ${esc(x.title)}</label>`).join('');
    const optBtn = (key, s, label, col, cur) => `<button onclick="window.riskAuAns('${key}','${s}')" class="px-2.5 py-1 rounded-lg text-[11px] font-black" style="background:${cur === s ? col : 'rgba(255,255,255,0.06)'};color:${cur === s ? '#000' : '#94a3b8'};border:1px solid ${cur === s ? col : 'rgba(255,255,255,0.1)'};">${label}</button>`;
    const sections = window._risk.auditCats.filter(x => a.cats[x.letter]).map(cat => {
        const p = c.per[cat.letter], isOpen = !!a.open[cat.letter];
        return `<div class="rounded-2xl mt-3" style="background:rgba(255,255,255,0.04);border:1px solid rgba(56,189,248,0.3);">
            <button onclick="window.riskAuToggle('${cat.letter}')" class="w-full flex items-center justify-between px-3 py-3"><span class="text-[11px] text-slate-400">${p.o + p.n + p.x}/${p.total} ${p.score === null ? '' : '· ' + p.score + '%'} ${isOpen ? '▲' : '▼'}</span><span class="text-white text-xs font-black text-right">${cat.letter} · ${esc(cat.title)}</span></button>
            ${isOpen ? `<div class="px-3 pb-3">${cat.items.map((t, n) => {
                const key = cat.letter + (n + 1), it = a.items[key] || { s: '', obs: '', act: '' };
                return `<div class="py-2" style="border-top:1px solid rgba(255,255,255,0.06)"><p class="text-white text-[12px] font-bold mb-2 leading-relaxed">${n + 1}. ${esc(t)}</p>
                    <div class="flex gap-2 justify-end">${optBtn(key, 'ok', '✅ OK - مطابق', '#10b981', it.s)}${optBtn(key, 'no', '❌ NOT OK - غير مطابق', '#ef4444', it.s)}${optBtn(key, 'na', '➖ N/A', '#94a3b8', it.s)}</div>
                    ${it.s === 'no' ? `<input class="${cls} mt-2" placeholder="Observation / finding * - الملاحظة *" value="${esc(it.obs)}" oninput="window.riskAuTxt('${key}','obs',this.value)"><input class="${cls}" placeholder="Corrective action (if required) - الإجراء التصحيحي" value="${esc(it.act)}" oninput="window.riskAuTxt('${key}','act',this.value)">` : ''}</div>`;
            }).join('')}<button onclick="window.riskAuAllOk('${cat.letter}')" class="w-full mt-2 py-2 rounded-xl text-[11px] font-black text-emerald-200" style="background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.35);">All unanswered = OK - كل غير المُجاب = مطابق</button></div>` : ''}</div>`;
    }).join('');
    body.innerHTML = `
        <div class="flex gap-2 mb-3">${kindBtn('audit', 'EHS Audit - تدقيق')}${kindBtn('inspection', 'Inspection - تفتيش')}</div>
        <p class="text-slate-500 text-[10px] mb-1">Categories to include - المحاور المشمولة</p><div class="mb-3">${catChecks}</div>
        <p class="text-orange-300 text-xs font-black mb-2 pb-1" style="border-bottom:1px solid rgba(249,115,22,0.3)">Project & Audit Information - بيانات المشروع والتدقيق</p>
        ${hi('project', 'Project / Site - المشروع / الموقع *')}${hi('principal', 'Principal Employer - صاحب العمل الرئيسي')}${hi('contractor', 'Contractor / Agency - المقاول / الجهة')}${hi('activity', 'Work Activity / Location - النشاط / الموقع')}
        ${hi('auditAt', 'Audit Date & Time - تاريخ ووقت التدقيق *', 'datetime-local')}${hi('contractorRep', 'Contractor Representative - ممثل المقاول')}${hi('workers', 'No. of Workers Present - عدد العاملين الحاضرين')}
        ${sections}
        ${L('Overall observations & recommendations - الملاحظات العامة والتوصيات')}<textarea rows="3" class="${cls} mt-3" oninput="window._risk.au.observations=this.value">${esc(a.observations)}</textarea>
        <div class="rounded-xl p-3 mt-2" style="background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.3);"><p class="text-xs text-slate-200 font-black">✅ ${c.ok} &nbsp; ❌ ${c.no} &nbsp; ➖ ${c.na} &nbsp; ⏳ ${c.un} unanswered - غير مُجاب</p>
        <p class="text-[11px] text-slate-400 mt-1">Compliance - نسبة الامتثال = OK ÷ (OK + NOT OK) × 100: ${window.riskAuBadge(c.score)}</p></div>
        <div class="flex gap-2 mt-4"><button onclick="window.riskAuSubmit()" class="flex-1 py-3 rounded-xl font-black text-sm text-black" style="background:linear-gradient(135deg,#38bdf8,#10b981);">Submit - إرسال</button>
        <button onclick="window.riskAuFormClose()" class="flex-1 py-3 rounded-xl font-black text-sm text-slate-200" style="background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.12);">Cancel - إلغاء</button></div>`;
};
window.riskAuSubmit = async () => {
    const a = window._risk.au; if (!a) return;
    const E = (m) => window.showNotif(m, 'error'), c = window.riskAuCalc(), ctx = window.riskCtx();
    if (!a.h.project.trim()) return E('Project / site is required - المشروع أو الموقع مطلوب');
    if (!a.h.auditAt) return E('Audit date is required - تاريخ التدقيق مطلوب');
    if (!c.total) return E('Select at least one category - اختر محوراً واحداً على الأقل');
    if (c.un) return E(`Answer all items (${c.un} left) - أجب عن كل البنود (${c.un} متبقٍ)`);
    const items = [];
    for (const cat of window._risk.auditCats.filter(x => a.cats[x.letter])) {
        for (let n = 0; n < cat.items.length; n++) {
            const key = cat.letter + (n + 1), it = a.items[key];
            if (it.s === 'no' && it.obs.trim().length < 3) return E(`Item ${key}: observation is required for NOT OK - البند ${key}: الملاحظة مطلوبة عند عدم المطابقة`);
            items.push({ key, cat: cat.letter, n: n + 1, text: cat.items[n], s: it.s, obs: (it.obs || '').trim(), act: (it.act || '').trim() });
        }
    }
    const data = {
        refNo: (a.kind === 'audit' ? 'AUD-' : 'INS-') + new Date().getFullYear() + '-' + Math.random().toString(36).substring(2, 8).toUpperCase(),
        companyId: ctx.companyId, leaderId: ctx.leaderId, auditorId: ctx.uid, auditorName: ctx.name, auditorRole: ctx.role, kind: a.kind,
        project: a.h.project.trim(), principal: a.h.principal.trim(), contractor: a.h.contractor.trim(), activity: a.h.activity.trim(),
        auditAt: new Date(a.h.auditAt).getTime(), contractorRep: a.h.contractorRep.trim(), workers: a.h.workers.trim(),
        items, cats: window._risk.auditCats.filter(x => a.cats[x.letter]).map(x => x.letter),
        okCount: c.ok, noCount: c.no, naCount: c.na, total: c.total, score: c.score, rating: window.riskAuRate(c.score),
        observations: a.observations.trim(), status: 'completed', createdAt: Date.now()
    };
    try {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'risk_audits'), data);
        window.riskAuFormClose();
        window.showNotif('✅ Saved ' + data.refNo + ' - ' + (c.score === null ? 'N/A' : c.score + '%'), 'success');
    } catch (e) { console.error('au submit', e); E('Could not save, check permissions - تعذر الحفظ، تحقق من الصلاحيات'); }
};

// ---------- بطاقة التدقيق + إنشاء إجراء من البنود غير المطابقة + المراجعة + PDF ----------
window.riskAuCapaFor = (a, key) => (window._risk.capas || []).find(c => c.sourceType === 'audit' && c.sourceId === a.id && c.sourceNo === a.refNo + ' #' + key);
window.riskAuOpen = (id) => {
    const a = (window._risk.audits || []).find(x => x.id === id); if (!a) return;
    window._risk.auDetailId = id;
    const role = window.riskCtx().role, rt = window.RISK_AU_RATING[window.riskAuRate(a.score)] || {};
    const row = (k, v) => v ? `<div class="flex justify-between gap-3 py-1.5" style="border-bottom:1px solid rgba(255,255,255,0.06)"><span class="text-white text-xs font-bold text-left">${v}</span><span class="text-slate-500 text-xs font-black shrink-0">${k}</span></div>` : '';
    const cats = window._risk.auditCats;
    const groups = (a.cats || []).map(l => {
        const its = (a.items || []).filter(i => i.cat === l), ct = cats.find(c => c.letter === l), o = its.filter(i => i.s === 'ok').length, n = its.filter(i => i.s === 'no').length;
        return `<div class="mt-3"><p class="text-sky-300 text-xs font-black mb-1">${l} · ${esc(ct ? ct.title : '')} <span class="text-slate-500">(${(o + n) ? Math.round(o / (o + n) * 1000) / 10 + '%' : '—'})</span></p>
            ${its.map(i => {
                const cp = i.s === 'no' ? window.riskAuCapaFor(a, i.key) : null, cm = cp ? (window.RISK_CAPA_STATUS[cp.status] || {}) : null;
                return `<div class="py-1.5 text-[11px]" style="border-top:1px solid rgba(255,255,255,0.05)"><span style="color:${i.s === 'ok' ? '#34d399' : (i.s === 'no' ? '#f87171' : '#94a3b8')}">${i.s === 'ok' ? '✅' : (i.s === 'no' ? '❌' : '➖')}</span> <span class="text-slate-300">${i.n}. ${esc(i.text)}</span>
                    ${i.s === 'no' ? `<p class="text-rose-300 mt-1">${esc(i.obs)}${i.act ? ' → ' + esc(i.act) : ''}</p>${cp ? `<p onclick="window.riskAuCloseDetail();window.riskCapaOpen('${cp.id}')" class="mt-1 cursor-pointer font-black" style="color:${cm.color}">🛠️ ${cm.label}</p>` : (window.riskCapaManager() ? `<button onclick="window.riskAuCapa('${a.id}','${i.key}')" class="mt-1 px-2 py-1 rounded-lg text-[10px] font-black text-black" style="background:linear-gradient(135deg,#f97316,#fbbf24);">➕ Create action - إنشاء إجراء</button>` : '')}` : ''}</div>`;
            }).join('')}</div>`;
    }).join('');
    document.getElementById('riskAuDetailBody').innerHTML = `
        <div class="text-center mb-3"><p class="text-slate-400 text-[11px] font-mono">${esc(a.refNo || '')}</p><div class="mt-1">${window.riskAuBadge(a.score)}</div></div>
        ${row('Type - النوع', window.RISK_AU_KIND[a.kind] || '')}${row('Project / Site - المشروع', esc(a.project || ''))}${row('Principal Employer - صاحب العمل', esc(a.principal || ''))}${row('Contractor - المقاول', esc(a.contractor || ''))}${row('Activity / Location - النشاط', esc(a.activity || ''))}
        ${row('Date - التاريخ', window.riskFmt(a.auditAt))}${row('Auditor - المدقق', esc(a.auditorName || '') + ' · ' + (window.RISK_ROLE_LABEL[a.auditorRole] || ''))}${row('Contractor rep. - ممثل المقاول', esc(a.contractorRep || ''))}${row('Workers present - العاملون', esc(a.workers || ''))}
        ${row('Result - النتيجة', `✅ ${a.okCount} · ❌ ${a.noCount} · ➖ ${a.naCount}`)}${row('Observations - الملاحظات العامة', esc(a.observations || ''))}${a.status === 'reviewed' ? row('Reviewed by - راجعه', esc(a.reviewedBy || '')) : ''}
        ${groups}
        ${a.status === 'completed' && ['owner', 'master'].includes(role) ? `<button onclick="window.riskAuReview('${a.id}')" class="w-full mt-4 py-3 rounded-xl font-black text-sm text-black" style="background:linear-gradient(135deg,#10b981,#34d399);">🔒 Management review sign-off - اعتماد مراجعة الإدارة</button>` : ''}
        <button onclick="window.riskAuPdf('${a.id}')" class="w-full mt-3 py-3 rounded-xl font-black text-sm text-cyan-200" style="background:rgba(34,211,238,0.12);border:1px solid rgba(34,211,238,0.35);">📄 Export / Print PDF - تصدير / طباعة PDF</button>`;
    const m = document.getElementById('riskAuDetailModal'); m?.classList.remove('hidden'); m?.classList.add('flex');
};
window.riskAuCloseDetail = () => { const m = document.getElementById('riskAuDetailModal'); m?.classList.add('hidden'); m?.classList.remove('flex'); window._risk.auDetailId = null; };
window.riskAuCapa = (id, key) => {
    const a = (window._risk.audits || []).find(x => x.id === id), it = a && (a.items || []).find(i => i.key === key); if (!it) return;
    window.riskAuCloseDetail();
    window.riskCapaNew('audit', id, a.refNo + ' #' + key, a.leaderId);
    const f = window._risk.capaForm; if (!f) return;
    f.title = ('Fix: ' + it.text).slice(0, 140); f.description = [it.obs, it.act].filter(Boolean).join('\n'); f.priority = 'medium';
    window.riskCapaFormRender();
};
window.riskAuReview = async (id) => {
    const c = window.riskCtx();
    try { await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_audits', id), { status: 'reviewed', reviewedBy: c.name, reviewedAt: Date.now() }); window.showNotif('🔒 Reviewed - تمت المراجعة', 'success'); window.riskAuCloseDetail(); }
    catch (e) { console.error(e); window.showNotif('Could not sign off, check permissions - تعذر الاعتماد، تحقق من الصلاحيات', 'error'); }
};
window.riskAuPdf = (id) => {
    const a = (window._risk.audits || []).find(x => x.id === id); if (!a) return;
    const w = window.open('', '_blank'); if (!w) return window.showNotif('Allow pop-ups to export PDF - اسمح بالنوافذ المنبثقة لتصدير PDF', 'error');
    const rt = window.RISK_AU_RATING[window.riskAuRate(a.score)] || { label: '', color: '#999' };
    const blocks = (a.cats || []).map(l => {
        const ct = window._risk.auditCats.find(c => c.letter === l), its = (a.items || []).filter(i => i.cat === l);
        return `<tr><td colspan="5" style="background:#e0f2fe;font-weight:bold">${l} · ${esc(ct ? ct.title : '')}</td></tr>` + its.map(i => `<tr><td>${i.n}</td><td>${esc(i.text)}</td><td style="text-align:center">${i.s === 'ok' ? '✔' : ''}${i.s === 'no' ? '✘' : ''}${i.s === 'na' ? '—' : ''}</td><td>${esc(i.obs || '')}</td><td>${esc(i.act || '')}</td></tr>`).join('');
    }).join('');
    w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(a.refNo || 'Audit')}</title>
<style>body{font-family:Tahoma,Arial,sans-serif;margin:20px;color:#111}h1{margin:0 0 4px;font-size:19px}.hd{border-bottom:3px solid #0ea5e9;padding-bottom:8px;margin-bottom:10px}table{width:100%;border-collapse:collapse;margin-bottom:10px;font-size:10.5px}th,td{border:1px solid #bbb;padding:4px 6px;text-align:right;vertical-align:top}th{background:#f3f4f6}.sum{display:flex;gap:10px;margin-bottom:10px}.sum div{flex:1;border:1px solid #bbb;padding:6px;text-align:center;font-size:12px}.sig{display:flex;gap:16px;margin-top:24px}.sig div{flex:1;border-top:1px solid #333;padding-top:6px;text-align:center;font-size:11px}</style></head><body>
<div class="hd"><h1>${window.RISK_AU_KIND[a.kind] || 'Audit'}</h1><div>Ref - المرجع: <b>${esc(a.refNo || '')}</b></div></div>
<table><tr><th style="width:20%">Project / Site - المشروع</th><td>${esc(a.project || '')}</td><th style="width:20%">Audit Date & Time - التاريخ</th><td>${window.riskFmt(a.auditAt)}</td></tr>
<tr><th>Principal Employer - صاحب العمل</th><td>${esc(a.principal || '—')}</td><th>EHS Auditor - المدقق</th><td>${esc(a.auditorName || '')}</td></tr>
<tr><th>Contractor / Agency - المقاول</th><td>${esc(a.contractor || '—')}</td><th>Contractor Representative - ممثل المقاول</th><td>${esc(a.contractorRep || '—')}</td></tr>
<tr><th>Work Activity / Location - النشاط</th><td>${esc(a.activity || '—')}</td><th>No. of Workers - عدد العاملين</th><td>${esc(a.workers || '—')}</td></tr></table>
<table><tr><th>#</th><th>Audit Checklist Item - بند التدقيق</th><th style="width:50px">OK / NOT OK / N/A</th><th style="width:22%">Observations / Findings - الملاحظات</th><th style="width:20%">Corrective Action - الإجراء التصحيحي</th></tr>${blocks}</table>
<div class="sum"><div>OK - مطابق<br><b>${a.okCount}</b></div><div>NOT OK - غير مطابق<br><b>${a.noCount}</b></div><div>N/A<br><b>${a.naCount}</b></div><div>Total Checkpoints - الإجمالي<br><b>${a.total}</b></div><div>Compliance - الامتثال<br><b style="color:${rt.color}">${a.score}%</b><br>${rt.label}</div></div>
<table><tr><th style="width:25%">Overall Observations & Recommendations - الملاحظات والتوصيات</th><td>${esc(a.observations || '—')}</td></tr><tr><th>Score formula - المعادلة</th><td>OK ÷ (OK + NOT OK) × 100</td></tr></table>
<div class="sig"><div>Auditor Signature<br>توقيع المدقق<br>${esc(a.auditorName || '')}</div><div>Contractor Representative Signature<br>توقيع ممثل المقاول<br>${esc(a.contractorRep || '')}</div><div>Project EHS / Management Review<br>مراجعة الإدارة<br>${esc(a.reviewedBy || '')}</div></div></body></html>`);
    w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (e) {} }, 600);
};

// ---------- لوحة المؤشرات ----------
window.riskDashBar = (label, v, max, color) => `<div class="flex items-center gap-2 my-1.5"><span class="text-[11px] text-slate-300 font-bold w-28 shrink-0 text-left">${label}</span><div class="flex-1 h-2.5 rounded-full" style="background:rgba(255,255,255,0.07)"><div class="h-2.5 rounded-full" style="width:${max ? Math.max(v ? 4 : 0, Math.round(v / max * 100)) : 0}%;background:${color}"></div></div><span class="text-[11px] text-white font-black w-7">${v}</span></div>`;
window.riskDashRender = () => {
    const panel = document.getElementById('riskDashPanel'); if (!panel) return;
    const R = window._risk, now = Date.now(), card = (t) => `<div class="rounded-2xl p-4" style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.1);">${t}</div>`;
    const kpi = (label, v, color, tab) => `<div ${tab ? `onclick="window.riskTabSet('${tab}')"` : ''} class="rounded-2xl p-3 text-center ${tab ? 'cursor-pointer' : ''}" style="background:${color}1a;border:1px solid ${color}40;"><p class="text-2xl font-black" style="color:${color}">${v}</p><p class="text-[10px] font-black text-slate-300 mt-1">${label}</p></div>`;
    const permits = R.permits || [], ras = R.assessments || [], incs = R.incidents || [], caps = R.capas || [], aus = R.audits || [];
    const activeP = permits.filter(p => window.riskStatus(p) === 'approved').length;
    const awaiting = permits.filter(p => window.riskCanApprove(p)).length + ras.filter(a => window.riskCanApprove(a)).length + incs.filter(i => window.riskIncCanReview(i)).length;
    const reviewDue = ras.filter(a => window.riskRaStatus(a) === 'review_due').length;
    const overdue = caps.filter(c => window.riskCapaOverdue(c));
    const openInc = incs.filter(i => i.status !== 'closed').length;
    const scored = aus.filter(a => a.score !== null && a.score !== undefined), avg = scored.length ? Math.round(scored.reduce((s, a) => s + a.score, 0) / scored.length * 10) / 10 : null;
    const lti = incs.filter(i => ['lti', 'fatality'].includes(i.class)).sort((a, b) => b.dateTime - a.dateTime)[0];
    const days = lti ? Math.floor((now - lti.dateTime) / 86400000) : null;
    const levels = ['low', 'medium', 'high', 'critical'], raBy = {}; levels.forEach(l => raBy[l] = ras.filter(a => a.status !== 'rejected' && a.residualLevel === l).length);
    const months = [], mNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    for (let k = 5; k >= 0; k--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - k); months.push({ y: d.getFullYear(), m: d.getMonth(), label: mNames[d.getMonth()] + ' ' + String(d.getFullYear()).slice(2), n: 0 }); }
    incs.forEach(i => { const d = new Date(i.dateTime); const t = months.find(x => x.y === d.getFullYear() && x.m === d.getMonth()); if (t) t.n++; });
    const maxM = Math.max(1, ...months.map(x => x.n)), maxR = Math.max(1, ...levels.map(l => raBy[l]));
    const capaBy = {}; Object.keys(window.RISK_CAPA_STATUS).forEach(k => capaBy[k] = caps.filter(c => c.status === k).length); const maxC = Math.max(1, ...Object.values(capaBy));
    const last = aus.slice(0, 8).reverse();
    panel.innerHTML = `
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            ${kpi('Active permits - تصاريح سارية', activeP, '#10b981', 'permits')}${kpi('Awaiting my action - بانتظار إجرائي', awaiting, '#f97316')}${kpi('Open incidents - حوادث مفتوحة', openInc, '#ef4444', 'inc')}${kpi('Overdue actions - إجراءات متأخرة', overdue.length, '#ef4444', 'capa')}
            ${kpi('Assessments due review - تقييمات مستحقة', reviewDue, '#eab308', 'ra')}${kpi('Avg audit compliance - متوسط الامتثال', avg === null ? '—' : avg + '%', '#38bdf8', 'audit')}${kpi('Risk assessments - تقييمات المخاطر', ras.length, '#a78bfa', 'ra')}${kpi('Days since last LTI/fatality - أيام منذ آخر إصابة جسيمة', days === null ? '—' : days, days !== null && days < 30 ? '#ef4444' : '#10b981')}</div>
        <div class="grid gap-3 md:grid-cols-2">
            ${card(`<p class="text-white text-xs font-black mb-2">Residual risk profile - توزيع الخطر المتبقي</p>${levels.map(l => window.riskDashBar(window.RISK_LEVELS[l].label, raBy[l], maxR, window.RISK_LEVELS[l].color)).join('')}`)}
            ${card(`<p class="text-white text-xs font-black mb-2">Incidents, last 6 months - الحوادث آخر 6 أشهر</p>${months.map(x => window.riskDashBar(x.label, x.n, maxM, '#ef4444')).join('')}`)}
            ${card(`<p class="text-white text-xs font-black mb-2">Actions (CAPA) status - حالة الإجراءات</p>${Object.keys(capaBy).map(k => window.riskDashBar(window.RISK_CAPA_STATUS[k].label.split(' - ')[0], capaBy[k], maxC, window.RISK_CAPA_STATUS[k].color)).join('')}`)}
            ${card(`<p class="text-white text-xs font-black mb-2">Audit compliance, latest - الامتثال في آخر التدقيقات</p>${last.length ? `<div class="flex items-end gap-2 h-24">${last.map(a => `<div class="flex-1 flex flex-col items-center justify-end" title="${esc(a.refNo)}"><span class="text-[9px] text-slate-300 font-black">${a.score}</span><div style="width:100%;height:${Math.max(4, a.score)}%;background:${(window.RISK_AU_RATING[window.riskAuRate(a.score)] || {}).color};border-radius:4px 4px 0 0"></div></div>`).join('')}</div>` : '<p class="text-slate-600 text-xs">No audits yet - لا توجد تدقيقات بعد</p>'}`)}</div>
        ${overdue.length ? card(`<p class="text-rose-300 text-xs font-black mb-2">⚠️ Overdue actions - إجراءات متأخرة</p>${overdue.slice(0, 5).map(c => `<div onclick="window.riskCapaOpen('${c.id}')" class="text-xs text-slate-200 py-1 cursor-pointer" style="border-top:1px solid rgba(255,255,255,0.06)">${esc(c.title)} <span class="text-slate-500">· ${esc(c.owner || '')} · ${esc(c.due || '')}</span></div>`).join('')}`).replace('class="rounded-2xl p-4"', 'class="rounded-2xl p-4 mt-3"') : ''}`;
};




// ===================== تقييم مخاطر — الدفعة 9: الصور والمرفقات (بدون Firebase Storage) =====================
// تُضغط الصورة في المتصفح (حد أقصى 1280px، JPEG، حتى ~280KB) وتُحفظ كوثيقة في risk_photos مرتبطة بالحادث أو التدقيق أو الإجراء.
window.RISK_PHOTO_MAX = 6;
window.RISK_PHOTO_LIMIT = 280000;
window._risk.photos = {};

window.riskPhotoSafe = (s) => typeof s === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(s);

window.riskCompressImage = (file) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
        try {
            let scale = Math.min(1, 1280 / Math.max(img.width, img.height)), q = 0.7;
            for (let n = 0; n < 9; n++) {
                const c = document.createElement('canvas');
                c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
                c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                const out = c.toDataURL('image/jpeg', q);
                if (out.length <= window.RISK_PHOTO_LIMIT) { URL.revokeObjectURL(url); return resolve({ data: out, w: c.width, h: c.height }); }
                if (q > 0.45) q -= 0.1; else scale *= 0.8;
            }
            URL.revokeObjectURL(url); reject(new Error('too large'));
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
    img.src = url;
});

// الاستعلام يطابق ما تثبته القواعد: العضو يرى صوره فقط، والقائد/المالك صور قائده، والمدير الكل
window.riskPhotoQuery = (id, leaderId) => {
    const c = window.riskCtx(), col = collection(db, 'artifacts', appId, 'public', 'data', 'risk_photos');
    if (c.role === 'master') return query(col, where('parentId', '==', id));
    if (c.role === 'member') return query(col, where('parentId', '==', id), where('uploaderId', '==', c.uid));
    return query(col, where('parentId', '==', id), where('leaderId', '==', leaderId));
};

window.riskPhotoSection = (type, id, leaderId, canAdd) => `<div class="mt-4 rounded-xl p-3" style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.1);">
    <div class="flex items-center justify-between mb-2">${canAdd ? `<button onclick="window.riskPhotoAdd('${type}','${id}','${leaderId}')" class="px-3 py-1.5 rounded-lg text-[11px] font-black text-black" style="background:linear-gradient(135deg,#38bdf8,#7dd3fc);">📷 Add photo - إضافة صورة</button>` : '<span></span>'}<p class="text-slate-300 text-xs font-black">Photos - الصور</p></div>
    <div id="riskPh_${type}_${id}" class="flex flex-wrap gap-2"><span class="text-slate-500 text-[11px]">Loading... - جاري التحميل...</span></div></div>`;

window.riskPhotoLoad = async (type, id, leaderId) => {
    const key = type + '_' + id;
    try {
        const snap = await getDocs(window.riskPhotoQuery(id, leaderId));
        window._risk.photos[key] = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => p.parentType === type && window.riskPhotoSafe(p.data)).sort((a, b) => Number(a.slot) - Number(b.slot));
    } catch (e) { console.warn('photos load', e); window._risk.photos[key] = []; }
    const box = document.getElementById('riskPh_' + key); if (!box) return;
    const me = window.riskCtx(), list = window._risk.photos[key];
    box.innerHTML = list.length ? list.map(p => `<div style="position:relative"><img src="${p.data}" onclick="window.riskPhotoView('${type}','${id}','${p.slot}')" style="width:76px;height:76px;object-fit:cover;border-radius:10px;cursor:pointer;border:1px solid rgba(255,255,255,0.15)">${(p.uploaderId === me.uid || me.role === 'master') ? `<button onclick="window.riskPhotoDel('${type}','${id}','${p.slot}','${leaderId}')" style="position:absolute;top:-6px;left:-6px;width:20px;height:20px;border-radius:50%;background:#ef4444;color:#fff;font-size:11px;font-weight:900">✕</button>` : ''}</div>`).join('')
        : '<span class="text-slate-500 text-[11px]">No photos - لا توجد صور</span>';
};

window.riskPhotoAdd = (type, id, leaderId) => {
    const key = type + '_' + id, items = window._risk.photos[key] || [];
    if (items.length >= window.RISK_PHOTO_MAX) return window.showNotif('Maximum ' + window.RISK_PHOTO_MAX + ' photos - الحد الأقصى ' + window.RISK_PHOTO_MAX + ' صور', 'error');
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => {
        const f = inp.files && inp.files[0]; if (!f) return;
        window.showNotif('Processing photo... - جاري معالجة الصورة...', 'success');
        try {
            const r = await window.riskCompressImage(f), used = items.map(x => String(x.slot));
            const free = ['1', '2', '3', '4', '5', '6'].find(s => !used.includes(s));
            if (!free) return window.showNotif('Maximum photos reached - اكتمل عدد الصور', 'error');
            const c = window.riskCtx();
            await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_photos', id + '_' + free), {
                parentType: type, parentId: id, leaderId, slot: free, uploaderId: c.uid, uploaderName: c.name, uploaderRole: c.role,
                caption: '', data: r.data, w: r.w, h: r.h, createdAt: Date.now()
            });
            window.showNotif('✅ Photo added - أُضيفت الصورة', 'success');
            window.riskPhotoLoad(type, id, leaderId);
        } catch (e) {
            console.error('photo add', e);
            window.showNotif('Could not add the photo (size or permissions) - تعذر إضافة الصورة (الحجم أو الصلاحيات)', 'error');
        }
    };
    inp.click();
};

window.riskPhotoDel = (type, id, slot, leaderId) => {
    window.showConfirm('Delete photo - حذف الصورة', 'This photo will be deleted permanently. - ستُحذف الصورة نهائياً.', async () => {
        try {
            await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_photos', id + '_' + slot));
            window.showNotif('Deleted - تم الحذف', 'success');
            window.riskPhotoLoad(type, id, leaderId);
        } catch (e) { console.error(e); window.showNotif('Could not delete, check permissions - تعذر الحذف، تحقق من الصلاحيات', 'error'); }
    });
};

window.riskPhotoView = (type, id, slot) => {
    const p = (window._risk.photos[type + '_' + id] || []).find(x => String(x.slot) === String(slot));
    if (!p || !window.riskPhotoSafe(p.data)) return;
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:10090;background:rgba(0,0,0,0.92);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:14px;';
    ov.onclick = () => ov.remove();
    const im = document.createElement('img'); im.src = p.data; im.style.cssText = 'max-width:100%;max-height:82vh;border-radius:12px;';
    const cap = document.createElement('p'); cap.style.cssText = 'color:#cbd5e1;font-size:12px;margin-top:10px;font-weight:700;';
    cap.textContent = (p.uploaderName || '') + ' · ' + window.riskFmt(p.createdAt);
    ov.appendChild(im); ov.appendChild(cap); document.body.appendChild(ov);
};

// ---------- إضافة قسم الصور إلى بطاقات الحادث والتدقيق والإجراء ----------
const _riskIncOpenPrev9 = window.riskIncOpen;
window.riskIncOpen = (id) => {
    _riskIncOpenPrev9(id);
    const i = (window._risk.incidents || []).find(x => x.id === id), c = window.riskCtx(); if (!i) return;
    const canAdd = i.requesterId === c.uid || c.role !== 'member';
    document.getElementById('riskIncDetailBody')?.insertAdjacentHTML('beforeend', window.riskPhotoSection('incident', id, i.leaderId, canAdd));
    window.riskPhotoLoad('incident', id, i.leaderId);
};
const _riskAuOpenPrev9 = window.riskAuOpen;
window.riskAuOpen = (id) => {
    _riskAuOpenPrev9(id);
    const a = (window._risk.audits || []).find(x => x.id === id); if (!a) return;
    document.getElementById('riskAuDetailBody')?.insertAdjacentHTML('beforeend', window.riskPhotoSection('audit', id, a.leaderId, window.riskCapaManager()));
    window.riskPhotoLoad('audit', id, a.leaderId);
};
const _riskCapaOpenPrev9 = window.riskCapaOpen;
window.riskCapaOpen = (id) => {
    _riskCapaOpenPrev9(id);
    const c = (window._risk.capas || []).find(x => x.id === id); if (!c) return;
    document.getElementById('riskCapaDetailBody')?.insertAdjacentHTML('beforeend', window.riskPhotoSection('capa', id, c.leaderId, window.riskCapaManager()));
    window.riskPhotoLoad('capa', id, c.leaderId);
};




// ===================== تقييم مخاطر — الدفعة 10: التدريب + معدات الوقاية + الطوارئ =====================
window.RISK_TRAIN_COURSES = ['Fire Fighting - مكافحة الحريق', 'First Aid - الإسعافات الأولية', 'Chemical Safety & SDS - السلامة الكيميائية وصحائف السلامة', 'Working at Height - العمل على الارتفاعات', 'Confined Space Entry - دخول الأماكن المغلقة', 'Electrical Safety & LOTO - السلامة الكهربائية والعزل', 'Lifting & Rigging - الرفع والربط', 'Manual Handling - المناولة اليدوية', 'Hot Work - الأعمال الساخنة', 'Defensive Driving - القيادة الدفاعية', 'Site Safety Induction - التعريف بسلامة الموقع', 'Emergency Response & Evacuation - الاستجابة للطوارئ والإخلاء', 'Risk Assessment / JSA - تقييم المخاطر', 'Incident Investigation (RCA) - التحقيق في الحوادث', 'ISO 45001 Awareness - التوعية بآيزو 45001', 'Internal Auditor Training - تدريب المدقق الداخلي', 'PPE Use & Care - استخدام معدات الوقاية والعناية بها', 'Toolbox Talk - الحديث القصير قبل العمل'];
// الأرقام = فترة فحص/مراجعة مقترحة بالأشهر (قابلة للتعديل؛ تعليمات الشركة المصنِّعة هي المرجع)
window.RISK_PPE_ITEMS = { 'Safety Helmet - خوذة سلامة': 36, 'Safety Footwear - حذاء سلامة': 12, 'Safety Gloves - قفازات': 3, 'Safety Glasses / Goggles - نظارات واقية': 12, 'Face Shield - واقي وجه': 12, 'Hearing Protection - واقيات سمع': 12, 'Respirator / Mask - كمامة تنفس': 6, 'Hi-Vis Vest - سترة عاكسة': 12, 'Full-Body Harness - حزام سلامة كامل': 6, 'Lanyard / Lifeline - حبل ربط': 6, 'Flame-Resistant Coverall - بدلة مقاومة للهب': 12, 'Chemical Suit - بدلة كيميائية': 12, 'Welding Helmet - خوذة لحام': 24 };
window.RISK_PLAN_TYPES = ['Fire - الحريق', 'Evacuation - الإخلاء', 'Chemical Spill / Leak - تسرب كيميائي', 'Medical Emergency - طارئ طبي', 'Explosion - انفجار', 'Earthquake / Natural Disaster - زلزال / كارثة طبيعية', 'Power Failure - انقطاع الكهرباء', 'Security Threat - تهديد أمني', 'Environmental Release - تسرب بيئي'];
window.RISK_DRILL_TYPES = ['Fire Evacuation Drill - تمرين إخلاء حريق', 'Chemical Spill Drill - تمرين تسرب كيميائي', 'Medical Emergency Drill - تمرين طارئ طبي', 'Table-top Exercise - تمرين محاكاة نظرية', 'Full-scale Emergency Drill - تمرين طوارئ شامل'];
Object.assign(window._risk, { reg: { training: [], ppe: [], emergency: [] }, trUnsubs: [], ppeUnsubs: [], emUnsubs: [], regForm: null, emView: 'plan', trFilter: 'all', ppeFilter: 'all' });

// ---------- أدوات التاريخ والحالة ----------
window.riskAddMonths = (ymd, n) => { const d = new Date(ymd + 'T00:00:00'); d.setMonth(d.getMonth() + Number(n)); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
window.riskDaysTo = (ymd) => ymd ? Math.floor((new Date(ymd + 'T00:00:00') - new Date(window.riskToday() + 'T00:00:00')) / 86400000) : null;
window.riskDueState = (ymd) => { const d = window.riskDaysTo(ymd); if (d === null) return { k: 'valid', label: 'Valid - ساري', color: '#10b981', days: null }; if (d < 0) return { k: 'expired', label: 'Expired - منتهٍ', color: '#ef4444', days: d }; if (d <= 30) return { k: 'expiring', label: 'Expiring - ينتهي قريباً', color: '#eab308', days: d }; return { k: 'valid', label: 'Valid - ساري', color: '#10b981', days: d }; };
window.riskTrState = (r) => window.riskDueState(r.expiresAt || '');
window.riskPpeState = (r) => (r.state === 'replaced' || r.state === 'returned') ? { k: 'inactive', label: (r.state === 'replaced' ? 'Replaced - استُبدلت' : 'Returned - أُعيدت'), color: '#64748b', days: null } : (r.state === 'damaged' ? { k: 'damaged', label: 'Damaged - تالفة', color: '#ef4444', days: null } : window.riskDueState(r.nextDue || ''));
window.riskPlanState = (r) => window.riskDueState(r.reviewDue || '');
window.riskRegCanCreate = () => { const r = window.riskCtx().role; return r === 'leader' || r === 'owner'; };

// ---------- التبويبات (سجل موحد يسهّل إضافة أي تبويب لاحقاً) ----------
window.RISK_TABS = [
    { k: 'dash', label: 'Dashboard - اللوحة', panel: 'riskDashPanel', mgr: true, render: 'riskDashRender' },
    { k: 'permits', label: 'Permits - التصاريح', panel: 'riskPermitsBox', badge: () => (window._risk.permits || []).filter(p => window.riskCanApprove(p)).length },
    { k: 'ra', label: 'Risk Assessment - تقييم المخاطر', panel: 'riskRaPanel', render: 'riskRaRender', badge: () => (window._risk.assessments || []).filter(a => window.riskCanApprove(a)).length },
    { k: 'inc', label: 'Incidents - الحوادث', panel: 'riskIncPanel', render: 'riskIncRender', badge: () => (window._risk.incidents || []).filter(i => window.riskIncCanReview(i)).length },
    { k: 'audit', label: 'Audit - التدقيق والتفتيش', panel: 'riskAuPanel', mgr: true, render: 'riskAuRender' },
    { k: 'capa', label: 'CAPA - الإجراءات التصحيحية', panel: 'riskCapaPanel', mgr: true, render: 'riskCapaRender', badge: () => (window._risk.capas || []).filter(c => window.riskCapaOverdue(c)).length },
    { k: 'training', label: 'Training - التدريب', panel: 'riskTrPanel', mgr: true, render: 'riskTrRender', badge: () => (window._risk.reg.training || []).filter(r => window.riskTrState(r).k === 'expired').length },
    { k: 'ppe', label: 'PPE - معدات الوقاية', panel: 'riskPpePanel', mgr: true, render: 'riskPpeRender', badge: () => (window._risk.reg.ppe || []).filter(r => ['expired', 'damaged'].includes(window.riskPpeState(r).k)).length },
    { k: 'emergency', label: 'Emergency - الطوارئ', panel: 'riskEmPanel', render: 'riskEmRender', badge: () => (window._risk.reg.emergency || []).filter(r => r.kind === 'plan' && window.riskPlanState(r).k === 'expired').length }
];
const _riskTabsInitPrev10 = window.riskTabsInit;
window.riskTabsInit = () => {
    _riskTabsInitPrev10();
    const anchor = document.getElementById('riskDashPanel'); if (!anchor) return;
    let prev = anchor;
    window.RISK_TABS.forEach(t => {
        if (document.getElementById(t.panel)) { prev = document.getElementById(t.panel); return; }
        const el = document.createElement('div'); el.id = t.panel; el.className = 'flex-1 overflow-y-auto p-5 hidden';
        prev.insertAdjacentElement('afterend', el); prev = el;
    });
    window.riskTabSet(window._risk.tab);
};
window.riskTabsRefresh = () => {
    const tabs = document.getElementById('riskTabs'); if (!tabs) return;
    const mgr = window.riskCtx().role !== 'member', cur = window._risk.tab;
    tabs.innerHTML = window.RISK_TABS.filter(t => mgr || !t.mgr).map(t => {
        const n = t.badge ? t.badge() : 0, on = cur === t.k;
        return `<button onclick="window.riskTabSet('${t.k}')" class="px-4 py-2 rounded-xl text-xs font-black whitespace-nowrap" style="background:${on ? '#f97316' : 'rgba(255,255,255,0.06)'};color:${on ? '#000' : '#cbd5e1'};border:1px solid ${on ? '#f97316' : 'rgba(255,255,255,0.12)'};">${t.label}${n ? ` <span class="px-1.5 rounded-full" style="background:#ef4444;color:#fff">${n}</span>` : ''}</button>`;
    }).join('');
    if (cur === 'dash') window.riskDashRender();
};
window.riskTabSet = (k) => {
    const mgr = window.riskCtx().role !== 'member', tab = window.RISK_TABS.find(t => t.k === k);
    if (!tab || (tab.mgr && !mgr)) k = 'permits';
    window._risk.tab = k;
    window.RISK_TABS.forEach(t => document.getElementById(t.panel)?.classList.toggle('hidden', t.k !== k));
    window.riskTabsRefresh();
    const t = window.RISK_TABS.find(x => x.k === k);
    if (t && t.render && typeof window[t.render] === 'function') window[t.render]();
};

// ---------- الاستماع ----------
const _riskUnlistenPrev10 = window.riskUnlisten;
window.riskUnlisten = () => { _riskUnlistenPrev10(); ['trUnsubs', 'ppeUnsubs', 'emUnsubs'].forEach(k => { (window._risk[k] || []).forEach(u => { try { u(); } catch (e) {} }); window._risk[k] = []; }); };
window.riskRegListen = () => {
    const c = window.riskCtx(), setter = (k, tab) => (list) => { window._risk.reg[k] = list; window.riskTabsRefresh(); if (window._risk.tab === tab) window.riskRegRenderAll(); };
    window.riskScopedListen('risk_training', 'none', setter('training', 'training'), 'trUnsubs');
    window.riskScopedListen('risk_ppe', 'none', setter('ppe', 'ppe'), 'ppeUnsubs');
    if (c.role !== 'member') { window.riskScopedListen('risk_emergency', 'none', setter('emergency', 'emergency'), 'emUnsubs'); return; }
    (window._risk.emUnsubs || []).forEach(u => { try { u(); } catch (e) {} }); window._risk.emUnsubs = [];
    const col = collection(db, 'artifacts', appId, 'public', 'data', 'risk_emergency'), bucket = {};
    ['plan', 'contact'].forEach(kind => window._risk.emUnsubs.push(onSnapshot(query(col, where('leaderId', '==', c.leaderId), where('kind', '==', kind)), snap => {
        bucket[kind] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        window._risk.reg.emergency = [].concat(...Object.values(bucket)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        window.riskTabsRefresh(); if (window._risk.tab === 'emergency') window.riskRegRenderAll();
    }, e => console.warn('emergency', e))));
};
const _riskShowPrev10 = window.riskOnShow;
window.riskOnShow = async () => { await _riskShowPrev10(); window.riskRegListen(); };
window.riskRegRenderAll = () => { window.riskTrRender(); window.riskPpeRender(); window.riskEmRender(); };

// ---------- مواصفات النماذج ----------
window.riskRegSpec = (reg, kind) => {
    const T = (k, label, extra) => Object.assign({ k, label, type: 'text' }, extra || {});
    if (reg === 'training') return { col: 'risk_training', pre: 'TR', title: 'Training Record - سجل تدريب', fields: [T('person', 'Person - الشخص *', { req: 1 }), T('personRole', 'Job title - المسمى الوظيفي'), T('course', 'Course - الدورة *', { type: 'combo', options: window.RISK_TRAIN_COURSES, req: 1 }), T('provider', 'Provider / trainer - الجهة المدرِّبة'), T('trainedAt', 'Training date - تاريخ التدريب *', { type: 'date', req: 1 }), T('validMonths', 'Validity in months (0 = no expiry) - الصلاحية بالأشهر (0 = بلا انتهاء)', { type: 'number' }), T('certNo', 'Certificate no. - رقم الشهادة'), T('notes', 'Notes - ملاحظات', { type: 'area' })] };
    if (reg === 'ppe') return { col: 'risk_ppe', pre: 'PPE', title: 'PPE Record - سجل معدة وقاية', fields: [T('person', 'Issued to - سُلّمت إلى *', { req: 1 }), T('item', 'Item - المعدة *', { type: 'combo', options: Object.keys(window.RISK_PPE_ITEMS), req: 1 }), T('serial', 'Serial / batch - الرقم التسلسلي'), T('issuedAt', 'Issue date - تاريخ التسليم *', { type: 'date', req: 1 }), T('nextDue', 'Next inspection / replacement (suggested, editable) - الفحص أو الاستبدال القادم (مقترح وقابل للتعديل)', { type: 'date' }), T('state', 'State - الحالة', { type: 'select', options: [['issued', 'Issued - مسلّمة'], ['damaged', 'Damaged - تالفة'], ['replaced', 'Replaced - استُبدلت'], ['returned', 'Returned - أُعيدت']] }), T('lastInspected', 'Last inspected - آخر فحص', { type: 'date' }), T('notes', 'Notes - ملاحظات', { type: 'area' })] };
    if (kind === 'contact') return { col: 'risk_emergency', pre: 'EM', kind, title: 'Emergency Contact - جهة اتصال طوارئ', fields: [T('name', 'Name / entity - الاسم أو الجهة *', { req: 1 }), T('roleTitle', 'Role - الصفة'), T('phone', 'Phone - الهاتف *', { req: 1 }), T('notes', 'Notes - ملاحظات', { type: 'area' })] };
    if (kind === 'plan') return { col: 'risk_emergency', pre: 'EM', kind, title: 'Emergency Plan - خطة طوارئ', fields: [T('planType', 'Plan type - نوع الخطة *', { type: 'combo', options: window.RISK_PLAN_TYPES, req: 1 }), T('title', 'Title - العنوان *', { req: 1 }), T('steps', 'Steps / procedure - الخطوات والإجراءات *', { type: 'area', rows: 6, req: 1 }), T('assembly', 'Assembly point - نقطة التجمع'), T('responsible', 'Responsible person - المسؤول'), T('version', 'Version - الإصدار'), T('reviewedAt', 'Last reviewed - آخر مراجعة *', { type: 'date', req: 1 })] };
    return { col: 'risk_emergency', pre: 'EM', kind: 'drill', title: 'Emergency Drill - تمرين طوارئ', fields: [T('drillType', 'Drill type - نوع التمرين *', { type: 'combo', options: window.RISK_DRILL_TYPES, req: 1 }), T('drillAt', 'Drill date - تاريخ التمرين *', { type: 'date', req: 1 }), T('participants', 'Participants - عدد المشاركين', { type: 'number' }), T('durationMin', 'Duration (min) - المدة بالدقائق', { type: 'number' }), T('findings', 'Findings & lessons - الملاحظات والدروس', { type: 'area', rows: 4 }), T('notes', 'Notes - ملاحظات', { type: 'area' })] };
};

// ---------- النموذج العام ----------
window.riskRegEnsureModal = () => {
    let m = document.getElementById('riskRegModal'); if (m) return m;
    m = document.createElement('div'); m.id = 'riskRegModal';
    m.className = 'hidden fixed inset-0 items-center justify-center p-4'; m.style.cssText = 'z-index:10055;background:rgba(4,6,12,0.85);backdrop-filter:blur(6px);';
    m.onclick = () => window.riskRegClose();
    m.innerHTML = '<div class="w-full max-w-lg rounded-[24px] p-5 text-right max-h-[94vh] overflow-y-auto" style="background:#0c111c;border:1px solid rgba(249,115,22,0.35);" onclick="event.stopPropagation()"><div class="flex items-center justify-between mb-3"><button onclick="window.riskRegClose()" class="text-slate-400 text-lg px-2">✕</button><p id="riskRegTitle" class="text-white font-black text-base"></p></div><div id="riskRegBody"></div></div>';
    document.body.appendChild(m); return m;
};
window.riskRegNew = (reg, kind) => {
    if (!window.riskRegCanCreate()) return window.showNotif('Only leaders and owners add records - إضافة السجلات للقائد ومالك الشركة', 'error');
    const spec = window.riskRegSpec(reg, kind), v = {};
    spec.fields.forEach(f => { v[f.k] = f.type === 'number' ? '' : ''; });
    if (reg === 'ppe') v.state = 'issued';
    ['trainedAt', 'issuedAt', 'reviewedAt', 'drillAt'].forEach(k => { if (k in v) v[k] = window.riskToday(); });
    window._risk.regForm = { reg, kind, id: '', v, pubAll: false };
    window.riskRegFormRender();
};
window.riskRegOpen = (reg, id) => {
    const r = (window._risk.reg[reg] || []).find(x => x.id === id); if (!r) return;
    const spec = window.riskRegSpec(reg, r.kind), v = {};
    spec.fields.forEach(f => { v[f.k] = r[f.k] === undefined ? '' : r[f.k]; });
    window._risk.regForm = { reg, kind: r.kind, id, v, rec: r, pubAll: false };
    window.riskRegFormRender();
};
window.riskRegClose = () => { const m = document.getElementById('riskRegModal'); m?.classList.add('hidden'); m?.classList.remove('flex'); window._risk.regForm = null; };
window.riskRegSet = (k, val) => {
    const f = window._risk.regForm; if (!f) return; f.v[k] = val;
    if (f.reg === 'ppe' && (k === 'item' || k === 'issuedAt') && !f.id) { const m = window.RISK_PPE_ITEMS[f.v.item]; if (m && f.v.issuedAt) { f.v.nextDue = window.riskAddMonths(f.v.issuedAt, m); const el = document.getElementById('riskReg_nextDue'); if (el) el.value = f.v.nextDue; } }
};
window.riskRegFormRender = () => {
    const f = window._risk.regForm; if (!f) return;
    const spec = window.riskRegSpec(f.reg, f.kind), m = window.riskRegEnsureModal(), c = window.riskCtx();
    const canEdit = window.riskRegCanCreate() && (!f.id || (f.rec && (f.rec.leaderId === c.leaderId || c.role === 'owner')));
    const cls = 'erg-input lux-field-input text-right w-full mb-2', dis = canEdit ? '' : 'disabled';
    document.getElementById('riskRegTitle').textContent = spec.title;
    const inputs = spec.fields.map(fd => {
        const val = esc(f.v[fd.k]), id = 'riskReg_' + fd.k, L = `<p class="text-slate-400 text-[11px] font-black mb-1">${fd.label}</p>`;
        if (fd.type === 'area') return L + `<textarea id="${id}" rows="${fd.rows || 2}" ${dis} class="${cls}" oninput="window.riskRegSet('${fd.k}',this.value)">${val}</textarea>`;
        if (fd.type === 'select') return L + `<select id="${id}" ${dis} class="${cls}" onchange="window.riskRegSet('${fd.k}',this.value)">${fd.options.map(o => `<option value="${o[0]}" ${f.v[fd.k] === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select>`;
        if (fd.type === 'combo') return L + `<input id="${id}" list="${id}_dl" ${dis} class="${cls}" value="${val}" oninput="window.riskRegSet('${fd.k}',this.value)" onchange="window.riskRegSet('${fd.k}',this.value)"><datalist id="${id}_dl">${fd.options.map(o => `<option value="${esc(o)}">`).join('')}</datalist>`;
        return L + `<input id="${id}" type="${fd.type}" ${dis} class="${cls}" value="${val}" oninput="window.riskRegSet('${fd.k}',this.value)" onchange="window.riskRegSet('${fd.k}',this.value)">`;
    }).join('');
    let actions = '';
    if (f.id && canEdit && f.reg === 'ppe') actions += `<button onclick="window.riskPpeInspect('${f.id}')" class="w-full py-2.5 rounded-xl font-black text-xs text-black mb-2" style="background:linear-gradient(135deg,#38bdf8,#7dd3fc);">🔎 Mark inspected today - تم الفحص اليوم</button>`;
    if (f.id && canEdit && f.kind === 'drill') actions += `<button onclick="window.riskDrillCapa('${f.id}')" class="w-full py-2.5 rounded-xl font-black text-xs text-black mb-2" style="background:linear-gradient(135deg,#f97316,#fbbf24);">➕ Create action from findings - إنشاء إجراء من الملاحظات</button>`;
    if (!f.id && c.role === 'owner' && ['plan', 'contact'].includes(f.kind)) actions += `<label class="flex items-center gap-2 text-slate-300 text-xs font-black mb-2"><input type="checkbox" onchange="window._risk.regForm.pubAll=this.checked"> Publish to all company leaders - نشر لكل قادة الشركة</label>`;
    m.querySelector('#riskRegBody').innerHTML = inputs + actions + (canEdit ? `<div class="flex gap-2 mt-2"><button onclick="window.riskRegSave()" class="flex-1 py-3 rounded-xl font-black text-sm text-black" style="background:linear-gradient(135deg,#f97316,#fbbf24);">Save - حفظ</button>${f.id ? `<button onclick="window.riskRegDelete()" class="px-4 py-3 rounded-xl font-black text-sm text-rose-200" style="background:rgba(239,68,68,0.18);border:1px solid rgba(239,68,68,0.5);">🗑️</button>` : ''}</div>` : '<p class="text-slate-500 text-[11px] mt-2">Read only - للقراءة فقط</p>');
    m.classList.remove('hidden'); m.classList.add('flex');
};
window.riskRegSave = async () => {
    const f = window._risk.regForm; if (!f) return;
    const spec = window.riskRegSpec(f.reg, f.kind), c = window.riskCtx(), E = (m) => window.showNotif(m, 'error');
    for (const fd of spec.fields) if (fd.req && !String(f.v[fd.k] || '').trim()) return E('Required field missing - حقل مطلوب ناقص: ' + fd.label.replace('*', '').trim());
    const data = {};
    spec.fields.forEach(fd => { const x = f.v[fd.k]; data[fd.k] = fd.type === 'number' ? (x === '' || x === null ? 0 : Number(x) || 0) : String(x === undefined ? '' : x).trim(); });
    if (f.reg === 'training') data.expiresAt = (data.validMonths > 0 && data.trainedAt) ? window.riskAddMonths(data.trainedAt, data.validMonths) : '';
    if (f.kind === 'plan') data.reviewDue = window.riskAddMonths(data.reviewedAt, 12);
    const col = collection(db, 'artifacts', appId, 'public', 'data', spec.col), now = Date.now();
    try {
        if (f.id) {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', spec.col, f.id), Object.assign({}, data, { updatedAt: now }));
        } else {
            const base = () => Object.assign({ refNo: spec.pre + '-' + new Date().getFullYear() + '-' + Math.random().toString(36).substring(2, 8).toUpperCase(), companyId: c.companyId, creatorId: c.uid, creatorName: c.name, creatorRole: c.role, createdAt: now }, spec.kind ? { kind: spec.kind } : {}, data);
            const keys = (f.pubAll && c.role === 'owner') ? Array.from(new Set([c.leaderId].concat(window._myScopeKeys || []))).filter(Boolean).slice(0, 40) : [c.leaderId];
            if (keys.length === 1) await addDoc(col, Object.assign(base(), { leaderId: keys[0] }));
            else { const b = writeBatch(db); keys.forEach(k => b.set(doc(col), Object.assign(base(), { leaderId: k }))); await b.commit(); }
        }
        window.showNotif('✅ Saved - تم الحفظ', 'success'); window.riskRegClose();
    } catch (e) { console.error('reg save', e); E('Could not save, check permissions - تعذر الحفظ، تحقق من الصلاحيات'); }
};
window.riskRegDelete = () => {
    const f = window._risk.regForm; if (!f || !f.id) return;
    const spec = window.riskRegSpec(f.reg, f.kind), id = f.id;
    window.showConfirm('Delete record - حذف السجل', 'This record will be deleted permanently. - سيُحذف السجل نهائياً.', async () => {
        try { await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', spec.col, id)); window.showNotif('Deleted - تم الحذف', 'success'); window.riskRegClose(); }
        catch (e) { console.error(e); window.showNotif('Could not delete, check permissions - تعذر الحذف، تحقق من الصلاحيات', 'error'); }
    });
};
window.riskPpeInspect = async (id) => {
    const r = (window._risk.reg.ppe || []).find(x => x.id === id); if (!r) return;
    const months = window.RISK_PPE_ITEMS[r.item] || 6, today = window.riskToday();
    try { await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_ppe', id), { lastInspected: today, nextDue: window.riskAddMonths(today, months), updatedAt: Date.now() }); window.showNotif('✅ Inspection recorded - سُجّل الفحص', 'success'); window.riskRegClose(); }
    catch (e) { console.error(e); window.showNotif('Could not update, check permissions - تعذر التحديث، تحقق من الصلاحيات', 'error'); }
};
window.riskDrillCapa = (id) => {
    const r = (window._risk.reg.emergency || []).find(x => x.id === id); if (!r) return;
    window.riskRegClose();
    window.riskCapaNew('drill', id, 'DRILL ' + (r.drillAt || ''), r.leaderId);
    const f = window._risk.capaForm; if (!f) return;
    f.title = ('Drill finding: ' + (r.drillType || '')).slice(0, 140); f.description = r.findings || ''; window.riskCapaFormRender();
};

// ---------- قوائم التبويبات ----------
window.riskRegListHtml = (reg, list, stateFn, cardFn, filterKey, chips, newBtn) => {
    const f = window._risk[filterKey], rows = list.filter(r => f === 'all' ? true : (f === 'attention' ? ['expired', 'expiring', 'damaged'].includes(stateFn(r).k) : stateFn(r).k === f));
    const cnt = (k) => list.filter(r => stateFn(r).k === k).length;
    const stat = (label, v, color) => `<div class="rounded-2xl p-3 text-center" style="background:${color}1a;border:1px solid ${color}40;"><p class="text-xl font-black" style="color:${color}">${v}</p><p class="text-[10px] font-black text-slate-300 mt-1">${label}</p></div>`;
    return `<div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">${stat('Total - الإجمالي', list.length, '#38bdf8')}${stat('Valid - سارية', cnt('valid'), '#10b981')}${stat('Expiring ≤30d - تنتهي قريباً', cnt('expiring'), '#eab308')}${stat('Expired / Damaged - منتهية أو تالفة', cnt('expired') + cnt('damaged'), '#ef4444')}</div>
        <div class="flex items-center justify-between mb-3 gap-3 flex-wrap">${window.riskRegCanCreate() ? newBtn : '<span></span>'}<div class="flex flex-wrap gap-2">${chips.map(([k, l]) => `<button onclick="window._risk.${filterKey}='${k}';window.riskRegRenderAll()" class="px-3 py-1.5 rounded-full text-[11px] font-black" style="background:${f === k ? '#f97316' : 'rgba(255,255,255,0.06)'};color:${f === k ? '#000' : '#94a3b8'};border:1px solid ${f === k ? '#f97316' : 'rgba(255,255,255,0.1)'};">${l}</button>`).join('')}</div></div>
        <div class="grid gap-3 md:grid-cols-2">${rows.length ? rows.map(cardFn).join('') : '<p class="text-center text-slate-600 text-sm py-12 md:col-span-2">No records. - لا توجد سجلات.</p>'}</div>`;
};
window.riskDueText = (st) => st.days === null ? '' : (st.days < 0 ? `${-st.days} d overdue - متأخر ${-st.days} يوماً` : `${st.days} d left - باقٍ ${st.days} يوماً`);
window.riskTrRender = () => {
    const p = document.getElementById('riskTrPanel'); if (!p) return;
    p.innerHTML = window.riskRegListHtml('training', window._risk.reg.training || [], window.riskTrState, (r) => { const st = window.riskTrState(r); return `<div onclick="window.riskRegOpen('training','${r.id}')" class="rounded-2xl p-4 cursor-pointer" style="background:rgba(255,255,255,0.05);border:1px solid ${st.color}66;"><div class="flex justify-between mb-2"><span class="text-[10px] px-2.5 py-1 rounded-full font-black" style="background:${st.color}26;color:${st.color}">${st.label}</span><span class="text-slate-500 text-[10px] font-mono">${esc(r.refNo || '')}</span></div><p class="text-white font-black text-sm">${esc(r.person)}</p><p class="text-sky-300 text-xs mt-1">🎓 ${esc(r.course)}</p><p class="text-slate-400 text-[11px] mt-1">${esc(r.trainedAt || '')}${r.expiresAt ? ' → ' + esc(r.expiresAt) : ''} ${esc(window.riskDueText(st))}</p></div>`; },
        'trFilter', [['all', 'All - الكل'], ['attention', 'Needs attention - تحتاج متابعة'], ['valid', 'Valid - سارية'], ['expired', 'Expired - منتهية']], `<button onclick="window.riskRegNew('training')" class="px-5 py-3 rounded-xl font-black text-sm text-black" style="background:linear-gradient(135deg,#a78bfa,#38bdf8);">🎓 New Training Record - سجل تدريب جديد</button>`);
};
window.riskPpeRender = () => {
    const p = document.getElementById('riskPpePanel'); if (!p) return;
    p.innerHTML = window.riskRegListHtml('ppe', window._risk.reg.ppe || [], window.riskPpeState, (r) => { const st = window.riskPpeState(r); return `<div onclick="window.riskRegOpen('ppe','${r.id}')" class="rounded-2xl p-4 cursor-pointer" style="background:rgba(255,255,255,0.05);border:1px solid ${st.color}66;"><div class="flex justify-between mb-2"><span class="text-[10px] px-2.5 py-1 rounded-full font-black" style="background:${st.color}26;color:${st.color}">${st.label}</span><span class="text-slate-500 text-[10px] font-mono">${esc(r.refNo || '')}</span></div><p class="text-white font-black text-sm">⛑️ ${esc(r.item)}</p><p class="text-slate-300 text-xs mt-1">👤 ${esc(r.person)}${r.serial ? ' · #' + esc(r.serial) : ''}</p><p class="text-slate-400 text-[11px] mt-1">${r.nextDue ? 'Due - الموعد: ' + esc(r.nextDue) + ' ' + esc(window.riskDueText(st)) : ''}</p></div>`; },
        'ppeFilter', [['all', 'All - الكل'], ['attention', 'Needs attention - تحتاج متابعة'], ['valid', 'Valid - سارية'], ['expired', 'Overdue - متأخرة']], `<button onclick="window.riskRegNew('ppe')" class="px-5 py-3 rounded-xl font-black text-sm text-black" style="background:linear-gradient(135deg,#fbbf24,#f97316);">⛑️ New PPE Record - سجل معدة جديد</button>`);
};
window.riskEmRender = () => {
    const p = document.getElementById('riskEmPanel'); if (!p) return;
    const v = window._risk.emView, all = window._risk.reg.emergency || [], list = all.filter(r => r.kind === v), can = window.riskRegCanCreate(), member = window.riskCtx().role === 'member';
    const views = [['plan', 'Plans - الخطط'], ['contact', 'Contacts - الجهات'], ['drill', 'Drills - التمارين']].filter(x => !(member && x[0] === 'drill'));
    const lastDrill = all.filter(r => r.kind === 'drill').sort((a, b) => String(b.drillAt).localeCompare(String(a.drillAt)))[0];
    const card = (r) => {
        if (r.kind === 'plan') { const st = window.riskPlanState(r); return `<div onclick="window.riskRegOpen('emergency','${r.id}')" class="rounded-2xl p-4 cursor-pointer" style="background:rgba(255,255,255,0.05);border:1px solid ${st.color}66;"><span class="text-[10px] px-2.5 py-1 rounded-full font-black" style="background:${st.color}26;color:${st.color}">${st.k === 'valid' ? 'Reviewed - مراجَعة' : (st.k === 'expiring' ? 'Review soon - مراجعة قريبة' : 'Review overdue - مراجعة متأخرة')}</span><p class="text-white font-black text-sm mt-2">🚨 ${esc(r.title)}</p><p class="text-sky-300 text-xs mt-1">${esc(r.planType)}</p><p class="text-slate-400 text-[11px] mt-1">📍 ${esc(r.assembly || '—')} · v${esc(r.version || '1')} · ${esc(r.reviewedAt || '')}</p></div>`; }
        if (r.kind === 'contact') return `<div onclick="window.riskRegOpen('emergency','${r.id}')" class="rounded-2xl p-4 cursor-pointer" style="background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.12);"><p class="text-white font-black text-sm">📞 ${esc(r.name)}</p><p class="text-slate-400 text-xs mt-1">${esc(r.roleTitle || '')}</p><p class="text-emerald-300 text-sm font-black mt-1" dir="ltr">${esc(r.phone)}</p></div>`;
        return `<div onclick="window.riskRegOpen('emergency','${r.id}')" class="rounded-2xl p-4 cursor-pointer" style="background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.12);"><p class="text-white font-black text-sm">🧯 ${esc(r.drillType)}</p><p class="text-slate-400 text-xs mt-1">${esc(r.drillAt || '')} · ${r.participants || 0} participants - مشارك · ${r.durationMin || 0} min</p>${r.findings ? `<p class="text-amber-200 text-[11px] mt-1">${esc(r.findings).slice(0, 90)}</p>` : ''}</div>`;
    };
    const newLbl = { plan: '➕ New Plan - خطة جديدة', contact: '➕ New Contact - جهة جديدة', drill: '➕ Log Drill - تسجيل تمرين' }[v];
    p.innerHTML = `${!member ? `<div class="rounded-2xl p-3 mb-3" style="background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.3);"><p class="text-xs text-slate-200 font-black">Last drill - آخر تمرين: ${lastDrill ? esc(lastDrill.drillAt) + ' (' + Math.abs(window.riskDaysTo(lastDrill.drillAt)) + ' d ago - منذ ' + Math.abs(window.riskDaysTo(lastDrill.drillAt)) + ' يوماً)' : 'None recorded - لا يوجد'}</p></div>` : ''}
        <div class="flex items-center justify-between mb-3 gap-3 flex-wrap">${can ? `<button onclick="window.riskRegNew('emergency','${v}')" class="px-5 py-3 rounded-xl font-black text-sm text-black" style="background:linear-gradient(135deg,#ef4444,#f97316);">${newLbl}</button>` : '<span></span>'}<div class="flex flex-wrap gap-2">${views.map(([k, l]) => `<button onclick="window._risk.emView='${k}';window.riskEmRender()" class="px-3 py-1.5 rounded-full text-[11px] font-black" style="background:${v === k ? '#f97316' : 'rgba(255,255,255,0.06)'};color:${v === k ? '#000' : '#94a3b8'};border:1px solid ${v === k ? '#f97316' : 'rgba(255,255,255,0.1)'};">${l}</button>`).join('')}</div></div>
        <div class="grid gap-3 md:grid-cols-2">${list.length ? list.map(card).join('') : '<p class="text-center text-slate-600 text-sm py-12 md:col-span-2">No records. - لا توجد سجلات.</p>'}</div>`;
};
// تمرير نوع الطوارئ عند فتح النموذج
const _riskRegNewPrev = window.riskRegNew;
window.riskRegNew = (reg, kind) => _riskRegNewPrev(reg, reg === 'emergency' ? kind : undefined);

// ---------- ملحق اللوحة ----------
const _riskDashPrev10 = window.riskDashRender;
window.riskDashRender = () => {
    _riskDashPrev10();
    const panel = document.getElementById('riskDashPanel'); if (!panel || window.riskCtx().role === 'member') return;
    const R = window._risk.reg, tr = (R.training || []).map(window.riskTrState), pp = (R.ppe || []).map(window.riskPpeState), pl = (R.emergency || []).filter(r => r.kind === 'plan').map(window.riskPlanState);
    const n = (a, ...ks) => a.filter(x => ks.includes(x.k)).length;
    const k = (label, v, color, tab) => `<div onclick="window.riskTabSet('${tab}')" class="rounded-2xl p-3 text-center cursor-pointer" style="background:${color}1a;border:1px solid ${color}40;"><p class="text-2xl font-black" style="color:${color}">${v}</p><p class="text-[10px] font-black text-slate-300 mt-1">${label}</p></div>`;
    panel.insertAdjacentHTML('beforeend', `<div class="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3">${k('Training expired - تدريبات منتهية', n(tr, 'expired'), '#ef4444', 'training')}${k('Training expiring ≤30d - تدريبات تنتهي قريباً', n(tr, 'expiring'), '#eab308', 'training')}${k('PPE overdue/damaged - معدات متأخرة أو تالفة', n(pp, 'expired', 'damaged'), '#ef4444', 'ppe')}${k('Emergency plans overdue review - خطط طوارئ تحتاج مراجعة', n(pl, 'expired'), '#f97316', 'emergency')}</div>`);
};





// ===================== تقييم مخاطر — الدفعة 11: التلميع (حدود الامتثال لكل شركة + الصور في PDF) =====================

// ---------- 1) حدود الامتثال القابلة للتعديل لكل شركة ----------
window._risk.auditGood = 90;
window._risk.auditWarn = 75;
window.riskAuRate = (score) => (score === null || score === undefined) ? '' : (score >= window._risk.auditGood ? 'compliant' : (score >= window._risk.auditWarn ? 'improve' : 'non_compliant'));

const _riskLoadCtxPrev11 = window.riskLoadCtx;
window.riskLoadCtx = async () => {
    await _riskLoadCtxPrev11();
    window._risk.auditGood = 90; window._risk.auditWarn = 75;
    const c = window.riskCtx(); if (c.role === 'master' || !c.leaderId) return;
    try {
        const s = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_ctx', c.leaderId));
        if (s.exists()) {
            const d = s.data();
            if (typeof d.auditGood === 'number' && typeof d.auditWarn === 'number' && d.auditWarn >= 1 && d.auditWarn < d.auditGood && d.auditGood <= 100) { window._risk.auditGood = d.auditGood; window._risk.auditWarn = d.auditWarn; }
        }
    } catch (e) { console.warn('audit thresholds', e); }
};

const _riskOpenSettingsPrev11 = window.riskOpenSettings;
window.riskOpenSettings = async () => {
    await _riskOpenSettingsPrev11();
    const sel = document.getElementById('riskSet_jur');
    if (sel && !document.getElementById('riskSet_good')) {
        const w = document.createElement('div');
        w.innerHTML = `<p class="text-slate-400 text-xs font-black mb-1">Audit compliance thresholds % (Compliant ≥ / Needs improvement ≥) - حدود الامتثال في التدقيق (مطابق ≥ / يحتاج تحسين ≥)</p>
            <div class="flex gap-2 mb-4"><input id="riskSet_good" type="number" min="2" max="100" class="erg-input lux-field-input text-right flex-1"><input id="riskSet_warn" type="number" min="1" max="99" class="erg-input lux-field-input text-right flex-1"></div>`;
        sel.insertAdjacentElement('afterend', w);
    }
    const g = document.getElementById('riskSet_good'), wn = document.getElementById('riskSet_warn');
    if (g) g.value = window._risk.auditGood; if (wn) wn.value = window._risk.auditWarn;
};

window.riskSaveSettings = async () => {
    const c = window.riskCtx(), jur = document.getElementById('riskSet_jur')?.value || 'jo';
    if (!window.RISK_JUR_LABEL[jur]) return;
    if (c.role === 'master') {
        window._risk.jurisdiction = jur;
        window.showNotif('✅ Reference changed for this manager session only - تم تغيير المرجعية لجلسة المدير الحالية فقط', 'success');
        window.riskCloseSettings(); return;
    }
    if (c.role !== 'owner') return;
    const h = Number(document.getElementById('riskSet_hours')?.value);
    const good = Number(document.getElementById('riskSet_good')?.value) || 90, warn = Number(document.getElementById('riskSet_warn')?.value) || 75;
    if (!h || h < 1 || h > 168) return window.showNotif('Duration must be between 1 and 168 hours - المدة بين ساعة و168 ساعة', 'error');
    if (!(warn >= 1 && warn < good && good <= 100)) return window.showNotif('Thresholds: improvement must be lower than compliant (max 100) - حد التحسين أقل من حد المطابقة (الأقصى 100)', 'error');
    const keys = Array.from(new Set([c.leaderId].concat(window._myScopeKeys || []))).filter(Boolean).slice(0, 400);
    try {
        const batch = writeBatch(db);
        keys.forEach(k => batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'risk_ctx', k), { validityHours: h, jurisdiction: jur, auditGood: good, auditWarn: warn, updatedAt: Date.now() }, { merge: true }));
        await batch.commit();
        Object.assign(window._risk, { validityHours: h, jurisdiction: jur, auditGood: good, auditWarn: warn });
        window.showNotif('✅ Settings saved for ' + keys.length + ' company leaders - حُفظت الإعدادات لقادة الشركة', 'success');
        window.riskCloseSettings();
        if (window._risk.tab === 'audit') window.riskAuRender();
    } catch (e) { console.error('risk settings', e); window.showNotif('Could not save, check permissions - تعذر الحفظ، تحقق من الصلاحيات', 'error'); }
};

// ---------- 2) إدراج الصور كملحق في ملفات PDF للحادث والتدقيق ----------
window.riskPhotoAnnex = (photos) => `<div style="page-break-before:always;font-family:Tahoma,Arial,sans-serif;direction:rtl;padding:0 20px"><h2 style="border-bottom:3px solid #0ea5e9;padding-bottom:6px">Photos - الصور</h2><div style="display:flex;flex-wrap:wrap;gap:10px">${photos.map(p => `<figure style="margin:0;width:48%;page-break-inside:avoid"><img src="${p.data}" style="width:100%;border:1px solid #bbb"><figcaption style="font-size:10px;color:#555">${esc(p.uploaderName || '')} · ${window.riskFmt(p.createdAt)}</figcaption></figure>`).join('')}</div></div>`;

(() => {
    const wrap = (fnName, type, listKey) => {
        const orig = window[fnName]; if (typeof orig !== 'function') return;
        window[fnName] = async (id) => {
            const realOpen = window.open.bind(window);
            const w = realOpen('', '_blank'); // تُفتح النافذة فوراً (ضمن نقرة المستخدم) لتجنب حظر النوافذ المنبثقة
            if (!w) return window.showNotif('Allow pop-ups to export PDF - اسمح بالنوافذ المنبثقة لتصدير PDF', 'error');
            const rec = (window._risk[listKey] || []).find(x => x.id === id);
            if (rec) { try { await window.riskPhotoLoad(type, id, rec.leaderId); } catch (e) {} }
            const photos = ((window._risk.photos || {})[type + '_' + id] || []).filter(p => window.riskPhotoSafe(p.data));
            const d = w.document, realClose = d.close.bind(d);
            d.close = () => { if (photos.length) d.write(window.riskPhotoAnnex(photos)); realClose(); };
            const saved = window.open;
            window.open = () => { window.open = saved; return w; };
            try { orig(id); } finally { window.open = saved; }
        };
    };
    wrap('riskIncPdf', 'incident', 'incidents');
    wrap('riskAuPdf', 'audit', 'audits');
})();


// ===================== تقييم مخاطر — الدفعة 12: فحص التدريب عند طلب التصريح (استرشادي) =====================
// الدورات المطلوبة لكل نوع عمل (أسماء تطابق بداية اسم الدورة في سجل التدريب)
window.RISK_TYPE_COURSES = {
    height: ['Working at Height'], scaffold: ['Working at Height'], roof: ['Working at Height'],
    lifting: ['Lifting & Rigging'], electrical: ['Electrical Safety'], hot: ['Hot Work', 'Fire Fighting'],
    confined: ['Confined Space'], chemical: ['Chemical Safety'], manual: ['Manual Handling'],
    vehicle: ['Defensive Driving'], general: ['Site Safety Induction']
};
window.riskNameNorm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
window.riskSplitWorkers = (txt) => String(txt || '').split(/[,،;\n]+/).map(window.riskNameNorm).filter(x => x.length >= 3);
window.riskNameMatch = (a, b) => !!a && !!b && (a === b || (a.length >= 3 && b.includes(a)) || (b.length >= 3 && a.includes(b)));

window.riskTrainCheckHtml = (typeKey, workersTxt) => {
    const req = window.RISK_TYPE_COURSES[typeKey]; if (!req) return '';
    const names = window.riskSplitWorkers(workersTxt), recs = window._risk.reg.training || [];
    if (!names.length) return '<p class="text-slate-500 text-[11px]">Enter worker names to check their training. - اكتب أسماء المنفذين لفحص تدريبهم.</p>';
    let bad = 0;
    const lines = names.map(n => {
        const mine = recs.filter(r => window.riskNameMatch(n, window.riskNameNorm(r.person)));
        const parts = req.map(course => {
            const hit = mine.filter(r => String(r.course || '').toLowerCase().startsWith(course.toLowerCase())).sort((a, b) => String(b.trainedAt).localeCompare(String(a.trainedAt)))[0];
            if (!hit) { bad++; return `<span style="color:#fbbf24">❓ ${esc(course)} - no record - لا يوجد سجل</span>`; }
            const st = window.riskTrState(hit);
            if (st.k === 'expired') { bad++; return `<span style="color:#f87171">❌ ${esc(course)} - expired ${esc(hit.expiresAt)} - منتهٍ</span>`; }
            if (st.k === 'expiring') return `<span style="color:#fbbf24">⚠️ ${esc(course)} - ${esc(hit.expiresAt)}</span>`;
            return `<span style="color:#34d399">✅ ${esc(course)}${hit.expiresAt ? ' - ' + esc(hit.expiresAt) : ''}</span>`;
        }).join('<br>');
        return `<div class="py-1.5" style="border-top:1px solid rgba(255,255,255,0.06)"><p class="text-white text-[11px] font-black">👷 ${esc(n)}</p><p class="text-[11px] leading-relaxed">${parts}</p></div>`;
    }).join('');
    return lines + (bad ? '<p class="text-amber-300 text-[10px] font-black mt-2">⚠️ Advisory only: names are matched by text, and this does not block issuing. - استرشادي فقط: المطابقة بالاسم النصي، ولا يمنع الإصدار.</p>' : '');
};

const _riskWizRenderPrev12 = window.riskWizRender;
window.riskWizRender = () => {
    _riskWizRenderPrev12();
    const w = window._risk.wiz; if (!w || w.step !== 2) return;
    const role = window.riskCtx().role; if (role === 'member') return; // العضو لا يقرأ سجلات التدريب
    const body = document.getElementById('riskWizBody'), inp = document.getElementById('riskF_workers');
    if (!body || !inp || !window.RISK_TYPE_COURSES[w.typeKey]) return;
    body.insertAdjacentHTML('beforeend', `<div class="rounded-xl p-3 mt-2" style="background:rgba(167,139,250,0.08);border:1px solid rgba(167,139,250,0.35);"><p class="text-violet-200 text-xs font-black mb-1">🎓 Training check (advisory) - فحص التدريب (استرشادي)</p><div id="riskTrainCheck"></div></div>`);
    const upd = () => { const el = document.getElementById('riskTrainCheck'); if (el) el.innerHTML = window.riskTrainCheckHtml(w.typeKey, inp.value); };
    inp.addEventListener('input', upd); upd();
};


// ===================== تقييم مخاطر — الدفعة 13: ربط السجلات بحسابات الأعضاء + سجلاتي + فحص التدريب الموثوق =====================
Object.assign(window._risk, { my: { training: [], ppe: [] }, myUnsubs: [], trainBlock: false });

// ---------- 1) اختيار عضو الفريق في سجلات التدريب والمعدات ----------
window.riskMemberOptions = () => [['', '— Not linked / free text - غير مرتبط (نص حر) —']].concat((window.teamMembers || []).map(m => [m.id, m.memberName || m.id]));
const _riskRegSpecPrev13 = window.riskRegSpec;
window.riskRegSpec = (reg, kind) => {
    const spec = _riskRegSpecPrev13(reg, kind);
    if (reg === 'training' || reg === 'ppe') spec.fields = [{ k: 'personId', label: 'Team member (optional, links the record to their account) - عضو الفريق (اختياري، يربط السجل بحسابه)', type: 'select', options: window.riskMemberOptions() }].concat(spec.fields);
    return spec;
};
const _riskRegSetPrev13 = window.riskRegSet;
window.riskRegSet = (k, val) => {
    _riskRegSetPrev13(k, val);
    const f = window._risk.regForm; if (!f || k !== 'personId') return;
    const m = (window.teamMembers || []).find(x => x.id === val);
    if (m) { f.v.person = m.memberName || ''; f.leaderOverride = m.parentKey || ''; const el = document.getElementById('riskReg_person'); if (el) el.value = f.v.person; }
    else f.leaderOverride = '';
};
// حفظ السجل: عند ربطه بعضو يُسجَّل تحت قائد ذلك العضو ليراه قائده ومالك الشركة
window.riskRegSave = async () => {
    const f = window._risk.regForm; if (!f) return;
    const spec = window.riskRegSpec(f.reg, f.kind), c = window.riskCtx(), E = (m) => window.showNotif(m, 'error');
    for (const fd of spec.fields) if (fd.req && !String(f.v[fd.k] || '').trim()) return E('Required field missing - حقل مطلوب ناقص: ' + fd.label.replace('*', '').trim());
    const data = {};
    spec.fields.forEach(fd => { const x = f.v[fd.k]; data[fd.k] = fd.type === 'number' ? (x === '' || x === null ? 0 : Number(x) || 0) : String(x === undefined ? '' : x).trim(); });
    if (f.reg === 'training') data.expiresAt = (data.validMonths > 0 && data.trainedAt) ? window.riskAddMonths(data.trainedAt, data.validMonths) : '';
    if (f.kind === 'plan') data.reviewDue = window.riskAddMonths(data.reviewedAt, 12);
    const col = collection(db, 'artifacts', appId, 'public', 'data', spec.col), now = Date.now();
    try {
        if (f.id) {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', spec.col, f.id), Object.assign({}, data, { updatedAt: now }));
        } else {
            const base = () => Object.assign({ refNo: spec.pre + '-' + new Date().getFullYear() + '-' + Math.random().toString(36).substring(2, 8).toUpperCase(), companyId: c.companyId, creatorId: c.uid, creatorName: c.name, creatorRole: c.role, createdAt: now }, spec.kind ? { kind: spec.kind } : {}, data);
            const own = (['training', 'ppe'].includes(f.reg) && f.leaderOverride) ? f.leaderOverride : c.leaderId;
            const keys = (f.pubAll && c.role === 'owner') ? Array.from(new Set([c.leaderId].concat(window._myScopeKeys || []))).filter(Boolean).slice(0, 40) : [own];
            if (keys.length === 1) await addDoc(col, Object.assign(base(), { leaderId: keys[0] }));
            else { const b = writeBatch(db); keys.forEach(k => b.set(doc(col), Object.assign(base(), { leaderId: k }))); await b.commit(); }
        }
        window.showNotif('✅ Saved - تم الحفظ', 'success'); window.riskRegClose();
    } catch (e) { console.error('reg save', e); E('Could not save, check permissions - تعذر الحفظ، تحقق من الصلاحيات'); }
};

// ---------- 2) سجلاتي (للعضو): تدريباته ومعداته ----------
const _riskUnlistenPrev13 = window.riskUnlisten;
window.riskUnlisten = () => { _riskUnlistenPrev13(); (window._risk.myUnsubs || []).forEach(u => { try { u(); } catch (e) {} }); window._risk.myUnsubs = []; };
window.riskMyListen = () => {
    const c = window.riskCtx(); if (c.role !== 'member') return;
    (window._risk.myUnsubs || []).forEach(u => { try { u(); } catch (e) {} }); window._risk.myUnsubs = [];
    [['risk_training', 'training'], ['risk_ppe', 'ppe']].forEach(([col, key]) => window._risk.myUnsubs.push(onSnapshot(query(collection(db, 'artifacts', appId, 'public', 'data', col), where('personId', '==', c.uid)), snap => {
        window._risk.my[key] = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        window.riskTabsRefresh(); if (window._risk.tab === 'myrec') window.riskMyRender();
    }, e => console.warn('my records', e))));
};
const _riskShowPrev13 = window.riskOnShow;
window.riskOnShow = async () => { await _riskShowPrev13(); window.riskMyListen(); };
window.RISK_TABS.push({ k: 'myrec', label: 'My Records - سجلاتي', panel: 'riskMyPanel', memberOnly: true, render: 'riskMyRender', badge: () => (window._risk.my.training || []).filter(r => window.riskTrState(r).k === 'expired').length + (window._risk.my.ppe || []).filter(r => ['expired', 'damaged'].includes(window.riskPpeState(r).k)).length });
window.riskTabVisible = (t) => { const mgr = window.riskCtx().role !== 'member'; return t.memberOnly ? !mgr : (!t.mgr || mgr); };
window.riskTabsRefresh = () => {
    const tabs = document.getElementById('riskTabs'); if (!tabs) return;
    const cur = window._risk.tab;
    tabs.innerHTML = window.RISK_TABS.filter(window.riskTabVisible).map(t => {
        const n = t.badge ? t.badge() : 0, on = cur === t.k;
        return `<button onclick="window.riskTabSet('${t.k}')" class="px-4 py-2 rounded-xl text-xs font-black whitespace-nowrap" style="background:${on ? '#f97316' : 'rgba(255,255,255,0.06)'};color:${on ? '#000' : '#cbd5e1'};border:1px solid ${on ? '#f97316' : 'rgba(255,255,255,0.12)'};">${t.label}${n ? ` <span class="px-1.5 rounded-full" style="background:#ef4444;color:#fff">${n}</span>` : ''}</button>`;
    }).join('');
    if (cur === 'dash') window.riskDashRender();
};
window.riskTabSet = (k) => {
    const tab = window.RISK_TABS.find(t => t.k === k);
    if (!tab || !window.riskTabVisible(tab)) k = 'permits';
    window._risk.tab = k;
    window.RISK_TABS.forEach(t => document.getElementById(t.panel)?.classList.toggle('hidden', t.k !== k));
    window.riskTabsRefresh();
    const t = window.RISK_TABS.find(x => x.k === k);
    if (t && t.render && typeof window[t.render] === 'function') window[t.render]();
};
window.riskMyRender = () => {
    const p = document.getElementById('riskMyPanel'); if (!p) return;
    const tr = window._risk.my.training || [], pp = window._risk.my.ppe || [];
    p.innerHTML = `<p class="text-sky-300 text-xs font-black mb-2">🎓 My training - تدريباتي</p>
        <div class="grid gap-3 md:grid-cols-2 mb-5">${tr.length ? tr.map(r => { const st = window.riskTrState(r); return `<div class="rounded-2xl p-4" style="background:rgba(255,255,255,0.05);border:1px solid ${st.color}66;"><span class="text-[10px] px-2.5 py-1 rounded-full font-black" style="background:${st.color}26;color:${st.color}">${st.label}</span><p class="text-white font-black text-sm mt-2">${esc(r.course)}</p><p class="text-slate-400 text-[11px] mt-1">${esc(r.trainedAt || '')}${r.expiresAt ? ' → ' + esc(r.expiresAt) : ''} ${esc(window.riskDueText(st))}</p></div>`; }).join('') : '<p class="text-slate-600 text-sm md:col-span-2">No records linked to you. - لا توجد سجلات مرتبطة بك.</p>'}</div>
        <p class="text-amber-300 text-xs font-black mb-2">⛑️ My PPE - معداتي</p>
        <div class="grid gap-3 md:grid-cols-2">${pp.length ? pp.map(r => { const st = window.riskPpeState(r); return `<div class="rounded-2xl p-4" style="background:rgba(255,255,255,0.05);border:1px solid ${st.color}66;"><span class="text-[10px] px-2.5 py-1 rounded-full font-black" style="background:${st.color}26;color:${st.color}">${st.label}</span><p class="text-white font-black text-sm mt-2">${esc(r.item)}</p><p class="text-slate-400 text-[11px] mt-1">${r.serial ? '#' + esc(r.serial) + ' · ' : ''}${r.nextDue ? 'Due - الموعد: ' + esc(r.nextDue) + ' ' + esc(window.riskDueText(st)) : ''}</p></div>`; }).join('') : '<p class="text-slate-600 text-sm md:col-span-2">No records linked to you. - لا توجد سجلات مرتبطة بك.</p>'}</div>`;
};

// ---------- 3) فحص تدريب موثوق (يعتمد المعرّف عند اختيار العضو) + منفذون من الفريق + خيار المنع ----------
window.riskTrainEval = (typeKey, workersTxt) => {
    const req = window.RISK_TYPE_COURSES[typeKey]; if (!req) return null;
    const recs = window._risk.reg.training || [], members = window.teamMembers || [];
    const rows = window.riskSplitWorkers(workersTxt).map(n => {
        const m = members.find(x => window.riskNameNorm(x.memberName) === n);
        const mine = recs.filter(r => (m && r.personId === m.id) || window.riskNameMatch(n, window.riskNameNorm(r.person)));
        const items = req.map(course => {
            const hit = mine.filter(r => String(r.course || '').toLowerCase().startsWith(course.toLowerCase())).sort((a, b) => String(b.trainedAt).localeCompare(String(a.trainedAt)))[0];
            if (!hit) return { course, st: 'none' };
            const st = window.riskTrState(hit);
            return { course, st: st.k === 'expired' ? 'expired' : (st.k === 'expiring' ? 'expiring' : 'ok'), exp: hit.expiresAt };
        });
        return { name: n, linked: !!m, items };
    });
    return { rows, bad: rows.reduce((a, r) => a + r.items.filter(i => ['none', 'expired'].includes(i.st)).length, 0), unlinked: rows.filter(r => !r.linked).length };
};
window.riskTrainCheckHtml = (typeKey, workersTxt) => {
    const ev = window.riskTrainEval(typeKey, workersTxt); if (!ev) return '';
    if (!ev.rows.length) return '<p class="text-slate-500 text-[11px]">Enter worker names to check their training. - اكتب أسماء المنفذين لفحص تدريبهم.</p>';
    const line = (i) => i.st === 'none' ? `<span style="color:#fbbf24">❓ ${esc(i.course)} - no record - لا يوجد سجل</span>` : (i.st === 'expired' ? `<span style="color:#f87171">❌ ${esc(i.course)} - expired ${esc(i.exp)} - منتهٍ</span>` : (i.st === 'expiring' ? `<span style="color:#fbbf24">⚠️ ${esc(i.course)} - ${esc(i.exp)}</span>` : `<span style="color:#34d399">✅ ${esc(i.course)}${i.exp ? ' - ' + esc(i.exp) : ''}</span>`));
    return ev.rows.map(r => `<div class="py-1.5" style="border-top:1px solid rgba(255,255,255,0.06)"><p class="text-white text-[11px] font-black">👷 ${esc(r.name)} ${r.linked ? '🔗' : ''}</p><p class="text-[11px] leading-relaxed">${r.items.map(line).join('<br>')}</p></div>`).join('')
        + `<p class="text-amber-300 text-[10px] font-black mt-2">${window._risk.trainBlock ? '⛔ Company rule: permits are blocked when training is missing or expired, or a worker is not from the team list. - قاعدة الشركة: يُمنع الإرسال عند نقص التدريب أو لعامل من خارج قائمة الفريق.' : '⚠️ Advisory only; 🔗 = linked to a team account. - استرشادي فقط؛ 🔗 = مرتبط بحساب في الفريق.'}</p>`;
};
const _riskWizRenderPrev13 = window.riskWizRender;
window.riskWizRender = () => {
    _riskWizRenderPrev13();
    const w = window._risk.wiz; if (!w || w.step !== 2 || window.riskCtx().role === 'member') return;
    const inp = document.getElementById('riskF_workers'), ms = window.teamMembers || [];
    if (!inp || !ms.length || document.getElementById('riskWorkerPick')) return;
    inp.insertAdjacentHTML('afterend', `<details id="riskWorkerPick" class="mb-3 rounded-xl p-2" style="background:rgba(34,211,238,0.07);border:1px solid rgba(34,211,238,0.3);"><summary class="text-cyan-200 text-[11px] font-black cursor-pointer">👥 Pick from team - اختيار من الفريق (${ms.length})</summary><div class="max-h-40 overflow-y-auto mt-2">${ms.map(m => `<label class="flex items-center gap-2 text-[11px] text-slate-200 py-1"><input type="checkbox" onchange="window.riskPickWorker('${m.id}',this.checked)"> ${esc(m.memberName || m.id)}</label>`).join('')}</div></details>`);
};
window.riskPickWorker = (id, on) => {
    const m = (window.teamMembers || []).find(x => x.id === id), inp = document.getElementById('riskF_workers'); if (!m || !inp) return;
    const name = (m.memberName || '').trim(), norm = window.riskNameNorm, list = inp.value.split(/[,،;\n]+/).map(s => s.trim()).filter(Boolean).filter(s => norm(s) !== norm(name));
    if (on) list.push(name);
    inp.value = list.join('، '); inp.dispatchEvent(new Event('input'));
};
const _riskWizNextPrev13 = window.riskWizNext;
window.riskWizNext = () => {
    const w = window._risk.wiz;
    if (w && w.step === 2 && window._risk.trainBlock && window.riskCtx().role !== 'member' && window.RISK_TYPE_COURSES[w.typeKey]) {
        const ev = window.riskTrainEval(w.typeKey, (document.getElementById('riskF_workers') || {}).value || '');
        if (!ev || !ev.rows.length) return window.showNotif('Training rule: list the workers from the team - قاعدة التدريب: حدّد المنفذين من الفريق', 'error');
        if (ev.unlinked || ev.bad) return window.showNotif('Training rule: ' + ev.bad + ' missing/expired item(s), ' + ev.unlinked + ' worker(s) outside the team list - قاعدة التدريب: ' + ev.bad + ' دورة ناقصة أو منتهية و' + ev.unlinked + ' منفذ خارج الفريق', 'error');
    }
    _riskWizNextPrev13();
};
// المعتمِد يرى فحص التدريب في بطاقة التصريح
const _riskOpenPermitPrev13 = window.riskOpenPermit;
window.riskOpenPermit = (id) => {
    _riskOpenPermitPrev13(id);
    const p = (window._risk.permits || []).find(x => x.id === id);
    if (!p || window.riskCtx().role === 'member' || !window.RISK_TYPE_COURSES[p.workTypeKey] || !p.workers) return;
    document.getElementById('riskDetailBody')?.insertAdjacentHTML('beforeend', `<div class="rounded-xl p-3 mt-3" style="background:rgba(167,139,250,0.08);border:1px solid rgba(167,139,250,0.35);"><p class="text-violet-200 text-xs font-black mb-1">🎓 Training check - فحص التدريب</p>${window.riskTrainCheckHtml(p.workTypeKey, p.workers)}</div>`);
};

// ---------- إعداد المنع لكل شركة ----------
const _riskLoadCtxPrev13 = window.riskLoadCtx;
window.riskLoadCtx = async () => {
    await _riskLoadCtxPrev13();
    window._risk.trainBlock = false;
    const c = window.riskCtx(); if (c.role === 'master' || !c.leaderId) return;
    try { const s = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_ctx', c.leaderId)); if (s.exists() && s.data().trainBlock === true) window._risk.trainBlock = true; } catch (e) { console.warn('trainBlock', e); }
};
const _riskOpenSettingsPrev13 = window.riskOpenSettings;
window.riskOpenSettings = async () => {
    await _riskOpenSettingsPrev13();
    const warn = document.getElementById('riskSet_warn');
    if (warn && !document.getElementById('riskSet_block')) warn.parentElement.insertAdjacentHTML('afterend', '<label class="flex items-start gap-2 text-slate-300 text-xs font-black mb-4"><input id="riskSet_block" type="checkbox" class="mt-1"> Block permit requests when workers lack valid training (workers must be picked from the team) - منع طلب التصريح عند نقص تدريب المنفذين (يلزم اختيارهم من الفريق)</label>');
    const b = document.getElementById('riskSet_block'); if (b) b.checked = window._risk.trainBlock === true;
};
window.riskSaveSettings = async () => {
    const c = window.riskCtx(), jur = document.getElementById('riskSet_jur')?.value || 'jo';
    if (!window.RISK_JUR_LABEL[jur]) return;
    if (c.role === 'master') { window._risk.jurisdiction = jur; window.showNotif('✅ Reference changed for this manager session only - تم تغيير المرجعية لجلسة المدير الحالية فقط', 'success'); window.riskCloseSettings(); return; }
    if (c.role !== 'owner') return;
    const h = Number(document.getElementById('riskSet_hours')?.value), good = Number(document.getElementById('riskSet_good')?.value) || 90, warn = Number(document.getElementById('riskSet_warn')?.value) || 75, block = document.getElementById('riskSet_block')?.checked === true;
    if (!h || h < 1 || h > 168) return window.showNotif('Duration must be between 1 and 168 hours - المدة بين ساعة و168 ساعة', 'error');
    if (!(warn >= 1 && warn < good && good <= 100)) return window.showNotif('Thresholds: improvement must be lower than compliant (max 100) - حد التحسين أقل من حد المطابقة (الأقصى 100)', 'error');
    const keys = Array.from(new Set([c.leaderId].concat(window._myScopeKeys || []))).filter(Boolean).slice(0, 400);
    try {
        const batch = writeBatch(db);
        keys.forEach(k => batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'risk_ctx', k), { validityHours: h, jurisdiction: jur, auditGood: good, auditWarn: warn, trainBlock: block, updatedAt: Date.now() }, { merge: true }));
        await batch.commit();
        Object.assign(window._risk, { validityHours: h, jurisdiction: jur, auditGood: good, auditWarn: warn, trainBlock: block });
        window.showNotif('✅ Settings saved for ' + keys.length + ' company leaders - حُفظت الإعدادات لقادة الشركة', 'success');
        window.riskCloseSettings(); if (window._risk.tab === 'audit') window.riskAuRender();
    } catch (e) { console.error('risk settings', e); window.showNotif('Could not save, check permissions - تعذر الحفظ، تحقق من الصلاحيات', 'error'); }
};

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



// ===== تصدير سجل البلاغات PDF =====
window.exportReportsPDF = () => {
    const reports = window.allReports || [];
    if (reports.length === 0) return window.showNotif("لا توجد بلاغات للتصدير", "error");

    const now = new Date();
    const dateStr = now.toLocaleDateString('ar-SA', { year: 'numeric', month: 'long', day: 'numeric' });
    const timeStr = now.toLocaleTimeString('ar-SA');
    const high = reports.filter(r => r.priority === 'high').length;
    const normal = reports.filter(r => r.priority === 'normal').length;

    const rows = reports.map((r, i) => `
        <tr style="background:${i % 2 === 0 ? '#0a0f1d' : '#050810'}">
            <td style="padding:10px;border:1px solid #1e293b;color:#94a3b8;font-size:11px;text-align:center">${i + 1}</td>
            <td style="padding:10px;border:1px solid #1e293b;color:#fff;font-weight:900">${esc(r.materialName || '--')} / UN ${esc(r.un || '--')}</td>
            <td style="padding:10px;border:1px solid #1e293b;color:#94a3b8">${esc(r.memberName || '--')}</td>
            <td style="padding:10px;border:1px solid #1e293b;text-align:center">
                <span style="background:${r.priority === 'high' ? '#991b1b' : '#14532d'};color:${r.priority === 'high' ? '#fca5a5' : '#86efac'};padding:3px 10px;border-radius:999px;font-size:10px;font-weight:900">
                    ${r.priority === 'high' ? '⚠️ عاجل' : '✅ عادي'}
                </span>
            </td>
            <td style="padding:10px;border:1px solid #1e293b;color:#94a3b8;font-size:10px">
                ${r.coords ? `${r.coords.lat.toFixed(4)}° / ${r.coords.lng.toFixed(4)}°` : 'غير متاح'}
            </td>
            <td style="padding:10px;border:1px solid #1e293b;color:#64748b;font-size:10px">
                ${new Date(r.timestamp).toLocaleString('ar-SA')}
            </td>
        </tr>
    `).join('');

    const html = `
        <!DOCTYPE html>
        <html dir="rtl">
        <head>
            <meta charset="UTF-8">
            <style>
                * { font-family: 'Segoe UI', Arial, sans-serif; margin: 0; padding: 0; box-sizing: border-box; }
                body { background: #020205; color: #fff; padding: 40px; }
                .header { text-align: center; margin-bottom: 40px; border-bottom: 3px solid #6366f1; padding-bottom: 30px; }
                .logo { font-size: 48px; margin-bottom: 10px; }
                h1 { font-size: 28px; font-weight: 900; letter-spacing: 4px; color: #6366f1; text-transform: uppercase; }
                h2 { font-size: 14px; color: #475569; margin-top: 6px; letter-spacing: 2px; }
                .meta { color: #64748b; font-size: 12px; margin-top: 8px; }
                .stats { display: flex; gap: 20px; justify-content: center; margin: 30px 0; }
                .stat { background: #0f172a; border: 1px solid #1e293b; border-radius: 16px; padding: 16px 30px; text-align: center; }
                .stat-num { font-size: 32px; font-weight: 900; }
                .stat-lbl { font-size: 11px; color: #64748b; margin-top: 4px; text-transform: uppercase; letter-spacing: 1px; }
                table { width: 100%; border-collapse: collapse; margin-top: 20px; }
                thead tr { background: #1e1b4b; }
                thead th { padding: 14px 10px; color: #818cf8; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; border: 1px solid #312e81; }
                .footer { text-align: center; margin-top: 40px; color: #334155; font-size: 11px; border-top: 1px solid #1e293b; padding-top: 20px; }


/* أنيميشن الانتقال بين النوافذ */
.app-window {
    animation: fadeSlideIn 0.3s ease forwards;
}
@keyframes fadeSlideIn {
    from { opacity: 0; transform: translateY(12px); }
    to   { opacity: 1; transform: translateY(0); }
}
.app-window.hidden {
    animation: none;
}

/* الشريط العلوي */
#mainNav {
    top: var(--safe-top);
    height: calc(4rem + var(--safe-top));
    padding-top: var(--safe-top);
    background:
        linear-gradient(90deg, rgba(220,38,38,0.08) 0%, transparent 30%),
        linear-gradient(270deg, rgba(37,99,235,0.06) 0%, transparent 30%),
        rgba(10, 15, 30, 0.85);
    -webkit-backdrop-filter: blur(24px);
    backdrop-filter: blur(24px);
    border-bottom: 1px solid rgba(255,255,255,0.07);
}


/* شريط علوي ذهبي للمدير */
body[data-role="master"] #mainNav {
    background:
        linear-gradient(90deg, rgba(245,158,11,0.12) 0%, transparent 30%),
        linear-gradient(270deg, rgba(220,38,38,0.08) 0%, transparent 30%),
        rgba(15, 12, 5, 0.88);
    border-bottom-color: rgba(245,158,11,0.15);
}

/* شريط علوي أخضر للقائد */
body[data-role="leader"] #mainNav {
    background:
        linear-gradient(90deg, rgba(16,185,129,0.12) 0%, transparent 30%),
        linear-gradient(270deg, rgba(6,182,212,0.08) 0%, transparent 30%),
        rgba(5, 15, 8, 0.88);
    border-bottom-color: rgba(16,185,129,0.15);
}

/* شريط علوي سيان للعضو */
body[data-role="member"] #mainNav {
    background:
        linear-gradient(90deg, rgba(6,182,212,0.12) 0%, transparent 30%),
        linear-gradient(270deg, rgba(37,99,235,0.08) 0%, transparent 30%),
        rgba(5, 10, 20, 0.88);
    border-bottom-color: rgba(6,182,212,0.15);
}


#leaderFilterSelect option {
    background: #1e1b3a;
    color: white;
    font-weight: bold;
    padding: 8px;
}
#leaderFilterSelect {
    background: #1e1b3a;
}

            </style>
        </head>
        <body>
            <div class="header">
                <div class="logo">🛡️</div>
                <h1>ERG SYSTEM</h1>
                <h2>سجل البلاغات الميدانية — Field Reports Log</h2>
                <div class="meta">${dateStr} — ${timeStr}</div>
            </div>
            <div class="stats">
                <div class="stat">
                    <div class="stat-num" style="color:#f87171">${high}</div>
                    <div class="stat-lbl">بلاغات عاجلة</div>
                </div>
                <div class="stat">
                    <div class="stat-num" style="color:#4ade80">${normal}</div>
                    <div class="stat-lbl">بلاغات عادية</div>
                </div>
                <div class="stat">
                    <div class="stat-num" style="color:#818cf8">${reports.length}</div>
                    <div class="stat-lbl">إجمالي البلاغات</div>
                </div>
            </div>
            <table>
                <thead>
                    <tr>
                        <th>#</th>
                        <th>المادة / UN</th>
                        <th>العضو</th>
                        <th>الأولوية</th>
                        <th>الإحداثيات</th>
                        <th>التوقيت</th>
                    </tr>
                </thead>
                <tbody>${rows}</tbody>
            </table>
            <div class="footer">
                ERG SYSTEM — Emergency Response System — تقرير سري للاستخدام الرسمي فقط
            </div>
        </body>
        </html>
    `;

    const opt = {
        margin: 10,
        filename: `ERG_REPORTS_${Date.now()}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, backgroundColor: '#020205' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' }
    };

    html2pdf().set(opt).from(html).save()
        .then(() => window.showNotif("✅ تم تصدير سجل البلاغات PDF", "success"))
        .catch(() => window.showNotif("فشل في التصدير", "error"));
};




// ===== مشاركة بلاغ عبر واتساب =====
window.shareReportWhatsApp = (index) => {
    const r = window.allReports[index];
    if (!r) return;

    const date = new Date(r.timestamp).toLocaleString('ar-SA');
    const coords = r.coords 
        ? `https://maps.google.com/?q=${r.coords.lat},${r.coords.lng}` 
        : 'غير متاح';
    const priority = r.priority === 'high' ? '🔴 عاجل' : '🟢 عادي';

    const msg = `
🚨 *بلاغ ميداني — ERG SYSTEM*
━━━━━━━━━━━━━━━━
🧪 *المادة:* ${r.materialName || '--'} (UN ${r.un || '--'})
👤 *المصدر:* ${r.memberName || 'غير معروف'}
${priority}
📍 *الموقع:* ${coords}
${r.notes ? `📝 *ملاحظات:* ${r.notes}` : ''}
🕐 *التوقيت:* ${date}
━━━━━━━━━━━━━━━━
    `.trim();

    const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
};



// ===== إشعارات الطوارئ للقائد =====
window.listenLeaderEmergencies = async (subKey) => {
    const _evKeys = (window.isCompanyOwner === true && window.getMyScopeKeys) ? ((await window.getMyScopeKeys()) || [subKey]).slice(0, 30) : [subKey];
    try {
      _evKeys.forEach(_k => {
        const q = query(
            collection(db, 'artifacts', appId, 'public', 'data', 'reports'),
            where('type', '==', 'emergency'),
            where('parentKey', '==', _k),
            where('status', '==', 'new')
        );
        onSnapshot(q, snap => {
            snap.docChanges().forEach(change => {
                if (change.type === 'added') {
                    const d = change.doc.data();
                    const age = Date.now() - (d.startedAt || d.timestamp || 0);
                    if (d.memberKey && d.memberKey === window.activeKey) return;   // لا تُنبّه صاحب البلاغ نفسه
                    if (age < 30000) { // فقط البلاغات الجديدة خلال 30 ثانية
                if (d.priority !== 'high') window.showNotif(`📡 بلاغ ميداني من ${d.memberName} — ${d.materialName || d.material || ''}`, "error");
 
                        // إضافة شارة على زر البلاغات
                        const badge = document.getElementById('emergencyBadge');
                        if (badge) { badge.classList.remove('hidden'); }
                    }
                }
            });
        });
      });
    } catch(e) { console.warn('Emergency listener failed:', e); }
};


window.openReportOnMap = (index) => {
    const r = (window.allReports || [])[index];
    if (!r?.coords) { window.showNotif("لا يوجد موقع لهذا البلاغ", "error"); return; }
    window.openWin('winMap');
    setTimeout(() => {
        if (window.map) {
            window.map.setView([r.coords.lat, r.coords.lng], 15);
            window.showNotif(`📍 تم تحديد موقع: ${r.materialName}`, "success");
        }
    }, 500);
};



// ===== هياكل التحميل الموحّدة =====
window.renderSkeletonCards = (containerId, count = 4) => {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = Array.from({ length: count }).map(() => `<div class="skeleton-card"></div>`).join('');
};
window.renderEmptyState = (containerId, icon, text) => {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = `<div class="empty-state-box"><span class="es-icon">${icon}</span><p class="es-text">${text}</p></div>`;
};

// ===== فلترة البلاغات =====
window.filterReports = () => {
    const search = document.getElementById('repSearchInput')?.value.trim().toLowerCase() || '';
    const priority = document.getElementById('repPriorityFilter')?.value || 'all';
    const feed = document.getElementById('reportFeedCont');
    if (!feed) return;

    const filtered = (window.allReports || []).filter(r => {
        const matchSearch = !search ||
            (r.materialName || '').toLowerCase().includes(search) ||
            (r.memberName || '').toLowerCase().includes(search);
        const matchPriority = priority === 'all' || r.priority === priority;
        return matchSearch && matchPriority;
    });

    const high = (window.allReports || []).filter(r => r.priority === 'high').length;
    const normal = (window.allReports || []).filter(r => r.priority === 'normal').length;
    const el = (id) => document.getElementById(id);
    if (el('rep_countHigh')) el('rep_countHigh').textContent = high;
    if (el('rep_countNormal')) el('rep_countNormal').textContent = normal;
    if (el('rep_countAll')) el('rep_countAll').textContent = (window.allReports || []).length;

    if (filtered.length === 0) {
        window.renderEmptyState('reportFeedCont', '📭', 'لا توجد بلاغات حاليًا');
        return;
    }

    feed.innerHTML = filtered.map((r, i) => `
        <div class="rounded-2xl p-4 text-right transition-all" style="background:rgba(255,255,255,0.02); border:1px solid ${r.priority === 'high' ? 'rgba(220,38,38,0.3)' : 'rgba(16,185,129,0.2)'}; border-right:3px solid ${r.priority === 'high' ? '#dc2626' : '#10b981'};">
            <div class="flex items-start justify-between gap-3">
                <div class="flex gap-2 shrink-0">
                    <button onclick="window.shareReportWhatsApp(${i})"
                        class="px-3 py-2 rounded-xl text-[10px] font-black text-emerald-400 transition-all"
                        style="background:rgba(16,185,129,0.1); border:1px solid rgba(16,185,129,0.25);">📤</button>
                    <button onclick="window.openReportOnMap(${i})"
                        class="px-3 py-2 rounded-xl text-[10px] font-black text-cyan-400 transition-all"
                        style="background:rgba(6,182,212,0.1); border:1px solid rgba(6,182,212,0.25);">📍</button>
                </div>
                <div class="flex-1">
                    <div class="flex items-center justify-end gap-2 mb-2">
                        <span class="text-[10px] font-black px-2 py-0.5 rounded-full" style="${r.priority === 'high' ? 'background:rgba(220,38,38,0.15); color:#f87171;' : 'background:rgba(16,185,129,0.15); color:#34d399;'}">${r.priority === 'high' ? '⚠️ عاجل' : '✅ عادي'}</span>
                        <p class="text-white font-black text-sm">${esc(r.materialName || '--')} <span class="text-slate-500 font-mono">UN ${esc(r.un || '--')}</span></p>
                    </div>
                    <div class="grid grid-cols-2 gap-2">
                        <div class="rounded-xl p-2" style="background:rgba(0,0,0,0.3);">
                            <p class="text-[9px] text-slate-500 uppercase font-black">العضو</p>
                            <p class="text-slate-300 text-xs font-bold">👤 ${esc(r.memberName || 'غير معروف')}</p>
                        </div>
                        <div class="rounded-xl p-2" style="background:rgba(0,0,0,0.3);">
                            <p class="text-[9px] text-slate-500 uppercase font-black">الموقع</p>
                            <p class="text-cyan-400 text-xs font-mono">${r.coords ? r.coords.lat.toFixed(3) + '° / ' + r.coords.lng.toFixed(3) + '°' : '—'}</p>
                        </div>
                    </div>
                    ${r.notes ? `<p class="text-slate-500 text-xs mt-2 italic">📝 ${esc(r.notes)}</p>` : ''}
                    <p class="text-slate-700 text-[10px] mt-2 text-left">${new Date(r.timestamp).toLocaleString('ar-SA')}</p>
                </div>
            </div>
        </div>
    `).join('');

};





// دالة رسم الأرشيف الرقمي للمدير (أضفها في أي مكان)
window.renderArchive = () => {
    const arch = document.getElementById('archiveLog');
    if(!arch) return;
    
    if (window.allReports.length === 0) {
        window.renderEmptyState('archiveLog', '🗄️', 'لا توجد سجلات مؤرشفة بعد');
        return;
    }

    arch.innerHTML = window.allReports.map(r => `
        <div class="p-5 bg-white/5 border-r-4 ${r.priority === 'high' ? 'border-rose-500' : 'border-indigo-500'} rounded-2xl mb-4 hover:bg-white/10 transition-all">
            <div class="flex justify-between items-center mb-2">
                <span class="text-lg font-black ${r.priority === 'high' ? 'text-rose-400' : 'text-indigo-400'}">
                    ${esc(r.materialName)} (UN ${esc(r.un)})
                </span>
                <span class="text-xs text-slate-400 bg-black/50 px-3 py-1 rounded-full">
                    ${new Date(r.timestamp).toLocaleString('ar-SA')}
                </span>
            </div>
            <div class="text-sm font-bold text-slate-300">
                👤 أبلغ عنه: <span class="text-white">${esc(r.memberName)}</span> | 
                📡 الموقع: ${r.coords ? r.coords.lat.toFixed(4) + ' / ' + r.coords.lng.toFixed(4) : 'غير متوفر'}
            </div>
        </div>
    `).join('');
};





// ======================================================
// ⚗️ تطبيق توافق التخزين (CAMEO) — بياناته في السحابة
// المسار: artifacts/{appId}/public/data/cameo_data
// الوثائق: meta (المجموعات والترجمة والعدّادات) + أجزاء c_N و u_N و p_N
// ======================================================
const _cmDoc = (id) => doc(db, 'artifacts', appId, 'public', 'data', 'cameo_data', id);
const _cmCol = () => collection(db, 'artifacts', appId, 'public', 'data', 'cameo_data');
const _cmEl  = (id) => document.getElementById(id);

// <<PARSE_START>>
// تقسيم مصفوفة إلى أجزاء لا يتجاوز نص كل جزء الحد المحدد (حد Firestore للوثيقة 1MiB)
const cmChunk = (items, limit) => {
    const parts = []; let cur = [], len = 2;
    for (const it of items) {
        const s = JSON.stringify(it);
        if (len + s.length + 1 > limit && cur.length) { parts.push(cur); cur = []; len = 2; }
        cur.push(it); len += s.length + 1;
    }
    if (cur.length) parts.push(cur);
    return parts;
};

// استخراج ثابت (const NAME={...}) من نص ملف أداة الكاميو دون تنفيذ أي كود
const cmGrab = (text, name) => {
    const k = 'const ' + name + '=';
    const i = text.indexOf(k);
    if (i < 0) return null;
    const st = i + k.length, open = text[st];
    if (open !== '{' && open !== '[') return null;
    const close = open === '{' ? '}' : ']';
    let depth = 0, inStr = false, esc = false;
    for (let j = st; j < text.length; j++) {
        const ch = text[j];
        if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
        if (ch === '"') inStr = true;
        else if (ch === open) depth++;
        else if (ch === close && --depth === 0) return JSON.parse(text.slice(st, j + 1));
    }
    return null;
};

// يقبل: JSON بصيغة {"cameo":{...}} أو {g,c,u,p,...} أو ملف أداة الكاميو (HTML)
window.cameoParseText = (text) => {
    const t = String(text).replace(/^\uFEFF/, '').trim();
    let o;
    if (t[0] === '{') {
        const j = JSON.parse(t);
        o = j.cameo || j;
    } else {
        const D = cmGrab(t, 'D');
        if (!D) throw new Error('لم أجد بيانات CAMEO داخل الملف');
        o = { g: D.g, c: D.c, u: D.u, p: D.p, ar_g: cmGrab(t, 'AR_G') || {}, ar_gas: cmGrab(t, 'AR_GAS') || {}, ar_n: cmGrab(t, 'AR_N') || {} };
    }
    if (!o || !Array.isArray(o.c) || !Array.isArray(o.u) || !o.p || typeof o.p !== 'object' || !o.g || typeof o.g !== 'object')
        throw new Error('بنية البيانات غير صالحة (المطلوب: g و c و u و p)');
    if (o.c.length < 10 || o.u.length < 10 || Object.keys(o.p).length < 10)
        throw new Error('البيانات ناقصة أو صغيرة جداً');
    return {
        g: o.g, c: o.c, u: o.u, p: o.p,
        ar_g: o.ar_g || {}, ar_gas: o.ar_gas || {}, ar_n: o.ar_n || {},
        src: o.src || 'CAMEO Chemicals 3.1.0 (NOAA/EPA)', date: o.date || '2024-05-16'
    };
};
// <<PARSE_END>>

// ---------- تخزين محلي (IndexedDB) لتجنب إعادة التحميل ----------
const cmIdb = (mode, key, val) => new Promise((res) => {
    try {
        const rq = indexedDB.open('erg_cameo', 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
        rq.onerror = () => res(null);
        rq.onsuccess = () => {
            try {
                const tx = rq.result.transaction('kv', mode === 'get' ? 'readonly' : 'readwrite');
                const os = tx.objectStore('kv');
                const r = mode === 'get' ? os.get(key) : os.put(val, key);
                r.onsuccess = () => res(mode === 'get' ? r.result : true);
                r.onerror = () => res(null);
            } catch (e) { res(null); }
        };
    } catch (e) { res(null); }
});

// ================= واجهة الرفع (للمدير) =================
window._cameoPending = null;

window.cameoSwitchTab = (n) => {
    [1, 2].forEach(k => {
        _cmEl('cmi_pane' + k)?.classList.toggle('hidden', k !== n);
        _cmEl('cmi_tab' + k)?.setAttribute('aria-selected', k === n ? 'true' : 'false');
    });
};

window.cameoPrepare = (text, name) => {
    try {
        const o = window.cameoParseText(text);
        window._cameoPending = o;
        _cmEl('cmi_preview')?.classList.remove('hidden');
        _cmEl('cmi_pv_name').textContent = name;
        _cmEl('cmi_pv_count').textContent =
            `✅ ${o.c.length} مادة | ${o.u.length} رقم UN | ${Object.keys(o.p).length} زوج مجموعات | ${Object.keys(o.g).length} مجموعة`;
        _cmEl('cmi_upload')?.removeAttribute('disabled');
        window.showNotif('📂 تم تحليل البيانات — جاهز للرفع', 'success');
    } catch (e) {
        console.error('CAMEO parse error:', e);
        window._cameoPending = null;
        _cmEl('cmi_upload')?.setAttribute('disabled', '');
        window.showNotif('❌ ' + (e.message || 'ملف غير صالح'), 'error');
    }
};

window.cameoFileSelect = (file) => {
    if (!file) return;
    if (!/\.(json|html?)$/i.test(file.name)) { window.showNotif('⚠️ اختر ملف JSON أو ملف أداة الكاميو (HTML)', 'error'); return; }
    const r = new FileReader();
    r.onload = (e) => window.cameoPrepare(e.target.result, file.name);
    r.readAsText(file);
};

window.cameoPasteParse = () => {
    const t = (_cmEl('cmi_paste')?.value || '').trim();
    if (!t) { window.showNotif('الصق النص أولاً', 'error'); return; }
    window.cameoPrepare(t, 'نص ملصوق');
};

window.uploadCameoData = async () => {
    const o = window._cameoPending;
    if (!o) { window.showNotif('اختر ملفاً أو الصق البيانات أولاً', 'error'); return; }
    if (window.userRole !== 'master') { window.showNotif('⛔ للمدير فقط', 'error'); return; }

    const btn = _cmEl('cmi_upload'), prog = _cmEl('cmi_prog'), bar = _cmEl('cmi_bar'), txt = _cmEl('cmi_ptxt');
    prog?.classList.remove('hidden');
    btn?.setAttribute('disabled', '');

    const LIMIT = 250000; // حرف لكل جزء — آمن تحت حد 1MiB حتى مع العربية
    const mk = (k, items) => cmChunk(items, LIMIT).map((arr, i) => ({ id: k + '_' + i, k, data: { k, i, n: arr.length, json: JSON.stringify(arr) } }));
    const docs = [...mk('c', o.c), ...mk('u', o.u), ...mk('p', Object.entries(o.p))];
    const cnt = (k) => docs.filter(d => d.k === k).length;
    const meta = {
        v: 1, ver: Date.now(), src: o.src, date: o.date,
        counts: { c: o.c.length, u: o.u.length, p: Object.keys(o.p).length, g: Object.keys(o.g).length },
        parts: { c: cnt('c'), u: cnt('u'), p: cnt('p') },
        g: o.g, ar_g: o.ar_g, ar_gas: o.ar_gas, ar_n: o.ar_n
    };
    const total = docs.length + 1;
    let done = 0;
    const tick = () => { const pct = Math.round((++done / total) * 100); if (bar) bar.style.width = pct + '%'; if (txt) txt.textContent = pct + '%'; };

    try {
        for (const d of docs) { await setDoc(_cmDoc(d.id), d.data); tick(); }
        await setDoc(_cmDoc('meta'), meta); tick(); // آخر خطوة: لا تُعتمد النسخة إلا بعد اكتمال الأجزاء
        window.showNotif(`🚀 تم رفع بيانات CAMEO (${meta.counts.c} مادة في ${docs.length} جزء)`, 'success');
        window.logActivity?.('cameo_upload', `رفع بيانات CAMEO: ${meta.counts.c} مادة / ${meta.counts.p} زوج`);
        window._cameoPending = null;
        _cmEl('cmi_preview')?.classList.add('hidden');
        const f = _cmEl('cmi_file'); if (f) f.value = '';
        const ta = _cmEl('cmi_paste'); if (ta) ta.value = '';
        window.loadCameoStats();
    } catch (e) {
        console.error('CAMEO upload error:', e);
        window.showNotif('❌ فشل الرفع — تحقق من الاتصال والصلاحيات', 'error');
        btn?.removeAttribute('disabled');
    } finally {
        setTimeout(() => { prog?.classList.add('hidden'); if (bar) bar.style.width = '0%'; }, 1200);
    }
};

window.loadCameoStats = async () => {
    const set = (id, v) => { const e = _cmEl(id); if (e) e.textContent = v; };
    try {
        const s = await getDoc(_cmDoc('meta'));
        if (!s.exists()) { ['cmi_n_c', 'cmi_n_u', 'cmi_n_p'].forEach(i => set(i, '0')); set('cmi_last', 'لا توجد بيانات'); return; }
        const m = s.data();
        set('cmi_n_c', m.counts?.c ?? '--'); set('cmi_n_u', m.counts?.u ?? '--'); set('cmi_n_p', m.counts?.p ?? '--');
        set('cmi_last', m.ver ? new Date(m.ver).toLocaleString('ar') : '--');
    } catch (e) { console.error(e); ['cmi_n_c', 'cmi_n_u', 'cmi_n_p', 'cmi_last'].forEach(i => set(i, '--')); }
};

window.deleteCameoData = async () => {
    if (window.userRole !== 'master') { window.showNotif('⛔ للمدير فقط', 'error'); return; }
    if (!confirm('سيتم حذف جميع بيانات الكاميو من السحابة نهائياً. هل أنت متأكد؟')) return;
    try {
        const snap = await getDocs(_cmCol());
        let b = writeBatch(db), n = 0;
        for (const d of snap.docs) { b.delete(d.ref); if (++n % 450 === 0) { await b.commit(); b = writeBatch(db); } }
        await b.commit();
        await cmIdb('put', 'data', null);
        window._cm = { ver: null };
        window.showNotif(`🗑️ تم حذف ${n} وثيقة من بيانات الكاميو`, 'success');
        window.logActivity?.('cameo_delete', 'حذف بيانات CAMEO من السحابة');
        window.loadCameoStats();
    } catch (e) { console.error(e); window.showNotif('❌ فشل الحذف', 'error'); }
};

// ================= تطبيق الفحص (للمدير والقادة المصرّح لهم) =================
(() => {
    const $q = (s) => document.querySelector('#winCameo ' + s);
    const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const HZ = { C: 'نواتج مسببة للتآكل', E: 'نواتج قد تنفجر أو تتحسس للصدمة', F: 'نواتج قابلة للاشتعال', G: 'غازات وضغط', R1: 'تفاعل ناشر للحرارة', R2: 'نواتج غير مستقرة بالحرارة', R3: 'تفاعل شديد أو انفجاري', R4: 'بلمرة قد تشتد', T: 'نواتج سامة', UR: 'خطر محتمل غير معروف', X: 'احتمال تعرض للإشعاع' };
    const SP = { 101: 'شديد الاشتعال', 102: 'متفجر', 103: 'قابل للبلمرة', 104: 'مؤكسد قوي', 105: 'مختزل قوي', 106: 'نشاط حفزي معروف', 107: 'يتفاعل مع الماء', 108: 'يتفاعل مع الهواء', 109: 'يشتعل تلقائياً', 110: 'يتحلل بالحرارة (دون 120°م)', 111: 'يكوّن بيروكسيدات', 400: 'مادة مشعة' };
    const VT = ['متوافق حسب CAMEO: لا توجد مخاطر تفاعل معروفة بين المجموعتين', 'احذر: توجد مخاطر تفاعل محتملة، افصلهما وراجع التفاصيل', 'غير متوافق: لا يجوز تخزينهما معاً', 'غير محدد: لا توجد بيانات مجموعات لإحدى المادتين'];
    const VC = ['cm-ok', 'cm-warn', 'cm-bad', 'cm-unk'];
    const CL = ['متوافق', 'حذر', 'غير متوافق'], CC = ['cm-ok', 'cm-warn', 'cm-bad'];

    let G = {}, PAIRS = {}, AR_G = {}, AR_GAS = {}, AR_N = {}, chems = [], unMap = {}, index = [];
    let P1 = null, P2 = null, W = [], sel = null, wired = false;
    window._cm = window._cm || { ver: null };

    const gn = (id) => esc(AR_G[id] || G[id]);

    function toItem(e) {
        if (e.t == 'gr') return { label: 'مجموعة: ' + (AR_G[e.id] || G[e.id]), g: new Set([e.id]), sp: new Set(), note: '', link: e.id };
        const cs = e.t == 'un' ? (unMap[e.u] || []) : [e.c], g = new Set(), sp = new Set();
        cs.forEach(c => { c.g.forEach(x => g.add(x)); c.s.forEach(x => sp.add(x)); });
        let note = '';
        if (e.t == 'un') {
            if (!cs.length) note = 'لا توجد مادة مرتبطة بهذا الرقم في قاعدة CAMEO، لا يمكن الحكم.';
            else if (cs.length > 1) note = 'يضم هذا الرقم ' + cs.length + ' مواد، دُمجت مجموعاتها كلها (أسوأ حالة): ' + cs.slice(0, 6).map(c => c.n).join('، ') + (cs.length > 6 ? '...' : '') + (cs.length > 8 ? ' — النتيجة واسعة جداً، اختر مادة محددة للدقة.' : '');
        }
        return { label: e.label, g, sp, note, n: cs.length };
    }

    function search(q) {
        q = q.trim().toLowerCase().replace(/^un\s*/, '');
        if (q.length < 2 && !/^\d/.test(q)) return [];
        const num = /^\d+$/.test(q); let out = [];
        for (const e of index) {
            if (num && e.t == 'un' && e.u.toString().startsWith(q)) { out.push([0, e]); }
            else if (!num || e.t != 'un') { const i = e.s.indexOf(q); if (i >= 0) out.push([i == 0 ? 1 : 2, e]); }
            if (out.length > 400) break;
        }
        out.sort((a, b) => a[0] - b[0] || a[1].label.length - b[1].label.length);
        return out.slice(0, 12).map(x => x[1]);
    }

    function combo(host, ph, pick) {
        host.innerHTML = '<input placeholder="' + ph + '" autocomplete="off"><div class="cm-sug" hidden></div>';
        const inp = host.firstChild, box = host.lastChild; let list = [], cur = -1;
        const close = () => { box.hidden = true; cur = -1; };
        const choose = (e) => { pick(toItem(e)); inp.value = ''; close(); };
        inp.oninput = () => { list = search(inp.value); box.innerHTML = list.map((e, i) => '<div data-i="' + i + '">' + esc(e.label) + '</div>').join(''); box.hidden = !list.length; };
        box.onmousedown = (ev) => { const d = ev.target.closest('[data-i]'); if (d) choose(list[+d.dataset.i]); };
        inp.onkeydown = (ev) => {
            const k = ev.key;
            if (k == 'ArrowDown' || k == 'ArrowUp') { cur = Math.max(0, Math.min(list.length - 1, cur + (k == 'ArrowDown' ? 1 : -1))); [...box.children].forEach((d, i) => d.classList.toggle('on', i == cur)); ev.preventDefault(); }
            else if (k == 'Enter' && list.length) { choose(list[Math.max(0, cur)]); }
            else if (k == 'Escape') close();
        };
        inp.onblur = () => setTimeout(close, 150);
    }

    function cmp(A, B) {
        const r = [];
        for (const a of A.g) for (const b of B.g) {
            const k = a <= b ? a + '-' + b : b + '-' + a, x = PAIRS[k];
            if (x) r.push({ a, b, c: x[0], h: x[1] || [], gas: x[2] || '', doc: x[3] || '' });
        }
        return r.sort((x, y) => y.c - x.c);
    }
    function verdict(A, B, rows) { const w = rows.length ? rows[0].c : -1; if (w > 0) return w; if (!A.g.size || !B.g.size) return 3; return 0; }

    function card(it) {
        if (!it) return '';
        return '<div class="cm-item"><b>' + esc(it.label) + '</b>' + (it.note ? '<div class="cm-note">' + esc(it.note) + '</div>' : '') +
            '<div>' + [...it.g].map(g => '<span class="cm-chip">' + gn(g) + '</span>').join('') +
            [...it.sp].filter(s => SP[s]).map(s => '<span class="cm-chip cm-sp">' + SP[s] + '</span>').join('') +
            (!it.g.size ? '<span class="cm-note">لا مجموعات تفاعلية مسجلة</span>' : '') + '</div></div>';
    }

    function rowsHtml(rows, all) {
        const r = all ? rows : rows.filter(x => x.c > 0);
        if (!r.length) return '<p class="cm-hint">لا توجد أزواج مجموعات خطرة.</p>';
        return r.map(x => '<details' + (x.c == 2 ? ' open' : '') + '><summary><span class="cm-badge ' + CC[x.c] + '">' + CL[x.c] + '</span> <span class="cm-pr">' + gn(x.a) + ' ⟷ ' + gn(x.b) + '</span></summary><div>' +
            x.h.map(h => '<span class="cm-chip cm-h">' + (HZ[h] || esc(h)) + '</span>').join('') +
            (x.gas ? '<div class="cm-hint cm-pr">الغازات الناتجة: ' + esc(x.gas.split('|').map(g => AR_GAS[g] || g).join('، ')) + '</div>' : '') +
            (x.doc ? '<div class="cm-dx"><div class="cm-ar cm-hint">اضغط لعرض الشرح العلمي مترجماً.</div><details class="cm-o"><summary>عرض النص الأصلي (إنجليزي)</summary><div class="cm-doc">' + esc(x.doc) + '</div></details></div>' : '') +
            '</div></details>').join('');
    }

    function sp2(A, B) {
        const s = [...new Set([...A.sp, ...B.sp])].filter(x => SP[x]);
        return s.length ? '<div class="cm-card"><b>خصائص خاصة تستدعي مراجعة SDS:</b> ' + s.map(x => '<span class="cm-chip cm-sp">' + SP[x] + '</span>').join('') + '</div>' : '';
    }

    function rPair() {
        const out = $q('#cm_rp');
        if (!P1 || !P2) { out.innerHTML = card(P1) + card(P2) + '<p class="cm-hint">اختر المادة ' + (P1 ? 'الثانية' : 'الأولى') + ' لعرض النتيجة.</p>'; return; }
        const rows = cmp(P1, P2), v = verdict(P1, P2, rows);
        out.innerHTML = '<div class="cm-verdict ' + VC[v] + '">' + VT[v] + '</div>' + card(P1) + card(P2) + sp2(P1, P2) + '<div class="cm-card"><b>تفاصيل أزواج المجموعات</b>' + rowsHtml(rows) + '</div>';
    }

    function rWare() {
        $q('#cm_wl').innerHTML = W.map((it, i) => '<div class="cm-item"><button class="cm-x" data-r="' + i + '" aria-label="حذف">✕</button> <b>' + esc(it.label) + '</b>' + (it.g.size ? '' : ' <span class="cm-note">بلا مجموعات</span>') + '</div>').join('');
        if (W.length < 2) { $q('#cm_rw').innerHTML = '<p class="cm-hint">أضف مادتين على الأقل.</p>'; return; }
        let bad = 0, warn = 0, unk = 0, h = '<div class="cm-card cm-wrap"><table class="cm-mx"><tr><th></th>' + W.map((_, i) => '<th>' + (i + 1) + '</th>').join('') + '</tr>';
        W.forEach((a, i) => {
            h += '<tr><th title="' + esc(a.label) + '">' + (i + 1) + '. ' + esc(a.label.slice(0, 26)) + '</th>';
            W.forEach((b, j) => {
                if (i == j) { h += '<td>–</td>'; return; }
                const v = verdict(a, b, cmp(a, b));
                if (i < j) { v == 2 ? bad++ : v == 1 ? warn++ : v == 3 ? unk++ : 0; }
                h += '<td class="' + VC[v] + '" data-p="' + i + ',' + j + '">' + ['✓', '!', '✕', '؟'][v] + '</td>';
            });
            h += '</tr>';
        });
        $q('#cm_rw').innerHTML = '<div class="cm-verdict ' + (bad ? 'cm-bad' : warn ? 'cm-warn' : unk ? 'cm-unk' : 'cm-ok') + '">' +
            (bad ? bad + ' زوج غير متوافق' : warn ? warn + ' زوج يحتاج حذراً' : unk ? 'بيانات ناقصة' : 'لا تعارض معروف') + (bad && warn ? '، و' + warn + ' بحذر' : '') + '</div>' +
            h + '</table></div><div id="cm_wd"></div><button type="button" class="cm-pb" onclick="window.print()">طباعة</button>';
        if (sel) showW(...sel);
    }
    function showW(i, j) {
        sel = [i, j]; const a = W[i], b = W[j], rows = cmp(a, b);
        const wd = $q('#cm_wd'); if (!wd) return;
        wd.innerHTML = '<div class="cm-card"><b>' + esc(a.label) + ' ⟷ ' + esc(b.label) + '</b>' + rowsHtml(rows) + sp2(a, b) + '</div>';
    }

    // ---------- الترجمة التلقائية للشرح العلمي (Translator API في Edge) ----------
    const TR = { t: null, q: Promise.resolve() };
    async function getTr() {
        if (TR.t) return TR.t;
        if (!('Translator' in self)) throw 0;
        const o = { sourceLanguage: 'en', targetLanguage: 'ar' };
        const a = await Promise.race([Translator.availability(o), new Promise(r => setTimeout(() => r('unavailable'), 8000))]);
        if (a === 'unavailable') throw 0;
        if (a !== 'available') document.querySelectorAll('#winCameo .cm-dx .cm-ar').forEach(x => x.textContent = 'جارٍ تحميل نموذج الترجمة لأول مرة (يلزم الإنترنت)، وقد يستغرق دقائق...');
        TR.t = await Translator.create(o);
        return TR.t;
    }
    function trDoc(el) {
        if (el.dataset.done) return; el.dataset.done = 1;
        const out = el.querySelector('.cm-ar'); out.textContent = 'جارٍ الترجمة إلى العربية...';
        TR.q = TR.q.then(async () => {
            try {
                const t = await getTr(), ps = el.querySelector('.cm-doc').textContent.split('\n').filter(s => s.trim());
                let h = '', n = 0;
                for (const p of ps) {
                    const i = p.lastIndexOf(' ('), tl = i > 0 ? p.slice(i) : '', ref = /\d{4}/.test(tl) && /\)\.?\s*$/.test(tl) ? tl : '', main = ref ? p.slice(0, i) : p;
                    h += '<p>' + esc(await t.translate(main)) + (ref ? ' <span class="cm-ref">' + esc(ref.trim()) + '</span>' : '') + '</p>';
                    out.className = 'cm-ar'; out.innerHTML = h + '<div class="cm-hint">جارٍ ترجمة الباقي... (' + (++n) + ' من ' + ps.length + ')</div>';
                }
                out.innerHTML = h + '<div class="cm-hint">ترجمة آلية فورية على جهازك، وللتحقق افتح النص الأصلي أدناه.</div>';
            } catch (e) {
                console.log('خطأ الترجمة:', e);
                out.className = 'cm-ar cm-note'; out.textContent = 'تعذرت الترجمة التلقائية في هذا المتصفح، النص الأصلي بالإنجليزية أدناه.';
                const d = el.querySelector('details.cm-o'); if (d) d.open = true;
            }
        });
    }
    function autoTr() { document.querySelectorAll('#winCameo details[open] .cm-dx:not([data-done])').forEach(trDoc); }

    // ---------- بناء الواجهة من البيانات ----------
    function wire() {
        if (wired) return; wired = true;
        const root = $q('#cm_app');
        new MutationObserver(autoTr).observe(root, { childList: true, subtree: true });
        root.addEventListener('toggle', (e) => { if (e.target.tagName == 'DETAILS' && e.target.open) autoTr(); }, true);
        $q('#cm_ware').onclick = (e) => {
            const r = e.target.closest('[data-r]'), p = e.target.closest('[data-p]');
            if (r) { W.splice(+r.dataset.r, 1); sel = null; rWare(); }
            else if (p) showW(...p.dataset.p.split(',').map(Number));
        };
        $q('#cm_tabs').querySelectorAll('button').forEach(b => b.onclick = () => {
            $q('#cm_tabs').querySelectorAll('button').forEach(x => x.setAttribute('aria-selected', x == b ? 'true' : 'false'));
            ['cm_pair', 'cm_one', 'cm_ware'].forEach(m => { $q('#' + m).hidden = m != b.dataset.m; });
        });
    }

    function build(d) {
        G = d.g; PAIRS = d.p; AR_G = d.ar_g || {}; AR_GAS = d.ar_gas || {}; AR_N = d.ar_n || {};
        chems = d.c.map(([id, n, g, s, u, cas]) => ({ id, n, g, s, u, cas }));
        unMap = {}; chems.forEach(c => c.u.forEach(u => (unMap[u] ??= []).push(c)));
        index = [];
        d.u.forEach(([u, n, syn]) => index.push({ t: 'un', u, label: 'UN ' + u + ' — ' + (AR_N[u] ? AR_N[u] + ' — ' : '') + n, s: (u + ' ' + syn + ' ' + (AR_N[u] || '')).toLowerCase() }));
        chems.forEach(c => index.push({ t: 'ch', c, label: c.n + (c.cas ? ' (' + c.cas + ')' : ''), s: (c.n + ' ' + c.cas).toLowerCase() }));
        Object.entries(G).forEach(([id, n]) => index.push({ t: 'gr', id: +id, label: 'مجموعة: ' + (AR_G[id] || n), s: (n + ' ' + (AR_G[id] || '')).toLowerCase() }));
        P1 = P2 = null; W = []; sel = null;
        wire();

        combo($q('#cm_a1'), 'مثال: 1090 أو Acetone', i => { P1 = i; rPair(); });
        combo($q('#cm_a2'), 'مثال: 1789 أو hydrochloric', i => { P2 = i; rPair(); });
        combo($q('#cm_b1'), 'رقم UN أو مادة أو مجموعة', window._cmPickOne = it => {
            const res = Object.keys(G).map(Number).map(id => { const rows = cmp(it, { g: new Set([id]) }); return { id, rows, c: rows.length ? rows[0].c : 0 }; });
            const sec = (c, t, open) => {
                const l = res.filter(x => x.c == c);
                return '<details' + (open ? ' open' : '') + '><summary><span class="cm-badge ' + CC[c] + '">' + t + '</span> ' + l.length + ' مجموعة</summary><div>' +
                    l.map(x => c ? '<details><summary class="cm-pr">' + gn(x.id) + '</summary><div>' + rowsHtml(x.rows) + '</div></details>' : '<div class="cm-pr">' + gn(x.id) + '</div>').join('') + '</div></details>';
            };
            $q('#cm_ro').innerHTML = card(it) + sp2(it, { sp: new Set() }) + '<div class="cm-card">' +
                (it.g.size ? sec(2, 'لا تُخزَّن معها', 1) + sec(1, 'بحذر وبفصل', 0) + sec(0, 'لا تعارض معروف', 0) : '<p class="cm-note">لا توجد مجموعات تفاعلية لهذه المادة، لا يمكن الحكم.</p>') + '</div>';
        });
        combo($q('#cm_c1'), 'أضف رقم UN أو مادة', it => { if (W.length < 25) { W.push(it); rWare(); } });

        $q('#cm_rp').innerHTML = ''; $q('#cm_ro').innerHTML = ''; rWare();
        $q('#cm_ft').textContent = 'المصدر: بيانات ' + (d.src || 'CAMEO Chemicals') + '، وتاريخ استيرادها ' + (d.date || '') + '. هذه الأداة إرشادية وتعتمد على التنبؤ بتفاعل المجموعات عند الخلط، ولا تغني عن ورقة بيانات السلامة (SDS) وقواعد الفصل المحلية وظروف التخزين الفعلية. المواد المعروفة بمجموعاتها فقط تُقيَّم، وغياب البيانات لا يعني التوافق.';
        window._cm.ver = d.ver;
    }

    async function fetchAll(meta) {
        const part = async (k, n) => {
            const ds = await Promise.all(Array.from({ length: n }, (_, i) => getDoc(_cmDoc(k + '_' + i))));
            return ds.flatMap(s => { if (!s.exists()) throw new Error('جزء ناقص: ' + s.id); return JSON.parse(s.data().json); });
        };
        const [c, u, pe] = await Promise.all([part('c', meta.parts.c), part('u', meta.parts.u), part('p', meta.parts.p)]);
        return { ver: meta.ver, src: meta.src, date: meta.date, g: meta.g, ar_g: meta.ar_g, ar_gas: meta.ar_gas, ar_n: meta.ar_n, c, u, p: Object.fromEntries(pe) };
    }

    // نقطة الدخول عند فتح النافذة: تحقق خفيف من الإصدار (قراءة واحدة) ثم استخدام النسخة المخزنة إن لم تتغير
    window.initCameo = async () => {
        const st = _cmEl('cm_status'), app = _cmEl('cm_app');
        const say = (h) => { st.innerHTML = h; st.classList.remove('hidden'); app.hidden = true; };
        const show = () => { st.classList.add('hidden'); app.hidden = false; };
        let meta = null;
        try {
            say('⏳ جارٍ فحص بيانات التوافق...');
            const ms = await getDoc(_cmDoc('meta'));
            if (!ms.exists()) {
                say('لا توجد بيانات كاميو في السحابة بعد.' + (window.userRole === 'master' ? ' ارفعها من «رفع البيانات ← رفع بيانات CAMEO».' : ' تواصل مع الإدارة.'));
                return;
            }
            meta = ms.data();
        } catch (e) {
            // بلا اتصال: نستخدم النسخة المخزنة محلياً إن وُجدت
            const cached = await cmIdb('get', 'data');
            if (cached) { if (window._cm.ver !== cached.ver) build(cached); show(); return; }
            console.error('Cameo meta error', e);
            say('❌ تعذّر الوصول لبيانات التوافق. تحقق من الاتصال والصلاحيات.');
            return;
        }
        try {
            if (window._cm.ver !== meta.ver) {
                let data = await cmIdb('get', 'data');
                if (!data || data.ver !== meta.ver) {
                    say('⏳ جارٍ تحميل بيانات التوافق من السحابة (مرة واحدة فقط)...');
                    data = await fetchAll(meta);
                    await cmIdb('put', 'data', data);
                }
                build(data);
            }
            show();
        } catch (e) {
            console.error('Cameo load error', e);
            say('❌ تعذّر تحميل بيانات التوافق. حاول مجدداً أو تواصل مع الإدارة.');
        }
    };

    // فتح الكاميو مباشرة على مادة برقم UN (يُستدعى من بطاقة مادة ERG)
    window.cameoOpenUN = async (un) => {
        if (!window.cameoAllowed || !window.cameoAllowed()) { window.showNotif('⛔ هذه الميزة غير مفعّلة في باقتك', 'error'); return; }
        const n = String(un).replace(/\D/g, '').replace(/^0+/, '');
        if (!n) { window.showNotif('لا يوجد رقم UN صالح لهذه المادة', 'error'); return; }
        window.openWin('winCameo');
        for (let i = 0; i < 60 && !(window._cm && window._cm.ver && index.length); i++) await new Promise(r => setTimeout(r, 250));
        const target = index.find(e => e.t === 'un' && String(e.u).replace(/^0+/, '') === n);
        if (!target) { window.showNotif('هذه المادة غير موجودة في قاعدة CAMEO (UN ' + un + ')', 'error'); return; }
        $q('#cm_tabs button[data-m="cm_one"]')?.click();
        window._cmPickOne(toItem(target));
    };
})();

// ================= الصلاحيات وربط فتح النوافذ =================
const _openWinBeforeCameo = window.openWin;
window.cameoAllowed = () => { const r = window.userRole; return r === 'master' || (r === 'leader' && (!window.myFeatures || window.myFeatures.cameo === true)); };
window.openWin = (id) => {
    const role = window.userRole;
    if (id === 'winCameo') {
        const allowed = role === 'master' || (role === 'leader' && (!window.myFeatures || window.myFeatures.cameo === true));
        if (!allowed) { window.showNotif('⛔ هذه الميزة غير مفعّلة في باقتك', 'error'); return; }
    }
    if ((id === 'winUploadHub' || id === 'winImportCameo') && role !== 'master') {
        window.showNotif('⛔ هذه الصفحة للمدير فقط', 'error'); return;
    }
    _openWinBeforeCameo(id);
    if (id === 'winCameo') setTimeout(window.initCameo, 50);
    if (id === 'winImportCameo') setTimeout(window.loadCameoStats, 300);
};






// ======================================================
// محرك رفع بيانات ERG — النظام المطور
// ======================================================

// متغير عالمي لتخزين بيانات الملف المختار
window._ergFileData = null;

// --- التبديل بين التابَيْن ---
window.switchImportTab = (tab) => {
    const pane1 = document.getElementById('impPane1');
    const pane2 = document.getElementById('impPane2');
    const pane3 = document.getElementById('impPane3');
    const btn1  = document.getElementById('impTab1');
    const btn2  = document.getElementById('impTab2');
    const btn3  = document.getElementById('impTab3');

    const panes = { 1: pane1, 2: pane2, 3: pane3 };
    const btns  = { 1: btn1, 2: btn2, 3: btn3 };

    Object.keys(panes).forEach(k => {
        if (Number(k) === tab) {
            panes[k]?.classList.remove('hidden');
            btns[k]?.classList.replace('bg-white/5', 'bg-cyan-600');
            btns[k]?.classList.replace('text-white/50', 'text-white');
        } else {
            panes[k]?.classList.add('hidden');
            btns[k]?.classList.replace('bg-cyan-600', 'bg-white/5');
            btns[k]?.classList.replace('text-white', 'text-white/50');
        }
    });
};

// --- معالجة اختيار الملف ---
window.handleERGFileSelect = (file) => {
    if (!file || !file.name.endsWith('.json')) {
        window.showNotif('⚠️ يرجى اختيار ملف JSON فقط', 'error');
        return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const parsed = JSON.parse(e.target.result);

            // دعم صيغتين: {"erg":[...]} أو [...]
            const items = Array.isArray(parsed) ? parsed
                        : (parsed.erg ? parsed.erg : null);

            if (!items || items.length === 0) {
                window.showNotif('❌ الملف لا يحتوي على بيانات ERG صالحة', 'error');
                return;
            }

            // التحقق من وجود حقل un في البيانات
            const validItems = items.filter(i => i.un || i.UN);
            if (validItems.length === 0) {
                window.showNotif('❌ لا توجد مواد بحقل UN صالح', 'error');
                return;
            }

            window._ergFileData = validItems;

            // عرض المعاينة
            const preview = document.getElementById('ergFilePreview');
            if (preview) {
                preview.classList.remove('hidden');
                document.getElementById('erg_file_name').textContent = file.name;
                document.getElementById('erg_file_count').textContent =
                    `✅ ${validItems.length} مادة صالحة | ${items.length - validItems.length} تجاهل`;
                document.getElementById('erg_sample').textContent =
                    JSON.stringify(validItems[0], null, 2).substring(0, 300) + '...';
                document.getElementById('ergDropZone')?.classList.add('hidden');
            }

            // تفعيل زر الرفع
            const btn = document.getElementById('ergUploadBtn');
            if (btn) btn.removeAttribute('disabled');

            window.showNotif(`📂 تم تحميل: ${validItems.length} مادة — جاهز للرفع`, 'success');

        } catch (err) {
            window.showNotif('❌ ملف JSON تالف أو غير صالح', 'error');
            console.error('ERG Parse Error:', err);
        }
    };
    reader.readAsText(file);
};

// --- رفع الملف المختار إلى السحابة ---
window.uploadERGFromFile = async () => {
    if (!window._ergFileData || window._ergFileData.length === 0) {
        window.showNotif('يرجى اختيار ملف أولاً', 'error');
        return;
    }

    const progressEl  = document.getElementById('ergUploadProgress');
    const progressBar = document.getElementById('ergProgressBar');
    const progressTxt = document.getElementById('ergProgressText');
    const uploadBtn   = document.getElementById('ergUploadBtn');

    if (progressEl) progressEl.classList.remove('hidden');
    if (uploadBtn)  uploadBtn.setAttribute('disabled', '');

    const data     = window._ergFileData;
    const total    = data.length;
    let   uploaded = 0;
    let   batchOps = 0;

    try {
        let batch = writeBatch(db);

        for (const item of data) {
            const unKey = String(item.un || item.UN);
            const ref   = doc(db, 'artifacts', appId, 'public', 'data', 'erg_full_registry', unKey);
            batch.set(ref, item);
            batchOps++;
            uploaded++;

            // تحديث شريط التقدم
            const pct = Math.round((uploaded / total) * 100);
            if (progressBar) progressBar.style.width = pct + '%';
            if (progressTxt) progressTxt.textContent = pct + '%';

            // Firebase: أقصى 500 عملية لكل Batch
            if (batchOps === 500) {
                await batch.commit();
                batch = writeBatch(db);
                batchOps = 0;
            }
        }

        if (batchOps > 0) await batch.commit();

        // تحديث قاعدة البيانات المحلية فوراً
        window.appData = data;

        window.showNotif(`🚀 تم رفع ${total} مادة بنجاح`, 'success');
        window.logActivity('erg_upload', `رفع ${total} مادة من ملف JSON`);
        window.clearERGFile();
        window.loadImportStats();

    } catch (err) {
        console.error('ERG Upload Error:', err);
        window.showNotif('❌ فشل الرفع — تحقق من الاتصال', 'error');
    } finally {
        if (uploadBtn) uploadBtn.removeAttribute('disabled');
    }
};

// --- مسح الملف المختار ---
window.clearERGFile = () => {
    window._ergFileData = null;
    document.getElementById('ergFileInput').value = '';
    document.getElementById('ergFilePreview')?.classList.add('hidden');
    document.getElementById('ergDropZone')?.classList.remove('hidden');
    document.getElementById('ergUploadProgress')?.classList.add('hidden');
    const bar = document.getElementById('ergProgressBar');
if (bar) bar.style.width = '0%';
    document.getElementById('ergUploadBtn')?.setAttribute('disabled', '');
};



// ======================================================
// محرك رفع أدلة ERG (Guides) — يدعم ملفات متعددة
// ======================================================

window._guidesFileData = null;

// --- معالجة اختيار ملف/ملفات الأدلة ---
window.handleGuidesFileSelect = (files) => {
    if (!files || files.length === 0) return;

    const fileArray = Array.from(files).filter(f => f.name.endsWith('.json'));
    if (fileArray.length === 0) {
        window.showNotif('⚠️ يرجى اختيار ملفات JSON فقط', 'error');
        return;
    }

    let combined = [];
    let fileNames = [];
    let filesProcessed = 0;
    let hadError = false;

    fileArray.forEach(file => {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const parsed = JSON.parse(e.target.result);

                // دعم صيغة {"hazmat": [...]}
                const items = Array.isArray(parsed) ? parsed
                            : (parsed.hazmat ? parsed.hazmat : null);

                if (!items || items.length === 0) {
                    throw new Error('لا توجد بيانات أدلة صالحة في ' + file.name);
                }

                combined = combined.concat(items);
                fileNames.push(file.name);

            } catch (err) {
                hadError = true;
                window.showNotif(`❌ ملف ${file.name} غير صالح أو تالف`, 'error');
                console.error('Guides Parse Error:', err);
            } finally {
                filesProcessed++;

                if (filesProcessed === fileArray.length) {
                    if (combined.length === 0) {
                        window.showNotif('❌ لم يتم العثور على أي أدلة صالحة', 'error');
                        return;
                    }

                    // التحقق من وجود حقل id بصيغة erg-guide-XXX
                    const validItems = combined.filter(g => g.id && /erg-guide-\d+/.test(g.id));
                    if (validItems.length === 0) {
                        window.showNotif('❌ لا توجد أدلة بحقل id صالح (erg-guide-XXX)', 'error');
                        return;
                    }

                    window._guidesFileData = validItems;

                    const preview = document.getElementById('guidesFilePreview');
                    if (preview) {
                        preview.classList.remove('hidden');
                        document.getElementById('guides_file_names').textContent = fileNames.join(', ');
                        document.getElementById('guides_file_count').textContent =
                            `✅ ${validItems.length} دليل صالح من ${fileArray.length} ملف${hadError ? ' (بعض الملفات تجاهلت لوجود خطأ)' : ''}`;
                        document.getElementById('guides_sample').textContent =
                            JSON.stringify(validItems[0], null, 2).substring(0, 300) + '...';
                        document.getElementById('guidesDropZone')?.classList.add('hidden');
                    }

                    const btn = document.getElementById('guidesUploadBtn');
                    if (btn) btn.removeAttribute('disabled');

                    window.showNotif(`📂 تم تحميل: ${validItems.length} دليل — جاهز للرفع`, 'success');
                }
            }
        };
        reader.readAsText(file);
    });
};

// --- رفع الأدلة إلى erg_guides ---
window.uploadGuidesFromFile = async () => {
    if (!window._guidesFileData || window._guidesFileData.length === 0) {
        window.showNotif('يرجى اختيار ملف أولاً', 'error');
        return;
    }

    const progressEl  = document.getElementById('guidesUploadProgress');
    const progressBar = document.getElementById('guidesProgressBar');
    const progressTxt = document.getElementById('guidesProgressText');
    const uploadBtn   = document.getElementById('guidesUploadBtn');

    if (progressEl) progressEl.classList.remove('hidden');
    if (uploadBtn)  uploadBtn.setAttribute('disabled', '');

    const data     = window._guidesFileData;
    const total    = data.length;
    let   uploaded = 0;
    let   batchOps = 0;

    try {
        let batch = writeBatch(db);

        for (const item of data) {
            // استخراج رقم الدليل من id مثل "erg-guide-111" → "111"
            const guideNumMatch = String(item.id).match(/erg-guide-(\d+)/);
            const docKey = guideNumMatch ? guideNumMatch[1] : String(item.id);

            const ref = doc(db, 'artifacts', appId, 'public', 'data', 'erg_guides', docKey);
            batch.set(ref, item);
            batchOps++;
            uploaded++;

            const pct = Math.round((uploaded / total) * 100);
            if (progressBar) progressBar.style.width = pct + '%';
            if (progressTxt) progressTxt.textContent = pct + '%';

            if (batchOps === 500) {
                await batch.commit();
                batch = writeBatch(db);
                batchOps = 0;
            }
        }

        if (batchOps > 0) await batch.commit();

        window.showNotif(`🚀 تم رفع ${total} دليل بنجاح`, 'success');
        window.logActivity('guides_upload', `رفع ${total} دليل من ملفات JSON`);
        window.clearGuidesFile();

    } catch (err) {
        console.error('Guides Upload Error:', err);
        window.showNotif('❌ فشل الرفع — تحقق من الاتصال', 'error');
    } finally {
        if (uploadBtn) uploadBtn.removeAttribute('disabled');
    }
};

// --- مسح الملف المختار ---
window.clearGuidesFile = () => {
    window._guidesFileData = null;
    document.getElementById('guidesFileInput').value = '';
    document.getElementById('guidesFilePreview')?.classList.add('hidden');
    document.getElementById('guidesDropZone')?.classList.remove('hidden');
    document.getElementById('guidesUploadProgress')?.classList.add('hidden');
    const bar = document.getElementById('guidesProgressBar');
    if (bar) bar.style.width = '0%';
    document.getElementById('guidesUploadBtn')?.setAttribute('disabled', '');
};

// ======================================================
// مسح شامل لبيانات ERG فقط (المواد + الأدلة)
// لا يمسح المستخدمين/المشتركين/البلاغات
// ======================================================
window.clearAllERGData = () => {
    window.showConfirm(
        "⚠️ مسح كل بيانات ERG",
        "سيتم حذف جميع المواد (erg_full_registry) وجميع الأدلة (erg_guides) نهائياً من السحابة. لن يتم حذف المستخدمين أو المشتركين أو البلاغات. هذا الإجراء لا يمكن التراجع عنه. هل أنت متأكد؟",
        async () => {
            // تأكيد ثانٍ احترازي
            window.showConfirm(
                "🚨 تأكيد نهائي",
                "هذا هو التأكيد الأخير. سيتم حذف كل المواد والأدلة بشكل نهائي الآن. متابعة؟",
                async () => {
                    try {
                        window.showNotif("جاري حذف بيانات ERG...", "info");

                        const collections = ['erg_full_registry', 'erg_guides'];
                        let totalDeleted = 0;

                        for (const colName of collections) {
                            const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', colName));
                            let batch = writeBatch(db);
                            let ops = 0;

                            for (const d of snap.docs) {
                                batch.delete(d.ref);
                                ops++;
                                totalDeleted++;

                                if (ops === 500) {
                                    await batch.commit();
                                    batch = writeBatch(db);
                                    ops = 0;
                                }
                            }

                            if (ops > 0) await batch.commit();
                        }

                        // تنظيف البيانات المحلية كذلك
                        window.appData = [];
                        window.guideData = {};

                        window.showNotif(`✅ تم حذف ${totalDeleted} وثيقة (مواد + أدلة) بنجاح`, "success");
                        window.logActivity('erg_full_wipe', `مسح شامل لبيانات ERG — ${totalDeleted} وثيقة`);
                        window.loadImportStats?.();

                    } catch (err) {
                        console.error('Clear ERG Data Error:', err);
                        window.showNotif('❌ فشل المسح — تحقق من الاتصال', 'error');
                    }
                }
            );
        }
    );
};

// --- تحميل إحصائيات قاعدة البيانات ---
window.loadImportStats = async () => {
    try {
        // عدد المواد السحابية
        const snap = await getDocs(
            collection(db, 'artifacts', appId, 'public', 'data', 'erg_full_registry')
        );
        const cloudCount = snap.size;
        const localCount = window.appData?.length || 0;

        // عدد الأدلة السحابية
        const guidesSnap = await getDocs(
            collection(db, 'artifacts', appId, 'public', 'data', 'erg_guides')
        );
        const guidesCount = guidesSnap.size;

        const lastUpdate = new Date().toLocaleDateString('ar-SA');

        const el = (id) => document.getElementById(id);
        if (el('imp_count_cloud')) el('imp_count_cloud').textContent = cloudCount;
        if (el('imp_count_local')) el('imp_count_local').textContent = localCount;
        if (el('imp_count_guides')) el('imp_count_guides').textContent = guidesCount;
        if (el('imp_last_update')) el('imp_last_update').textContent = lastUpdate;

    } catch(e) {
        console.warn('Stats load failed', e);
    }
};


// --- تحميل إحصائيات سطح المكتب ---
window.loadDesktopStats = async () => {
    const bar = document.getElementById('desktopStats');
    if (!bar) return;
    bar.classList.remove('hidden');
    try {
        const matCount = window.appData?.length || 0;
        document.getElementById('statMaterials').textContent = matCount;
        const statDateEl = document.getElementById('statDate');
        if (statDateEl) statDateEl.textContent = new Date().toLocaleDateString('ar-SA');
        if (window.userRole === 'master' || window.userRole === 'leader') {
            const _tk = collection(db, 'artifacts', appId, 'public', 'data', 'team_keys');
            const membersSnap = await getDocs(window.userRole === 'master' ? _tk : query(_tk, where('parentKey', '==', window.activeKey)));
            document.getElementById('statMembers').textContent = membersSnap.size;
        }
    } catch(e) { console.warn('Desktop stats failed', e); }
};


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



// ===== إدارة الشركات — التصميم الجديد (المرحلة 1: الهيكل) =====
window._coFilter = 'all';
window._coSelected = null;

// التجربة: حساب مؤقت (isTrial) له قائد واحد، يُفصل عن الاشتراكات
window.coIsTrial = (c) => (c.leaders || []).some(l => l.isTrial === true);
window.coStatusOf = (c) => {
    if (window.coIsTrial(c)) {
        const o = (c.leaders || []).find(l => l.isTrial === true);
        if (!o || !o.expiryDate) return 'active';
        const d = (new Date(o.expiryDate) - new Date()) / 86400000;
        return d < 0 ? 'expired' : d <= 1 ? 'soon' : 'active';
    }
    return window._coStatusBase(c);
};
window._coStatusBase = (c) => {
    const now = new Date();
    const active = (c.leaders || []).filter(l => !(l.expiryDate && new Date(l.expiryDate) < now));
    if (!active.length) return 'expired';
    const own = (c.leaders || []).find(l => l.isCompanyOwner === true);
    if (own && own.expiryDate && new Date(own.expiryDate) < now) return 'expired';
    const last = (own && own.expiryDate) || active.map(l => l.expiryDate).filter(Boolean).sort().pop();
    if (last && (new Date(last) - now) / 86400000 <= 30) return 'soon';
    return 'active';
};

window.coRender = () => {
    const listEl = document.getElementById('coList');
    if (!listEl) return;
    window._coCounts = window.coBuildCounts();
    const index = window._companiesIndex || {};
    if (window._coSelected && !index[window._coSelected]) {
        window._coSelected = null;
        document.getElementById('coWrap').dataset.view = 'list';
    }
    const everyone = Object.values(index).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
    const trialN = everyone.filter(window.coIsTrial).length;
    const subsN = everyone.length - trialN;
    const kind = window._coKind === 'trials' ? 'trials' : 'subs';
    const all = everyone.filter(c => kind === 'trials' ? window.coIsTrial(c) : !window.coIsTrial(c));
    const kindEl = document.getElementById('coKind');
    if (kindEl) kindEl.innerHTML =
        `<button data-k="subs" class="${kind === 'subs' ? 'on' : ''}" onclick="window.coSetKind('subs')">🏢 الاشتراكات <b>${subsN}</b></button>` +
        `<button data-k="trials" class="${kind === 'trials' ? 'on' : ''}" onclick="window.coSetKind('trials')">🎯 التجارب <b>${trialN}</b></button>`;
    const rows = all.map(c => ({ c, st: window.coStatusOf(c) }));
    const counts = { all: rows.length, soon: 0, expired: 0 };
    rows.forEach(r => { if (r.st !== 'active') counts[r.st]++; });
    counts.active = rows.length - counts.expired;

    const chips = kind === 'trials'
        ? [['all', 'الكل'], ['active', 'نشطة'], ['soon', 'تنتهي غداً'], ['expired', 'منتهية']]
        : [['all', 'الكل'], ['active', 'نشطة'], ['soon', 'تنتهي قريباً'], ['expired', 'منتهية']];
    document.getElementById('coChips').innerHTML = chips.map(([k, label]) =>
        `<button class="co-chip ${window._coFilter === k ? 'on' : ''}" onclick="window.coSetFilter('${k}')">${label} ${counts[k]}</button>`).join('');

    const q = (document.getElementById('coSearch')?.value || '').trim().toLowerCase();
    const shown = rows.filter(({ c, st }) => {
        const f = window._coFilter;
        const okF = f === 'all' || (f === 'active' ? st !== 'expired' : st === f);
        const hay = ((c.name || '') + ' ' + (c.leaders || []).map(l => l.ownerName || '').join(' ')).toLowerCase();
        return okF && (!q || hay.includes(q));
    });
    listEl.innerHTML = shown.length ? shown.map(({ c, st }) => window.coItemHtml(c, st)).join('') : '<div class="co-empty">لا توجد نتائج</div>';

    document.getElementById('coCount').textContent = `${subsN} اشتراك · ${trialN} تجربة`;
    window.coRenderDetail();
    window._coCounts = null;
};

window.coRenderDetail = () => {
    const el = document.getElementById('coDetail');
    if (!el) return;
    const _a = document.activeElement;
        if (_a && _a.closest && _a.closest('#coDetail') && /^(INPUT|SELECT|TEXTAREA)$/.test(_a.tagName)) {
        if (_a.classList.contains('co-search-sm')) window.coRenderLeaders(false);
        return;
    }
    const c = (window._companiesIndex || {})[window._coSelected];
    if (!c) { el.innerHTML = '<div class="co-empty">اختر شركة من القائمة</div>'; return; }
    const s = window.coStats(c);
    const st = window.coStatusOf(c);
    const stTxt = (window.coIsTrial(c) ? { active: '🎯 تجربة مجانية نشطة', soon: '🎯 تجربة تنتهي غداً', expired: '🎯 التجربة منتهية' } : { active: 'الاشتراك نشط', soon: 'ينتهي قريباً', expired: 'الاشتراك منتهٍ' })[st];
    const card = (label, big, small, bar) => `<div class="co-card"><span class="co-k">${label}</span><b class="co-v">${big} <span class="co-s">${small}</span></b>${bar || ''}</div>`;
    const barOf = (val, lim) => lim === null ? '' : `<span class="co-bar"><i class="${window.coTone(val, lim)}" style="width:${window.coPct(val, lim)}%"></i></span>`;
    const dayTxt = s.daysLeft === null ? 'لا يوجد تاريخ انتهاء' : s.daysLeft < 0 ? `انتهى منذ ${Math.abs(s.daysLeft)} يوماً` : `متبقٍ ${s.daysLeft} يوماً`;
    const o = s.owner;
    const strip = o ? `<div class="co-gold">
        <span class="co-gtag">حساب الشركة</span>
        <b>${esc(o.ownerName || '—')}</b>
        <span class="co-s">${o.isLeader === false ? 'حساب إداري' : 'مالك الشركة وقائد'}</span>
        <span class="co-spacer"></span>
        ${o.isLeader === false ? `<button class="co-btn co-sm" onclick="window.showCompanyTotp('${o.id}')">🔑 مصادقة الحساب (TOTP)</button>` : ''}
        <button class="co-btn co-sm" onclick="window.showCompanyAccessModal('${c.id}')">🧾 الرمز التعريفي للشركة</button>
    </div>` : '';
    el.innerHTML = `<div class="co-dwrap" data-tab="${window._coTab || 'leaders'}">
        <div class="co-dh">
            <span class="co-av co-av-lg">${esc((c.name || '?').trim().charAt(0))}</span>
            <div class="co-dh-main"><h2 class="co-dname">${esc(c.name)}</h2><span class="co-status ${st}">${stTxt}</span></div>
            <span class="co-spacer"></span>
            <button class="co-btn" onclick="window.coOpenSettings('${c.id}')">⚙️ إعدادات الشركة</button>
            <button class="co-btn co-primary" onclick="window.coAddLeader('${c.id}')">+ قائد</button>
        </div>
        <div class="co-cards">
            ${card('القادة', s.total, s.maxL !== null ? `من ${s.maxL}` : 'بلا سقف مسجّل', barOf(s.total, s.maxL))}
            ${card('حصة الأعضاء', s.allocated, (s.pool !== null ? `من ${s.pool}` : 'بلا سقف مسجّل') + ` · مستخدم فعلياً ${s.used}`, barOf(s.allocated, s.pool))}
            ${card('ينتهي الاشتراك', `<span dir="ltr">${esc(s.expiry || '—')}</span>`, dayTxt, '')}
        </div>
        ${strip}
        ${window.coTabsHtml()}
        <div class="co-table">
            <div class="co-tools">
                <b>القادة</b><span class="co-pill" id="coLeadersCount"></span><span class="co-spacer"></span>
                <input class="co-search co-search-sm" type="search" placeholder="ابحث عن قائد…" value="${esc(window._coLeaderQ || '')}" oninput="window._coLeaderQ = this.value; window.coRenderLeaders(true)">
            </div>
            <div class="co-row co-th"><span>القائد</span><span>الحالة</span><span class="co-c-exp">ينتهي</span><span class="co-c-mem">الأعضاء</span><span></span></div>
            <div id="coLeadersRows"></div>
            <button id="coLeadersMore" class="co-btn co-showmore" style="display:none" onclick="window.coLeadersMore()"></button>
        </div>
       ${window.coSettingsHtml(c)}
    </div>`;

    window.coMenuClose();
    window.coRenderLeaders(true);
    if (window._coTab === 'settings') window.coLoadPayments(c.id);
};

window.coSetFilter = (k) => { window._coFilter = k; window.coRender(); };
window.coSetKind = (k) => {
    window._coKind = k === 'trials' ? 'trials' : 'subs';
    window._coFilter = 'all';
    window._coSelected = null;
    const w = document.getElementById('coWrap'); if (w) w.dataset.view = 'list';
    const q = document.getElementById('coSearch'); if (q) q.value = '';
    window.coRender();
};
window.coOpen = () => {
    window.coEnsureFormOutside();
    window.openWin('winCo');
    if (window.renderSubTable) window.renderSubTable(); else window.coRender();
};
window.coBack = () => { document.getElementById('coWrap').dataset.view = 'list'; };

// إلغاء الشكل القديم: أي طلب لفتح winSubs (للمدير) يفتح الشاشة الجديدة
if (!window._coRedirected) {
    window._coRedirected = true;
    const _openWinBeforeCo = window.openWin;
    window.openWin = (id) => {
        if (id === 'winSubs' && window.userRole === 'master') return window.coOpen();
        return _openWinBeforeCo(id);
    };
}
window.coSelect = (id) => {
    window._coSelected = id;
    window._coLeaderQ = '';
    window._coTab = 'leaders';
    window._coPayCache = {};
    document.getElementById('coWrap').dataset.view = 'detail';
    window.coRender();
};

// إعادة الرسم تلقائياً كلما تحدثت بيانات الشركات
if (!window._coWrapped) {
    window._coWrapped = true;
    const _coOrigRenderSubTable = window.renderSubTable;
    window.renderSubTable = (...a) => {
        const r = _coOrigRenderSubTable(...a);
        try { window.coRender(); } catch (e) { console.warn('coRender', e); }
        return r;
    };
}


window.coBuildCounts = () => {
    const counts = {};
    (window.teamMembers || []).forEach(m => { counts[m.parentKey] = (counts[m.parentKey] || 0) + 1; });
    return counts;
};


window.coStats = (c) => {
    const now = new Date();
    const isExp = l => !!(l.expiryDate && new Date(l.expiryDate) < now);
    const num = v => (v === undefined || v === null || v === '' || isNaN(Number(v))) ? null : Number(v);
    const counts = window._coCounts || window.coBuildCounts();
    const fieldLeaders = (c.leaders || []).filter(l => l.isLeader !== false);
    let used = 0, allocated = 0;
    fieldLeaders.forEach(l => { used += counts[l.id] || 0; allocated += parseInt(l.maxMembers) || 0; });
    const owner = (c.leaders || []).find(l => l.isCompanyOwner === true) || fieldLeaders[0] || null;
    const expiry = owner?.expiryDate || '';
    const daysLeft = expiry ? Math.ceil((new Date(expiry) - now) / 86400000) : null;
    return { total: fieldLeaders.length, expired: fieldLeaders.filter(isExp).length, used, allocated,
             maxL: num(c.maxLeaders), pool: num(c.memberPool), owner, expiry, daysLeft };
};

// لون الشريط: عادي / warn عند 80% فأكثر / bad عند التجاوز
window.coTone = (val, lim) => (lim === null || isNaN(lim)) ? '' : val > lim ? 'bad' : (lim > 0 && val / lim >= 0.8) ? 'warn' : '';
window.coPct = (val, lim) => (lim === null || isNaN(lim)) ? 0 : lim > 0 ? Math.min(100, Math.round(val / lim * 100)) : (val > 0 ? 100 : 0);

window.coItemHtml = (c, st) => {
    const s = window.coStats(c);
    const sub = window.coIsTrial(c)
        ? `🎯 تجربة · ${st === 'expired' ? 'منتهية' : s.daysLeft === null ? 'بلا تاريخ' : s.daysLeft <= 0 ? 'تنتهي اليوم' : 'متبقٍ ' + s.daysLeft + ' يوم'} · ${s.allocated} عضواً`
        : (s.pool !== null ? `${s.total} قائد · ${s.allocated} من ${s.pool} عضواً` : `${s.total} قائد · ${s.allocated} عضواً`);
    const bar = s.pool !== null ? `<span class="co-bar"><i class="${window.coTone(s.allocated, s.pool)}" style="width:${window.coPct(s.allocated, s.pool)}%"></i></span>` : '';
    return `<button class="co-item ${c.id === window._coSelected ? 'on' : ''} ${window.coIsTrial(c) ? 'trial' : ''}" onclick="window.coSelect('${c.id}')">
        <span class="co-av">${esc((c.name || '?').trim().charAt(0))}</span>
        <span class="co-item-txt"><span class="co-item-name">${esc(c.name)}</span><span class="co-item-sub">${sub}</span>${bar}</span>
        <span class="co-dot ${st}"></span>
    </button>`;
};

window.coOpenSettings = (id) => { window.openCompanyDetail(id); window._cdFromCo = true; window.showCompanyPane('settings'); };




window._coLeaderQ = '';
window._coLeaderLimit = 30;

// نموذج القائد داخل winSubs المخفية: ننقله إلى body ليظهر من الشاشة الجديدة
window.coEnsureFormOutside = () => {
    ['subFormModal', 'subDetailModal'].forEach(id => {
        const f = document.getElementById(id);
        if (f && f.parentElement !== document.body) document.body.appendChild(f);
    });
};
// ننقلهما مبكراً (قبل أن يطلبهما أي مدخل)
if (document.readyState !== 'loading') window.coEnsureFormOutside();
else document.addEventListener('DOMContentLoaded', () => window.coEnsureFormOutside());
window.coAddLeader = (id) => {
    window.coEnsureFormOutside();
    window.openAddLeaderForCompany(id);
    window._subFormReturnToCompany = null; // نبقى في الشاشة الجديدة بعد الحفظ
};

window.coRenderLeaders = (reset) => {
    const rowsEl = document.getElementById('coLeadersRows');
    const c = (window._companiesIndex || {})[window._coSelected];
    if (!rowsEl || !c) return;
    if (reset) window._coLeaderLimit = 30;
    const now = new Date();
    const isExp = l => !!(l.expiryDate && new Date(l.expiryDate) < now);
    const counts = {};
    (window.teamMembers || []).forEach(m => { counts[m.parentKey] = (counts[m.parentKey] || 0) + 1; });
    const q = (window._coLeaderQ || '').trim().toLowerCase();
    let leaders = (c.leaders || [])
        .filter(l => !(l.isCompanyOwner === true && l.isLeader === false)) // حساب الشركة في الشريط الذهبي
        .sort((a, b) => (b.isCompanyOwner === true) - (a.isCompanyOwner === true) ||
            String(a.ownerName || '').localeCompare(String(b.ownerName || ''), 'ar'));
    const totalAll = leaders.length;
    if (q) leaders = leaders.filter(l => String(l.ownerName || '').toLowerCase().includes(q));
    const shown = leaders.slice(0, window._coLeaderLimit);
    const cnt = document.getElementById('coLeadersCount');
    if (cnt) cnt.textContent = q ? `${leaders.length} من ${totalAll}` : `${totalAll}`;
    rowsEl.innerHTML = shown.length ? shown.map(l => {
        const exp = isExp(l);
        const n = counts[l.id] || 0;
        const max = parseInt(l.maxMembers || 5);
        const tone = n > max ? 'over' : (max > 0 && n >= max) ? 'full' : '';
        const mem = (max > 0 && max <= 12)
            ? `<span class="co-seg ${tone}">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`
            : `<span class="co-bar" style="width:96px"><i class="${tone === 'over' ? 'bad' : tone === 'full' ? 'warn' : ''}" style="width:${window.coPct(n, max)}%"></i></span>`;
        const ini = esc(String(l.ownerName || '؟').trim().charAt(0).toUpperCase());
        const date = l.expiryDate ? esc(l.expiryDate) : '—';
        return `<div class="co-row" onclick="window.openSubDetail('${l.id}')">
            <div class="co-who"><span class="co-av">${ini}</span><div style="min-width:0"><b>${l.isCompanyOwner === true ? '👑 ' : ''}${esc(l.ownerName || '—')}</b><span class="co-sub-m" dir="ltr">${date} · ${n}/${max}</span></div></div>
            <span class="co-st ${exp ? 'off' : ''}">${exp ? 'منتهٍ' : 'نشط'}</span>
            <span class="co-date co-c-exp" dir="ltr">${date}</span>
            <span class="co-mem co-c-mem">${mem}<span class="co-n">${n} / ${max}</span></span>
            <button class="co-dots" aria-label="إجراءات" onclick="event.stopPropagation(); window.coMenu(this, '${l.id}')">⋯</button>
        </div>`;
    }).join('') : '<div class="co-empty">لا يوجد قادة</div>';
    const more = document.getElementById('coLeadersMore');
    if (more) {
        const rest = leaders.length - shown.length;
        more.style.display = rest > 0 ? '' : 'none';
        if (rest > 0) more.textContent = `عرض المزيد (${rest} متبقٍ)`;
    }
};
window.coLeadersMore = () => { window._coLeaderLimit += 30; window.coRenderLeaders(false); };

window.coMenuClose = () => document.getElementById('coMenu')?.remove();
window.coMenu = (btn, id) => {
    const old = document.getElementById('coMenu');
    if (old) { const same = old.dataset.for === id; old.remove(); if (same) return; }
    const c = (window._companiesIndex || {})[window._coSelected];
    const l = c && c.leaders.find(x => x.id === id);
    if (!l) return;
    const nm = JSON.stringify(l.ownerName || '').replace(/"/g, '&quot;');
    const act = (code) => `onclick="window.coMenuClose(); ${code}"`;
    const m = document.createElement('div');
    m.id = 'coMenu'; m.className = 'co-menu'; m.dataset.for = id;
    m.innerHTML = `
        <button ${act(`window.openSubDetail('${id}')`)}>📂 فتح التفاصيل</button>
        <button ${act(`window.openLeaderQuickRoster('${id}', ${nm})`)}>👥 الأعضاء</button>
        <button ${act(`window.startEditSub('${id}')`)}>✏️ تعديل البيانات</button>
        <button ${act(`window.changeUserKey('sub', '${id}')`)}>🔑 تغيير الشفرة</button>
        <button ${act(`window.resetDevice('sub', '${id}')`)}>🔄 تصفير الجهاز</button>
        <hr>
        <button class="danger" ${act(`window.deleteEntry('sub', '${id}')`)}>🗑️ حذف نهائي</button>`;
    const r = btn.getBoundingClientRect();
    m.style.top = Math.min(r.bottom + 4, window.innerHeight - 330) + 'px';
    m.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 224)) + 'px';
    document.getElementById('winCo').appendChild(m);
};
if (!window._coMenuBound) {
    window._coMenuBound = true;
    document.addEventListener('click', (e) => { if (!e.target.closest('#coMenu')) window.coMenuClose(); });
}




window._coTab = 'leaders';
window._coPayCache = {};

window.coTabsHtml = () => {
    const t = window._coTab || 'leaders';
    return `<div class="co-tabs">` + [['leaders', 'القادة'], ['settings', 'الإعدادات']]
        .map(([k, l]) => `<button class="co-tab ${t === k ? 'on' : ''}" onclick="window.coSetTab('${k}')">${l}</button>`).join('') + `</div>`;
};
window.coSetTab = (k) => { window._coTab = k; window.coRenderDetail(); };

window.coSettingsHtml = (c) => {
    const raw = (window.companiesRaw || []).find(x => x.id === c.id) || {};
    const field = (c.leaders || []).filter(l => l.isLeader !== false);
    const allocated = field.reduce((s, l) => s + (parseInt(l.maxMembers) || 0), 0);
    const latest = (c.leaders || []).map(l => l.expiryDate).filter(Boolean).sort().pop() || '';
    const inp = (id, label, val, attrs = '') =>
        `<label class="co-fl"><span class="co-k">${label}</span><input id="${id}" class="co-search" value="${esc(String(val ?? ''))}" ${attrs}></label>`;
    return `<div class="co-settings" id="coSettings">
        <section class="co-box"><h4>بيانات الشركة</h4>
            ${inp('coS_name', 'اسم الشركة', c.name)}
            ${inp('coS_phone', 'رقم الهاتف', raw.phone || '', 'type="tel" dir="ltr"')}
            ${inp('coS_email', 'البريد الإلكتروني', raw.email || '', 'type="email" dir="ltr"')}
            <button class="co-btn" onclick="window.coSaveInfo()">حفظ البيانات</button>
        </section>
        <section class="co-box"><h4>الاشتراك</h4>
            ${inp('coS_price', 'سعر الاشتراك ($)', raw.planPrice || '', 'type="number" min="0"')}
            ${inp('coS_expiry', 'تاريخ الانتهاء (يُطبَّق على كل قادة الشركة)', latest, 'type="date"')}
            <button class="co-btn" onclick="window.coSaveBilling()">حفظ الاشتراك</button>
        </section>
        <section class="co-box"><h4>السقوف</h4>
            <span class="co-s">المستخدم حالياً: ${field.length} قائد · ${allocated} عضو مخصص لهم</span>
            <div class="co-two">
                ${inp('coS_maxL', 'أقصى عدد قادة', Number(raw.maxLeaders) || field.length, 'type="number" min="0"')}
                ${inp('coS_pool', 'إجمالي الأعضاء (الحصة)', Number(raw.memberPool) || allocated, 'type="number" min="0"')}
            </div>
            <div class="co-two">
                ${inp('coS_cc', 'تغييرات أكواد القادة (السقف)', Number(raw.codeChangesQuota) || 0, 'type="number" min="0"')}
                ${inp('coS_cu', 'المستخدم منها', Number(raw.codeChangesUsed) || 0, 'type="number" min="0"')}
            </div>
            <button class="co-btn" onclick="window.coSaveQuota()">حفظ السقوف</button>
        </section>
        <section class="co-box"><h4>🧾 سجل المدفوعات</h4><div id="coPayments" class="co-pay"></div></section>
        <section class="co-box co-danger"><button class="co-btn co-del" onclick="window.coDeleteCompany()">🗑️ حذف الشركة نهائياً</button></section>
    </div>`;
};

// الجسور: تنقل القيم إلى حقول النافذة القديمة ثم تستدعي دوالّها كما هي
window.coSaveInfo = () => {
    window._activeCompanyId = window._coSelected;
    const g = id => document.getElementById(id)?.value || '';
    const s = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
    s('companyRename_input', g('coS_name'));
    s('companyEditPhone_input', g('coS_phone'));
    s('companyEditEmail_input', g('coS_email'));
    window.saveCompanyName();
};
window.coSaveBilling = () => {
    window._activeCompanyId = window._coSelected;
    const g = id => document.getElementById(id)?.value || '';
    const s = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
    s('companyBilling_price', g('coS_price'));
    s('companyBilling_expiry', g('coS_expiry'));
    window.saveCompanyBilling();
};
window.coSaveQuota = () => {
    window._activeCompanyId = window._coSelected;
    const g = id => document.getElementById(id)?.value || '';
    const s = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
    s('companyQuota_leaders', g('coS_maxL'));
    s('companyQuota_pool', g('coS_pool'));
    s('companyQuota_codeChanges', g('coS_cc'));
    s('companyQuota_codeUsed', g('coS_cu'));
    window.saveCompanyQuota();
};
window.coDeleteCompany = () => { window._activeCompanyId = window._coSelected; window.deleteCompany(); };

window.coLoadPayments = async (id) => {
    const dst = () => document.getElementById('coPayments');
    if (window._coPayCache[id] && dst()) { dst().innerHTML = window._coPayCache[id]; return; }
    window._activeCompanyId = id;
    await window.loadCompanyPayments(id);
    const src = document.getElementById('companyDetail_payments');
    if (src && dst() && window._coSelected === id) {
        dst().innerHTML = src.innerHTML;
        if (!/تعذر/.test(src.innerHTML)) window._coPayCache[id] = src.innerHTML;
    }
};





// ===== تقييم المخاطر: تخطيط القائمة الجانبية (الطبقة الأخيرة: تحل محل طبقات التبويب القديمة) =====
// كل وحدة تظهر في القائمة فقط إذا كانت دالة عرضها موجودة؛ فإضافة وحدة جديدة لاحقاً تظهر تلقائياً.
window.RISK_SIDE_ICONS = { dash: '📊', permits: '📋', ra: '⚠️', inc: '🚨', audit: '🔍', capa: '🛠️', training: '🎓', ppe: '🦺', emergency: '🚑', myrec: '🗂️' };
window.riskTabVisible = (t) => {
    if (t.render && typeof window[t.render] !== 'function') return false;
    const mgr = window.riskCtx().role !== 'member';
    return t.memberOnly ? !mgr : (!t.mgr || mgr);
};
window.riskSideToggle = () => document.getElementById('riskSide')?.classList.toggle('open');
window.riskSideClose = () => document.getElementById('riskSide')?.classList.remove('open');

window.riskToolsRefresh = () => {
    const el = document.getElementById('riskTools'); if (!el) return;
    const role = window.riskCtx().role, items = [];
    if (role === 'master') items.push(['📚', 'مكتبة الأخطار', 'Hazard Library', 'window.riskLibOpen()']);
    items.push(['📖', 'القاموس', 'Glossary', 'window.riskGlossOpen()']);
    if (role === 'owner' || role === 'master') items.push(['⚙️', 'إعدادات التصاريح', 'Settings', 'window.riskOpenSettings()']);
    el.innerHTML = items.map(([ic, ar, en, fn]) => `<button onclick="${fn}" class="rk-item"><span class="rk-ic">${ic}</span><span class="rk-lb">${ar}<small>${en}</small></span></button>`).join('');
};

window.riskTabsRefresh = () => {
    const nav = document.getElementById('riskTabs'); if (!nav) return;
    const cur = window._risk.tab;
    nav.innerHTML = window.RISK_TABS.filter(window.riskTabVisible).map(t => {
        const n = t.badge ? (t.badge() || 0) : 0, on = cur === t.k;
        const parts = String(t.label || '').split(' - '), en = parts[0], ar = parts.slice(1).join(' - ') || parts[0];
        return `<button onclick="window.riskTabSet('${t.k}')" class="rk-item${on ? ' on' : ''}"><span class="rk-ic">${window.RISK_SIDE_ICONS[t.k] || '•'}</span><span class="rk-lb">${ar}<small>${en}</small></span>${n ? `<span class="rk-badge">${n}</span>` : ''}</button>`;
    }).join('');
    const ct = window.RISK_TABS.find(t => t.k === cur);
    if (ct) {
        const parts = String(ct.label || '').split(' - ');
        const ti = document.getElementById('riskTitle'), te = document.getElementById('riskTitleEn');
        if (ti) ti.textContent = parts.slice(1).join(' - ') || parts[0];
        if (te) te.textContent = parts[0];
    }
    window.riskToolsRefresh();
    if (cur === 'dash' && typeof window.riskDashRender === 'function') window.riskDashRender();
};

window.riskTabSet = (k) => {
    let tab = window.RISK_TABS.find(t => t.k === k);
    if (!tab || !window.riskTabVisible(tab)) { k = 'permits'; tab = window.RISK_TABS.find(t => t.k === k); }
    window._risk.tab = k;
    window.RISK_TABS.forEach(t => document.getElementById(t.panel)?.classList.toggle('hidden', t.k !== k));
    window.riskTabsRefresh();
    if (tab && tab.render && typeof window[tab.render] === 'function') window[tab.render]();
    const c = document.getElementById('riskContent'); if (c) c.scrollTop = 0;
    window.riskSideClose();
};

window.riskTabsInit = () => {
    const box = document.getElementById('riskContent'); if (!box) return;
    window.RISK_TABS.forEach(t => {
        if (document.getElementById(t.panel)) return;
        const el = document.createElement('div'); el.id = t.panel; el.className = 'rk-panel hidden'; box.appendChild(el);
    });
    if (!window._risk.tabInit) { window._risk.tabInit = true; window._risk.tab = window.riskCtx().role !== 'member' ? 'dash' : 'permits'; }
    window.riskTabSet(window._risk.tab);
};





// ===== الخطوة 1 من سلسلة البوابات: تحديد الأخطار (Hazard Identification) — مكتبة ثنائية اللغة + إصدار إذن الخطوة =====
window.RISK_OSHA9 = [
    { k: 'physical',      ic: '🔊', c: '#dc2626', en: 'Physical Hazards',        ar: 'الأخطار الفيزيائية',          dEn: 'Harmful energy or conditions in the workplace.',          dAr: 'طاقة أو ظروف ضارة في مكان العمل.' },
    { k: 'chemical',      ic: '🧪', c: '#d97706', en: 'Chemical Hazards',        ar: 'الأخطار الكيميائية',          dEn: 'Exposure to harmful chemicals or substances.',            dAr: 'التعرض لمواد أو كيماويات ضارة.' },
    { k: 'biological',    ic: '🦠', c: '#16a34a', en: 'Biological Hazards',      ar: 'الأخطار البيولوجية',          dEn: 'Exposure to living organisms or their by-products.',      dAr: 'التعرض لكائنات حية أو نواتجها.' },
    { k: 'ergonomic',     ic: '🪑', c: '#2563eb', en: 'Ergonomic Hazards',       ar: 'الأخطار الإرغونومية',         dEn: 'Poor posture, repetitive work or forceful exertion.',     dAr: 'وضعيات خاطئة أو عمل متكرر أو مجهود شديد.' },
    { k: 'psychosocial',  ic: '🧠', c: '#7c3aed', en: 'Psychosocial Hazards',    ar: 'الأخطار النفسية الاجتماعية',  dEn: 'Mental and emotional stress in the workplace.',           dAr: 'ضغط نفسي وعاطفي في بيئة العمل.' },
    { k: 'fire',          ic: '🔥', c: '#ea580c', en: 'Fire & Explosion Hazards', ar: 'أخطار الحريق والانفجار',     dEn: 'Flammable materials, gases or heat sources.',             dAr: 'مواد أو غازات قابلة للاشتعال أو مصادر حرارة.' },
    { k: 'mechanical',    ic: '⚙️', c: '#0891b2', en: 'Mechanical Hazards',      ar: 'الأخطار الميكانيكية',         dEn: 'Moving parts, equipment or objects.',                     dAr: 'أجزاء متحركة أو معدات أو أجسام.' },
    { k: 'electrical',    ic: '⚡', c: '#e11d48', en: 'Electrical Hazards',      ar: 'الأخطار الكهربائية',          dEn: 'Electricity and electrical equipment.',                   dAr: 'الكهرباء والمعدات الكهربائية.' },
    { k: 'environmental', ic: '🌍', c: '#15803d', en: 'Environmental Hazards',   ar: 'الأخطار البيئية',             dEn: 'Work conditions that can harm health or the environment.', dAr: 'ظروف عمل قد تضر بالصحة أو بالبيئة.' }
];
// o: نوع OSHA | permit: نوع التصريح المقترح (مفتاح من RISK_WORK_TYPES) | top: ضمن أهم 10 أخطار
window.RISK_HAZ = [
    { k: 'slips',       ic: '🚶', o: 'mechanical',    permit: 'general',    top: true,  en: 'Slips, Trips and Falls',  ar: 'الانزلاق والتعثر والسقوط',  dEn: 'Caused by wet floors, poor housekeeping and uneven surfaces.',                 dAr: 'ناتجة عن الأرضيات المبللة وسوء الترتيب والأسطح غير المستوية.' },
    { k: 'height',      ic: '🪜', o: 'mechanical',    permit: 'height',     top: true,  en: 'Working at Height',        ar: 'العمل على ارتفاع',           dEn: 'Risk of falling from ladders, scaffolds or roofs.',                            dAr: 'خطر السقوط من السلالم أو السقالات أو الأسطح.' },
    { k: 'electrical',  ic: '⚡', o: 'electrical',    permit: 'electrical', top: true,  en: 'Electrical Hazards',       ar: 'الأخطار الكهربائية',         dEn: 'Risk of electric shock, burns and fire.',                                      dAr: 'خطر الصعق الكهربائي والحروق والحريق.' },
    { k: 'machinery',   ic: '⚙️', o: 'mechanical',    permit: 'general',    top: true,  en: 'Machinery Hazards',        ar: 'أخطار الآلات',               dEn: 'Moving parts can cause serious injuries.',                                     dAr: 'الأجزاء المتحركة قد تسبب إصابات خطيرة.' },
    { k: 'manual',      ic: '📦', o: 'ergonomic',     permit: 'general',    top: true,  en: 'Manual Handling',          ar: 'المناولة اليدوية',           dEn: 'Lifting, carrying or pushing heavy loads can cause musculoskeletal injuries.', dAr: 'رفع الأحمال الثقيلة أو حملها أو دفعها قد يسبب إصابات العضلات والهيكل العظمي.' },
    { k: 'chemical',    ic: '🧪', o: 'chemical',      permit: 'general',    top: true,  en: 'Chemical Hazards',         ar: 'الأخطار الكيميائية',         dEn: 'Exposure to harmful chemicals, fumes and dust.',                               dAr: 'التعرض لمواد كيميائية ضارة وأبخرة وغبار.' },
    { k: 'fire',        ic: '🔥', o: 'fire',          permit: 'hot',        top: true,  en: 'Fire and Explosion',       ar: 'الحريق والانفجار',           dEn: 'Caused by flammable materials, gases or poor control measures.',               dAr: 'ناتج عن مواد أو غازات قابلة للاشتعال أو ضعف إجراءات التحكم.' },
    { k: 'confined',    ic: '🕳️', o: 'environmental', permit: 'confined',   top: false, en: 'Confined Spaces',          ar: 'الأماكن المغلقة',            dEn: 'Limited entry and poor ventilation can be life-threatening.',                  dAr: 'محدودية الدخول وضعف التهوية قد يهددان الحياة.' },
    { k: 'noise',       ic: '🔊', o: 'physical',      permit: 'general',    top: true,  en: 'Noise',                    ar: 'الضجيج',                     dEn: 'High noise levels can cause hearing loss.',                                    dAr: 'مستويات الضجيج العالية قد تسبب فقدان السمع.' },
    { k: 'lighting',    ic: '💡', o: 'physical',      permit: 'general',    top: false, en: 'Poor Lighting',            ar: 'ضعف الإضاءة',                dEn: 'Inadequate lighting can lead to accidents and eye strain.',                    dAr: 'الإضاءة غير الكافية قد تؤدي إلى حوادث وإجهاد العين.' },
    { k: 'temperature', ic: '🌡️', o: 'physical',      permit: 'general',    top: false, en: 'Extreme Temperatures',     ar: 'درجات الحرارة القصوى',       dEn: 'Working in very hot or cold conditions can affect health.',                    dAr: 'العمل في ظروف شديدة الحرارة أو البرودة قد يؤثر في الصحة.' },
    { k: 'radiation',   ic: '☢️', o: 'physical',      permit: 'general',    top: false, en: 'Radiation',                ar: 'الإشعاع',                    dEn: 'Exposure to ionizing or non-ionizing radiation.',                              dAr: 'التعرض لإشعاع مؤيِّن أو غير مؤيِّن.' },
    { k: 'biological',  ic: '🦠', o: 'biological',    permit: 'general',    top: false, en: 'Biological Hazards',       ar: 'الأخطار البيولوجية',         dEn: 'Exposure to bacteria, viruses and other harmful organisms.',                   dAr: 'التعرض للبكتيريا والفيروسات وكائنات ضارة أخرى.' },
    { k: 'dust',        ic: '🌫️', o: 'chemical',      permit: 'general',    top: false, en: 'Dust and Fumes',           ar: 'الغبار والأبخرة',            dEn: 'Breathing dust and fumes can cause serious respiratory problems.',             dAr: 'استنشاق الغبار والأبخرة قد يسبب مشاكل تنفسية خطيرة.' },
    { k: 'vibration',   ic: '📳', o: 'physical',      permit: 'general',    top: false, en: 'Vibration',                ar: 'الاهتزاز',                   dEn: 'Prolonged exposure can cause hand-arm or whole-body vibration injuries.',      dAr: 'التعرض المطوّل قد يسبب إصابات اهتزاز اليد والذراع أو الجسم كله.' },
    { k: 'ergonomic',   ic: '🪑', o: 'ergonomic',     permit: 'general',    top: false, en: 'Ergonomic Hazards',        ar: 'الأخطار الإرغونومية',        dEn: 'Poor workstation design can lead to strain and repetitive injuries.',          dAr: 'سوء تصميم مكان العمل قد يؤدي إلى إجهاد وإصابات متكررة.' },
    { k: 'stress',      ic: '😰', o: 'psychosocial',  permit: 'general',    top: false, en: 'Stress',                   ar: 'الإجهاد النفسي',             dEn: 'High workload and pressure can affect mental and physical health.',            dAr: 'ضغط العمل العالي قد يؤثر في الصحة النفسية والجسدية.' },
    { k: 'falling',     ic: '🧱', o: 'mechanical',    permit: 'height',     top: true,  en: 'Falling Objects',          ar: 'سقوط الأجسام',               dEn: 'Objects can fall from height and cause serious injuries.',                     dAr: 'قد تسقط الأجسام من ارتفاع وتسبب إصابات خطيرة.' },
    { k: 'traffic',     ic: '🚜', o: 'mechanical',    permit: 'lifting',    top: false, en: 'Traffic Hazards',          ar: 'أخطار المرور والمركبات',     dEn: 'Movement of vehicles and equipment can lead to collisions.',                   dAr: 'حركة المركبات والمعدات قد تؤدي إلى تصادمات.' },
    { k: 'violence',    ic: '✋', o: 'psychosocial',  permit: 'general',    top: false, en: 'Violence and Aggression',  ar: 'العنف والاعتداء',            dEn: 'Risk of abuse or assault, especially in high-risk workplaces.',                dAr: 'خطر الإساءة أو الاعتداء، خاصة في أماكن العمل عالية الخطورة.' },
    { k: 'housekeeping',ic: '🧹', o: 'mechanical',    permit: 'general',    top: true,  en: 'Poor Housekeeping',        ar: 'سوء النظافة والترتيب',       dEn: 'Clutter, debris and blocked routes cause trips, fires and blocked exits.',     dAr: 'الفوضى والمخلفات والممرات المسدودة تسبب التعثر والحرائق وإغلاق المخارج.' }
];
window.RISK_CHAIN = [
    { n: 1, k: 'hazid', en: 'Hazard ID',            ar: 'تحديد الأخطار' },
    { n: 2, k: 'ra',    en: 'Risk Assessment',      ar: 'تقييم المخاطر' },
    { n: 3, k: 'jsa',   en: 'JSA',                  ar: 'تحليل سلامة المهمة' },
    { n: 4, k: 'swp',   en: 'Safe Work Procedure',  ar: 'إجراء العمل الآمن' },
    { n: 5, k: 'ppe',   en: 'PPE',                  ar: 'معدات الوقاية' },
    { n: 6, k: 'ptw',   en: 'Permit to Work',       ar: 'تصريح العمل' }
];

// ---- تنسيقات المحتوى الجديد (ألوان نظام HSE الفاتحة) ----
window.riskInjectCss = () => {
    if (document.getElementById('rkExtraCss')) return;
    const st = document.createElement('style'); st.id = 'rkExtraCss';
    st.textContent = `
#winRiskPermits .rk-card{background:#fff;border:1px solid #dbe5ee;border-radius:14px;padding:14px 16px;margin-bottom:14px}
#winRiskPermits .rk-h1{font-weight:900;font-size:16px;color:#0b2540}
#winRiskPermits .rk-sub{font-size:12px;color:#6b8299;font-weight:700;margin-top:3px}
#winRiskPermits .rk-en{direction:ltr;text-align:left;font-weight:900;font-size:13.5px;color:#0b2540;line-height:1.3}
#winRiskPermits .rk-ar{text-align:right;font-weight:800;font-size:13px;color:#1f76bd;line-height:1.4}
#winRiskPermits .rk-den{direction:ltr;text-align:left;font-size:11px;color:#5b738a;line-height:1.35;margin-top:6px}
#winRiskPermits .rk-dar{text-align:right;font-size:11.5px;color:#486581;line-height:1.5;margin-top:2px}
#winRiskPermits .rk-chain{display:flex;gap:6px;flex-wrap:wrap;margin-top:12px}
#winRiskPermits .rk-step{flex:1;min-width:110px;padding:8px 10px;border-radius:10px;background:#eef3f8;border:1px solid #dbe5ee;text-align:center}
#winRiskPermits .rk-step.cur{background:#0e2a47;border-color:#0e2a47}
#winRiskPermits .rk-step.cur .s1,#winRiskPermits .rk-step.cur .s2{color:#fff}
#winRiskPermits .rk-step.done{background:#e7f6ee;border-color:#bfe6cf}
#winRiskPermits .rk-step .s0{font-size:10px;font-weight:900;color:#6b8299}
#winRiskPermits .rk-step.cur .s0{color:#9fb4c9}
#winRiskPermits .rk-step .s1{font-size:11px;font-weight:900;color:#0b2540;direction:ltr}
#winRiskPermits .rk-step .s2{font-size:10.5px;font-weight:700;color:#486581}
#winRiskPermits .rk-field{display:flex;flex-direction:column;gap:4px}
#winRiskPermits .rk-field label{font-size:11px;font-weight:800;color:#334e68}
#winRiskPermits .rk-field input{background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:10px 12px;font-size:13px;color:#0b2540;font-weight:700;outline:none}
#winRiskPermits .rk-field input:focus{border-color:#1f76bd}
#winRiskPermits .rk-chips{display:flex;flex-wrap:wrap;gap:8px;margin:4px 0 14px}
#winRiskPermits .rk-chip{padding:7px 12px;border-radius:999px;background:#fff;border:1px solid #cfdbe6;color:#334e68;font-size:11px;font-weight:800}
#winRiskPermits .rk-chip.on{background:#0e2a47;border-color:#0e2a47;color:#fff}
#winRiskPermits .rk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
#winRiskPermits .rk-hz{background:#fff;border:2px solid #dbe5ee;border-radius:14px;padding:12px;cursor:pointer;transition:.15s}
#winRiskPermits .rk-hz:hover{border-color:#8fb4d4}
#winRiskPermits .rk-hz.on{border-color:#1f76bd;background:#f0f7fd;box-shadow:0 0 0 3px rgba(31,118,189,.12)}
#winRiskPermits .rk-hz-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
#winRiskPermits .rk-hz-n{width:24px;height:24px;border-radius:50%;background:#eef3f8;color:#0b2540;font-size:11px;font-weight:900;display:flex;align-items:center;justify-content:center}
#winRiskPermits .rk-hz-ic{font-size:22px}
#winRiskPermits .rk-hz-ck{width:24px;height:24px;border-radius:7px;border:2px solid #cbd5e1;display:flex;align-items:center;justify-content:center;font-weight:900;color:#fff;font-size:13px}
#winRiskPermits .rk-hz.on .rk-hz-ck{background:#1f76bd;border-color:#1f76bd}
#winRiskPermits .rk-tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;font-size:10px;font-weight:800}
#winRiskPermits .rk-top{background:#fff4e5;color:#b45309;border:1px solid #fbd9a5;border-radius:6px;padding:1px 6px}
#winRiskPermits .rk-bar{position:sticky;bottom:0;background:#fff;border:1px solid #dbe5ee;border-radius:14px;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:14px;box-shadow:0 -6px 24px rgba(15,42,68,.08)}
#winRiskPermits .rk-btn{padding:11px 20px;border-radius:10px;background:#1f76bd;color:#fff;font-weight:800;font-size:13px}
#winRiskPermits .rk-btn[disabled]{background:#9db3c7;cursor:not-allowed}
#winRiskPermits .rk-btn2{padding:9px 14px;border-radius:10px;background:#f1f6fa;border:1px solid #cfdbe6;color:#0b2540;font-weight:800;font-size:12px}
#winRiskPermits .rk-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid #eef3f8;flex-wrap:wrap}
#winRiskPermits .rk-row:last-child{border-bottom:0}
#winRiskPermits .rk-pill{font-size:10px;font-weight:900;border-radius:999px;padding:3px 10px}
#winRiskPermits .rk-pill.ok{background:#e7f6ee;color:#047857}
#winRiskPermits .rk-pill.no{background:#fdecec;color:#b91c1c}`;
    document.head.appendChild(st);
};

// ---- الحالة ----
window.riskHazState = () => {
    window._risk.haz = window._risk.haz || { sel: {}, loc: '', task: '', f: 'all' };
    return window._risk.haz;
};
window.riskStepValid = (s) => !!s && s.status === 'issued' && (s.validUntil || 0) > Date.now();
window.riskHazFilter = (f) => { window.riskHazState().f = f; window.riskHazRender(); };
window.riskHazToggle = (k) => { const st = window.riskHazState(); st.sel[k] = !st.sel[k]; window.riskHazRender(); };
window.riskHazClear = () => { window.riskHazState().sel = {}; window.riskHazRender(); };
window.riskHazSet = (k, v) => { window.riskHazState()[k] = v; window.riskHazBarRefresh(); };
window.riskHazList = () => {
    const f = window.riskHazState().f;
    return window.RISK_HAZ.filter(h => f === 'all' ? true : (f === 'top' ? h.top : h.o === f));
};
window.riskHazValid = () => {
    const st = window.riskHazState();
    return st.loc.trim().length > 1 && st.task.trim().length > 1 && Object.keys(st.sel).some(k => st.sel[k]);
};
window.riskHazBarRefresh = () => {
    const b = document.getElementById('riskHazIssueBtn'); if (b) b.disabled = !window.riskHazValid();
};

// ---- العرض ----
window.riskHazRender = () => {
    const p = document.getElementById('riskHazPanel'); if (!p) return;
    window.riskInjectCss();
    const E = window.esc, st = window.riskHazState();
    const selN = Object.keys(st.sel).filter(k => st.sel[k]).length;
    const oshaOf = (k) => window.RISK_OSHA9.find(o => o.k === k) || {};
    const chain = window.RISK_CHAIN.map(s => `<div class="rk-step${s.n === 1 ? ' cur' : ''}"><div class="s0">STEP ${s.n} · الخطوة ${s.n}</div><div class="s1">${E(s.en)}</div><div class="s2">${E(s.ar)}</div></div>`).join('');
    const chips = [['all', 'All - الكل', window.RISK_HAZ.length], ['top', 'Top 10 - الأهم', window.RISK_HAZ.filter(h => h.top).length]]
        .concat(window.RISK_OSHA9.map(o => [o.k, o.en + ' - ' + o.ar, window.RISK_HAZ.filter(h => h.o === o.k).length]))
        .map(([k, l, n]) => `<button onclick="window.riskHazFilter('${k}')" class="rk-chip${st.f === k ? ' on' : ''}">${E(l)} (${n})</button>`).join('');
    const cards = window.riskHazList().map(h => {
        const o = oshaOf(h.o), on = !!st.sel[h.k], n = window.RISK_HAZ.indexOf(h) + 1;
        return `<div class="rk-hz${on ? ' on' : ''}" onclick="window.riskHazToggle('${h.k}')">
            <div class="rk-hz-top"><span class="rk-hz-n">${n}</span><span class="rk-hz-ic">${h.ic}</span><span class="rk-hz-ck">${on ? '✓' : ''}</span></div>
            <p class="rk-en">${E(h.en)}</p><p class="rk-ar">${E(h.ar)}</p>
            <p class="rk-den">${E(h.dEn)}</p><p class="rk-dar">${E(h.dAr)}</p>
            <div class="rk-tags"><span style="color:${o.c || '#475569'}">${o.ic || ''} ${E(o.en || '')} · ${E(o.ar || '')}</span>${h.top ? '<span class="rk-top">TOP 10</span>' : ''}</div>
        </div>`;
    }).join('');
    const steps = (window._risk.steps || []).filter(s => s.stepKey === 'hazid').slice(0, 8);
    const raReady = typeof window.riskRaStart === 'function';
    const recent = steps.length ? steps.map(s => {
        const ok = window.riskStepValid(s);
        const hz = (s.hazards || []).map(k => (window.RISK_HAZ.find(h => h.k === k) || {}).ic || '').join(' ');
        return `<div class="rk-row">
            <div><p class="rk-en" style="font-size:12.5px">${E(s.refNo || s.id)} · ${E(s.location || '')}</p><p class="rk-ar" style="color:#486581">${E(s.task || '')} · ${hz}</p></div>
            <div style="display:flex;align-items:center;gap:8px"><span class="rk-pill ${ok ? 'ok' : 'no'}">${ok ? 'Valid until - ساري حتى ' + new Date(s.validUntil).toLocaleDateString('ar-SA') : 'Expired - منتهٍ'}</span>
            ${ok ? `<button class="rk-btn2" onclick="window.riskHazNext('${s.id}')">Next: Risk Assessment → التالي: تقييم المخاطر</button>` : ''}</div>
        </div>`;
    }).join('') : '<p class="rk-sub">No clearances yet - لا توجد أذونات بعد</p>';
    p.innerHTML = `
        <div class="rk-card">
            <p class="rk-h1">Step 1 · Hazard Identification - الخطوة 1 · تحديد الأخطار</p>
            <p class="rk-sub">Identify what can cause harm at the work site before assessing the risk. - حدّد ما قد يسبب الأذى في موقع العمل قبل تقييم المخاطر.</p>
            <div class="rk-chain">${chain}</div>
        </div>
        <div class="rk-card" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px">
            <div class="rk-field"><label>Site / location - الموقع *</label><input id="riskHazLoc" value="${E(st.loc)}" oninput="window.riskHazSet('loc', this.value)" placeholder="e.g. Block B, 2nd floor - مثال: المبنى ب، الطابق الثاني"></div>
            <div class="rk-field"><label>Task / activity - المهمة *</label><input id="riskHazTask" value="${E(st.task)}" oninput="window.riskHazSet('task', this.value)" placeholder="e.g. Cable pulling - مثال: سحب كابلات"></div>
        </div>
        <div class="rk-chips">${chips}</div>
        <div class="rk-grid">${cards}</div>
        <div class="rk-bar">
            <div><p class="rk-en" style="font-size:13px">Selected hazards: ${selN}</p><p class="rk-ar" style="color:#486581">الأخطار المختارة: ${selN}${selN ? ' · <a href="#" onclick="event.preventDefault();window.riskHazClear()" style="color:#b91c1c">مسح / Clear</a>' : ''}</p></div>
            <button id="riskHazIssueBtn" class="rk-btn" onclick="window.riskHazIssue()" ${window.riskHazValid() ? '' : 'disabled'}>🔓 Issue Step 1 Clearance - إصدار إذن الخطوة 1</button>
        </div>
        <div class="rk-card" style="margin-top:14px">
            <p class="rk-h1" style="font-size:14px">Recent clearances - الأذونات الأخيرة</p>${recent}
            ${raReady ? '' : '<p class="rk-sub" style="margin-top:8px">Step 2 (Risk Assessment) is added in the next update. - الخطوة 2 (تقييم المخاطر) تُضاف في التحديث التالي.</p>'}
        </div>`;
};

// ---- إصدار إذن الخطوة 1 ----
window.riskHazIssue = async () => {
    const c = window.riskCtx();
    if (c.role === 'master') return window.showNotif('Clearances are issued by field accounts - الإذن يصدره حساب ميداني', 'error');
    const st = window.riskHazState();
    if (!window.riskHazValid()) return window.showNotif('Enter location, task and select a hazard - أدخل الموقع والمهمة واختر خطراً', 'error');
    const keys = Object.keys(st.sel).filter(k => st.sel[k]);
    const now = Date.now(), id = 'HZ-' + now;
    const data = {
        refNo: 'HZ-' + new Date().getFullYear() + '-' + String(now).slice(-6),
        stepKey: 'hazid', companyId: c.companyId || '', leaderId: c.leaderId,
        requesterId: c.uid, requesterName: c.name, requesterRole: c.role,
        location: st.loc.trim().slice(0, 120), task: st.task.trim().slice(0, 200),
        hazards: keys, count: keys.length, status: 'issued',
        createdAt: now, validUntil: now + 7 * 86400000
    };
    try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_steps', id), data);
        window.logActivity?.('risk_step', 'إذن الخطوة 1: تحديد الأخطار ' + data.refNo);
        window.showNotif('✅ Step 1 clearance issued - تم إصدار إذن الخطوة 1: ' + data.refNo, 'success');
        st.sel = {};
        window.riskHazRender();
    } catch (e) {
        console.warn('riskHazIssue', e);
        window.showNotif('❌ Could not issue the clearance (check rules) - تعذر إصدار الإذن، راجع القواعد', 'error');
    }
};
window.riskHazNext = (id) => {
    const s = (window._risk.steps || []).find(x => x.id === id);
    if (!window.riskStepValid(s)) return window.showNotif('Clearance expired - الإذن منتهٍ', 'error');
    if (typeof window.riskRaStart === 'function') return window.riskRaStart(s);
    window.showNotif('Step 2 is added in the next update - الخطوة 2 تُضاف في التحديث التالي', 'info');
};

// ---- الاستماع للأذونات + التسجيل في القائمة الجانبية ----
window.riskHazListen = () => window.riskScopedListen('risk_steps', 'own', list => {
    window._risk.steps = list;
    if (window._risk.tab === 'haz') window.riskHazRender();
}, 'stepUnsubs');
const _riskShowPrev11 = window.riskOnShow;
window.riskOnShow = async () => { await _riskShowPrev11(); window.riskHazListen(); };
const _riskUnlistenPrev11 = window.riskUnlisten;
window.riskUnlisten = () => { _riskUnlistenPrev11(); (window._risk.stepUnsubs || []).forEach(u => { try { u(); } catch (e) {} }); window._risk.stepUnsubs = []; };
window.RISK_SIDE_ICONS.haz = '🔎';
if (!window.RISK_TABS.some(t => t.k === 'haz')) {
    window.RISK_TABS.splice(1, 0, { k: 'haz', label: 'Step 1 · Hazards - ١ · تحديد الأخطار', panel: 'riskHazPanel', render: 'riskHazRender' });
}



// ===== الخطوة 2 من سلسلة البوابات: تقييم المخاطر (Risk Assessment) — مصفوفة 5×5 + هرم الضوابط + اعتماد حسب الخطر المتبقي =====
window.RISK_RA_LIK = [['Rare', 'نادر'], ['Unlikely', 'غير محتمل'], ['Possible', 'محتمل'], ['Likely', 'مرجح'], ['Almost certain', 'شبه مؤكد']];
window.RISK_RA_SEV = [['Negligible', 'طفيفة'], ['Minor', 'بسيطة'], ['Moderate', 'متوسطة'], ['Major', 'كبيرة'], ['Catastrophic', 'كارثية']];
window.RISK_RA_CTRL_LV = { elim: ['Elimination', 'الإزالة'], subs: ['Substitution', 'الاستبدال'], eng: ['Engineering', 'ضوابط هندسية'], adm: ['Administrative', 'ضوابط إدارية'], ppe: ['PPE', 'معدات الوقاية'] };
window.RISK_RA_LV = {
    low:      { en: 'Low',      ar: 'منخفض', c: '#047857', bg: '#e7f6ee' },
    medium:   { en: 'Medium',   ar: 'متوسط', c: '#b45309', bg: '#fff4e5' },
    high:     { en: 'High',     ar: 'مرتفع', c: '#c2410c', bg: '#ffece0' },
    critical: { en: 'Critical', ar: 'حرج',   c: '#b91c1c', bg: '#fdecec' }
};
window.RISK_RA_REVIEW_DAYS = { low: 365, medium: 365, high: 180, critical: 90 };
// ضوابط مقترحة لكل خطر: [المستوى، English، العربية]
window.RISK_HAZ_CTRL = {
    slips: [['eng', 'Install non-slip flooring and drainage', 'تركيب أرضيات مانعة للانزلاق وتصريف مناسب'], ['adm', 'Clean spills immediately and keep walkways clear', 'تنظيف الانسكابات فوراً وإبقاء الممرات خالية'], ['ppe', 'Wear slip-resistant safety footwear', 'ارتداء أحذية سلامة مانعة للانزلاق']],
    height: [['elim', 'Do the work at ground level where possible', 'تنفيذ العمل على مستوى الأرض متى أمكن'], ['eng', 'Use guardrails, scaffolds or MEWPs instead of ladders', 'استخدام درابزين أو سقالات أو منصات رفع بدل السلالم'], ['ppe', 'Full-body harness with inspected anchor points', 'حزام جسم كامل مع نقاط تثبيت مفحوصة']],
    electrical: [['elim', 'Isolate and de-energise before work (LOTO)', 'عزل مصدر الكهرباء وفصله قبل العمل (LOTO)'], ['eng', 'Use RCD protection and earthed equipment', 'استخدام حماية التيار المتبقي ومعدات مؤرضة'], ['adm', 'Allow only authorised electricians to work', 'السماح للكهربائيين المعتمدين فقط بالعمل']],
    machinery: [['eng', 'Fit fixed guards and emergency stops', 'تركيب حواجز ثابتة وأزرار إيقاف طارئ'], ['adm', 'Train operators and apply lockout during maintenance', 'تدريب المشغلين وتطبيق العزل أثناء الصيانة'], ['ppe', 'Wear fitted clothing, gloves and eye protection', 'ارتداء ملابس مناسبة وقفازات وحماية للعين']],
    manual: [['eng', 'Use trolleys, hoists or lifting aids', 'استخدام عربات أو رافعات أو وسائل مساعدة'], ['adm', 'Share heavy loads between two or more workers', 'تقاسم الأحمال الثقيلة بين عاملين أو أكثر'], ['adm', 'Train workers in safe lifting technique', 'تدريب العاملين على أسلوب الرفع الآمن']],
    chemical: [['subs', 'Substitute with a less hazardous product', 'الاستبدال بمنتج أقل خطورة'], ['adm', 'Keep SDS available and label all containers', 'توفير صحائف السلامة وتوسيم الحاويات'], ['ppe', 'Wear suitable gloves, goggles and respirator', 'ارتداء قفازات ونظارات وكمامة مناسبة']],
    fire: [['elim', 'Remove combustibles from the work area', 'إزالة المواد القابلة للاشتعال من منطقة العمل'], ['eng', 'Provide fire extinguishers and fire blankets nearby', 'توفير طفايات وبطانيات إطفاء قريبة'], ['adm', 'Issue a hot-work permit with a fire watch', 'إصدار تصريح أعمال ساخنة مع مراقب حريق']],
    confined: [['elim', 'Do the work from outside the space if possible', 'تنفيذ العمل من خارج المكان إن أمكن'], ['eng', 'Ventilate and test the atmosphere before entry', 'التهوية وفحص الجو قبل الدخول'], ['adm', 'Assign an attendant and prepare a rescue plan', 'تعيين مراقب وإعداد خطة إنقاذ']],
    noise: [['subs', 'Choose quieter tools or equipment', 'اختيار أدوات أو معدات أقل ضجيجاً'], ['eng', 'Enclose or isolate the noise source', 'عزل مصدر الضجيج أو حجبه'], ['ppe', 'Wear suitable hearing protection', 'ارتداء واقيات سمع مناسبة']],
    lighting: [['eng', 'Install adequate temporary or fixed lighting', 'تركيب إضاءة كافية مؤقتة أو ثابتة'], ['adm', 'Inspect lighting before each shift', 'فحص الإضاءة قبل كل وردية'], ['ppe', 'Use head torches in dark areas', 'استخدام كشافات رأس في الأماكن المظلمة']],
    temperature: [['adm', 'Schedule work in cooler hours and rotate workers', 'جدولة العمل في ساعات أبرد وتدوير العاملين'], ['eng', 'Provide shade, cooling or heating facilities', 'توفير مظلات وتبريد أو تدفئة'], ['adm', 'Provide drinking water and rest breaks', 'توفير مياه شرب وفترات راحة']],
    radiation: [['elim', 'Use non-radiating methods where possible', 'استخدام طرق غير مشعة متى أمكن'], ['eng', 'Apply shielding and restrict access to the area', 'استخدام حواجز واقية وتقييد الدخول للمنطقة'], ['adm', 'Limit exposure time and monitor doses', 'تقليل زمن التعرض ومراقبة الجرعات']],
    biological: [['eng', 'Provide handwashing and disinfection facilities', 'توفير مرافق غسل اليدين والتعقيم'], ['adm', 'Vaccinate and train workers on hygiene', 'تحصين العاملين وتدريبهم على النظافة'], ['ppe', 'Wear gloves, masks and protective clothing', 'ارتداء قفازات وكمامات وملابس واقية']],
    dust: [['eng', 'Use wet methods and local exhaust ventilation', 'استخدام الطرق الرطبة وشفط موضعي'], ['adm', 'Limit the number of workers in the dusty area', 'تقليل عدد العاملين في المنطقة المغبرة'], ['ppe', 'Wear a suitable respirator (FFP/P)', 'ارتداء كمامة تنفس مناسبة (FFP/P)']],
    vibration: [['subs', 'Use low-vibration tools', 'استخدام أدوات قليلة الاهتزاز'], ['adm', 'Rotate tasks and limit trigger time', 'تدوير المهام وتقليل زمن التشغيل'], ['ppe', 'Use anti-vibration gloves', 'استخدام قفازات مضادة للاهتزاز']],
    ergonomic: [['eng', 'Adjust workstation height and layout', 'ضبط ارتفاع وتخطيط مكان العمل'], ['adm', 'Schedule micro-breaks and task rotation', 'جدولة استراحات قصيرة وتدوير المهام'], ['adm', 'Train workers on correct posture', 'تدريب العاملين على الوضعية الصحيحة']],
    stress: [['adm', 'Balance workload and plan realistic deadlines', 'موازنة عبء العمل ووضع مواعيد واقعية'], ['adm', 'Provide supervisor support and open communication', 'توفير دعم المشرف وقنوات تواصل مفتوحة'], ['adm', 'Provide rest periods and welfare facilities', 'توفير فترات راحة ومرافق رعاية']],
    falling: [['eng', 'Install toe boards, debris nets and exclusion zones', 'تركيب حواجز قدم وشبكات ومناطق محظورة'], ['adm', 'Secure tools and materials when working at height', 'تثبيت الأدوات والمواد عند العمل على ارتفاع'], ['ppe', 'Wear safety helmets with chin straps', 'ارتداء خوذات سلامة بحزام للذقن']],
    traffic: [['eng', 'Separate vehicles and pedestrians with barriers', 'فصل المركبات عن المشاة بحواجز'], ['adm', 'Use a traffic management plan and banksmen', 'استخدام خطة إدارة مرور وموجّهين'], ['ppe', 'Wear high-visibility clothing', 'ارتداء ملابس عاكسة عالية الوضوح']],
    violence: [['eng', 'Improve access control and security measures', 'تحسين التحكم بالدخول وإجراءات الأمن'], ['adm', 'Provide conflict-handling training and reporting channels', 'تدريب على التعامل مع النزاعات وقنوات إبلاغ'], ['adm', 'Avoid lone working in high-risk situations', 'تجنب العمل المنفرد في المواقف عالية الخطورة']],
    housekeeping: [['adm', 'Apply a daily clean-as-you-go routine', 'تطبيق روتين تنظيف يومي أثناء العمل'], ['eng', 'Provide waste bins and designated storage areas', 'توفير حاويات نفايات ومناطق تخزين مخصصة'], ['adm', 'Keep walkways and exits clear at all times', 'إبقاء الممرات والمخارج خالية دائماً']]
};

// ---- دوال الحساب والحالة (تُستعمل أيضاً في اللوحة وبطاقات الإجراءات التصحيحية) ----
window.riskRaLevel = (s) => s <= 4 ? 'low' : (s <= 9 ? 'medium' : (s <= 16 ? 'high' : 'critical'));
window.riskRaPill = (lv) => {
    const m = window.RISK_RA_LV[lv] || { en: lv || '-', ar: '', c: '#475569', bg: '#eef3f8' };
    return `<span class="rk-pill" style="background:${m.bg};color:${m.c}">${window.esc(m.en)}${m.ar ? ' - ' + window.esc(m.ar) : ''}</span>`;
};
window.riskRaBadge = (priority) => window.riskRaPill(priority);
window.riskRaStatus = (a) => a.status === 'approved' ? ((a.reviewDue || 0) <= Date.now() ? 'review_due' : 'approved') : (a.status || 'pending');
window.riskRaState = () => {
    window._risk.ra = window._risk.ra || { view: 'list', f: 'all', draft: null, detailId: null };
    return window._risk.ra;
};
// تقييمات معتمدة سارية يمكن ربطها بتصريح (للقائد نفسه)
window.riskRaApprovedList = () => {
    const c = window.riskCtx(), seen = {}, all = [].concat(window._risk.assessments || [], window._risk.raLeaderApproved || []);
    return all.filter(a => a.status === 'approved' && (a.reviewDue || 0) > Date.now() && a.leaderId === c.leaderId && !seen[a.id] && (seen[a.id] = true));
};

// ---- بناء السجل (دالة نقية مطابقة لقواعد risk_assessments) ----
window.riskRaBuild = (d, c, now) => {
    const rows = d.rows.map(r => {
        const h = window.RISK_HAZ.find(x => x.k === r.hk) || {}, sc = r.L * r.S, rs = r.rL * r.rS;
        return {
            hk: r.hk, hz: h.en || r.hk, hzAr: h.ar || '', L: r.L, S: r.S, score: sc, level: window.riskRaLevel(sc),
            ctrls: r.ctrls.map(x => ({ lv: x.lv, t: String(x.t).trim().slice(0, 300) })),
            rL: r.rL, rS: r.rS, rScore: rs, rLevel: window.riskRaLevel(rs)
        };
    });
    const inh = Math.max(...rows.map(r => r.score)), res = Math.max(...rows.map(r => r.rScore));
    const inhLv = window.riskRaLevel(inh), resLv = window.riskRaLevel(res);
    const need = resLv === 'low' ? 'auto' : (resLv === 'medium' ? 'leader' : (resLv === 'high' ? 'owner' : 'master'));
    const self = resLv === 'low' || (resLv === 'medium' && (c.role === 'leader' || c.role === 'owner')) || (resLv === 'high' && c.role === 'owner');
    const data = {
        refNo: 'RA-' + new Date(now).getFullYear() + '-' + String(now).slice(-6),
        companyId: c.companyId || '', leaderId: c.leaderId,
        requesterId: c.uid, requesterName: c.name, requesterRole: c.role,
        activity: String(d.activity).trim().slice(0, 200), location: String(d.location).trim().slice(0, 120),
        workTypeKey: d.workTypeKey || '', persons: String(d.persons || '').trim().slice(0, 200),
        owner: String(d.owner || '').trim().slice(0, 100), due: String(d.due || '').slice(0, 20),
        rows, inherentScore: inh, inherentLevel: inhLv, residualScore: res, residualLevel: resLv,
        needRole: need, status: self ? 'approved' : 'pending', createdAt: now,
        hazId: d.hazId, hazNo: d.hazNo || ''
    };
    if (self) {
        data.approvedAt = now;
        data.approvedBy = resLv === 'low' ? 'auto' : c.name;
        data.approvedByRole = resLv === 'low' ? 'auto' : c.role;
        data.reviewDue = now + window.RISK_RA_REVIEW_DAYS[resLv] * 86400000;
    }
    return data;
};

// ---- تنسيقات إضافية ----
window.riskInjectCss2 = () => {
    if (document.getElementById('rkExtraCss2')) return;
    const st = document.createElement('style'); st.id = 'rkExtraCss2';
    st.textContent = `
#winRiskPermits .rk-sel{background:#fff;border:1px solid #cbd5e1;border-radius:8px;padding:7px 8px;font-size:12px;color:#0b2540;font-weight:700;outline:none;max-width:100%}
#winRiskPermits .rk-inp{background:#fff;border:1px solid #cbd5e1;border-radius:8px;padding:8px 10px;font-size:12.5px;color:#0b2540;font-weight:600;outline:none;width:100%}
#winRiskPermits .rk-inp:focus,#winRiskPermits .rk-sel:focus{border-color:#1f76bd}
#winRiskPermits .rk-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
#winRiskPermits .rk-lab{font-size:10.5px;font-weight:800;color:#486581;margin-bottom:3px;display:block}
#winRiskPermits .rk-ctrl{display:flex;gap:6px;align-items:center;margin-bottom:6px}
#winRiskPermits .rk-sug{font-size:10.5px;font-weight:700;padding:4px 9px;border-radius:999px;background:#eef6fc;border:1px dashed #8fb4d4;color:#1f5f94;text-align:right}
#winRiskPermits .rk-x{width:28px;height:28px;border-radius:8px;background:#fdecec;color:#b91c1c;font-weight:900;flex-shrink:0}
#winRiskPermits .rk-matrix{border-collapse:collapse;font-size:10px;font-weight:900;text-align:center}
#winRiskPermits .rk-matrix td,#winRiskPermits .rk-matrix th{width:34px;height:26px;border:2px solid #fff;color:#0b2540}
#winRiskPermits .rk-tbl{width:100%;border-collapse:collapse;font-size:11.5px}
#winRiskPermits .rk-tbl th{background:#eef3f8;color:#334e68;font-weight:900;padding:7px 8px;text-align:right;border-bottom:1px solid #dbe5ee}
#winRiskPermits .rk-tbl td{padding:8px;border-bottom:1px solid #eef3f8;vertical-align:top;color:#0b2540}`;
    document.head.appendChild(st);
};

// ---- الاستماع للتقييمات ----
window.riskRaListen = () => {
    window.riskScopedListen('risk_assessments', 'own', list => {
        window._risk.assessments = list; window.riskTabsRefresh();
        if (window._risk.tab === 'ra') window.riskRaRender();
    }, 'raUnsubs');
    // العضو يرى تقييمات قائده المعتمدة (لاختيارها في التصريح)
    (window._risk.raUnsubs2 || []).forEach(u => { try { u(); } catch (e) {} });
    window._risk.raUnsubs2 = [];
    const c = window.riskCtx();
    if (c.role === 'member' && c.leaderId) {
        const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'risk_assessments'), where('leaderId', '==', c.leaderId), where('status', '==', 'approved'));
        window._risk.raUnsubs2.push(onSnapshot(q, s => { window._risk.raLeaderApproved = s.docs.map(d => ({ id: d.id, ...d.data() })); }, e => console.warn('ra approved', e)));
    }
};
const _riskShowPrev12 = window.riskOnShow;
window.riskOnShow = async () => { await _riskShowPrev12(); window.riskRaListen(); };
const _riskUnlistenPrev12 = window.riskUnlisten;
window.riskUnlisten = () => { _riskUnlistenPrev12(); ['raUnsubs', 'raUnsubs2'].forEach(k => { (window._risk[k] || []).forEach(u => { try { u(); } catch (e) {} }); window._risk[k] = []; }); };

// ---- المسودة ----
window.riskRaNewDraft = (s) => ({
    hazId: s ? s.id : '', hazNo: s ? (s.refNo || '') : '',
    activity: s ? (s.task || '') : '', location: s ? (s.location || '') : '', workTypeKey: '', persons: '', owner: '', due: '',
    rows: s ? (s.hazards || []).map(hk => ({ hk, L: 3, S: 3, rL: 3, rS: 3, rM: false, ctrls: [] })) : []
});
window.riskRaStart = (s) => {
    const R = window.riskRaState();
    R.draft = window.riskRaNewDraft(s); R.view = 'new';
    window.riskTabSet('ra');
};
window.riskRaNew = () => { const R = window.riskRaState(); R.draft = window.riskRaNewDraft(null); R.view = 'new'; window.riskRaRender(); };
window.riskRaPickStep = (id) => {
    const s = (window._risk.steps || []).find(x => x.id === id);
    if (!window.riskStepValid(s)) return window.showNotif('Clearance expired - الإذن منتهٍ', 'error');
    const R = window.riskRaState(); R.draft = window.riskRaNewDraft(s); window.riskRaRender();
};
window.riskRaCancel = () => { const R = window.riskRaState(); R.view = 'list'; R.draft = null; R.detailId = null; window.riskRaRender(); };
window.riskRaF = (k, v) => { window.riskRaState().draft[k] = v; };
window.riskRaRow = (i, k, v) => {
    const r = window.riskRaState().draft.rows[i]; r[k] = Number(v);
    if ((k === 'L' || k === 'S') && !r.rM) { r.rL = r.L; r.rS = r.S; }
    if (k === 'rL' || k === 'rS') r.rM = true;
    window.riskRaRender();
};
window.riskRaAddCtrl = (i, lv, t) => { window.riskRaState().draft.rows[i].ctrls.push({ lv: lv || 'eng', t: t || '' }); window.riskRaRender(); };
window.riskRaSug = (i, j) => {
    const r = window.riskRaState().draft.rows[i], s = (window.RISK_HAZ_CTRL[r.hk] || [])[j]; if (!s) return;
    window.riskRaAddCtrl(i, s[0], s[1] + ' - ' + s[2]);
};
window.riskRaCtrlSet = (i, j, k, v) => { window.riskRaState().draft.rows[i].ctrls[j][k] = v; };
window.riskRaDelCtrl = (i, j) => { window.riskRaState().draft.rows[i].ctrls.splice(j, 1); window.riskRaRender(); };
window.riskRaDelRow = (i) => { const d = window.riskRaState().draft; d.rows.splice(i, 1); window.riskRaRender(); };

// ---- العرض ----
window.riskRaRender = () => {
    const p = document.getElementById('riskRaPanel'); if (!p) return;
    window.riskInjectCss(); window.riskInjectCss2();
    const R = window.riskRaState();
    if (R.view === 'new' && R.draft) return window.riskRaRenderForm(p);
    if (R.view === 'detail') return window.riskRaRenderDetail(p);
    return window.riskRaRenderList(p);
};
window.riskRaRenderList = (p) => {
    const E = window.esc, R = window.riskRaState(), all = window._risk.assessments || [];
    const fl = [['all', 'All - الكل'], ['pending', 'Pending - بانتظار الاعتماد'], ['approved', 'Approved - معتمد'], ['review_due', 'Review due - المراجعة مستحقة'], ['rejected', 'Rejected - مرفوض']];
    const list = all.filter(a => R.f === 'all' || window.riskRaStatus(a) === R.f);
    const stPill = (a) => { const s = window.riskRaStatus(a), m = { pending: ['Pending - بانتظار الاعتماد', '#b45309', '#fff4e5'], approved: ['Approved - معتمد', '#047857', '#e7f6ee'], review_due: ['Review due - المراجعة مستحقة', '#c2410c', '#ffece0'], rejected: ['Rejected - مرفوض', '#b91c1c', '#fdecec'] }[s] || [s, '#475569', '#eef3f8']; return `<span class="rk-pill" style="background:${m[2]};color:${m[1]}">${m[0]}</span>`; };
    const matrix = (() => {
        const col = (s) => ({ low: '#bfe6cf', medium: '#fde7b0', high: '#fbc6a3', critical: '#f5a3a3' })[window.riskRaLevel(s)];
        let h = '<table class="rk-matrix"><tr><th></th>' + [1, 2, 3, 4, 5].map(s => `<th>S${s}</th>`).join('') + '</tr>';
        for (let l = 5; l >= 1; l--) h += `<tr><th>L${l}</th>` + [1, 2, 3, 4, 5].map(s => `<td style="background:${col(l * s)}">${l * s}</td>`).join('') + '</tr>';
        return h + '</table>';
    })();
    p.innerHTML = `
        <div class="rk-card">
            <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start">
                <div><p class="rk-h1">Step 2 · Risk Assessment - الخطوة 2 · تقييم المخاطر</p>
                <p class="rk-sub">Score = Likelihood × Severity. The residual risk decides who approves. - الدرجة = الاحتمالية × الشدة، والخطر المتبقي يحدد جهة الاعتماد.</p></div>
                <button class="rk-btn" onclick="window.riskRaNew()">➕ New assessment - تقييم جديد</button>
            </div>
            <div class="rk-chain">${window.RISK_CHAIN.map(s => `<div class="rk-step${s.n === 2 ? ' cur' : (s.n < 2 ? ' done' : '')}"><div class="s0">STEP ${s.n} · الخطوة ${s.n}</div><div class="s1">${E(s.en)}</div><div class="s2">${E(s.ar)}</div></div>`).join('')}</div>
        </div>
        <div class="rk-chips">${fl.map(([k, l]) => `<button class="rk-chip${R.f === k ? ' on' : ''}" onclick="window.riskRaState().f='${k}';window.riskRaRender()">${E(l)}</button>`).join('')}</div>
        <div class="rk-card">${list.length ? list.map(a => `
            <div class="rk-row">
                <div style="min-width:0"><p class="rk-en" style="font-size:12.5px">${E(a.refNo || a.id)} · ${E(a.activity || '')}</p>
                <p class="rk-ar" style="color:#486581">${E(a.location || '')} · ${E(a.requesterName || '')}${a.reviewDue ? ' · Review - مراجعة: ' + new Date(a.reviewDue).toLocaleDateString('ar-SA') : ''}</p></div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">${window.riskRaPill(a.residualLevel)}${stPill(a)}
                    <button class="rk-btn2" onclick="window.riskRaState().view='detail';window.riskRaState().detailId='${a.id}';window.riskRaRender()">Open - فتح</button></div>
            </div>`).join('') : '<p class="rk-sub">No assessments - لا توجد تقييمات</p>'}</div>
        <div class="rk-card"><p class="rk-h1" style="font-size:13px">Risk matrix - مصفوفة المخاطر</p><div style="overflow-x:auto;margin-top:8px">${matrix}</div>
            <p class="rk-sub" style="margin-top:8px">1–4 Low - منخفض · 5–9 Medium - متوسط · 10–16 High - مرتفع · 17–25 Critical - حرج</p></div>`;
};

window.riskRaRenderForm = (p) => {
    const E = window.esc, R = window.riskRaState(), d = R.draft;
    if (!d.hazId) {
        const ok = (window._risk.steps || []).filter(s => s.stepKey === 'hazid' && window.riskStepValid(s));
        p.innerHTML = `<div class="rk-card"><p class="rk-h1">New assessment - تقييم جديد</p>
            <p class="rk-sub">Choose a valid Step 1 clearance first. - اختر أولاً إذن الخطوة 1 ساري المفعول.</p>
            ${ok.length ? ok.map(s => `<div class="rk-row"><div><p class="rk-en" style="font-size:12.5px">${E(s.refNo || s.id)} · ${E(s.location || '')}</p><p class="rk-ar" style="color:#486581">${E(s.task || '')} · ${(s.hazards || []).length} hazards - أخطار</p></div>
                <button class="rk-btn2" onclick="window.riskRaPickStep('${s.id}')">Use - استخدام</button></div>`).join('')
                : `<p class="rk-sub" style="margin:10px 0">No valid clearance. Complete Step 1 first. - لا يوجد إذن ساري، أكمل الخطوة 1 أولاً.</p><button class="rk-btn" onclick="window.riskTabSet('haz')">🔎 Go to Step 1 - الذهاب للخطوة 1</button>`}
            <div style="margin-top:12px"><button class="rk-btn2" onclick="window.riskRaCancel()">← Back - رجوع</button></div></div>`;
        return;
    }
    const lik = (sel, f, i) => `<select class="rk-sel" onchange="window.riskRaRow(${i},'${f}',this.value)">${window.RISK_RA_LIK.map((x, n) => `<option value="${n + 1}"${sel === n + 1 ? ' selected' : ''}>${n + 1} · ${x[0]} - ${x[1]}</option>`).join('')}</select>`;
    const sev = (sel, f, i) => `<select class="rk-sel" onchange="window.riskRaRow(${i},'${f}',this.value)">${window.RISK_RA_SEV.map((x, n) => `<option value="${n + 1}"${sel === n + 1 ? ' selected' : ''}>${n + 1} · ${x[0]} - ${x[1]}</option>`).join('')}</select>`;
    const rowsHtml = d.rows.map((r, i) => {
        const h = window.RISK_HAZ.find(x => x.k === r.hk) || {}, sc = r.L * r.S, rs = r.rL * r.rS;
        const sugs = (window.RISK_HAZ_CTRL[r.hk] || []).map((s, j) => `<button class="rk-sug" onclick="window.riskRaSug(${i},${j})">+ ${E(s[1])}<br>${E(s[2])}</button>`).join('');
        const ctrls = r.ctrls.map((c, j) => `<div class="rk-ctrl"><select class="rk-sel" onchange="window.riskRaCtrlSet(${i},${j},'lv',this.value)">${Object.entries(window.RISK_RA_CTRL_LV).map(([k, v]) => `<option value="${k}"${c.lv === k ? ' selected' : ''}>${v[0]} - ${v[1]}</option>`).join('')}</select>
            <input class="rk-inp" value="${E(c.t)}" oninput="window.riskRaCtrlSet(${i},${j},'t',this.value)" placeholder="Control measure - الضابط"><button class="rk-x" onclick="window.riskRaDelCtrl(${i},${j})">✕</button></div>`).join('');
        return `<div class="rk-card">
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">
                <div><p class="rk-en">${h.ic || ''} ${E(h.en || r.hk)}</p><p class="rk-ar">${E(h.ar || '')}</p></div>
                <button class="rk-x" title="Remove - حذف" onclick="window.riskRaDelRow(${i})">✕</button>
            </div>
            <p class="rk-lab" style="margin-top:10px">① Inherent risk (before controls) - الخطر الكامن (قبل الضوابط) ${window.riskRaPill(window.riskRaLevel(sc))} <b>${sc}</b></p>
            <div class="rk-two"><div><span class="rk-lab">Likelihood - الاحتمالية</span>${lik(r.L, 'L', i)}</div><div><span class="rk-lab">Severity - الشدة</span>${sev(r.S, 'S', i)}</div></div>
            <p class="rk-lab" style="margin-top:12px">② Controls (hierarchy) - الضوابط (هرم الضوابط)</p>
            ${ctrls}<div style="display:flex;flex-wrap:wrap;gap:6px;margin:6px 0"><button class="rk-btn2" onclick="window.riskRaAddCtrl(${i})">+ Add control - إضافة ضابط</button></div>
            <div style="display:flex;flex-wrap:wrap;gap:6px">${sugs}</div>
            <p class="rk-lab" style="margin-top:12px">③ Residual risk (after controls) - الخطر المتبقي (بعد الضوابط) ${window.riskRaPill(window.riskRaLevel(rs))} <b>${rs}</b></p>
            <div class="rk-two"><div><span class="rk-lab">Likelihood - الاحتمالية</span>${lik(r.rL, 'rL', i)}</div><div><span class="rk-lab">Severity - الشدة</span>${sev(r.rS, 'rS', i)}</div></div>
        </div>`;
    }).join('');
    const res = d.rows.length ? Math.max(...d.rows.map(r => r.rL * r.rS)) : 0, resLv = res ? window.riskRaLevel(res) : 'low';
    const c = window.riskCtx();
    const self = resLv === 'low' || (resLv === 'medium' && (c.role === 'leader' || c.role === 'owner')) || (resLv === 'high' && c.role === 'owner');
    const who = { low: 'Auto - تلقائي', medium: 'Team leader - قائد الفريق', high: 'Company owner - مالك الشركة', critical: 'General manager - المدير العام' }[resLv];
    const wt = (window.RISK_WORK_TYPES || []).map(t => `<option value="${t.key}"${d.workTypeKey === t.key ? ' selected' : ''}>${E(t.label)}</option>`).join('');
    p.innerHTML = `
        <div class="rk-card"><p class="rk-h1">New assessment - تقييم جديد · ${E(d.hazNo)}</p>
            <div class="rk-two" style="margin-top:10px">
                <div><span class="rk-lab">Activity - النشاط *</span><input class="rk-inp" value="${E(d.activity)}" oninput="window.riskRaF('activity',this.value)"></div>
                <div><span class="rk-lab">Location - الموقع *</span><input class="rk-inp" value="${E(d.location)}" oninput="window.riskRaF('location',this.value)"></div>
                <div><span class="rk-lab">Work type - نوع العمل</span><select class="rk-sel" style="width:100%" onchange="window.riskRaF('workTypeKey',this.value)"><option value="">—</option>${wt}</select></div>
                <div><span class="rk-lab">Persons exposed - المعرَّضون</span><input class="rk-inp" value="${E(d.persons)}" oninput="window.riskRaF('persons',this.value)"></div>
                <div><span class="rk-lab">Responsible - المسؤول</span><input class="rk-inp" value="${E(d.owner)}" oninput="window.riskRaF('owner',this.value)"></div>
                <div><span class="rk-lab">Due date - موعد التنفيذ</span><input class="rk-inp" type="date" value="${E(d.due)}" oninput="window.riskRaF('due',this.value)"></div>
            </div></div>
        ${rowsHtml || '<div class="rk-card"><p class="rk-sub">No hazards - لا توجد أخطار</p></div>'}
        <div class="rk-bar">
            <div><p class="rk-en" style="font-size:13px">Overall residual risk: ${window.RISK_RA_LV[resLv].en} (${res})</p>
            <p class="rk-ar" style="color:#486581">الخطر المتبقي الإجمالي: ${window.RISK_RA_LV[resLv].ar} · ${self ? 'Self-approval - اعتماد ذاتي' : 'Approval by - الاعتماد من: ' + who}</p></div>
            <div style="display:flex;gap:8px"><button class="rk-btn2" onclick="window.riskRaCancel()">Cancel - إلغاء</button>
            <button class="rk-btn" onclick="window.riskRaSubmit()">${self ? '✅ Approve & issue - اعتماد وإصدار' : '📨 Submit for approval - إرسال للاعتماد'}</button></div>
        </div>`;
};

// ---- الحفظ ----
window.riskRaSubmit = async () => {
    const R = window.riskRaState(), d = R.draft, c = window.riskCtx();
    if (!d) return;
    if (c.role === 'master') return window.showNotif('Assessments are created by field accounts - يُنشئ التقييم حساب ميداني', 'error');
    const step = (window._risk.steps || []).find(s => s.id === d.hazId);
    if (!window.riskStepValid(step)) return window.showNotif('Step 1 clearance is not valid - إذن الخطوة 1 غير ساري', 'error');
    if (d.activity.trim().length < 2 || d.location.trim().length < 2) return window.showNotif('Activity and location are required - النشاط والموقع مطلوبان', 'error');
    if (!d.rows.length) return window.showNotif('Add at least one hazard - أضف خطراً واحداً على الأقل', 'error');
    for (const r of d.rows) {
        const sc = r.L * r.S, rs = r.rL * r.rS, h = window.RISK_HAZ.find(x => x.k === r.hk) || {};
        if (rs > sc) return window.showNotif('Residual risk cannot exceed inherent risk - الخطر المتبقي لا يتجاوز الكامن: ' + (h.ar || r.hk), 'error');
        if (sc >= 5 && !r.ctrls.some(x => String(x.t).trim().length >= 3)) return window.showNotif('Add at least one control - أضف ضابطاً واحداً على الأقل: ' + (h.ar || r.hk), 'error');
        if (r.ctrls.some(x => String(x.t).trim().length < 3)) return window.showNotif('Complete or remove empty controls - أكمل الضوابط الفارغة أو احذفها', 'error');
    }
    const data = window.riskRaBuild(d, c, Date.now());
    try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_assessments', 'RA-' + data.createdAt), data);
        window.logActivity?.('risk_ra', 'تقييم مخاطر ' + data.refNo);
        window.showNotif((data.status === 'approved' ? '✅ Assessment approved - اعتُمد التقييم ' : '📨 Sent for approval - أُرسل للاعتماد ') + data.refNo, 'success');
        R.view = 'list'; R.draft = null; window.riskRaRender();
    } catch (e) {
        console.warn('riskRaSubmit', e);
        window.showNotif('❌ Could not save (check rules) - تعذر الحفظ، راجع القواعد', 'error');
    }
};

// ---- التفاصيل والاعتماد ----
window.riskRaRenderDetail = (p) => {
    const E = window.esc, R = window.riskRaState(), a = (window._risk.assessments || []).find(x => x.id === R.detailId);
    if (!a) { R.view = 'list'; return window.riskRaRenderList(p); }
    const st = window.riskRaStatus(a), canAct = window.riskCanApprove(a);
    const rows = (a.rows || []).map(r => `<tr><td><div class="rk-en" style="font-size:12px">${E(r.hz || r.hk)}</div><div class="rk-ar" style="font-size:11.5px">${E(r.hzAr || '')}</div></td>
        <td>${window.riskRaPill(r.level)} ${r.score}</td>
        <td>${(r.ctrls || []).map(x => `<div style="margin-bottom:3px"><b>${E((window.RISK_RA_CTRL_LV[x.lv] || [x.lv])[0])}</b>: ${E(x.t)}</div>`).join('') || '—'}</td>
        <td>${window.riskRaPill(r.rLevel)} ${r.rScore}</td></tr>`).join('');
    p.innerHTML = `
        <div class="rk-card"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap">
            <div><p class="rk-h1">${E(a.refNo || a.id)} · ${E(a.activity || '')}</p><p class="rk-sub">${E(a.location || '')} · ${E(a.requesterName || '')} · Hazard clearance - إذن الأخطار: ${E(a.hazNo || '—')}</p></div>
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">${window.riskRaPill(a.residualLevel)}<span class="rk-pill" style="background:#eef3f8;color:#334e68">${E(st)}</span></div></div>
            ${a.persons ? `<p class="rk-sub">Persons - المعرَّضون: ${E(a.persons)}</p>` : ''}${a.owner ? `<p class="rk-sub">Responsible - المسؤول: ${E(a.owner)}${a.due ? ' · ' + E(a.due) : ''}</p>` : ''}
            ${a.reviewDue ? `<p class="rk-sub">Review due - المراجعة: ${new Date(a.reviewDue).toLocaleDateString('ar-SA')} · Approved by - اعتمده: ${E(a.approvedBy || '')}</p>` : ''}
            ${a.rejectReason ? `<p class="rk-sub" style="color:#b91c1c">Rejected - مرفوض: ${E(a.rejectReason)}</p>` : ''}</div>
        <div class="rk-card" style="overflow-x:auto"><table class="rk-tbl"><tr><th>Hazard - الخطر</th><th>Inherent - الكامن</th><th>Controls - الضوابط</th><th>Residual - المتبقي</th></tr>${rows}</table></div>
        <div class="rk-bar"><button class="rk-btn2" onclick="window.riskRaCancel()">← Back - رجوع</button>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${canAct ? `<input id="riskRaRejectReason" class="rk-inp" style="width:200px" placeholder="Reject reason - سبب الرفض"><button class="rk-btn2" style="color:#b91c1c" onclick="window.riskRaReject('${a.id}')">Reject - رفض</button><button class="rk-btn" onclick="window.riskRaApprove('${a.id}')">✅ Approve - اعتماد</button>` : ''}
            ${st === 'approved' ? `<button class="rk-btn" onclick="window.riskRaUse('${a.id}')">Step 6 · Permit to work → تصريح العمل</button>` : ''}
            </div></div>`;
};
window.riskRaApprove = async (id) => {
    const a = (window._risk.assessments || []).find(x => x.id === id);
    if (!window.riskCanApprove(a)) return window.showNotif('Not authorised - لا تملك صلاحية الاعتماد', 'error');
    const c = window.riskCtx(), now = Date.now();
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_assessments', id), {
            status: 'approved', approvedAt: now, approvedBy: c.name, approvedByRole: c.role,
            reviewDue: now + window.RISK_RA_REVIEW_DAYS[a.residualLevel] * 86400000
        });
        window.showNotif('✅ Approved - تم الاعتماد ' + (a.refNo || ''), 'success');
        window.riskRaCancel();
    } catch (e) { console.warn('riskRaApprove', e); window.showNotif('❌ Could not approve - تعذر الاعتماد', 'error'); }
};
window.riskRaReject = async (id) => {
    const a = (window._risk.assessments || []).find(x => x.id === id);
    if (!window.riskCanApprove(a)) return window.showNotif('Not authorised - لا تملك صلاحية الرفض', 'error');
    const reason = (document.getElementById('riskRaRejectReason')?.value || '').trim();
    if (reason.length < 3) return window.showNotif('Reject reason required - سبب الرفض مطلوب', 'error');
    const c = window.riskCtx();
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_assessments', id), {
            status: 'rejected', rejectReason: reason, rejectedAt: Date.now(), approvedBy: c.name, approvedByRole: c.role
        });
        window.showNotif('Rejected - تم الرفض', 'success');
        window.riskRaCancel();
    } catch (e) { console.warn('riskRaReject', e); window.showNotif('❌ Could not reject - تعذر الرفض', 'error'); }
};
window.riskRaUse = (id) => { window._risk.wizRaId = id; window.riskNewPermit(); };

// ---- الخطوة 6: ربط التصريح بتقييم معتمد (للأعمال المتوسطة فما فوق) ----
const _riskWizReadPrev14 = window.riskWizRead;
window.riskWizRead = () => {
    _riskWizReadPrev14();
    const w = window._risk.wiz, s = document.getElementById('riskF_ra');
    if (w && s) w.raId = s.value;
};
const _riskWizRenderPrev14 = window.riskWizRender;
window.riskWizRender = () => {
    _riskWizRenderPrev14();
    const w = window._risk.wiz; if (!w || w.step !== 2) return;
    const t = window.riskWizType(); if (!t || t.level === 'low' || document.getElementById('riskRaPick')) return;
    const list = window.riskRaApprovedList();
    if (!w.raId && window._risk.wizRaId && list.some(a => a.id === window._risk.wizRaId)) w.raId = window._risk.wizRaId;
    const opts = list.map(a => `<option value="${a.id}"${w.raId === a.id ? ' selected' : ''}>${window.esc(a.refNo)} · ${window.esc(a.activity || '')} · ${window.RISK_RA_LV[a.residualLevel] ? window.RISK_RA_LV[a.residualLevel].en : ''}</option>`).join('');
    const box = `<div id="riskRaPick" class="mb-3 rounded-xl p-3" style="background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.35);">
        <p class="text-sky-200 text-xs font-black mb-2">🛡️ Approved risk assessment (required) - تقييم مخاطر معتمد (مطلوب) *</p>
        ${list.length ? `<select id="riskF_ra" class="erg-input lux-field-input text-right w-full"><option value="">— Select - اختر —</option>${opts}</select>`
            : '<p class="text-amber-300 text-xs font-bold">No approved assessment. Complete Steps 1–2 first. - لا يوجد تقييم معتمد، أكمل الخطوتين 1 و2 أولاً.</p>'}</div>`;
    document.getElementById('riskWizBody')?.insertAdjacentHTML('afterbegin', box);
};
const _riskWizNextPrev14 = window.riskWizNext;
window.riskWizNext = () => {
    const w = window._risk.wiz;
    if (w && w.step === 2) {
        window.riskWizRead();
        const t = window.riskWizType();
        if (t && t.level !== 'low' && !window.riskRaApprovedList().some(a => a.id === w.raId)) return window.showNotif('Select an approved risk assessment - اختر تقييم مخاطر معتمداً', 'error');
    }
    _riskWizNextPrev14();
};
const _riskNewPermitPrev14 = window.riskNewPermit;
window.riskNewPermit = () => { _riskNewPermitPrev14(); const w = window._risk.wiz; if (w && window._risk.wizRaId) w.raId = window._risk.wizRaId; window._risk.wizRaId = ''; };

// نسخة riskSubmit مع assessmentId (القواعد تشترطه لغير المنخفض)
window.riskSubmit = async () => {
    const w = window._risk.wiz, t = window.riskWizType();
    if (!w || !t) return;
    const ov = w.isOverride === true;
    const bad = w.conds.filter(x => x.s === 'no').length;
    if (w.conds.some(x => !x.s)) return window.showNotif('توجد شروط بلا إجابة', 'error');
    if (bad && !ov) return window.showNotif('توجد شروط غير مستوفاة', 'error');
    if (ov && (w.override || '').trim().length < 10) return window.showNotif('سبب التجاوز مطلوب', 'error');
    const ra = window.riskRaApprovedList().find(a => a.id === w.raId);
    if (t.level !== 'low' && !ra) return window.showNotif('Select an approved risk assessment - اختر تقييم مخاطر معتمداً', 'error');
    const c = window.riskCtx(), now = Date.now();
    const self = ov ? window.riskAuthOverride(t.level, c.role) : window.riskAuth(t.level, c.role);
    const hrs = Number(window._risk.validityHours) || window.RISK_DEFAULT_VALIDITY_H;
    const need = ov ? (t.level === 'critical' ? 'master' : 'owner')
        : (t.level === 'low' ? 'auto' : (t.level === 'medium' ? 'leader' : (t.level === 'high' ? 'owner' : 'master')));
    const data = {
        permitNo: 'PTW-' + new Date().getFullYear() + '-' + Math.random().toString(36).substring(2, 8).toUpperCase(),
        companyId: c.companyId, leaderId: c.leaderId,
        requesterId: c.uid, requesterName: c.name, requesterRole: c.role,
        workTypeKey: t.key, workTypeLabel: t.label, level: t.level, needRole: need,
        location: w.location.trim(), task: w.task.trim(), description: w.desc.trim(), workers: w.workers.trim(),
        conditions: w.conds.map(x => ({ text: x.t, status: x.s })),
        validityHours: hrs, createdAt: now
    };
    if (ra) { data.assessmentId = ra.id; data.assessmentNo = ra.refNo || ''; }
    if (window._risk._permitExtra) Object.assign(data, window._risk._permitExtra);
    if (ov) { data.overrideRequested = true; data.overrideReason = w.override.trim(); }
    if (self) {
        data.status = 'approved'; data.issuedAt = now; data.approvedAt = now; data.expiresAt = now + hrs * 3600000;
        data.approvedBy = (t.level === 'low' && !ov) ? 'auto' : c.name; data.approvedByRole = (t.level === 'low' && !ov) ? 'auto' : c.role;
    } else {
        data.status = 'pending';
    }
    try {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'risk_permits'), data);
        window.riskWizClose();
        window.showNotif(self ? '✅ صدر التصريح ' + data.permitNo : '📨 أُرسل الطلب للاعتماد', 'success');
    } catch (e) {
        console.error('risk submit', e);
        window.showNotif('تعذر حفظ التصريح، تحقق من الصلاحيات', 'error');
    }
};



// ===== الخطوات 3 و4 و5 من سلسلة البوابات: JSA + إجراء العمل الآمن + فحص معدات الوقاية (محرك قوائم فحص ثنائي اللغة) =====
// بند: [المعرّف، English، العربية، علامات: c = حرج (لا يُقبل N/A) | n = يُقبل N/A]
window.RISK_CK = {
    jsa: { key: 'jsa', no: 3, pre: 'JSA', tab: 'ck_jsa', next: 'swp', jobSteps: true,
        title: ['Job Safety Analysis (JSA)', 'تحليل سلامة المهمة (JSA)'],
        intro: ['Break the job into steps, identify the hazard of each step and assign its control.', 'قسّم المهمة إلى خطوات، وحدّد خطر كل خطوة، وعيّن ضابطها.'],
        sections: [
            { id: 'A', c: '#1f76bd', t: ['Preparation', 'التحضير'], i: [
                ['a1', 'Risk assessment / JSA prepared and communicated', 'تم إعداد تقييم المخاطر / تحليل سلامة المهمة وإبلاغه', 'c'],
                ['a2', 'Job broken down into sequential steps', 'تم تقسيم المهمة إلى خطوات متسلسلة', 'c'],
                ['a3', 'Hazards identified for every step', 'تم تحديد الأخطار لكل خطوة', 'c'],
                ['a4', 'Controls assigned following the hierarchy of controls', 'تم تحديد الضوابط وفق هرم الضوابط', 'c'],
                ['a5', 'A responsible person is assigned for each control', 'تم تعيين مسؤول عن كل ضابط', '']] },
            { id: 'B', c: '#16a34a', t: ['Team briefing', 'إحاطة الفريق'], i: [
                ['b1', 'Toolbox talk conducted and documented', 'تم عقد اجتماع سلامة قبل العمل وتوثيقه', 'c'],
                ['b2', 'All workers understand their roles and stop-work authority', 'يفهم جميع العاملين أدوارهم وصلاحية إيقاف العمل', 'c'],
                ['b3', 'Workers understand emergency alarms and evacuation routes', 'يفهم العاملون إنذارات الطوارئ ومسارات الإخلاء', ''],
                ['b4', 'Language or communication barriers have been addressed', 'تمت معالجة عوائق اللغة أو التواصل', 'n']] },
            { id: 'C', c: '#d97706', t: ['Site conditions', 'ظروف الموقع'], i: [
                ['c1', 'Weather, lighting and access conditions assessed', 'تم تقييم الطقس والإضاءة وظروف الوصول', ''],
                ['c2', 'Simultaneous activities nearby are coordinated', 'تم تنسيق الأنشطة المتزامنة القريبة', 'n'],
                ['c3', 'Emergency access and escape routes are clear', 'مداخل الطوارئ ومسارات الهروب خالية', 'c']] },
            { id: 'D', c: '#7c3aed', t: ['Review', 'المراجعة'], i: [
                ['d1', 'JSA will be reviewed if the task or conditions change', 'سيُراجع التحليل عند تغيّر المهمة أو الظروف', ''],
                ['d2', 'Lessons from similar previous tasks were considered', 'أُخذت في الاعتبار دروس مهام مشابهة سابقة', 'n']] }
        ] },
    swp: { key: 'swp', no: 4, pre: 'SWP', tab: 'ck_swp', next: 'ppe',
        title: ['Safe Work Procedure (SWP)', 'إجراء العمل الآمن (SWP)'],
        intro: ['Confirm the written procedure, controls, competence and emergency arrangements before work starts.', 'تأكد من الإجراء المكتوب والضوابط والكفاءة وترتيبات الطوارئ قبل بدء العمل.'],
        sections: [
            { id: 'A', c: '#1f76bd', t: ['Documentation', 'التوثيق'], i: [
                ['a1', 'Method statement approved for high-risk activities', 'تم اعتماد بيان طريقة العمل للأنشطة عالية الخطورة', 'c'],
                ['a2', 'Site-specific EHS plan and emergency arrangements available', 'خطة السلامة الخاصة بالموقع وترتيبات الطوارئ متوفرة', 'c'],
                ['a3', 'Safe work procedure communicated to all workers', 'تم إبلاغ العاملين بإجراء العمل الآمن', 'c'],
                ['a4', 'Safety data sheets (SDS) available for hazardous chemicals', 'صحائف بيانات السلامة (SDS) متوفرة للمواد الكيميائية الخطرة', 'n']] },
            { id: 'B', c: '#ea580c', t: ['Sequence and controls', 'التسلسل والضوابط'], i: [
                ['b1', 'Step-by-step sequence and hold points are defined', 'تسلسل الخطوات ونقاط التوقف محددة', 'c'],
                ['b2', 'Tools, equipment and access means are inspected and fit for use', 'الأدوات والمعدات ووسائل الوصول مفحوصة وصالحة للاستخدام', 'c'],
                ['b3', 'Isolation, lockout and tagout applied before relevant work', 'تم تطبيق العزل والقفل والوسم قبل الأعمال المعنية', 'n'],
                ['b4', 'Exclusion zones and barricades are in place', 'مناطق الحظر والحواجز قائمة', '']] },
            { id: 'C', c: '#16a34a', t: ['Competence and supervision', 'الكفاءة والإشراف'], i: [
                ['c1', 'Workers are trained and competent for the assigned tasks', 'العاملون مدرَّبون ومؤهلون للمهام المسندة', 'c'],
                ['c2', 'Authorized operators and riggers are identified and verified', 'المشغلون والمعلقون المعتمدون محددون ومتحقق منهم', 'n'],
                ['c3', 'A competent supervisor is present during the work', 'مشرف مؤهل موجود أثناء العمل', 'c']] },
            { id: 'D', c: '#dc2626', t: ['Emergency and stop-work', 'الطوارئ وإيقاف العمل'], i: [
                ['d1', 'First aiders and rescue arrangements are available', 'المسعفون وترتيبات الإنقاذ متوفرة', 'c'],
                ['d2', 'Unsafe work is stopped and immediate hazards are controlled', 'يُوقف العمل غير الآمن وتُضبط الأخطار الفورية', 'c'],
                ['d3', 'Stop-work conditions are defined and understood', 'شروط إيقاف العمل محددة ومفهومة', '']] }
        ] },
    ppe: { key: 'ppe', no: 5, pre: 'PPE', tab: 'ck_ppe', next: 'ptw',
        title: ['PPE Compliance Check', 'فحص الالتزام بمعدات الوقاية'],
        intro: ['Verify the right protective equipment is available, fitted and in good condition.', 'تحقق من توفر معدات الوقاية المناسبة ومقاسها وسلامتها.'],
        sections: [
            { id: 'A', c: '#f59e0b', t: ['Protective equipment', 'معدات الوقاية'], i: [
                ['a1', 'Safety helmets and safety footwear worn correctly', 'تُلبس خوذات السلامة وأحذية السلامة بشكل صحيح', 'c'],
                ['a2', 'Suitable eye and face protection provided', 'توفير حماية مناسبة للعين والوجه', 'c'],
                ['a3', 'Task-appropriate gloves and respiratory protection used', 'استخدام قفازات وحماية تنفسية مناسبة للمهمة', 'c'],
                ['a4', 'High-visibility clothing worn where required', 'ارتداء ملابس عاكسة حيث يلزم', 'n'],
                ['a5', 'Hearing protection provided where noise is high', 'توفير واقيات سمع حيث الضجيج عالٍ', 'n'],
                ['a6', 'Full-body harness and fall-arrest equipment inspected', 'فحص حزام الجسم الكامل ومعدات إيقاف السقوط', 'n']] },
            { id: 'B', c: '#1f76bd', t: ['Condition and training', 'الحالة والتدريب'], i: [
                ['b1', 'PPE is suitable, serviceable and replaced when defective', 'معدات الوقاية مناسبة وصالحة وتُستبدل عند التلف', 'c'],
                ['b2', 'PPE size and fit are correct for each worker', 'مقاس معدات الوقاية مناسب لكل عامل', ''],
                ['b3', 'Workers are trained in the use and care of PPE', 'العاملون مدرَّبون على استخدام معدات الوقاية والعناية بها', '']] }
        ] }
};
window.RISK_CK_VALID_DAYS = 7;

// ---- إدارة الحالة ----
window.riskCkState = (k) => {
    window._risk.ck = window._risk.ck || {};
    window._risk.ck[k] = window._risk.ck[k] || { raId: '', items: {}, jobSteps: [], notes: '' };
    return window._risk.ck[k];
};
window.riskCkItems = (k) => window.RISK_CK[k].sections.reduce((a, s) => a.concat(s.i.map(x => ({ id: x[0], en: x[1], ar: x[2], crit: x[3] === 'c', sec: s.id }))), []);
// صلاحية الاكتمال: كل البنود مُجاب عنها، لا NOT OK، والحرجة لا تقبل N/A
window.riskCkCheck = (k, st) => {
    const items = window.riskCkItems(k), cfg = window.RISK_CK[k];
    if (!st.raId) return { ok: false, msg: 'Select an approved risk assessment - اختر تقييم مخاطر معتمداً' };
    for (const it of items) {
        const a = st.items[it.id];
        if (!a || !a.s) return { ok: false, msg: 'Answer all items - أجب عن كل البنود' };
        if (a.s === 'no') return { ok: false, msg: 'Resolve NOT OK items before issuing - عالج البنود غير المستوفاة قبل الإصدار' };
        if (a.s === 'na' && it.crit) return { ok: false, msg: 'A critical item cannot be N/A - البند الحرج لا يقبل N/A' };
    }
    if (cfg.jobSteps) {
        const good = st.jobSteps.filter(r => (r.s || '').trim().length >= 3 && (r.h || '').trim().length >= 3 && (r.c || '').trim().length >= 3);
        if (!good.length) return { ok: false, msg: 'Add at least one complete job step - أضف خطوة مهمة واحدة مكتملة على الأقل' };
        if (good.length !== st.jobSteps.length) return { ok: false, msg: 'Complete or remove empty job steps - أكمل خطوات المهمة الفارغة أو احذفها' };
    }
    return { ok: true, msg: '' };
};
window.riskCkCounts = (k, st) => {
    let ok = 0, no = 0, na = 0;
    window.riskCkItems(k).forEach(it => { const a = st.items[it.id]; if (a && a.s === 'ok') ok++; else if (a && a.s === 'no') no++; else if (a && a.s === 'na') na++; });
    return { ok, no, na, score: (ok + no) ? Math.round(ok / (ok + no) * 100) : 100 };
};
// بناء سجل الإذن (دالة نقية مطابقة لقواعد risk_steps)
window.riskCkBuild = (k, st, ra, c, now) => {
    const cfg = window.RISK_CK[k], n = window.riskCkCounts(k, st);
    const data = {
        refNo: cfg.pre + '-' + new Date(now).getFullYear() + '-' + String(now).slice(-6),
        stepKey: k, companyId: c.companyId || '', leaderId: c.leaderId,
        requesterId: c.uid, requesterName: c.name, requesterRole: c.role,
        location: String(ra.location || '').slice(0, 120), task: String(ra.activity || '').slice(0, 200),
        assessmentId: ra.id, hazId: ra.hazId || '',
        items: window.riskCkItems(k).map(it => { const a = st.items[it.id]; const o = { id: it.id, s: a.s }; if (a.n && String(a.n).trim()) o.n = String(a.n).trim().slice(0, 200); return o; }),
        okCount: n.ok, noCount: n.no, naCount: n.na, score: n.score,
        notes: String(st.notes || '').trim().slice(0, 500),
        status: 'issued', createdAt: now, validUntil: now + window.RISK_CK_VALID_DAYS * 86400000
    };
    if (cfg.jobSteps) data.jobSteps = st.jobSteps.slice(0, 12).map(r => ({ s: r.s.trim().slice(0, 200), h: r.h.trim().slice(0, 200), c: r.c.trim().slice(0, 300) }));
    return data;
};

// ---- تنسيقات ----
window.riskInjectCss3 = () => {
    if (document.getElementById('rkExtraCss3')) return;
    const st = document.createElement('style'); st.id = 'rkExtraCss3';
    st.textContent = `
#winRiskPermits .rk-sect{display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:10px;color:#fff;font-weight:900;font-size:12.5px;margin:14px 0 4px}
#winRiskPermits .rk-ck{padding:10px 2px;border-bottom:1px solid #eef3f8}
#winRiskPermits .rk-ck-b{display:flex;gap:6px;margin-top:6px;flex-wrap:wrap}
#winRiskPermits .rk-yn{padding:6px 14px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;font-size:11px;font-weight:900;color:#475569}
#winRiskPermits .rk-yn.ok{background:#e7f6ee;border-color:#047857;color:#047857}
#winRiskPermits .rk-yn.no{background:#fdecec;border-color:#b91c1c;color:#b91c1c}
#winRiskPermits .rk-yn.na{background:#eef3f8;border-color:#64748b;color:#334e68}
#winRiskPermits .rk-req{color:#b91c1c;font-weight:900}`;
    document.head.appendChild(st);
};

// ---- المعالجات ----
window.riskCkStart = (k, raId) => { window.riskCkState(k).raId = raId; window.riskTabSet(window.RISK_CK[k].tab); };
window.riskCkSelRa = (k, id) => { window.riskCkState(k).raId = id; window.riskCkRender(k); };
window.riskCkSet = (k, id, s) => { const st = window.riskCkState(k); st.items[id] = Object.assign(st.items[id] || {}, { s }); window.riskCkRender(k); };
window.riskCkNote = (k, id, v) => { const st = window.riskCkState(k); st.items[id] = Object.assign(st.items[id] || {}, { n: v }); };
window.riskCkNotes = (k, v) => { window.riskCkState(k).notes = v; };
window.riskCkJs = (k, i, f, v) => { window.riskCkState(k).jobSteps[i][f] = v; };
window.riskCkJsAdd = (k) => { window.riskCkState(k).jobSteps.push({ s: '', h: '', c: '' }); window.riskCkRender(k); };
window.riskCkJsDel = (k, i) => { window.riskCkState(k).jobSteps.splice(i, 1); window.riskCkRender(k); };
window.riskCkJsPrefill = (k) => {
    const st = window.riskCkState(k), ra = window.riskRaApprovedList().find(a => a.id === st.raId); if (!ra) return;
    st.jobSteps = (ra.rows || []).map(r => ({ s: '', h: (r.hz || '') + ' - ' + (r.hzAr || ''), c: (r.ctrls || []).map(x => x.t).join(' | ').slice(0, 300) }));
    window.riskCkRender(k);
};
window.riskCkReset = (k) => { window._risk.ck[k] = { raId: window.riskCkState(k).raId, items: {}, jobSteps: [], notes: '' }; window.riskCkRender(k); };

// ---- العرض ----
window.riskCkRender = (k) => {
    const cfg = window.RISK_CK[k], panel = document.getElementById('riskCk' + k.charAt(0).toUpperCase() + k.slice(1) + 'Panel'); if (!panel) return;
    window.riskInjectCss(); window.riskInjectCss2(); window.riskInjectCss3();
    const E = window.esc, st = window.riskCkState(k);
    const ras = window.riskRaApprovedList(), ra = ras.find(a => a.id === st.raId);
    if (st.raId && !ra) st.raId = '';
    const chain = window.RISK_CHAIN.map(s => `<div class="rk-step${s.n === cfg.no ? ' cur' : (s.n < cfg.no ? ' done' : '')}"><div class="s0">STEP ${s.n} · الخطوة ${s.n}</div><div class="s1">${E(s.en)}</div><div class="s2">${E(s.ar)}</div></div>`).join('');
    const head = `<div class="rk-card"><p class="rk-h1">Step ${cfg.no} · ${E(cfg.title[0])} - الخطوة ${cfg.no} · ${E(cfg.title[1])}</p>
        <p class="rk-sub">${E(cfg.intro[0])} - ${E(cfg.intro[1])}</p><div class="rk-chain">${chain}</div></div>`;
    const raSel = `<div class="rk-card"><span class="rk-lab">Approved risk assessment - تقييم المخاطر المعتمد *</span>
        ${ras.length ? `<select class="rk-sel" style="width:100%" onchange="window.riskCkSelRa('${k}',this.value)"><option value="">— Select - اختر —</option>${ras.map(a => `<option value="${a.id}"${a.id === st.raId ? ' selected' : ''}>${E(a.refNo)} · ${E(a.activity || '')} · ${E((window.RISK_RA_LV[a.residualLevel] || {}).en || '')}</option>`).join('')}</select>`
            : `<p class="rk-sub" style="margin:8px 0">No approved risk assessment. Complete Steps 1–2 first. - لا يوجد تقييم معتمد، أكمل الخطوتين 1 و2 أولاً.</p><button class="rk-btn" onclick="window.riskTabSet('ra')">⚠️ Go to Step 2 - الذهاب للخطوة 2</button>`}</div>`;
    if (!ra) { panel.innerHTML = head + raSel + window.riskCkRecent(k); return; }
    const answered = window.riskCkItems(k).filter(it => (st.items[it.id] || {}).s).length, total = window.riskCkItems(k).length;
    const sections = cfg.sections.map(sec => `<div class="rk-sect" style="background:${sec.c}">${sec.id}. ${E(sec.t[0])} - ${E(sec.t[1])}</div><div class="rk-card" style="margin-bottom:6px;padding-top:4px;padding-bottom:4px">
        ${sec.i.map(x => {
            const a = st.items[x[0]] || {}, crit = x[3] === 'c';
            return `<div class="rk-ck"><p class="rk-en" style="font-size:12.5px">${E(x[1])}${crit ? ' <span class="rk-req">*</span>' : ''}</p><p class="rk-ar" style="font-size:12px">${E(x[2])}</p>
                <div class="rk-ck-b"><button class="rk-yn${a.s === 'ok' ? ' ok' : ''}" onclick="window.riskCkSet('${k}','${x[0]}','ok')">OK - مستوفى</button>
                <button class="rk-yn${a.s === 'no' ? ' no' : ''}" onclick="window.riskCkSet('${k}','${x[0]}','no')">NOT OK - غير مستوفى</button>
                <button class="rk-yn${a.s === 'na' ? ' na' : ''}" onclick="window.riskCkSet('${k}','${x[0]}','na')">N/A - لا ينطبق</button></div>
                ${a.s === 'no' || a.s === 'na' ? `<input class="rk-inp" style="margin-top:6px" value="${E(a.n || '')}" oninput="window.riskCkNote('${k}','${x[0]}',this.value)" placeholder="Observation - الملاحظة">` : ''}</div>`;
        }).join('')}</div>`).join('');
    const js = cfg.jobSteps ? `<div class="rk-card"><p class="rk-h1" style="font-size:13.5px">Job steps - خطوات المهمة</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0"><button class="rk-btn2" onclick="window.riskCkJsAdd('${k}')">+ Add step - إضافة خطوة</button><button class="rk-btn2" onclick="window.riskCkJsPrefill('${k}')">📥 Prefill from the assessment - تعبئة من التقييم</button></div>
        ${st.jobSteps.map((r, i) => `<div class="rk-two" style="margin-bottom:8px;align-items:end"><div><span class="rk-lab">Step - الخطوة ${i + 1}</span><input class="rk-inp" value="${E(r.s)}" oninput="window.riskCkJs('${k}',${i},'s',this.value)"></div>
            <div><span class="rk-lab">Hazard - الخطر</span><input class="rk-inp" value="${E(r.h)}" oninput="window.riskCkJs('${k}',${i},'h',this.value)"></div>
            <div><span class="rk-lab">Control - الضابط</span><input class="rk-inp" value="${E(r.c)}" oninput="window.riskCkJs('${k}',${i},'c',this.value)"></div>
            <div><button class="rk-x" onclick="window.riskCkJsDel('${k}',${i})">✕</button></div></div>`).join('') || '<p class="rk-sub">No steps yet - لا توجد خطوات بعد</p>'}</div>` : '';
    const n = window.riskCkCounts(k, st), chk = window.riskCkCheck(k, st);
    const bar = `<div class="rk-card"><span class="rk-lab">Notes - ملاحظات</span><input class="rk-inp" value="${E(st.notes)}" oninput="window.riskCkNotes('${k}',this.value)"></div>
        <div class="rk-bar"><div><p class="rk-en" style="font-size:13px">Answered ${answered}/${total} · OK ${n.ok} · NOT OK ${n.no} · N/A ${n.na} · Compliance ${n.score}%</p>
            <p class="rk-ar" style="color:#486581">${chk.ok ? 'جاهز لإصدار الإذن - Ready to issue' : E(chk.msg)}</p></div>
            <div style="display:flex;gap:8px"><button class="rk-btn2" onclick="window.riskCkReset('${k}')">Reset - تصفير</button>
            <button class="rk-btn" ${chk.ok ? '' : 'disabled'} onclick="window.riskCkIssue('${k}')">🔓 Issue Step ${cfg.no} Clearance - إصدار إذن الخطوة ${cfg.no}</button></div></div>`;
    panel.innerHTML = head + raSel + `<div class="rk-card" style="background:#f7fafc"><p class="rk-en" style="font-size:12.5px">${E(ra.refNo)} · ${E(ra.activity || '')}</p><p class="rk-ar" style="color:#486581">${E(ra.location || '')} · ${window.riskRaPill(ra.residualLevel)}</p></div>` + js + sections + bar + window.riskCkRecent(k);
};
window.riskCkRecent = (k) => {
    const E = window.esc, cfg = window.RISK_CK[k], c = window.riskCtx();
    const list = window.riskStepsAll().filter(s => s.stepKey === k && s.leaderId === c.leaderId).sort((a, b) => b.createdAt - a.createdAt).slice(0, 8);
    const rows = list.map(s => { const ok = window.riskStepValid(s);
        return `<div class="rk-row"><div><p class="rk-en" style="font-size:12.5px">${E(s.refNo || s.id)} · ${E(s.task || '')}</p><p class="rk-ar" style="color:#486581">${E(s.location || '')} · ${E(s.requesterName || '')} · ${s.score != null ? s.score + '%' : ''}</p></div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="rk-pill ${ok ? 'ok' : 'no'}">${ok ? 'Valid until - ساري حتى ' + new Date(s.validUntil).toLocaleDateString('ar-SA') : 'Expired - منتهٍ'}</span>
        ${ok ? `<button class="rk-btn2" onclick="window.riskCkNext('${k}','${s.assessmentId}')">${cfg.next === 'ptw' ? 'Next: Step 6 · Permit → التالي: تصريح العمل' : 'Next: Step ' + (cfg.no + 1) + ' → التالي'}</button>` : ''}</div></div>`; }).join('');
    return `<div class="rk-card" style="margin-top:14px"><p class="rk-h1" style="font-size:14px">Recent clearances - الأذونات الأخيرة</p>${rows || '<p class="rk-sub">None yet - لا توجد بعد</p>'}</div>`;
};
window.riskCkNext = (k, raId) => {
    const nx = window.RISK_CK[k].next;
    if (nx === 'ptw') { window._risk.wizRaId = raId; return window.riskNewPermit(); }
    window.riskCkStart(nx, raId);
};
window.riskCkIssue = async (k) => {
    const st = window.riskCkState(k), c = window.riskCtx();
    if (c.role === 'master') return window.showNotif('Clearances are issued by field accounts - الإذن يصدره حساب ميداني', 'error');
    const chk = window.riskCkCheck(k, st); if (!chk.ok) return window.showNotif(chk.msg, 'error');
    const ra = window.riskRaApprovedList().find(a => a.id === st.raId); if (!ra) return window.showNotif('Assessment is no longer valid - التقييم لم يعد ساري', 'error');
    const data = window.riskCkBuild(k, st, ra, c, Date.now());
    try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_steps', k.toUpperCase() + '-' + data.createdAt), data);
        window.logActivity?.('risk_step', 'إذن الخطوة ' + window.RISK_CK[k].no + ': ' + data.refNo);
        window.showNotif('✅ Clearance issued - تم إصدار الإذن ' + data.refNo, 'success');
        window._risk.ck[k] = { raId: st.raId, items: {}, jobSteps: [], notes: '' };
        window.riskCkRender(k);
    } catch (e) { console.warn('riskCkIssue', e); window.showNotif('❌ Could not issue (check rules) - تعذر الإصدار، راجع القواعد', 'error'); }
};
window.riskCkJsaRender = () => window.riskCkRender('jsa');
window.riskCkSwpRender = () => window.riskCkRender('swp');
window.riskCkPpeRender = () => window.riskCkRender('ppe');

// ---- أذونات القائد المرئية للعضو + دمج القوائم ----
window.riskStepsAll = () => {
    const seen = {}; return [].concat(window._risk.steps || [], window._risk.stepsLeader || []).filter(s => !seen[s.id] && (seen[s.id] = true));
};
const _riskHazListenPrev15 = window.riskHazListen;
window.riskHazListen = () => {
    _riskHazListenPrev15();
    (window._risk.stepUnsubs2 || []).forEach(u => { try { u(); } catch (e) {} });
    window._risk.stepUnsubs2 = [];
    const c = window.riskCtx();
    if (c.role === 'member' && c.leaderId) {
        const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'risk_steps'), where('leaderId', '==', c.leaderId), where('status', '==', 'issued'));
        window._risk.stepUnsubs2.push(onSnapshot(q, s => { window._risk.stepsLeader = s.docs.map(d => ({ id: d.id, ...d.data() })); }, e => console.warn('steps leader', e)));
    }
};
const _riskUnlistenPrev15 = window.riskUnlisten;
window.riskUnlisten = () => { _riskUnlistenPrev15(); (window._risk.stepUnsubs2 || []).forEach(u => { try { u(); } catch (e) {} }); window._risk.stepUnsubs2 = []; };

// ---- الخطوة 6: التصريح يتطلب إذني JSA وSWP وPPE ساريين لنفس التقييم ----
window.riskChainFor = (raId) => {
    const c = window.riskCtx(), all = window.riskStepsAll(), out = {};
    ['jsa', 'swp', 'ppe'].forEach(k => {
        out[k] = all.filter(s => s.stepKey === k && s.assessmentId === raId && s.leaderId === c.leaderId && window.riskStepValid(s) && (s.noCount || 0) === 0)
            .sort((a, b) => b.createdAt - a.createdAt)[0] || null;
    });
    return out;
};
window.riskWizChainHtml = (raId) => {
    if (!raId) return '';
    const ch = window.riskChainFor(raId), E = window.esc;
    const row = (k, lab) => ch[k] ? `<p class="text-emerald-300 text-[11px] font-bold">✓ ${lab} — ${E(ch[k].refNo)}</p>` : `<p class="text-rose-300 text-[11px] font-bold">✗ ${lab} — missing - مفقود</p>`;
    return row('jsa', 'Step 3 JSA - الخطوة 3 تحليل سلامة المهمة') + row('swp', 'Step 4 SWP - الخطوة 4 إجراء العمل الآمن') + row('ppe', 'Step 5 PPE - الخطوة 5 معدات الوقاية');
};
window.riskWizRaChange = (v) => { const w = window._risk.wiz; if (!w) return; w.raId = v; const b = document.getElementById('riskRaChain'); if (b) b.innerHTML = window.riskWizChainHtml(v); };
const _riskWizRenderPrev15 = window.riskWizRender;
window.riskWizRender = () => {
    _riskWizRenderPrev15();
    const w = window._risk.wiz; if (!w || w.step !== 2) return;
    const sel = document.getElementById('riskF_ra'); if (!sel) return;
    sel.setAttribute('onchange', 'window.riskWizRaChange(this.value)');
    if (!document.getElementById('riskRaChain')) sel.insertAdjacentHTML('afterend', '<div id="riskRaChain" class="mt-2"></div>');
    document.getElementById('riskRaChain').innerHTML = window.riskWizChainHtml(w.raId);
};
const _riskWizNextPrev15 = window.riskWizNext;
window.riskWizNext = () => {
    const w = window._risk.wiz;
    if (w && w.step === 2) {
        window.riskWizRead();
        const t = window.riskWizType();
        if (t && t.level !== 'low' && w.raId) {
            const ch = window.riskChainFor(w.raId), miss = ['jsa', 'swp', 'ppe'].filter(k => !ch[k]);
            if (miss.length) return window.showNotif('Complete steps first - أكمل الخطوات أولاً: ' + miss.map(k => k.toUpperCase()).join(' · '), 'error');
        }
    }
    _riskWizNextPrev15();
};
// إضافة معرّفات الإذنين إلى التصريح عند الحفظ
const _riskSubmitPrev15 = window.riskSubmit;
window.riskSubmit = async () => {
    const w = window._risk.wiz, t = window.riskWizType();
    if (w && t && t.level !== 'low') {
        const ch = window.riskChainFor(w.raId);
        if (!ch.jsa || !ch.swp || !ch.ppe) return window.showNotif('Complete steps 3–5 first - أكمل الخطوات 3 إلى 5 أولاً', 'error');
        window._risk._permitExtra = { jsaId: ch.jsa.id, jsaNo: ch.jsa.refNo || '', swpId: ch.swp.id, swpNo: ch.swp.refNo || '', ppeId: ch.ppe.id, ppeNo: ch.ppe.refNo || '' };
    } else window._risk._permitExtra = null;
    return _riskSubmitPrev15();
};

// ---- تسجيل التبويبات الثلاثة بعد «تقييم المخاطر» ----
window.RISK_SIDE_ICONS.ck_jsa = '📝'; window.RISK_SIDE_ICONS.ck_swp = '📘'; window.RISK_SIDE_ICONS.ck_ppe = '🧤';
(() => {
    const at = window.RISK_TABS.findIndex(t => t.k === 'ra'), pos = at >= 0 ? at + 1 : window.RISK_TABS.length;
    const add = [
        { k: 'ck_jsa', label: 'Step 3 · JSA - ٣ · تحليل سلامة المهمة', panel: 'riskCkJsaPanel', render: 'riskCkJsaRender' },
        { k: 'ck_swp', label: 'Step 4 · SWP - ٤ · إجراء العمل الآمن', panel: 'riskCkSwpPanel', render: 'riskCkSwpRender' },
        { k: 'ck_ppe', label: 'Step 5 · PPE Check - ٥ · فحص معدات الوقاية', panel: 'riskCkPpePanel', render: 'riskCkPpeRender' }
    ].filter(n => !window.RISK_TABS.some(t => t.k === n.k));
    window.RISK_TABS.splice(pos, 0, ...add);
})();
// زر «التالي» في تفاصيل التقييم يقود الآن إلى الخطوة 3
window.riskRaUse = (id) => window.riskCkStart('jsa', id);
const _riskRaDetailPrev15 = window.riskRaRenderDetail;
window.riskRaRenderDetail = (p) => {
    _riskRaDetailPrev15(p);
    const b = p.querySelector('button[onclick^="window.riskRaUse"]'); if (b) b.textContent = 'Next: Step 3 · JSA → التالي: تحليل سلامة المهمة';
};





// ===== قالب تدقيق المقاولين EHS (74 بنداً في 12 قسماً — A إلى L) مضمَّن في الملف، ثنائي اللغة =====
// يعمل مع وحدة التدقيق الموجودة (نموذج المشروع، OK/NOT OK/N/A، الملاحظة والإجراء التصحيحي، إنشاء CAPA، المراجعة، PDF).
// إن وُجدت أقسام في Firestore (مجموعة risk_audit) تُفضَّل على المضمَّن.
window.RISK_AUDIT_DEFAULT = [
    { letter: 'A', title: 'Documentation and Statutory Compliance - التوثيق والامتثال النظامي', items: [
        'Contractor approval and valid work authorization verified - تم التحقق من اعتماد المقاول وسريان تفويض العمل',
        'Applicable registrations, licences and statutory records verified - تم التحقق من التسجيلات والتراخيص والسجلات النظامية المطلوبة',
        'Site-specific EHS plan and emergency arrangements available - خطة السلامة الخاصة بالموقع وترتيبات الطوارئ متوفرة',
        'Risk assessment / JSA prepared and communicated - تم إعداد تقييم المخاطر / تحليل سلامة المهمة وإبلاغه',
        'Method statement approved for high-risk activities - بيان طريقة العمل معتمد للأنشطة عالية الخطورة',
        'Required work permit valid and displayed at the worksite - تصريح العمل المطلوب ساري ومعروض في موقع العمل',
        'Safety data sheets (SDS) available for hazardous chemicals - صحائف بيانات السلامة (SDS) متوفرة للمواد الكيميائية الخطرة',
        'Insurance, worker records and training documentation verified - تم التحقق من التأمين وسجلات العاملين وتوثيق التدريب'] },
    { letter: 'B', title: 'Training and Worker Competency - التدريب وكفاءة العاملين', items: [
        'Site safety induction completed before deployment - اكتمل التعريف بسلامة الموقع قبل المباشرة',
        'Workers trained and competent for assigned tasks - العاملون مدرَّبون ومؤهلون للمهام المسندة إليهم',
        'Authorized operators and riggers identified and verified - المشغلون والمعلقون المعتمدون محددون ومتحقق منهم',
        'Toolbox talks conducted and documented - اجتماعات السلامة قبل العمل تُعقد وتُوثَّق',
        'First aiders and emergency response personnel identified - المسعفون وأفراد الاستجابة للطوارئ محددون',
        'Workers understand emergency alarms and evacuation routes - يفهم العاملون إنذارات الطوارئ ومسارات الإخلاء'] },
    { letter: 'C', title: 'PPE Compliance - الالتزام بمعدات الوقاية الشخصية', items: [
        'Safety helmets and safety footwear worn correctly - خوذات السلامة وأحذية السلامة تُلبس بشكل صحيح',
        'Suitable eye and face protection provided - توفير حماية مناسبة للعين والوجه',
        'Task-appropriate gloves and respiratory protection used - استخدام قفازات وحماية تنفسية مناسبة للمهمة',
        'High-visibility clothing worn where required - ارتداء ملابس عاكسة حيث يلزم',
        'Full-body harness and fall-arrest equipment inspected - فحص حزام الجسم الكامل ومعدات إيقاف السقوط',
        'PPE suitable, serviceable and replaced when defective - معدات الوقاية مناسبة وصالحة وتُستبدل عند التلف'] },
    { letter: 'D', title: 'Work at Height and Scaffolding - العمل على ارتفاع والسقالات', items: [
        'Work at height permit and risk controls in place where required - تصريح العمل على ارتفاع وضوابط المخاطر قائمة حيث يلزم',
        'Scaffolds inspected and released by a competent person - السقالات مفحوصة ومعتمدة للاستخدام من شخص مؤهل',
        'Guardrails, platforms, toe boards and safe access provided - توفير درابزين ومنصات وحواجز قدم ووصول آمن',
        'Openings and floor edges protected - الفتحات وحواف الأرضيات محمية',
        'Suitable anchor points and fall-protection arrangements verified - التحقق من نقاط التثبيت وترتيبات الحماية من السقوط',
        'Ladders suitable, secured and used safely - السلالم مناسبة ومثبتة وتُستخدم بأمان'] },
    { letter: 'E', title: 'Lifting Operations and Equipment - عمليات الرفع والمعدات', items: [
        'Lifting plan prepared and approved for critical lifts as required - خطة الرفع معدة ومعتمدة للرفعات الحرجة عند الاقتضاء',
        'Crane and lifting accessories have valid inspection records - الرافعة وملحقات الرفع لها سجلات فحص سارية',
        'Slings, shackles and hooks checked before use - فحص الحبال والمشابك والخطاطيف قبل الاستخدام',
        'Competent operator, rigger and signaller assigned - تعيين مشغل ومعلّق وموجّه إشارة مؤهلين',
        'Load capacity, ground stability and exclusion zone verified - التحقق من سعة الحمولة وثبات الأرض ومنطقة الحظر',
        'No personnel permitted beneath suspended loads - ممنوع وجود أي شخص تحت الأحمال المعلقة'] },
    { letter: 'F', title: 'Electrical Safety and LOTO - السلامة الكهربائية وعزل الطاقة (LOTO)', items: [
        'Temporary electrical installations inspected and protected - التمديدات الكهربائية المؤقتة مفحوصة ومحمية',
        'Earthing and residual-current protection provided (as applicable) - توفير التأريض وحماية التيار المتبقي (حسب الاقتضاء)',
        'Cables, plugs and portable tools in good condition - الكابلات والقوابس والأدوات المحمولة بحالة جيدة',
        'Panels secured, identified and accessible (where applicable) - اللوحات مؤمّنة ومعرّفة ويمكن الوصول إليها (حيث ينطبق)',
        'Isolation, lockout and tagout applied before relevant work - تطبيق العزل والقفل والوسم قبل الأعمال المعنية',
        'Only authorized personnel undertake electrical work - الأعمال الكهربائية ينفذها المصرح لهم فقط'] },
    { letter: 'G', title: 'Hot Work and Fire Prevention - الأعمال الساخنة والوقاية من الحريق', items: [
        'Hot-work permit and gas testing completed - تصريح الأعمال الساخنة واختبار الغاز مكتملان',
        'Combustibles removed or protected from sparks - المواد القابلة للاشتعال مزالة أو محمية من الشرر',
        'Fire extinguishers available and accessible - طفايات الحريق متوفرة ويمكن الوصول إليها',
        'Welding equipment, hoses and flashback protection checked - فحص معدات اللحام والخراطيم وحماية ارتداد اللهب',
        'Gas cylinders secured, identified and segregated - اسطوانات الغاز مثبتة ومعرّفة ومفصولة'] },
    { letter: 'H', title: 'Confined Space and Excavation - الأماكن المغلقة والحفر', items: [
        'Confined-space permit, isolation and entry authorization verified - التحقق من تصريح المكان المغلق والعزل وإذن الدخول',
        'Atmosphere tested with calibrated equipment - فحص الجو بأجهزة معايَرة',
        'Attendant, communication and rescue arrangements in place - المراقب والاتصال وترتيبات الإنقاذ قائمة',
        'Excavations assessed for underground services and collapsible hazards - تقييم الحفريات من حيث الخدمات الجوفية وأخطار الانهيار',
        'Safe access, barricading and protective systems provided - توفير وصول آمن وحواجز وأنظمة حماية',
        'Plant, vehicle and material loads kept away from excavation edges - إبعاد المعدات والمركبات وأحمال المواد عن حواف الحفر'] },
    { letter: 'I', title: 'Housekeeping and Site Conditions - النظافة والترتيب وظروف الموقع', items: [
        'Access routes and emergency exits unobstructed - طرق الوصول ومخارج الطوارئ غير مسدودة',
        'Materials stored safely and waste removed regularly - المواد مخزنة بأمان والمخلفات تُزال بانتظام',
        'Openings, pits and hazardous areas barricaded - الفتحات والحفر والمناطق الخطرة محاطة بحواجز',
        'Adequate lighting and safe access provided - توفير إضاءة كافية ووصول آمن',
        'Vehicles and pedestrians separated where practicable - فصل المركبات عن المشاة حيثما أمكن',
        'Tools, hoses and cables in good condition and properly stored - الأدوات والخراطيم والكابلات بحالة جيدة ومخزنة بشكل صحيح',
        'Spills and leaks cleaned immediately - تنظيف الانسكابات والتسريبات فوراً'] },
    { letter: 'J', title: 'Emergency Preparedness and Health - الاستعداد للطوارئ والصحة', items: [
        'Emergency contacts and alarm instructions displayed - أرقام الطوارئ وتعليمات الإنذار معروضة',
        'First-aid facilities and trained first aiders available - مرافق الإسعاف الأولي ومسعفون مدرَّبون متوفرون',
        'Muster points and escape routes identified - نقاط التجمع ومسارات الهروب محددة',
        'Drinking water, toilets and welfare facilities provided - توفير مياه الشرب ودورات المياه ومرافق الرعاية',
        'Heat stress, fatigue and weather-related risks controlled - ضبط مخاطر الإجهاد الحراري والإرهاق والطقس',
        'Incidents and near misses reported and investigated - الحوادث والحوادث الوشيكة تُبلَّغ ويُحقَّق فيها'] },
    { letter: 'K', title: 'Environmental Management - الإدارة البيئية', items: [
        'Waste segregated and disposed through approved arrangements - فصل النفايات والتخلص منها بترتيبات معتمدة',
        'Hazardous materials and waste stored with containment - تخزين المواد والنفايات الخطرة مع احتواء',
        'Spill kits, washdown/water collection areas in place - توفير أدوات احتواء الانسكاب ومناطق جمع مياه الغسيل',
        'Dust, noise and emissions controlled as applicable - ضبط الغبار والضجيج والانبعاثات حسب الاقتضاء',
        'No unauthorized discharge or release to drain or soil - لا تصريف أو تسرب غير مصرح به إلى المجاري أو التربة',
        'Environmental incidents reported and corrective action recorded - الحوادث البيئية تُبلَّغ ويُسجَّل الإجراء التصحيحي'] },
    { letter: 'L', title: 'Supervision and Corrective Action - الإشراف والإجراءات التصحيحية', items: [
        'Competent contractor supervisor present during work - مشرف المقاول المؤهل موجود أثناء العمل',
        'Daily work coordination and toolbox communication effective - فعالية التنسيق اليومي واجتماعات السلامة',
        'Previous audit findings closed with evidence - إغلاق ملاحظات التدقيق السابقة بالأدلة',
        'Unsafe work stopped and immediate hazards controlled - إيقاف العمل غير الآمن وضبط الأخطار الفورية',
        'Corrective actions have owners and target completion dates - الإجراءات التصحيحية لها مسؤولون وتواريخ إنجاز مستهدفة',
        'Contractor EHS performance reviewed by project management - مراجعة أداء المقاول في السلامة من إدارة المشروع'] }
];
// إن لم توجد أقسام في Firestore (مثلاً بعد تنظيف القاعدة) تُستعمل المضمَّنة فوراً دون استيراد
window.riskAuditDefaults = () => window.RISK_AUDIT_DEFAULT.map(c => ({ id: 'builtin-' + c.letter, letter: c.letter, title: c.title, items: c.items.slice(), builtin: true }));
const _riskLoadAuditCatsPrev16 = window.riskLoadAuditCats;
window.riskLoadAuditCats = async () => {
    if (!window._risk.auditCats || !window._risk.auditCats.length) window._risk.auditCats = window.riskAuditDefaults();
    await _riskLoadAuditCatsPrev16();
    if (!window._risk.auditCats || !window._risk.auditCats.length) window._risk.auditCats = window.riskAuditDefaults();
};
window._risk.auditCats = window._risk.auditCats && window._risk.auditCats.length ? window._risk.auditCats : window.riskAuditDefaults();


// ===== التحقيق في الحادث: ست خطوات ببوابات (صورة 7) — كل خطوة قائمة فحص ثنائية اللغة ولا تُفتح التالية قبل اكتمال السابقة =====
// بند: [المعرّف، English، العربية، 'r' = مطلوب | 'o' = اختياري]
window.RISK_INV_STEPS = [
    { n: 1, t: ['Ensure Safety and Immediate Action', 'تأمين السلامة والإجراء الفوري'],
      d: ['Make the area safe, provide first aid and prevent further harm.', 'أمّن المكان وقدّم الإسعاف الأولي وامنع المزيد من الأذى.'],
      g: ['Stop more injuries from happening', 'منع وقوع إصابات إضافية'], items: [
        ['a', 'Area made safe and further harm prevented', 'تم تأمين المكان ومنع المزيد من الأذى', 'r'],
        ['b', 'First aid provided or emergency services called', 'تم تقديم الإسعاف الأولي أو استدعاء خدمات الطوارئ', 'r'],
        ['c', 'Hazard isolated or the work stopped', 'تم عزل الخطر أو إيقاف العمل', 'r'],
        ['d', 'Responsible manager informed', 'تم إبلاغ المسؤول', 'r'],
        ['e', 'Scene preserved: nothing changed before documenting', 'حُفظ موقع الحادث: لا تغيير قبل التوثيق', 'r']] },
    { n: 2, t: ['Gather Information', 'جمع المعلومات'],
      d: ['Collect facts, photos, witness statements, maintenance records, permits and relevant documents.', 'اجمع الوقائع والصور وإفادات الشهود وسجلات الصيانة والتصاريح والمستندات ذات الصلة.'],
      g: ['Get accurate and complete information', 'الحصول على معلومات دقيقة وكاملة'], items: [
        ['a', 'Facts and timeline recorded', 'سُجلت الوقائع والتسلسل الزمني', 'r'],
        ['b', 'Photos and evidence collected', 'جُمعت الصور والأدلة', 'r'],
        ['c', 'Witness statements taken', 'أُخذت إفادات الشهود', 'r'],
        ['d', 'Maintenance and inspection records reviewed', 'روجعت سجلات الصيانة والفحص', 'o'],
        ['e', 'Permits, risk assessment and JSA reviewed', 'روجعت التصاريح وتقييم المخاطر وتحليل سلامة المهمة', 'o'],
        ['f', 'Relevant documents and procedures collected', 'جُمعت المستندات والإجراءات ذات الصلة', 'o']] },
    { n: 3, t: ['Identify the Causes', 'تحديد الأسباب'],
      d: ['Find the immediate, underlying and root causes using tools such as 5 Whys or Fishbone.', 'حدّد الأسباب المباشرة والكامنة والجذرية بأدوات مثل 5 Whys أو Fishbone.'],
      g: ['Understand why it happened', 'فهم لماذا حدث'], items: [
        ['a', 'Immediate causes identified', 'حُددت الأسباب المباشرة', 'r'],
        ['b', 'Underlying causes identified', 'حُددت الأسباب الكامنة', 'r'],
        ['c', 'Root cause identified using 5 Whys or Fishbone', 'حُدد السبب الجذري بأداة 5 Whys أو Fishbone', 'r']] },
    { n: 4, t: ['Evaluate the Findings', 'تقييم النتائج'],
      d: ['Analyse the causes and determine whether procedures, training, equipment or management systems failed.', 'حلّل الأسباب وحدّد هل فشلت الإجراءات أو التدريب أو المعدات أو نظم الإدارة.'],
      g: ['Find what went wrong', 'معرفة ما الذي أخفق'], items: [
        ['a', 'Procedures evaluated (adequacy and compliance)', 'تم تقييم الإجراءات (الكفاية والالتزام)', 'r'],
        ['b', 'Training and competence evaluated', 'تم تقييم التدريب والكفاءة', 'r'],
        ['c', 'Equipment and maintenance evaluated', 'تم تقييم المعدات والصيانة', 'r'],
        ['d', 'Management system and supervision evaluated', 'تم تقييم نظام الإدارة والإشراف', 'r']] },
    { n: 5, t: ['Recommend Corrective Actions', 'التوصية بالإجراءات التصحيحية'],
      d: ['Suggest actions to remove the causes: elimination, substitution, engineering, administrative or PPE controls.', 'اقترح إجراءات لإزالة الأسباب: إزالة أو استبدال أو ضوابط هندسية أو إدارية أو معدات وقاية.'],
      g: ['Prevent similar incidents', 'منع تكرار حوادث مشابهة'], items: [
        ['a', 'Actions follow the hierarchy of controls', 'الإجراءات وفق هرم الضوابط', 'r'],
        ['b', 'Each action has an owner and a due date', 'لكل إجراء مسؤول وموعد', 'r'],
        ['c', 'Actions cover all identified causes', 'الإجراءات تغطي كل الأسباب المحددة', 'r']] },
    { n: 6, t: ['Implement and Follow Up', 'التنفيذ والمتابعة'],
      d: ['Ensure actions are implemented, assign responsibilities and review their effectiveness.', 'تأكد من تنفيذ الإجراءات وعيّن المسؤوليات وراجع فعاليتها.'],
      g: ["Make sure it doesn't happen again", 'التأكد من عدم تكرار الحادث'], items: [
        ['a', 'Actions implemented and verified effective', 'نُفذت الإجراءات وتم التحقق من فعاليتها', 'r'],
        ['b', 'Lessons learned shared with the workers', 'شُوركت الدروس المستفادة مع العاملين', 'r'],
        ['c', 'Procedures and risk assessments updated where needed', 'حُدثت الإجراءات وتقييمات المخاطر عند الحاجة', 'o']] }
];
window.RISK_INV_6M = [['man', 'Man (People)', 'الإنسان (الأفراد)'], ['machine', 'Machine (Equipment)', 'الآلة (المعدات)'], ['method', 'Method (Procedure)', 'الطريقة (الإجراءات)'], ['material', 'Material', 'المواد'], ['measurement', 'Measurement (Inspection)', 'القياس (الفحص)'], ['environment', 'Environment', 'البيئة']];

// ---- الحالة (تُحمَّل من سجل الحادث إن وُجد) ----
window.riskInvState = (i) => {
    const U = window._risk.invUI;
    if (U && U.id === i.id) return U;
    const v = i.inv || {};
    const st = { id: i.id, step: 1, tick: {}, fb: Object.assign({}, v.fb || {}), ev: v.ev || '', cat: i.rootCauseCategory || '', whys: (i.whys || []).slice(0, 5), contrib: i.contributing || '', root: i.rootCause || '', close: i.closureNote || '' };
    window.RISK_INV_STEPS.forEach(s => (v['c' + s.n] || []).forEach(x => { st.tick[s.n + x.id] = x.s === 'ok'; }));
    const first = window.RISK_INV_STEPS.find(s => !((v['s' + s.n] || 0) > 0)); st.step = first ? first.n : 6;
    window._risk.invUI = st; return st;
};
window.riskInvDone = (i, n) => ((i.inv || {})['s' + n] || 0) > 0;
window.riskInvCapas = (i) => (window._risk.capas || []).filter(c => c.sourceType === 'incident' && c.sourceId === i.id);
// التحقق من اكتمال الخطوة n
window.riskInvCheck = (i, st, n) => {
    const S = window.RISK_INV_STEPS[n - 1];
    if (n > 1 && !window.riskInvDone(i, n - 1)) return { ok: false, msg: 'Complete the previous step first - أكمل الخطوة السابقة أولاً' };
    if (S.items.some(x => x[3] === 'r' && !st.tick[n + x[0]])) return { ok: false, msg: 'Tick all required items - أكمل كل البنود المطلوبة' };
    if (n === 3) {
        const whys = st.whys.filter(w => (w || '').trim().length >= 3).length, fb = Object.values(st.fb).filter(w => (w || '').trim().length >= 3).length;
        if (!st.cat) return { ok: false, msg: 'Choose the root cause category - اختر فئة السبب الجذري' };
        if (whys < 3 && fb < 3) return { ok: false, msg: 'Fill at least 3 Whys or 3 Fishbone categories - أكمل 3 أسئلة لماذا أو 3 فئات Fishbone' };
        if ((st.root || '').trim().length < 10) return { ok: false, msg: 'Root cause summary is required - ملخص السبب الجذري مطلوب' };
    }
    if (n === 4 && (st.ev || '').trim().length < 10) return { ok: false, msg: 'Describe what failed - صف ما الذي أخفق' };
    if (n === 5 && !['near_miss', 'first_aid'].includes(i.class) && !window.riskInvCapas(i).length) return { ok: false, msg: 'Create at least one corrective action - أنشئ إجراءً تصحيحياً واحداً على الأقل' };
    if (n === 6) {
        if (window.riskInvCapas(i).some(c => !['verified', 'cancelled'].includes(c.status))) return { ok: false, msg: 'All actions must be verified or cancelled - يجب التحقق من كل الإجراءات أو إلغاؤها' };
        if ((st.close || '').trim().length < 5) return { ok: false, msg: 'Closure note is required - ملاحظة الإغلاق مطلوبة' };
    }
    return { ok: true, msg: '' };
};
// بناء التحديث (دالة نقية مطابقة لحقول قاعدة risk_incidents)
window.riskInvBuild = (i, st, n, now) => {
    const S = window.RISK_INV_STEPS[n - 1], inv = Object.assign({}, i.inv || {});
    inv['s' + n] = now;
    inv['c' + n] = S.items.map(x => ({ id: x[0], s: st.tick[n + x[0]] ? 'ok' : 'na' }));
    const upd = { inv };
    if (n === 3) {
        inv.fb = {}; window.RISK_INV_6M.forEach(m => { const v = (st.fb[m[0]] || '').trim(); if (v) inv.fb[m[0]] = v.slice(0, 300); });
        Object.assign(upd, { rootCauseCategory: st.cat, whys: st.whys.map(w => (w || '').trim()).filter(Boolean), contributing: (st.contrib || '').trim().slice(0, 500), rootCause: (st.root || '').trim().slice(0, 500) });
    }
    if (n === 4) inv.ev = (st.ev || '').trim().slice(0, 600);
    if (n === 6) { upd.status = 'closed'; upd.closedAt = now; upd.closureNote = (st.close || '').trim().slice(0, 500); }
    return upd;
};

// ---- العرض ----
window.riskInvRender = (id) => {
    const box = document.getElementById('riskInvBox'); if (!box) return;
    const i = (window._risk.incidents || []).find(x => x.id === id); if (!i) return;
    const E = window.esc, st = window.riskInvState(i), n = st.step, S = window.RISK_INV_STEPS[n - 1];
    const cls = 'erg-input lux-field-input text-right w-full mb-2', done = (k) => window.riskInvDone(i, k);
    const locked = (k) => k > 1 && !done(k - 1);
    const chips = window.RISK_INV_STEPS.map(s => {
        const d = done(s.n), l = locked(s.n), cur = s.n === n;
        return `<button onclick="window.riskInvGo('${id}',${s.n})" style="flex:1;min-width:74px;padding:7px 4px;border-radius:10px;font-size:10px;font-weight:900;border:1px solid ${cur ? '#38bdf8' : 'rgba(255,255,255,0.12)'};background:${d ? 'rgba(16,185,129,0.18)' : (cur ? 'rgba(56,189,248,0.18)' : 'rgba(255,255,255,0.04)')};color:${d ? '#6ee7b7' : (l ? '#64748b' : '#e2e8f0')}">${d ? '✓' : (l ? '🔒' : s.n)}<br>${E(s.t[0].split(' ').slice(0, 2).join(' '))}</button>`;
    }).join('');
    const items = S.items.map(x => `<label style="display:flex;align-items:flex-start;gap:8px;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.06);cursor:pointer">
        <input type="checkbox" ${st.tick[n + x[0]] ? 'checked' : ''} ${done(n) ? 'disabled' : ''} onchange="window.riskInvTick('${id}',${n},'${x[0]}')" style="margin-top:3px">
        <span><span class="text-white text-xs font-bold" style="display:block;direction:ltr;text-align:left">${E(x[1])}${x[3] === 'r' ? ' <b style="color:#fb7185">*</b>' : ''}</span><span class="text-sky-300 text-[11px] font-bold">${E(x[2])}</span></span></label>`).join('');
    let extra = '';
    if (n === 3) {
        extra = `<p class="text-sky-300 text-xs font-black mt-3 mb-2">Fishbone (6M) - مخطط عظمة السمكة</p>
            ${window.RISK_INV_6M.map(m => `<input class="${cls}" placeholder="${E(m[1])} - ${E(m[2])}" value="${E(st.fb[m[0]] || '')}" oninput="window.riskInvSet('fb','${m[0]}',this.value)">`).join('')}
            <p class="text-sky-300 text-xs font-black mt-2 mb-2">5 Whys - لماذا الخمسة</p>
            ${[0, 1, 2, 3, 4].map(k => `<input class="${cls}" placeholder="Why ${k + 1}? - لماذا ${k + 1}؟" value="${E(st.whys[k] || '')}" oninput="window.riskInvSet('why',${k},this.value)">`).join('')}
            <select class="${cls}" onchange="window.riskInvSet('cat','',this.value)"><option value="">— Root cause category - فئة السبب الجذري —</option>${Object.keys(window.RISK_RCA_CATS).map(k => `<option value="${k}"${st.cat === k ? ' selected' : ''}>${E(window.RISK_RCA_CATS[k])}</option>`).join('')}</select>
            <textarea rows="2" class="${cls}" placeholder="Contributing factors - العوامل المساهمة" oninput="window.riskInvSet('contrib','',this.value)">${E(st.contrib)}</textarea>
            <textarea rows="2" class="${cls}" placeholder="Root cause summary * - ملخص السبب الجذري *" oninput="window.riskInvSet('root','',this.value)">${E(st.root)}</textarea>`;
    }
    if (n === 4) extra = `<textarea rows="3" class="${cls}" style="margin-top:8px" placeholder="What failed? procedures / training / equipment / management * - ما الذي أخفق؟ *" oninput="window.riskInvSet('ev','',this.value)">${E(st.ev)}</textarea>`;
    if (n === 5) {
        const caps = window.riskInvCapas(i);
        extra = `<p class="text-sky-300 text-xs font-black mt-3 mb-2">Linked actions (CAPA) - الإجراءات المرتبطة (${caps.length})</p>
            ${caps.map(c => { const m = window.RISK_CAPA_STATUS[c.status] || window.RISK_CAPA_STATUS.open; return `<p class="text-xs font-bold" style="color:${m.color}">● ${E(c.capaNo || '')} · ${E(c.title || '')} · ${E(m.label)}</p>`; }).join('') || '<p class="text-slate-400 text-xs">None yet - لا توجد بعد</p>'}
            <button onclick="window.riskCapaNew('incident','${id}','${E(i.incNo)}','${i.leaderId}')" class="w-full mt-2 py-2.5 rounded-xl font-black text-xs text-black" style="background:linear-gradient(135deg,#f97316,#fbbf24);">➕ Create corrective action - إنشاء إجراء تصحيحي</button>
            <button onclick="window.riskInvRender('${id}')" class="w-full mt-2 py-2 rounded-xl font-black text-[11px] text-slate-300" style="background:rgba(255,255,255,0.06)">↻ Refresh - تحديث</button>`;
    }
    if (n === 6) {
        const caps = window.riskInvCapas(i), open = caps.filter(c => !['verified', 'cancelled'].includes(c.status)).length;
        extra = `<p class="text-xs font-bold mt-3 ${open ? 'text-amber-300' : 'text-emerald-300'}">${open ? open + ' action(s) still open - إجراءات ما زالت مفتوحة' : 'All actions verified - كل الإجراءات تم التحقق منها'}</p>
            <textarea rows="2" class="${cls}" style="margin-top:6px" placeholder="Closure note * - ملاحظة الإغلاق *" oninput="window.riskInvSet('close','',this.value)">${E(st.close)}</textarea>
            <button onclick="window.riskInvRender('${id}')" class="w-full mb-1 py-2 rounded-xl font-black text-[11px] text-slate-300" style="background:rgba(255,255,255,0.06)">↻ Refresh - تحديث</button>`;
    }
    const chk = window.riskInvCheck(i, st, n), isDone = done(n);
    box.innerHTML = `<div class="rounded-xl p-3 mt-3" style="background:rgba(56,189,248,0.07);border:1px solid rgba(56,189,248,0.3);">
        <p class="text-sky-300 text-xs font-black mb-2">🔎 Investigation - التحقيق · ${window.RISK_INV_STEPS.filter(s => done(s.n)).length}/6</p>
        <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:10px">${chips}</div>
        <p class="text-white text-sm font-black" style="direction:ltr;text-align:left">Step ${n} · ${E(S.t[0])}</p><p class="text-sky-300 text-xs font-black">الخطوة ${n} · ${E(S.t[1])}</p>
        <p class="text-slate-400 text-[11px] font-bold mt-1" style="direction:ltr;text-align:left">${E(S.d[0])}</p><p class="text-slate-400 text-[11px] font-bold">${E(S.d[1])}</p>
        <p class="text-amber-300 text-[11px] font-black mt-1">→ ${E(S.g[0])} - ${E(S.g[1])}</p>
        <div style="margin-top:8px">${items}</div>${extra}
        <p class="text-[11px] font-bold mt-2 ${chk.ok || isDone ? 'text-emerald-300' : 'text-rose-300'}">${isDone ? '✓ Step completed - اكتملت الخطوة' : (chk.ok ? 'Ready - جاهزة للإتمام' : E(chk.msg))}</p>
        ${isDone ? '' : `<button ${chk.ok ? '' : 'disabled'} onclick="window.riskInvComplete('${id}',${n})" class="w-full mt-2 py-3 rounded-xl font-black text-sm text-black" style="background:${chk.ok ? 'linear-gradient(135deg,#10b981,#34d399)' : '#475569'};opacity:${chk.ok ? 1 : 0.6}">${n === 6 ? '✅ Close incident - إغلاق الحادث' : '🔓 Complete Step ' + n + ' - إتمام الخطوة ' + n}</button>`}</div>`;
};
window.riskInvGo = (id, n) => {
    const i = (window._risk.incidents || []).find(x => x.id === id); if (!i) return;
    if (n > 1 && !window.riskInvDone(i, n - 1)) return window.showNotif('Complete the previous step first - أكمل الخطوة السابقة أولاً', 'error');
    window.riskInvState(i).step = n; window.riskInvRender(id);
};
window.riskInvTick = (id, n, k) => { const i = (window._risk.incidents || []).find(x => x.id === id), st = window.riskInvState(i); st.tick[n + k] = !st.tick[n + k]; window.riskInvRender(id); };
window.riskInvSet = (f, k, v) => {
    const U = window._risk.invUI; if (!U) return;
    if (f === 'fb') U.fb[k] = v; else if (f === 'why') U.whys[k] = v; else U[f] = v;
};
window.riskInvComplete = async (id, n) => {
    const i = (window._risk.incidents || []).find(x => x.id === id);
    if (!window.riskIncCanReview(i)) return window.showNotif('You are not authorised - لا تملك الصلاحية', 'error');
    const st = window.riskInvState(i), chk = window.riskInvCheck(i, st, n);
    if (!chk.ok) return window.showNotif(chk.msg, 'error');
    try {
        await updateDoc(window.riskIncRef(id), window.riskInvBuild(i, st, n, Date.now()));
        window.logActivity?.('risk_inv', 'تحقيق حادث: الخطوة ' + n + ' ' + (i.incNo || ''));
        window.showNotif(n === 6 ? '✅ Incident closed - أُغلق الحادث' : '🔓 Step ' + n + ' completed - اكتملت الخطوة ' + n, 'success');
        window._risk.invUI = null;
        if (n === 6) return window.riskIncCloseDetail();
        setTimeout(() => window.riskIncOpen(id), 400);
    } catch (e) { console.error(e); window.showNotif('Could not save, check permissions - تعذر الحفظ، تحقق من الصلاحيات', 'error'); }
};
// التركيب: نستبدل نموذج التحقيق القديم الموحَّد بالمعالج ذي الخطوات
const _riskIncOpenPrev17 = window.riskIncOpen;
window.riskIncOpen = (id) => {
    _riskIncOpenPrev17(id);
    const i = (window._risk.incidents || []).find(x => x.id === id); if (!i) return;
    const old = document.getElementById('riskInv_cat');
    if (old) { const c = old.closest('[style*="rgba(56,189,248,0.07)"]'); if (c) { c.outerHTML = '<div id="riskInvBox"></div>'; window.riskInvRender(id); } }
    else if (i.inv && Object.keys(i.inv).length) {
        const done = window.RISK_INV_STEPS.filter(s => window.riskInvDone(i, s.n));
        document.getElementById('riskIncDetailBody')?.insertAdjacentHTML('beforeend', `<div class="rounded-xl p-3 mt-3" style="background:rgba(16,185,129,0.07);border:1px solid rgba(16,185,129,0.3);"><p class="text-emerald-300 text-xs font-black mb-1">Investigation record - سجل التحقيق (${done.length}/6)</p>${done.map(s => `<p class="text-slate-300 text-[11px] font-bold">✓ ${window.esc(s.t[0])} - ${window.esc(s.t[1])} · ${new Date(i.inv['s' + s.n]).toLocaleDateString('ar-SA')}</p>`).join('')}</div>`);
    }
};



// ===== تبويب «مسار الجودة» (صورة 4): 11 مساراً تدريبياً بتقدم لكل مستخدم =====
// الموضوع: [English، العربية]
window.RISK_QP = [
    { n: 1, ic: '📋', c: '#dc2626', t: ['QMS & ISO Standards', 'أنظمة الجودة ومعايير الأيزو'], i: [
        ['ISO 9001:2015 (QMS)', 'نظام إدارة الجودة ISO 9001:2015'], ['Internal Auditor Training', 'تدريب المدقق الداخلي'],
        ['ISO 14001, ISO 45001', 'معياران ISO 14001 و ISO 45001'], ['IATF 16949 (Automotive)', 'IATF 16949 (قطاع السيارات)'],
        ['Understanding of other relevant standards', 'فهم المعايير الأخرى ذات الصلة']] },
    { n: 2, ic: '🧰', c: '#2563eb', t: ['Core Quality Tools', 'أدوات الجودة الأساسية'], i: [
        ['7 QC Tools', 'أدوات الجودة السبعة'], ['Advanced QC Tools (30+ tools)', 'أدوات الجودة المتقدمة (أكثر من 30 أداة)'],
        ['Problem Solving Techniques (5 Why, Fishbone, 8D)', 'تقنيات حل المشكلات (5 لماذا، عظمة السمكة، 8D)'], ['Data Analysis & Interpretation', 'تحليل البيانات وتفسيرها']] },
    { n: 3, ic: '📈', c: '#16a34a', t: ['Statistical Tools', 'الأدوات الإحصائية'], i: [
        ['SPC (Control Charts)', 'الرقابة الإحصائية على العمليات (مخططات المراقبة)'], ['Process Capability (Cp, Cpk, Pp, Ppk)', 'قدرة العملية (Cp, Cpk, Pp, Ppk)'],
        ['Hypothesis Testing', 'اختبار الفرضيات'], ['Correlation & Regression', 'الارتباط والانحدار'], ['Minitab / Excel for Quality', 'مينيتاب / إكسل للجودة']] },
    { n: 4, ic: '🗂️', c: '#ea580c', t: ['Quality Planning', 'التخطيط للجودة'], i: [
        ['APQP (Advanced Product Quality Planning)', 'التخطيط المتقدم لجودة المنتج (APQP)'], ['FMEA (AIAG-VDA)', 'تحليل أنماط الفشل وتأثيراتها (FMEA)'],
        ['Control Plan', 'خطة المراقبة'], ['MSA (Measurement System Analysis)', 'تحليل نظام القياس (MSA)'], ['PPAP (Production Part Approval Process)', 'عملية اعتماد أجزاء الإنتاج (PPAP)']] },
    { n: 5, ic: '♻️', c: '#7c3aed', t: ['Lean & Six Sigma', 'لين وسيكس سيجما'], i: [
        ['Lean Manufacturing Fundamentals', 'أساسيات التصنيع الرشيق'], ['Kaizen & 5S', 'كايزن و5S'],
        ['Six Sigma (Yellow, Green & Black Belt)', 'سيكس سيجما (الحزام الأصفر والأخضر والأسود)'], ['DMAIC Methodology', 'منهجية DMAIC'], ['Lean Six Sigma Projects', 'مشاريع لين سيكس سيجما']] },
    { n: 6, ic: '🔬', c: '#0d9488', t: ['Inspection & Testing', 'الفحص والاختبار'], i: [
        ['Inspection Techniques', 'تقنيات الفحص'], ['GD&T (Geometric Dimensioning & Tolerancing)', 'الأبعاد والتفاوتات الهندسية (GD&T)'],
        ['Metrology & Calibration', 'علم القياس والمعايرة'], ['Material Testing (Mechanical, Chemical, Dimensional)', 'اختبار المواد (ميكانيكي، كيميائي، أبعادي)']] },
    { n: 7, ic: '🔄', c: '#f97316', t: ['Quality Management Methods', 'أساليب إدارة الجودة'], i: [
        ['PDCA / PDSA', 'دورة PDCA / PDSA'], ['8D Problem Solving', 'حل المشكلات بطريقة 8D'], ['Risk Management', 'إدارة المخاطر'],
        ['Change Management', 'إدارة التغيير'], ['Root Cause Analysis (RCA)', 'تحليل السبب الجذري (RCA)']] },
    { n: 8, ic: '🕵️', c: '#4f46e5', t: ['Audit Skills', 'مهارات التدقيق'], i: [
        ['Internal Auditor (ISO 9001)', 'المدقق الداخلي (ISO 9001)'], ['Process Audit (VDA 6.3)', 'تدقيق العمليات (VDA 6.3)'], ['Supplier Audit', 'تدقيق الموردين'],
        ['Layered Process Audit', 'التدقيق الطبقي للعمليات'], ['Audit Planning, Execution and Reporting', 'تخطيط التدقيق وتنفيذه وإعداد التقارير']] },
    { n: 9, ic: '🤝', c: '#0284c7', t: ['Supplier & Customer Quality', 'جودة الموردين والعملاء'], i: [
        ['Supplier Quality Management', 'إدارة جودة الموردين'], ['Incoming Quality Control (IQC)', 'مراقبة جودة المواد الواردة (IQC)'],
        ['Customer Requirement Understanding', 'فهم متطلبات العملاء'], ['Managing Customer Complaints & CAPA', 'إدارة شكاوى العملاء والإجراءات التصحيحية (CAPA)']] },
    { n: 10, ic: '🎯', c: '#db2777', t: ['Advanced & Specialized Topics', 'مواضيع متقدمة ومتخصصة'], i: [
        ['DOE (Design of Experiments)', 'تصميم التجارب (DOE)'], ['QFD (Quality Function Deployment)', 'نشر وظيفة الجودة (QFD)'],
        ['Reliability & Maintainability', 'الاعتمادية وقابلية الصيانة'], ['Cost of Quality (COQ)', 'كلفة الجودة (COQ)'], ['Industry-specific training (e.g. Automotive, Pharma)', 'تدريب خاص بالصناعة (مثل السيارات والأدوية)']] },
    { n: 11, ic: '💬', c: '#be123c', t: ['Soft Skills for Quality Professionals', 'المهارات الشخصية لمتخصصي الجودة'], i: [
        ['Effective Communication', 'التواصل الفعال'], ['Team Leadership', 'قيادة الفريق'], ['Stakeholder Management', 'إدارة أصحاب المصلحة'], ['Presentation & Reporting Skills', 'مهارات العرض وإعداد التقارير']] }
];
// المسار المقترح بالترتيب: [English، العربية، الأقسام التي يغطيها]
window.RISK_QP_PATH = [
    ['Basic QMS & QC Tools', 'أساسيات نظام الجودة وأدوات الجودة', [1, 2]], ['SPC & MSA', 'SPC و MSA', [3]], ['APQP, FMEA & Control Plan', 'APQP و FMEA وخطة المراقبة', [4]],
    ['Internal Auditor & Audit Skills', 'المدقق الداخلي ومهارات التدقيق', [8]], ['Lean & Six Sigma', 'لين وسيكس سيجما', [5]], ['Advanced Topics & Industry Specific', 'مواضيع متقدمة وخاصة بالصناعة', [10]]
];
window.RISK_QP_BENEFITS = [
    ['Strong foundation in Quality', 'أساس قوي في الجودة'], ['Problem-solving expertise', 'خبرة في حل المشكلات'], ['Better career opportunities', 'فرص مهنية أفضل'],
    ['Ability to handle real industry challenges', 'القدرة على التعامل مع تحديات الصناعة الحقيقية'], ['Become a well-rounded Quality Expert', 'أن تصبح خبير جودة متكاملاً']
];
window.riskQPIds = () => window.RISK_QP.reduce((a, m) => a.concat(m.i.map((x, k) => m.n + '.' + k)), []);
window.riskQPCalc = (done) => {
    const mods = window.RISK_QP.map(m => { const total = m.i.length, d = m.i.filter((x, k) => done[m.n + '.' + k]).length; return { n: m.n, total, done: d, full: d === total }; });
    const total = mods.reduce((a, m) => a + m.total, 0), d = mods.reduce((a, m) => a + m.done, 0);
    return { mods, total, done: d, pct: total ? Math.round(d / total * 100) : 0 };
};
// ---- التحميل والحفظ (user_prefs/{الحساب}: حقل qpath، مسموح بالقواعد الحالية) ----
window.riskQPLoad = async () => {
    const Q = window._risk.qp = window._risk.qp || { done: {}, loaded: false };
    if (Q.loading || Q.loaded) return; Q.loading = true;
    try {
        const s = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'user_prefs', window.activeKey));
        (s.exists() && Array.isArray(s.data().qpath) ? s.data().qpath : []).forEach(id => { Q.done[id] = true; });
    } catch (e) { console.warn('qpath load', e); }
    Q.loaded = true; Q.loading = false;
    if (window._risk.tab === 'qpath') window.riskQPathRender();
};
window.riskQPSave = () => {
    clearTimeout(window._risk._qpTimer);
    window._risk._qpTimer = setTimeout(async () => {
        const Q = window._risk.qp, ids = Object.keys(Q.done).filter(k => Q.done[k]);
        try { await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'user_prefs', window.activeKey), { qpath: ids }, { merge: true }); }
        catch (e) { console.warn('qpath save', e); window.showNotif('Could not save progress - تعذر حفظ التقدم', 'error'); }
    }, 700);
};
window.riskQPToggle = (id) => {
    const Q = window._risk.qp = window._risk.qp || { done: {}, loaded: true };
    Q.done[id] = !Q.done[id]; window.riskQPathRender(); window.riskQPSave();
};
// ---- العرض ----
window.riskInjectCss4 = () => {
    if (document.getElementById('rkExtraCss4')) return;
    const st = document.createElement('style'); st.id = 'rkExtraCss4';
    st.textContent = `
#winRiskPermits .rk-qh{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px 12px 0 0;color:#fff}
#winRiskPermits .rk-qn{width:30px;height:30px;border-radius:50%;background:#fff;font-weight:900;font-size:14px;display:flex;align-items:center;justify-content:center;flex-shrink:0}
#winRiskPermits .rk-qb{background:#fff;border:1px solid #dbe5ee;border-top:0;border-radius:0 0 12px 12px;padding:6px 12px 10px}
#winRiskPermits .rk-qt{display:flex;align-items:flex-start;gap:8px;padding:7px 0;border-bottom:1px solid #eef3f8;cursor:pointer}
#winRiskPermits .rk-qt:last-child{border-bottom:0}
#winRiskPermits .rk-qt input{margin-top:3px;flex-shrink:0}
#winRiskPermits .rk-prog{height:8px;border-radius:99px;background:#e2e8f0;overflow:hidden}
#winRiskPermits .rk-prog>i{display:block;height:100%;background:linear-gradient(90deg,#1f76bd,#22c55e)}`;
    document.head.appendChild(st);
};
window.riskQPathRender = () => {
    const p = document.getElementById('riskQPathPanel'); if (!p) return;
    if (window.riskInjectCss) window.riskInjectCss(); window.riskInjectCss4();
    const Q = window._risk.qp = window._risk.qp || { done: {}, loaded: false };
    if (!Q.loaded) window.riskQPLoad();
    const E = window.esc, C = window.riskQPCalc(Q.done), byN = {}; C.mods.forEach(m => { byN[m.n] = m; });
    const nextIdx = window.RISK_QP_PATH.findIndex(s => !s[2].every(n => byN[n].full));
    const path = window.RISK_QP_PATH.map((s, k) => { const full = s[2].every(n => byN[n].full), cur = k === nextIdx;
        return `<div class="rk-step${cur ? ' cur' : (full ? ' done' : '')}"><div class="s0">${full ? '✓ ' : ''}STEP ${k + 1} · الخطوة ${k + 1}</div><div class="s1">${E(s[0])}</div><div class="s2">${E(s[1])}</div></div>`; }).join('');
    const cards = window.RISK_QP.map(m => `<div><div class="rk-qh" style="background:${m.c}"><span class="rk-qn" style="color:${m.c}">${m.n}</span>
        <div style="flex:1;min-width:0"><div style="direction:ltr;text-align:left;font-weight:900;font-size:13px">${m.ic} ${E(m.t[0])}</div><div style="font-weight:800;font-size:12px;opacity:.95">${E(m.t[1])}</div></div>
        <span style="font-size:11px;font-weight:900">${byN[m.n].done}/${byN[m.n].total}</span></div>
        <div class="rk-qb">${m.i.map((x, k) => `<label class="rk-qt"><input type="checkbox" ${Q.done[m.n + '.' + k] ? 'checked' : ''} onchange="window.riskQPToggle('${m.n}.${k}')">
            <span style="flex:1"><span class="rk-en" style="font-size:12px;font-weight:800;display:block">${E(x[0])}</span><span class="rk-ar" style="font-size:11.5px;font-weight:700">${E(x[1])}</span></span></label>`).join('')}</div></div>`).join('');
    p.innerHTML = `
        <div class="rk-card"><p class="rk-h1">Quality Path - مسار الجودة</p>
            <p class="rk-sub">Trainings required to become a Quality Expert - التدريبات المطلوبة لتصبح خبيراً في الجودة</p>
            <div style="display:flex;align-items:center;gap:10px;margin-top:10px"><div class="rk-prog" style="flex:1"><i style="width:${C.pct}%"></i></div><b style="font-size:12px;color:#0b2540">${C.done}/${C.total} · ${C.pct}%</b></div>
            <p class="rk-sub" style="margin-top:6px">Invest in your skills, build your future in quality - استثمر في مهاراتك وابنِ مستقبلك في الجودة</p></div>
        <div class="rk-card"><p class="rk-h1" style="font-size:14px">Learning path (recommended order) - المسار التدريبي (الترتيب المقترح)</p><div class="rk-chain">${path}</div></div>
        <div class="rk-grid" style="grid-template-columns:repeat(auto-fill,minmax(270px,1fr));align-items:start">${cards}</div>
        <div class="rk-card" style="margin-top:14px"><p class="rk-h1" style="font-size:14px">Key benefits - أهم الفوائد</p>
            ${window.RISK_QP_BENEFITS.map(b => `<div class="rk-row"><p class="rk-en" style="font-size:12.5px">✔ ${E(b[0])}</p><p class="rk-ar" style="font-size:12.5px">${E(b[1])}</p></div>`).join('')}</div>`;
};
window.RISK_SIDE_ICONS.qpath = '🏅';
(() => {
    if (window.RISK_TABS.some(t => t.k === 'qpath')) return;
    const my = window.RISK_TABS.findIndex(t => t.k === 'myrec'), pos = my >= 0 ? my : window.RISK_TABS.length;
    window.RISK_TABS.splice(pos, 0, { k: 'qpath', label: 'Quality Path - مسار الجودة', panel: 'riskQPathPanel', render: 'riskQPathRender' });
})();

// ===== مراجعة الثنائية اللغة: ترجمة كل نافذة منبثقة للمخاطر (لا النوافذ السبع الأولى فقط) =====
Object.assign(window.RISK_TR, {
    'المراجِع': 'Reviewer - المراجِع', 'توقيع المدقق': 'Auditor signature - توقيع المدقق',
    'توقيع ممثل المقاول': 'Contractor representative signature - توقيع ممثل المقاول', 'مراجعة الإدارة': 'Management review - مراجعة الإدارة',
    'مسؤول السلامة': 'Safety officer - مسؤول السلامة', 'مقدّم البلاغ': 'Reporter - مقدّم البلاغ'
});
(() => {
    if (window._riskTrBodyObs || typeof window.riskTrNode !== 'function') return;
    const skip = '.rk-ar,.rk-dar,.s2,.rk-lb small';
    const inRisk = (n) => { const e = n.nodeType === 1 ? n : n.parentElement; return !!(e && e.closest && e.closest('#winRiskPermits,[id^="risk"]') && !e.closest(skip)); };
    window._riskTrBodyObs = new MutationObserver(ms => ms.forEach(m => { m.addedNodes.forEach(n => { if (inRisk(n)) window.riskTrNode(n); }); }));
    window._riskTrBodyObs.observe(document.body, { childList: true, subtree: true });
})();
// أداة تشخيص: شغّلها من الكونسول وفي أي شاشة مفتوحة لتعرف النصوص العربية التي بلا نظير إنجليزي بجانبها (وأرسلها لي لأضيفها)
window.riskTrAudit = () => {
    const out = new Set(), has = (t) => /[\u0600-\u06FF]/.test(t) && !/[A-Za-z]/.test(t) && t.length >= 2;
    const pureEn = (x) => !!x && /[A-Za-z]{3,}/.test(x.textContent || '') && !/[\u0600-\u06FF]/.test(x.textContent || '');
    const paired = (e) => Array.from(e.children).some(pureEn) || pureEn(e.nextElementSibling) || pureEn(e.previousElementSibling);
    document.querySelectorAll('#winRiskPermits,[id^="risk"]').forEach(root => {
        const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
        while ((n = w.nextNode())) { const t = n.nodeValue.trim(), pe = n.parentElement; if (has(t) && pe && !/^(SCRIPT|STYLE)$/.test(pe.nodeName) && !paired(pe)) out.add(t); }
        root.querySelectorAll('[placeholder],[title]').forEach(e => ['placeholder', 'title'].forEach(a => { const t = (e.getAttribute(a) || '').trim(); if (has(t)) out.add(t); }));
    });
    const list = [...out].sort(); console.log('Arabic-only texts: ' + list.length); console.log(JSON.stringify(list, null, 1)); return list;
};


