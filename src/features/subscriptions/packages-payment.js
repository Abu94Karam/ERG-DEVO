// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, doc, setDoc, getDoc, updateDoc, addDoc, deleteDoc, getDocs } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';
import { calcPrice } from '../../core/firebase-init.js';

// ===== إدارة الأسعار والباقات (لوحة المدير) =====
window.loadPricingSettings = async () => {
    try {
        const priceSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'settings', 'pricing'));
        const cfg = priceSnap.exists() ? priceSnap.data() : { pricePerLeader: 300, pricePerMember: 30 };
        window.pricingConfig = cfg;
        const li = document.getElementById('priceLeaderInput');
        const mi = document.getElementById('priceMemberInput');
        if (li) li.value = cfg.pricePerLeader ?? 300;
        if (mi) mi.value = cfg.pricePerMember ?? 30;
    } catch(e) { window.showNotif('فشل تحميل السعر الأساسي', 'error'); }

    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'packages'));
        window._adminPackagesCache = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        window.renderAdminPackagesList();
    } catch(e) {}
};

window.saveBasePricing = async () => {
    const pl = parseInt(document.getElementById('priceLeaderInput')?.value) || 0;
    const pm = parseInt(document.getElementById('priceMemberInput')?.value) || 0;
    try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'settings', 'pricing'), { pricePerLeader: pl, pricePerMember: pm }, { merge: true });
        window.pricingConfig = { pricePerLeader: pl, pricePerMember: pm };
        window.showNotif('✅ تم حفظ السعر الأساسي', 'success');
    } catch(e) { window.showNotif('فشل الحفظ', 'error'); }
};

// تحقق عام من صلاحية القائد لميزة معينة حسب باقته — المدير والعضو غير متأثرين
window.checkFeatureAccess = (key) => {
    if (window.userRole !== 'leader') return true;
    const feats = window.myFeatures;
    if (!feats) return true; // اشتراك يدوي = كل المزايا متاحة
    if (feats[key] === true) return true;
    window.showNotif('🔒 هذي الميزة غير متاحة بباقتك الحالية. تواصل مع الإدارة للترقية.', 'error');
    return false;
};

window.renderPkgFeatCheckboxes = () => {
    const box = document.getElementById('pkgFeatContainer');
    if (!box) return;
    box.innerHTML = window.FEATURE_CATALOG.map(f => `
        <label class="flex items-center gap-2 text-xs text-slate-300 font-bold rounded-lg p-2" style="background:rgba(255,255,255,0.03);">
            <input type="checkbox" id="pkgFeat_${f}" class="w-4 h-4"> ${window.FEATURE_ICONS[f] || '⚙️'} ${window.FEATURE_LABELS[f] || f}
        </label>
    `).join('');
};

window.resetPackageForm = () => {
    window.renderPkgFeatCheckboxes();
    document.getElementById('pkgEditId').value = '';
    document.getElementById('pkgTitle').value = '';
    document.getElementById('pkgBadge').value = '';
    document.getElementById('pkgLeaders').value = 1;
    document.getElementById('pkgMembers').value = 5;
    document.getElementById('pkgPrice').value = '';
    document.getElementById('pkgCodeChanges').value = 1;
    document.getElementById('pkgFeatured').checked = false;
    window.FEATURE_CATALOG.forEach(f => { const el = document.getElementById('pkgFeat_' + f); if (el) el.checked = false; });
};

