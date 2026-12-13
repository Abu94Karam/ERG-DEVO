// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).

// ===== قائمة قادة الشركة: بحث + تصفية + تحميل تدريجي (للأعداد الكبيرة) =====
window._companyLeadersLimit = 30;

window.renderCompanyLeaders = (reset) => {
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    const list = document.getElementById('companyDetail_leadersList');
    if (!c || !list) return;
    if (reset) window._companyLeadersLimit = 30;
    const q = (document.getElementById('companyLeadersSearch')?.value || '').trim().toLowerCase();
    const flt = document.getElementById('companyLeadersFilter')?.value || 'all';
    const now = new Date();
    const isExp = l => !!(l.expiryDate && new Date(l.expiryDate) < now);
 
    // عدد الأعضاء الفعلي لكل قائد (مرور واحد على الأعضاء)
    const counts = {};
    (window.teamMembers || []).forEach(m => { counts[m.parentKey] = (counts[m.parentKey] || 0) + 1; });
 
    // مؤشرات الشركة (حساب الشركة لا يُحسب قائداً ولا من الحصة)
    const fieldLeaders = c.leaders.filter(l => l.isLeader !== false);
    const total = fieldLeaders.length;
    const expiredCount = fieldLeaders.filter(isExp).length;
    let used = 0, allocated = 0;
    fieldLeaders.forEach(l => { used += counts[l.id] || 0; allocated += parseInt(l.maxMembers) || 0; });
    const maxL = (c.maxLeaders !== undefined && c.maxLeaders !== null) ? Number(c.maxLeaders) : null;
    const pool = (c.memberPool !== undefined && c.memberPool !== null) ? Number(c.memberPool) : null;
    const owner = c.leaders.find(l => l.isCompanyOwner === true) || fieldLeaders[0] || null;
    const expiry = owner?.expiryDate || '';
    const daysLeft = expiry ? Math.ceil((new Date(expiry) - now) / 86400000) : null;
 
    // الرأس: الشعار + الحالة
    const av = document.getElementById('companyDetail_avatar');
    if (av) av.textContent = String(c.name || '؟').trim().charAt(0).toUpperCase();
    const countEl = document.getElementById('companyDetail_count');
    if (countEl) {
        const off = daysLeft !== null && daysLeft < 0;
        countEl.textContent = off ? 'الاشتراك منتهٍ' : 'الاشتراك نشط';
        countEl.dataset.state = off ? 'off' : 'on';
    }
 
    // مؤشرات السعة: حلقتان + بطاقة الاشتراك
    const gauge = (val, lim, label, caption) => {
        const noCap = lim === null || isNaN(lim);
        const over = !noCap && val > lim;
        const pct = noCap ? 0 : (lim > 0 ? Math.min(100, Math.round((val / lim) * 100)) : (val > 0 ? 100 : 0));
        const col = over ? 'var(--cd-rose)' : noCap ? 'var(--cd-indigo)' : pct >= 80 ? 'var(--cd-amber)' : 'var(--cd-teal)';
        return `
        <div class="cd-gauge${over ? ' is-over' : ''}">
            <div class="cd-ring" style="--p:${pct}; --c:${col};">
                <div class="cd-ring-in"><b dir="ltr">${val}</b><small>${noCap ? 'بلا سقف مسجّل' : 'من ' + lim}</small></div>
            </div>
            <p class="cd-gauge-label">${label}</p>
            <p class="cd-gauge-cap">${over ? '⚠ تجاوز الحد' : caption}</p>
        </div>`;
    };
    let subHtml;
    if (expiry) {
        const tone = daysLeft < 0 ? 'off' : daysLeft <= 30 ? 'warn' : 'ok';
        const txt = daysLeft < 0 ? `انتهى منذ ${Math.abs(daysLeft)} يوماً` : `متبقٍ ${daysLeft} يوماً`;
        subHtml = `<div class="cd-sub ${tone}"><div><p class="cd-sub-k">ينتهي الاشتراك</p><p class="cd-sub-v" dir="ltr">${esc(expiry)}</p></div><span class="cd-sub-d">${txt}</span></div>`;
    } else {
        subHtml = `<div class="cd-sub"><p class="cd-sub-k">لا يوجد تاريخ انتهاء مسجّل</p></div>`;
    }
    const statsEl = document.getElementById('companyDetail_stats');
    if (statsEl) {
        statsEl.innerHTML =
            `<div class="cd-gauges">` +
                gauge(total, maxL, 'القادة', total === 0 ? 'لا يوجد قادة بعد' : (expiredCount ? `${expiredCount} منتهٍ` : 'جميعهم نشطون')) +
                gauge(allocated, pool, 'حصص الأعضاء', `مستخدم فعلياً ${used}`) +
            `</div>` + subHtml;
    }
 
    // القادة: المالك أولاً ثم أبجدياً
    let leaders = [...c.leaders].sort((a, b) =>
        (b.isCompanyOwner === true) - (a.isCompanyOwner === true) ||
        String(a.ownerName || '').localeCompare(String(b.ownerName || ''), 'ar'));
    if (q) leaders = leaders.filter(l => String(l.ownerName || '').toLowerCase().includes(q));
    if (flt === 'active') leaders = leaders.filter(l => !isExp(l));
    if (flt === 'expired') leaders = leaders.filter(isExp);
 
    const shown = leaders.slice(0, window._companyLeadersLimit);
    list.innerHTML = shown.length ? shown.map(l => {
        const isExpired = isExp(l);
        const isOwner = l.isCompanyOwner === true;
        const isAdminAcc = isOwner && l.isLeader === false;
        const n = counts[l.id] || 0;
        const max = parseInt(l.maxMembers || 5);
        const pct = max > 0 ? Math.min(100, Math.round((n / max) * 100)) : 0;
        const tone = isExpired ? 'var(--cd-rose)' : isOwner ? 'var(--cd-amber)' : 'var(--cd-teal)';
        const fill = (n > max || pct >= 100) ? 'var(--cd-rose)' : pct >= 70 ? 'var(--cd-amber)' : 'var(--cd-teal)';
        const initial = String(l.ownerName || '؟').trim().charAt(0).toUpperCase();
        const slots = (max > 0 && max <= 12)
            ? Array.from({ length: max }, (_, i) => `<i class="cd-slot${i < n ? ' on' : ''}"></i>`).join('')
            : `<span class="cd-bar"><i style="width:${pct}%"></i></span>`;
        const roleTxt = isOwner ? (isAdminAcc ? 'حساب الشركة · ' : 'المالك · ') : '';
        const footer = isAdminAcc
            ? `<div class="cd-tile-actions"><button onclick="event.stopPropagation(); window.showCompanyTotp('${l.id}')" class="cd-mini" style="--t:#5fd4f4; --bg:rgba(95,212,244,.10); --bd:rgba(95,212,244,.34);">🔑 مصادقة</button><button onclick="event.stopPropagation(); window.regenCompanyTotp('${l.id}')" class="cd-mini" style="--t:var(--cd-amber); --bg:rgba(255,180,84,.12); --bd:rgba(255,180,84,.38);">♻️</button></div>`
            : `<div class="cd-capacity"><div class="cd-slots">${slots}</div><span class="cd-count" dir="ltr">${n} / ${max}</span></div>`;
        const hiddenOwnerBtn = isOwner ? '' : `<button onclick="event.stopPropagation(); window.setCompanyOwner('${l.id}')" class="hidden">👑 تعيين كمالك</button>`;
        return `
        <div class="cd-tile" style="--tc:${tone}; --fill:${fill};" onclick="window.closeCompanyDetailModal(); window.openSubDetail('${l.id}')">
            <div class="cd-tile-head">
                <span class="cd-initial">${esc(initial)}</span>
                <div class="cd-tile-id">
                    <p class="cd-tile-name">${isOwner ? '👑 ' : ''}${esc(l.ownerName)}</p>
                    <p class="cd-tile-sub">${roleTxt}${l.expiryDate ? 'ينتهي ' + esc(l.expiryDate) : 'بدون تاريخ انتهاء'}</p>
                </div>
                <span class="cd-state${isExpired ? ' off' : ''}">${isExpired ? 'منتهٍ' : 'نشط'}</span>
            </div>
            ${footer}
            ${hiddenOwnerBtn}
        </div>`;
    }).join('') : '<p class="cd-empty">لا نتائج</p>';
 
    const more = document.getElementById('companyLeadersMore');
    if (more) {
        const rest = leaders.length - shown.length;
        more.classList.toggle('hidden', rest <= 0);
        if (rest > 0) more.textContent = `عرض المزيد (${rest} متبقٍ)`;
    }
};


