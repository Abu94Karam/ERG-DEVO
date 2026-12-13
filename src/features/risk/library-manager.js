// ES module — لوحة التحكم الكاملة بمكتبة المخاطر (للمدير العام فقط):
// أنواع العمل (بحث، تفعيل/تعطيل، نسخ، ترتيب، تعديل)، القاموس، النسخ الاحتياطي، والاستيراد بمعاينة قبل الحفظ.
// تكتب في المجموعات نفسها (risk_library / risk_glossary / ...) وبنفس صيغة المستندات، فلا يتغير شيء عند العملاء.
import { collection, doc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';

const _E = (s) => (typeof window.esc === 'function' ? window.esc(s) : String(s == null ? '' : s));
const COL = (n) => collection(db, 'artifacts', appId, 'public', 'data', n);
const REF = (n, id) => doc(db, 'artifacts', appId, 'public', 'data', n, String(id));
const K = (k) => encodeURIComponent(String(k)).replace(/'/g, '%27');
const U = (k) => decodeURIComponent(k);
const $ = (id) => document.getElementById(id);
const val = (id) => ($(id)?.value || '').trim();
const lines = (id) => ($(id)?.value || '').split('\n').map(x => x.trim()).filter(Boolean);
const splitLabel = (label) => { const s = String(label || ''), i = s.indexOf(' - '); return i > 0 ? [s.slice(0, i), s.slice(i + 3)] : ['', s]; };
const ICONS = ['⚠️', '🏗️', '🔥', '⚡', '🧪', '🕳️', '🪜', '🔧', '🚜', '🧯', '🔦', '📋'];
const M = () => (window._risk.libm = window._risk.libm || { tab: 'types', types: null, gloss: null, q: '', lv: 'all', st: 'all', gq: '', gc: 'all', edit: null, gedit: null, audit: null, aedit: null, pending: null });
const note = (m, t) => window.showNotif(m, t || 'info');
const isMaster = () => window.userRole === 'master';

// ---------- الإطار ----------
const ensure = () => {
    let el = $('riskLibMgr');
    if (el) return el;
    el = document.createElement('div'); el.id = 'riskLibMgr'; el.className = 'rkl-ov';
    el.innerHTML = '<div class="rkl-box" onclick="event.stopPropagation()"><div class="rkl-top"><div><p class="rkl-t">📚 مكتبة المخاطر</p><p class="rkl-s">Risk library · أنواع العمل والقاموس والنسخ الاحتياطي</p></div><button class="rkl-x" onclick="window.riskLibClose()">✕</button></div><div id="riskLibmTabs" class="rkl-tabs"></div><div id="riskLibmBody" class="rkl-body"></div></div>';
    el.addEventListener('click', () => window.riskLibClose());
    document.body.appendChild(el);
    return el;
};
window.riskLibOpen = async () => {
    if (!isMaster()) return note('المكتبة للمدير العام فقط', 'error');
    ensure().classList.add('rkl-on');
    const m = M(); m.edit = null; m.gedit = null; m.aedit = null; m.pending = null;
    $('riskLibmBody').innerHTML = '<p class="rkl-empty">جاري التحميل...</p>';
    try { await loadTypes(); } catch (e) { console.error('lib load', e); note('تعذر تحميل المكتبة، تحقق من الصلاحيات', 'error'); }
    render();
};
window.riskLibClose = () => { $('riskLibMgr')?.classList.remove('rkl-on'); };

const loadTypes = async () => {
    const snap = await getDocs(COL('risk_library'));
    M().types = snap.docs.map(d => ({ key: d.id, ...d.data() }))
        .sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.label).localeCompare(String(b.label)));
};
const loadGloss = async () => {
    const snap = await getDocs(COL('risk_glossary'));
    M().gloss = snap.docs.map(d => ({ key: d.id, ...d.data() })).sort((a, b) => String(a.en).localeCompare(String(b.en)));
};
const refreshWizard = async () => { try { await window.riskLoadLibrary(); } catch (e) { /* قائمة المعالج تُحدَّث عند الفتح التالي */ } };

const render = () => {
    const m = M();
    $('riskLibmTabs').innerHTML = [['types', 'أنواع العمل', m.types ? m.types.length : ''], ['gloss', 'القاموس', m.gloss ? m.gloss.length : ''], ['audit', 'قوائم التدقيق', m.audit ? m.audit.length : ''], ['inc', 'تصنيفات الحوادث', ''], ['backup', 'نسخ احتياطي واستيراد', '']]
        .map(([k, l, n]) => `<button class="rkl-tab${m.tab === k ? ' on' : ''}" onclick="window.riskLibm.tab('${k}')">${l}${n !== '' ? ` <span>${n}</span>` : ''}</button>`).join('');
    const body = $('riskLibmBody');
    if (m.tab === 'types') body.innerHTML = m.edit ? typeForm() : typesView();
    else if (m.tab === 'gloss') body.innerHTML = m.gedit ? glossForm() : glossView();
    else if (m.tab === 'audit') body.innerHTML = m.aedit ? auditForm() : auditView();
    else if (m.tab === 'inc') body.innerHTML = incView();
    else body.innerHTML = backupView();
    if (m.tab === 'types' && !m.edit) renderTypesList();
    if (m.tab === 'gloss' && !m.gedit) renderGlossList();
};