window.savePackageForm = async () => {
    const editId = document.getElementById('pkgEditId')?.value;
    const title = document.getElementById('pkgTitle')?.value.trim();
    const badge = document.getElementById('pkgBadge')?.value.trim();
    const leadersCount = parseInt(document.getElementById('pkgLeaders')?.value) || 1;
    const membersPerLeader = parseInt(document.getElementById('pkgMembers')?.value) || 5;
    const price = parseInt(document.getElementById('pkgPrice')?.value) || 0;
    const featured = document.getElementById('pkgFeatured')?.checked || false;
    const leaderCodeChanges = Math.max(0, parseInt(document.getElementById('pkgCodeChanges')?.value) || 0);
    const features = {};
    window.FEATURE_CATALOG.forEach(f => { features[f] = document.getElementById('pkgFeat_' + f)?.checked || false; });

    if (!title || !price) return window.showNotif('يرجى تعبئة اسم الباقة والسعر', 'error');

       const data = { title, badge, leadersCount, membersPerLeader, price, featured, features, leaderCodeChanges, active: true, updatedAt: Date.now() };

    try {
        if (editId) {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'packages', editId), data);
            window.showNotif('✅ تم تحديث الباقة', 'success');
        } else {
            data.createdAt = Date.now();
            await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'packages'), data);
            window.showNotif('✅ تم إضافة الباقة', 'success');
        }
        window.resetPackageForm();
        window.closePackageEditor();
        window.loadPricingSettings();
    } catch(e) { window.showNotif('فشل حفظ الباقة', 'error'); }
};

window.editPackageStart = (id) => {
    const p = (window._adminPackagesCache || []).find(x => x.id === id);
    if (!p) return;
    window.renderPkgFeatCheckboxes();
    document.getElementById('pkgEditId').value = p.id;
    document.getElementById('pkgTitle').value = p.title || '';
    document.getElementById('pkgBadge').value = p.badge || '';
    document.getElementById('pkgLeaders').value = p.leadersCount || 1;
    document.getElementById('pkgMembers').value = p.membersPerLeader || 5;
    document.getElementById('pkgPrice').value = p.price || '';
    document.getElementById('pkgCodeChanges').value = p.leaderCodeChanges ?? 0;
    document.getElementById('pkgFeatured').checked = !!p.featured;
    window.FEATURE_CATALOG.forEach(f => { const el = document.getElementById('pkgFeat_' + f); if (el) el.checked = !!(p.features && window.featChecked(p.features, f)); });
};

window.deletePackageEntry = (id) => {
    window.showConfirm('حذف الباقة', 'هل أنت متأكد من حذف هذي الباقة؟', async () => {
        try {
            await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'packages', id));
            window.showNotif('🗑️ تم حذف الباقة', 'success');
            window.loadPricingSettings();
        } catch(e) { window.showNotif('فشل الحذف', 'error'); }
    });
};

window.togglePackageActive = async (id, current) => {
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'packages', id), { active: !current });
        window.loadPricingSettings();
    } catch(e) {}
};

window.renderAdminPackagesList = () => {
    const box = document.getElementById('adminPackagesList');
    if (!box) return;
    const list = window._adminPackagesCache || [];
        if (!list.length) { box.innerHTML = `<div class="fin-empty"><div class="fe-ico">📦</div><p class="fe-t">لا توجد باقات مضافة بعد</p></div>`; return; }
    box.innerHTML = list.map(p => {
        const on = p.active !== false;
        const icons = window.FEATURE_CATALOG.filter(f => p.features && p.features[f]).map(f => window.FEATURE_ICONS[f] || '⚙️').join(' ');
        return `
        <div class="fin-card ${p.featured ? 'is-featured' : ''} ${on ? '' : 'is-off'}">
            <div class="fc-top">
                <div class="fc-av">${p.featured ? '⭐' : '📦'}</div>
                <div class="fc-info">
                    <p class="fc-name">${esc(p.title)}</p>
                    <p class="fc-co">${p.badge ? esc(p.badge) : 'باقة اشتراك'}</p>
                </div>
                <span class="fin-pill ${on ? 'ok' : 'mute'}">${on ? 'نشطة' : 'موقوفة'}</span>
            </div>
            <div class="fc-stats">
                <div class="fc-stat" style="--k:#34d399"><b>${esc(p.price)} $</b><small>السعر</small></div>
                <div class="fc-stat" style="--k:#818cf8"><b>${esc(p.leadersCount)} × ${esc(p.membersPerLeader)}</b><small>قادة × أعضاء</small></div>
                <div class="fc-stat" style="--k:#fbbf24"><b>${esc(p.leaderCodeChanges ?? 0)}</b><small>تغيير كود</small></div>
            </div>
            <div class="fc-meta"><span class="fc-chip">${icons || 'مزايا أساسية فقط'}</span></div>
            <div class="fc-actions">
                <button class="fa fa-warn" onclick="window.editPackageStart('${p.id}')">✏️ تعديل</button>
                <button class="fa" onclick="window.togglePackageActive('${p.id}', ${on})">${on ? '⏸ إيقاف' : '▶ تفعيل'}</button>
                <button class="fa fa-bad" onclick="window.deletePackageEntry('${p.id}')">🗑️ حذف</button>
            </div>
        </div>`;
    }).join('');
};



