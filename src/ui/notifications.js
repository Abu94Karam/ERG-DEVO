// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).

// ===== مركز الإشعارات =====
window.renderNotifCenter = () => {
    const list = document.getElementById('notifCenterList');
    if (!list) return;
    if (window._notifHistory.length === 0) {
        list.innerHTML = `<div class="empty-state-box"><span class="es-icon">🔕</span><p class="es-text">لا توجد إشعارات</p></div>`;
        return;
    }
    const icons = { success: '✅', error: '❌', info: 'ℹ️' };
    list.innerHTML = window._notifHistory.map(n => `
        <div class="notif-item">
            <span>${icons[n.type] || '⚠️'} ${esc(n.text)}</span>
            <div class="notif-time">${new Date(n.time).toLocaleTimeString('ar-SA', {hour:'2-digit', minute:'2-digit'})}</div>
        </div>
    `).join('');
};

window.toggleNotifCenter = () => {
    if (window.featDenied('notifCenter')) return;
    const panel = document.getElementById('notifCenterPanel');
    if (!panel) return;
    const willOpen = !panel.classList.contains('active');
    panel.classList.toggle('active');
    if (willOpen) {
        window.renderNotifCenter();
        document.getElementById('notifBellBadge')?.classList.add('hidden');
    }
};

window.clearNotifCenter = () => {
    window._notifHistory = [];
    window.renderNotifCenter();
    document.getElementById('notifBellBadge')?.classList.add('hidden');
};

// ===== الجولة التعريفية للمستخدم الجديد =====
window.ERG_ONBOARD_STEPS = {
    master: [
        {icon:'🖥️', title:'سطح المكتب الرئيسي', desc:'من هنا توصل لكل شاشات النظام: الفرق، التقارير، المالية، الخريطة، والأرشيف.'},
        {icon:'👥', title:'إدارة الفرق', desc:'أضف قادة ميدانيين وتابع أعضاء كل فريق وحالتهم من شاشة إدارة الفرق.'},
        {icon:'💰', title:'الاشتراكات والمالية', desc:'راقب الاشتراكات، الباقات، وطلبات التجديد من شاشة المالية.'},
        {icon:'📊', title:'لوحة الإحصاء', desc:'نظرة شاملة على أداء النظام والبلاغات والفرق النشطة لحظيًا.'}
    ],
    leader: [
        {icon:'🎖️', title:'أهلاً بك أيها القائد', desc:'من سطح المكتب تقدر تدير فريقك وتتابع بلاغاتهم بكل سهولة.'},
        {icon:'👥', title:'فريقك', desc:'أضف أعضاء جدد وتابع حالتهم وموقعهم مباشرة.'},
        {icon:'📍', title:'الرادار الميداني', desc:'راقب مواقع أعضاء فريقك لحظيًا على الخريطة.'},
        {icon:'🚨', title:'البلاغات الطارئة', desc:'استقبل وتابع بلاغات أعضاء فريقك أولًا بأول.'}
    ],
    member: [
        {icon:'👤', title:'أهلاً بك', desc:'هذي شاشتك الرئيسية للعمل الميداني ووصول سريع لكل أدواتك.'},
        {icon:'🚨', title:'البلاغ الميداني المباشر', desc:'اضغط الزر العائم لإرسال موقعك وبلاغك فوراً لقائدك المسؤول، ويستمر البث حتى توقفه.'},
        {icon:'📚', title:'المواد والدليل', desc:'راجع بيانات المواد الخطرة وخطط الإخلاء بأي وقت تحتاجه.'}
    ]
};

window.showOnboardingTour = (role) => {
    const key = `erg_onboarding_seen_${role}`;
    if (localStorage.getItem(key)) return;
    const steps = window.ERG_ONBOARD_STEPS[role] || window.ERG_ONBOARD_STEPS.member;
    let idx = 0;
    const modal = document.getElementById('onboardingTourModal');
    if (!modal) return;

    const render = () => {
        const s = steps[idx];
        document.getElementById('onboardIcon').textContent = s.icon;
        document.getElementById('onboardTitle').textContent = s.title;
        document.getElementById('onboardDesc').textContent = s.desc;
        document.getElementById('onboardStepLabel').textContent = `${idx + 1} / ${steps.length}`;
        document.getElementById('onboardPrevBtn').classList.toggle('hidden', idx === 0);
        document.getElementById('onboardNextBtn').textContent = idx === steps.length - 1 ? 'ابدأ الآن ✓' : 'التالي ←';
        document.getElementById('onboardDots').innerHTML = steps.map((_, i) => `<span class="onboard-dot ${i === idx ? 'active' : ''}"></span>`).join('');
    };

    window.onboardNext = () => {
        if (idx === steps.length - 1) { window.closeOnboardingTour(); return; }
        idx++; render();
    };
    window.onboardPrev = () => { if (idx > 0) { idx--; render(); } };
    window.closeOnboardingTour = () => {
        window.savePref(key, '1');
        modal.classList.add('hidden');
    };

    render();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

// ===== نافذة التأكيد المخصصة =====
window.showConfirm = (title, msg, onConfirm) => {
    const modal = document.getElementById('confirmModal');
    const titleEl = document.getElementById('confirmTitle');
    const msgEl = document.getElementById('confirmMsg');
    const yesBtn = document.getElementById('confirmYesBtn');

if (!modal) {
        window.showNotif(msg, "info");
        return;
    }

    titleEl.textContent = title;
    msgEl.textContent = msg;
    modal.classList.add('active');

    // إزالة أي listener قديم وإضافة الجديد
    const newBtn = yesBtn.cloneNode(true);
    yesBtn.parentNode.replaceChild(newBtn, yesBtn);
    newBtn.addEventListener('click', () => {
        window.closeConfirm();
        onConfirm();
    });
};

window.closeConfirm = () => {
    document.getElementById('confirmModal')?.classList.remove('active');
    // إذا لم تكن هناك أي نافذة مفتوحة بعد الإلغاء، أظهر سطح المكتب
    const anyOpen = [...document.querySelectorAll('.app-window')]
        .some(w => !w.classList.contains('hidden') && w.id !== 'os_desktop');
    if (!anyOpen && window.userRole && window.userRole !== 'member') {
        const desktop = document.getElementById('os_desktop');
        if (desktop) desktop.classList.remove('hidden');
    }
};