// ---------- أنواع العمل ----------
const typesView = () => {
    const m = M(), L = window.RISK_LEVELS;
    const chip = (k, lbl, cur, fn) => `<button class="rkl-chip${cur === k ? ' on' : ''}" onclick="window.riskLibm.${fn}('${k}')">${lbl}</button>`;
    return `<div class="rkl-bar"><input id="rklQ" class="rkl-in" placeholder="ابحث في أنواع العمل" value="${_E(m.q)}" oninput="window.riskLibm.search(this.value)"><button class="rkl-pri" onclick="window.riskLibm.newType()">➕ نوع عمل جديد</button></div>
        <div class="rkl-chips">${chip('all', 'كل المستويات', m.lv, 'setLv')}${Object.keys(L).map(k => chip(k, L[k].label, m.lv, 'setLv')).join('')}</div>
        <div class="rkl-chips">${chip('all', 'الكل', m.st, 'setSt')}${chip('on', 'مفعّل', m.st, 'setSt')}${chip('off', 'معطّل', m.st, 'setSt')}</div>
        <div id="rklList"></div>`;
};
const renderTypesList = () => {
    const m = M(), L = window.RISK_LEVELS, box = $('rklList'); if (!box) return;
    const q = m.q.trim().toLowerCase();
    const all = m.types || [];
    if (m.types === null) { box.innerHTML = '<p class="rkl-empty">تعذر تحميل المكتبة. تحقق من الاتصال والصلاحيات ثم أعد الفتح.</p>'; return; }
    const rows = all.filter(t => (m.lv === 'all' || t.level === m.lv) && (m.st === 'all' || (m.st === 'on') === (t.active !== false)) && (!q || String(t.label).toLowerCase().includes(q)));
    const filtered = !!q || m.lv !== 'all' || m.st !== 'all';
    if (!all.length) { box.innerHTML = '<p class="rkl-empty">المكتبة فارغة. أضف نوع عمل، أو استورد حزمة من تبويب «نسخ احتياطي واستيراد».</p>'; return; }
    if (!rows.length) { box.innerHTML = '<p class="rkl-empty">لا نتائج مطابقة.</p>'; return; }
    box.innerHTML = rows.map(t => {
        const lv = L[t.level] || L.medium, on = t.active !== false, [en, ar] = splitLabel(t.label), i = all.indexOf(t);
        const cnt = `${(t.conditions || []).length} شرط عام` + ((t.conditionsJo || []).length ? ` · ${t.conditionsJo.length} للأردن` : '') + ((t.conditionsIntl || []).length ? ` · ${t.conditionsIntl.length} عالمي` : '');
        return `<div class="rkl-row${on ? '' : ' off'}"><div class="rkl-main"><p class="rkl-name">${_E(t.icon || '📋')} ${_E(ar)}${en ? `<small>${_E(en)}</small>` : ''}</p>
            <p class="rkl-meta"><span class="rkl-lv" style="background:${lv.color}22;color:${lv.color}">${lv.label}</span> يعتمده: ${lv.who} · ${cnt}</p></div>
            <button class="rkl-sw${on ? ' on' : ''}" onclick="window.riskLibm.toggle('${K(t.key)}')" title="${on ? 'مفعّل: يظهر في معالج التصاريح' : 'معطّل: مخفي عن المستخدمين'}"><i></i></button>
            <div class="rkl-act"><button onclick="window.riskLibm.edit('${K(t.key)}')">تعديل</button><button onclick="window.riskLibm.dup('${K(t.key)}')">نسخ</button><button onclick="window.riskLibm.del('${K(t.key)}')" class="d">حذف</button>
            ${filtered ? '' : `<button onclick="window.riskLibm.move('${K(t.key)}',-1)" ${i === 0 ? 'disabled' : ''}>▲</button><button onclick="window.riskLibm.move('${K(t.key)}',1)" ${i === all.length - 1 ? 'disabled' : ''}>▼</button>`}</div></div>`;
    }).join('');
};
const typeForm = () => {
    const e = M().edit, L = window.RISK_LEVELS;
    return `<p class="rkl-h">${e.isNew ? 'نوع عمل جديد' : 'تعديل نوع العمل'}</p>
        <div class="rkl-g2"><div><label>الاسم بالعربية *</label><input id="rklAr" class="rkl-in" value="${_E(e.ar)}"></div><div><label>الاسم بالإنجليزية</label><input id="rklEn" class="rkl-in" dir="ltr" value="${_E(e.en)}"></div></div>
        <label>الرمز</label><input id="rklIcon" class="rkl-in" value="${_E(e.icon)}" style="max-width:120px"><div class="rkl-ics">${ICONS.map(i => `<button onclick="document.getElementById('rklIcon').value='${i}'">${i}</button>`).join('')}</div>
        <label>مستوى الخطورة <small id="rklWho"></small></label><select id="rklLevel" class="rkl-in" onchange="window.riskLibm.count()">${Object.keys(L).map(k => `<option value="${k}" ${e.level === k ? 'selected' : ''}>${L[k].label}</option>`).join('')}</select>
        <label>الشروط العامة (شرط في كل سطر، 3 على الأقل) * <small id="rklCnt1"></small></label><textarea id="rklConds" rows="6" class="rkl-in" oninput="window.riskLibm.count()">${_E(e.conds)}</textarea>
        <label>🇯🇴 شروط إضافية للأردن (اختياري) <small id="rklCnt2"></small></label><textarea id="rklJo" rows="3" class="rkl-in" oninput="window.riskLibm.count()">${_E(e.jo)}</textarea>
        <label>🌍 شروط إضافية عالمية (اختياري) <small id="rklCnt3"></small></label><textarea id="rklIntl" rows="3" class="rkl-in" oninput="window.riskLibm.count()">${_E(e.intl)}</textarea>
        <div class="rkl-g2"><div><label>الترتيب (الأصغر أولاً)</label><input id="rklOrder" type="number" class="rkl-in" value="${_E(e.order)}"></div>
        <div><label>الحالة</label><label class="rkl-chk"><input id="rklActive" type="checkbox" ${e.active ? 'checked' : ''}> مفعّل (يظهر للمستخدمين في معالج التصاريح)</label></div></div>
        <div class="rkl-foot"><button class="rkl-pri" onclick="window.riskLibm.save()">حفظ</button><button class="rkl-sec" onclick="window.riskLibm.cancel()">إلغاء</button></div>`;
};
const typeEdit = (t) => {
    const m = M(), max = (m.types || []).reduce((a, x) => Math.max(a, x.order || 0), 0);
    if (!t) return { isNew: true, key: '', ar: '', en: '', icon: '📋', level: 'medium', conds: '', jo: '', intl: '', order: max + 10, active: true };
    const [en, ar] = splitLabel(t.label);
    return { isNew: false, key: t.key, ar, en, icon: t.icon || '📋', level: t.level || 'medium', conds: (t.conditions || []).join('\n'), jo: (t.conditionsJo || []).join('\n'), intl: (t.conditionsIntl || []).join('\n'), order: t.order || 0, active: t.active !== false };
};
const byKey = (k) => (M().types || []).find(t => t.key === U(k));

