// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, doc, setDoc, getDoc, updateDoc, query, addDoc, deleteDoc, getDocs, writeBatch, where } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';
import { generateRandomTOTPSecret, hashInput, calcPrice } from '../../core/firebase-init.js';

window.saveCompanyQuota = async () => {
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    if (!c) return;
    const maxLeaders = parseInt(document.getElementById('companyQuota_leaders').value);
    const codeChangesQuota = parseInt(document.getElementById('companyQuota_codeChanges').value) || 0;
    const codeChangesUsed = parseInt(document.getElementById('companyQuota_codeUsed').value) || 0;
    const memberPool = parseInt(document.getElementById('companyQuota_pool').value);
    if (isNaN(maxLeaders) || isNaN(memberPool) || maxLeaders < 0 || memberPool < 0) {
        return window.showNotif('أدخل أرقاماً صحيحة للسقوف', 'error');
    }
    const fieldLeaders = c.leaders.filter(l => l.isLeader !== false);
    const allocated = fieldLeaders.reduce((s, l) => s + (parseInt(l.maxMembers) || 0), 0);
    if (maxLeaders < fieldLeaders.length) {
        return window.showNotif(`⛔ لا يمكن أن يقل عن عدد القادة الحاليين (${fieldLeaders.length}) — احذف قادة أولاً`, 'error');
    }
    if (memberPool < allocated) {
        return window.showNotif(`⛔ لا يمكن أن تقل الحصة عن مجموع حصص القادة (${allocated}) — خفّض حصص القادة أولاً`, 'error');
    }
    try {
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'companies', c.id),
            { maxLeaders, memberPool, codeChangesQuota, codeChangesUsed, quotaUpdatedAt: Date.now() }, { merge: true });
        window.logActivity('company_quota', `تعديل سقوف شركة ${c.name}: ${maxLeaders} قائد / ${memberPool} عضو`);
        window.showNotif('✅ تم تحديث سقوف الشركة', 'success');
    } catch (e) {
        window.showNotif('⛔ فشل حفظ السقوف، تحقق من الصلاحيات', 'error');
    }
};


window.deleteCompany = () => {
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    if (!c) return;
    const leaderIds = c.leaders.map(l => l.id);
    const orphanMembers = (window.teamMembers || []).filter(m => leaderIds.includes(m.parentKey));
    window.showConfirm(
        "حذف الشركة نهائياً ⚠️",
        `سيتم حذف شركة "${c.name}" وجميع قادتها (${c.leaders.length}) وأعضاء فرقهم (${orphanMembers.length}). لا يمكن التراجع عن هذه العملية.`,
        async () => {
            try {
                const batch = writeBatch(db);
                c.leaders.forEach(l => {
                    batch.delete(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', l.id));
                });
                orphanMembers.forEach(m => {
                    batch.delete(doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', m.id));
                });
                if ((window.companiesRaw || []).some(co => co.id === c.id)) {
                    batch.delete(doc(db, 'artifacts', appId, 'public', 'data', 'companies', c.id));
                }
                await batch.commit();
                window.showNotif("تم حذف الشركة وقادتها وأعضاء فرقهم", "success");
                window.closeCompanyDetailModal();
            } catch (e) {
                window.showNotif("فشل الحذف، تحقق من الصلاحيات", "error");
            }
        }
    );
};



window.loadCompanyPayments = async (companyId) => {
    const box = document.getElementById('companyDetail_payments');
    if (!box) return;
        box.innerHTML = '<p class="cs-pay-empty">جاري التحميل...</p>';
    try {
        const c = (window._companiesIndex || {})[companyId];
        const parents = new Set((c?.leaders || []).map(l => l.parentRequest).filter(Boolean));
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'pending_requests'));
        const rows = snap.docs.map(d => ({ id: d.id, ...d.data() }))
            .filter(r => r.status === 'Approved' && (r.companyId === companyId || parents.has(r.id)))
            .sort((a, b) => (b.approvedAt || b.timestamp || 0) - (a.approvedAt || a.timestamp || 0));
        if (window._activeCompanyId !== companyId) return;
                box.innerHTML = rows.length ? rows.map(r => `
            <div class="cs-pay-row">
                <span class="cs-pay-ico">${r.type === 'renewal' ? '🔄' : '🆕'}</span>
                <span class="cs-pay-meta">${r.type === 'renewal' ? 'تجديد اشتراك' : 'اشتراك جديد'}<small>${new Date(r.approvedAt || r.timestamp || Date.now()).toLocaleDateString('ar-SA')}</small></span>
                <b class="cs-pay-amt">${Number(r.price) || 0} $</b>
            </div>`).join('') : '<p class="cs-pay-empty">لا توجد مدفوعات مسجلة</p>';
    } catch (e) {
        box.innerHTML = '<p class="cs-pay-empty bad">تعذر تحميل السجل</p>';
    }
};

