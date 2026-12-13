// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, doc, updateDoc, addDoc, getDocs } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';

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