window.renderPkgFeatCheckboxes = () => {
    const box = document.getElementById('pkgFeatContainer');
    if (!box) return;
    const label = (f) => window.FEATURE_LABELS[f] || (window.FEATURE_APPS.find(a => a.key === f) || {}).label || f;
    const shown = new Set();
    const card = (f) => { shown.add(f); return `
        <label class="fm-card">
            <input type="checkbox" id="pkgFeat_${f}">
            <span class="fm-card-body">
                <span class="fm-card-ico">${window.FEATURE_ICONS[f] || '⚙️'}</span>
                <span class="fm-card-lbl">${label(f)}</span>
                <span class="fm-switch"></span>
            </span>
        </label>`; };
    const group = (title, keys) => keys.length ? `
        <div class="fm-group">
            <div class="fm-group-h">${title}</div>
            <div class="fm-grid">${keys.map(card).join('')}</div>
        </div>` : '';
    const reg = window.FEATURE_REGISTRY;
    let html = group('🖥️ تطبيقات سطح المكتب', window.FEATURE_APPS.map(a => a.key));
    Object.keys(window._FEAT_GROUPS).forEach(g => { html += group(window._FEAT_GROUPS[g], reg.filter(f => f.group === g).map(f => f.key)); });
    html += group('✨ أخرى', window.FEATURE_CATALOG.filter(f => !shown.has(f)));
    box.innerHTML = html;
};

window.resetPackageForm = () => {
    window.renderPkgFeatCheckboxes();
    document.getElementById('pkgEditId').value = '';
    document.getElementById('pkgTitle').value = '';
    document.getElementById('pkgBadge').value = '';
    document.getElementById('pkgLeaders').value = 1;
    document.getElementById('pkgMembers').value = 5;
    document.getElementById('pkgPrice').value = '';
    document.getElementById('pkgCodeChanges').value = 1;
    document.getElementById('pkgFeatured').checked = false;
    window.FEATURE_CATALOG.forEach(f => { const el = document.getElementById('pkgFeat_' + f); if (el) el.checked = false; });
    const t = document.getElementById('pkgEditorTitle'); if (t) t.textContent = 'باقة جديدة';
    window.pkgUpdate();
};

window.openPackageEditor = () => {
    window.resetPackageForm();
    document.getElementById('pkgEditor')?.classList.add('is-open');
};
window.closePackageEditor = () => document.getElementById('pkgEditor')?.classList.remove('is-open');

window.editPackageStart = (id, asCopy) => {
    const p = (window._adminPackagesCache || []).find(x => x.id === id);
    if (!p) return;
    window.renderPkgFeatCheckboxes();
    document.getElementById('pkgEditId').value = asCopy ? '' : p.id;
    document.getElementById('pkgTitle').value = asCopy ? (p.title || '') + ' (نسخة)' : (p.title || '');
    document.getElementById('pkgBadge').value = p.badge || '';
    document.getElementById('pkgLeaders').value = p.leadersCount || 1;
    document.getElementById('pkgMembers').value = p.membersPerLeader || 5;
    document.getElementById('pkgPrice').value = p.price || '';
    document.getElementById('pkgCodeChanges').value = p.leaderCodeChanges ?? 0;
    document.getElementById('pkgFeatured').checked = asCopy ? false : !!p.featured;
    window.FEATURE_CATALOG.forEach(f => { const el = document.getElementById('pkgFeat_' + f); if (el) el.checked = !!(p.features && window.featChecked(p.features, f)); });
    const t = document.getElementById('pkgEditorTitle'); if (t) t.textContent = asCopy ? 'نسخ باقة: ' + (p.title || '') : 'تعديل: ' + (p.title || '');
    window.pkgUpdate();
    document.getElementById('pkgEditor')?.classList.add('is-open');
};

