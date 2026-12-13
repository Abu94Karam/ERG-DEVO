// ES module — تقييم المخاطر: شاشة «ابدأ من هنا» وقائمة مجمّعة بترتيب منطقي (الطبقة النهائية للتبويبات).
// تغيير في العرض فقط: لا يمس البيانات ولا قواعد Firestore ولا منطق الاعتماد.
// يجب أن يُحمَّل بعد كل ملفات المخاطر الأخرى لأنه يعيد تعريف دوال التبويبات (riskTabsRefresh/riskTabSet/riskTabsInit).

const _E = (s) => (typeof window.esc === 'function' ? window.esc(s) : String(s == null ? '' : s));

// ---------- التسميات المبسّطة: عربي كبير، وإنجليزي صغير، وشرح قصير ----------
window.RISK_PLAIN = {
    home:      { ic: '🏠', ar: 'ابدأ من هنا',         en: 'Start here',            d: 'نظرة سريعة على ما يلزمك الآن' },
    haz:       { ic: '👁️', ar: 'تحديد الأخطار',       en: 'Hazard identification', d: 'حدّد ما قد يؤذي في موقع العمل قبل أن تبدأ', n: 1 },
    ra:        { ic: '⚠️', ar: 'تقييم المخاطر',       en: 'Risk assessment',       d: 'قيّم كل خطر وحدّد إجراءات التحكم ثم اعتمده', n: 2 },
    ck_jsa:    { ic: '📝', ar: 'تحليل المهمة (JSA)',  en: 'Job safety analysis',   d: 'قسّم العمل إلى خطواته وبيّن خطر كل خطوة', n: 3 },
    ck_swp:    { ic: '📘', ar: 'إجراء العمل الآمن',   en: 'Safe work procedure',   d: 'اعتمد طريقة تنفيذ العمل خطوة بخطوة', n: 4 },
    ck_ppe:    { ic: '🧤', ar: 'فحص معدات الوقاية',   en: 'PPE check',             d: 'تأكد أن معدات كل فرد سليمة ومناسبة', n: 5 },
    permits:   { ic: '📋', ar: 'تصريح العمل',         en: 'Permit to work',        d: 'الإذن الرسمي بالبدء، ويصدر بعد اكتمال الخطوات', n: 6 },
    inc:       { ic: '🚨', ar: 'الحوادث والوشيكة',    en: 'Incidents & near-miss', d: 'بلّغ عن أي حادث أو موقف كاد يقع، وتابع التحقيق' },
    capa:      { ic: '🛠️', ar: 'الإجراءات التصحيحية', en: 'Corrective actions',    d: 'تابع إصلاح أسباب ما حدث' },
    dash:      { ic: '📊', ar: 'لوحة المؤشرات',       en: 'Dashboard',             d: 'أرقام الامتثال والتصاريح والحوادث' },
    audit:     { ic: '🔍', ar: 'التدقيق والتفتيش',    en: 'Audit & inspection',    d: 'تفتيش المواقع والمقاولين ومتابعة النتائج' },
    training:  { ic: '🎓', ar: 'التدريب والشهادات',   en: 'Training',              d: 'دورات الأفراد وتواريخ انتهائها' },
    ppe:       { ic: '🦺', ar: 'سجل معدات الوقاية',   en: 'PPE register',          d: 'من استلم ماذا، ومتى يلزم الاستبدال' },
    emergency: { ic: '🚑', ar: 'الطوارئ والخطط',      en: 'Emergency',             d: 'جهات الاتصال وخطط الإخلاء والتمارين' },
    qpath:     { ic: '✅', ar: 'مسار الجودة',         en: 'Quality path',          d: 'مسارات تدريبية في الجودة (ISO وأدوات الجودة) مع تتبّع تقدمك' },
    myrec:     { ic: '🗂️', ar: 'سجلاتي',              en: 'My records',            d: 'تدريبي ومعداتي وما يخصني' }
};
window.RISK_GROUPS = [
    { id: 'path',   ar: 'قبل بدء العمل',        en: 'Before work',          keys: ['haz', 'ra', 'ck_jsa', 'ck_swp', 'ck_ppe', 'permits'] },
    { id: 'after',  ar: 'أثناء العمل وبعده',    en: 'During & after work',  keys: ['inc', 'capa'] },
    { id: 'follow', ar: 'المتابعة والامتثال',   en: 'Follow-up',            keys: ['dash', 'audit', 'training', 'ppe', 'emergency', 'qpath', 'myrec'] }
];
const _AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦'];

