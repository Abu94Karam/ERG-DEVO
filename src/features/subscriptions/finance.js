// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, doc, getDocs, writeBatch } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';

// ===== نافذة المالية والاشتراكات =====
window.financeTab = (tab) => {
        ['stats','pending','trials','payments','blocked','pricing'].forEach(t => {
        document.getElementById(`fpanel_${t}`)?.classList.add('hidden');
        document.getElementById(`fpanel_${t}`)?.classList.remove('flex');
        document.getElementById(`ftab_${t}`)?.classList.remove('is-active');
    });
    const panel = document.getElementById(`fpanel_${tab}`);
    panel?.classList.remove('hidden');
    panel?.classList.add('flex');
    document.getElementById(`ftab_${tab}`)?.classList.add('is-active');
    const _titles = { stats:'الإحصائيات', pending:'الطلبات المعلقة', trials:'التجارب المجانية', payments:'سجل الدفعات والمشتركون', blocked:'الأرقام المحظورة', pricing:'الأسعار والباقات' };
    const _ft = document.getElementById('finSectionTitle');
    if (_ft) _ft.textContent = _titles[tab] || '';
    if (tab === 'pending') window.loadFinancePending();
// تحديث badges التبويبات
        const updateBadge = (id, count) => {
            const el = document.getElementById(`ftab_${id}_badge`);
            if (!el) return;
            if (count > 0) { el.textContent = count; el.classList.remove('hidden'); }
            else el.classList.add('hidden');
        };
        // جلب عدد الطلبات المعلقة
        getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'pending_requests'))
            .then(s => updateBadge('pending', s.docs.filter(d => d.data().status === 'Pending Payment Verification').length))
            .catch(() => {});
        // جلب عدد التجارب المعلقة
        getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'trial_requests'))
            .then(s => updateBadge('trials', s.docs.filter(d => d.data().status === 'pending').length))
            .catch(() => {});
        // جلب عدد المحظورين
        getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'blocked_phones'))
            .then(s => updateBadge('blocked', s.size))
            .catch(() => {});
    window.loadFinanceStats();
    if (tab === 'trials') window.loadTrials();
    if (tab === 'payments') window.loadPayments();
    if (tab === 'blocked') window.loadBlocked();
    if (tab === 'pricing') window.loadPricingSettings();
};


window.loadFinanceStats = async () => {
    try {
        const subsSnap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'subscribers'));
        const subs = subsSnap.docs.map(d => d.data()).filter(s => s.isPaid);
        const reqSnap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'pending_requests'));
        const approvedIncome = reqSnap.docs.map(d => d.data())
            .filter(r => r.status === 'Approved')
            .reduce((a, r) => a + (Number(r.price) || 0), 0);
        const manualIncome = subs
            .filter(s => !s.parentRequest && s.paymentStatus === 'paid')
            .reduce((a, s) => a + (Number(s.pricePaid) || 0), 0);
        const totalIncome = approvedIncome + manualIncome;

        const byCompany = {};
        subs.forEach(s => { const k = s.companyId || s.subKey; (byCompany[k] = byCompany[k] || []).push(s); });
        const nowTs = Date.now();
        const isLive = s => s.status === 'active' && !(s.expiryDate && new Date(s.expiryDate).getTime() < nowTs);
        const groups = Object.values(byCompany);
        const activeSubs = groups.filter(g => g.some(isLive)).length;
        const expiredSubs = groups.length - activeSubs;

        const trialsSnap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'trials'));
        const pendingTrials = trialsSnap.docs.filter(d => d.data().status === 'pending').length;
        const activeTrials = trialsSnap.docs.filter(d => d.data().status === 'active').length;

        const statsEl = document.getElementById('financeStats');
                const kpi = (cls, ico, tag, val, lbl, c, soft, unit = '') => `
            <div class="fin-kpi ${cls}" style="--k:${c};--k-soft:${soft}">
                <div class="k-top"><span class="k-ico">${ico}</span><span class="k-tag">${tag}</span></div>
                <div class="k-val">${val}${unit ? `<small>${unit}</small>` : ''}</div>
                <div class="k-lbl">${lbl}</div>
            </div>`;
        if (statsEl) statsEl.innerHTML =
            kpi('is-hero', '💵', 'سنوي', totalIncome,   'إجمالي الدخل',   '#38bdf8', 'rgba(56,189,248,.18)', '$') +
            kpi('',        '✅', 'نشط',  activeSubs,    'شركات نشطة',    '#34d399', 'rgba(52,211,153,.16)') +
            kpi('',        '⛔', 'منتهي', expiredSubs,  'شركات منتهية',  '#fb7185', 'rgba(251,113,133,.16)') +
            kpi('',        '⏳', 'معلق', pendingTrials, 'تجارب معلقة',   '#fbbf24', 'rgba(251,191,36,.16)') +
            kpi('',        '🎯', 'نشط',  activeTrials,  'تجارب نشطة',    '#c084fc', 'rgba(192,132,252,.16)');
    } catch(e) {}
};