window.toggleCompanyBilling = () => {
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    const wrap = document.getElementById('companyBillingWrap');
    if (!c || !wrap) return;
    wrap.classList.toggle('hidden');
    const raw = (window.companiesRaw || []).find(x => x.id === c.id) || {};
    document.getElementById('companyBilling_price').value = raw.planPrice || '';
    document.getElementById('companyBilling_expiry').value = c.leaders.map(l => l.expiryDate).filter(Boolean).sort().pop() || '';
};

window.saveCompanyBilling = async () => {
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    if (!c) return;
    const price = Number(document.getElementById('companyBilling_price')?.value) || 0;
    const exp = document.getElementById('companyBilling_expiry')?.value || '';
    try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'companies', c.id), { name: c.name, planPrice: price }, { merge: true });
        if (exp) {
            const active = new Date(exp) > new Date();
            c.leaders.forEach(l => {
                batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', l.id),
                    { expiryDate: exp, status: active ? 'active' : 'expired', updatedAt: Date.now() });
            });
        }
        await batch.commit();
        window.logActivity('company_billing', `تحديث اشتراك شركة ${c.name}: ${price}$ — حتى ${exp || 'دون تغيير'}`);
        window.showNotif('✅ تم تحديث بيانات اشتراك الشركة', 'success');
        window.closeCompanyDetailModal();
    } catch (e) {
        window.showNotif('فشل الحفظ، تحقق من الصلاحيات', 'error');
    }
};





window.openCompanyAddModal = () => {
    window.closeAllSubModals();
    ['newCompany_name', 'newCompany_phone', 'newCompany_whatsapp', 'newCompany_email'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    const modal = document.getElementById('companyAddModal');
    if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
};

window.closeCompanyAddModal = () => {
    const modal = document.getElementById('companyAddModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
};

window.saveNewCompany = async () => {
    const name = document.getElementById('newCompany_name')?.value.trim() || '';
    const phone = document.getElementById('newCompany_phone')?.value.trim() || '';
    const whatsapp = document.getElementById('newCompany_whatsapp')?.value.trim() || '';
    const email = document.getElementById('newCompany_email')?.value.trim() || '';
    if (!name) return window.showNotif("اسم الشركة مطلوب", "error");
    try {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'companies'), {
            name, phone, whatsapp, email, createdAt: Date.now()
        });
        window.showNotif("✅ تم إنشاء الشركة", "success");
        window.closeCompanyAddModal();
    } catch (e) {
        window.showNotif("فشل إنشاء الشركة، تحقق من الصلاحيات", "error");
    }
};

window.migrateLegacyLeaderToCompany = async (leaderId, companyName) => {
    try {
        const companyRef = await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'companies'), {
            name: companyName, phone: '', whatsapp: '', email: '', createdAt: Date.now()
        });
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', leaderId), {
            companyId: companyRef.id, companyName: companyName, isCompanyOwner: true, updatedAt: Date.now()
        });
        console.log('✅ تم الترحيل. معرف الشركة:', companyRef.id);
        return companyRef.id;
    } catch (e) {
        console.error('فشل الترحيل', e);
    }
};



window.setCompanyOwner = (leaderId) => {
    window.showNotif("⛔ حساب الشركة حساب إداري مستقل ولا يُسند لقائد ميداني. لتغيير كوده استخدم «تغيير الشفرة» من ملف الحساب", "error");
    return;
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    const target = c?.leaders.find(l => l.id === leaderId);
    if (!c || !target) return;
    window.showConfirm(
        "تغيير مالك الشركة 👑",
        `سيصبح "${target.ownerName}" مالك شركة "${c.name}"، وتُسحب الملكية من المالك الحالي.`,
        async () => {
            try {
                const batch = writeBatch(db);
                c.leaders.forEach(l => {
                    batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', l.id),
                        { isCompanyOwner: l.id === leaderId, updatedAt: Date.now() });
                });
                await batch.commit();
                window.showNotif("تم تغيير مالك الشركة", "success");
                window.closeCompanyDetailModal();
            } catch (e) {
                window.showNotif("فشل تغيير المالك، تحقق من الصلاحيات", "error");
            }
        }
    );
};


