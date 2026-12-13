// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).

// ===== إدارة الشركات — التصميم الجديد (المرحلة 1: الهيكل) =====
window._coFilter = 'all';
window._coSelected = null;

// التجربة: حساب مؤقت (isTrial) له قائد واحد، يُفصل عن الاشتراكات
window.coIsTrial = (c) => (c.leaders || []).some(l => l.isTrial === true);
window.coStatusOf = (c) => {
    if (window.coIsTrial(c)) {
        const o = (c.leaders || []).find(l => l.isTrial === true);
        if (!o || !o.expiryDate) return 'active';
        const d = (new Date(o.expiryDate) - new Date()) / 86400000;
        return d < 0 ? 'expired' : d <= 1 ? 'soon' : 'active';
    }
    return window._coStatusBase(c);
};
window._coStatusBase = (c) => {
    const now = new Date();
    const active = (c.leaders || []).filter(l => !(l.expiryDate && new Date(l.expiryDate) < now));
    if (!active.length) return 'expired';
    const own = (c.leaders || []).find(l => l.isCompanyOwner === true);
    if (own && own.expiryDate && new Date(own.expiryDate) < now) return 'expired';
    const last = (own && own.expiryDate) || active.map(l => l.expiryDate).filter(Boolean).sort().pop();
    if (last && (new Date(last) - now) / 86400000 <= 30) return 'soon';
    return 'active';
};

window.coRender = () => {
    const listEl = document.getElementById('coList');
    if (!listEl) return;
    window._coCounts = window.coBuildCounts();
    const index = window._companiesIndex || {};
    if (window._coSelected && !index[window._coSelected]) {
        window._coSelected = null;
        document.getElementById('coWrap').dataset.view = 'list';
    }
    const everyone = Object.values(index).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
    const trialN = everyone.filter(window.coIsTrial).length;
    const subsN = everyone.length - trialN;
    const kind = window._coKind === 'trials' ? 'trials' : 'subs';
    const all = everyone.filter(c => kind === 'trials' ? window.coIsTrial(c) : !window.coIsTrial(c));
    const kindEl = document.getElementById('coKind');
    if (kindEl) kindEl.innerHTML =
        `<button data-k="subs" class="${kind === 'subs' ? 'on' : ''}" onclick="window.coSetKind('subs')">🏢 الاشتراكات <b>${subsN}</b></button>` +
        `<button data-k="trials" class="${kind === 'trials' ? 'on' : ''}" onclick="window.coSetKind('trials')">🎯 التجارب <b>${trialN}</b></button>`;
    const rows = all.map(c => ({ c, st: window.coStatusOf(c) }));
    const counts = { all: rows.length, soon: 0, expired: 0 };
    rows.forEach(r => { if (r.st !== 'active') counts[r.st]++; });
    counts.active = rows.length - counts.expired;

    const chips = kind === 'trials'
        ? [['all', 'الكل'], ['active', 'نشطة'], ['soon', 'تنتهي غداً'], ['expired', 'منتهية']]
        : [['all', 'الكل'], ['active', 'نشطة'], ['soon', 'تنتهي قريباً'], ['expired', 'منتهية']];
    document.getElementById('coChips').innerHTML = chips.map(([k, label]) =>
        `<button class="co-chip ${window._coFilter === k ? 'on' : ''}" onclick="window.coSetFilter('${k}')">${label} ${counts[k]}</button>`).join('');

    const q = (document.getElementById('coSearch')?.value || '').trim().toLowerCase();
    const shown = rows.filter(({ c, st }) => {
        const f = window._coFilter;
        const okF = f === 'all' || (f === 'active' ? st !== 'expired' : st === f);
        const hay = ((c.name || '') + ' ' + (c.leaders || []).map(l => l.ownerName || '').join(' ')).toLowerCase();
        return okF && (!q || hay.includes(q));
    });
    listEl.innerHTML = shown.length ? shown.map(({ c, st }) => window.coItemHtml(c, st)).join('') : '<div class="co-empty">لا توجد نتائج</div>';

    document.getElementById('coCount').textContent = `${subsN} اشتراك · ${trialN} تجربة`;
    window.coRenderDetail();
    window._coCounts = null;
};