// تبويب «ابدأ من هنا» أول القائمة (مرة واحدة)
if (!window.RISK_TABS.some(t => t.k === 'home')) {
    window.RISK_TABS.unshift({ k: 'home', label: 'Start here - ابدأ من هنا', panel: 'riskHomePanel', render: 'riskHomeRender' });
}

// عناصر المرجع والإعدادات (حسب الدور)
window.riskToolItems = () => {
    const role = window.riskCtx().role, items = [];
    if (role === 'master') items.push({ ic: '📚', ar: 'مكتبة المخاطر', en: 'Risk library', d: 'أنواع العمل والقاموس والنسخ الاحتياطي', fn: 'window.riskLibOpen()' });
    items.push({ ic: '📖', ar: 'القاموس', en: 'Glossary', d: 'مصطلحات السلامة بالعربية والإنجليزية', fn: 'window.riskGlossOpen()' });
    if (role === 'owner' || role === 'master') items.push({ ic: '⚙️', ar: 'إعدادات التصاريح', en: 'Permit settings', d: 'مدة الصلاحية والمرجعية وحدود التدقيق', fn: 'window.riskOpenSettings()' });
    return items;
};

const _plain = (t) => {
    const p = window.RISK_PLAIN[t.k];
    if (p) return p;
    const parts = String(t.label || '').split(' - ');
    return { ic: (window.RISK_SIDE_ICONS && window.RISK_SIDE_ICONS[t.k]) || '•', ar: parts.slice(1).join(' - ') || parts[0], en: parts[0], d: '' };
};

// ---------- حالة مسار العمل الآمن (دالة نقية قابلة للاختبار) ----------
// D = { steps, ras, permits }  ← قوائم المستخدم الحالية؛ now = الوقت بالملّي ثانية
window.riskHomePathState = (D, now) => {
    const steps = D.steps || [], ras = D.ras || [], permits = D.permits || [];
    const valid = (s) => !!s && s.status === 'issued' && (s.validUntil || 0) > now;
    const latest = (arr, f) => arr.slice().sort((a, b) => (f(b) || 0) - (f(a) || 0))[0];
    const haz = latest(steps.filter(s => s.stepKey === 'hazid' && valid(s)), s => s.validUntil);
    const raOk = latest(ras.filter(r => r.status === 'approved' && (r.reviewDue || 0) > now), r => r.approvedAt || r.createdAt);
    const raPend = latest(ras.filter(r => r.status === 'pending'), r => r.createdAt);
    const pick = (k) => raOk ? latest(steps.filter(s => s.stepKey === k && valid(s) && s.assessmentId === raOk.id), s => s.validUntil) : null;
    const jsa = pick('jsa'), swp = pick('swp'), ppe = pick('ppe');
    const pst = (p) => (p.status === 'approved' && p.expiresAt && p.expiresAt < now) ? 'expired' : p.status;
    const permitOk = latest(permits.filter(p => pst(p) === 'approved'), p => p.createdAt);
    const permitPend = latest(permits.filter(p => p.status === 'pending'), p => p.createdAt);
    const chain = !!(jsa && swp && ppe);

    const out = [];
    // إذن الخطوة ١ لا يمنع التصريح إن كان تقييم المخاطر ساري المفعول، فلا نفرض تجديده
    out.push(haz ? { k: 'haz', n: 1, state: 'done', until: haz.validUntil }
                 : (raOk || raPend) ? { k: 'haz', n: 1, state: 'optional' }
                 : { k: 'haz', n: 1, state: 'ready' });
    if (raOk) out.push({ k: 'ra', n: 2, state: 'done', until: raOk.reviewDue });
    else if (raPend) out.push({ k: 'ra', n: 2, state: 'pending' });
    else out.push(haz ? { k: 'ra', n: 2, state: 'ready' } : { k: 'ra', n: 2, state: 'locked', reason: 'أكمل الخطوة ١ (تحديد الأخطار) أولاً' });
    [['ck_jsa', 3, jsa], ['ck_swp', 4, swp], ['ck_ppe', 5, ppe]].forEach(([k, n, s]) => {
        if (s) out.push({ k, n, state: 'done', until: s.validUntil });
        else out.push(raOk ? { k, n, state: 'ready' } : { k, n, state: 'locked', reason: 'اعتمد تقييم المخاطر (الخطوة ٢) أولاً' });
    });
    if (permitOk) out.push({ k: 'permits', n: 6, state: 'done', until: permitOk.expiresAt, permit: permitOk });
    else if (permitPend) out.push({ k: 'permits', n: 6, state: 'pending' });
    else out.push(chain ? { k: 'permits', n: 6, state: 'ready' } : { k: 'permits', n: 6, state: 'locked', reason: 'أكمل الخطوات ٣ و٤ و٥ أولاً' });

    // «التالي» = أول خطوة متاحة غير منجزة؛ وإن لم توجد فأول خطوة بانتظار الاعتماد
    let nextKey = null;
    const firstReady = out.find(s => s.state === 'ready');
    if (firstReady) { firstReady.state = 'next'; nextKey = firstReady.k; }
    else { const p = out.find(s => s.state === 'pending'); if (p) nextKey = p.k; }
    return { steps: out, nextKey, allDone: out.every(s => s.state === 'done' || s.state === 'optional') };
};