window.applyPackageToNewLeaderForm = () => {
    const sel = document.getElementById('new_lpackageSelect');
    const p = (window._adminAddPackagesCache || []).find(x => x.id === sel?.value);
    window.FEATURE_CATALOG.forEach(f => {
        const cb = document.getElementById('new_lfeat_' + f);
        if (cb) cb.checked = !!(p && p.features && window.featChecked(p.features, f));
    });
};

window.populateLinkCompanyDropdown = () => {
    const sel = document.getElementById('new_l_linkCompany');
    if (!sel) return;
    let options = '<option value="">-- اختر شركة --</option>';
    (window.companiesRaw || []).forEach(c => {
        options += `<option value="${esc(c.id)}">${esc(c.name)}</option>`;
    });
    sel.innerHTML = options;
    const cn = document.getElementById('new_l_companyName');
    if (cn) cn.value = '';
    window.toggleCompanyNameField();
};


window.toggleCompanyNameField = () => {
    const linked = document.getElementById('new_l_linkCompany')?.value || '';
    document.getElementById('newCompanyNameWrap')?.classList.toggle('hidden', !!linked);
};

window.addNewSub = async () => {
    const n = document.getElementById('new_ln').value, 
          plainKey = document.getElementById('new_lk').value, 
          ex = document.getElementById('new_lexp').value;

    if(!n || !plainKey) return window.showNotif("بيانات ناقصة", "error");

    const sel = document.getElementById('new_lmax');
    const members = sel.value === 'custom'
        ? (parseInt(document.getElementById('new_lmax_custom')?.value) || 5)
        : (parseInt(sel.value) || 5);

    const payStatus = document.getElementById('new_lpaystatus')?.value || 'paid';
    const payMethod = document.getElementById('new_lpaymethod')?.value || '-';
    const price = calcPrice(members, 1);

    try {
        const hashedKey = await hashInput(plainKey, MASTER_SALT);
        const maskedKey = plainKey.substring(0, 4) + "***" + plainKey.slice(-2);

        const features = {};
        window.FEATURE_CATALOG.forEach(f => { features[f] = document.getElementById('new_lfeat_' + f)?.checked || false; });

        const linkedCompanyId = document.getElementById('new_l_linkCompany')?.value || '';
        const linkedCompany = linkedCompanyId ? ((window.companiesRaw || []).find(c => c.id === linkedCompanyId) || (window._companiesIndex || {})[linkedCompanyId] || null) : null;
        const isFirstLeaderInCompany = linkedCompanyId ? !(window.subscribers || []).some(s => s.companyId === linkedCompanyId) : true;
        const isCompanyAccount = (document.getElementById('new_l_accountType')?.value || 'leader') === 'company';
        if (isCompanyAccount && linkedCompanyId && (window.subscribers || []).some(s => s.companyId === linkedCompanyId && s.isCompanyOwner === true)) {
            return window.showNotif("⛔ هذه الشركة لديها حساب مالك بالفعل", "error");
        }

        const companyNameInput = document.getElementById('new_l_companyName')?.value.trim() || '';
        const companyExpiry = linkedCompanyId
            ? ((window._companiesIndex || {})[linkedCompanyId]?.leaders || []).map(l => l.expiryDate).filter(Boolean).sort().pop() || ''
            : '';
                const _nsId = linkedCompanyId || ('NS-' + window.genAccessCode().slice(0, 8));
        const _accessCode = await window.ensureCompanyAccess(_nsId, linkedCompany ? linkedCompany.name : (companyNameInput || n));
        const _hk = await window.nsDocId(_nsId, plainKey);
        const ref = doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', _hk);
        if ((await getDoc(ref)).exists()) return window.showNotif("⛔ كود القائد مستخدم مسبقاً، ولّد كوداً جديداً", "error");
        await setDoc(ref, { 
            ownerName: n, 
            subKey: maskedKey, 
               secretKey: plainKey,
            nsId: _nsId, 
            isEncrypted: true, 
            isPaid: payStatus === 'paid' || payStatus === 'comp',
            paymentStatus: payStatus,
            paymentMethod: payMethod,
            pricePaid: price,
            status: 'active',
             expiryDate: (companyExpiry && new Date(companyExpiry) > new Date()) ? companyExpiry : ex, 
            maxMembers: isCompanyAccount ? 0 : members, 
            features: features,
            companyId: linkedCompanyId || _hk,
            companyName: linkedCompany ? linkedCompany.name : (companyNameInput || n),
            isCompanyOwner: isCompanyAccount ? true : isFirstLeaderInCompany,
            isLeader: !isCompanyAccount,
            ...(isCompanyAccount ? { totpSecret: (window._newTotp = generateRandomTOTPSecret()) } : {}),
            updatedAt: Date.now() 
        }, { merge: true });

        // تسجيل العملية في السجل المالي
        window.logActivity('subscription_payment', `اعتماد قائد جديد: ${n} — ${members} أعضاء — ${price}$ (${payMethod}) — الحالة: ${payStatus}`);

        window.showNotif("تم تشفير وحفظ بيانات القائد سحابياً", "success");
        window.showKeyAlert(`✅ تم إنشاء كود القائد: ${n}`, (isCompanyAccount ? (plainKey + '   |   مفتاح المصادقة: ' + window._newTotp) : plainKey) + '   |   رمز الشركة: ' + _accessCode);

        ['new_ln', 'new_lk', 'new_lexp', 'new_lmax_custom'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
        if(document.getElementById('new_lmax')) document.getElementById('new_lmax').value = '5';
        document.getElementById('customMembersSubRow')?.classList.add('hidden');
        window.updateSubPriceLive?.();

        const addBtn = document.getElementById('addSubBtn');
        const updateBtn = document.getElementById('updateSubBtn');
        if (addBtn) addBtn.classList.remove('hidden');
        if (updateBtn) updateBtn.classList.add('hidden');

        window.closeSubFormModal();

    } catch (err) { 
        window.showNotif("فشل في المزامنة السحابية", "error"); 
    }
};







window.resetDevice = (type, key) => {
    // قاصر على المدير فقط — الدعم والصيانة (الإدارة)
    if (window.userRole !== 'master') {
        window.requestDeviceReset(type, key);
        return;
    }

    const label = type === 'sub' ? 'القائد (سيُسمح له بجهازين جديدين)' : 'العضو (سيُسمح له بجهاز واحد جديد)';

    window.showConfirm(
        "تصفير بصمة الجهاز",
        `هل تريد تصفير كل الأجهزة المسجلة لهذا ${label}؟ سيُطلب منه تسجيل الدخول من جديد على الأجهزة المطلوبة.`,
        async () => {
            const path = type === 'sub' ? 'subscribers' : 'team_keys';
            try {
                await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', path, key), {
                    deviceId: null,
                    deviceIds: []
                });
                window.logActivity('device_reset', `تصفير بصمة جهاز ${label} — المعرّف: ${key}`);
                window.showNotif("تم تصفير الجهاز بنجاح", "success");
            } catch(e) { window.showNotif("خطأ في الاتصال بالسحابة", "error"); }
        }
    );
};





