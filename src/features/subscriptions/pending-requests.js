// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, doc, setDoc, getDoc, updateDoc, getDocs, writeBatch } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';
import { generateRandomTOTPSecret } from '../../core/firebase-init.js';

// ===== عرض طلبات الاشتراك المعلقة للمدير =====
window.loadPendingRequests = async () => {
    if (window.userRole !== 'master') return;
    try {
        const snap = await getDocs(
            collection(db, 'artifacts', appId, 'public', 'data', 'pending_requests')
        );
        const requests = snap.docs.map(d => ({ id: d.id, ...d.data() }))
            .filter(r => r.status === 'Pending Payment Verification')
            .sort((a, b) => b.timestamp - a.timestamp);

        const container = document.getElementById('finPendingList');
        if (!container) return;

        if (requests.length === 0) {
            container.innerHTML = `
                <div class="text-center text-slate-500 font-black italic py-10">
                    لا توجد طلبات معلقة
                </div>`;
            return;
        }

        container.innerHTML = requests.map(r => `
    <div class="bg-black/40 border border-amber-500/20 rounded-[2rem] p-6 space-y-4 hover:border-amber-500/50 transition-all">
        
        <!-- الهيدر -->
        <div class="flex justify-between items-start">
            <div>
                <p class="font-black text-white text-lg">👤 ${esc(r.name || '--')}</p>
                <p class="text-slate-400 text-sm font-bold mt-1">📞 ${esc(r.phone || '--')}</p>
<p class="text-indigo-300 text-xs font-black mt-1">🏢 ${esc(r.companyName || r.name || '--')}</p>
            </div>
            <span class="text-xs bg-amber-600/20 text-amber-400 px-3 py-1.5 rounded-full font-black border border-amber-600/30 flex-shrink-0">
                ⏳ بانتظار التحقق
            </span>
        </div>

        <!-- تفاصيل الدفع -->
        <div class="grid grid-cols-2 gap-3">
            <div class="bg-white/5 rounded-xl p-3 text-center">
                <p class="text-[10px] text-slate-500 font-black uppercase tracking-widest mb-1">طريقة الدفع</p>
                <p class="text-cyan-400 font-black text-sm">${esc(r.payMethod || 'غير محدد')}</p>
            </div>
            <div class="bg-white/5 rounded-xl p-3 text-center">
                <p class="text-[10px] text-slate-500 font-black uppercase tracking-widest mb-1">مرجع التحويل</p>
                <p class="text-emerald-400 font-mono font-black text-sm">${esc(r.transferRef || '---')}</p>
            </div>
        </div>

        <!-- الوقت -->
        <p class="text-slate-600 text-xs font-bold text-left">
            🕐 ${new Date(r.timestamp).toLocaleString('ar-SA')}
        </p>

        <!-- الأزرار -->
        <div class="flex gap-3 pt-1">
            ${r.type === 'device_reset' ? `
            <button onclick="window.approveDeviceReset('${escJs(r.id)}', '${escJs(r.targetType || '')}', '${escJs(r.targetKey || '')}')"
                class="flex-1 py-3 bg-sky-600 rounded-2xl font-black text-white text-sm hover:bg-sky-500 transition-all border-b-4 border-sky-900">
                🔄 اعتماد التصفير
            </button>
            ` : r.type === 'renewal' ? `
            <button onclick="window.approveRenewal('${escJs(r.id)}', '${escJs(r.leaderKey || '')}')"
                class="flex-1 py-3 bg-sky-600 rounded-2xl font-black text-white text-sm hover:bg-sky-500 transition-all border-b-4 border-sky-900">
                🔄 اعتماد التجديد
            </button>
            ` : `
            <button onclick="window.approveRequest('${escJs(r.id)}', '${escJs(r.name)}', '${escJs(r.phone)}')"
                class="flex-1 py-3 bg-emerald-600 rounded-2xl font-black text-white text-sm hover:bg-emerald-500 transition-all border-b-4 border-emerald-900">
                ✅ اعتماد وإرسال الكود
            </button>
            `}
            <button onclick="window.rejectRequest('${escJs(r.id)}')"
                class="flex-1 py-3 bg-rose-600/20 rounded-2xl font-black text-rose-400 text-sm hover:bg-rose-600 hover:text-white transition-all border border-rose-600/30">
                ❌ رفض
            </button>
        </div>

    </div>
`).join('');


// إظهار/إخفاء قسم الطلبات تلقائياً
        const ps = null; // تم نقل الطلبات لنافذة المالية
        if (ps) ps.classList.toggle('hidden', requests.length === 0);

        // تحديث العداد
        const badge = null; // تم نقل الـ badge لأيقونة المالية
        if (badge) {
            badge.textContent = requests.length;
            badge.classList.toggle('hidden', requests.length === 0);
        }

    } catch(e) {
        console.error('loadPendingRequests error:', e);
    }
};

