// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, doc, setDoc, getDoc, deleteDoc, getDocs, writeBatch, signInAnonymously } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';
import { auth, calcPrice } from '../../core/firebase-init.js';

// ===== هرم الشركات: شركة ← قادة ← أعضاء (نافذة واحدة بزر رجوع وشريط مسار) =====
window._hub = { cid: null, lid: null, tab: 'leaders' };
window._hubSubs = (cid) => (window.subscribers || []).filter(s => (s.companyId || s.id) === cid);
window._hubName = (cid) => {
    const c = (window._companiesIndex || {})[cid];
    const a = window._hubSubs(cid)[0];
    return (c && c.name) || (a && (a.companyName || a.ownerName)) || cid;
};

// لوحتا المزايا (مزايا + صلاحيات الأعضاء) بنفس منطق النافذة القديمة
window._hubPanes = (feats, memFeats) => {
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
    const leaderPart =
        group('🖥️ تطبيقات سطح المكتب', window.FEATURE_APPS.map(a => a.key), 'subFeatCheck', k => window.featChecked(feats, k)) +
        Object.keys(window._FEAT_GROUPS).map(g =>
            group(window._FEAT_GROUPS[g], reg.filter(f => f.group === g).map(f => f.key), 'subFeatCheck', k => window.featChecked(feats, k))
        ).join('');
    const memberPart = Object.keys(window._FEAT_GROUPS).map(g =>
        group(window._FEAT_GROUPS[g], reg.filter(f => f.group === g && f.member).map(f => f.key), 'subMemFeatCheck', k => window.featChecked(memFeats, k))
    ).join('');
    return `<div class="hub-sec">🧩 المزايا</div>${leaderPart}<div class="hub-sec">👥 صلاحيات الأعضاء التابعين</div>${memberPart}`;
};

window.openCompanyHub = (cid) => {
    document.getElementById('coHub')?.remove();
    window._hub = { cid, lid: null, tab: 'leaders' };
    const m = document.createElement('div');
    m.id = 'coHub';
    m.className = 'fm-overlay';
    m.innerHTML = '<div class="fm-box" id="coHubBox" role="dialog" aria-modal="true"></div>';
    m.addEventListener('click', e => { if (e.target === m) window.closeCompanyHub(); });
    m.addEventListener('change', () => window.hubCount());
    document.body.appendChild(m);
    window.hubRender();
};
window.closeCompanyHub = () => document.getElementById('coHub')?.remove();
window.hubGoCompany = (tab) => { window._hub.lid = null; window._hub.tab = tab || 'leaders'; window.hubRender(); };
window.hubGoLeader = (lid) => { window._hub.lid = lid; window._hub.tab = 'lfeat'; window.hubRender(); };
window.hubTab = (t) => { window._hub.tab = t; window.hubRender(); };

window.hubCount = () => {
    const all = [...document.querySelectorAll('#coHub .fm-body input[type=checkbox]')];
    const el = document.getElementById('hubCount');
    if (el) el.innerHTML = all.length ? `<span dir="ltr">${all.filter(c => c.checked).length} / ${all.length}</span> مفعّلة` : '';
};
window.hubAll = (v) => {
    document.querySelectorAll('#coHub .fm-body input[type=checkbox]').forEach(cb => { cb.checked = v; });
    window.hubCount();
};