window.pkgAll = (v) => {
    document.querySelectorAll('#pkgFeatContainer input[type=checkbox]').forEach(cb => { cb.checked = v; });
    window.pkgUpdate();
};

// عدّاد المزايا + مقارنة السعر بالتسعير الأساسي
window.pkgUpdate = () => {
    const all = [...document.querySelectorAll('#pkgFeatContainer input[type=checkbox]')];
    const c = document.getElementById('pkgCount');
    if (c) c.innerHTML = all.length ? `<span dir="ltr">${all.filter(x => x.checked).length} / ${all.length}</span> مفعّلة` : '';
    const h = document.getElementById('pkgHint');
    if (!h) return;
    const L = parseInt(document.getElementById('pkgLeaders')?.value) || 0;
    const M = parseInt(document.getElementById('pkgMembers')?.value) || 0;
    const P = parseFloat(document.getElementById('pkgPrice')?.value) || 0;
    const pl = (window.pricingConfig && window.pricingConfig.pricePerLeader) || 300;
    const pm = (window.pricingConfig && window.pricingConfig.pricePerMember) || 30;
    const base = L * pl + L * M * pm;
    let diff = '';
    if (P && base) {
        const d = Math.round((1 - P / base) * 100);
        diff = d > 0 ? ` · خصم ${d}% عن الأساسي` : d < 0 ? ` · أعلى من الأساسي بـ ${-d}%` : ' · مطابق للأساسي';
    }
    h.textContent = `👥 إجمالي الأعضاء: ${L * M} · 💲 بالتسعير الأساسي: ${base} $${diff}`;
};

window.renderAdminPackagesList = () => {
    const box = document.getElementById('adminPackagesList');
    if (!box) return;
    const list = [...(window._adminPackagesCache || [])]
        .sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (Number(a.price) || 0) - (Number(b.price) || 0));
    const cnt = document.getElementById('pkgListCount'); if (cnt) cnt.textContent = list.length;
    if (!list.length) { box.innerHTML = `<div class="fin-empty"><div class="fe-ico">📦</div><p class="fe-t">لا توجد باقات مضافة بعد</p></div>`; return; }
    box.innerHTML = list.map(p => {
        const on = p.active !== false;
        const keys = window.FEATURE_CATALOG.filter(f => p.features && p.features[f]);
        const icons = keys.slice(0, 10).map(f => window.FEATURE_ICONS[f] || '⚙️').join(' ');
        const more = keys.length > 10 ? `<em>+${keys.length - 10}</em>` : '';
        return `
        <div class="fin-card pk-card ${p.featured ? 'is-featured' : ''} ${on ? '' : 'is-off'}">
            <div class="fc-top">
                <div class="fc-av">${p.featured ? '⭐' : '📦'}</div>
                <div class="fc-info">
                    <p class="fc-name">${esc(p.title)}</p>
                    <p class="fc-co">${p.badge ? esc(p.badge) : 'باقة اشتراك'}</p>
                </div>
                <span class="fin-pill ${on ? 'ok' : 'mute'}">${on ? 'نشطة' : 'موقوفة'}</span>
            </div>
            <div class="pk-price"><b>${esc(p.price)}</b><small>$</small></div>
            <div class="fc-stats">
                <div class="fc-stat" style="--k:#818cf8"><b>${esc(p.leadersCount)}</b><small>قائد</small></div>
                <div class="fc-stat" style="--k:#34d399"><b>${esc(p.membersPerLeader)}</b><small>عضو / قائد</small></div>
                <div class="fc-stat" style="--k:#fbbf24"><b>${esc(p.leaderCodeChanges ?? 0)}</b><small>تغيير كود</small></div>
            </div>
            <div class="pk-feats">${icons ? icons + more : '<em>مزايا أساسية فقط</em>'}<span class="pk-fcount">🧩 ${keys.length}</span></div>
            <div class="fc-actions">
                <button class="fa fa-warn" onclick="window.editPackageStart('${escJs(p.id)}')">✏️ تعديل</button>
                <button class="fa" onclick="window.editPackageStart('${escJs(p.id)}', true)">📋 نسخ</button>
                <button class="fa" onclick="window.togglePackageActive('${escJs(p.id)}', ${on})">${on ? '⏸ إيقاف' : '▶ تفعيل'}</button>
                <button class="fa fa-bad" onclick="window.deletePackageEntry('${escJs(p.id)}')">🗑️ حذف</button>
            </div>
        </div>`;
    }).join('');
};


