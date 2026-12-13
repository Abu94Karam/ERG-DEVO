// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, doc, setDoc, getDoc, updateDoc, query, addDoc, deleteDoc, getDocs, writeBatch, where } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';
import { generateRandomTOTPSecret, hashInput, calcPrice } from '../../core/firebase-init.js';

// ===== سقوف الشركة: القراءة من مستند الشركة، وإن غابت تُحسب من القادة الحاليين =====
window.getCompanyQuota = async (force = false) => {
    const myId = window.myCompanyId || window.activeKey;
    const cached = window._quotaCache;
    if (!force && cached && cached.id === myId && Date.now() - cached.t < 15000) return cached.data;
    let leaders = [];
    try {
        const snap = await getDocs(query(collection(db, 'artifacts', appId, 'public', 'data', 'subscribers'), where('companyId', '==', myId)));
        // حساب الشركة (isLeader:false) لا يُحسب قائداً ولا يُحسب من السقف
        leaders = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(l => l.isLeader !== false);
    } catch (e) { console.warn('فشل تحميل قادة الشركة', e); }
    let co = null;
    try {
        const cs = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'companies', myId));
        if (cs.exists()) co = cs.data();
    } catch (e) {}
    const allocated = leaders.reduce((s, l) => s + (parseInt(l.maxMembers) || 0), 0);
    const maxLeaders = Number(co?.maxLeaders) || leaders.length;
    const memberPool = Number(co?.memberPool) || allocated;
    const result = { leaders, maxLeaders, memberPool, allocated, company: co };
    window._quotaCache = { id: myId, t: Date.now(), data: result };
    return result;
};

window.renderMyCompanyPanel = async () => {
    window._quotaCache = null; // قراءة طازجة عند فتح اللوحة وبعد كل حفظ
    const box = document.getElementById('myCompanyList');
    if (!box) return;
    box.innerHTML = `<p class="text-slate-500 text-xs text-center py-6">جارٍ تحميل بيانات الشركة...</p>`;

    const q = await window.getCompanyQuota();
    const leaders = q.leaders;
    const full = leaders.length >= q.maxLeaders;

    const nameEl = document.getElementById('myCompanyName');
    const summaryEl = document.getElementById('myCompanySummary');
    if (nameEl) nameEl.textContent = window.myCompanyName || q.company?.name || 'شركتي';
        if (summaryEl) summaryEl.textContent = `القادة: ${leaders.length} (الحد ${q.maxLeaders}) · الأعضاء: ${(window.teamMembers || []).length} فعلياً · ${q.allocated} مخصص (الحد ${q.memberPool})`;

    const addBtn = full
        ? `<div class="rounded-xl px-4 py-3 text-center text-[11px] font-black text-amber-400" style="background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.25);">⛔ بلغت الحد الأقصى من القادة — للزيادة تواصل مع الإدارة</div>`
        : `<button onclick="window.openAddLeaderModal()" class="w-full py-3 rounded-xl font-black text-xs text-emerald-300" style="background:rgba(16,185,129,0.15);border:1px solid rgba(16,185,129,0.3);">＋ إضافة قائد (${q.maxLeaders - leaders.length} متاح)</button>`;

    const rows = leaders.length === 0
        ? `<p class="text-slate-500 text-xs text-center py-6">لا يوجد قادة بعد. اضغط «إضافة قائد» للبدء.</p>`
        : leaders.map(l => {
            const memCount = (window.teamMembers || []).filter(m => m.parentKey === l.id).length;
            const isExpired = l.expiryDate && new Date(l.expiryDate) < new Date();
            return `
            <div class="flex items-center justify-between bg-white/3 border border-white/5 rounded-xl px-4 py-3">
                <div class="text-right">
                    <p class="text-white text-xs font-black">🎖️ ${esc(l.ownerName)}</p>
                    <p class="text-slate-500 text-[10px]">${memCount} / ${l.maxMembers || 0} أعضاء</p>
                </div>
                <div class="flex items-center gap-2">
                    <button onclick="window.openLeaderEditModal('${l.id}')" class="text-[10px] px-2 py-1 rounded-lg font-black text-amber-300 border border-amber-500/30">✏️ تعديل</button>
                    <span class="text-[10px] px-2 py-0.5 rounded-full font-black ${isExpired ? 'bg-rose-500/20 text-rose-400' : 'bg-emerald-500/20 text-emerald-400'}">
                        ${isExpired ? '⛔ منتهي' : '✅ نشط'}
                    </span>
                </div>
            </div>`;
        }).join('');

        const _accessBtn = `<button onclick="window.showCompanyAccessModal(window.myCompanyId)" class="w-full py-3 rounded-xl font-black text-xs text-amber-300 mb-3" style="background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.3);">🔑 الرمز التعريفي للشركة</button>`;
    box.innerHTML = `<div class="mb-3">${addBtn}</div>` + _accessBtn + rows;
};