// طلب تصفير بصمة جهاز → يُرسل للإدارة للموافقة
window.requestDeviceReset = (type, key) => {
    let targetName = '';
    if (type === 'member') targetName = ((window.teamMembers || []).find(x => x.id === key) || {}).memberName || '';
    else targetName = ((window._teamScopeLeaders || window.subscribers || []).find(x => x.id === key) || {}).ownerName || '';
    window.showConfirm(
        "طلب تصفير الجهاز",
        `سيُرسل طلب تصفير بصمة جهاز "${targetName || 'المستخدم'}" إلى الإدارة للموافقة. متابعة؟`,
        async () => {
            try {
                await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', 'DRS-' + Date.now()), {
                    name: 'طلب تصفير جهاز: ' + (targetName || key),
                    type: 'device_reset',
                    targetType: type,
                    targetKey: key,
                    targetName: targetName,
                    requesterKey: window.activeKey,
                    requesterName: window.myLeaderName || '',
                    companyId: window.myCompanyId || '',
                    companyName: window.myCompanyName || '',
                    status: 'Pending Payment Verification',
                    timestamp: Date.now()
                });
                window.logActivity('device_reset_request', `طلب تصفير جهاز: ${targetName || key}`);
                window.showNotif('✅ تم إرسال طلب التصفير للإدارة', 'success');
            } catch (e) { window.showNotif('❌ فشل إرسال الطلب', 'error'); }
        }
    );
};

// اعتماد التصفير (المدير فقط)
window.approveDeviceReset = (reqId, type, key) => {
    if (window.userRole !== 'master') return;
    window.showConfirm("اعتماد تصفير الجهاز", "تصفير كل الأجهزة المسجلة لهذا الحساب؟", async () => {
        try {
            const path = type === 'sub' ? 'subscribers' : 'team_keys';
            const batch = writeBatch(db);
            batch.update(doc(db, 'artifacts', appId, 'public', 'data', path, key), { deviceId: null, deviceIds: [] });
            batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId), { status: 'DeviceResetDone', approvedAt: Date.now() });
            await batch.commit();
            window.logActivity('device_reset', `اعتماد تصفير جهاز — المعرّف: ${key}`);
            window.showNotif("✅ تم تصفير الجهاز", "success");
            window.loadPendingRequests();
        } catch (e) { window.showNotif("❌ فشل التصفير (قد يكون الحساب محذوفاً)", "error"); }
    });
};