window.hubRender = () => {
    const box = document.getElementById('coHubBox');
    if (!box) return;
    const h = window._hub;
    const subs = window._hubSubs(h.cid);
    if (!subs.length) { window.closeCompanyHub(); return; }
    const leaders = subs.filter(s => s.isCompanyOwner !== true)
        .sort((a, b) => String(a.ownerName || '').localeCompare(String(b.ownerName || ''), 'ar'));
    const owner = subs.find(s => s.isCompanyOwner === true);
    let leader = h.lid ? subs.find(s => s.id === h.lid) : null;
    if (h.lid && !leader) { h.lid = null; h.tab = 'leaders'; }
    const name = window._hubName(h.cid);
    const members = leader ? (window.teamMembers || []).filter(m => m.parentKey === leader.id) : [];

    const crumb = `<nav class="hub-crumb">
        <a onclick="window.closeCompanyHub()">الشركات</a><i>‹</i>
        ${leader ? `<a onclick="window.hubGoCompany()">${esc(name)}</a><i>‹</i><span>${esc(leader.ownerName || '')}</span>` : `<span>${esc(name)}</span>`}
    </nav>`;

    const tabs = leader
        ? [['lfeat', '🧩 مزايا القائد'], ['members', `👥 الأعضاء (${members.length})`]]
        : [['cofeat', '🧩 مزايا الشركة'], ['leaders', `🎖️ القادة (${leaders.length})`]];

    let body = '', foot = '';
    if (h.tab === 'leaders' && !leader) {
        body = leaders.length ? `<div class="hub-list">${leaders.map(l => {
            const cnt = (window.teamMembers || []).filter(m => m.parentKey === l.id).length;
            const live = l.status === 'active';
            return `<div class="hub-row" onclick="window.hubGoLeader('${escJs(l.id)}')">
                <div class="hub-av">${esc(String(l.ownerName || '?').trim().charAt(0))}</div>
                <div class="hub-info">
                    <b>${esc(l.ownerName || '')}</b>
                    <span><i dir="ltr">🔑 ${esc(l.subKey || '')}</i> · 📅 ${esc(l.expiryDate || 'غير محدد')} · 👥 ${cnt}/${l.maxMembers || 5}</span>
                </div>
                <span class="hub-pill ${live ? 'ok' : 'bad'}">${live ? '✅ نشط' : '⛔ منتهي'}</span>
                <span class="hub-go">‹</span>
            </div>`; }).join('')}</div>`
            : `<div class="hub-empty">لا يوجد قادة في هذه الشركة بعد</div>`;
    } else if (h.tab === 'cofeat' && !leader) {
        const base = owner || leaders[0] || {};
        body = `<p class="hub-note">تُطبَّق هذه الإعدادات دفعة واحدة على جميع قادة الشركة (${subs.length}) وتستبدل ما عُيّن لكل قائد على حدة. للتخصيص لقائد واحد افتح القائد من تبويب القادة.</p>` + window._hubPanes(base.features || null, base.memberFeatures || null);
        foot = `<div class="fm-foot-l"><button class="fm-ghost" onclick="window.hubAll(true)">✔ تحديد الكل</button><button class="fm-ghost" onclick="window.hubAll(false)">✖ إلغاء الكل</button></div>
                <div class="fm-foot-r"><button class="fm-warn" onclick="window.hubSaveCompany()">🏢 تطبيق على كل القادة (${subs.length})</button></div>`;
    } else if (h.tab === 'lfeat' && leader) {
        body = window._hubPanes(leader.features || null, leader.memberFeatures || null);
        foot = `<div class="fm-foot-l"><button class="fm-ghost" onclick="window.hubAll(true)">✔ تحديد الكل</button><button class="fm-ghost" onclick="window.hubAll(false)">✖ إلغاء الكل</button></div>
                <div class="fm-foot-r"><button class="fm-main" onclick="window.hubSaveFeatures('leader')">💾 حفظ</button></div>`;
    } else if (h.tab === 'members' && leader) {
        body = members.length ? `<div class="hub-list">${members.map((m, i) => `
            <div class="hub-row" onclick="window.openMemberDetail('${escJs(m.id)}')">
                <div class="hub-av">${i + 1}</div>
                <div class="hub-info"><b>${esc(m.memberName || '')}</b><span>👤 عضو فريق</span></div>
                <button class="fm-ghost" onclick="event.stopPropagation();window.openMemberPerms('${escJs(m.id)}')">🎛️ الصلاحيات</button>
            </div>`).join('')}</div>`
            : `<div class="hub-empty">لا يوجد أعضاء لهذا القائد</div>`;
    }

    box.innerHTML = `
        <div class="fm-head">
            <div class="fm-head-ico">${leader ? '🎖️' : '🏢'}</div>
            <div class="fm-head-txt">${crumb}<small>${leader ? esc(name) + ' · ' : ''}${subs.some(s => s.status === 'active') ? 'اشتراك نشط' : 'منتهي'}</small></div>
            ${leader ? `<button class="fm-ghost" onclick="window.hubGoCompany()">‹ رجوع</button>` : ''}
            <button class="fm-x" onclick="window.closeCompanyHub()">✕</button>
        </div>
        <div class="fm-tabs">
            ${tabs.map(t => `<button class="fm-tab ${h.tab === t[0] ? 'is-active' : ''}" onclick="window.hubTab('${t[0]}')">${t[1]}</button>`).join('')}
            <span class="fm-count" id="hubCount"></span>
        </div>
        <div class="fm-body">${body}</div>
        ${foot ? `<div class="fm-foot">${foot}</div>` : ''}`;
    window.hubCount();
};