window.openAddLeaderModal = async () => {
    if (window.isCompanyOwner !== true) return;
    const q = await window.getCompanyQuota();
    if (q.leaders.length >= q.maxLeaders) {
        return window.showNotif(`⛔ وصلت للحد الأقصى من القادة (${q.maxLeaders}) — للزيادة تواصل مع الإدارة`, 'error');
    }
    const remaining = Math.max(0, q.memberPool - q.allocated);
    if (remaining < 1) {
        return window.showNotif('⛔ لا يتوفر أعضاء في حصة الشركة — قلّل حصة قائد آخر أو تواصل مع الإدارة', 'error');
    }
    document.getElementById('addLeader_name').value = '';
    document.getElementById('addLeader_members').value = Math.min(remaining, Math.ceil(q.memberPool / q.maxLeaders));
    document.getElementById('addLeader_remaining').textContent = `القادة: ${q.leaders.length} من ${q.maxLeaders} — المتاح للأعضاء: ${remaining} من ${q.memberPool}`;
    const m = document.getElementById('addLeaderModal');
    if (m) { m.classList.remove('hidden'); m.classList.add('flex'); }
};

window.closeAddLeaderModal = () => {
    const m = document.getElementById('addLeaderModal');
    if (m) { m.classList.add('hidden'); m.classList.remove('flex'); }
};

window.saveNewLeader = async () => {
    if (window.isCompanyOwner !== true) return;
    const name = document.getElementById('addLeader_name').value.trim();
    const members = parseInt(document.getElementById('addLeader_members').value) || 0;
    if (!name) return window.showNotif('يرجى كتابة اسم القائد', 'error');
    if (members < 1) return window.showNotif('حدّد عدد أعضاء لهذا القائد (1 على الأقل)', 'error');

    const btn = document.getElementById('addLeader_saveBtn');
    if (btn) btn.disabled = true;
    try {
        // إعادة فحص السقوف من قاعدة البيانات لحظة الحفظ
        window._quotaCache = null;
        const q = await window.getCompanyQuota();
        if (q.leaders.length >= q.maxLeaders) {
            return window.showNotif(`⛔ وصلت للحد الأقصى من القادة (${q.maxLeaders}) — للزيادة تواصل مع الإدارة`, 'error');
        }
        const remaining = q.memberPool - q.allocated;
        if (members > remaining) {
            return window.showNotif(`العدد يتجاوز حصة الشركة (المتاح الآن: ${Math.max(0, remaining)})`, 'error');
        }

        const ownerSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', window.activeKey));
        const o = ownerSnap.exists() ? ownerSnap.data() : {};

        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        let newKey = '';
        for (let attempt = 0; attempt < 5 && !newKey; attempt++) {
            let k = '';
            for (let i = 0; i < 6; i++) k += chars.charAt(Math.floor(Math.random() * chars.length));
            const cand = 'LDR-' + k;
            const ex = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', cand));
            if (!ex.exists()) newKey = cand;
        }
        if (!newKey) return window.showNotif('⛔ تعذر توليد كود فريد، أعد المحاولة', 'error');

                const _nsId = o.nsId || window.myCompanyId;
        const _newId = await window.nsDocId(_nsId, newKey);
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', _newId), {
            ownerName: name,
            phone: o.phone || '',
            secretKey: newKey,
            isEncrypted: true,
            nsId: _nsId,
            subKey: newKey,
            isPaid: true,
            status: 'active',
            maxMembers: members,
            createdAt: Date.now(),
            expiryDate: o.expiryDate || '',
            features: o.features || null,
            companyId: window.myCompanyId,
            companyName: window.myCompanyName || o.companyName || '',
            isCompanyOwner: false,
            isLeader: true,
            paymentStatus: 'paid',
            paymentMethod: o.paymentMethod || '',
            pricePaid: 0,
            packageId: o.packageId || null,
            createdBy: window.activeKey
        });

        window.logActivity('leader_created', `أنشأت الشركة (${window.myCompanyName || ''}) قائداً: ${name} — ${members} أعضاء`);
        window.closeAddLeaderModal();
        window.showKeyAlert(`✅ كود القائد: ${name}`, newKey);
        window.refreshCompanyScope?.(); // التقاط أعضاء القائد الجديد وبلاغاته فوراً
        window.renderMyCompanyPanel();
    } catch (e) {
        console.warn(e);
        window.showNotif('⛔ فشل إنشاء القائد، حاول مجدداً', 'error');
    } finally {
        if (btn) btn.disabled = false;
    }
};