window.coRenderDetail = () => {
    const el = document.getElementById('coDetail');
    if (!el) return;
    const _a = document.activeElement;
        if (_a && _a.closest && _a.closest('#coDetail') && /^(INPUT|SELECT|TEXTAREA)$/.test(_a.tagName)) {
        if (_a.classList.contains('co-search-sm')) window.coRenderLeaders(false);
        return;
    }
    const c = (window._companiesIndex || {})[window._coSelected];
    if (!c) { el.innerHTML = '<div class="co-empty">اختر شركة من القائمة</div>'; return; }
    const s = window.coStats(c);
    const st = window.coStatusOf(c);
    const stTxt = (window.coIsTrial(c) ? { active: '🎯 تجربة مجانية نشطة', soon: '🎯 تجربة تنتهي غداً', expired: '🎯 التجربة منتهية' } : { active: 'الاشتراك نشط', soon: 'ينتهي قريباً', expired: 'الاشتراك منتهٍ' })[st];
    const card = (label, big, small, bar) => `<div class="co-card"><span class="co-k">${label}</span><b class="co-v">${big} <span class="co-s">${small}</span></b>${bar || ''}</div>`;
    const barOf = (val, lim) => lim === null ? '' : `<span class="co-bar"><i class="${window.coTone(val, lim)}" style="width:${window.coPct(val, lim)}%"></i></span>`;
    const dayTxt = s.daysLeft === null ? 'لا يوجد تاريخ انتهاء' : s.daysLeft < 0 ? `انتهى منذ ${Math.abs(s.daysLeft)} يوماً` : `متبقٍ ${s.daysLeft} يوماً`;
    const o = s.owner;
    const strip = o ? `<div class="co-gold">
        <span class="co-gtag">حساب الشركة</span>
        <b>${esc(o.ownerName || '—')}</b>
        <span class="co-s">${o.isLeader === false ? 'حساب إداري' : 'مالك الشركة وقائد'}</span>
        <span class="co-spacer"></span>
        ${o.isLeader === false ? `<button class="co-btn co-sm" onclick="window.showCompanyTotp('${o.id}')">🔑 مصادقة الحساب (TOTP)</button>` : ''}
        <button class="co-btn co-sm" onclick="window.showCompanyAccessModal('${c.id}')">🧾 الرمز التعريفي للشركة</button>
    </div>` : '';
    el.innerHTML = `<div class="co-dwrap" data-tab="${window._coTab || 'leaders'}">
        <div class="co-dh">
            <span class="co-av co-av-lg">${esc((c.name || '?').trim().charAt(0))}</span>
            <div class="co-dh-main"><h2 class="co-dname">${esc(c.name)}</h2><span class="co-status ${st}">${stTxt}</span></div>
            <span class="co-spacer"></span>
            <button class="co-btn" onclick="window.coOpenSettings('${c.id}')">⚙️ إعدادات الشركة</button>
            <button class="co-btn co-primary" onclick="window.coAddLeader('${c.id}')">+ قائد</button>
        </div>
        <div class="co-cards">
            ${card('القادة', s.total, s.maxL !== null ? `من ${s.maxL}` : 'بلا سقف مسجّل', barOf(s.total, s.maxL))}
            ${card('حصة الأعضاء', s.allocated, (s.pool !== null ? `من ${s.pool}` : 'بلا سقف مسجّل') + ` · مستخدم فعلياً ${s.used}`, barOf(s.allocated, s.pool))}
            ${card('ينتهي الاشتراك', `<span dir="ltr">${esc(s.expiry || '—')}</span>`, dayTxt, '')}
        </div>
        ${strip}
        ${window.coTabsHtml()}
        <div class="co-table">
            <div class="co-tools">
                <b>القادة</b><span class="co-pill" id="coLeadersCount"></span><span class="co-spacer"></span>
                <input class="co-search co-search-sm" type="search" placeholder="ابحث عن قائد…" value="${esc(window._coLeaderQ || '')}" oninput="window._coLeaderQ = this.value; window.coRenderLeaders(true)">
            </div>
            <div class="co-row co-th"><span>القائد</span><span>الحالة</span><span class="co-c-exp">ينتهي</span><span class="co-c-mem">الأعضاء</span><span></span></div>
            <div id="coLeadersRows"></div>
            <button id="coLeadersMore" class="co-btn co-showmore" style="display:none" onclick="window.coLeadersMore()"></button>
        </div>
       ${window.coSettingsHtml(c)}
    </div>`;

    window.coMenuClose();
    window.coRenderLeaders(true);
    if (window._coTab === 'settings') window.coLoadPayments(c.id);
};