window.hubSaveCompany = () => {
    const n = window._hubSubs(window._hub.cid).length;
    window.showConfirm('تطبيق على كل الشركة', `ستُستبدل مزايا ${n} حساب في هذه الشركة بما حددته هنا. متابعة؟`, () => window.hubSaveFeatures('company'));
};

window.hubSaveFeatures = async (scope) => {
    const box = document.getElementById('coHubBox');
    if (!box) return;
    const features = {}, memberFeatures = {};
    box.querySelectorAll('.subFeatCheck').forEach(cb => { features[cb.dataset.feat] = cb.checked; });
    box.querySelectorAll('.subMemFeatCheck').forEach(cb => { memberFeatures[cb.dataset.feat] = cb.checked; });
    const upd = { features };
    if (box.querySelector('.subMemFeatCheck')) upd.memberFeatures = memberFeatures;
    const h = window._hub;
    const targets = scope === 'company' ? window._hubSubs(h.cid) : (window.subscribers || []).filter(s => s.id === h.lid);
    if (!targets.length) return;
    try {
        const batch = writeBatch(db);
        targets.forEach(t => batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', t.id), upd));
        await batch.commit();
        targets.forEach(t => Object.assign(t, upd));
        window.showNotif(scope === 'company' ? `✅ تم تحديث مزايا ${targets.length} حساب في الشركة` : '✅ تم تحديث مزايا القائد', 'success');
        window.hubRender();
    } catch (e) {
        window.showNotif('فشل الحفظ', 'error');
    }
};

window.exportSubscribersPDF = () => {
    const subs = [...(window.subscribers || [])].sort((a, b) => String(a.companyName || '').localeCompare(String(b.companyName || ''), 'ar'));
    if (subs.length === 0) { window.showNotif('لا يوجد مشتركون للتصدير', 'error'); return; }
    const companiesCount = new Set(subs.map(s => s.companyId || s.id)).size;
    
    let html = `
    <html><head><meta charset="UTF-8">
    <style>
        body { font-family: Arial; direction: rtl; padding: 20px; background: #fff; }
        h1 { color: #e11d48; font-size: 20px; border-bottom: 2px solid #e11d48; padding-bottom: 10px; }
        table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 12px; }
        th { background: #1e1b4b; color: white; padding: 8px; text-align: right; }
        td { padding: 7px; border-bottom: 1px solid #e5e7eb; text-align: right; }
        tr:nth-child(even) { background: #f9fafb; }
        .active { color: #059669; font-weight: bold; }
        .expired { color: #dc2626; font-weight: bold; }
        .footer { margin-top: 20px; font-size: 10px; color: #6b7280; }
    </style></head><body>
    <h1>🛡️ ERG SYSTEM — الشركات وقادتها</h1>
    <p style="color:#6b7280;font-size:11px;">تاريخ التصدير: ${new Date().toLocaleString('ar-SA')}</p>
    <table>
        <thead><tr>
            <th>#</th><th>الشركة</th><th>اسم القائد</th><th>كود الوصول</th><th>السعة</th><th>تاريخ الانتهاء</th><th>الحالة</th>
        </tr></thead>
        <tbody>
        ${subs.map((s, i) => `
            <tr>
                <td>${i+1}</td>
                <td>${esc(s.companyName || '—')}</td>
                <td>${s.isCompanyOwner === true ? '👑 ' : ''}${esc(s.ownerName || '—')}</td>
                <td style="font-family:monospace;font-size:10px;">${s.subKey?.substring(0,8)}***</td>
                <td>${esc(s.maxMembers || 5)} أعضاء</td>
                <td>${s.expiryDate || '—'}</td>
                <td class="${s.status === 'active' ? 'active' : 'expired'}">${s.status === 'active' ? '✅ نشط' : '⛔ منتهي'}</td>
            </tr>`).join('')}
        </tbody>
    </table>
    <div class="footer">ERG SYSTEM — منظومة الاستجابة الميداني الموحد | إجمالي: ${subs.length} قائد في ${companiesCount} شركة</div>
    </body></html>`;
    
    const win = window.open('', '_blank');
    win.document.write(html);
    win.document.close();
    win.print();
};

window.loadBlocked = async () => {
    const list = document.getElementById('finBlockedList');
    if (!list) return;
    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'blocked_trials'));
        const blocked = snap.docs.map(d => ({id: d.id, ...d.data()}));
                if (blocked.length === 0) { list.innerHTML = `<div class="fin-empty"><div class="fe-ico">🛡️</div><p class="fe-t">لا يوجد أرقام محظورة</p></div>`; return; }
        list.innerHTML = blocked.map(b => `
            <div class="fin-card is-bad">
                <div class="fc-top">
                    <div class="fc-av">🚫</div>
                    <div class="fc-info">
                        <p class="fc-name">${esc(b.name)}</p>
                        <p class="fc-co fc-ltr">${esc(b.phone)}</p>
                    </div>
                    <span class="fin-pill bad">محظور</span>
                </div>
                <div class="fc-actions">
                    <button class="fa fa-ok" onclick="window.unblockTrial('${escJs(b.id)}')">✅ رفع الحظر</button>
                </div>
            </div>`).join('');
    } catch(e) {}
};

