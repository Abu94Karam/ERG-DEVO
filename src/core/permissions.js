// ES module — يعتمد على firebase-sdk.js، ويكشف ما تحتاجه الملفات الأخرى عبر window (انظر README).
import { collection, query, getDocs, where } from './firebase-sdk.js';
import { appId } from './firebase.js';

// ===== كتالوج المزايا الديناميكي — يُبنى تلقائيًا من قائمة تطبيقات سطح المكتب =====
// أي تطبيق يُستحدث مستقبلاً ويُضاف لقائمة radialSections يصبح ميزة قابلة للتفعيل تلقائيًا بلا أي تعديل إضافي
window.APP_FEATURE_KEY = { app_map: 'radar', app_cloud: 'cloud', app_dashboard: 'dashboard', app_risk: 'risk' }; // مفاتيح قديمة محفوظة للتوافق مع بيانات محفوظة سابقًا
window.FEATURE_ICONS = { radar:'📍', pdfExport:'📄', cloud:'☁️', dashboard:'📊', erg:'🧯', reps:'📋', subs:'👥', team:'🤝', finance:'💰', import:'⬆️', config:'🔐', cameo:'⚗️', voiceBrief:'🔊', locShare:'📡', fieldReport:'🚨', waShare:'💬' };

// هذه الأيقونات حصراً لمدير النظام، ولا يجوز أن تظهر ضمن مزايا أي قائد مهما كان نوع اشتراكه (يدوي أو باقة)
window.MASTER_ONLY_APPS = ['app_subs', 'app_finance', 'app_cloud', 'app_config', 'app_import'];

window.FEATURE_APPS = window.radialSections
    .filter(s => !window.MASTER_ONLY_APPS.includes(s.app))
    .map(s => ({
        app: s.app,
        key: window.APP_FEATURE_KEY[s.app] || s.app.replace(/^app_/, ''),
        label: s.label
    }));

// ===== سجل المزايا الموحَّد — أضف ميزة جديدة بسطر واحد هنا فتظهر في كل النماذج والبطاقات =====
// key: المفتاح المخزَّن | label: الاسم | icon: الأيقونة | group: المجموعة (tools/field/comms/data/admin)
// defaultOn: مفعّلة لمن لم تُحفظ له قيمة | side: زر في الشريط الجانبي | pub: تظهر في بطاقات الباقات للزائر
// (تطبيقات سطح المكتب لا تُضاف هنا: تُشتق تلقائياً من radialSections)
window.FEATURE_REGISTRY = [
    { key: 'pdfExport',   label: 'تصدير تقارير PDF',       icon: '📄', group: 'tools', defaultOn: false, side: true, pub: true },
    { key: 'voiceBrief',  label: 'الموجز الصوتي',           icon: '🔊', group: 'tools', defaultOn: true,  side: true, pub: true },
    { key: 'waShare',     label: 'مشاركة البيانات واتساب',  icon: '💬', group: 'tools', defaultOn: true,  side: true, pub: true },
    { key: 'locShare',    label: 'بث الموقع المباشر',       icon: '📡', group: 'field', defaultOn: true,  side: true, pub: true },
    { key: 'fieldReport', label: 'إرسال بلاغ ميداني',       icon: '🚨', group: 'field', defaultOn: true,  side: true, pub: true }
];
// الدفعة الثانية من المزايا. member: تُمنح للأعضاء أيضاً (وتظهر في صف «صلاحيات الأعضاء»)
window.FEATURE_REGISTRY.forEach(f => { f.member = true; });
window.FEATURE_REGISTRY.push(
    { key: 'voiceSearch',  label: 'البحث الصوتي',          icon: '🎤', group: 'tools', defaultOn: true, member: true,  pub: true  },
    { key: 'qrCode',       label: 'رمز QR للمادة',         icon: '📱', group: 'tools', defaultOn: true, member: true,  pub: false },
    { key: 'placards',     label: 'ملصقات الخطر',          icon: '🏷️', group: 'tools', defaultOn: true, member: true,  pub: true  },
    { key: 'internalChat', label: 'القناة الداخلية',       icon: '🗨️', group: 'comms', defaultOn: true, member: true,  pub: true  },
    { key: 'notifCenter',  label: 'مركز الإشعارات',        icon: '🔔', group: 'comms', defaultOn: true, member: true,  pub: false },
    { key: 'liveAlerts',   label: 'تنبيه البلاغ العاجل',   icon: '📣', group: 'comms', defaultOn: true, member: true,  pub: false },
    { key: 'riskPermit',   label: 'تصاريح العمل (تقييم مخاطر)', icon: '📋', group: 'tools', defaultOn: false, member: true,  pub: false },
    { key: 'memberAdd',    label: 'إضافة الأعضاء',         icon: '➕', group: 'admin', defaultOn: true, member: false, pub: false }
);
window.FEATURE_CATALOG = window.FEATURE_APPS.map(f => f.key).concat(window.FEATURE_REGISTRY.map(f => f.key));