// 2. دالة انتقال المشترك لشاشة الدفع
window.startPublicPayment = () => {
    const name = document.getElementById('subscribe_name_input')?.value.trim();
    const phone = document.getElementById('subscribe_phone_input')?.value.trim();

    if (!name || !phone) return window.showNotif("يرجى إدخال الاسم ورقم الهاتف بالكامل", "error");

    window.isPublicSubscription = true;

    // استخراج بيانات القادة من الـ rows
    const leadersContainer = document.getElementById('leadersContainer');
    const rows = leadersContainer ? leadersContainer.querySelectorAll('.leader-row') : [];
    
    if (rows.length === 0) {
        window.showNotif("يرجى إضافة قائد واحد على الأقل", "error");
        return;
    }

    let totalMembers = 0;
    let leadersData = [];
    let valid = true;

    rows.forEach((row, i) => {
        const mInput = row.querySelector('.members-per-leader');
        const m = parseInt(mInput?.value) || 0;
        if (m < 5) {
            window.showNotif(`القائد ${i+1}: الحد الأدنى 5 أعضاء`, "error");
            valid = false;
        }
        totalMembers += m;
        leadersData.push({ leaderNum: i+1, members: m });
    });

    if (!valid) return;

    const totalLeaders = rows.length;
    const totalPrice = window._selectedPackagePrice || calcPrice(totalMembers, totalLeaders);
    const priceDisplay = document.getElementById('paymentPriceDisplay');
    if (priceDisplay) priceDisplay.textContent = totalPrice;

    const planSummary = document.getElementById('payPlanSummary');
    if (planSummary) planSummary.textContent = `${totalLeaders} قائد — ${totalMembers} عضو إجمالي`;

    // تخزين البيانات
    window._selectedMembers = totalMembers;
    window._selectedLeaders = totalLeaders;
    window._leadersData = leadersData;


    // تخزين السعر للاستخدام لاحقاً
    window._selectedPrice = totalPrice;

    // تحديث روابط الدفع بالمبلغ الصحيح
    const paypalLink = document.getElementById('paypalLink');
    if (paypalLink) paypalLink.href = `https://paypal.me/momoom1994/${totalPrice}`;

        window.setActiveStep(3);
        window.openWin('winPayment');
};