window.blockTrial = async (id, name) => {
    window.showConfirm('حظر التجربة', `حظر ${name} من استخدام التجربة المجانية مستقبلاً؟`, async () => {
        const trialSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'trials', id));
        if (trialSnap.exists()) {
            await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'blocked_trials', id), trialSnap.data());
        }
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'trials', id));
        window.showNotif(`🚫 تم حظر ${name}`, 'error');
        window.loadTrials();
    });
};

window.deleteTrial = async (id) => {
    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'trials', id));
    window.showNotif('تم حذف التجربة', 'success');
    window.loadTrials();
};

window.unblockTrial = async (id) => {
    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'blocked_trials', id));
    window.showNotif('✅ تم رفع الحظر', 'success');
    window.loadBlocked();
};


// إضافة صف قائد جديد
window._leaderCounter = 0;
window.setActiveStep = (n) => {
    const labels = ['١', '٢', '٣'];
    for (let i = 1; i <= 3; i++) {
        const dot = document.getElementById('stepDot' + i);
        if (!dot) continue;
        if (i < n) {
            dot.textContent = '✓';
            dot.style.background = 'rgba(16,185,129,0.2)';
            dot.style.border = '1px solid rgba(16,185,129,0.4)';
            dot.style.color = '#10b981';
        } else if (i === n) {
            dot.textContent = labels[i - 1];
            dot.style.background = '#10b981';
            dot.style.border = '1px solid #10b981';
            dot.style.color = '#000';
        } else {
            dot.textContent = labels[i - 1];
            dot.style.background = 'rgba(255,255,255,0.04)';
            dot.style.border = '1px solid rgba(255,255,255,0.08)';
            dot.style.color = '#4b5563';
        }
    }
};


window.loadPublicPackages = async () => {
    const box = document.getElementById('publicPackagesRow');
    const divider = document.getElementById('pkgDivider');
    if (!box) return;
    try {
        await signInAnonymously(auth).catch(()=>{});
        const [pkgSnap, priceSnap] = await Promise.all([
            getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'packages')),
            getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'settings', 'pricing'))
        ]);
        if (priceSnap.exists()) window.pricingConfig = priceSnap.data();
        const bld = document.getElementById('basePriceLeaderDisplay');
        const bmd = document.getElementById('basePriceMemberDisplay');
        if (bld) bld.textContent = `${(window.pricingConfig?.pricePerLeader) || 300} $`;
        if (bmd) bmd.textContent = `${(window.pricingConfig?.pricePerMember) || 30} $`;

        const packages = pkgSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => p.active !== false);
        window._publicPackagesCache = packages;

        const manualToggle = document.getElementById('manualToggleLink');
        const manualSection = document.getElementById('manualCustomizeSection');

        if (!packages.length) {
            // ما فيه باقات مضافة بعد — نعرض نموذج التخصيص اليدوي كخطوة مستقلة مباشرة
            box.innerHTML = '';
            document.getElementById('packagesStepView')?.classList.add('hidden');
            manualSection?.classList.remove('hidden');
            window.setActiveStep(2);
            return;
        }

        // فيه باقات — نعرض خطوة الباقات ونخفي نموذج البيانات لحين الاختيار
        window.setActiveStep(1);
        document.getElementById('packagesStepView')?.classList.remove('hidden');
        manualToggle?.classList.remove('hidden');
        manualSection?.classList.add('hidden');