window.renderMyProfilePanel = async () => {
    const box = document.getElementById('myProfileBody');
    if (!box) return;
    box.innerHTML = `<p class="text-slate-500 text-xs text-center py-6">جارٍ تحميل البيانات...</p>`;

    let s = {};
    try {
        const snap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', window.activeKey));
        if (snap.exists()) s = snap.data();
    } catch (e) { console.warn('فشل تحميل البيانات', e); }

    const isExpired = s.expiryDate && new Date(s.expiryDate) < new Date();

    if (window.isCompanyOwner === true) {
        // ملف الشركة (للمالك)
        const quota = await window.getCompanyQuota();
        const leadersCount = quota.leaders.length;
        const daysLeft = s.expiryDate ? Math.ceil((new Date(s.expiryDate) - new Date()) / 86400000) : null;
        const expiryWarn = (!isExpired && daysLeft !== null && daysLeft <= 30)
            ? `<div class="rounded-xl px-4 py-3 text-center text-[11px] font-black text-amber-400" style="background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.25);">⏳ ينتهي اشتراككم خلال ${daysLeft} يوم — تواصل مع الإدارة للتجديد</div>`
            : '';

        box.innerHTML = `
            <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
                <span class="text-slate-500 text-[11px] font-bold">اسم الشركة</span>
                <span class="text-white text-xs font-black">${esc(s.companyName || window.myCompanyName || '—')}</span>
            </div>
            <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
                <span class="text-slate-500 text-[11px] font-bold">كود دخول الشركة</span>
                <span class="text-white text-xs font-black" style="direction:ltr;">${/^[0-9a-f]{64}$/.test(window.activeKey || '') ? 'محفوظ مشفّراً 🔒' : esc(window.activeKey || '—')}</span>
            </div>
            <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
                <span class="text-slate-500 text-[11px] font-bold">حالة الاشتراك</span>
                <span class="text-[10px] px-2 py-0.5 rounded-full font-black ${isExpired ? 'bg-rose-500/20 text-rose-400' : 'bg-emerald-500/20 text-emerald-400'}">
                    ${isExpired ? '⛔ منتهي' : '✅ نشط'}
                </span>
            </div>
            <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
                <span class="text-slate-500 text-[11px] font-bold">ينتهي في</span>
                <span class="text-white text-xs font-black">${esc(s.expiryDate || 'غير محدد')}</span>
            </div>
            <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
                <span class="text-slate-500 text-[11px] font-bold">القادة</span>
                <span class="text-white text-xs font-black">${leadersCount} (الحد الأقصى ${quota.maxLeaders})</span>
            </div>
            <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
                <span class="text-slate-500 text-[11px] font-bold">الأعضاء المخصصون للقادة</span>
                <span class="text-white text-xs font-black">${(window.teamMembers || []).length} فعلياً · ${quota.allocated} مخصص (الحد الأقصى ${quota.memberPool})</span>
            </div>
                `;
        if (expiryWarn) box.insertAdjacentHTML('afterbegin', expiryWarn);
        return;
    }

    // ملف القائد التابع (بدون تغيير عن السابق)
    const memCount = (window.teamMembers || []).filter(m => m.parentKey === window.activeKey).length;
    box.innerHTML = `
        <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
            <span class="text-slate-500 text-[11px] font-bold">الاسم</span>
            <span class="text-white text-xs font-black">${esc(s.ownerName || window.myLeaderName || '—')}</span>
        </div>
        <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
            <span class="text-slate-500 text-[11px] font-bold">كود الدخول</span>
            <span class="text-white text-xs font-black" style="direction:ltr;">${/^[0-9a-f]{64}$/.test(window.activeKey || '') ? 'محفوظ مشفّراً 🔒' : esc(window.activeKey || '—')}</span>
        </div>
        <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
            <span class="text-slate-500 text-[11px] font-bold">حالة الاشتراك</span>
            <span class="text-[10px] px-2 py-0.5 rounded-full font-black ${isExpired ? 'bg-rose-500/20 text-rose-400' : 'bg-emerald-500/20 text-emerald-400'}">
                ${isExpired ? '⛔ منتهي' : '✅ نشط'}
            </span>
        </div>
        <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
            <span class="text-slate-500 text-[11px] font-bold">ينتهي في</span>
            <span class="text-white text-xs font-black">${esc(s.expiryDate || 'غير محدد')}</span>
        </div>
        <div class="bg-white/3 border border-white/5 rounded-xl px-4 py-3 flex items-center justify-between">
            <span class="text-slate-500 text-[11px] font-bold">أعضاء الفريق</span>
            <span class="text-white text-xs font-black">${memCount} / ${s.maxMembers || 5}</span>
        </div>
    `;
};