// 3. دالة تأكيد الدفع وإرسال الطلب للمدير
window.confirmExternalPayment = async () => {
    const name = document.getElementById('subscribe_name_input')?.value.trim();
    const phone = document.getElementById('subscribe_phone_input')?.value.trim();
    const transferRef = document.getElementById('transfer_ref_input')?.value.trim();
    const payMethod = document.getElementById('pay_method_select')?.value || 'CliQ';
    const subEmail = document.getElementById('subscribe_email_input')?.value.trim() || '';
    const subCompany = document.getElementById('subscribe_company_input')?.value.trim() || '';
    const subPlan = window._selectedMembers || 5;
    const subLeaders = window._selectedLeaders || 1;
    const subPrice = window._selectedPrice || calcPrice(subPlan, subLeaders);

    if (!transferRef) return window.showNotif("يرجى إدخال رقم مرجع التحويل أو اسم المرسل", "error");

    window.showNotif("جاري توثيق الطلب وإرساله للقيادة...", "info");

    try {
        const reqId = "REQ-" + Date.now();
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId), {
            name: name,
            phone: phone,
            email: subEmail,
            companyName: subCompany || name,
            plan: subPlan,
            totalLeaders: subLeaders,
            leadersData: window._leadersData || [],
            price: subPrice,
            transferRef: transferRef,
            payMethod: payMethod,
            packageId: window._selectedPackageId || null,
            packageFeatures: window._selectedPackageFeatures || null,
            status: "Pending Payment Verification",
            timestamp: Date.now()
        });

// إشعار المشترك باستلام طلبه
        if (subEmail) {
            window.sendEmail('template_mf871pf', subEmail, name, {
                activation_code: `✅ تم استلام طلب اشتراكك بنجاح\n\nالاسم: ${name}\nعدد القادة: ${subLeaders}\nإجمالي الأعضاء: ${subPlan}\nالمبلغ: ${subPrice}$\n\n⏳ طلبك قيد المراجعة، سيتم إرسال أكواد القادة إليك فور اعتماد الدفع.`
            });
        }

        // إشعار المدير بالبريد
        const notifyTime = new Date().toLocaleString('ar-SA');
        window.sendEmail('template_mf871pf', 'gh247121@gmail.com', 'المدير', {
            activation_code: `طلب اشتراك جديد بانتظار مراجعتك\n\nالاسم: ${name}\nالهاتف: ${phone}\nطريقة الدفع: ${payMethod}\nمرجع التحويل: ${transferRef}\nالوقت: ${notifyTime}`
        });

        window.showNotif("تم رفع الطلب بنجاح! سيتم التواصل معك قريباً", "success");
        window.closeWin('winPayment');
        window.showOrderTracking(reqId, name, phone, transferRef, payMethod, subPlan, subPrice);

    } catch (e) {
        console.error("Payment Confirmation Error:", e);
        window.showNotif("حدث خطأ في الاتصال بالشبكة", "error");
    }
};




// دالة فتح شاشة تتبع الطلب للمشترك
window.showOrderTracking = (reqId, name, phone, transferRef, payMethod, plan, price) => {
    const win = document.getElementById('winOrderTracking');
    if (!win) return;

    document.getElementById('track_req_id').textContent = reqId;
    document.getElementById('track_name').textContent = name;
    document.getElementById('track_phone').textContent = phone;
    document.getElementById('track_ref').textContent = transferRef;
    document.getElementById('track_method').textContent = payMethod;
    document.getElementById('track_time').textContent = new Date().toLocaleString('ar-SA');
    const planEl = document.getElementById('track_plan');
    if (planEl) planEl.textContent = `باقة ${plan || 5} أعضاء — ${price || 200} $`;
    document.getElementById('track_status_label').textContent = '⏳ جاري مراجعة التحويل...';
    document.getElementById('track_status_label').className = 'text-amber-400 font-black text-sm text-center';

    document.querySelectorAll('.app-window').forEach(w => w.classList.add('hidden'));
    win.classList.remove('hidden');
    win.classList.add('flex');

    // تحديث تلقائي كل 15 ثانية
    clearInterval(window._trackingInterval);
    window._trackingInterval = setInterval(() => window.refreshOrderStatus(reqId), 15000);
};