window.FEATURE_LABELS = Object.fromEntries(window.FEATURE_REGISTRY.map(f => [f.key, f.label]));
window.FEATURE_REGISTRY.forEach(f => { window.FEATURE_ICONS[f.key] = f.icon; });

// ===== أزرار الشريط الجانبي الخاضعة للصلاحيات =====
window.SIDE_FEATURES = window.FEATURE_REGISTRY.filter(f => f.member).map(f => f.key);
// المفاتيح الجديدة تُعدّ مفعّلة لمن لم تُحفظ له قيمة بعد (حفاظاً على ما يعمل لديهم الآن)
window.SIDE_DEFAULT_ON = window.FEATURE_REGISTRY.filter(f => f.defaultOn).map(f => f.key);
// فحص عام لأي ميزة (يُستعمل لاحقاً عند كل نقطة استخدام): if (!window.featOn('key')) return;
window.featOn = (key) => window.sideFeatureOn(key);
// يعيد true (ويعرض رسالة) إذا كانت الميزة غير متاحة: if (window.featDenied('key')) return;
window.featDenied = (key) => {
    if (window.featOn(key)) return false;
    window.showNotif('🔒 هذه الميزة غير متاحة لحسابك. تواصل مع الإدارة.', 'error');
    return true;
};
// يخفي كل عنصر يحمل data-feat إذا كانت ميزته معطّلة
window.applyFeatureVisibility = () => {
    document.querySelectorAll('[data-feat]:not(input)').forEach(el => { el.style.display = window.featOn(el.dataset.feat) ? '' : 'none'; });
};
window.featChecked = (feats, key) => !feats ? true : (feats[key] === undefined ? window.SIDE_DEFAULT_ON.includes(key) : feats[key] === true);
// المدير دائماً، القائد/الشركة حسب باقتهم، العضو حسب باقة قائده وصلاحيات الأعضاء المحددة له
window.sideFeatureOn = (key) => {
    const r = window.userRole;
    if (r === 'master') return true;
    if (r === 'leader') return window.featChecked(window.myFeatures, key);
    if (r === 'member') return window.featChecked(window.myFeatures, key) && window.featChecked(window.myMemberFeatures, key) && !(window.myOwnFeatures && window.myOwnFeatures[key] === false);
    return false;
};
window.FEATURE_APPS.forEach(f => { window.FEATURE_LABELS[f.key] = f.label; });