// ---------- القائمة الجانبية المجمّعة ----------
window.riskToolsRefresh = () => {
    const el = document.getElementById('riskTools'); if (!el) return;
    el.innerHTML = window.riskToolItems().map(t => `<button onclick="${t.fn}" class="rk-item" title="${_E(t.d)}"><span class="rk-ic">${t.ic}</span><span class="rk-lb">${_E(t.ar)}<small>${_E(t.en)}</small></span></button>`).join('');
};

window.riskTabsRefresh = () => {
    const nav = document.getElementById('riskTabs'); if (!nav) return;
    const cur = window._risk.tab;
    const vis = window.RISK_TABS.filter(window.riskTabVisible);
    const byKey = {}; vis.forEach(t => { byKey[t.k] = t; });
    const used = new Set();
    const item = (t) => {
        used.add(t.k);
        const p = _plain(t), n = t.badge ? (t.badge() || 0) : 0, on = cur === t.k;
        const ic = p.n ? `<span class="rk-ic rk-num">${_AR_DIGITS[p.n]}</span>` : `<span class="rk-ic">${p.ic}</span>`;
        return `<button onclick="window.riskTabSet('${t.k}')" class="rk-item${on ? ' on' : ''}" title="${_E(p.d)}">${ic}<span class="rk-lb">${_E(p.ar)}<small>${_E(p.en)}</small></span>${n ? `<span class="rk-badge">${n}</span>` : ''}</button>`;
    };
    let html = byKey.home ? item(byKey.home) : '';
    window.RISK_GROUPS.forEach(g => {
        const keys = g.keys.slice();
        if (g.id === 'follow') vis.forEach(t => { if (t.k !== 'home' && !window.RISK_GROUPS.some(x => x.keys.includes(t.k)) && !keys.includes(t.k)) keys.push(t.k); });
        const rows = keys.filter(k => byKey[k]).map(k => item(byKey[k]));
        if (rows.length) html += `<p class="rk-sec rk-grp">${_E(g.ar)}</p>` + rows.join('');
    });
    nav.innerHTML = html;
    const ct = window.RISK_TABS.find(t => t.k === cur);
    if (ct) {
        const p = _plain(ct), ti = document.getElementById('riskTitle'), te = document.getElementById('riskTitleEn');
        if (ti) ti.textContent = p.ar;
        if (te) te.textContent = p.en;
    }
    window.riskToolsRefresh();
    if (cur === 'dash' && typeof window.riskDashRender === 'function') window.riskDashRender();
    if (cur === 'home') window.riskHomeRender(true);
};