window._editingLeaderId = null;
window._editingLeaderData = null;
window._companyMemberPool = 0;

// يقرأ صلاحيات القائد وأعضائه من نافذة التعديل (دائماً ضمن سقف الشركة)
window._leaderPermsPayload = () => {
    const feats = {}, mem = {};
    document.querySelectorAll('#leaderEdit_featBox .leFeat').forEach(cb => { feats[cb.dataset.k] = cb.checked; });
    document.querySelectorAll('#leaderEdit_memFeatBox .leMemFeat').forEach(cb => { mem[cb.dataset.k] = cb.checked; });
    // ما لا تملكه الشركة لا يُمنح مطلقاً
    window.FEATURE_CATALOG.forEach(k => { if (!window.featChecked(window.myFeatures, k)) feats[k] = false; });
    window.SIDE_FEATURES.forEach(k => { if (!window.featChecked(window.myFeatures, k)) mem[k] = false; });
    return { features: feats, memberFeatures: mem };
};

window.openLeaderEditModal = async (leaderId) => {
    let s = {};
    try {
        const snap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', leaderId));
        if (snap.exists()) s = snap.data();
    } catch(e) { return window.showNotif('تعذر تحميل بيانات القائد', 'error'); }

    window._editingLeaderId = leaderId;
    window._editingLeaderData = s;

    let leaders = [];
    try {
        const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'subscribers'), where('companyId', '==', window.myCompanyId));
        const snap2 = await getDocs(q);
        leaders = snap2.docs.map(d => ({ id: d.id, ...d.data() })).filter(l => l.id !== window.activeKey);
    } catch(e) {}
    const totalPool = (await window.getCompanyQuota()).memberPool;
    const usedByOthers = leaders.filter(l => l.id !== leaderId).reduce((sum, l) => sum + (l.maxMembers || 0), 0);
    window._companyMemberPool = totalPool;

    document.getElementById('leaderEdit_remaining').textContent = `السقف الكلي للشركة: ${totalPool} — المتاح لهذا القائد الآن: ${Math.max(0, totalPool - usedByOthers)} (لرفع السقف الكلي تواصل مع الإدارة)`;
    document.getElementById('leaderEdit_usedByOthers').value = usedByOthers;
    document.getElementById('leaderEdit_name').value = s.ownerName || '';
    {
        const lab = (k, cls, on) => `<label class="flex items-center gap-1.5 text-[11px] text-slate-300 font-bold"><input type="checkbox" class="${cls}" data-k="${k}" ${on ? 'checked' : ''}> ${window.FEATURE_ICONS[k] || '⚙️'} ${window.FEATURE_LABELS[k] || k}</label>`;
        const allowed = window.FEATURE_CATALOG.filter(k => window.featChecked(window.myFeatures, k));
        document.getElementById('leaderEdit_featBox').innerHTML = allowed.map(k => lab(k, 'leFeat', window.featChecked(s.features, k))).join('');
        document.getElementById('leaderEdit_memFeatBox').innerHTML = window.SIDE_FEATURES.filter(k => allowed.includes(k)).map(k => lab(k, 'leMemFeat', window.featChecked(s.memberFeatures, k))).join('');
    }
    document.getElementById('leaderEdit_members').value = s.maxMembers || 0;
    document.getElementById('leaderEdit_code').value = leaderId;
    document.getElementById('leaderEdit_newCode').value = '';
    document.getElementById('leaderEdit_newCode').classList.add('hidden');
    document.getElementById('leaderEdit_codeResetBtn').classList.toggle('hidden', s.codeResetUsed === true);
    document.getElementById('leaderEdit_codeUsedNote').classList.toggle('hidden', s.codeResetUsed !== true);

    const modal = document.getElementById('leaderEditModal');
    if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
};

