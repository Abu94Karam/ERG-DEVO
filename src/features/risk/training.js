// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, onSnapshot, doc, updateDoc, query, addDoc, deleteDoc, writeBatch, where } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';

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
