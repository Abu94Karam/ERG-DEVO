// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { doc, setDoc, getDoc, updateDoc, deleteDoc } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';

window.populateLeaderFilter = () => {
    window.renderLeaderSidebar();
};

window.renderLeaderSidebar = () => {
    const list = document.getElementById('leaderSidebarList');
    if (!list) return;

    let allLeaders = (window._teamScopeLeaders || window.subscribers || []).filter(l => l.isLeader !== false);
    // المدير: عرض قادة الشركة المختارة فقط
    const _inCo = window.userRole === 'master' && !!window._teamCompanyId;
    const _bar = document.getElementById('teamCompanyBackBar');
    if (_bar) { _bar.classList.toggle('hidden', !_inCo); _bar.classList.toggle('flex', _inCo); }
    if (_inCo) {
        allLeaders = allLeaders.filter(l => (l.companyId || l.id) === window._teamCompanyId);
        const _nm = document.getElementById('teamCompanyBackName');
        if (_nm) _nm.textContent = '🏢 ' + (window._teamCompanyName || '');
    }
    // تحديث شبكة الشركات إن كانت ظاهرة (تحديث لحظي مع البيانات)
    if (window.userRole === 'master' && !window._teamCompanyId && !document.getElementById('teamCompanyStage')?.classList.contains('hidden')) {
        window.renderTeamCompanyGrid();
    }
    const allMembers = window.teamMembers || [];

    const searchTerm = (document.getElementById('leaderSidebarSearch')?.value || '').trim().toLowerCase();
    let leaders = allLeaders;
    if (searchTerm) {
        leaders = leaders.filter(l => (l.ownerName || '').toLowerCase().includes(searchTerm));
    }
        if (leaders.length === 0) {
        list.innerHTML = `<div class="tm-none">لا يوجد قادة</div>`;
        return;
    }
    list.innerHTML = leaders.map(l => {
        const count = allMembers.filter(m => m.parentKey === l.id).length;
        const max = parseInt(l.maxMembers || 5);
        const pct = max > 0 ? Math.min(100, Math.round((count / max) * 100)) : 0;
        const barColor = pct >= 100 ? '#f43f5e' : pct >= 70 ? '#f59e0b' : '#10b981';
        const active = window.currentViewingLeader === l.id;
        const initial = (l.ownerName || '؟').trim().charAt(0).toUpperCase();
        return `
        <button type="button" onclick="window.selectLeaderInSidebar('${l.id}')" class="tm-lead ${active ? 'is-active' : ''}">
            <span class="tm-lead-av" style="--c:${barColor};--c-soft:${barColor}26">${initial}</span>
            <span class="tm-lead-tx">
                <span class="tm-lead-name">${esc(l.ownerName)}</span>
                <span class="tm-bar"><i style="width:${pct}%;background:${barColor}"></i></span>
            </span>
            <span class="tm-lead-n">${count}/${max}</span>
        </button>`;
    }).join('');
};

// اختيار قائد من الشريط الجانبي
window.selectLeaderInSidebar = (leaderId) => {
    window.currentViewingLeader = leaderId;
    const leader = (window._teamScopeLeaders || window.subscribers || []).find(s => s.id === leaderId);
    const headerTitle = document.getElementById('teamWinTitle');
    if (headerTitle && leader) {
                headerTitle.innerHTML = `إدارة الفريق <span class="tm-crumb">‹ ${window._teamCompanyName ? esc(window._teamCompanyName) + ' ‹ ' : ''}${esc(leader.ownerName)}</span>`;
    }
    document.getElementById('teamDetailEmptyState')?.classList.add('hidden');
    document.getElementById('teamDetailEmptyState')?.classList.remove('flex');
    document.getElementById('teamDetailContent')?.classList.remove('hidden');
    document.getElementById('teamDetailContent')?.classList.add('flex');
    window.renderLeaderSidebar();
    window.renderTeamTable();
};

