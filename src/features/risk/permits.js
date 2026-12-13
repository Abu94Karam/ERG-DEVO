// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, onSnapshot, query, addDoc, where } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';
import { auth } from '../../core/firebase-init.js';

// ===================== تقييم مخاطر · تصاريح العمل (الدفعة 1) =====================
window.RISK_LEVELS = {
    low:      { label: 'منخفض', color: '#10b981', rank: 0, who: 'تلقائي عند اكتمال الشروط' },
    medium:   { label: 'متوسط', color: '#eab308', rank: 1, who: 'القائد' },
    high:     { label: 'عالٍ',  color: '#f97316', rank: 2, who: 'مالك الشركة' },
    critical: { label: 'حرج',   color: '#ef4444', rank: 3, who: 'المدير العام' }
};
window.RISK_ROLE_RANK = { member: 0, leader: 1, owner: 2, master: 3 };
window.RISK_ROLE_LABEL = { member: 'عضو', leader: 'قائد', owner: 'مالك الشركة', master: 'المدير العام' };
window.RISK_DEFAULT_VALIDITY_H = 12;
window.RISK_STATUS = {
    approved: { label: 'ساري', color: '#10b981' },
    pending:  { label: 'بانتظار الاعتماد', color: '#eab308' },
    rejected: { label: 'مرفوض', color: '#ef4444' },
    expired:  { label: 'منتهٍ', color: '#64748b' }
};

// مكتبة أولية مؤقتة — ستُنقل إلى Firestore عندما نبنيها معاً
window.RISK_WORK_TYPES = [
    { key: 'general', label: 'عمل عام روتيني', icon: '🛠️', level: 'low', conditions: [
        'تم إبلاغ المنفذين بخطوات العمل والأخطار المحتملة',
        'معدات الوقاية الشخصية الأساسية متوفرة ومرتداة',
        'منطقة العمل نظيفة ومخارج الطوارئ غير مسدودة',
        'الأدوات والمعدات سليمة وصالحة للاستخدام',
        'وسيلة الاتصال والإبلاغ عن الطوارئ متاحة'
    ] },
    { key: 'height', label: 'عمل بارتفاع', icon: '🪜', level: 'medium', conditions: [
        'خطة العمل بارتفاع وضوابط المخاطر معتمدة',
        'السقالات أو السلالم مفحوصة وثابتة ومؤمَّنة',
        'الحواجز والحافات والفتحات مؤمَّنة',
        'حزام الأمان الكامل ونقاط التثبيت مفحوصة',
        'منع مرور الأفراد أسفل منطقة العمل',
        'الظروف الجوية مناسبة (رياح، مطر)',
        'المنفذون مدرَّبون ومؤهلون للعمل بارتفاع'
    ] },
    { key: 'lifting', label: 'عمليات الرفع', icon: '🏗️', level: 'medium', conditions: [
        'خطة الرفع معدّة ومعتمدة للرفعات الحرجة',
        'الرافعة وملحقاتها لها سجلات فحص سارية',
        'الحبال والجنازير والخطافات مفحوصة قبل الاستخدام',
        'المشغّل ومشرف الرفع والإشاري مؤهلون ومعيَّنون',
        'الحمولة المقدّرة وثبات الأرض ومنطقة الحظر مؤكدة',
        'لا يوجد أي شخص تحت الحمولة المعلّقة'
    ] },
    { key: 'excavation', label: 'أعمال الحفر', icon: '⛏️', level: 'medium', conditions: [
        'تم التحقق من الخدمات المدفونة (كهرباء، مياه، غاز) قبل الحفر',
        'جوانب الحفر مدعومة أو مائلة بما يمنع الانهيار',
        'منطقة الحفر محاطة بحواجز وعلامات تحذير',
        'مواقع الآليات والمواد بعيدة عن حواف الحفر',
        'مدخل ومخرج آمن متوفر للعاملين'
    ] },
    { key: 'electrical', label: 'كهرباء وعزل LOTO', icon: '⚡', level: 'high', conditions: [
        'العزل والقفل والتعليق (LOTO) مطبّق على مصدر الطاقة',
        'تم التأكد من انعدام الجهد بجهاز قياس صالح',
        'الأعمال الكهربائية يؤديها فنيون مؤهلون ومصرّح لهم فقط',
        'الكابلات والأفياش والعدد اليدوية سليمة',
        'التأريض وحماية التيار المتسرب متوفران',
        'اللوحات مؤمّنة ومعرّفة ويمكن الوصول إليها',
        'وسيلة إطفاء مناسبة للحرائق الكهربائية متوفرة'
    ] },
    { key: 'hot', label: 'أعمال ساخنة', icon: '🔥', level: 'high', conditions: [
        'تصريح الأعمال الساخنة واختبار الغازات مكتملان',
        'المواد القابلة للاشتعال أُزيلت أو حُميت من الشرر',
        'طفايات الحريق متوفرة وفي متناول اليد',
        'معدات اللحام والخراطيم وحماية ارتداد اللهب مفحوصة',
        'أسطوانات الغاز مؤمّنة ومفصولة ومعرّفة',
        'مراقب حريق معيَّن ويبقى بعد انتهاء العمل للمدة المحددة'
    ] },
    { key: 'confined', label: 'الأماكن المغلقة', icon: '🕳️', level: 'high', conditions: [
        'تصريح دخول المكان المغلق والعزل مكتملان',
        'تم فحص الجو بجهاز معايَر (أكسجين، غازات سامة، قابلة للاشتعال)',
        'مراقب خارجي معيَّن واتصال دائم مع الداخلين',
        'خطة الإنقاذ ومعدات الإنقاذ جاهزة',
        'التهوية الكافية مؤمّنة',
        'الداخلون مدرَّبون ولائقون للدخول',
        'الإضاءة آمنة ومناسبة للمكان'
    ] }
];

