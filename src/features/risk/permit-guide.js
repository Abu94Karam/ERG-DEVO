// ES module — إرشاد معالج تصريح العمل (طبقة نهائية فوق طبقات المعالج السابقة).
// يضيف شرحاً وأزرار انتقال ورسائل أوضح فقط: لا يغيّر شروط القبول ولا حقول الحفظ ولا قواعد Firestore.
// يجب أن يُحمَّل بعد risk-nav.js (يستعمل riskHomePathState و RISK_PLAIN منه).

const _E = (s) => (typeof window.esc === 'function' ? window.esc(s) : String(s == null ? '' : s));
const _AR = ['٠', '١', '٢', '٣', '٤', '٥', '٦'];
const _name = (k) => { const p = window.RISK_PLAIN[k]; return _AR[p.n] + ' · ' + p.ar; };
const _state = () => window.riskHomePathState({
    steps: typeof window.riskStepsAll === 'function' ? window.riskStepsAll() : [],
    ras: window._risk.assessments || [],
    permits: []
}, Date.now());
const _by = (P) => Object.fromEntries(P.steps.map(s => [s.k, s]));

// أول فجوة تمنع التصريح: 'PENDING' = تقييم بانتظار الاعتماد، null = لا فجوة، وإلا مفتاح التبويب المطلوب إكماله
const _gap = () => {
    const by = _by(_state());
    if (by.ra.state === 'done') return ['ck_jsa', 'ck_swp', 'ck_ppe'].find(k => by[k].state !== 'done') || null;
    if (by.ra.state === 'pending') return 'PENDING';
    return (by.haz.state === 'done' || by.haz.state === 'optional') ? 'ra' : 'haz';
};
const _btn = (k, label) => `<button onclick="window.riskWizGo('${k}')" class="mt-2 px-3 py-1.5 rounded-lg text-[11px] font-black" style="background:rgba(56,189,248,0.18);border:1px solid rgba(56,189,248,0.5);color:#bae6fd;">${_E(label)}</button>`;

// الانتقال إلى خطوة ناقصة: يُغلق المعالج، وإن كان المستخدم قد كتب بيانات يُسأل أولاً
window.riskWizGo = (k) => {
    const w = window._risk.wiz;
    if (w && w.step >= 2 && typeof window.riskWizRead === 'function') window.riskWizRead();
    const leave = () => { window.riskWizClose(); window.riskTabSet(k); };
    const dirty = !!(w && w.step >= 2 && ((w.location || '').trim() || (w.task || '').trim() || (w.desc || '').trim()));
    if (dirty) window.showConfirm('مغادرة معالج التصريح', 'سيُغلق الطلب ولن تُحفظ المعلومات التي أدخلتها. أكمل الخطوة المطلوبة ثم ابدأ طلب التصريح من جديد. متابعة؟', leave);
    else leave();
};

// صفوف الإذون الثلاثة (JSA / SWP / PPE) للتقييم المختار، مع زر لإكمال الناقص
window.riskWizChainHtml = (raId) => {
    if (!raId) return '';
    const ch = window.riskChainFor(raId);
    const row = (k, tab) => ch[k]
        ? `<p class="text-emerald-300 text-[11px] font-bold">✓ ${_E(_name(tab))} — ${_E(ch[k].refNo)}</p>`
        : `<div class="flex items-center justify-between gap-2"><p class="text-rose-300 text-[11px] font-bold">✗ ${_E(_name(tab))} — مفقود</p><button onclick="window.riskWizGo('${tab}')" class="px-2.5 py-1 rounded-lg text-[10.5px] font-black shrink-0" style="background:rgba(56,189,248,0.18);border:1px solid rgba(56,189,248,0.5);color:#bae6fd;">أكمله الآن</button></div>`;
    return `<div class="rounded-xl p-2.5" style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.1);">${row('jsa', 'ck_jsa')}${row('swp', 'ck_swp')}${row('ppe', 'ck_ppe')}</div>`;
};

// رسالة واضحة عند الضغط «التالي» في الخطوة ٢ إن نقص تقييم أو إذن (الشروط نفسها كما في الطبقات السابقة)
const _nextPrev = window.riskWizNext;
window.riskWizNext = () => {
    const w = window._risk.wiz;
    if (w && w.step === 2) {
        window.riskWizRead();
        const t = window.riskWizType();
        if (t && t.level !== 'low') {
            if (!window.riskRaApprovedList().some(a => a.id === w.raId)) return window.showNotif('اختر تقييم مخاطر معتمداً (الخطوة ٢) قبل المتابعة', 'error');
            const ch = window.riskChainFor(w.raId), miss = [['jsa', 'ck_jsa'], ['swp', 'ck_swp'], ['ppe', 'ck_ppe']].filter(([k]) => !ch[k]);
            if (miss.length) return window.showNotif('ناقص قبل التصريح: ' + miss.map(([, tab]) => _name(tab)).join(' ، ') + ' — استعمل زر «أكمله الآن» أسفل التقييم', 'error');
        }
    }
    _nextPrev();
};