window._featLabels = Object.fromEntries([['radar', '📍 رادار المواقع GPS'], ['cloud', '☁️ الأرشيف الرقمي'], ['dashboard', '📊 لوحة الإحصاء']].concat(window.FEATURE_REGISTRY.filter(f => f.pub).map(f => [f.key, f.icon + ' ' + f.label])));
        const featLabels = window._featLabels;
        box.innerHTML = packages.map(p => {
            const featuresRows = [
                `<div class="feat-row"><span>⚡ نظام الاستجابة</span><span class="fcheck">✓</span></div>`,
                `<div class="feat-row"><span>🔔 سجل البلاغات</span><span class="fcheck">✓</span></div>`,
                `<div class="feat-row"><span>👥 إدارة الفريق</span><span class="fcheck">✓</span></div>`,
                ...Object.entries(featLabels).map(([key, label]) => {
                    const on = p.features && p.features[key] === true;
                    return `<div class="feat-row"><span>${label}</span><span class="${on ? 'fcheck' : 'fdash'}">${on ? '✓' : '—'}</span></div>`;
                })
            ].join('');
            return `
            <div class="veepn-card ${p.featured ? 'featured' : ''}">
                ${p.featured ? `<div class="veepn-ribbon">⭐ ${p.badge || 'الأكثر طلباً'}</div>` : ''}
                ${!p.featured && p.badge ? `<div class="veepn-badge-pill">${p.badge}</div>` : ''}
                <p class="veepn-title">${p.title}</p>
                <p class="veepn-price">${p.price}<span class="cur">$</span></p>
                <p class="veepn-sub">${p.leadersCount} قائد × ${p.membersPerLeader} أعضاء</p>
                <button type="button" class="veepn-cta" onclick="window.selectPackage('${p.id}')">ابدأ الآن 🚀</button>
                <div class="veepn-features">${featuresRows}</div>
            </div>`;
        }).join('');
    } catch(e) { box.innerHTML = ''; divider?.classList.add('hidden'); }
};

window.showManualCustomize = () => {
    document.getElementById('packagesStepView')?.classList.add('hidden');
    document.getElementById('manualCustomizeSection')?.classList.remove('hidden');
    window.setActiveStep(2);

    window._selectedPackagePrice = null;
    window._selectedPackageId = null;
    window._selectedPackageFeatures = null;
    document.getElementById('selectedPackageSummary')?.classList.add('hidden');
    document.getElementById('addLeaderBtn')?.classList.remove('hidden');
    document.getElementById('leadersEditableArea')?.classList.remove('hidden');
    document.getElementById('leadersStaticSummary')?.classList.add('hidden');

    const container = document.getElementById('leadersContainer');
    if (container) container.innerHTML = '';
    window._leaderCounter = 0;
    window.addLeaderRow();
};

window.backToPackagesStep = () => {
    document.getElementById('manualCustomizeSection')?.classList.add('hidden');
    document.getElementById('packagesStepView')?.classList.remove('hidden');
};

window.selectPackage = (id) => {
    const p = (window._publicPackagesCache || []).find(x => x.id === id);
    if (!p) return;
    document.getElementById('packagesStepView')?.classList.add('hidden');
    document.getElementById('manualCustomizeSection')?.classList.remove('hidden');
    window.setActiveStep(2);
    window._applyingPackage = true;
    const container = document.getElementById('leadersContainer');
    if (container) container.innerHTML = '';
    window._leaderCounter = 0;
    for (let i = 0; i < (p.leadersCount || 1); i++) {
        window.addLeaderRow();
        const rows = container.querySelectorAll('.leader-row');
        const lastInput = rows[rows.length - 1]?.querySelector('.members-per-leader');
        if (lastInput) lastInput.value = p.membersPerLeader || 5;
    }
    window._applyingPackage = false;
    window._selectedPackagePrice = p.price;
    window._selectedPackageId = p.id;
    window._selectedPackageFeatures = p.features || {};
    window.updatePlanPrice();

    // ===== تعبئة بطاقة الباقة المختارة =====
    const featLabels = window._featLabels || {};
    const featuresRows = [
        `<div class="feat-row"><span>⚡ نظام الاستجابة</span><span class="fcheck">✓</span></div>`,
        `<div class="feat-row"><span>🔔 سجل البلاغات</span><span class="fcheck">✓</span></div>`,
        `<div class="feat-row"><span>👥 إدارة الفريق</span><span class="fcheck">✓</span></div>`,
        ...Object.entries(featLabels).map(([key, label]) => {
            const on = p.features && p.features[key] === true;
            return `<div class="feat-row"><span>${label}</span><span class="${on ? 'fcheck' : 'fdash'}">${on ? '✓' : '—'}</span></div>`;
        })
    ].join('');
    const badgeEl = document.getElementById('selectedPkgBadge');
    if (badgeEl) {
        if (p.badge) { badgeEl.textContent = p.badge; badgeEl.classList.remove('hidden'); }
        else badgeEl.classList.add('hidden');
    }
    const titleEl = document.getElementById('selectedPkgTitle');
    if (titleEl) titleEl.textContent = p.title;
    const subEl = document.getElementById('selectedPkgSub');
    if (subEl) subEl.textContent = `${p.leadersCount} قائد × ${p.membersPerLeader} أعضاء`;
    const priceEl = document.getElementById('selectedPkgPrice');
    if (priceEl) priceEl.textContent = `${p.price} $`;
    const featEl = document.getElementById('selectedPkgFeatures');
    if (featEl) featEl.innerHTML = featuresRows;
    document.getElementById('selectedPackageSummary')?.classList.remove('hidden');

    // ===== ملخص ثابت للقادة بدل الصفوف القابلة للتعديل =====
    document.getElementById('addLeaderBtn')?.classList.add('hidden');
    document.getElementById('leadersEditableArea')?.classList.add('hidden');
    const staticText = document.getElementById('leadersStaticText');
    if (staticText) staticText.textContent = `${p.leadersCount} قائد × ${p.membersPerLeader} أعضاء`;
    document.getElementById('leadersStaticSummary')?.classList.remove('hidden');

    window.showNotif(`✅ تم اختيار باقة "${p.title}" — يرجى تعبئة بياناتك بالأسفل`, 'success');

    };