// مفتاح Google Authenticator لحساب الشركة (للمدير فقط)
window.showCompanyTotp = async (docId) => {
    if (window.userRole !== 'master') return;
    try {
        const ref = doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', docId);
        const snap = await getDoc(ref);
        if (!snap.exists()) return window.showNotif('⛔ الحساب غير موجود', 'error');
        let secret = snap.data().totpSecret;
        if (!secret) {
            secret = generateRandomTOTPSecret();
            await updateDoc(ref, { totpSecret: secret });
            window.logActivity('company_totp', 'توليد مفتاح مصادقة لحساب شركة');
        }
        window.showKeyAlert('🔑 مفتاح Google Authenticator — ' + (snap.data().ownerName || ''), secret);
    } catch (e) { window.showNotif('❌ تعذر جلب مفتاح المصادقة', 'error'); }
};

window.regenCompanyTotp = (docId) => {
    if (window.userRole !== 'master') return;
    window.showConfirm('مفتاح مصادقة جديد', 'سيتوقف المفتاح القديم فوراً، وعلى الشركة إضافة المفتاح الجديد إلى التطبيق. متابعة؟', async () => {
        try {
            const secret = generateRandomTOTPSecret();
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', docId), { totpSecret: secret });
            window.logActivity('company_totp', 'إعادة توليد مفتاح مصادقة لحساب شركة');
            window.showKeyAlert('🔑 المفتاح الجديد', secret);
        } catch (e) { window.showNotif('❌ فشل التوليد', 'error'); }
    });
};

window.deleteEntry = (type, key) => {
    if (type === 'sub') {
        const s = (window.subscribers || []).find(x => x.id === key);
        const others = s ? (window.subscribers || []).filter(x => (x.companyId || x.id) === (s.companyId || s.id) && x.id !== key) : [];
        if (s && s.isCompanyOwner === true && others.length > 0) {
            return window.showNotif("👑 هذا حساب الشركة: احذف قادته أولاً أو احذف الشركة كاملة", "error");
        }
    }
    window.showConfirm(
        "حذف نهائي ⚠️",
        "هذه العملية لا يمكن التراجع عنها. هل أنت متأكد من الحذف النهائي؟",
        async () => {
            const path = type === 'sub' ? 'subscribers' : 'team_keys';
            try {
                if (type === 'sub') {
                    const orphanMembers = (window.teamMembers || []).filter(m => m.parentKey === key);
                    const batch = writeBatch(db);
                    batch.delete(doc(db, 'artifacts', appId, 'public', 'data', path, key));
                    orphanMembers.forEach(m => batch.delete(doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', m.id)));
                    await batch.commit();
                } else {
                    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', path, key));
                }
                window.showNotif("تم الحذف من السحابة بنجاح", "success");
            } catch(e) { window.showNotif("فشل الحذف، تحقق من الصلاحيات", "error"); }
        }
    );
};





// دالة مسح السجل الذكية (للمدير والقائد)
window.clearAllReports = () => {
    const title = window.userRole === 'master' ? "تصفير الرادار الكامل" : "مسح بلاغات الفريق";
    const msg = window.userRole === 'master'
        ? "سيتم حذف كافة البلاغات من المنظومة بالكامل. لا يمكن التراجع عن هذه العملية."
        : "سيتم مسح جميع بلاغات فريقك فقط. هل أنت متأكد؟";

    window.showConfirm(title, msg, async () => {

    try {
        const reportsRef = collection(db, 'artifacts', appId, 'public', 'data', 'reports');
        let q;

        if (window.userRole === 'master') {
            q = query(reportsRef);
        } else {
            // القائد يمسح فقط بلاغات فريقه بناءً على الرمز النشط
            q = query(reportsRef, where("parentKey", "==", window.activeKey));
        }

        const querySnapshot = await getDocs(q);
        if (querySnapshot.empty) return window.showNotif("السجل فارغ بالفعل", "info");

        const batch = writeBatch(db);
        querySnapshot.forEach((doc) => batch.delete(doc.ref));
        
        await batch.commit();
        window.showNotif("تم تنظيف السجل بنجاح", "success");
} catch(e) {
            window.showNotif("فشل مسح السجل، تحقق من الصلاحيات", "error");
        }
    });
};