window.renderRadialMenu = () => {
    const grid = document.getElementById('bentoGrid');
    if (grid) {
        grid.innerHTML = '';
        const items = window.radialSections.filter(s => {
            const btn = document.getElementById(s.app);
            return btn && getComputedStyle(btn).display !== 'none';
        });
        items.forEach((s, i) => {
            const el = document.createElement('button');
            el.type = 'button';
            el.className = 'bento-tile' + (i < 2 ? ' hero' : '');
            el.style.setProperty('--tile-color', s.color + '80');
            el.style.background = `linear-gradient(160deg, ${s.color}1c, rgba(255,255,255,0.02))`;
            el.onclick = () => { window.toggleRadialMenu(); setTimeout(() => window.openWin(s.win), 180); };
            const badgeHtml = s.badge ? `<span id="${s.badge}_radial" class="hidden absolute -top-1 -right-1 w-6 h-6 bg-rose-600 text-white text-[10px] font-black rounded-full flex items-center justify-center border-2 border-black">0</span>` : '';
            el.innerHTML = `
                <div class="bt-icon" style="position:relative; background:${s.color}22; border:1px solid ${s.color}55; box-shadow:0 0 16px ${s.color}33;">
                    <svg class="w-6 h-6" style="color:${s.color}" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">${s.icon}</svg>
                    ${badgeHtml}
                </div>
                <span class="bt-label">${s.label}</span>
            `;
            grid.appendChild(el);
            setTimeout(() => el.classList.add('show'), i * 40);
        });
        return;
    }
    const container = document.getElementById('radialItems');
    const particlesBox = document.getElementById('radialParticles');
    const linesBox = document.getElementById('radialLines');
    if (!container) return;
    container.innerHTML = '';
    if (particlesBox) particlesBox.innerHTML = '';
    if (linesBox) linesBox.innerHTML = '';
    const items = window.radialSections.filter(s => {
        const btn = document.getElementById(s.app);
        return btn && getComputedStyle(btn).display !== 'none';
    });
    const total = items.length;
    const isDesktop = window.innerWidth >= 640;
    const radius = isDesktop ? 265 : 125;
    const iconSizeClass = isDesktop ? 'w-9 h-9' : 'w-6 h-6';
    const labelFontSize = isDesktop ? '13px' : '10px';
    const labelMaxWidth = isDesktop ? '100px' : '74px';
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;

    items.forEach((s, i) => {
        const angle = (360 / total) * i - 90;
        const rad = angle * Math.PI / 180;
        const x = Math.cos(rad) * radius;
        const y = Math.sin(rad) * radius;

        if (linesBox) {
            const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            line.setAttribute('x1', cx); line.setAttribute('y1', cy);
            line.setAttribute('x2', cx + x); line.setAttribute('y2', cy + y);
            line.setAttribute('stroke', s.color);
            line.setAttribute('stroke-width', '1.2');
            line.setAttribute('stroke-opacity', '0');
            line.setAttribute('stroke-dasharray', '3 7');
            line.classList.add('erg-energy-line');
            linesBox.appendChild(line);
            setTimeout(() => line.setAttribute('stroke-opacity', '0.32'), 120 + i * 35);
        }

        const el = document.createElement('button');
        el.className = 'radial-item';
        el.style.left = x + 'px';
        el.style.top = y + 'px';
        el.style.transform = `translate(calc(-50% - ${x}px), calc(-50% - ${y}px)) scale(0.25)`;
        el.onclick = () => { window.toggleRadialMenu(); setTimeout(() => window.openWin(s.win), 180); };
        const badgeHtml = s.badge ? `<span id="${s.badge}_radial" class="hidden absolute -top-1 -right-1 w-6 h-6 bg-rose-600 text-white text-[10px] font-black rounded-full flex items-center justify-center border-2 border-black">0</span>` : '';
        el.innerHTML = `
            <div class="radial-icon" style="position:relative; background:${s.color}22; border:1px solid ${s.color}55; box-shadow:0 0 18px ${s.color}33;">
                <svg class="${iconSizeClass}" style="color:${s.color}" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">${s.icon}</svg>
                ${badgeHtml}
            </div>
            <span class="text-white font-black text-center" style="font-size:${labelFontSize}; max-width:${labelMaxWidth};">${s.label}</span>
        `;
        container.appendChild(el);
        setTimeout(() => {
            el.style.opacity = '1';
            el.style.transform = 'translate(-50%,-50%) scale(1)';
        }, i * 35);
    });

    if (particlesBox) {
        for (let p = 0; p < 22; p++) {
            const dot = document.createElement('span');
            dot.className = 'erg-particle';
            const dx = (Math.random() - 0.5) * 120;
            const dy = (Math.random() - 0.5) * 120;
            dot.style.left = (Math.random() * 100) + '%';
            dot.style.top = (Math.random() * 100) + '%';
            dot.style.setProperty('--dx', dx + 'px');
            dot.style.setProperty('--dy', dy + 'px');
            dot.style.animationDuration = (6 + Math.random() * 6) + 's';
            dot.style.animationDelay = (Math.random() * 5) + 's';
            particlesBox.appendChild(dot);
        }
    }
};