window.loadFinancePending = async () => {
    const list = document.getElementById('finPendingList');
    if (!list) return;
    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'pending_requests'));
        const pending = snap.docs.map(d => ({id: d.id, ...d.data()})).filter(r => r.status === 'Pending Payment Verification');
                if (pending.length === 0) { list.innerHTML = `<div class="fin-empty"><div class="fe-ico">✅</div><p class="fe-t">لا توجد طلبات معلقة</p><p class="fe-s">جميع الطلبات تمت معالجتها</p></div>`; return; }
        list.innerHTML = pending.map(r => `
            <div class="fin-card">
                <div class="fc-top">
                    <div class="fc-av">${esc(String(r.name || '?').trim().charAt(0))}</div>
                    <div class="fc-info">
                        <p class="fc-name">${esc(r.name)}</p>
                        <p class="fc-co">🏢 ${esc(r.companyName || r.name)}</p>
                    </div>
                    <span class="fin-pill warn">⏳ بانتظار المراجعة</span>
                </div>
                <div class="fc-stats">
                    <div class="fc-stat" style="--k:#818cf8"><b>${esc(r.payMethod || 'CliQ')}</b><small>طريقة الدفع</small></div>
                    <div class="fc-stat" style="--k:#34d399"><b>${esc(r.price || 0)} $</b><small>المبلغ</small></div>
                    <div class="fc-stat" style="--k:#c084fc"><b>${esc(r.totalLeaders || 1)} قائد</b><small>عدد القادة</small></div>
                </div>
                <div class="fc-meta">
                    <span class="fc-chip">🕒 ${new Date(r.timestamp).toLocaleString('ar-SA')}</span>
                    <span class="fc-chip" dir="ltr">📞 ${esc(r.phone)}</span>
                    <span class="fc-chip" dir="ltr">🔑 ${esc(r.transferRef || '—')}</span>
                </div>
                <div class="fc-actions">
                    <button class="fa fa-ok" onclick="window.approveRequest('${escJs(r.id)}','${escJs(r.name)}','${escJs(r.phone)}')">✅ اعتماد</button>
                    <button class="fa fa-bad" onclick="window.rejectRequest('${escJs(r.id)}','${escJs(r.name)}')">❌ رفض</button>
                </div>
            </div>`).join('');
    } catch(e) { list.innerHTML = '<p class="text-center text-rose-500 text-xs py-10">خطأ في التحميل</p>'; }
};

window.loadTrials = async () => {
    const list = document.getElementById('finTrialsList');
    if (!list) return;
    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'trials'));
        const trials = snap.docs.map(d => ({id: d.id, ...d.data()}));
        if (trials.length === 0) { list.innerHTML = `<div class="fin-empty"><div class="fe-ico">📭</div><p class="fe-t">لا توجد طلبات تجربة</p></div>`; return; }
        list.innerHTML = trials.map(t => {
            const isPending = t.status === 'pending';
            const isRejected = t.status === 'rejected';
            const isActive = t.status === 'active' && t.expiryDate > Date.now();
            const daysLeft = t.expiryDate ? Math.ceil((t.expiryDate - Date.now()) / (1000*60*60*24)) : 0;
            const pill = isPending ? ['warn', '⏳ بانتظار الموافقة']
                : isRejected ? ['bad', '❌ مرفوض']
                : isActive ? ['ok', `✅ نشط — ${daysLeft} أيام`]
                : ['mute', '⛔ منتهي'];
            const actions = isPending ? `
                <button class="fa fa-ok" onclick="window.activateTrialByAdmin('${escJs(t.id)}','${escJs(t.name)}','${escJs(t.phone)}','${escJs(t.email||'')}')">✅ موافقة</button>
                <button class="fa fa-bad" onclick="window.rejectTrialByAdmin('${escJs(t.id)}','${escJs(t.name)}')">❌ رفض</button>
            ` : `
                <button class="fa fa-warn" onclick="window.blockTrial('${escJs(t.id)}','${escJs(t.name)}')">🚫 حظر</button>
                <button class="fa" onclick="window.deleteTrial('${escJs(t.id)}')">🗑️ حذف</button>
            `;
            return `
            <div class="fin-card">
                <div class="fc-top">
                    <div class="fc-av">${esc(String(t.name || '?').trim().charAt(0))}</div>
                    <div class="fc-info">
                        <p class="fc-name">${esc(t.name)}</p>
                        <p class="fc-co fc-ltr">${esc(t.phone)}</p>
                    </div>
                    <span class="fin-pill ${pill[0]}">${pill[1]}</span>
                </div>
                <div class="fc-actions">${actions}</div>
            </div>`;
        }).join('');
    } catch(e) { list.innerHTML = '<p class="text-center text-rose-500 text-xs py-10">خطأ في التحميل</p>'; }
};

