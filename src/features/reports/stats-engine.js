// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, query, getDocs, where } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';

// ===== محرك لوحة الإحصاء =====
window.refreshDashboard = async () => {
    // جلب البيانات من Firebase إذا لم تكن محملة (مفلترة حسب الصلاحية)
    if (!window.allReports?.length) {
        try {
            const reportsColl = collection(db, 'artifacts', appId, 'public', 'data', 'reports');
            const reportsQ = (window.userRole === 'leader')
                ? query(reportsColl, where('parentKey', '==', window.activeKey))
                : reportsColl;
            const snap = await getDocs(reportsQ);
             window.allReports = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(r => r.type !== 'position');
        } catch(e) {}
    }
    if (!window.subscribers?.length && window.userRole === 'master') {
        try {
            const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'subscribers'));
            window.subscribers = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        } catch(e) {}
    }
    if (!window.teamMembers?.length) {
        try {
            const teamColl = collection(db, 'artifacts', appId, 'public', 'data', 'team_keys');
            const teamQ = (window.userRole === 'leader')
                ? query(teamColl, where('parentKey', '==', window.activeKey))
                : teamColl;
            const snap = await getDocs(teamQ);
            window.teamMembers = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        } catch(e) {}
    }

    const isLeaderView = window.userRole === 'leader';

    let reports  = window.allReports  || [];
    let members  = window.teamMembers || [];
    const subs     = window.subscribers || [];
    const materials= window.appData     || [];

    // القائد يشوف فقط بيانات فريقه هو — مو بيانات النظام كامل
    if (isLeaderView) {
        reports = reports.filter(r => (window._myScopeKeys || [window.activeKey]).includes(r.parentKey));
        members = members.filter(m => (window._myScopeKeys || [window.activeKey]).includes(m.parentKey));
    }

    const high   = reports.filter(r => r.priority === 'high').length;
    const normal = reports.filter(r => r.priority === 'normal').length;
    const active = members.length;
    const total  = subs.length;

    // إخفاء بطاقة "القادة المفعلون" عن القائد — معلومة إدارية حصرية للمدير
    const subsCard = document.getElementById('dashSubsCard');
    if (subsCard) subsCard.style.display = isLeaderView ? 'none' : '';

    // إخفاء "المواد المسجلة" و"توزيع المواد" عن القائد — بيانات مرجعية عامة للنظام كامل
    const materialsCard = document.getElementById('dashMaterialsCard');
    if (materialsCard) materialsCard.style.display = isLeaderView ? 'none' : '';
    const classesSection = document.getElementById('dashClassesSection');
    if (classesSection) classesSection.style.display = isLeaderView ? 'none' : '';

    const el = (id) => document.getElementById(id);
    const set = (id, val) => { if(el(id)) el(id).textContent = val; };

    set('dash_reports',   reports.length);
    set('dash_high',      high);
    set('dash_normal',    normal);
    set('dash_members',   active);
    set('dash_subs',      total);
    set('dash_materials', materials.length);

    // توزيع المواد حسب التصنيف الدولي (للمدير فقط)
    const classesBox = el('dash_classes');
    if (classesBox && !isLeaderView) {
        const classColors = {
            '1':'#ef4444','2':'#3b82f6','3':'#f59e0b',
            '4':'#8b5cf6','5':'#10b981','6':'#ec4899',
            '7':'#06b6d4','8':'#f97316','9':'#64748b'
        };
        const classCounts = {};
        materials.forEach(m => {
            const c = String(m.class || '9').charAt(0);
            classCounts[c] = (classCounts[c] || 0) + 1;
        });
        const sortedClasses = Object.entries(classCounts).sort((a,b) => b[1]-a[1]);
        classesBox.innerHTML = sortedClasses.length ? sortedClasses.map(([cls, cnt]) => `
            <div class="rounded-2xl p-3 text-center" style="background:${classColors[cls]||'#64748b'}18; border:1px solid ${classColors[cls]||'#64748b'}44;">
                <div class="text-2xl font-black" style="color:${classColors[cls]||'#94a3b8'};">${cnt}</div>
                <div class="text-[9px] font-black uppercase text-slate-500 mt-1">فئة ${cls}</div>
            </div>
        `).join('') : `<div class="col-span-full text-center text-slate-500 italic p-4">لا توجد بيانات مواد بعد</div>`;
    }

    // مؤشر انتهاء الاشتراك (للقائد فقط)
    const subBanner = document.getElementById('dashSubscriptionBanner');
    if (subBanner) {
        if (isLeaderView) {
            const mySub = subs.find(s => s.id === window.activeKey);
            const daysText = document.getElementById('dashSubDaysText');
            const daysBar = document.getElementById('dashSubDaysBar');
            if (mySub && mySub.expiryDate) {
                const daysLeft = Math.ceil((mySub.expiryDate - Date.now()) / (1000*60*60*24));
                subBanner.classList.remove('hidden');
                if (daysLeft < 0) {
                    if (daysText) daysText.textContent = '⛔ الاشتراك منتهي';
                    if (daysBar) { daysBar.style.width = '0%'; daysBar.style.background = '#ef4444'; }
                } else {
                    if (daysText) daysText.textContent = `متبقي ${daysLeft} يوم على انتهاء الاشتراك`;
                    const pct = Math.min(100, Math.max(4, (daysLeft/30)*100));
                    if (daysBar) {
                        daysBar.style.width = pct + '%';
                        daysBar.style.background = daysLeft <= 7
                            ? 'linear-gradient(90deg,#dc2626,#ef4444)'
                            : 'linear-gradient(90deg,#d97706,#f59e0b)';
                    }
                }
            } else {
                subBanner.classList.add('hidden');
            }
        } else {
            subBanner.classList.add('hidden');
        }
    }

    // رسم مخطط البلاغات (دائري)
    const pieCanvas = el('chartPie');
    if (pieCanvas && reports.length > 0) {
        const ctx = pieCanvas.getContext('2d');
        const cx = pieCanvas.width / 2, cy = pieCanvas.height / 2, r = 80;
        ctx.clearRect(0, 0, pieCanvas.width, pieCanvas.height);
        const slices = [
            { value: high,   color: '#ef4444', label: 'عاجل' },
            { value: normal, color: '#22c55e', label: 'عادي' }
        ];
        let start = -Math.PI / 2;
        slices.forEach(s => {
            if (s.value === 0) return;
            const angle = (s.value / reports.length) * 2 * Math.PI;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.arc(cx, cy, r, start, start + angle);
            ctx.closePath();
            ctx.fillStyle = s.color;
            ctx.fill();
            start += angle;
        });
        // دائرة وسط
        ctx.beginPath();
        ctx.arc(cx, cy, 45, 0, 2 * Math.PI);
        ctx.fillStyle = '#020205';
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 20px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(reports.length, cx, cy);
    } else if (pieCanvas) {
        const ctx = pieCanvas.getContext('2d');
        ctx.clearRect(0, 0, pieCanvas.width, pieCanvas.height);
        ctx.beginPath();
        ctx.arc(pieCanvas.width/2, pieCanvas.height/2, 80, 0, 2*Math.PI);
        ctx.fillStyle = '#1e293b';
        ctx.fill();
        ctx.fillStyle = '#475569';
        ctx.font = 'bold 14px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('لا توجد بلاغات', pieCanvas.width/2, pieCanvas.height/2);
    }

    // رسم مخطط النشاط (شريطي - آخر 7 أيام)
    const barCanvas = el('chartBar');
    if (barCanvas) {
        const ctx = barCanvas.getContext('2d');
        ctx.clearRect(0, 0, barCanvas.width, barCanvas.height);
        const days = [];
        for (let i = 6; i >= 0; i--) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            days.push({
                label: d.toLocaleDateString('ar-SA', { weekday: 'short' }),
                count: reports.filter(r => {
                    const rd = new Date(r.timestamp);
                    return rd.toDateString() === d.toDateString();
                }).length
            });
        }
        const maxVal = Math.max(...days.map(d => d.count), 1);
        const barW = (barCanvas.width - 60) / 7;
        const chartH = barCanvas.height - 40;
        days.forEach((d, i) => {
            const barH = (d.count / maxVal) * chartH;
            const x = 30 + i * barW + barW * 0.1;
            const y = chartH - barH;
            const grad = ctx.createLinearGradient(0, y, 0, chartH);
            grad.addColorStop(0, '#6366f1');
            grad.addColorStop(1, '#312e81');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.roundRect(x, y, barW * 0.8, barH, [6, 6, 0, 0]);
            ctx.fill();
            ctx.fillStyle = '#64748b';
            ctx.font = '10px Arial';
            ctx.textAlign = 'center';
            ctx.fillText(d.label, x + barW * 0.4, barCanvas.height - 8);
            if (d.count > 0) {
                ctx.fillStyle = '#fff';
                ctx.fillText(d.count, x + barW * 0.4, y - 6);
            }
        });
    }

    window.showNotif('تم تحديث لوحة الإحصاء', 'success');
};