window.approveRenewal = async (reqId, leaderKey) => {
    if (!leaderKey) { window.showNotif("⚠️ هذا الطلب لا يحتوي مفتاح القائد — لا يمكن التجديد التلقائي", "error"); return; }
    const base = (window.subscribers || []).find(s => s.id === leaderKey);
    const cId = base ? (base.companyId || base.id) : '';
    const group = base ? (window.subscribers || []).filter(s => (s.companyId || s.id) === cId) : [];
    window.showConfirm(
        "تجديد اشتراك الشركة",
        `سيتم تمديد اشتراك ${group.filter(s => s.isLeader !== false).length || 1} قائد سنة إضافية من تاريخ اليوم. متابعة؟`,
        async () => {
            try {
                const subSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', leaderKey));
                if (!subSnap.exists()) { window.showNotif("⛔ حساب القائد غير موجود", "error"); return; }
                const rq = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId));
                if (rq.exists() && rq.data().status === 'Approved') { window.showNotif("هذا الطلب معتمد مسبقاً", "error"); return; }

                const newExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
                const batch = writeBatch(db);
                (group.length ? group : [{ id: leaderKey }]).forEach(l => {
                    batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', l.id),
                        { expiryDate: newExpiry, isPaid: true, status: 'active' });
                });
                const co = (window.companiesRaw || []).find(x => x.id === cId);
                let codeQuota = Number(co?.codeChangesQuota) || 0;
                if (co?.packageId) {
                    try {
                        const pk = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'packages', co.packageId));
                        if (pk.exists() && pk.data().leaderCodeChanges !== undefined) codeQuota = Number(pk.data().leaderCodeChanges) || 0;
                    } catch (e) {}
                }
                if (cId) batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'companies', cId),
                    { codeChangesQuota: codeQuota, codeChangesUsed: 0 }, { merge: true });
                batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId), {
                    status: 'Approved', approvedAt: Date.now(),
                    companyId: cId, price: Number(co?.planPrice) || 0,
                    renewedUntil: newExpiry, renewedLeaders: group.length || 1
                });
                await batch.commit();

                window.logActivity('renewal_approved', `تم تجديد اشتراك الشركة (${group.length || 1} قائد) حتى ${newExpiry}`);
                window.showNotif("✅ تم تجديد اشتراك الشركة حتى " + newExpiry, "success");
                window.loadPendingRequests();
            } catch(e) {
                window.showNotif("❌ فشل تجديد الاشتراك", "error");
            }
        }
    );
};