window.closeLeaderEditModal = () => {
    const modal = document.getElementById('leaderEditModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
};

window.enableLeaderCodeChange = () => {
    document.getElementById('leaderEdit_newCode').classList.remove('hidden');
};

window.saveLeaderEdit = async () => {
    const leaderId = window._editingLeaderId;
    if (!leaderId) return;
    const newName = document.getElementById('leaderEdit_name').value.trim();
    const newMembers = parseInt(document.getElementById('leaderEdit_members').value) || 0;
    const usedByOthers = parseInt(document.getElementById('leaderEdit_usedByOthers').value) || 0;
    const newCodeRaw = document.getElementById('leaderEdit_newCode').value.trim();

    if (!newName) return window.showNotif('يرجى كتابة اسم القائد', 'error');
    if (usedByOthers + newMembers > window._companyMemberPool) {
        return window.showNotif(`العدد يتجاوز سقف الشركة (المتاح الآن: ${window._companyMemberPool - usedByOthers})`, 'error');
    }
const currentCount = (window.teamMembers || []).filter(m => m.parentKey === leaderId).length;
    if (newMembers < currentCount) {
        return window.showNotif(`⛔ لا يمكن جعل الحصة أقل من عدد الأعضاء الحاليين (${currentCount}) — احذف أعضاء أولاً`, 'error');
    }


    const s = window._editingLeaderData || {};
    const wantsCodeChange = !!newCodeRaw && s.codeResetUsed !== true;

    try {
        if (wantsCodeChange) {
            const newId = 'LDR-' + newCodeRaw.replace(/^LDR-/i, '').toUpperCase();
            const existing = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', newId));
            if (existing.exists()) return window.showNotif('هذا الكود مستخدم مسبقاً، اختر كوداً آخر', 'error');

            const batch = writeBatch(db);
            batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', newId), {
                ...s, ownerName: newName, maxMembers: newMembers, codeResetUsed: true, deviceIds: [], ...window._leaderPermsPayload()
            });
            batch.delete(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', leaderId));

            const teamSnap = await getDocs(query(collection(db, 'artifacts', appId, 'public', 'data', 'team_keys'), where('parentKey', '==', leaderId)));
            teamSnap.docs.forEach(d => batch.update(d.ref, { parentKey: newId }));

            await batch.commit();
            window.showNotif('✅ تم تحديث القائد وتغيير كوده بنجاح', 'success');
        } else {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', leaderId), {
                ownerName: newName, maxMembers: newMembers, ...window._leaderPermsPayload()
            });
            window.showNotif('✅ تم تحديث بيانات القائد', 'success');
        }
        window.closeLeaderEditModal();
        window.renderMyCompanyPanel();
    } catch (e) {
        console.warn(e);
        window.showNotif('⛔ فشل الحفظ، حاول مجدداً', 'error');
    }
};





