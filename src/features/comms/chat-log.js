// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, onSnapshot, doc, updateDoc, query, addDoc, getDocs } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';
import { auth } from '../../core/firebase-init.js';

// ===== المحادثة الداخلية =====
window.openChat = () => {
    if (!window.featOn('internalChat')) return;
    const win = document.getElementById('winChat');
    if (win) {
        win.classList.remove('hidden');
        win.classList.add('flex');
        win.style.display = 'flex';
    }

    // إظهار شريط التحكم للمدير فقط
    const masterControls = document.getElementById('masterChatControls');
    if (masterControls) {
        if (window.userRole === 'master') {
            masterControls.classList.remove('hidden');
            window.populateChatLeaders();
        } else {
            masterControls.classList.add('hidden');
        }
    }

    if (window.userRole === 'leader') {
        // للقائد: أظهر تبويبين — قناة المدير + قناة الفريق
        window.openLeaderChat('broadcast'); // افتراحياً يبدأ بقناة المدير
    } else {
        const chatTitle = document.getElementById('chatRoomTitle');
        if (chatTitle) chatTitle.textContent = window.userRole === 'master'
            ? '📢 القناة العامة — جميع القادة'
            : '💬 قناة القائد';
        window.loadChatMessages();
    }
};

// فتح قناة محددة للقائد
window.openLeaderChat = (type) => {
// إظهار التبويبين للقائد فقط
    const tabs = document.getElementById('leaderChatTabs');
    if (tabs) tabs.classList.replace('hidden', 'flex');    
    const chatTitle = document.getElementById('chatRoomTitle');

    // تحديث التبويبات
    const tabBroadcast = document.getElementById('leaderChatTabBroadcast');
    const tabTeam = document.getElementById('leaderChatTabTeam');
    if (tabBroadcast && tabTeam) {
        if (type === 'broadcast') {
            tabBroadcast.style.background = 'rgba(16,185,129,0.2)';
            tabBroadcast.style.color = '#10b981';
            tabTeam.style.background = 'transparent';
            tabTeam.style.color = '#6b7280';
        } else {
            tabTeam.style.background = 'rgba(99,102,241,0.2)';
            tabTeam.style.color = '#818cf8';
            tabBroadcast.style.background = 'transparent';
            tabBroadcast.style.color = '#6b7280';
        }
    }

    if (type === 'broadcast') {
        if (chatTitle) chatTitle.textContent = '📢 رسائل الدعم والصيانة - الإدارة';
        window.loadChatMessages('MASTER_BROADCAST');
        // مسح شارة الإشعار
        window.savePref('chat_seen_MASTER_BROADCAST', Date.now());
        const badge = document.getElementById('chatUnreadBadge');
        if (badge) badge.classList.add('hidden');
        const chatBadge = document.getElementById('chatBadge');
        if (chatBadge) chatBadge.classList.add('hidden');
    } else {
        if (chatTitle) chatTitle.textContent = '👥 قناة فريقي';
        window.loadChatMessages(window.activeSubKey);
    }
};


window.closeChat = () => {
    const win = document.getElementById('winChat');
    if (win) {
        win.classList.add('hidden');
        win.classList.remove('flex');
        win.style.display = 'none';
    }
    if (window._chatListener) { window._chatListener(); window._chatListener = null; }
};