window._risk = { permits: [], unsub: null, wiz: null, memberCompany: '', validityHours: 0 };

window.riskAllowed = () => {
    const r = window.userRole;
    if (r === 'master') return true;
    if (r === 'leader') return window.featOn('risk');
    if (r === 'member') return window.featOn('riskPermit');
    return false;
};

window.riskCtx = () => {
    const r = window.userRole;
    if (r === 'master') return { role: 'master', uid: 'MASTER_SESSION', name: 'المدير العام', companyId: '', leaderId: '' };
    if (r === 'leader') return {
        role: window.isCompanyOwner === true ? 'owner' : 'leader',
        uid: window.activeKey, name: window.myLeaderName || 'قائد',
        companyId: window.myCompanyId || window.activeKey, leaderId: window.activeKey
    };
    return {
        role: 'member', uid: window.activeKey, name: window.myMemberName || 'عضو',
        companyId: window._risk.memberCompany || window.activeParentKey || '', leaderId: window.activeParentKey || ''
    };
};

window.riskAuth = (level, role) => window.RISK_ROLE_RANK[role] >= window.RISK_LEVELS[level].rank;
window.riskStatus = (p) => (p.status === 'approved' && p.expiresAt && p.expiresAt < Date.now()) ? 'expired' : p.status;
window.riskLeft = (p) => {
    const ms = (p.expiresAt || 0) - Date.now();
    if (ms <= 0) return '';
    const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
    return h > 0 ? `${h} س ${m} د` : `${m} د`;
};

window.riskTryOpen = () => {
    if (!window.riskAllowed()) return window.showNotif('هذه الميزة غير مفعّلة في باقتك', 'error');
    window.openWin('winRiskPermits');
};

window.riskClose = () => {
    const el = document.getElementById('winRiskPermits');
    if (window.userRole === 'member') {
        el?.classList.add('hidden'); el?.classList.remove('flex');
        window.openWin('winERG');
    } else {
        window.closeWin('winRiskPermits');
    }
};

window.riskUnlisten = () => { if (window._risk.unsub) { window._risk.unsub(); window._risk.unsub = null; } };