// حساب مؤشرات القياس التنفيذية الإجمالية (كل القادة)
window.renderTeamExecStats = () => {
    const leaders = (window._teamScopeLeaders || window.subscribers || []).filter(l => l.isLeader !== false);
    const members = window.teamMembers || [];
    const leaderIds = new Set(leaders.map(l => l.id));
    const totalLeaders = leaders.length;
    const totalMembers = members.length;
    const orphanMembers = members.filter(m => !leaderIds.has(m.parentKey));

    let occSum = 0, fullCount = 0, emptyCount = 0;
    leaders.forEach(l => {
        const count = members.filter(m => m.parentKey === l.id).length;
        const max = parseInt(l.maxMembers || 5);
        const pct = max > 0 ? (count / max) * 100 : 0;
        occSum += pct;
        if (max > 0 && count >= max) fullCount++;
        if (max > 0 && count <= max * 0.2) emptyCount++;
    });
    const avgOcc = totalLeaders > 0 ? Math.round(occSum / totalLeaders) : 0;

    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    set('exec_stat_leaders', totalLeaders);
    set('exec_stat_members', totalMembers);
    set('exec_stat_occupancy', avgOcc + '%');
    set('exec_stat_full', fullCount);
    set('exec_stat_empty', emptyCount);

    window._orphanMembersCache = orphanMembers;
    set('exec_orphan_count', orphanMembers.length);
    const badge = document.getElementById('exec_orphan_badge');
    if (badge) {
        if (orphanMembers.length > 0) badge.classList.remove('hidden');
        else badge.classList.add('hidden');
    }

    // تحديث قائمة نافذة التنظيف تلقائيًا إذا كانت مفتوحة
    const cleanupModal = document.getElementById('orphanCleanupModal');
    if (cleanupModal && !cleanupModal.classList.contains('hidden')) {
        window.renderOrphanCleanupList();
    }
};

// فتح/إغلاق نافذة تنظيف الأعضاء المعلّقين
window.openOrphanCleanupModal = () => {
    window.renderOrphanCleanupList();
    const modal = document.getElementById('orphanCleanupModal');
    if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
};

