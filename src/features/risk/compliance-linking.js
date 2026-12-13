// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, onSnapshot, doc, getDoc, updateDoc, query, addDoc, writeBatch, where } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';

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