window.riskListen = () => {
    window.riskUnlisten();
    const c = window.riskCtx();
    const col = collection(db, 'artifacts', appId, 'public', 'data', 'risk_permits');
    let q, scope;
    if (c.role === 'master')      { q = col; scope = 'كل الشركات'; }
    else if (c.role === 'owner')  { q = query(col, where('companyId', '==', c.companyId)); scope = 'كل تصاريح شركتك'; }
    else if (c.role === 'leader') { q = query(col, where('leaderId', '==', c.leaderId)); scope = 'تصاريح فريقك'; }
    else                          { q = query(col, where('requesterId', '==', c.uid)); scope = 'تصاريحك'; }
    const lbl = document.getElementById('riskScopeLabel');
    if (lbl) lbl.textContent = scope;
    window._risk.unsub = onSnapshot(q, snap => {
        window._risk.permits = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        window.riskRender();
    }, err => {
        console.warn('risk listen', err);
        window.showNotif('تعذر تحميل التصاريح، تحقق من الصلاحيات', 'error');
    });
    window.riskRender();
};

window.riskOnShow = async () => {
    document.getElementById('riskMemberFab')?.classList.add('hidden');
        if (window.userRole === 'member' && !window._risk.memberCompany) {
        try {
            const t = await auth.currentUser.getIdTokenResult();
            window._risk.memberCompany = t.claims.companyId || '';
        } catch (e) { console.warn('risk member company', e); }
    }
    window.riskListen();
};

window.riskRender = () => {
    const ps = window._risk.permits || [];
    const cnt = { approved: 0, pending: 0, expired: 0, rejected: 0 };
    ps.forEach(p => { const s = window.riskStatus(p); if (cnt[s] !== undefined) cnt[s]++; });
    const st = document.getElementById('riskStats');
    if (st) st.innerHTML = ['approved', 'pending', 'expired', 'rejected'].map(k => {
        const m = window.RISK_STATUS[k];
        return `<div class="rounded-2xl p-4 text-center" style="background:${m.color}1a;border:1px solid ${m.color}40;"><p class="text-2xl font-black" style="color:${m.color}">${cnt[k]}</p><p class="text-[11px] font-black text-slate-300 mt-1">${m.label}</p></div>`;
    }).join('');
    const list = document.getElementById('riskList');
    if (!list) return;
    if (!ps.length) {
        list.innerHTML = '<p class="text-center text-slate-600 text-sm py-12 md:col-span-2">لا توجد تصاريح بعد. اضغط «طلب تصريح جديد» للبدء.</p>';
        return;
    }
    list.innerHTML = ps.map(p => {
        const s = window.riskStatus(p), sm = window.RISK_STATUS[s] || window.RISK_STATUS.pending;
        const lv = window.RISK_LEVELS[p.level] || window.RISK_LEVELS.low;
        const t = window.RISK_WORK_TYPES.find(x => x.key === p.workTypeKey);
        const left = s === 'approved' ? window.riskLeft(p) : '';
        return `<div class="rounded-2xl p-4" style="background:linear-gradient(160deg,rgba(255,255,255,0.06),rgba(255,255,255,0.015));border:1px solid ${sm.color}55;">
            <div class="flex items-center justify-between mb-2">
                <span class="text-[10px] px-2.5 py-1 rounded-full font-black" style="background:${sm.color}26;color:${sm.color}">${sm.label}${left ? ' · ' + left : ''}</span>
                <span class="text-slate-500 text-[10px] font-mono">${esc(p.permitNo || '')}</span>
            </div>
            <p class="text-white font-black text-sm">${t ? t.icon : '📋'} ${esc(p.workTypeLabel || '')}</p>
            <p class="text-slate-400 text-xs mt-1">📍 ${esc(p.location || '—')}</p>
            <div class="flex items-center justify-between mt-2">
                <span class="text-[10px] px-2 py-0.5 rounded-full font-black" style="background:${lv.color}26;color:${lv.color}">خطورة ${lv.label}</span>
                <span class="text-slate-500 text-[10px]">${esc(p.requesterName || '')} · ${window.RISK_ROLE_LABEL[p.requesterRole] || ''}</span>
            </div>
        </div>`;
    }).join('');
};

// ---------- معالج طلب التصريح ----------
window.riskNewPermit = () => {
    if (!window.riskAllowed()) return window.showNotif('هذه الميزة غير مفعّلة في باقتك', 'error');
    window._risk.wiz = { step: 1, typeKey: '', location: '', task: '', desc: '', workers: '', conds: [] };
    const m = document.getElementById('riskWizModal');
    m?.classList.remove('hidden'); m?.classList.add('flex');
    window.riskWizRender();
};