window.loadPayments = async () => {
    const list = document.getElementById('finPaymentsList');
    if (!list) return;
    // تجميع المشتركين حسب الشركة: بطاقة واحدة لكل شركة
    const groups = {};
    (window.subscribers || []).forEach(s => { const k = s.companyId || s.id; (groups[k] = groups[k] || []).push(s); });
    const rows = Object.keys(groups).map(cid => ({ cid, arr: groups[cid], name: window._hubName(cid) }))
        .sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
    if (rows.length === 0) { list.innerHTML = `<div class="fin-empty"><div class="fe-ico">📭</div><p class="fe-t">لا يوجد مشتركون</p></div>`; return; }
    list.innerHTML = rows.map(r => {
        const leaders = r.arr.filter(s => s.isCompanyOwner !== true);
        const live = r.arr.some(s => s.status === 'active');
        const ids = new Set(leaders.map(s => s.id));
        const membersCount = (window.teamMembers || []).filter(m => ids.has(m.parentKey)).length;
        const nearest = r.arr.map(s => s.expiryDate).filter(Boolean).sort()[0];
        const search = (r.name + ' ' + r.arr.map(s => (s.ownerName || '') + ' ' + (s.subKey || '')).join(' ')).toLowerCase();
        return `
        <div class="fin-card payment-item" data-search="${esc(search)}">
            <div class="fc-top">
                <div class="fc-av">${esc(String(r.name).trim().charAt(0))}</div>
                <div class="fc-info">
                    <p class="fc-name">🏢 ${esc(r.name)}</p>
                    <p class="fc-co">🎖️ ${leaders.length} قائد · 👥 ${membersCount} عضو</p>
                </div>
                <span class="fin-pill ${live ? 'ok' : 'bad'}">${live ? '✅ نشط' : '⛔ منتهي'}</span>
            </div>
            <div class="fc-meta">
                <span class="fc-chip">📅 أقرب انتهاء: ${esc(nearest || 'غير محدد')}</span>
            </div>
            <div class="fc-actions">
                <button class="fa fa-main" onclick="window.openCompanyHub('${escJs(r.cid)}')">🏢 فتح الشركة</button>
            </div>
        </div>`;
    }).join('');
};

window._FEAT_GROUPS = { tools:'🛠️ الأدوات', field:'📡 الميدان', comms:'💬 التواصل', data:'🗂️ البيانات', admin:'⚙️ الإدارة' };