// ---------- القاموس ----------
const glossView = () => {
    const m = M(), C = window.RISK_GLOSS_CATS;
    return `<div class="rkl-bar"><input id="rklGq" class="rkl-in" placeholder="ابحث بالعربي أو English" value="${_E(m.gq)}" oninput="window.riskLibm.gSearch(this.value)"><button class="rkl-pri" onclick="window.riskLibm.gNew()">➕ مصطلح جديد</button></div>
        <div class="rkl-chips">${Object.keys(C).map(k => `<button class="rkl-chip${m.gc === k ? ' on' : ''}" onclick="window.riskLibm.gCat('${k}')">${_E(C[k])}</button>`).join('')}</div><div id="rklGList"></div>`;
};
const renderGlossList = () => {
    const m = M(), box = $('rklGList'); if (!box) return;
    if (!m.gloss) { box.innerHTML = '<p class="rkl-empty">جاري التحميل...</p>'; loadGloss().then(() => { render(); }).catch(() => { m.gloss = []; box.innerHTML = '<p class="rkl-empty">تعذر تحميل القاموس.</p>'; }); return; }
    const q = m.gq.trim().toLowerCase();
    const res = m.gloss.filter(g => (m.gc === 'all' || g.cat === m.gc) && (!q || (g.en + ' ' + g.ar + ' ' + (g.fr || '')).toLowerCase().includes(q)));
    if (!m.gloss.length) { box.innerHTML = '<p class="rkl-empty">القاموس فارغ. أضف مصطلحاً أو استورد حزمة.</p>'; return; }
    box.innerHTML = res.slice(0, 100).map(g => `<div class="rkl-row"><div class="rkl-main"><p class="rkl-name" dir="auto">${_E(g.en)} - ${_E(g.ar)}</p><p class="rkl-meta">${g.fr ? 'FR: ' + _E(g.fr) + ' · ' : ''}${_E((window.RISK_GLOSS_CATS[g.cat] || g.cat || ''))}</p></div>
        <div class="rkl-act"><button onclick="window.riskLibm.gEdit('${K(g.key)}')">تعديل</button><button class="d" onclick="window.riskLibm.gDel('${K(g.key)}')">حذف</button></div></div>`).join('')
        + (res.length > 100 ? `<p class="rkl-empty">يُعرض أول 100 من ${res.length}. ضيّق البحث.</p>` : '') + (res.length ? '' : '<p class="rkl-empty">لا نتائج مطابقة.</p>');
};
const glossForm = () => {
    const e = M().gedit, C = window.RISK_GLOSS_CATS;
    return `<p class="rkl-h">${e.isNew ? 'مصطلح جديد' : 'تعديل المصطلح'}</p>
        <div class="rkl-g2"><div><label>English *</label><input id="rklGen" class="rkl-in" dir="ltr" value="${_E(e.en)}"></div><div><label>العربية *</label><input id="rklGar" class="rkl-in" value="${_E(e.ar)}"></div></div>
        <div class="rkl-g2"><div><label>Français (اختياري)</label><input id="rklGfr" class="rkl-in" dir="ltr" value="${_E(e.fr)}"></div>
        <div><label>التصنيف</label><select id="rklGcat" class="rkl-in">${Object.keys(C).filter(k => k !== 'all').map(k => `<option value="${k}" ${e.cat === k ? 'selected' : ''}>${_E(C[k])}</option>`).join('')}</select></div></div>
        <div class="rkl-foot"><button class="rkl-pri" onclick="window.riskLibm.gSave()">حفظ</button><button class="rkl-sec" onclick="window.riskLibm.gCancel()">إلغاء</button></div>`;
};
const slug = (en, i) => String(en).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || ('t' + i);