window.riskWizClose = () => {
    const m = document.getElementById('riskWizModal');
    m?.classList.add('hidden'); m?.classList.remove('flex');
    window._risk.wiz = null;
};

window.riskWizType = () => window.RISK_WORK_TYPES.find(t => t.key === (window._risk.wiz || {}).typeKey);

window.riskWizSelect = (key) => {
    const w = window._risk.wiz; if (!w) return;
    const t = window.RISK_WORK_TYPES.find(x => x.key === key); if (!t) return;
    if (w.typeKey !== key) { w.typeKey = key; w.conds = t.conditions.map(x => ({ t: x, s: '' })); }
    window.riskWizRender();
};

window.riskWizSet = (i, s) => {
    const w = window._risk.wiz; if (!w || !w.conds[i]) return;
    w.conds[i].s = s;
    window.riskWizRender();
};

window.riskWizRead = () => {
    const w = window._risk.wiz; if (!w) return;
    w.location = document.getElementById('riskF_loc')?.value || '';
    w.task     = document.getElementById('riskF_task')?.value || '';
    w.desc     = document.getElementById('riskF_desc')?.value || '';
    w.workers  = document.getElementById('riskF_workers')?.value || '';
};

window.riskWizNext = () => {
    const w = window._risk.wiz; if (!w) return;
    if (w.step === 1 && !w.typeKey) return window.showNotif('اختر نوع العمل أولاً', 'error');
    if (w.step === 2) {
        window.riskWizRead();
        if (!w.location.trim() || !w.task.trim()) return window.showNotif('الموقع والمهمة مطلوبان', 'error');
    }
    if (w.step === 3) {
        if (w.conds.some(c => !c.s)) return window.showNotif('أجب عن كل الشروط قبل المتابعة', 'error');
        if (w.conds.some(c => c.s === 'no')) return window.showNotif('لا يمكن المتابعة قبل استيفاء الشروط غير المتوفرة', 'error');
    }
    w.step++;
    window.riskWizRender();
};

window.riskWizBack = () => {
    const w = window._risk.wiz; if (!w) return;
    if (w.step === 2) window.riskWizRead();
    if (w.step > 1) w.step--;
    window.riskWizRender();
};