window.openFeaturesModal = (id) => {
    const s = (window.subscribers || []).find(x => x.id === id);
    if (!s) return;
    document.getElementById('featModal')?.remove();
    const feats = s.features || null; // null = بدون قيود (كل المزايا متاحة)
    const label = (f) => window.FEATURE_LABELS[f] || (window.FEATURE_APPS.find(a => a.key === f) || {}).label || f;
    const card = (cls, f, checked) => `
        <label class="fm-card">
            <input type="checkbox" class="${cls}" data-feat="${f}" ${checked ? 'checked' : ''}>
            <span class="fm-card-body">
                <span class="fm-card-ico">${window.FEATURE_ICONS[f] || '⚙️'}</span>
                <span class="fm-card-lbl">${label(f)}</span>
                <span class="fm-switch"></span>
            </span>
        </label>`;
    const group = (title, keys, cls, isOn) => keys.length ? `
        <div class="fm-group">
            <div class="fm-group-h">${title}</div>
            <div class="fm-grid">${keys.map(k => card(cls, k, isOn(k))).join('')}</div>
        </div>` : '';
    const reg = window.FEATURE_REGISTRY;
    const leaderPane =
        group('🖥️ تطبيقات سطح المكتب', window.FEATURE_APPS.map(a => a.key), 'subFeatCheck', k => window.featChecked(feats, k)) +
        Object.keys(window._FEAT_GROUPS).map(g =>
            group(window._FEAT_GROUPS[g], reg.filter(f => f.group === g).map(f => f.key), 'subFeatCheck', k => window.featChecked(feats, k))
        ).join('');
    const memberPane = Object.keys(window._FEAT_GROUPS).map(g =>
        group(window._FEAT_GROUPS[g], reg.filter(f => f.group === g && f.member).map(f => f.key), 'subMemFeatCheck', k => window.featChecked(s.memberFeatures, k))
    ).join('');

    const m = document.createElement('div');
    m.id = 'featModal';
    m.className = 'fm-overlay';
    m.innerHTML = `
        <div class="fm-box" role="dialog" aria-modal="true">
            <div class="fm-head">
                <div class="fm-head-ico">🧩</div>
                <div class="fm-head-txt">
                    <b>${esc(s.companyName || '')}${s.isCompanyOwner === true ? ' 👑' : ''}</b>
                    <small>${esc(s.ownerName || '')} · <span dir="ltr">${esc(s.subKey || '')}</span></small>
                </div>
                <button class="fm-x" onclick="window.closeFeaturesModal()">✕</button>
            </div>
            <div class="fm-tabs">
                <button class="fm-tab is-active" data-t="leader" onclick="window.fmTab('leader')">👤 مزايا القائد</button>
                <button class="fm-tab" data-t="members" onclick="window.fmTab('members')">👥 صلاحيات الأعضاء التابعين</button>
                <span class="fm-count" id="fmCount"></span>
            </div>
            <div class="fm-body">
                <div class="fm-pane" data-pane="leader">${leaderPane}</div>
                <div class="fm-pane hidden" data-pane="members">${memberPane}</div>
            </div>
            <div class="fm-foot">
                <div class="fm-foot-l">
                    <button class="fm-ghost" onclick="window.fmAll(true)">✔ تحديد الكل</button>
                    <button class="fm-ghost" onclick="window.fmAll(false)">✖ إلغاء الكل</button>
                </div>
                <div class="fm-foot-r">
                    <button class="fm-ghost" onclick="window.closeFeaturesModal()">إلغاء</button>
                    <button class="fm-warn" onclick="window.saveSubscriberFeatures('${id}', true)">🏢 حفظ لكل الشركة</button>
                    <button class="fm-main" onclick="window.saveSubscriberFeatures('${id}')">💾 حفظ</button>
                </div>
            </div>
        </div>`;
    m.addEventListener('click', e => { if (e.target === m) window.closeFeaturesModal(); });
    m.addEventListener('change', () => window.fmUpdateCount());
    document.body.appendChild(m);
    window.fmUpdateCount();
};

window._fmActive = () => document.querySelector('#featModal .fm-tab.is-active')?.dataset.t || 'leader';
window.fmTab = (t) => {
    document.querySelectorAll('#featModal .fm-tab').forEach(b => b.classList.toggle('is-active', b.dataset.t === t));
    document.querySelectorAll('#featModal .fm-pane').forEach(p => p.classList.toggle('hidden', p.dataset.pane !== t));
    window.fmUpdateCount();
};
window.fmAll = (v) => {
    document.querySelectorAll(`#featModal .fm-pane[data-pane="${window._fmActive()}"] input[type=checkbox]`).forEach(cb => { cb.checked = v; });
    window.fmUpdateCount();
};
window.fmUpdateCount = () => {
    const all = [...document.querySelectorAll(`#featModal .fm-pane[data-pane="${window._fmActive()}"] input[type=checkbox]`)];
    const el = document.getElementById('fmCount');
    if (el) el.innerHTML = `<span dir="ltr">${all.filter(c => c.checked).length} / ${all.length}</span> مفعّلة`;
};
window.closeFeaturesModal = () => document.getElementById('featModal')?.remove();

window.saveSubscriberFeatures = async (id, applyAll = false) => {
    const panel = document.getElementById('featModal');
    if (!panel) return;
    const features = {};
    panel.querySelectorAll('.subFeatCheck').forEach(cb => { features[cb.dataset.feat] = cb.checked; });
    const memberFeatures = {};
    panel.querySelectorAll('.subMemFeatCheck').forEach(cb => { memberFeatures[cb.dataset.feat] = cb.checked; });
    const upd = { features };
    if (panel.querySelector('.subMemFeatCheck')) upd.memberFeatures = memberFeatures;
    try {
        const base = (window.subscribers || []).find(s => s.id === id);
        const targets = (applyAll && base)
            ? (window.subscribers || []).filter(s => (s.companyId || s.id) === (base.companyId || base.id))
            : [{ id }];
        const batch = writeBatch(db);
        targets.forEach(t => batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', t.id), upd));
        await batch.commit();
        window.showNotif(applyAll ? `✅ تم تحديث مزايا ${targets.length} قائد في الشركة` : '✅ تم تحديث مزايا هذا المشترك', 'success');
        window.closeFeaturesModal();
    } catch(e) {
        window.showNotif('فشل الحفظ', 'error');
    }
};
