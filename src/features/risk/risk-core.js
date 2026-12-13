// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, doc, setDoc, getDoc, deleteDoc, getDocs, writeBatch } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';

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