window.riskWizRender = () => {
    const w = window._risk.wiz; if (!w) return;
    const names = ['نوع العمل', 'المعلومات', 'الشروط', 'المراجعة'];
    document.getElementById('riskWizSteps').innerHTML = names.map((n, i) => {
        const on = (i + 1) <= w.step;
        return `<div class="flex-1 text-center"><div class="h-1.5 rounded-full mb-1" style="background:${on ? '#f97316' : 'rgba(255,255,255,0.1)'}"></div><p class="text-[10px] font-black" style="color:${on ? '#fdba74' : '#64748b'}">${n}</p></div>`;
    }).join('');
    const body = document.getElementById('riskWizBody');
    const nav = document.getElementById('riskWizNav');
    const t = window.riskWizType();
    const btn = (label, fn, primary, disabled) => `<button onclick="${fn}" class="flex-1 py-3 rounded-xl font-black text-sm ${primary ? 'text-black' : 'text-slate-200'}" style="${primary ? 'background:linear-gradient(135deg,#f97316,#fbbf24);' : 'background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.12);'}${disabled ? 'opacity:.4;' : ''}">${label}</button>`;
    const inputCls = 'erg-input lux-field-input text-right w-full mb-3';

    if (w.step === 1) {
        body.innerHTML = window.RISK_WORK_TYPES.map(x => {
            const lv = window.RISK_LEVELS[x.level], sel = x.key === w.typeKey;
            return `<button onclick="window.riskWizSelect('${x.key}')" class="w-full flex items-center justify-between rounded-xl px-4 py-3 mb-2" style="background:${sel ? 'rgba(249,115,22,0.18)' : 'rgba(255,255,255,0.04)'};border:1px solid ${sel ? '#f97316' : 'rgba(255,255,255,0.08)'};"><span class="px-2 py-0.5 rounded-full text-[10px] font-black" style="background:${lv.color}26;color:${lv.color}">${lv.label}</span><span class="text-white text-sm font-black">${x.icon} ${esc(x.label)}</span></button>`;
        }).join('') + (t ? `<p class="text-slate-400 text-xs mt-2">الجهة المخوّلة بالتصريح لهذا النوع: <b class="text-orange-300">${window.RISK_LEVELS[t.level].who}</b></p>` : '');
        nav.innerHTML = btn('التالي ←', 'window.riskWizNext()', true, !t);
    } else if (w.step === 2) {
        body.innerHTML = `
            <p class="text-slate-400 text-xs font-black mb-1">📍 الموقع الدقيق (مبنى، طابق، ورشة، نقطة محددة) *</p>
            <input id="riskF_loc" class="${inputCls}" value="${esc(w.location)}">
            <p class="text-slate-400 text-xs font-black mb-1">🧰 القسم أو المهمة *</p>
            <input id="riskF_task" class="${inputCls}" value="${esc(w.task)}">
            <p class="text-slate-400 text-xs font-black mb-1">📝 وصف موجز للعمل</p>
            <textarea id="riskF_desc" rows="3" class="${inputCls}">${esc(w.desc)}</textarea>
            <p class="text-slate-400 text-xs font-black mb-1">👷 أسماء المنفذين</p>
            <input id="riskF_workers" class="${inputCls}" value="${esc(w.workers)}">`;
        nav.innerHTML = btn('التالي ←', 'window.riskWizNext()', true) + btn('→ السابق', 'window.riskWizBack()', false);
    } else if (w.step === 3) {
        const done = w.conds.filter(c => c.s).length, bad = w.conds.filter(c => c.s === 'no').length;
        const opt = (i, s, label, col, cur) => `<button onclick="window.riskWizSet(${i},'${s}')" class="px-3 py-1.5 rounded-lg text-xs font-black" style="background:${cur === s ? col : 'rgba(255,255,255,0.06)'};color:${cur === s ? '#000' : '#94a3b8'};border:1px solid ${cur === s ? col : 'rgba(255,255,255,0.1)'};">${label}</button>`;
        body.innerHTML = `<p class="text-slate-300 text-xs font-black mb-2">${done} من ${w.conds.length} شروط مُجاب عنها</p>
            <div class="h-1.5 rounded-full mb-3" style="background:rgba(255,255,255,0.08)"><div class="h-1.5 rounded-full" style="width:${Math.round(done / w.conds.length * 100)}%;background:#10b981"></div></div>`
            + w.conds.map((c, i) => `<div class="rounded-xl p-3 mb-2" style="background:${c.s === 'no' ? 'rgba(239,68,68,0.1)' : 'rgba(255,255,255,0.04)'};border:1px solid ${c.s === 'no' ? 'rgba(239,68,68,0.4)' : 'rgba(255,255,255,0.08)'};">
                <p class="text-white text-xs font-bold mb-2 leading-relaxed">${i + 1}. ${esc(c.t)}</p>
                <div class="flex gap-2 justify-end">${opt(i, 'ok', '✅ متوفر', '#10b981', c.s)}${opt(i, 'no', '❌ غير متوفر', '#ef4444', c.s)}${opt(i, 'na', '— لا ينطبق', '#94a3b8', c.s)}</div></div>`).join('')
            + (bad ? `<p class="text-rose-400 text-xs font-black mt-2">⛔ لا يمكن إصدار التصريح أو إرساله قبل استيفاء ${bad} شرط غير متوفر.</p>` : '');
        nav.innerHTML = btn('التالي ←', 'window.riskWizNext()', true, done < w.conds.length || bad > 0) + btn('→ السابق', 'window.riskWizBack()', false);
    } else {
        const c = window.riskCtx(), lv = window.RISK_LEVELS[t.level], self = window.riskAuth(t.level, c.role);
        const row = (k, v) => `<div class="flex justify-between gap-3 py-1.5" style="border-bottom:1px solid rgba(255,255,255,0.06)"><span class="text-white text-xs font-bold text-left">${v}</span><span class="text-slate-500 text-xs font-black shrink-0">${k}</span></div>`;
        body.innerHTML = row('نوع العمل', `${t.icon} ${esc(t.label)}`) + row('مستوى الخطورة', `<span style="color:${lv.color}">${lv.label}</span>`)
            + row('الموقع', esc(w.location)) + row('المهمة', esc(w.task)) + (w.desc.trim() ? row('الوصف', esc(w.desc)) : '') + (w.workers.trim() ? row('المنفذون', esc(w.workers)) : '')
            + row('الشروط', `${w.conds.filter(x => x.s === 'ok').length} متوفر · ${w.conds.filter(x => x.s === 'na').length} لا ينطبق`)
            + `<p class="text-xs font-black mt-3" style="color:${self ? '#34d399' : '#fbbf24'}">${self ? '✅ صلاحيتك تسمح بإصدار هذا التصريح مباشرة.' : '📨 سيُرسل للاعتماد من: ' + lv.who}</p>`;
        nav.innerHTML = btn(self ? '✅ إصدار التصريح' : '📨 إرسال للاعتماد', 'window.riskSubmit()', true) + btn('→ السابق', 'window.riskWizBack()', false);
    }
};