const _readyHtml = (t) => {
    const P = _state(), by = _by(P), lv = window.RISK_LEVELS[t.level];
    const lab = (s) => s.state === 'done' ? ['✓', '#34d399', 'جاهز'] : s.state === 'pending' ? ['⏳', '#fbbf24', 'بانتظار الاعتماد'] : ['✗', '#fb7185', 'ناقص'];
    const rows = ['ra', 'ck_jsa', 'ck_swp', 'ck_ppe'].map(k => { const [ic, col, txt] = lab(by[k]); return `<p class="text-[11px] font-bold" style="color:${col}">${ic} ${_E(_name(k))} — ${txt}</p>`; }).join('');
    const g = _gap();
    const msg = g === null ? '<p class="text-emerald-300 text-[11px] font-black mt-2">✅ كل المتطلبات جاهزة لأحدث تقييم معتمد لديك. تابع.</p>'
        : g === 'PENDING' ? '<p class="text-amber-300 text-[11px] font-black mt-2">⏳ تقييم المخاطر بانتظار الاعتماد؛ لا يمكن المتابعة قبل اعتماده.</p>'
        : `<p class="text-slate-300 text-[11px] font-black mt-2">الخطوة التالية المطلوبة: ${_E(_name(g === 'haz' ? 'haz' : g))}</p>${_btn(g, 'اذهب إلى هذه الخطوة')}`;
    return `<div id="riskWizReady" class="mt-3 rounded-xl p-3" style="background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.35);">
        <p class="text-sky-200 text-xs font-black mb-2">🛡️ ما يلزم قبل التصريح لهذا العمل (${_E(lv.label)})</p>${rows}${msg}</div>`;
};

// ماذا سيحدث بعد الإرسال (الخطوة ٤)
const _afterHtml = (w, t) => {
    const c = window.riskCtx(), ov = w.isOverride === true, lv = window.RISK_LEVELS[t.level];
    const self = ov ? window.riskAuthOverride(t.level, c.role) : window.riskAuth(t.level, c.role);
    const approver = ov ? (t.level === 'critical' ? 'المدير العام' : 'مالك الشركة') : lv.who;
    const hrs = Number(window._risk.validityHours) || window.RISK_DEFAULT_VALIDITY_H;
    const items = [self ? `يصدر التصريح فوراً ويسري <b>${hrs} ساعة</b> من لحظة الإصدار.` : `يُرسل إلى <b>${_E(approver)}</b>، ويسري <b>${hrs} ساعة</b> من لحظة اعتماده.`];
    if (t.level !== 'low' && w.raId) {
        const ra = window.riskRaApprovedList().find(a => a.id === w.raId), ch = window.riskChainFor(w.raId);
        const refs = [ra ? 'تقييم المخاطر ' + _E(ra.refNo) : '', ch.jsa ? 'JSA ' + _E(ch.jsa.refNo) : '', ch.swp ? 'SWP ' + _E(ch.swp.refNo) : '', ch.ppe ? 'PPE ' + _E(ch.ppe.refNo) : ''].filter(Boolean);
        if (refs.length) items.push('مرتبط بـ: ' + refs.join(' · ') + '.');
    }
    items.push('تتابع حالة الطلب من تبويب «تصريح العمل».');
    return `<div class="rounded-xl p-3 mt-3" style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.1);"><p class="text-slate-300 text-xs font-black mb-1.5">ماذا بعد الإرسال؟</p>${items.map(x => `<p class="text-slate-400 text-[11px] leading-relaxed">• ${x}</p>`).join('')}</div>`;
};

const _renderPrev = window.riskWizRender;
window.riskWizRender = () => {
    _renderPrev();
    const w = window._risk.wiz; if (!w) return;
    const body = document.getElementById('riskWizBody'); if (!body) return;
    const t = window.riskWizType(); if (!t) return;
    if (w.step === 1 && t.level !== 'low') body.insertAdjacentHTML('beforeend', _readyHtml(t));
    else if (w.step === 2 && t.level !== 'low') {
        const box = document.getElementById('riskRaPick');
        if (box && !document.getElementById('riskF_ra') && !/data-rkg/.test(box.innerHTML)) {
            const g = _gap();
            if (g === 'PENDING') box.insertAdjacentHTML('beforeend', '<p data-rkg class="text-amber-300 text-[11px] font-black mt-2">⏳ تقييمك بانتظار الاعتماد، انتظر اعتماده ثم عد.</p>');
            else if (g) box.insertAdjacentHTML('beforeend', `<div data-rkg>${_btn(g, 'اذهب إلى ' + _name(g))}</div>`);
        }
    } else if (w.step === 4) body.insertAdjacentHTML('beforeend', _afterHtml(w, t));
};