window.coSetFilter = (k) => { window._coFilter = k; window.coRender(); };
window.coSetKind = (k) => {
    window._coKind = k === 'trials' ? 'trials' : 'subs';
    window._coFilter = 'all';
    window._coSelected = null;
    const w = document.getElementById('coWrap'); if (w) w.dataset.view = 'list';
    const q = document.getElementById('coSearch'); if (q) q.value = '';
    window.coRender();
};
window.coOpen = () => {
    window.coEnsureFormOutside();
    window.openWin('winCo');
    if (window.renderSubTable) window.renderSubTable(); else window.coRender();
};
window.coBack = () => { document.getElementById('coWrap').dataset.view = 'list'; };

// إلغاء الشكل القديم: أي طلب لفتح winSubs (للمدير) يفتح الشاشة الجديدة
if (!window._coRedirected) {
    window._coRedirected = true;
    const _openWinBeforeCo = window.openWin;
    window.openWin = (id) => {
        if (id === 'winSubs' && window.userRole === 'master') return window.coOpen();
        return _openWinBeforeCo(id);
    };
}
window.coSelect = (id) => {
    window._coSelected = id;
    window._coLeaderQ = '';
    window._coTab = 'leaders';
    window._coPayCache = {};
    document.getElementById('coWrap').dataset.view = 'detail';
    window.coRender();
};

// إعادة الرسم تلقائياً كلما تحدثت بيانات الشركات
if (!window._coWrapped) {
    window._coWrapped = true;
    const _coOrigRenderSubTable = window.renderSubTable;
    window.renderSubTable = (...a) => {
        const r = _coOrigRenderSubTable(...a);
        try { window.coRender(); } catch (e) { console.warn('coRender', e); }
        return r;
    };
}


window.coBuildCounts = () => {
    const counts = {};
    (window.teamMembers || []).forEach(m => { counts[m.parentKey] = (counts[m.parentKey] || 0) + 1; });
    return counts;
};


window.coStats = (c) => {
    const now = new Date();
    const isExp = l => !!(l.expiryDate && new Date(l.expiryDate) < now);
    const num = v => (v === undefined || v === null || v === '' || isNaN(Number(v))) ? null : Number(v);
    const counts = window._coCounts || window.coBuildCounts();
    const fieldLeaders = (c.leaders || []).filter(l => l.isLeader !== false);
    let used = 0, allocated = 0;
    fieldLeaders.forEach(l => { used += counts[l.id] || 0; allocated += parseInt(l.maxMembers) || 0; });
    const owner = (c.leaders || []).find(l => l.isCompanyOwner === true) || fieldLeaders[0] || null;
    const expiry = owner?.expiryDate || '';
    const daysLeft = expiry ? Math.ceil((new Date(expiry) - now) / 86400000) : null;
    return { total: fieldLeaders.length, expired: fieldLeaders.filter(isExp).length, used, allocated,
             maxL: num(c.maxLeaders), pool: num(c.memberPool), owner, expiry, daysLeft };
};

// لون الشريط: عادي / warn عند 80% فأكثر / bad عند التجاوز
window.coTone = (val, lim) => (lim === null || isNaN(lim)) ? '' : val > lim ? 'bad' : (lim > 0 && val / lim >= 0.8) ? 'warn' : '';
window.coPct = (val, lim) => (lim === null || isNaN(lim)) ? 0 : lim > 0 ? Math.min(100, Math.round(val / lim * 100)) : (val > 0 ? 100 : 0);