window.approveRequest = async (reqId, name, phone) => {
    // دالة توليد كود عشوائي
    const genKey = () => {
        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        let k = "";
        for (let i = 0; i < 6; i++) k += chars.charAt(Math.floor(Math.random() * chars.length));
        return "LDR-" + k;
    };

    window.showConfirm(
        "اعتماد الطلب",
        `اعتماد طلب ${name} وإرسال كود حساب الشركة عبر البريد الإلكتروني؟`,
        async () => {
            try {
                // جلب بيانات الطلب كاملة
                const reqSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId));
                if (!reqSnap.exists()) { window.showNotif("الطلب غير موجود", "error"); return; }
                const reqData = reqSnap.data();
                if (reqData.status === 'Approved') { window.showNotif("هذا الطلب معتمد مسبقاً", "error"); return; }
                const reqEmail = reqData.email || '';
                const leadersData = reqData.leadersData || [];
                const totalLeaders = reqData.totalLeaders || 1;

                // تحديد عدد الأكواد المطلوبة
                const numLeaders = leadersData.length > 0 ? leadersData.length : totalLeaders;
                const expiryDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

                // توليد معرّف شركة موحد يجمع كل القادة تحت هذا الطلب
                const companyId = 'CMP-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).substring(2, 6).toUpperCase();

                const companyName = (reqData.companyName || name || '').trim();
      let codeQuota = 0;
      if (reqData.packageId) {
          try {
              const pk = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'packages', reqData.packageId));
              if (pk.exists()) codeQuota = Number(pk.data().leaderCodeChanges) || 0;
          } catch (e) {}
      }
                await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'companies', companyId), {
                    name: companyName, phone: phone || '', whatsapp: '', email: reqEmail,
                    createdAt: Date.now(), planPrice: Number(reqData.price) || 0, packageId: reqData.packageId || null,
                    maxLeaders: numLeaders,
                    codeChangesQuota: codeQuota, codeChangesUsed: 0,
                    memberPool: leadersData.reduce((s, l) => s + (Number(l.members) || 0), 0) || Number(reqData.plan) || (numLeaders * 5)
                });

                const _accessCode = await window.ensureCompanyAccess(companyId, companyName);

                // توليد كود لكل قائد وحفظه
                const generatedKeys = [];
                // حصة "المالك" الأصلية (كانت هتروح له) تُضاف لأول قائد ميداني حقيقي بدل ما تضيع، والمالك يصير بدون أعضاء (كيان إداري بحت)
                const ownerReservedMembers = leadersData[0]?.members || reqData.plan || 5;
                for (let i = 0; i <= 0; i++) { // i=0: حساب الشركة (إداري)، ثم القادة الفعليون
                    const newKey = genKey();
                    const _totp = (i === 0) ? generateRandomTOTPSecret() : null;
                    const isOwner = (i === 0); // أول قائد بالطلب = مالك الشركة
                    let membersForThisLeader;
                    if (isOwner) {
                        membersForThisLeader = 0; // إذا ما في قادة حقيقيين غيره، يحتفظ بأعضائه استثنائياً
                    } else {
                        membersForThisLeader = leadersData[i - 1]?.members || reqData.plan || 5;
                        // حصة المالك لم تعد تُحوَّل: حساب الشركة إضافي ولا يحتسب من القادة // إضافة حصة المالك لأول قائد ميداني فعلي
                    }

                    await setDoc(
                                               doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', await window.nsDocId(companyId, newKey)),
                        {
                            ownerName: isOwner ? `${name} — حساب الشركة` : `${name} — قائد ${i}`,
                            phone: phone,
                            secretKey: newKey,
                            isEncrypted: true,
                            nsId: companyId,
                            subKey: newKey,
                            isPaid: true,
                            status: 'active',
                            maxMembers: membersForThisLeader,
                            createdAt: Date.now(),
                            expiryDate: expiryDate,
                            parentRequest: reqId,
                            features: reqData.packageFeatures || null,
                            companyId: companyId,
                            companyName: companyName,
                            isCompanyOwner: isOwner,
                            isLeader: !isOwner,
                            ...(isOwner ? { totpSecret: _totp } : {}),
                            paymentStatus: 'paid',
                            paymentMethod: reqData.payMethod || '',
                            pricePaid: isOwner ? (Number(reqData.price) || 0) : 0,
                            packageId: reqData.packageId || null
                        }
                    );
                    generatedKeys.push({ leaderNum: i, key: newKey, members: membersForThisLeader, isOwner, totp: _totp });
                }

                // تحديث حالة الطلب مع جميع الأكواد
                await updateDoc(
                    doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId),
                    {
                        status: 'Approved',
                        approvedAt: Date.now(),
                                                assignedKeys: generatedKeys.map(g => g.key),
                        companyId: companyId,
                        companyName: companyName
                    }
                );

                // إرسال جميع الأكواد في إيميل واحد
                if (reqEmail) {
                    const codesText = 'الرمز التعريفي للشركة: ' + _accessCode + '\n\n' + generatedKeys.map(g =>
                        g.isOwner ? `حساب الشركة (إداري): ${g.key}\nمفتاح Google Authenticator (أضفه بـ«إدخال مفتاح الإعداد»، نوع: قائم على الوقت): ${g.totp}` : `قائد ${g.leaderNum}: ${g.key} (${g.members} عضو)`
                    ).join('\n');

                    const emailSent = await sendEmail('template_mf871pf', reqEmail, name, {
                        activation_code: `كود حساب الشركة:\n\n${codesText}\n\nسعة اشتراككم: ${numLeaders} قائد.\nبعد الدخول بالكود يمكنكم إضافة قادتكم وأعضائكم من أيقونة «إدارة القادة والفريق» ضمن السقف المحدد لباقتكم.\n\nتاريخ الانتهاء: ${expiryDate}`
                    });

                    if (emailSent) {
                        window.showNotif(`📧 تم إرسال ${generatedKeys.length} كود إلى بريد ${name}`, "success");
                    } else {
                        window.showNotif(`⚠️ فشل إرسال البريد — الأكواد محفوظة في النظام`, "error");
                    }
                } else {
                    window.showNotif(`⚠️ لا يوجد بريد إلكتروني — الأكواد محفوظة في النظام`, "error");
                }

                window.showKeyAlert('🔑 الرمز التعريفي للشركة: ' + companyName, _accessCode);
                window.logActivity('approve', `تم اعتماد طلب: ${name} — حساب شركة بسعة ${numLeaders} قائد`);
                window.showNotif(`✅ تم اعتماد ${name} وتوليد كود حساب الشركة (سعة ${numLeaders} قائد)`, "success");
                window.loadPendingRequests();

            } catch(e) {
                console.error(e);
                window.showNotif("فشل في الاعتماد", "error");
            }
        }
    );
};