window.addLeaderRow = () => {
    if (!window._applyingPackage) { window._selectedPackagePrice = null; window._selectedPackageId = null; window._selectedPackageFeatures = null; }
    window._leaderCounter++;
    const num = window._leaderCounter;
    const container = document.getElementById('leadersContainer');
    if (!container) return;

    const row = document.createElement('div');
    row.className = 'leader-row flex items-center gap-2 rounded-xl p-2 transition-all';
    row.style.cssText = 'background:rgba(16,185,129,0.03); border:1px solid rgba(255,255,255,0.06);';
    row.setAttribute('data-leader', num);
    row.innerHTML = `
        <span class="text-sky-300 font-black text-sm w-20 text-right shrink-0">قائد ${num}</span>
        <input type="number" min="5" value="5"
            class="members-per-leader flex-1 bg-black/60 border border-white/10 p-4 rounded-xl text-right text-white focus:border-sky-400 outline-none text-base italic shadow-inner transition-all"
            placeholder="عدد الأعضاء (5 كحد أدنى)"
            oninput="window.updatePlanPrice()">
        <button type="button" onclick="window.removeLeaderRow(this)"
            class="w-10 h-10 rounded-xl bg-rose-500/10 hover:bg-rose-500/30 text-rose-400 font-black text-base flex items-center justify-center border border-rose-500/20 transition-all shrink-0">✕</button>
    `;
    container.appendChild(row);
    window.updatePlanPrice();
};

window.removeLeaderRow = (btn) => {
    window._selectedPackagePrice = null;
    window._selectedPackageId = null;
    window._selectedPackageFeatures = null;
    const row = btn.closest('.leader-row');
    if (row) {
        row.remove();
        window.updatePlanPrice();
    }
};

window.updatePlanPrice = () => {
    const note = document.getElementById('planPriceNote');
    if (!note) return;

    // احسب الإجماليات من جميع القادة
    const leadersContainer = document.getElementById('leadersContainer');
    if (!leadersContainer) return;

    const rows = leadersContainer.querySelectorAll('.leader-row');
    let totalLeaders = rows.length;
    let totalMembers = 0;

    rows.forEach(row => {
        const mInput = row.querySelector('.members-per-leader');
        const m = parseInt(mInput?.value) || 5;
        totalMembers += m;
    });

    if (totalLeaders === 0) {
        note.textContent = `💰 أضف قائداً واحداً على الأقل`;
        return;
    }

    const pl = (window.pricingConfig && window.pricingConfig.pricePerLeader) || 300;
    const pm = (window.pricingConfig && window.pricingConfig.pricePerMember) || 30;

    if (window._selectedPackagePrice) {
        note.textContent = `💰 المبلغ المطلوب: ${window._selectedPackagePrice} $ — ✨ سعر باقة مخصص`;
    } else {
        const total = calcPrice(totalMembers, totalLeaders);
        note.textContent = `💰 المبلغ المطلوب: ${total} $ — (${totalLeaders} قائد × ${pl}$ + ${totalMembers} عضو × ${pm}$)`;
    }
};

// تعبئة شبكة القادة الجانبية للمدير