window.coItemHtml = (c, st) => {
    const s = window.coStats(c);
    const sub = window.coIsTrial(c)
        ? `🎯 تجربة · ${st === 'expired' ? 'منتهية' : s.daysLeft === null ? 'بلا تاريخ' : s.daysLeft <= 0 ? 'تنتهي اليوم' : 'متبقٍ ' + s.daysLeft + ' يوم'} · ${s.allocated} عضواً`
        : (s.pool !== null ? `${s.total} قائد · ${s.allocated} من ${s.pool} عضواً` : `${s.total} قائد · ${s.allocated} عضواً`);
    const bar = s.pool !== null ? `<span class="co-bar"><i class="${window.coTone(s.allocated, s.pool)}" style="width:${window.coPct(s.allocated, s.pool)}%"></i></span>` : '';
    return `<button class="co-item ${c.id === window._coSelected ? 'on' : ''} ${window.coIsTrial(c) ? 'trial' : ''}" onclick="window.coSelect('${c.id}')">
        <span class="co-av">${esc((c.name || '?').trim().charAt(0))}</span>
        <span class="co-item-txt"><span class="co-item-name">${esc(c.name)}</span><span class="co-item-sub">${sub}</span>${bar}</span>
        <span class="co-dot ${st}"></span>
    </button>`;
};

window.coOpenSettings = (id) => { window.openCompanyDetail(id); window._cdFromCo = true; window.showCompanyPane('settings'); };




window._coLeaderQ = '';
window._coLeaderLimit = 30;

// نموذج القائد داخل winSubs المخفية: ننقله إلى body ليظهر من الشاشة الجديدة
window.coEnsureFormOutside = () => {
    ['subFormModal', 'subDetailModal'].forEach(id => {
        const f = document.getElementById(id);
        if (f && f.parentElement !== document.body) document.body.appendChild(f);
    });
};
// ننقلهما مبكراً (قبل أن يطلبهما أي مدخل)
if (document.readyState !== 'loading') window.coEnsureFormOutside();
else document.addEventListener('DOMContentLoaded', () => window.coEnsureFormOutside());
window.coAddLeader = (id) => {
    window.coEnsureFormOutside();
    window.openAddLeaderForCompany(id);
    window._subFormReturnToCompany = null; // نبقى في الشاشة الجديدة بعد الحفظ
};

window.coRenderLeaders = (reset) => {
    const rowsEl = document.getElementById('coLeadersRows');
    const c = (window._companiesIndex || {})[window._coSelected];
    if (!rowsEl || !c) return;
    if (reset) window._coLeaderLimit = 30;
    const now = new Date();
    const isExp = l => !!(l.expiryDate && new Date(l.expiryDate) < now);
    const counts = {};
    (window.teamMembers || []).forEach(m => { counts[m.parentKey] = (counts[m.parentKey] || 0) + 1; });
    const q = (window._coLeaderQ || '').trim().toLowerCase();
    let leaders = (c.leaders || [])
        .filter(l => !(l.isCompanyOwner === true && l.isLeader === false)) // حساب الشركة في الشريط الذهبي
        .sort((a, b) => (b.isCompanyOwner === true) - (a.isCompanyOwner === true) ||
            String(a.ownerName || '').localeCompare(String(b.ownerName || ''), 'ar'));
    const totalAll = leaders.length;
    if (q) leaders = leaders.filter(l => String(l.ownerName || '').toLowerCase().includes(q));
    const shown = leaders.slice(0, window._coLeaderLimit);
    const cnt = document.getElementById('coLeadersCount');
    if (cnt) cnt.textContent = q ? `${leaders.length} من ${totalAll}` : `${totalAll}`;
    rowsEl.innerHTML = shown.length ? shown.map(l => {
        const exp = isExp(l);
        const n = counts[l.id] || 0;
        const max = parseInt(l.maxMembers || 5);
        const tone = n > max ? 'over' : (max > 0 && n >= max) ? 'full' : '';
        const mem = (max > 0 && max <= 12)
            ? `<span class="co-seg ${tone}">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`
            : `<span class="co-bar" style="width:96px"><i class="${tone === 'over' ? 'bad' : tone === 'full' ? 'warn' : ''}" style="width:${window.coPct(n, max)}%"></i></span>`;
        const ini = esc(String(l.ownerName || '؟').trim().charAt(0).toUpperCase());
        const date = l.expiryDate ? esc(l.expiryDate) : '—';
        return `<div class="co-row" onclick="window.openSubDetail('${l.id}')">
            <div class="co-who"><span class="co-av">${ini}</span><div style="min-width:0"><b>${l.isCompanyOwner === true ? '👑 ' : ''}${esc(l.ownerName || '—')}</b><span class="co-sub-m" dir="ltr">${date} · ${n}/${max}</span></div></div>
            <span class="co-st ${exp ? 'off' : ''}">${exp ? 'منتهٍ' : 'نشط'}</span>
            <span class="co-date co-c-exp" dir="ltr">${date}</span>
            <span class="co-mem co-c-mem">${mem}<span class="co-n">${n} / ${max}</span></span>
            <button class="co-dots" aria-label="إجراءات" onclick="event.stopPropagation(); window.coMenu(this, '${l.id}')">⋯</button>
        </div>`;
    }).join('') : '<div class="co-empty">لا يوجد قادة</div>';
    const more = document.getElementById('coLeadersMore');
    if (more) {
        const rest = leaders.length - shown.length;
        more.style.display = rest > 0 ? '' : 'none';
        if (rest > 0) more.textContent = `عرض المزيد (${rest} متبقٍ)`;
    }
};
window.coLeadersMore = () => { window._coLeaderLimit += 30; window.coRenderLeaders(false); };

