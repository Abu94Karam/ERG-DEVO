// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, onSnapshot, doc, setDoc, query, where } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';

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
