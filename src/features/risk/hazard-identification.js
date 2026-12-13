// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { doc, setDoc } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';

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