window.riskTabSet = (k) => {
    let tab = window.RISK_TABS.find(t => t.k === k);
    if (!tab || !window.riskTabVisible(tab)) { k = 'home'; tab = window.RISK_TABS.find(t => t.k === k); }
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
    if (!window._risk.tabInit) { window._risk.tabInit = true; window._risk.tab = 'home'; }
    window.riskTabSet(window._risk.tab);
};

// ---------- شاشة «ابدأ من هنا» ----------
const _fmtD = (ts) => { const d = new Date(ts); return d.getDate() + '/' + (d.getMonth() + 1); };
const _ROLE_AR = { master: 'المدير العام', owner: 'مالك الشركة', leader: 'قائد الفريق', member: 'عضو' };

const _homeData = () => ({
    steps: typeof window.riskStepsAll === 'function' ? window.riskStepsAll() : (window._risk.steps || []),
    ras: window._risk.assessments || [],
    permits: window._risk.permits || []
});

const _stepChip = (s) => {
    if (s.state === 'done') return s.k === 'permits' && s.permit && typeof window.riskLeft === 'function' && window.riskLeft(s.permit)
        ? 'ساري · متبقٍ ' + window.riskLeft(s.permit) : 'ساري حتى ' + _fmtD(s.until);
    if (s.state === 'pending') return 'بانتظار الاعتماد';
    if (s.state === 'next') return 'التالي · ابدأ من هنا';
    if (s.state === 'ready') return 'متاح الآن';
    if (s.state === 'optional') return 'اختياري الآن · يُجدَّد مع تقييم جديد';
    return s.reason || 'مقفل';
};

window.riskHomeGo = (k) => {
    const P = window._risk._homeP;
    const s = P && P.steps.find(x => x.k === k);
    if (s && s.state === 'locked') return window.showNotif(s.reason || 'أكمل الخطوات السابقة أولاً', 'info');
    window.riskTabSet(k);
};
window.riskHomeStart = () => {
    const P = window.riskHomePathState(_homeData(), Date.now());
    const k = P.nextKey || 'permits';
    window.riskTabSet(k);
    const s = P.steps.find(x => x.k === k);
    if (k === 'permits' && s && s.state === 'next' && typeof window.riskNewPermit === 'function') setTimeout(() => window.riskNewPermit(), 60);
};
window.riskHomeReport = () => {
    window.riskTabSet('inc');
    if (typeof window.riskIncNew === 'function') setTimeout(() => window.riskIncNew(), 60);
};
window.riskHomePending = () => {
    const k = ['permits', 'ra', 'inc'].find(x => { const t = window.RISK_TABS.find(y => y.k === x); return t && t.badge && window.riskTabVisible(t) && (t.badge() || 0) > 0; });
    if (k) window.riskTabSet(k);
};