window.toggleRadialMenu = () => {
    const overlay = document.getElementById('radialOverlay');
    const icon = document.getElementById('radialTriggerIcon');
    const trigger = document.getElementById('radialTrigger');
    const label = document.getElementById('radialTriggerLabel');
    const burst = document.getElementById('deckBurst');
    if (!overlay) return;
    const isOpen = !overlay.classList.contains('hidden');
    if (!isOpen && burst) {
        burst.classList.remove('burst-active');
        void burst.offsetWidth;
        burst.classList.add('burst-active');
    }
    if (isOpen) {
        overlay.classList.add('hidden');
        icon.style.transform = 'rotate(0deg)';
        trigger?.classList.remove('is-open');
        if (label) label.textContent = 'القائمة';
        if (window._radialParallaxHandler) document.removeEventListener('mousemove', window._radialParallaxHandler);
        const particlesBox = document.getElementById('radialParticles');
        const linesBox = document.getElementById('radialLines');
        if (particlesBox) { particlesBox.innerHTML = ''; particlesBox.style.transform = ''; }
        if (linesBox) { linesBox.innerHTML = ''; linesBox.style.transform = ''; }
    } else {
        window.renderRadialMenu();
        overlay.classList.remove('hidden');
        icon.style.transform = 'rotate(45deg)';
        trigger?.classList.add('is-open');
        if (label) label.textContent = 'إغلاق ✕';
        window._radialParallaxHandler = (e) => {
            const dx = (e.clientX - window.innerWidth / 2) / window.innerWidth;
            const dy = (e.clientY - window.innerHeight / 2) / window.innerHeight;
            const particlesBox = document.getElementById('radialParticles');
            const linesBox = document.getElementById('radialLines');
            if (particlesBox) particlesBox.style.transform = `translate(${-dx * 14}px, ${-dy * 14}px)`;
            if (linesBox) linesBox.style.transform = `translate(${-dx * 6}px, ${-dy * 6}px)`;
        };
        document.addEventListener('mousemove', window._radialParallaxHandler);
    }
};



// المتغير الذي سيحفظ القائد الذي يستعرضه المدير حالياً
window.currentViewingLeader = null;

// فتح شاشة إدارة الفريق مباشرة (من الأيقونة الرئيسية، بدون تحديد قائد مسبق)
window.openTeamWinDirect = async () => {
    const isOwnerView = window.userRole === 'leader' && window.isCompanyOwner === true;

    if (window.userRole === 'master' || isOwnerView) {
        if (isOwnerView) {
            let leaders = [];
            try {
                const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'subscribers'), where('companyId', '==', window.myCompanyId));
                const snap = await getDocs(q);
                leaders = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            } catch(e) { console.warn('فشل تحميل قادة الشركة لعرض الفريق', e); }
            window._teamScopeLeaders = leaders;
        } else {
            window._teamScopeLeaders = window.subscribers || [];
        }

        // المدير أو مالك الشركة: يشوف شريط القياس + شبكة القادة، ويختار قائداً
        window.currentViewingLeader = '';
        const headerTitle = document.getElementById('teamWinTitle');
        if (headerTitle) headerTitle.innerHTML = 'إدارة الفريق';

        document.getElementById('leaderSidebarCol')?.classList.remove('hidden');
        document.getElementById('leaderSidebarCol')?.classList.add('flex');
        document.getElementById('teamExecLeadersBadge')?.classList.remove('hidden');
        document.getElementById('teamExecLeadersBadge')?.classList.add('flex');
        window.renderTeamExecStats();
        window.populateLeaderFilter();

        document.getElementById('teamDetailContent')?.classList.add('hidden');
        document.getElementById('teamDetailContent')?.classList.remove('flex');
        document.getElementById('teamDetailEmptyState')?.classList.remove('hidden');
        document.getElementById('teamDetailEmptyState')?.classList.add('flex');
    } else {
        window._teamScopeLeaders = null;
        // القائد التابع: يرى فريقه هو فقط مباشرة، بدون شريط قياس ولا شبكة قادة
        window.currentViewingLeader = window.activeKey;
        document.getElementById('leaderSidebarCol')?.classList.add('hidden');
        document.getElementById('teamExecLeadersBadge')?.classList.add('hidden');
        document.getElementById('teamExecLeadersBadge')?.classList.remove('flex');
        document.getElementById('teamDetailEmptyState')?.classList.add('hidden');
        document.getElementById('teamDetailContent')?.classList.remove('hidden');
        document.getElementById('teamDetailContent')?.classList.add('flex');
    }
    window.openWin('winTeam');
    window.renderTeamTable();
};




