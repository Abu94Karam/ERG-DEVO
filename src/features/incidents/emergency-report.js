// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, query, addDoc } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';

// ===== نظام البلاغات الطارئة =====
window.openEmergencyReport = () => window.sendFieldReport({ quick: true });
window._legacyOpenEmergencyReport = () => {
    const modal = document.getElementById('winEmergencyReport');
    if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
    // تحديد المادة الحالية إن وجدت
    const currentMat = window.currentMaterial;
    if (currentMat) {
        const matEl = document.getElementById('emergencyMaterial');
        if (matEl) matEl.value = currentMat.name || currentMat.NAME || '';
        const unEl = document.getElementById('emergencyUN');
        if (unEl) unEl.value = currentMat.un || currentMat.UN || '';
    }
};


window.sendEmergencyReport = async () => {
    const memberName = window.myMemberName || 'عضو غير معروف';
    const material = document.getElementById('emergencyMaterial')?.value.trim() || 'غير محددة';
    const unNum = document.getElementById('emergencyUN')?.value.trim() || '—';
    const level = document.getElementById('emergencyLevel')?.value || 'متوسط';
    const notes = document.getElementById('emergencyNotes')?.value.trim() || '';

    // الحصول على الموقع الجغرافي
    const getLocation = () => new Promise((resolve) => {
        if (!navigator.geolocation) return resolve(null);
        navigator.geolocation.getCurrentPosition(
            pos => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy }),
            () => resolve(null),
            { timeout: 5000 }
        );
    });

    window.showNotif("📍 جاري تحديد موقعك...", "success");
    const loc = await getLocation();

    const reportData = {
        memberName,
        materialName: material,
        unNum,
        priority: (level === 'عالي' || level === 'حرج') ? 'high' : 'normal',
        notes,
                location: loc,
        coords: loc ? { lat: loc.lat, lng: loc.lng } : null,
        un: unNum,
        material: material,
        parentKey: window.activeParentKey || '',
        timestamp: Date.now(),
        status: 'new',
        type: 'emergency'
    };

    try {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'reports'), reportData);
        window.showNotif("🚨 تم إرسال البلاغ للقائد بنجاح!", "success");
        document.getElementById('winEmergencyReport')?.classList.add('hidden');
        document.getElementById('winEmergencyReport')?.classList.remove('flex');
        // تفريغ الحقول
        ['emergencyMaterial','emergencyUN','emergencyNotes'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
} catch(e) {
        window.showNotif("فشل إرسال البلاغ — تحقق من الاتصال", "error");
    }
};


window.renderSubTable = () => {
    const t = document.getElementById('subTableBody');
    if(!t) return;

    // نبدأ من مجموعة الشركات الحقيقية (تظهر حتى لو بلا قادة)، ثم نُلحق القادة
    const companies = {};
    (window.companiesRaw || []).forEach(c => {
        companies[c.id] = { id: c.id, name: c.name || c.id, phone: c.phone || '', whatsapp: c.whatsapp || '', email: c.email || '', maxLeaders: c.maxLeaders, memberPool: c.memberPool, leaders: [] };
    });
    (window.subscribers || []).forEach(s => {
        const cId = s.companyId || s.id;
        if (!companies[cId]) companies[cId] = { id: cId, name: s.companyName || s.ownerName || cId, leaders: [] };
        companies[cId].leaders.push(s);
    });
    window._companiesIndex = companies;

    t.innerHTML = Object.values(companies).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar')).map(c => {
        const totalMembers = c.leaders.filter(l => l.isLeader !== false).reduce((sum, l) => sum + (l.maxMembers || 5), 0);
        const activeCount = c.leaders.filter(l => !(l.expiryDate && new Date(l.expiryDate) < new Date())).length;
        const allExpired = activeCount === 0;
        return `
        <div class="leader-card cursor-pointer rounded-2xl p-5 text-center transition-all hover:scale-105 hover:-translate-y-1.5"
             data-expired="${allExpired ? 'true' : 'false'}"
             data-search="${esc(c.leaders.map(l => l.ownerName || '').join(' '))}"
             onclick="window.openCompanyDetail('${c.id}')"
             style="background:linear-gradient(160deg,rgba(255,255,255,0.06),rgba(255,255,255,0.015)); border:1.5px solid rgba(255,255,255,0.1); box-shadow:0 6px 22px rgba(0,0,0,0.25), inset 0 1px 0 rgba(255,255,255,0.05);">
            <div class="w-16 h-16 mx-auto mb-3 rounded-2xl flex items-center justify-center text-3xl transition-all" style="background:linear-gradient(135deg,rgba(220,38,38,0.25),rgba(245,158,11,0.1)); border:1.5px solid rgba(245,158,11,0.4); box-shadow:0 4px 14px rgba(220,38,38,0.15), inset 0 1px 0 rgba(255,255,255,0.1);">🏢</div>
            <p class="leader-name text-white font-black text-base truncate">${esc(c.name)}</p>
            <p class="text-[11px] text-slate-400 font-bold truncate mt-1">${(() => {
                const fl = c.leaders.filter(l => l.isLeader !== false);
                const al = fl.reduce((s, l) => s + (parseInt(l.maxMembers) || 0), 0);
                return (c.maxLeaders !== undefined || c.memberPool !== undefined)
                                        ? `${fl.length} قائد (الحد ${c.maxLeaders ?? fl.length}) · ${al} عضو (الحد ${c.memberPool ?? al})`
                    : `${fl.length} قائد · ${totalMembers} عضو`;
            })()}</p>
            <span class="inline-block mt-2.5 text-[11px] px-3 py-1 rounded-full font-black ${allExpired ? 'bg-slate-500/20 text-slate-400 border border-slate-400/30' : 'bg-emerald-500/20 text-emerald-400 border border-emerald-400/30'}">
                ${allExpired ? '⛔ الكل منتهي' : `✅ ${activeCount} نشط`}
            </span>
        </div>`;
    }).join('');

    window.filterSubs();
};