window.riskHomeRender = (quiet) => {
    const el = document.getElementById('riskHomePanel'); if (!el) return;
    if (!window._risk._homeTimer) {
        window._risk._homeTimer = setInterval(() => {
            const w = document.getElementById('winRiskPermits');
            if (window._risk.tab === 'home' && w && !w.classList.contains('hidden')) window.riskHomeRender(true);
        }, 4000);
    }
    const c = window.riskCtx(), now = Date.now();
    const P = window.riskHomePathState(_homeData(), now);
    window._risk._homeP = P;
    const mgr = c.role !== 'member';
    const badgeOf = (k) => { const t = window.RISK_TABS.find(y => y.k === k); return t && t.badge && window.riskTabVisible(t) ? (t.badge() || 0) : 0; };
    const pendingN = mgr ? ['permits', 'ra', 'inc'].reduce((a, k) => a + badgeOf(k), 0) : 0;
    const sig = JSON.stringify([c.role, c.name, P.steps.map(s => [s.state, s.until || 0]), pendingN, window.RISK_TABS.filter(window.riskTabVisible).map(t => t.k + ':' + badgeOf(t.k))]);
    if (quiet && el.dataset.sig === sig) return;
    el.dataset.sig = sig;

    const nextS = P.steps.find(s => s.k === P.nextKey);
    const startSub = P.allDone ? 'كل الخطوات سارية' : nextS ? ('التالي: ' + _AR_DIGITS[nextS.n] + ' · ' + window.RISK_PLAIN[nextS.k].ar) : 'تابع الخطوات المعلّقة';
    const stepCard = (s) => {
        const p = window.RISK_PLAIN[s.k];
        return `<button onclick="window.riskHomeGo('${s.k}')" class="rkh-st rkh-st-${s.state}"><span class="rkh-n">${_AR_DIGITS[s.n]}</span><span class="rkh-st-b"><b>${_E(p.ar)}</b><small>${_E(_stepChip(s))}</small></span></button>`;
    };
    const row = (ic, ar, d, onclick, badge) => `<button onclick="${onclick}" class="rkh-row"><span class="rkh-ic">${ic}</span><span class="rkh-rb"><b>${_E(ar)}</b><small>${_E(d)}</small></span>${badge ? `<span class="rk-badge">${badge}</span>` : ''}<span class="rkh-ch">‹</span></button>`;
    const vis = window.RISK_TABS.filter(window.riskTabVisible), byKey = {}; vis.forEach(t => { byKey[t.k] = t; });
    const groupCard = (title, rows) => rows.length ? `<div class="rkh-card"><h3 class="rkh-h2">${_E(title)}</h3>${rows.join('')}</div>` : '';
    const rowsFor = (keys) => keys.filter(k => byKey[k]).map(k => { const p = window.RISK_PLAIN[k] || _plain(byKey[k]); return row(p.ic, p.ar, p.d, `window.riskTabSet('${k}')`, badgeOf(k)); });
    const afterRows = rowsFor(window.RISK_GROUPS[1].keys);
    const followKeys = window.RISK_GROUPS[2].keys.slice();
    vis.forEach(t => { if (t.k !== 'home' && !window.RISK_GROUPS.some(x => x.keys.includes(t.k))) followKeys.push(t.k); });
    const followRows = rowsFor(followKeys);
    const toolRows = window.riskToolItems().map(t => row(t.ic, t.ar, t.d, t.fn, 0));

    el.innerHTML = `<div class="rkh">
        <div class="rkh-hello"><p class="rkh-hi">مرحباً ${_E(c.name)}</p>
        <p class="rkh-sub">${_E(_ROLE_AR[c.role] || '')} · اتبع الخطوات من ١ إلى ٦ قبل أي عمل ذي خطورة، ولا يمكن تخطي خطوة.</p></div>
        <div class="rkh-actions">
            <button onclick="window.riskHomeStart()" class="rkh-act rkh-act-main"><span class="rkh-act-ic">▶</span><b>ابدأ عملاً جديداً</b><small>${_E(startSub)}</small></button>
            <button onclick="window.riskHomeReport()" class="rkh-act"><span class="rkh-act-ic">🚨</span><b>أبلغ عن حادث</b><small>حتى لو كان وشيكاً</small></button>
        </div>
        ${pendingN ? `<button onclick="window.riskHomePending()" class="rkh-pend"><span>${pendingN} ${pendingN === 1 ? 'طلب بانتظار اعتمادك' : 'طلبات بانتظار اعتمادك'}</span><span class="rkh-ch">‹</span></button>` : ''}
        <h3 class="rkh-h">مسار العمل الآمن <small>أكمل الخطوات بالترتيب</small></h3>
        <div class="rkh-path">${P.steps.map(stepCard).join('')}</div>
        <div class="rkh-groups">${groupCard('أثناء العمل وبعده', afterRows)}${groupCard('المتابعة والامتثال', followRows)}${groupCard('المرجع والإعدادات', toolRows)}</div>
    </div>`;
};