window.closeOrphanCleanupModal = () => {
    const modal = document.getElementById('orphanCleanupModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
};

window.renderOrphanCleanupList = () => {
    const list = document.getElementById('orphanCleanupList');
    if (!list) return;
    const orphans = window._orphanMembersCache || [];
    const selectAll = document.getElementById('orphanSelectAll');
    if (selectAll) selectAll.checked = false;
        if (orphans.length === 0) {
        list.innerHTML = `<div class="tm-none">لا يوجد أعضاء معلّقون حاليًا 🎉</div>`;
        return;
    }
    list.innerHTML = orphans.map(m => `
        <div class="m-orph">
            <input type="checkbox" class="orphanCheckbox m-cb" value="${m.id}">
            <div class="m-orph-tx">
                <b>${esc(m.memberName || '—')}</b>
                <small>${m.teamKey || m.id} — قائد مفقود: ${m.parentKey || '—'}</small>
            </div>
            <button type="button" class="m-orph-del" title="حذف" onclick="window.deleteEntry('member','${m.id}')">🗑️</button>
        </div>
    `).join('');
};

window.toggleAllOrphans = (checked) => {
    document.querySelectorAll('.orphanCheckbox').forEach(cb => cb.checked = checked);
};

window.deleteSelectedOrphans = () => {
    const ids = Array.from(document.querySelectorAll('.orphanCheckbox:checked')).map(cb => cb.value);
    if (ids.length === 0) return window.showNotif('حدد عضوًا واحدًا على الأقل', 'error');
    window.showConfirm(
        "حذف نهائي جماعي ⚠️",
        `سيتم حذف ${ids.length} عضو معلّق نهائيًا من قاعدة البيانات. هذه العملية لا يمكن التراجع عنها. هل أنت متأكد؟`,
        async () => {
            try {
                for (const id of ids) {
                    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', id));
                }
                window.showNotif(`✅ تم حذف ${ids.length} عضو معلّق`, 'success');
            } catch (e) {
                window.showNotif('فشل حذف بعض السجلات، تحقق من الصلاحيات', 'error');
            }
        }
    );
};


window.filterTeamSearch = () => { window.renderTeamTable(); };

window.refreshTeamData = () => {
    if (window.userRole === 'master') {
        window.populateLeaderFilter();
        window.renderTeamExecStats();
    }
    window.renderTeamTable();
    window.showNotif('✅ تم تحديث قائمة الفريق', 'success');
};

window.renderTeamTable = () => {
    const gridBody = document.getElementById('teamGridBody');
    if (!gridBody) return;

    // التحديث السيادي: تحديد القائد المستهدف (سواء كنت مديراً أو قائداً)
    const targetLeader = (window.userRole === 'master' || (window.isCompanyOwner === true && window.currentViewingLeader)) ? window.currentViewingLeader : window.activeKey;

    // فلترة الأعضاء التابعين لهذا القائد فقط
    let currentTeam = window.teamMembers.filter(m => m.parentKey === targetLeader);

    // تحديث الإحصائيات (يعمل حتى لو الفريق فارغ) — قبل فلترة البحث
    const targetSub = (window._teamScopeLeaders || window.subscribers || []).find(s => s.id === targetLeader);
    let maxM = parseInt(targetSub?.maxMembers || 0);
    if (!targetSub && targetLeader) {
        // القائد العادي: قائمة القادة غير محمّلة عنده، فنقرأ حصته من مستنده مرة واحدة ونحتفظ بها
        const cached = (window._capCache || {})[targetLeader];
        if (cached !== undefined) maxM = cached;
        else if (!window._capLoading) {
            window._capLoading = true;
            getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', targetLeader))
                .then(s => { window._capCache = window._capCache || {}; window._capCache[targetLeader] = s.exists() ? (parseInt(s.data().maxMembers) || 0) : 0; })
                .catch(() => { window._capCache = window._capCache || {}; window._capCache[targetLeader] = 0; })
                .finally(() => { window._capLoading = false; window.renderTeamTable(); });
        }
    }
    const total = currentTeam.length;
    const totalEl = document.getElementById('team_stat_total');
    const activeEl = document.getElementById('team_stat_active');
    const capacityEl = document.getElementById('team_stat_capacity');
    if (totalEl) totalEl.textContent = total;
    if (activeEl) activeEl.textContent = total;
    if (capacityEl) capacityEl.textContent = Math.max(0, maxM - total);
    const countBadge = document.getElementById('teamMembersCount');
    if (countBadge) countBadge.textContent = total + ' عضو';

    // البحث
    const searchTerm = (document.getElementById('teamSearchInput')?.value || '').trim().toLowerCase();
    if (searchTerm) {
        currentTeam = currentTeam.filter(m =>
            (m.memberName || '').toLowerCase().includes(searchTerm) ||
            (m.teamKey || '').toLowerCase().includes(searchTerm) ||
            (m.id || '').toLowerCase().includes(searchTerm)
        );
    }

    // الفرز
    const sortMode = document.getElementById('teamSortSelect')?.value || 'newest';
    currentTeam = [...currentTeam].sort((a, b) => {
        if (sortMode === 'name') return (a.memberName || '').localeCompare(b.memberName || '', 'ar');
        return (b.createdAt || 0) - (a.createdAt || 0);
    });

    if (currentTeam.length === 0) {
        const emptyMsg = (window.userRole === 'master' && !targetLeader)
            ? '👈 اختر قائداً من القائمة أعلاه لعرض أعضاء فريقه'
            : 'لا يوجد أعضاء مطابقين';
        gridBody.innerHTML = `<div class="col-span-full p-10 text-center opacity-40 italic">${emptyMsg}</div>`;
        return;
    }

        gridBody.className = 'tm-grid';

    gridBody.innerHTML = currentTeam.map((member, idx) => {
        const docId = member.id;
        const initial = String(member.memberName || '؟').trim().charAt(0).toUpperCase();
        return `
        <div class="tm-card" onclick="window.openMemberDetail('${docId}')">
            <div class="tm-card-av">${esc(initial)}</div>
            <div class="tm-card-tx">
                <p class="tm-card-name">${esc(member.memberName)}</p>
                <span class="tm-card-tag">👤 عضو فريق</span>
            </div>
            <span class="tm-card-no">#${idx + 1}</span>
        </div>`;
    }).join('');
};

// صلاحيات عضو بعينه: تقييد فقط (لا منح أكثر مما تسمح به باقة قائده)
window.openMemberPerms = async (docId) => {
    if (window.userRole !== 'master' && window.userRole !== 'leader') return;
    const m = (window.teamMembers || []).find(x => x.id === docId);
    if (!m) return;
    let leaderDoc = {};
    try { const ls = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', m.parentKey)); if (ls.exists()) leaderDoc = ls.data(); } catch (e) {}
    const allowed = window.SIDE_FEATURES.filter(k => window.featChecked(leaderDoc.features, k) && window.featChecked(leaderDoc.memberFeatures, k));
    const own = m.features || {};
    document.getElementById('memberPerms_name').textContent = m.memberName || '—';
        document.getElementById('memberPerms_box').innerHTML = allowed.length ? allowed.map(k => `<label class="m-fc"><input type="checkbox" class="mpFeat" data-k="${k}" ${own[k] === false ? '' : 'checked'}><span class="m-fc-b"><span class="m-fc-i">${window.FEATURE_ICONS[k] || '⚙️'}</span><span class="m-fc-l">${window.FEATURE_LABELS[k] || k}</span><span class="m-sw"></span></span></label>`).join('') : '<p class="m-empty">لا توجد مزايا متاحة لأعضاء هذا القائد لتقييدها.</p>';
    document.getElementById('memberPerms_save').onclick = () => window.saveMemberPerms(docId);
    const modal = document.getElementById('memberPermsModal');
    modal.classList.remove('hidden'); modal.classList.add('flex');
};
window.closeMemberPerms = () => {
    const modal = document.getElementById('memberPermsModal');
    modal.classList.add('hidden'); modal.classList.remove('flex');
};
window.saveMemberPerms = async (docId) => {
    const restricted = {};
    document.querySelectorAll('#memberPerms_box .mpFeat').forEach(cb => { if (!cb.checked) restricted[cb.dataset.k] = false; });
    try {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', docId), { features: restricted });
        window.logActivity('member_perms', 'تعديل صلاحيات عضو');
        window.showNotif('✅ تم حفظ صلاحيات العضو', 'success');
        window.closeMemberPerms();
    } catch (e) { window.showNotif('❌ فشل حفظ الصلاحيات', 'error'); }
};

window.openMemberDetail = (docId) => {
    const m = (window.teamMembers || []).find(x => x.id === docId);
    if (!m) return;
    document.getElementById('memberDetail_name').textContent = m.memberName || '—';
    const avatarInitialEl = document.getElementById('memberDetail_avatarInitial');
    if (avatarInitialEl) avatarInitialEl.textContent = (m.memberName || '؟').trim().charAt(0).toUpperCase();
    const keyEl = document.getElementById('memberDetail_key');
    keyEl.innerHTML = m.isEncrypted ? `<span class="text-emerald-400">🔒 ${m.teamKey}</span>` : (m.teamKey || docId);

    const leader = (window.subscribers || []).find(s => s.id === m.parentKey) || (window._teamScopeLeaders || []).find(s => s.id === m.parentKey);
    document.getElementById('memberDetail_leader').textContent = leader?.ownerName || (m.parentKey === window.activeKey ? window.myLeaderName : '') || '—';

    const dateEl = document.getElementById('memberDetail_date');
    dateEl.textContent = m.createdAt ? new Date(m.createdAt).toLocaleDateString('ar-EG') : 'غير محدد';

    document.getElementById('memberDetail_btnReveal').onclick = () => window.revealKey('member', docId);
    document.getElementById('memberDetail_btnChangeKey').onclick = () => window.changeUserKey('member', docId);
    document.getElementById('memberDetail_btnEdit').onclick = () => { window._mdRemember(docId); window.closeMemberDetailModal(); window.startEditMember(docId); };
    document.getElementById('memberDetail_btnReset').onclick = () => window.resetDevice('member', docId);
    document.getElementById('memberDetail_btnPerms').onclick = () => window.openMemberPerms(docId);
    document.getElementById('memberDetail_btnDelete').onclick = () => { window._mdRemember(docId); window.closeMemberDetailModal(); window.deleteEntry('member', docId); };

    const modal = document.getElementById('memberDetailModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.closeMemberDetailModal = () => {
    const modal = document.getElementById('memberDetailModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};




// إضافة عضو جديد للسحابة
window.addNewMember = async () => {
    const name = document.getElementById('new_mn').value.trim();
    const key = document.getElementById('new_mk').value.trim();
    
    if(!name || !key) return window.showNotif("أكمل بيانات العضو أولاً", "error");
    
    // التحديث السيادي: تحديد القائد المسؤول لربط العضو به
    const pKey = (window.userRole === 'master' || (window.isCompanyOwner === true && window.currentViewingLeader && (window._teamScopeLeaders || []).some(l => l.id === window.currentViewingLeader))) ? window.currentViewingLeader : window.activeKey;
    if(!pKey) return window.showNotif("خطأ: لم يتم تحديد القائد المسؤول", "error");

    try {
        const subRef = doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', pKey);
        const subSnap = await getDoc(subRef);
        if (subSnap.exists()) {
            const subData = subSnap.data();
            if (!subData.isPaid) return window.showNotif("اشتراك القائد غير مفعل", "error");
            if (subData.isLeader === false) return window.showNotif("⛔ اختر القائد من القائمة أولاً — الأعضاء يُضافون تحت القادة وليس تحت حساب الشركة", "error");
            const currentMyTeamCount = window.teamMembers.filter(m => m.parentKey === pKey).length;
            const isExistingMember = window.teamMembers.some(m => m.id === key);
    const maxAllowed = window.isTrial ? 2 : (subData.maxMembers ?? 5);
        if (!isExistingMember && currentMyTeamCount >= maxAllowed) {
            if (window.isTrial) {
                window.showNotif("⛔ التجربة المجانية تسمح بـ 2 أعضاء فقط — اشترك للحصول على المزيد", "error");
                setTimeout(() => window.showSubscriptionDetails(), 2000);
            } else {
                if (window.isCompanyOwner === true) {
                    window.showNotif(`⛔ وصل هذا القائد لسقفه (${maxAllowed} أعضاء). ارفع حصته من «إدارة القادة» إن توفرت حصة في الشركة، وإلا تواصل مع الإدارة لزيادة السقف`, "error");
                } else if (window.userRole === 'leader') {
                    window.showNotif(`⛔ وصلت للحد الأقصى (${maxAllowed} أعضاء) — تواصل مع مسؤول شركتك لزيادة حصتك`, "error");
                } else {
                    window.showNotif(`وصلت للحد الأقصى للمشتركين (${maxAllowed})`, "error");
                }
            }
            return;
        }


        }

                const _nsId = subSnap.exists() ? (subSnap.data().nsId || '') : '';
        if (!_nsId) return window.showNotif("⛔ حساب هذا القائد غير مرتبط برمز شركة، أعد إنشاءه من الإدارة", "error");
        const hashedKey = await window.nsDocId(_nsId, key);
        const maskedKey = key.substring(0, 4) + "***" + key.slice(-2);

        const ref = doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', hashedKey);
        if ((await getDoc(ref)).exists() || (await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'team_keys', key))).exists()) {
            return window.showNotif("⛔ هذا الكود غير متاح، اختر كوداً مختلفاً", "error");
        }
        await setDoc(ref, {
            memberName: name,
                        teamKey: maskedKey,
            nsId: _nsId,
            secretKey: key, 
            isEncrypted: true,
            parentKey: pKey,
            createdAt: Date.now()
        }, { merge: true });
        


window.showNotif(`تم اعتماد العضو ${name} بنجاح`, "success");
        window.showKeyAlert(`✅ تم إنشاء كود العضو: ${name}`, key);


        document.getElementById('new_mn').value = '';
        document.getElementById('new_mk').value = '';

        const addBtn = document.getElementById('addMemBtn');
        const updateBtn = document.getElementById('updateMemBtn');
        if (addBtn) addBtn.classList.remove('hidden');
        if (updateBtn) updateBtn.classList.add('hidden');

        window.closeMemberFormModal();

    } catch (e) {
        window.showNotif("فشل في حفظ البيانات سحابياً", "error");
    }
};

window.openAddMemberModal = () => {
    if (window.featDenied('memberAdd')) return;
    window._editingMemberId = null;
    document.getElementById('new_mn').value = '';
    document.getElementById('new_mk').value = '';

    const titleEl = document.getElementById('memberFormModalTitle');
    if (titleEl) titleEl.textContent = '➕ إضافة عضو جديد';
    document.getElementById('addMemBtn')?.classList.remove('hidden');
    document.getElementById('updateMemBtn')?.classList.add('hidden');

    const modal = document.getElementById('memberFormModal');
    if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
};



window.closeMemberFormModal = () => {
    const modal = document.getElementById('memberFormModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
    window._editingMemberId = null;
    if (window.mdRestore) window.mdRestore(350);   // تعديل أو إلغاء: نرجع لنافذة العضو
};



// --- الحالة العالمية للمنظومة (المجمدة) ---
window.userRole = 'member'; 
window.activeKey = "";      
window.activeSubKey = localStorage.getItem('erg_sub_key') || ""; 
window.activeParentKey = ""; 

window.appData = []; 
window.subscribers = []; 
window.teamMembers = []; 
window.allReports = []; 
window.guideData = {}; 

window.leakSize = 'small'; 
window.searchMode = 'un';
window.activeMaterial = null; 
window.map = null;

// --- نظام حماية بصمة الجهاز ---
const getDeviceId = () => {
    let id = localStorage.getItem('fortress_device_signature');
    if(!id) { id = 'DEV-' + crypto.randomUUID(); localStorage.setItem('fortress_device_signature', id); }
    return id;
};
window.getDeviceId = getDeviceId;





// --- نظام التنبيهات السيادي ---
window._notifHistory = window._notifHistory || [];

window.showNotif = (t, type) => {
    // تسجيل بسجل مركز الإشعارات
    window._notifHistory.unshift({ text: t, type: type || 'info', time: Date.now() });
    if (window._notifHistory.length > 20) window._notifHistory.length = 20;
    const badge = document.getElementById('notifBellBadge');
    if (badge) {
        badge.textContent = window._notifHistory.length > 9 ? '9+' : window._notifHistory.length;
        badge.classList.remove('hidden');
    }
    if (document.getElementById('notifCenterPanel')?.classList.contains('active')) {
        window.renderNotifCenter?.();
    }

    const el = document.getElementById('notif');
    if (!el) return;

    const icons = { success: '✅', error: '❌', info: 'ℹ️' };
    const colors = {
        success: 'bg-emerald-600 border-emerald-400/50',
        error:   'bg-rose-600 border-rose-400/50',
        info:    'bg-blue-600 border-blue-400/50'
    };

    el.innerHTML = `
        <span class="text-xl flex-shrink-0">${icons[type] || '⚠️'}</span>
        <span class="flex-1 text-right">${esc(t)}</span>
        <button onclick="document.getElementById('notif').style.display='none'" 
                class="flex-shrink-0 opacity-40 hover:opacity-100 text-lg leading-none transition-opacity">✕</button>
    `;

    el.className = `fixed bottom-10 left-1/2 -translate-x-1/2 flex items-center gap-4 
                    px-6 py-3 rounded-2xl text-sm font-black shadow-2xl z-[300000] 
                    border text-white transition-all duration-500 
                    ${colors[type] || 'bg-slate-700 border-slate-500/50'}`;

    el.style.cssText = `
        min-width: 260px; 
        max-width: 85vw; 
        opacity: 1;
        display: flex;
        transform: translateX(-50%) translateY(0px);
    `;

    clearTimeout(window._notifTimer);
    window._notifTimer = setTimeout(() => {
        el.style.opacity = '0';
        el.style.transform = 'translateX(-50%) translateY(20px)';
        setTimeout(() => { el.style.display = 'none'; el.style.opacity = '1'; el.style.transform = 'translateX(-50%) translateY(0px)'; }, 500);
    }, 3000);
};

export { getDeviceId };