window.openSubDetail = (docId) => {
    window.closeAllSubModals();
    const s = window.subscribers.find(x => x.id === docId);
    if (!s) return;

    document.getElementById('subDetail_name').textContent = s.ownerName || '—';
    const subLineEl = document.getElementById('subDetail_sub');
    if (subLineEl) subLineEl.textContent = `${s.isCompanyOwner === true ? '👑 مالك الشركة' : '🎖️ قائد'} · 🏢 ${s.companyName || s.ownerName || ''}`;
    const avatarInitialEl = document.getElementById('subDetail_avatarInitial');
    if (avatarInitialEl) avatarInitialEl.textContent = (s.ownerName || '؟').trim().charAt(0).toUpperCase();
    const keyEl = document.getElementById('subDetail_key');
    keyEl.innerHTML = s.isEncrypted ? `<span class="text-emerald-400">🔒 ${s.subKey}</span>` : (s.subKey || '—');
    document.getElementById('subDetail_capacity').textContent = (s.maxMembers || 5) + ' أعضاء';
    document.getElementById('subDetail_price').textContent = s.pricePaid ? s.pricePaid + ' $' : '—';

    const statusEl = document.getElementById('subDetail_status');
    if (s.paymentStatus === 'paid') { statusEl.textContent = '✅ مدفوع'; statusEl.className = 'font-black text-sm text-emerald-400'; }
    else if (s.paymentStatus === 'comp') { statusEl.textContent = '🎁 مجاني'; statusEl.className = 'font-black text-sm text-cyan-400'; }
    else if (s.paymentStatus === 'pending') { statusEl.textContent = '⏳ معلّق'; statusEl.className = 'font-black text-sm text-amber-400'; }
    else { statusEl.textContent = '—'; statusEl.className = 'font-black text-sm text-slate-400'; }

    document.getElementById('subDetail_validity').textContent = s.expiryDate || 'غير محدد';

    document.getElementById('subDetail_btnTeam').onclick = () => {
        window._ldRemember(docId);
        try {
            window.openLeaderQuickRoster(docId, s.ownerName);
        } catch(e) {
            alert('خطأ: ' + e.message + '\n' + e.stack);
        }
    };
    document.getElementById('subDetail_btnReveal').onclick = () => window.revealKey('sub', docId);
    document.getElementById('subDetail_btnChangeKey').onclick = () => window.changeUserKey('sub', docId);
        document.getElementById('subDetail_btnEdit').onclick = () => { window._ldRemember(docId); window.closeSubDetailModal(); window.startEditSub(docId); };
    document.getElementById('subDetail_btnReset').onclick = () => window.resetDevice('sub', docId);
        document.getElementById('subDetail_btnDelete').onclick = () => { window._ldRemember(docId); window.closeSubDetailModal(); window.deleteEntry('sub', docId); };
    document.getElementById('subDetail_btnGrantLogout').onclick = () => {
        const extra = prompt('كم عدد التغييرات الإضافية المسموحة لكود الخروج؟', '1');
        if (extra === null) return;
        const n = Number(extra);
        if (!n || n <= 0) { window.showNotif('⛔ أدخل رقمًا صحيحًا أكبر من صفر', 'error'); return; }
        window.grantLogoutChanges('leader', docId, n);
    };

    const modal = document.getElementById('subDetailModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.closeSubDetailModal = () => {
    const modal = document.getElementById('subDetailModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};


window.filterPayments = (query) => {
    const list = document.getElementById('finPaymentsList');
    if (!list) return;
    const q = query.toLowerCase().trim();
    list.querySelectorAll('.payment-item').forEach(item => {
        const text = (item.dataset.search || item.textContent).toLowerCase();
        item.style.display = !q || text.includes(q) ? '' : 'none';
    });
};