window.coMenuClose = () => document.getElementById('coMenu')?.remove();
window.coMenu = (btn, id) => {
    const old = document.getElementById('coMenu');
    if (old) { const same = old.dataset.for === id; old.remove(); if (same) return; }
    const c = (window._companiesIndex || {})[window._coSelected];
    const l = c && c.leaders.find(x => x.id === id);
    if (!l) return;
    const nm = JSON.stringify(l.ownerName || '').replace(/"/g, '&quot;');
    const act = (code) => `onclick="window.coMenuClose(); ${code}"`;
    const m = document.createElement('div');
    m.id = 'coMenu'; m.className = 'co-menu'; m.dataset.for = id;
    m.innerHTML = `
        <button ${act(`window.openSubDetail('${id}')`)}>📂 فتح التفاصيل</button>
        <button ${act(`window.openLeaderQuickRoster('${id}', ${nm})`)}>👥 الأعضاء</button>
        <button ${act(`window.startEditSub('${id}')`)}>✏️ تعديل البيانات</button>
        <button ${act(`window.changeUserKey('sub', '${id}')`)}>🔑 تغيير الشفرة</button>
        <button ${act(`window.resetDevice('sub', '${id}')`)}>🔄 تصفير الجهاز</button>
        <hr>
        <button class="danger" ${act(`window.deleteEntry('sub', '${id}')`)}>🗑️ حذف نهائي</button>`;
    const r = btn.getBoundingClientRect();
    m.style.top = Math.min(r.bottom + 4, window.innerHeight - 330) + 'px';
    m.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 224)) + 'px';
    document.getElementById('winCo').appendChild(m);
};
if (!window._coMenuBound) {
    window._coMenuBound = true;
    document.addEventListener('click', (e) => { if (!e.target.closest('#coMenu')) window.coMenuClose(); });
}




window._coTab = 'leaders';
window._coPayCache = {};

window.coTabsHtml = () => {
    const t = window._coTab || 'leaders';
    return `<div class="co-tabs">` + [['leaders', 'القادة'], ['settings', 'الإعدادات']]
        .map(([k, l]) => `<button class="co-tab ${t === k ? 'on' : ''}" onclick="window.coSetTab('${k}')">${l}</button>`).join('') + `</div>`;
};
window.coSetTab = (k) => { window._coTab = k; window.coRenderDetail(); };