// ===== تنبيه انتهاء اشتراك القائد =====
window.checkExpiringSubscriptions = () => {
    if (window.userRole !== 'master') return;
    const now = new Date();
    const soon = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const groups = {};
    (window.subscribers || []).forEach(s => {
        if (!s.expiryDate || !s.isPaid) return;
        const k = s.companyId || s.id;
        const exp = new Date(s.expiryDate);
        const g = groups[k] || (groups[k] = { name: s.companyName || s.ownerName || k, exp, count: 0 });
        if (exp > g.exp) g.exp = exp;
        g.count++;
    });
    Object.values(groups).forEach(g => {
        if (g.exp > now && g.exp <= soon) {
            const days = Math.ceil((g.exp - now) / (1000 * 60 * 60 * 24));
            window.showNotif(`⚠️ اشتراك شركة ${g.name} (${g.count} قائد) ينتهي خلال ${days} أيام`, 'error');
            window.sendPushNotif('انتهاء اشتراك قريب', `${g.name} — ${days} أيام متبقية`);
        } else if (g.exp < now) {
            window.showNotif(`⛔ انتهى اشتراك شركة ${g.name}`, 'error');
        }
    });
};




// ===== اختصارات لوحة المفاتيح =====
document.addEventListener('keydown', (e) => {
    // Esc — إغلاق أي نافذة مفتوحة
        if (e.key === 'Escape') {
        if (!document.getElementById('commandPaletteModal')?.classList.contains('hidden')) { window.closeCommandPalette(); return; }
        const wins = document.querySelectorAll('.app-window:not(.hidden):not(#os_desktop)');
        if (wins.length > 0) { window.goHome?.(); return; }
        if (!document.getElementById('winChat')?.classList.contains('hidden')) { window.closeChat?.(); return; }
        if (!document.getElementById('barcodeScannerModal')?.classList.contains('hidden')) { window.closeBarcodeScanner?.(); return; }
    }
    // Enter — تفعيل الدخول
    if (e.key === 'Enter') {
        const loginFields = document.getElementById('loginFields');
        if (loginFields && !loginFields.classList.contains('hidden')) {
            window.activateApp?.();
            return;
        }
        const chatInput = document.getElementById('chatInput');
        if (document.activeElement === chatInput) return; // Enter في الشات يُعالج منفصلاً
    }
        // Ctrl+H — الرجوع لسطح المكتب
    if (e.ctrlKey && e.key === 'h') { e.preventDefault(); window.goHome?.(); }
    // Ctrl+K — فتح البحث الموحّد
    if (e.ctrlKey && e.key === 'k') { e.preventDefault(); window.openCommandPalette?.(); }
    // Ctrl+F — التركيز على البحث
    if (e.ctrlKey && e.key === 'f') {
        e.preventDefault();
        const s = document.getElementById('sInput');
        if (s && !document.getElementById('winERG')?.classList.contains('hidden')) { s.focus(); }
    }
});





// ===== قفل تلقائي بعد الخمول =====
window.initAutoLock = () => {
    let _lockTimer;
    const LOCK_AFTER = 30 * 60 * 1000; // 30 دقيقة
    const resetTimer = () => {
        clearTimeout(_lockTimer);
        _lockTimer = setTimeout(() => {
            if (!window.userRole) return;
            window.showNotif('🔒 تم قفل التطبيق تلقائياً بسبب الخمول', 'info');
            setTimeout(() => { localStorage.removeItem('erg_sub_key'); location.reload(); }, 2000);
        }, LOCK_AFTER);
    };
    ['click','keydown','touchstart','mousemove','scroll'].forEach(e => {
        document.addEventListener(e, resetTimer, { passive: true });
    });
    resetTimer();
};