// تبديل لوحة القادة / لوحة إعدادات الشركة
window.showCompanyPane = (pane) => {
    const toSettings = pane === 'settings';
    const lead = document.getElementById('companyLeadersPane');
    const sett = document.getElementById('companySettingsPane');
    const btn = document.getElementById('companySettingsToggle');
    if (lead) { lead.classList.toggle('hidden', toSettings); lead.classList.toggle('flex', !toSettings); }
    if (sett) { sett.classList.toggle('hidden', !toSettings); sett.classList.toggle('flex', toSettings); }
     if (btn) btn.textContent = toSettings ? '→ العودة للقادة' : '⚙️ إعدادات الشركة';
    const ttl = document.getElementById('companyPaneTitle');
    if (ttl) ttl.textContent = toSettings ? 'إعدادات الشركة' : 'قادة الشركة';
    if (toSettings && window.csTab) window.csTab();
};
window.toggleCompanySettings = () => {
    const sett = document.getElementById('companySettingsPane');
    const inSettings = !!sett && !sett.classList.contains('hidden');
    if (inSettings && window._cdFromCo) { window.companyExitToHub(); return; }
    window.showCompanyPane(inSettings ? 'leaders' : 'settings');
};



// تبويبات إعدادات الشركة: تفتح النموذج وتعبّئه تلقائياً
window._csTab = 'info';
window.csTab = (t) => {
    t = t || window._csTab || 'info';
    window._csTab = t;
    document.querySelectorAll('#companySettingsPane .cs-tab').forEach(b => b.classList.toggle('is-active', b.dataset.t === t));
    document.querySelectorAll('#companySettingsPane .cs-sec').forEach(s => s.classList.toggle('hidden', s.dataset.s !== t));
    const open = (wrapId, fn) => { const w = document.getElementById(wrapId); if (w && w.classList.contains('hidden')) fn(); };
    if (t === 'info') open('companyRenameWrap', window.toggleCompanyRename);
    if (t === 'billing') open('companyBillingWrap', window.toggleCompanyBilling);
    if (t === 'quota') open('companyQuotaWrap', window.toggleCompanyQuota);
    const a = document.activeElement; if (a && a.tagName === 'INPUT') a.blur(); // لا نُظهر لوحة المفاتيح تلقائياً
};


