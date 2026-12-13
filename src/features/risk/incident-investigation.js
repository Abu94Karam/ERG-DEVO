// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { updateDoc } from '../../core/firebase-sdk.js';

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