window.loadChatMessages = (roomKey = null) => {
    const container = document.getElementById('chatMessages');
    if (!container) return;

    // تحديد غرفة المحادثة
    let chatKey;
    if (window.userRole === 'master') {
        chatKey = 'MASTER_BROADCAST'; // قناة المدير العامة
    } else if (window.userRole === 'leader') {
        chatKey = roomKey || window.activeSubKey; // قناة القائد مع فريقه
    } else if (window.userRole === 'member') {
        chatKey = window.activeParentKey; // القائد الخاص بالعضو
    } else {
        return;
    }
    if (!chatKey) return;
    window._activeChatKey = chatKey;

    if (window._chatListener) window._chatListener();
    let lastSeenTimestamp = parseInt(localStorage.getItem(`chat_seen_${chatKey}`) || '0');

    window._chatListener = onSnapshot(
        query(collection(db, 'artifacts', appId, 'public', 'data', 'chats', chatKey, 'messages')),
        (snap) => {
            const msgs = snap.docs.map(d => d.data()).sort((a, b) => a.timestamp - b.timestamp);
            const myId = window.activeSubKey || window.activeParentKey;
            const chatWin = document.getElementById('winChat');
            const isOpen = chatWin && !chatWin.classList.contains('hidden');

            // حساب الرسائل غير المقروءة
            const unread = msgs.filter(m => m.timestamp > lastSeenTimestamp && m.senderId !== myId);
            if (unread.length > 0 && !isOpen) {
                // تحديث شارة الإشعار
                const badge = document.getElementById('chatUnreadBadge');
                if (badge) { badge.textContent = unread.length; badge.classList.remove('hidden'); }
                // صوت تنبيه خفيف
                try {
                    const ctx = new AudioContext();
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.connect(gain); gain.connect(ctx.destination);
                    osc.frequency.setValueAtTime(520, ctx.currentTime);
                    gain.gain.setValueAtTime(0.1, ctx.currentTime);
                    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
                    osc.start(); osc.stop(ctx.currentTime + 0.3);
                } catch(e) {}
            }
            if (isOpen) {
                // تحديث وقت القراءة
                lastSeenTimestamp = Date.now();
                window.savePref(`chat_seen_${chatKey}`, lastSeenTimestamp);
                const badge = document.getElementById('chatUnreadBadge');
                if (badge) badge.classList.add('hidden');
            }

            container.innerHTML = msgs.map(m => {
                const isMe = m.senderId === myId;
                const isNew = m.timestamp > lastSeenTimestamp && !isMe;
                return `
                <div class="flex ${isMe ? 'justify-start' : 'justify-end'} items-end gap-2">
                    <div class="${isMe ? 'chat-bubble-in' : 'chat-bubble-out'} ${isNew ? 'ring-1 ring-emerald-500/40' : ''}">
                        <p class="text-[10px] font-black ${isMe ? 'text-blue-400' : 'text-emerald-400'} mb-1">${esc(m.senderName||'مجهول')}</p>
                        <p class="font-bold">${esc(m.text)}</p>
                        <p class="chat-time text-left">${new Date(m.timestamp).toLocaleTimeString('ar-SA',{hour:'2-digit',minute:'2-digit'})}</p>
                    </div>
                </div>`;
            }).join('');
            container.scrollTop = container.scrollHeight;
        }
    );
};



window.listenMasterBroadcast = () => {
    if (window.userRole !== 'leader') return;
    window._masterChatListener && window._masterChatListener();
    window._masterChatListener = onSnapshot(
        query(collection(db, 'artifacts', appId, 'public', 'data', 'chats', 'MASTER_BROADCAST', 'messages')),
        (snap) => {
            const msgs = snap.docs.map(d => d.data());
            const lastSeen = parseInt(localStorage.getItem('chat_seen_MASTER_BROADCAST') || '0');
            const unread = msgs.filter(m => m.timestamp > lastSeen && m.senderId !== window.activeSubKey);
            if (unread.length > 0) {
                const badge = document.getElementById('chatBadge');
                if (badge) { badge.textContent = unread.length; badge.classList.remove('hidden'); }
                const chatUnread = document.getElementById('chatUnreadBadge');
                if (chatUnread) { chatUnread.textContent = unread.length; chatUnread.classList.remove('hidden'); }
            }
        }
    );
};

window.sendChatMessage = async () => {
    const input = document.getElementById('chatInput');
    const text = input?.value.trim();
    if (!text) return;
    const chatKey = window._activeChatKey;
    if (!chatKey) return;
    try {
        input.value = '';
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'chats', chatKey, 'messages'), {
            text,
            senderId: window.userRole === 'master' ? 'MASTER' : (window.activeSubKey || window.activeParentKey || 'unknown'),
            senderName: window.userRole === 'master' ? '🛡️ الدعم والصيانة - الإدارة' : (window.myLeaderName || window.myMemberName || 'مستخدم'),
            senderRole: window.userRole,
            timestamp: Date.now()
        });
    } catch(e) { console.warn('Chat error:', e); }
};

// ===== سجل العمليات =====
window.logActivity = async (action, details) => {
    if (!auth.currentUser) return;
    try {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'activity_log'), {
            action: action,
            details: details,
            role: window.userRole || 'unknown',
            timestamp: Date.now()
        });
    } catch(e) { console.warn('Log failed:', e); }
};