window.refreshOrderStatus = async (reqId) => {
    try {
        const snap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId));
        if (!snap.exists()) return;
        const data = snap.data();
        const statusEl = document.getElementById('track_status_label');
        const step2El = document.getElementById('track_step2');
        const step3El = document.getElementById('track_step3');

        if (data.status === 'Approved') {
            if (statusEl) {
                statusEl.innerHTML = '✅ تمت الموافقة — أكوادك جاهزة أدناه';
                statusEl.className = 'text-emerald-400 font-black text-sm text-center';
            }
            if (step2El) {
                step2El.style.background = 'rgba(16,185,129,0.08)';
                step2El.style.border = '1px solid rgba(16,185,129,0.2)';
                const icon2 = step2El.querySelector('div');
                if (icon2) { icon2.textContent = '✓'; icon2.style.background = '#059669'; icon2.style.border = 'none'; icon2.style.color = '#fff'; icon2.classList.remove('animate-pulse'); }
                const title2 = step2El.querySelector('p');
                if (title2) title2.className = 'text-emerald-400 font-black text-sm';
            }
            if (step3El) {
                step3El.classList.remove('opacity-40');
                step3El.style.background = 'rgba(16,185,129,0.08)';
                step3El.style.border = '1px solid rgba(16,185,129,0.2)';
                const icon3 = step3El.querySelector('div');
                if (icon3) { icon3.textContent = '✓'; icon3.style.background = '#059669'; icon3.style.color = '#fff'; }
                const title3 = step3El.querySelector('p');
                if (title3) title3.className = 'text-emerald-400 font-black text-sm';
                const codesBox = document.getElementById('track_codes_box');
                const resendBtn = document.getElementById('track_resend_btn');
                if (codesBox && Array.isArray(data.assignedKeys) && data.assignedKeys.length) {
                    codesBox.innerHTML = data.assignedKeys.map((k, i) =>
                        `<div class="flex items-center justify-between bg-black/30 rounded-lg px-2 py-1.5 mt-1"><span class="text-cyan-300 font-mono font-black text-xs tracking-widest">${k}</span><span class="text-slate-500 text-[10px]">${i === 0 ? 'حساب الشركة' : 'قائد ' + i}</span></div>`
                    ).join('');
                    codesBox.classList.remove('hidden');
                }
                if (resendBtn) resendBtn.classList.remove('hidden');
            }
            clearInterval(window._trackingInterval);
        } else if (data.status === 'Rejected') {
            if (statusEl) {
                statusEl.textContent = '❌ تم رفض الطلب — تواصل مع الإدارة';
                statusEl.className = 'text-rose-400 font-black text-sm text-center';
            }
            clearInterval(window._trackingInterval);
        }
    } catch(e) { console.warn('Tracking refresh failed'); }
};

window.resendActivationEmail = async (reqId) => {
    try {
        const snap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId));
        if (!snap.exists()) return;
        const data = snap.data();
        if (!data.email || !Array.isArray(data.assignedKeys) || !data.assignedKeys.length) {
            window.showNotif('⛔ لا يوجد بريد أو أكواد مسجلة لهذا الطلب', 'error');
            return;
        }
        let expiryDate = '';
        try {
            const leaderSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', data.assignedKeys[0]));
            if (leaderSnap.exists()) expiryDate = leaderSnap.data().expiryDate || '';
        } catch(e) {}
        const codesText = data.assignedKeys.map((k, i) => (i === 0 ? `حساب الشركة: ${k}` : `قائد ${i}: ${k}`)).join('\n');
        const sent = await sendEmail('template_mf871pf', data.email, data.name || '', {
            activation_code: `${data.assignedKeys.length > 1 ? `أكواد الشركة (حساب الشركة + ${data.assignedKeys.length - 1} قائد)` : 'كود حساب الشركة'}:\n\n${codesText}\n\nتاريخ الانتهاء: ${expiryDate}`
        });
        window.showNotif(sent ? '📧 تم إعادة إرسال الأكواد لبريدك' : '⚠️ فشل الإرسال — الأكواد ظاهرة أعلاه، انسخها يدوياً', sent ? 'success' : 'error');
    } catch(e) {
        window.showNotif('⚠️ تعذّر إعادة الإرسال', 'error');
    }
};