// ---------- قوائم التدقيق (risk_audit) ----------
// سقف قواعد Firestore: سجل التدقيق الواحد لا يُحفظ إن تجاوزت بنوده 150 (risk_audits.items.size() <= 150)
const AU_MAX = 150;
const loadAudit = async () => {
    const snap = await getDocs(COL('risk_audit'));
    M().audit = snap.docs.map(d => ({ key: d.id, ...d.data() })).filter(c => c.letter && Array.isArray(c.items))
        .sort((a, b) => String(a.letter).localeCompare(String(b.letter)));
};
const auTotal = (skipKey) => (M().audit || []).reduce((n, c) => n + (c.key === skipKey ? 0 : c.items.length), 0);
const refreshAuditCats = async () => { try { await window.riskLoadAuditCats(); } catch (e) { /* تُحدَّث عند الفتح التالي */ } };
const auditView = () => {
    const m = M(), list = m.audit;
    if (list === null) return '<p class="rkl-empty">جاري التحميل...</p>';
    const tot = auTotal();
    const rows = list.map(c => { const [en, ar] = splitLabel(c.title); return `<div class="rkl-row"><span class="rkl-let">${_E(c.letter)}</span><div class="rkl-main"><p class="rkl-name">${_E(ar)}${en ? `<small>${_E(en)}</small>` : ''}</p><p class="rkl-meta">${c.items.length} بنداً</p></div>
        <div class="rkl-act"><button onclick="window.riskLibm.aEdit('${K(c.key)}')">تعديل</button><button class="d" onclick="window.riskLibm.aDel('${K(c.key)}')">حذف</button></div></div>`; }).join('');
    return `<div class="rkl-card"><p class="rkl-p">هذه الأقسام يراها القادة عند تدقيق مقاول أو تفتيش موقع. إن لم يوجد أي قسم هنا يستعمل التطبيق القوائم المضمّنة. <b>لا يُحفظ أي تدقيق يتجاوز مجموع بنوده ${AU_MAX} بنداً.</b></p>
        <p class="rkl-count${tot > AU_MAX ? ' bad' : ''}">${list.length} قسم · ${tot} / ${AU_MAX} بنداً</p>
        <div class="rkl-foot" style="margin-top:8px"><button class="rkl-pri" onclick="window.riskLibm.aNew()">➕ قسم جديد</button>${list.length ? '' : '<button class="rkl-sec" onclick="window.riskLibm.aSeed()">⬇️ تحميل القوائم المضمّنة للتعديل</button>'}</div></div>${rows || '<p class="rkl-empty">لا أقسام في قاعدة البيانات: التطبيق يستعمل القوائم المضمّنة حالياً.</p>'}`;
};
const auditForm = () => {
    const e = M().aedit;
    return `<p class="rkl-h">${e.isNew ? 'قسم تدقيق جديد' : 'تعديل قسم التدقيق'}</p>
        <div class="rkl-g2"><div><label>الحرف *</label><input id="rklAl" class="rkl-in" maxlength="3" dir="ltr" value="${_E(e.letter)}" style="max-width:120px;text-transform:uppercase"></div><div></div>
        <div><label>العنوان بالعربية *</label><input id="rklAar" class="rkl-in" value="${_E(e.ar)}"></div><div><label>العنوان بالإنجليزية</label><input id="rklAen" class="rkl-in" dir="ltr" value="${_E(e.en)}"></div></div>
        <label>البنود (بند في كل سطر، بصيغة English - عربي) * <small id="rklAcnt"></small></label><textarea id="rklAitems" rows="12" class="rkl-in" oninput="window.riskLibm.aCount()">${_E(e.items)}</textarea>
        <div class="rkl-foot"><button class="rkl-pri" onclick="window.riskLibm.aSave()">حفظ</button><button class="rkl-sec" onclick="window.riskLibm.aCancel()">إلغاء</button></div>`;
};

// ---------- تصنيفات الحوادث (risk_meta/incidentClasses) ----------
// المفاتيح ومن يراجع كل تصنيف ثابتة في قواعد Firestore (incNeedOk)، فيُسمح بتعديل الأسماء فقط
const INC_DEFAULT = (window.RISK_INC_CLASSES || []).map(x => ({ key: x.key, label: x.label }));
const INC_WHO = { near_miss: 'القائد', first_aid: 'القائد', medical: 'مالك الشركة', restricted: 'مالك الشركة', lti: 'مالك الشركة', property: 'مالك الشركة', environmental: 'مالك الشركة', dangerous: 'مالك الشركة', fatality: 'المدير العام' };
const incView = () => {
    const cur = window.RISK_INC_CLASSES || [];
    const rows = cur.map((c, i) => { const [en, ar] = splitLabel(c.label); return `<div class="rkl-row"><div class="rkl-main"><p class="rkl-meta" style="margin:0 0 6px" dir="ltr">${_E(c.key)} · يراجعه: ${INC_WHO[c.key] || '—'}</p>
        <div class="rkl-g2"><input id="rklIc${i}ar" class="rkl-in" style="margin:0" value="${_E(ar)}" placeholder="الاسم بالعربية"><input id="rklIc${i}en" class="rkl-in" style="margin:0" dir="ltr" value="${_E(en)}" placeholder="English name"></div></div></div>`; }).join('');
    return `<div class="rkl-card"><p class="rkl-p">هذه التصنيفات تظهر عند الإبلاغ عن حادث. <b>المفاتيح ومن يراجع كل تصنيف ثابتة في قواعد الأمان</b>، لذلك يمكنك تعديل الأسماء فقط.</p>
        <div class="rkl-foot"><button class="rkl-pri" onclick="window.riskLibm.iSave()">حفظ الأسماء</button><button class="rkl-sec" onclick="window.riskLibm.iReset()">استعادة الأسماء الأصلية</button></div></div>${rows}`;
};