window.companyLeadersShowMore = () => {
    window._companyLeadersLimit += 30;
    window.renderCompanyLeaders(false);
};

// استبدال عرض القادة الافتراضي بالنسخة الجديدة عند فتح تفاصيل الشركة
const _origOpenCompanyDetail = window.openCompanyDetail;
window.openCompanyDetail = (companyId) => {
    window._cdFromCo = false;
    window._csTab = 'info';
    _origOpenCompanyDetail(companyId);
    const s = document.getElementById('companyLeadersSearch'); if (s && !window._keepCompanyLeadersState) s.value = '';
    const f = document.getElementById('companyLeadersFilter'); if (f && !window._keepCompanyLeadersState) f.value = 'all';
    window.showCompanyPane('leaders');
    window.renderCompanyLeaders(true);
};

window.closeCompanyDetailModal = () => {
    const modal = document.getElementById('companyDetailModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
};

// ===== الرجوع بالترتيب: القائد ← الشركة ← الشبكة =====
// ✕ في نافذة الشركة: من الإعدادات يرجع للقادة، ومن القادة يغلق النافذة
window.companyModalBack = () => {
    const sett = document.getElementById('companySettingsPane');
    const inSettings = !!sett && !sett.classList.contains('hidden');
    if (inSettings && window._cdFromCo) window.companyExitToHub();
    else if (inSettings) window.showCompanyPane('leaders');
    else window.closeCompanyDetailModal();
};

// الخروج من إعدادات الشركة إلى شاشة إدارة الشركات الجديدة
window.companyExitToHub = () => {
    window._cdFromCo = false;
    window.closeCompanyDetailModal();
    try { if (window.coRender) window.coRender(); } catch (e) {}
};

// تذكّر الشركة عند فتح قائد منها
const _origCloseCompanyDetail = window.closeCompanyDetailModal;
window.closeCompanyDetailModal = () => {
    const cm = document.getElementById('companyDetailModal');
    const wasOpen = !!cm && !cm.classList.contains('hidden');
    _origCloseCompanyDetail();
    if (wasOpen) {
        window._justClosedCompany = window._activeCompanyId;
        setTimeout(() => { window._justClosedCompany = null; }, 0);
    }
};
const _origOpenSubDetail = window.openSubDetail;
window.openSubDetail = (docId) => {
    const cm = document.getElementById('companyDetailModal');
    const visible = !!cm && !cm.classList.contains('hidden');
    window._subDetailReturn = visible ? window._activeCompanyId : (window._justClosedCompany || null);
    return _origOpenSubDetail(docId);
};

// ✕ في نافذة القائد: يرجع إلى الشركة التي جاء منها (مع حفظ البحث والتصفية)
window.backFromSubDetail = () => {
    window.closeSubDetailModal();
    window._ldBack = null;
    const cid = window._subDetailReturn;
    window._subDetailReturn = null;
    if (cid && (window._companiesIndex || {})[cid]) {
        window._keepCompanyLeadersState = true;
        window.openCompanyDetail(cid);
        window._keepCompanyLeadersState = false;
    }
};




// ===== الرجوع إلى نافذة القائد بعد أي أداة =====
window._ldBack = null;
window._ldRemember = (docId) => { window._ldBack = { id: docId, company: window._subDetailReturn || null }; };
window.ldRestore = (delay = 0) => {
    const b = window._ldBack;
    window._ldBack = null;
    if (!b || !b.id) return;
    setTimeout(() => {
        const m = document.getElementById('subDetailModal');
        if (m && !m.classList.contains('hidden')) return;                  // ما زالت مفتوحة
        if (!(window.subscribers || []).some(x => x.id === b.id)) return;  // القائد لم يعد موجوداً
        window.openSubDetail(b.id);
        window._subDetailReturn = b.company;                               // ✕ يرجع للشركة كما كان
    }, delay);
};
window.confirmCancel = () => { window.closeConfirm(); window.ldRestore(); window.mdRestore(); };



// ===== الرجوع إلى نافذة العضو بعد تعديل أو إلغاء حذف =====
window._mdBack = null;
window._mdRemember = (docId) => { window._mdBack = { id: docId }; };
window.mdRestore = (delay = 0) => {
    const b = window._mdBack;
    window._mdBack = null;
    if (!b) return;
    setTimeout(() => {
        const m = document.getElementById('memberDetailModal');
        if (m && !m.classList.contains('hidden')) return;                    // ما زالت مفتوحة
        if (!(window.teamMembers || []).some(x => x.id === b.id)) return;    // العضو لم يعد موجوداً
        window.openMemberDetail(b.id);
    }, delay);
};



window.addEventListener('load', () => {
    // قائمة الأعضاء: عند إغلاقها نرجع لنافذة القائد
    const origRoster = window.closeLeaderQuickRosterModal;
    if (typeof origRoster === 'function') {
        window.closeLeaderQuickRosterModal = (...a) => { const r = origRoster(...a); window.ldRestore(); return r; };
    }
    // عند تأكيد أي عملية (حذف مثلاً) لا نعيد فتح النافذة
    const origConfirm = window.showConfirm;
    if (typeof origConfirm === 'function') {
        window.showConfirm = (title, msg, onConfirm) =>
            origConfirm(title, msg, (...a) => { window._ldBack = null; window._mdBack = null; return onConfirm && onConfirm(...a); });
    }
});