window.riskSubmit = async () => {
    const w = window._risk.wiz, t = window.riskWizType();
    if (!w || !t) return;
    if (w.conds.some(c => c.s !== 'ok' && c.s !== 'na')) return window.showNotif('توجد شروط غير مستوفاة', 'error');
    const c = window.riskCtx(), self = window.riskAuth(t.level, c.role), now = Date.now();
    const hrs = Number(window._risk.validityHours) || window.RISK_DEFAULT_VALIDITY_H;
    const data = {
        permitNo: 'PTW-' + new Date().getFullYear() + '-' + Math.random().toString(36).substring(2, 8).toUpperCase(),
        companyId: c.companyId, leaderId: c.leaderId,
        requesterId: c.uid, requesterName: c.name, requesterRole: c.role,
        workTypeKey: t.key, workTypeLabel: t.label, level: t.level,
        needRole: t.level === 'low' ? 'auto' : (t.level === 'medium' ? 'leader' : (t.level === 'high' ? 'owner' : 'master')),
        location: w.location.trim(), task: w.task.trim(), description: w.desc.trim(), workers: w.workers.trim(),
        conditions: w.conds.map(x => ({ text: x.t, status: x.s })),
        createdAt: now
    };
    if (self) {
        data.status = 'approved'; data.issuedAt = now; data.approvedAt = now; data.expiresAt = now + hrs * 3600000;
        data.approvedBy = t.level === 'low' ? 'auto' : c.name; data.approvedByRole = t.level === 'low' ? 'auto' : c.role;
    } else {
        data.status = 'pending';
    }
    try {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'risk_permits'), data);
        window.riskWizClose();
        window.showNotif(self ? '✅ صدر التصريح ' + data.permitNo : '📨 أُرسل الطلب للاعتماد', 'success');
    } catch (e) {
        console.error('risk submit', e);
        window.showNotif('تعذر حفظ التصريح، تحقق من الصلاحيات', 'error');
    }
};

// زر عضو عائم (الأعضاء يدخلون مباشرة لشاشة العمل دون سطح مكتب)
window.updateRiskFab = () => {
    const f = document.getElementById('riskMemberFab');
    if (!f) return;
    const w = document.getElementById('winRiskPermits');
    const open = w && !w.classList.contains('hidden') && getComputedStyle(w).display !== 'none';
    const on = window.userRole === 'member' && !!window.activeKey && !open && window.featOn('riskPermit');
    f.classList.toggle('hidden', !on);
};
setInterval(() => { try { window.updateRiskFab(); } catch (e) {} }, 1500);

// مراقبة ظهور/إخفاء النافذة من أي مسار (أيقونة، قائمة دائرية، رجوع)
(() => {
    const el = document.getElementById('winRiskPermits');
    if (!el) return;
    let on = false;
    new MutationObserver(() => {
        const shown = !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none';
        if (shown && !on) { on = true; window.riskOnShow(); }
        else if (!shown && on) { on = false; window.riskUnlisten(); }
    }).observe(el, { attributes: true, attributeFilter: ['class'] });
})();