// ---------- النسخ الاحتياطي والاستيراد ----------
const backupView = () => {
    const p = M().pending;
    const prev = p ? `<div class="rkl-prev"><p class="rkl-h">معاينة الاستيراد قبل الحفظ</p>
        <ul>${p.lines.map(l => `<li>${_E(l)}</li>`).join('')}</ul>
        ${p.warn.length ? `<p class="rkl-warn">تنبيهات (${p.warn.length}): ${_E(p.warn.slice(0, 6).join(' · '))}${p.warn.length > 6 ? ' ...' : ''}</p>` : ''}
        <div class="rkl-foot"><button class="rkl-pri" onclick="window.riskLibm.applyImport()">تطبيق الاستيراد (${p.ops.length} مستند)</button><button class="rkl-sec" onclick="window.riskLibm.cancelImport()">إلغاء</button></div></div>` : '';
    return `<div class="rkl-card"><p class="rkl-h">تصدير نسخة احتياطية</p><p class="rkl-p">ملف JSON يضم أنواع العمل (بحالة التفعيل) والقاموس وقوائم التدقيق وتصنيفات الحوادث والأخطار وصندوق الأدوات وقواعد المصفوفة. احتفظ به قبل أي تعديل كبير.</p><p class="rkl-p">ملاحظة: الأخطار وصندوق الأدوات والمصفوفة والتسلسل والمراجع والبوابات تُحفظ في النسخة وتُستعاد منها، لكن التطبيق لا يقرأها حالياً في أي شاشة.</p><button class="rkl-pri" onclick="window.riskLibm.exportAll()">⬇️ تصدير النسخة الاحتياطية</button></div>
        <div class="rkl-card"><p class="rkl-h">استيراد حزمة أو نسخة احتياطية</p><p class="rkl-p">تُعرض معاينة بما سيُضاف وما سيُحدَّث، ولا يُكتب شيء قبل أن تؤكد.</p><input type="file" id="rklFile" accept=".json,application/json" multiple onchange="window.riskLibm.pickFile(this)" class="rkl-file"></div>${prev}`;
};
const buildOps = (pack, now, ctx) => {
    const L = window.RISK_LEVELS, ops = [], warn = [], st = { tNew: 0, tUpd: 0, g: 0, gNew: 0, hz: 0, tb: 0, au: 0, me: 0 };
    const tKeys = new Set((M().types || []).map(t => t.key)), gKeys = new Set((M().gloss || []).map(g => g.key));
    (Array.isArray(pack.types) ? pack.types : []).forEach((t, i) => {
        if (!t || !t.key || !t.label || !Array.isArray(t.conditions) || t.conditions.length < 3) { warn.push('نوع عمل غير صالح رقم ' + (i + 1) + ' (يلزم مفتاح واسم و3 شروط)'); return; }
        ops.push([REF('risk_library', t.key), { label: String(t.label), icon: t.icon || '📋', level: L[t.level] ? t.level : 'medium', conditions: t.conditions, conditionsJo: Array.isArray(t.conditionsJo) ? t.conditionsJo : [], conditionsIntl: Array.isArray(t.conditionsIntl) ? t.conditionsIntl : [], order: Number(t.order) || 0, active: t.active !== false, updatedAt: now }]);
        tKeys.has(t.key) ? st.tUpd++ : st.tNew++;
    });
    (Array.isArray(pack.glossary) ? pack.glossary : []).forEach((g, i) => {
        if (!g || !g.en || !g.ar) { warn.push('مصطلح غير صالح رقم ' + (i + 1)); return; }
        const id = (g.cat || 'g') + '-' + slug(g.en, i);
        ops.push([REF('risk_glossary', id), { en: String(g.en), ar: String(g.ar), fr: String(g.fr || ''), cat: String(g.cat || 'general'), updatedAt: now }]);
        st.g++; if (!gKeys.has(id)) st.gNew++;
    });
    (Array.isArray(pack.hazards) ? pack.hazards : []).forEach(h => { if (h && h.key && h.name) { ops.push([REF('risk_hazards', h.key), Object.assign({}, h, { updatedAt: now })]); st.hz++; } });
    (Array.isArray(pack.toolbox) ? pack.toolbox : []).forEach(t => { if (t && t.key && t.title) { ops.push([REF('risk_toolbox', t.key), Object.assign({}, t, { updatedAt: now })]); st.tb++; } });
    if (pack.audit && Array.isArray(pack.audit.categories)) {
        pack.audit.categories.forEach(c => { if (c && c.key && Array.isArray(c.items)) { ops.push([REF('risk_audit', c.key), Object.assign({}, c, { updatedAt: now })]); st.au++; } });
        if (pack.audit.scoring) { ops.push([REF('risk_meta', 'auditScoring'), { data: pack.audit.scoring, updatedAt: now }]); st.me++; }
    }
    ['matrix', 'hierarchy', 'incidentClasses', 'incidentTemplate', 'references', 'gates'].forEach(k => { if (pack[k] !== undefined) { ops.push([REF('risk_meta', k), { data: pack[k], updatedAt: now }]); st.me++; } });
    const lines = [];
    if (st.tNew + st.tUpd) lines.push(`أنواع العمل: ${st.tNew} جديد، ${st.tUpd} سيُحدَّث`);
    if (st.g) lines.push(`القاموس: ${st.g} مصطلح (${st.gNew} جديد)`);
    if (st.hz) lines.push(`الأخطار: ${st.hz}`); if (st.tb) lines.push(`صندوق الأدوات: ${st.tb}`);
    if (st.au) lines.push(`محاور التدقيق: ${st.au}`); if (st.me) lines.push(`قواعد ومراجع: ${st.me}`);
    return { ops, warn, lines };
};