// دالة فتح فريق قائد محدد
window.openLeaderQuickRoster = (leaderId, leaderName) => {
    const isOwnerOwnCompany = window.isCompanyOwner === true && (window._teamScopeLeaders || []).some(l => l.id === leaderId);
    if (window.userRole === 'leader' && leaderId !== window.activeKey && !isOwnerOwnCompany) {
        window.showNotif("⛔ غير مصرح لك برؤية بيانات قائد آخر", "error");
        return;
    }
    window.currentViewingLeader = leaderId;
    const members = (window.teamMembers || []).filter(m => m.parentKey === leaderId);

    const nameEl = document.getElementById('leaderQuickRosterName');
    if (nameEl) nameEl.textContent = leaderName || '—';
    const countEl = document.getElementById('leaderQuickRosterCount');
    if (countEl) countEl.textContent = members.length + ' عضو';

    const grid = document.getElementById('leaderQuickRosterGrid');
    const empty = document.getElementById('leaderQuickRosterEmpty');

    if (members.length === 0) {
        grid.innerHTML = '';
        empty.classList.remove('hidden');
    } else {
                empty.classList.add('hidden');
        grid.className = 'tm-grid';
        grid.innerHTML = members.map((member, idx) => {
            const initial = String(member.memberName || '؟').trim().charAt(0).toUpperCase();
            return `
            <div class="tm-card" onclick="window.openMemberDetail('${member.id}')">
                <div class="tm-card-av">${esc(initial)}</div>
                <div class="tm-card-tx">
                    <p class="tm-card-name">${esc(member.memberName)}</p>
                    <span class="tm-card-tag">👤 عضو فريق</span>
                </div>
                <span class="tm-card-no">#${idx + 1}</span>
            </div>`;
        }).join('');
    }

    const modal = document.getElementById('leaderQuickRosterModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.closeLeaderQuickRosterModal = () => {
    const modal = document.getElementById('leaderQuickRosterModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.manageLeaderTeam = (leaderId, leaderName) => {
    // المدير فقط يستطيع رؤية فريق قائد آخر
    if (window.userRole === 'leader' && leaderId !== window.activeKey) {
        window.showNotif("⛔ غير مصرح لك برؤية بيانات قائد آخر", "error");
        return;
    }

    window.currentViewingLeader = leaderId;
    
    // تحديث عنوان نافذة الفريق ليوضح اسم القائد
    const headerTitle = document.getElementById('teamWinTitle');
    if (headerTitle) {
        headerTitle.innerHTML = `إدارة الفريق <br><span class="text-xl text-indigo-300 opacity-80 mt-2 block">التابع للقائد: ${esc(leaderName)}</span>`;
    }

    if (window.userRole === 'master') {
        document.getElementById('leaderSidebarCol')?.classList.remove('hidden');
        document.getElementById('leaderSidebarCol')?.classList.add('flex');
        document.getElementById('teamExecLeadersBadge')?.classList.remove('hidden');
        document.getElementById('teamExecLeadersBadge')?.classList.add('flex');
        window.renderTeamExecStats();
        window.populateLeaderFilter();
    } else {
        document.getElementById('leaderSidebarCol')?.classList.add('hidden');
        document.getElementById('teamExecLeadersBadge')?.classList.add('hidden');
        document.getElementById('teamExecLeadersBadge')?.classList.remove('flex');
    }

    document.getElementById('teamDetailEmptyState')?.classList.add('hidden');
    document.getElementById('teamDetailContent')?.classList.remove('hidden');
    document.getElementById('teamDetailContent')?.classList.add('flex');

    window.openWin('winTeam');
    window.renderTeamTable();
};