window.coSettingsHtml = (c) => {
    const raw = (window.companiesRaw || []).find(x => x.id === c.id) || {};
    const field = (c.leaders || []).filter(l => l.isLeader !== false);
    const allocated = field.reduce((s, l) => s + (parseInt(l.maxMembers) || 0), 0);
    const latest = (c.leaders || []).map(l => l.expiryDate).filter(Boolean).sort().pop() || '';
    const inp = (id, label, val, attrs = '') =>
        `<label class="co-fl"><span class="co-k">${label}</span><input id="${id}" class="co-search" value="${esc(String(val ?? ''))}" ${attrs}></label>`;
    return `<div class="co-settings" id="coSettings">
        <section class="co-box"><h4>بيانات الشركة</h4>
            ${inp('coS_name', 'اسم الشركة', c.name)}
            ${inp('coS_phone', 'رقم الهاتف', raw.phone || '', 'type="tel" dir="ltr"')}
            ${inp('coS_email', 'البريد الإلكتروني', raw.email || '', 'type="email" dir="ltr"')}
            <button class="co-btn" onclick="window.coSaveInfo()">حفظ البيانات</button>
        </section>
        <section class="co-box"><h4>الاشتراك</h4>
            ${inp('coS_price', 'سعر الاشتراك ($)', raw.planPrice || '', 'type="number" min="0"')}
            ${inp('coS_expiry', 'تاريخ الانتهاء (يُطبَّق على كل قادة الشركة)', latest, 'type="date"')}
            <button class="co-btn" onclick="window.coSaveBilling()">حفظ الاشتراك</button>
        </section>
        <section class="co-box"><h4>السقوف</h4>
            <span class="co-s">المستخدم حالياً: ${field.length} قائد · ${allocated} عضو مخصص لهم</span>
            <div class="co-two">
                ${inp('coS_maxL', 'أقصى عدد قادة', Number(raw.maxLeaders) || field.length, 'type="number" min="0"')}
                ${inp('coS_pool', 'إجمالي الأعضاء (الحصة)', Number(raw.memberPool) || allocated, 'type="number" min="0"')}
            </div>
            <div class="co-two">
                ${inp('coS_cc', 'تغييرات أكواد القادة (السقف)', Number(raw.codeChangesQuota) || 0, 'type="number" min="0"')}
                ${inp('coS_cu', 'المستخدم منها', Number(raw.codeChangesUsed) || 0, 'type="number" min="0"')}
            </div>
            <button class="co-btn" onclick="window.coSaveQuota()">حفظ السقوف</button>
        </section>
        <section class="co-box"><h4>🧾 سجل المدفوعات</h4><div id="coPayments" class="co-pay"></div></section>
        <section class="co-box co-danger"><button class="co-btn co-del" onclick="window.coDeleteCompany()">🗑️ حذف الشركة نهائياً</button></section>
    </div>`;
};

// الجسور: تنقل القيم إلى حقول النافذة القديمة ثم تستدعي دوالّها كما هي
window.coSaveInfo = () => {
    window._activeCompanyId = window._coSelected;
    const g = id => document.getElementById(id)?.value || '';
    const s = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
    s('companyRename_input', g('coS_name'));
    s('companyEditPhone_input', g('coS_phone'));
    s('companyEditEmail_input', g('coS_email'));
    window.saveCompanyName();
};
window.coSaveBilling = () => {
    window._activeCompanyId = window._coSelected;
    const g = id => document.getElementById(id)?.value || '';
    const s = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
    s('companyBilling_price', g('coS_price'));
    s('companyBilling_expiry', g('coS_expiry'));
    window.saveCompanyBilling();
};
window.coSaveQuota = () => {
    window._activeCompanyId = window._coSelected;
    const g = id => document.getElementById(id)?.value || '';
    const s = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
    s('companyQuota_leaders', g('coS_maxL'));
    s('companyQuota_pool', g('coS_pool'));
    s('companyQuota_codeChanges', g('coS_cc'));
    s('companyQuota_codeUsed', g('coS_cu'));
    window.saveCompanyQuota();
};
window.coDeleteCompany = () => { window._activeCompanyId = window._coSelected; window.deleteCompany(); };

window.coLoadPayments = async (id) => {
    const dst = () => document.getElementById('coPayments');
    if (window._coPayCache[id] && dst()) { dst().innerHTML = window._coPayCache[id]; return; }
    window._activeCompanyId = id;
    await window.loadCompanyPayments(id);
    const src = document.getElementById('companyDetail_payments');
    if (src && dst() && window._coSelected === id) {
        dst().innerHTML = src.innerHTML;
        if (!/تعذر/.test(src.innerHTML)) window._coPayCache[id] = src.innerHTML;
    }
};