const api = window.riskLibm = {
    tab: async (k) => {
        const m = M(); m.tab = k; m.edit = null; m.gedit = null; m.aedit = null; m.pending = null; render();
        if (k === 'audit' && m.audit === null) { try { await loadAudit(); } catch (e) { console.error('audit load', e); m.audit = []; note('تعذر تحميل قوائم التدقيق', 'error'); } if (m.tab === 'audit') render(); }
    },
    // --- أنواع العمل ---
    search: (v) => { M().q = v || ''; renderTypesList(); },
    setLv: (k) => { M().lv = k; render(); }, setSt: (k) => { M().st = k; render(); },
    newType: () => { M().edit = typeEdit(null); render(); api.count(); },
    edit: (k) => { const t = byKey(k); if (!t) return; M().edit = typeEdit(t); render(); api.count(); },
    cancel: () => { M().edit = null; render(); },
    count: () => {
        const set = (id, n, min) => { const el = $(id); if (el) el.textContent = `(${n}${min ? ' / ' + min + ' على الأقل' : ''})`; };
        set('rklCnt1', lines('rklConds').length, 3); set('rklCnt2', lines('rklJo').length); set('rklCnt3', lines('rklIntl').length);
        const lv = window.RISK_LEVELS[val('rklLevel')], w = $('rklWho'); if (w && lv) w.textContent = '· يعتمده: ' + lv.who;
    },
    save: async () => {
        const m = M(), e = m.edit; if (!e || !isMaster()) return;
        const ar = val('rklAr'), en = val('rklEn'), icon = val('rklIcon') || '📋', level = val('rklLevel') || 'medium';
        const conds = lines('rklConds'), jo = lines('rklJo'), intl = lines('rklIntl'), order = Number(val('rklOrder')) || 0, active = !!$('rklActive')?.checked;
        if (!ar && !en) return note('اسم نوع العمل مطلوب', 'error');
        if (!window.RISK_LEVELS[level]) return note('مستوى الخطورة غير صالح', 'error');
        if (conds.length < 3) return note('أدخل 3 شروط عامة على الأقل', 'error');
        const label = en && ar ? en + ' - ' + ar : (ar || en);
        if ((m.types || []).some(t => t.key !== e.key && String(t.label).trim() === label)) return note('يوجد نوع عمل بالاسم نفسه', 'error');
        const key = e.isNew ? ('t' + Date.now().toString(36)) : e.key;
        try {
            await setDoc(REF('risk_library', key), { label, icon, level, conditions: conds, conditionsJo: jo, conditionsIntl: intl, order, active, updatedAt: Date.now() }, { merge: true });
            note('✅ حُفظ نوع العمل', 'success'); m.edit = null; await loadTypes(); await refreshWizard(); render();
        } catch (err) { console.error('lib save', err); note('تعذر الحفظ، تحقق من الصلاحيات', 'error'); }
    },
    toggle: async (k) => {
        const t = byKey(k); if (!t || !isMaster()) return; const on = t.active !== false;
        try { await updateDoc(REF('risk_library', t.key), { active: !on, updatedAt: Date.now() }); t.active = !on; await refreshWizard(); renderTypesList(); note(on ? 'عُطّل النوع: لن يظهر للمستخدمين' : 'فُعّل النوع', 'success'); }
        catch (err) { console.error('lib toggle', err); note('تعذر تغيير الحالة', 'error'); }
    },
    dup: async (k) => {
        const t = byKey(k); if (!t || !isMaster()) return;
        const key = 't' + Date.now().toString(36), max = (M().types || []).reduce((a, x) => Math.max(a, x.order || 0), 0);
        const copy = { label: String(t.label) + ' (نسخة)', icon: t.icon || '📋', level: t.level, conditions: t.conditions || [], conditionsJo: t.conditionsJo || [], conditionsIntl: t.conditionsIntl || [], order: max + 10, active: false, updatedAt: Date.now() };
        try { await setDoc(REF('risk_library', key), copy); await loadTypes(); render(); note('نُسخ النوع وهو معطّل حتى تراجعه وتفعّله', 'success'); }
        catch (err) { console.error('lib dup', err); note('تعذر النسخ', 'error'); }
    },
    del: (k) => {
        const t = byKey(k); if (!t || !isMaster()) return;
        window.showConfirm('حذف نوع العمل', 'سيُحذف «' + splitLabel(t.label)[1] + '» نهائياً ولن تُنشأ به تصاريح جديدة. التصاريح السابقة لا تتأثر. الأفضل «تعطيله» بدل الحذف. متابعة؟', async () => {
            try { await deleteDoc(REF('risk_library', t.key)); await loadTypes(); await refreshWizard(); render(); note('حُذف نوع العمل', 'success'); }
            catch (err) { console.error('lib del', err); note('تعذر الحذف', 'error'); }
        });
    },
    move: async (k, dir) => {
        const all = M().types || [], i = all.findIndex(t => t.key === U(k)), j = i + dir;
        if (i < 0 || j < 0 || j >= all.length || !isMaster()) return;
        const list = all.slice(); [list[i], list[j]] = [list[j], list[i]];
        try {
            const b = writeBatch(db); list.forEach((t, n) => b.update(REF('risk_library', t.key), { order: (n + 1) * 10 })); await b.commit();
            list.forEach((t, n) => { t.order = (n + 1) * 10; }); M().types = list; await refreshWizard(); renderTypesList();
        } catch (err) { console.error('lib move', err); note('تعذر تغيير الترتيب', 'error'); }
    },
    // --- القاموس ---
    gSearch: (v) => { M().gq = v || ''; renderGlossList(); }, gCat: (k) => { M().gc = k; render(); },
    gNew: () => { M().gedit = { isNew: true, key: '', en: '', ar: '', fr: '', cat: 'hse' }; render(); },
    gEdit: (k) => { const g = (M().gloss || []).find(x => x.key === U(k)); if (!g) return; M().gedit = { isNew: false, key: g.key, en: g.en || '', ar: g.ar || '', fr: g.fr || '', cat: g.cat || 'hse' }; render(); },
    gCancel: () => { M().gedit = null; render(); },
    gSave: async () => {
        const m = M(), e = m.gedit; if (!e || !isMaster()) return;
        const en = val('rklGen'), ar = val('rklGar'), fr = val('rklGfr'), cat = val('rklGcat') || 'hse';
        if (!en || !ar) return note('المصطلح بالإنجليزية والعربية مطلوب', 'error');
        const key = e.isNew ? (cat + '-' + slug(en, Date.now())) : e.key;
        if (e.isNew && (m.gloss || []).some(g => g.key === key)) return note('المصطلح موجود مسبقاً، عدّله من القائمة', 'error');
        try { await setDoc(REF('risk_glossary', key), { en, ar, fr, cat, updatedAt: Date.now() }, { merge: true }); m.gedit = null; window._risk.gloss = null; await loadGloss(); render(); note('✅ حُفظ المصطلح', 'success'); }
        catch (err) { console.error('gloss save', err); note('تعذر الحفظ', 'error'); }
    },
    gDel: (k) => {
        const g = (M().gloss || []).find(x => x.key === U(k)); if (!g || !isMaster()) return;
        window.showConfirm('حذف مصطلح', 'حذف «' + g.en + '» من القاموس؟', async () => {
            try { await deleteDoc(REF('risk_glossary', g.key)); window._risk.gloss = null; await loadGloss(); render(); note('حُذف المصطلح', 'success'); }
            catch (err) { console.error('gloss del', err); note('تعذر الحذف', 'error'); }
        });
    },
    // --- قوائم التدقيق ---
    aNew: () => { M().aedit = { isNew: true, key: '', letter: '', ar: '', en: '', items: '' }; render(); api.aCount(); },
    aEdit: (k) => { const c = (M().audit || []).find(x => x.key === U(k)); if (!c) return; const [en, ar] = splitLabel(c.title); M().aedit = { isNew: false, key: c.key, letter: c.letter, ar, en, items: c.items.join('\n') }; render(); api.aCount(); },
    aCancel: () => { M().aedit = null; render(); },
    aCount: () => { const el = $('rklAcnt'); if (!el) return; const n = lines('rklAitems').length, e = M().aedit, tot = auTotal(e && e.key) + n; el.textContent = `(${n} بنداً هنا · المجموع ${tot} / ${AU_MAX})`; },
    aSave: async () => {
        const m = M(), e = m.aedit; if (!e || !isMaster()) return;
        const letter = val('rklAl').toUpperCase(), ar = val('rklAar'), en = val('rklAen'), items = lines('rklAitems');
        if (!/^[A-Z0-9]{1,3}$/.test(letter)) return note('الحرف: من 1 إلى 3 أحرف إنجليزية أو أرقام', 'error');
        if ((m.audit || []).some(c => c.key !== e.key && String(c.letter) === letter)) return note('هذا الحرف مستخدم في قسم آخر', 'error');
        if (!ar && !en) return note('عنوان القسم مطلوب', 'error');
        if (!items.length) return note('أدخل بنداً واحداً على الأقل', 'error');
        if (items.some(x => x.length > 300)) return note('أحد البنود أطول من 300 حرف', 'error');
        const total = auTotal(e.key) + items.length;
        if (total > AU_MAX) return note(`مجموع البنود سيصبح ${total} وهو يتجاوز ${AU_MAX}؛ لن يُحفظ أي تدقيق. قلّل البنود.`, 'error');
        const title = en && ar ? en + ' - ' + ar : (ar || en), key = e.isNew ? 'cat-' + letter : e.key;
        try {
            await setDoc(REF('risk_audit', key), { letter, title, items, updatedAt: Date.now() }, { merge: true });
            m.aedit = null; await loadAudit(); await refreshAuditCats(); render(); note('✅ حُفظ قسم التدقيق', 'success');
        } catch (err) { console.error('audit save', err); note('تعذر الحفظ، تحقق من الصلاحيات', 'error'); }
    },
    aDel: (k) => {
        const c = (M().audit || []).find(x => x.key === U(k)); if (!c || !isMaster()) return;
        window.showConfirm('حذف قسم التدقيق', 'سيُحذف القسم «' + c.letter + '». إن حذفت كل الأقسام يعود التطبيق إلى القوائم المضمّنة. التدقيقات المحفوظة لا تتأثر. متابعة؟', async () => {
            try { await deleteDoc(REF('risk_audit', c.key)); await loadAudit(); await refreshAuditCats(); render(); note('حُذف القسم', 'success'); }
            catch (err) { console.error('audit del', err); note('تعذر الحذف', 'error'); }
        });
    },
    aSeed: async () => {
        if (!isMaster() || typeof window.riskAuditDefaults !== 'function') return;
        const defs = window.riskAuditDefaults();
        try {
            const b = writeBatch(db), now = Date.now();
            defs.forEach(c => b.set(REF('risk_audit', 'cat-' + c.letter), { letter: c.letter, title: c.title, items: c.items, updatedAt: now }));
            await b.commit(); await loadAudit(); await refreshAuditCats(); render(); note(`✅ حُمّل ${defs.length} قسماً للتعديل`, 'success');
        } catch (err) { console.error('audit seed', err); note('تعذر التحميل، تحقق من الصلاحيات', 'error'); }
    },
    // --- تصنيفات الحوادث ---
    iSave: async () => {
        if (!isMaster()) return;
        const cur = window.RISK_INC_CLASSES || [], data = [];
        for (let i = 0; i < cur.length; i++) {
            const ar = val('rklIc' + i + 'ar'), en = val('rklIc' + i + 'en');
            if (!ar && !en) return note('اسم التصنيف «' + cur[i].key + '» مطلوب', 'error');
            data.push({ key: cur[i].key, label: en && ar ? en + ' - ' + ar : (ar || en) });
        }
        try { await setDoc(REF('risk_meta', 'incidentClasses'), { data, updatedAt: Date.now() }); window.RISK_INC_CLASSES = data; render(); note('✅ حُفظت أسماء التصنيفات', 'success'); }
        catch (err) { console.error('inc save', err); note('تعذر الحفظ، تحقق من الصلاحيات', 'error'); }
    },
    iReset: () => {
        if (!isMaster()) return;
        window.showConfirm('استعادة الأسماء الأصلية', 'ستعود أسماء تصنيفات الحوادث إلى الأصل المضمّن. متابعة؟', async () => {
            try { await deleteDoc(REF('risk_meta', 'incidentClasses')); window.RISK_INC_CLASSES = INC_DEFAULT.map(x => ({ key: x.key, label: x.label })); render(); note('استُعيدت الأسماء الأصلية', 'success'); }
            catch (err) { console.error('inc reset', err); note('تعذرت الاستعادة', 'error'); }
        });
    },
    // --- نسخ احتياطي واستيراد ---
    exportAll: async () => {
        if (!isMaster()) return;
        try {
            const names = ['risk_library', 'risk_glossary', 'risk_hazards', 'risk_toolbox', 'risk_audit', 'risk_meta'];
            const [lib, gl, hz, tb, au, me] = await Promise.all(names.map(n => getDocs(COL(n))));
            const pack = { _meta: { app: 'ERG', kind: 'risk-library-backup', version: 1, exportedAt: new Date().toISOString() } };
            pack.types = lib.docs.map(d => { const x = d.data(); return { key: d.id, label: x.label, icon: x.icon, level: x.level, conditions: x.conditions || [], conditionsJo: x.conditionsJo || [], conditionsIntl: x.conditionsIntl || [], order: x.order || 0, active: x.active !== false }; });
            pack.glossary = gl.docs.map(d => { const x = d.data(); return { en: x.en, ar: x.ar, fr: x.fr || '', cat: x.cat || 'general' }; });
            const plain = (d) => { const x = d.data(); delete x.updatedAt; return Object.assign({ key: d.id }, x); };
            pack.hazards = hz.docs.map(plain); pack.toolbox = tb.docs.map(plain);
            const cats = au.docs.map(plain); if (cats.length) pack.audit = { categories: cats };
            me.docs.forEach(d => { const x = d.data(); if (d.id === 'auditScoring') { pack.audit = pack.audit || { categories: [] }; pack.audit.scoring = x.data; } else pack[d.id] = x.data; });
            const blob = new Blob([JSON.stringify(pack, null, 1)], { type: 'application/json' });
            const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'risk-library-backup-' + new Date().toISOString().slice(0, 10) + '.json';
            document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
            note(`✅ صُدّرت النسخة: ${pack.types.length} نوع عمل، ${pack.glossary.length} مصطلح`, 'success');
        } catch (err) { console.error('lib export', err); note('تعذر التصدير، تحقق من الصلاحيات', 'error'); }
    },
    pickFile: async (input) => {
        const files = Array.from(input.files || []); if (!files.length || !isMaster()) return;
        const m = M(); const merged = { ops: [], warn: [], lines: [] }, now = Date.now();
        // نحمّل القائمتين من الخادم لتكون عدّادات «جديد/سيُحدَّث» دقيقة
        try { await loadTypes(); } catch (e) { /* نكمل بالنسخة المحلية */ }
        try { await loadGloss(); } catch (e) { m.gloss = m.gloss || []; }
        for (const f of files) {
            let pack; try { pack = JSON.parse(await f.text()); } catch (e) { input.value = ''; return note('ملف غير صالح (JSON): ' + f.name, 'error'); }
            const r = buildOps(pack, now); merged.ops.push(...r.ops); merged.warn.push(...r.warn); merged.lines.push(...r.lines.map(l => (files.length > 1 ? f.name + ' · ' : '') + l));
        }
        input.value = '';
        if (!merged.ops.length) return note('الملف لا يحتوي بيانات صالحة', 'error');
        m.pending = merged; render();
    },
    cancelImport: () => { M().pending = null; render(); },
    applyImport: async () => {
        const m = M(), p = m.pending; if (!p || !isMaster()) return;
        try {
            for (let i = 0; i < p.ops.length; i += 400) { const b = writeBatch(db); p.ops.slice(i, i + 400).forEach(([r, d]) => b.set(r, d)); await b.commit(); }
            m.pending = null; window._risk.gloss = null; await loadTypes(); await loadGloss(); await refreshWizard(); render(); note('✅ اكتمل الاستيراد (' + p.ops.length + ' مستند)', 'success');
        } catch (err) { console.error('lib import', err); note('تعذر الاستيراد، تحقق من الصلاحيات', 'error'); }
    }
};