window.loadActivityLog = async () => {
    if (window.userRole !== 'master') return;
    const container = document.getElementById('activityLogCont');
    if (!container) return;
    container.innerHTML = `<div class="text-center text-slate-500 py-6 animate-pulse font-black">جاري التحميل...</div>`;
    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'activity_log'));
        const logs = snap.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .sort((a, b) => b.timestamp - a.timestamp)
            .slice(0, 50);
        if (logs.length === 0) {
            container.innerHTML = `<p class="text-slate-500 text-center italic py-6 font-black">لا توجد عمليات مسجلة بعد</p>`;
            return;
        }
        const icons = { login:'🔐', approve:'✅', reject:'❌', add_sub:'➕', delete:'🗑️', edit:'✏️' };
        container.innerHTML = logs.map(log => `
            <div class="flex items-center gap-4 p-4 bg-white/5 rounded-2xl border border-white/5 hover:bg-white/10 transition-all">
                <div class="w-10 h-10 bg-black/40 rounded-xl flex items-center justify-center flex-shrink-0 text-xl">
                    ${icons[log.action] || '📋'}
                </div>
                <div class="flex-1 text-right">
                    <p class="text-white font-black text-sm">${esc(log.details || log.action)}</p>
                    <p class="text-slate-500 text-xs font-bold mt-0.5">${new Date(log.timestamp).toLocaleString('ar-SA')}</p>
                </div>
                <span class="text-[10px] font-black px-2 py-1 rounded-full ${log.role === 'master' ? 'bg-amber-500/20 text-amber-400' : 'bg-emerald-500/20 text-emerald-400'}">
                    ${log.role === 'master' ? 'مدير' : 'قائد'}
                </span>
            </div>
        `).join('');
    } catch(e) {
        container.innerHTML = `<p class="text-rose-400 text-center font-black py-6">فشل في تحميل السجل</p>`;
    }
};


// سجل العمليات الأمنية (لقسم أمان النظام) — يعرض العمليات الحساسة فقط
window.loadSecurityLog = async () => {
    const container = document.getElementById('securityLogCont');
    if (!container) return;
    container.innerHTML = `<div class="text-center text-slate-500 py-6 animate-pulse font-black">جاري التحميل...</div>`;
    try {
        const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'activity_log'));
        const securityActions = ['master_key_change', 'totp_regen', 'erg_full_wipe', 'erg_upload', 'guides_upload', 'rules_update', 'login'];

        const logs = snap.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .filter(l => securityActions.includes(l.action))
            .sort((a, b) => b.timestamp - a.timestamp)
            .slice(0, 30);

        if (logs.length === 0) {
            container.innerHTML = `<p class="text-slate-500 text-center italic py-6 font-black">لا توجد عمليات أمنية مسجلة بعد</p>`;
            return;
        }

        const icons = {
            master_key_change: '🛡️', totp_regen: '🔑', erg_full_wipe: '🗑️',
            erg_upload: '📥', guides_upload: '📚', rules_update: '⚙️', login: '🔐'
        };

        container.innerHTML = logs.map(log => `
            <div class="flex items-center gap-4 p-4 bg-white/5 rounded-2xl border border-white/5 hover:bg-white/10 transition-all">
                <div class="w-10 h-10 bg-black/40 rounded-xl flex items-center justify-center flex-shrink-0 text-xl">
                    ${icons[log.action] || '📋'}
                </div>
                <div class="flex-1 text-right">
                    <p class="text-white font-black text-sm">${esc(log.details || log.action)}</p>
                    <p class="text-slate-500 text-xs font-bold mt-0.5">${new Date(log.timestamp).toLocaleString('ar-SA')}</p>
                </div>
                <span class="text-[10px] font-black px-2 py-1 rounded-full ${log.role === 'master' ? 'bg-amber-500/20 text-amber-400' : 'bg-emerald-500/20 text-emerald-400'}">
                    ${log.role === 'master' ? 'مدير' : 'قائد'}
                </span>
            </div>
        `).join('');
    } catch(e) {
        container.innerHTML = `<p class="text-rose-400 text-center font-black py-6">فشل في تحميل السجل</p>`;
    }
};

window.rejectRequest = async (reqId) => {
    window.showConfirm(
        "رفض الطلب",
        "هل تريد رفض هذا الطلب نهائياً؟",
        async () => {
            try {
                await updateDoc(
                    doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', reqId),
                    { status: 'Rejected', rejectedAt: Date.now() }
                );
                window.logActivity('reject', `تم رفض الطلب: ${reqId}`);
                window.showNotif("تم رفع الطلب", "info");
                window.loadPendingRequests();

            } catch(e) {
                window.showNotif("فشل في الرفض", "error");
            }
        }
    );

};