// تحديث تلقائي عند فتح اللوحة
const _origOpenWin = window.openWin;
window.openWin = (id) => {
    _origOpenWin(id);
if (id === 'winSubs') {
        setTimeout(window.renderNewLeaderFeatCheckboxes, 150);
        setTimeout(window.loadPackagesForAdminAdd, 200);
    }
if (id === 'winFinance') {
        setTimeout(window.renderPkgFeatCheckboxes, 150);
    }
if (id === 'winDashboard') {
        setTimeout(window.refreshDashboard, 200);
        setTimeout(() => {
    window.loadPendingRequests();
    const actSec = document.getElementById('activitySection');
    if (actSec) actSec.classList.toggle('hidden', window.userRole !== 'master');
}, 300);

        // إظهار قسم الطلبات للمدير فقط
        const ps = null; // تم نقل الطلبات لنافذة المالية
        if (ps) ps.classList.toggle('hidden', window.userRole !== 'master');
    }

};

// إضافة اللوحة لقائمة الصلاحيات
const _origRenderLauncher = window.renderLauncher;
window.renderLauncher = () => {
    _origRenderLauncher();
    const D = (i, c) => {
        const e = document.getElementById(i);
        if (e) e.style.display = c ? 'flex' : 'none';
    };
    const M = window.userRole === 'master';
    const L = window.userRole === 'leader';
    // اللوحة تظهر للمدير والقائد فقط
    D('app_dashboard', M || L);
    // المالية للمدير فقط — إخفاء صريح في التجربة وعند القائد
    D('app_finance', M && !window.isTrial);
};