window.toggleCompanyRename = () => {
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    const wrap = document.getElementById('companyRenameWrap');
    const inp = document.getElementById('companyRename_input');
    if (!c || !wrap || !inp) return;
    const raw = (window.companiesRaw || []).find(x => x.id === c.id) || {};
    wrap.classList.toggle('hidden');
    inp.value = c.name;
    document.getElementById('companyEditPhone_input').value = raw.phone || '';
    document.getElementById('companyEditEmail_input').value = raw.email || '';
    if (!wrap.classList.contains('hidden')) inp.focus();
};

window.saveCompanyName = async () => {
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    if (!c) return;
    const newName  = document.getElementById('companyRename_input')?.value.trim() || '';
    const newPhone = document.getElementById('companyEditPhone_input')?.value.trim() || '';
    const newEmail = document.getElementById('companyEditEmail_input')?.value.trim() || '';
    if (!newName) return window.showNotif("اسم الشركة مطلوب", "error");
    if (newPhone && !/^[0-9+\-\s()]{7,20}$/.test(newPhone)) return window.showNotif("رقم الهاتف غير صالح", "error");
    if (newEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) return window.showNotif("البريد الإلكتروني غير صالح", "error");
    try {
        const batch = writeBatch(db);
        c.leaders.forEach(l => {
            batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', l.id),
                { companyName: newName, updatedAt: Date.now() });
        });
        batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'companies', c.id),
            { name: newName, phone: newPhone, email: newEmail }, { merge: true });
        await batch.commit();
        window.showNotif("تم تحديث بيانات الشركة", "success");
        window.closeCompanyDetailModal();
    } catch (e) {
        window.showNotif("فشل تحديث بيانات الشركة، تحقق من الصلاحيات", "error");
    }
};



window.toggleCompanyQuota = () => {
    const c = (window._companiesIndex || {})[window._activeCompanyId];
    const wrap = document.getElementById('companyQuotaWrap');
    if (!c || !wrap) return;
    wrap.classList.toggle('hidden');
    if (wrap.classList.contains('hidden')) return;
    const raw = (window.companiesRaw || []).find(x => x.id === c.id) || {};
    // حساب الشركة (isLeader:false) لا يُحسب من القادة ولا من الحصة
    const fieldLeaders = c.leaders.filter(l => l.isLeader !== false);
    const allocated = fieldLeaders.reduce((s, l) => s + (parseInt(l.maxMembers) || 0), 0);
    document.getElementById('companyQuota_leaders').value = Number(raw.maxLeaders) || fieldLeaders.length;
    document.getElementById('companyQuota_pool').value = Number(raw.memberPool) || allocated;
    document.getElementById('companyQuota_codeChanges').value = Number(raw.codeChangesQuota) || 0;
    document.getElementById('companyQuota_codeUsed').value = Number(raw.codeChangesUsed) || 0;
    document.getElementById('companyQuota_usage').textContent = `المستخدم حالياً: ${fieldLeaders.length} قائد · ${allocated} عضو مخصص لهم`;
};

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
