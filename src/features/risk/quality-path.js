// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { doc, setDoc, getDoc } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';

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
