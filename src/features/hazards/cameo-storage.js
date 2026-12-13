// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, doc, setDoc, getDoc, getDocs, writeBatch } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';
import { app } from '../../core/firebase-init.js';

// ======================================================
// ⚗️ تطبيق توافق التخزين (CAMEO) — بياناته في السحابة
// المسار: artifacts/{appId}/public/data/cameo_data
// الوثائق: meta (المجموعات والترجمة والعدّادات) + أجزاء c_N و u_N و p_N
// ======================================================
const _cmDoc = (id) => doc(db, 'artifacts', appId, 'public', 'data', 'cameo_data', id);
const _cmCol = () => collection(db, 'artifacts', appId, 'public', 'data', 'cameo_data');
const _cmEl  = (id) => document.getElementById(id);

// <<PARSE_START>>
// تقسيم مصفوفة إلى أجزاء لا يتجاوز نص كل جزء الحد المحدد (حد Firestore للوثيقة 1MiB)
const cmChunk = (items, limit) => {
    const parts = []; let cur = [], len = 2;
    for (const it of items) {
        const s = JSON.stringify(it);
        if (len + s.length + 1 > limit && cur.length) { parts.push(cur); cur = []; len = 2; }
        cur.push(it); len += s.length + 1;
    }
    if (cur.length) parts.push(cur);
    return parts;
};

// استخراج ثابت (const NAME={...}) من نص ملف أداة الكاميو دون تنفيذ أي كود
const cmGrab = (text, name) => {
    const k = 'const ' + name + '=';
    const i = text.indexOf(k);
    if (i < 0) return null;
    const st = i + k.length, open = text[st];
    if (open !== '{' && open !== '[') return null;
    const close = open === '{' ? '}' : ']';
    let depth = 0, inStr = false, esc = false;
    for (let j = st; j < text.length; j++) {
        const ch = text[j];
        if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
        if (ch === '"') inStr = true;
        else if (ch === open) depth++;
        else if (ch === close && --depth === 0) return JSON.parse(text.slice(st, j + 1));
    }
    return null;
};

// يقبل: JSON بصيغة {"cameo":{...}} أو {g,c,u,p,...} أو ملف أداة الكاميو (HTML)
window.cameoParseText = (text) => {
    const t = String(text).replace(/^\uFEFF/, '').trim();
    let o;
    if (t[0] === '{') {
        const j = JSON.parse(t);
        o = j.cameo || j;
    } else {
        const D = cmGrab(t, 'D');
        if (!D) throw new Error('لم أجد بيانات CAMEO داخل الملف');
        o = { g: D.g, c: D.c, u: D.u, p: D.p, ar_g: cmGrab(t, 'AR_G') || {}, ar_gas: cmGrab(t, 'AR_GAS') || {}, ar_n: cmGrab(t, 'AR_N') || {} };
    }
    if (!o || !Array.isArray(o.c) || !Array.isArray(o.u) || !o.p || typeof o.p !== 'object' || !o.g || typeof o.g !== 'object')
        throw new Error('بنية البيانات غير صالحة (المطلوب: g و c و u و p)');
    if (o.c.length < 10 || o.u.length < 10 || Object.keys(o.p).length < 10)
        throw new Error('البيانات ناقصة أو صغيرة جداً');
    return {
        g: o.g, c: o.c, u: o.u, p: o.p,
        ar_g: o.ar_g || {}, ar_gas: o.ar_gas || {}, ar_n: o.ar_n || {},
        src: o.src || 'CAMEO Chemicals 3.1.0 (NOAA/EPA)', date: o.date || '2024-05-16'
    };
};
// <<PARSE_END>>

// ---------- تخزين محلي (IndexedDB) لتجنب إعادة التحميل ----------
const cmIdb = (mode, key, val) => new Promise((res) => {
    try {
        const rq = indexedDB.open('erg_cameo', 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
        rq.onerror = () => res(null);
        rq.onsuccess = () => {
            try {
                const tx = rq.result.transaction('kv', mode === 'get' ? 'readonly' : 'readwrite');
                const os = tx.objectStore('kv');
                const r = mode === 'get' ? os.get(key) : os.put(val, key);
                r.onsuccess = () => res(mode === 'get' ? r.result : true);
                r.onerror = () => res(null);
            } catch (e) { res(null); }
        };
    } catch (e) { res(null); }
});

// ================= واجهة الرفع (للمدير) =================
window._cameoPending = null;

window.cameoSwitchTab = (n) => {
    [1, 2].forEach(k => {
        _cmEl('cmi_pane' + k)?.classList.toggle('hidden', k !== n);
        _cmEl('cmi_tab' + k)?.setAttribute('aria-selected', k === n ? 'true' : 'false');
    });
};

window.cameoPrepare = (text, name) => {
    try {
        const o = window.cameoParseText(text);
        window._cameoPending = o;
        _cmEl('cmi_preview')?.classList.remove('hidden');
        _cmEl('cmi_pv_name').textContent = name;
        _cmEl('cmi_pv_count').textContent =
            `✅ ${o.c.length} مادة | ${o.u.length} رقم UN | ${Object.keys(o.p).length} زوج مجموعات | ${Object.keys(o.g).length} مجموعة`;
        _cmEl('cmi_upload')?.removeAttribute('disabled');
        window.showNotif('📂 تم تحليل البيانات — جاهز للرفع', 'success');
    } catch (e) {
        console.error('CAMEO parse error:', e);
        window._cameoPending = null;
        _cmEl('cmi_upload')?.setAttribute('disabled', '');
        window.showNotif('❌ ' + (e.message || 'ملف غير صالح'), 'error');
    }
};

window.cameoFileSelect = (file) => {
    if (!file) return;
    if (!/\.(json|html?)$/i.test(file.name)) { window.showNotif('⚠️ اختر ملف JSON أو ملف أداة الكاميو (HTML)', 'error'); return; }
    const r = new FileReader();
    r.onload = (e) => window.cameoPrepare(e.target.result, file.name);
    r.readAsText(file);
};

window.cameoPasteParse = () => {
    const t = (_cmEl('cmi_paste')?.value || '').trim();
    if (!t) { window.showNotif('الصق النص أولاً', 'error'); return; }
    window.cameoPrepare(t, 'نص ملصوق');
};

window.uploadCameoData = async () => {
    const o = window._cameoPending;
    if (!o) { window.showNotif('اختر ملفاً أو الصق البيانات أولاً', 'error'); return; }
    if (window.userRole !== 'master') { window.showNotif('⛔ للمدير فقط', 'error'); return; }

    const btn = _cmEl('cmi_upload'), prog = _cmEl('cmi_prog'), bar = _cmEl('cmi_bar'), txt = _cmEl('cmi_ptxt');
    prog?.classList.remove('hidden');
    btn?.setAttribute('disabled', '');

    const LIMIT = 250000; // حرف لكل جزء — آمن تحت حد 1MiB حتى مع العربية
    const mk = (k, items) => cmChunk(items, LIMIT).map((arr, i) => ({ id: k + '_' + i, k, data: { k, i, n: arr.length, json: JSON.stringify(arr) } }));
    const docs = [...mk('c', o.c), ...mk('u', o.u), ...mk('p', Object.entries(o.p))];
    const cnt = (k) => docs.filter(d => d.k === k).length;
    const meta = {
        v: 1, ver: Date.now(), src: o.src, date: o.date,
        counts: { c: o.c.length, u: o.u.length, p: Object.keys(o.p).length, g: Object.keys(o.g).length },
        parts: { c: cnt('c'), u: cnt('u'), p: cnt('p') },
        g: o.g, ar_g: o.ar_g, ar_gas: o.ar_gas, ar_n: o.ar_n
    };
    const total = docs.length + 1;
    let done = 0;
    const tick = () => { const pct = Math.round((++done / total) * 100); if (bar) bar.style.width = pct + '%'; if (txt) txt.textContent = pct + '%'; };

    try {
        for (const d of docs) { await setDoc(_cmDoc(d.id), d.data); tick(); }
        await setDoc(_cmDoc('meta'), meta); tick(); // آخر خطوة: لا تُعتمد النسخة إلا بعد اكتمال الأجزاء
        window.showNotif(`🚀 تم رفع بيانات CAMEO (${meta.counts.c} مادة في ${docs.length} جزء)`, 'success');
        window.logActivity?.('cameo_upload', `رفع بيانات CAMEO: ${meta.counts.c} مادة / ${meta.counts.p} زوج`);
        window._cameoPending = null;
        _cmEl('cmi_preview')?.classList.add('hidden');
        const f = _cmEl('cmi_file'); if (f) f.value = '';
        const ta = _cmEl('cmi_paste'); if (ta) ta.value = '';
        window.loadCameoStats();
    } catch (e) {
        console.error('CAMEO upload error:', e);
        window.showNotif('❌ فشل الرفع — تحقق من الاتصال والصلاحيات', 'error');
        btn?.removeAttribute('disabled');
    } finally {
        setTimeout(() => { prog?.classList.add('hidden'); if (bar) bar.style.width = '0%'; }, 1200);
    }
};

window.loadCameoStats = async () => {
    const set = (id, v) => { const e = _cmEl(id); if (e) e.textContent = v; };
    try {
        const s = await getDoc(_cmDoc('meta'));
        if (!s.exists()) { ['cmi_n_c', 'cmi_n_u', 'cmi_n_p'].forEach(i => set(i, '0')); set('cmi_last', 'لا توجد بيانات'); return; }
        const m = s.data();
        set('cmi_n_c', m.counts?.c ?? '--'); set('cmi_n_u', m.counts?.u ?? '--'); set('cmi_n_p', m.counts?.p ?? '--');
        set('cmi_last', m.ver ? new Date(m.ver).toLocaleString('ar') : '--');
    } catch (e) { console.error(e); ['cmi_n_c', 'cmi_n_u', 'cmi_n_p', 'cmi_last'].forEach(i => set(i, '--')); }
};

window.deleteCameoData = async () => {
    if (window.userRole !== 'master') { window.showNotif('⛔ للمدير فقط', 'error'); return; }
    if (!confirm('سيتم حذف جميع بيانات الكاميو من السحابة نهائياً. هل أنت متأكد؟')) return;
    try {
        const snap = await getDocs(_cmCol());
        let b = writeBatch(db), n = 0;
        for (const d of snap.docs) { b.delete(d.ref); if (++n % 450 === 0) { await b.commit(); b = writeBatch(db); } }
        await b.commit();
        await cmIdb('put', 'data', null);
        window._cm = { ver: null };
        window.showNotif(`🗑️ تم حذف ${n} وثيقة من بيانات الكاميو`, 'success');
        window.logActivity?.('cameo_delete', 'حذف بيانات CAMEO من السحابة');
        window.loadCameoStats();
    } catch (e) { console.error(e); window.showNotif('❌ فشل الحذف', 'error'); }
};

// ================= تطبيق الفحص (للمدير والقادة المصرّح لهم) =================
(() => {
    const $q = (s) => document.querySelector('#winCameo ' + s);
    const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const HZ = { C: 'نواتج مسببة للتآكل', E: 'نواتج قد تنفجر أو تتحسس للصدمة', F: 'نواتج قابلة للاشتعال', G: 'غازات وضغط', R1: 'تفاعل ناشر للحرارة', R2: 'نواتج غير مستقرة بالحرارة', R3: 'تفاعل شديد أو انفجاري', R4: 'بلمرة قد تشتد', T: 'نواتج سامة', UR: 'خطر محتمل غير معروف', X: 'احتمال تعرض للإشعاع' };
    const SP = { 101: 'شديد الاشتعال', 102: 'متفجر', 103: 'قابل للبلمرة', 104: 'مؤكسد قوي', 105: 'مختزل قوي', 106: 'نشاط حفزي معروف', 107: 'يتفاعل مع الماء', 108: 'يتفاعل مع الهواء', 109: 'يشتعل تلقائياً', 110: 'يتحلل بالحرارة (دون 120°م)', 111: 'يكوّن بيروكسيدات', 400: 'مادة مشعة' };
    const VT = ['متوافق حسب CAMEO: لا توجد مخاطر تفاعل معروفة بين المجموعتين', 'احذر: توجد مخاطر تفاعل محتملة، افصلهما وراجع التفاصيل', 'غير متوافق: لا يجوز تخزينهما معاً', 'غير محدد: لا توجد بيانات مجموعات لإحدى المادتين'];
    const VC = ['cm-ok', 'cm-warn', 'cm-bad', 'cm-unk'];
    const CL = ['متوافق', 'حذر', 'غير متوافق'], CC = ['cm-ok', 'cm-warn', 'cm-bad'];

    let G = {}, PAIRS = {}, AR_G = {}, AR_GAS = {}, AR_N = {}, chems = [], unMap = {}, index = [];
    let P1 = null, P2 = null, W = [], sel = null, wired = false;
    window._cm = window._cm || { ver: null };

    const gn = (id) => esc(AR_G[id] || G[id]);

    function toItem(e) {
        if (e.t == 'gr') return { label: 'مجموعة: ' + (AR_G[e.id] || G[e.id]), g: new Set([e.id]), sp: new Set(), note: '', link: e.id };
        const cs = e.t == 'un' ? (unMap[e.u] || []) : [e.c], g = new Set(), sp = new Set();
        cs.forEach(c => { c.g.forEach(x => g.add(x)); c.s.forEach(x => sp.add(x)); });
        let note = '';
        if (e.t == 'un') {
            if (!cs.length) note = 'لا توجد مادة مرتبطة بهذا الرقم في قاعدة CAMEO، لا يمكن الحكم.';
            else if (cs.length > 1) note = 'يضم هذا الرقم ' + cs.length + ' مواد، دُمجت مجموعاتها كلها (أسوأ حالة): ' + cs.slice(0, 6).map(c => c.n).join('، ') + (cs.length > 6 ? '...' : '') + (cs.length > 8 ? ' — النتيجة واسعة جداً، اختر مادة محددة للدقة.' : '');
        }
        return { label: e.label, g, sp, note, n: cs.length };
    }

    function search(q) {
        q = q.trim().toLowerCase().replace(/^un\s*/, '');
        if (q.length < 2 && !/^\d/.test(q)) return [];
        const num = /^\d+$/.test(q); let out = [];
        for (const e of index) {
            if (num && e.t == 'un' && e.u.toString().startsWith(q)) { out.push([0, e]); }
            else if (!num || e.t != 'un') { const i = e.s.indexOf(q); if (i >= 0) out.push([i == 0 ? 1 : 2, e]); }
            if (out.length > 400) break;
        }
        out.sort((a, b) => a[0] - b[0] || a[1].label.length - b[1].label.length);
        return out.slice(0, 12).map(x => x[1]);
    }

    function combo(host, ph, pick) {
        host.innerHTML = '<input placeholder="' + ph + '" autocomplete="off"><div class="cm-sug" hidden></div>';
        const inp = host.firstChild, box = host.lastChild; let list = [], cur = -1;
        const close = () => { box.hidden = true; cur = -1; };
        const choose = (e) => { pick(toItem(e)); inp.value = ''; close(); };
        inp.oninput = () => { list = search(inp.value); box.innerHTML = list.map((e, i) => '<div data-i="' + i + '">' + esc(e.label) + '</div>').join(''); box.hidden = !list.length; };
        box.onmousedown = (ev) => { const d = ev.target.closest('[data-i]'); if (d) choose(list[+d.dataset.i]); };
        inp.onkeydown = (ev) => {
            const k = ev.key;
            if (k == 'ArrowDown' || k == 'ArrowUp') { cur = Math.max(0, Math.min(list.length - 1, cur + (k == 'ArrowDown' ? 1 : -1))); [...box.children].forEach((d, i) => d.classList.toggle('on', i == cur)); ev.preventDefault(); }
            else if (k == 'Enter' && list.length) { choose(list[Math.max(0, cur)]); }
            else if (k == 'Escape') close();
        };
        inp.onblur = () => setTimeout(close, 150);
    }

    function cmp(A, B) {
        const r = [];
        for (const a of A.g) for (const b of B.g) {
            const k = a <= b ? a + '-' + b : b + '-' + a, x = PAIRS[k];
            if (x) r.push({ a, b, c: x[0], h: x[1] || [], gas: x[2] || '', doc: x[3] || '' });
        }
        return r.sort((x, y) => y.c - x.c);
    }
    function verdict(A, B, rows) { const w = rows.length ? rows[0].c : -1; if (w > 0) return w; if (!A.g.size || !B.g.size) return 3; return 0; }

    function card(it) {
        if (!it) return '';
        return '<div class="cm-item"><b>' + esc(it.label) + '</b>' + (it.note ? '<div class="cm-note">' + esc(it.note) + '</div>' : '') +
            '<div>' + [...it.g].map(g => '<span class="cm-chip">' + gn(g) + '</span>').join('') +
            [...it.sp].filter(s => SP[s]).map(s => '<span class="cm-chip cm-sp">' + SP[s] + '</span>').join('') +
            (!it.g.size ? '<span class="cm-note">لا مجموعات تفاعلية مسجلة</span>' : '') + '</div></div>';
    }

    function rowsHtml(rows, all) {
        const r = all ? rows : rows.filter(x => x.c > 0);
        if (!r.length) return '<p class="cm-hint">لا توجد أزواج مجموعات خطرة.</p>';
        return r.map(x => '<details' + (x.c == 2 ? ' open' : '') + '><summary><span class="cm-badge ' + CC[x.c] + '">' + CL[x.c] + '</span> <span class="cm-pr">' + gn(x.a) + ' ⟷ ' + gn(x.b) + '</span></summary><div>' +
            x.h.map(h => '<span class="cm-chip cm-h">' + (HZ[h] || esc(h)) + '</span>').join('') +
            (x.gas ? '<div class="cm-hint cm-pr">الغازات الناتجة: ' + esc(x.gas.split('|').map(g => AR_GAS[g] || g).join('، ')) + '</div>' : '') +
            (x.doc ? '<div class="cm-dx"><div class="cm-ar cm-hint">اضغط لعرض الشرح العلمي مترجماً.</div><details class="cm-o"><summary>عرض النص الأصلي (إنجليزي)</summary><div class="cm-doc">' + esc(x.doc) + '</div></details></div>' : '') +
            '</div></details>').join('');
    }

    function sp2(A, B) {
        const s = [...new Set([...A.sp, ...B.sp])].filter(x => SP[x]);
        return s.length ? '<div class="cm-card"><b>خصائص خاصة تستدعي مراجعة SDS:</b> ' + s.map(x => '<span class="cm-chip cm-sp">' + SP[x] + '</span>').join('') + '</div>' : '';
    }

    function rPair() {
        const out = $q('#cm_rp');
        if (!P1 || !P2) { out.innerHTML = card(P1) + card(P2) + '<p class="cm-hint">اختر المادة ' + (P1 ? 'الثانية' : 'الأولى') + ' لعرض النتيجة.</p>'; return; }
        const rows = cmp(P1, P2), v = verdict(P1, P2, rows);
        out.innerHTML = '<div class="cm-verdict ' + VC[v] + '">' + VT[v] + '</div>' + card(P1) + card(P2) + sp2(P1, P2) + '<div class="cm-card"><b>تفاصيل أزواج المجموعات</b>' + rowsHtml(rows) + '</div>';
    }

    function rWare() {
        $q('#cm_wl').innerHTML = W.map((it, i) => '<div class="cm-item"><button class="cm-x" data-r="' + i + '" aria-label="حذف">✕</button> <b>' + esc(it.label) + '</b>' + (it.g.size ? '' : ' <span class="cm-note">بلا مجموعات</span>') + '</div>').join('');
        if (W.length < 2) { $q('#cm_rw').innerHTML = '<p class="cm-hint">أضف مادتين على الأقل.</p>'; return; }
        let bad = 0, warn = 0, unk = 0, h = '<div class="cm-card cm-wrap"><table class="cm-mx"><tr><th></th>' + W.map((_, i) => '<th>' + (i + 1) + '</th>').join('') + '</tr>';
        W.forEach((a, i) => {
            h += '<tr><th title="' + esc(a.label) + '">' + (i + 1) + '. ' + esc(a.label.slice(0, 26)) + '</th>';
            W.forEach((b, j) => {
                if (i == j) { h += '<td>–</td>'; return; }
                const v = verdict(a, b, cmp(a, b));
                if (i < j) { v == 2 ? bad++ : v == 1 ? warn++ : v == 3 ? unk++ : 0; }
                h += '<td class="' + VC[v] + '" data-p="' + i + ',' + j + '">' + ['✓', '!', '✕', '؟'][v] + '</td>';
            });
            h += '</tr>';
        });
        $q('#cm_rw').innerHTML = '<div class="cm-verdict ' + (bad ? 'cm-bad' : warn ? 'cm-warn' : unk ? 'cm-unk' : 'cm-ok') + '">' +
            (bad ? bad + ' زوج غير متوافق' : warn ? warn + ' زوج يحتاج حذراً' : unk ? 'بيانات ناقصة' : 'لا تعارض معروف') + (bad && warn ? '، و' + warn + ' بحذر' : '') + '</div>' +
            h + '</table></div><div id="cm_wd"></div><button type="button" class="cm-pb" onclick="window.print()">طباعة</button>';
        if (sel) showW(...sel);
    }
    function showW(i, j) {
        sel = [i, j]; const a = W[i], b = W[j], rows = cmp(a, b);
        const wd = $q('#cm_wd'); if (!wd) return;
        wd.innerHTML = '<div class="cm-card"><b>' + esc(a.label) + ' ⟷ ' + esc(b.label) + '</b>' + rowsHtml(rows) + sp2(a, b) + '</div>';
    }

    // ---------- الترجمة التلقائية للشرح العلمي (Translator API في Edge) ----------
    const TR = { t: null, q: Promise.resolve() };
    async function getTr() {
        if (TR.t) return TR.t;
        if (!('Translator' in self)) throw 0;
        const o = { sourceLanguage: 'en', targetLanguage: 'ar' };
        const a = await Promise.race([Translator.availability(o), new Promise(r => setTimeout(() => r('unavailable'), 8000))]);
        if (a === 'unavailable') throw 0;
        if (a !== 'available') document.querySelectorAll('#winCameo .cm-dx .cm-ar').forEach(x => x.textContent = 'جارٍ تحميل نموذج الترجمة لأول مرة (يلزم الإنترنت)، وقد يستغرق دقائق...');
        TR.t = await Translator.create(o);
        return TR.t;
    }
    function trDoc(el) {
        if (el.dataset.done) return; el.dataset.done = 1;
        const out = el.querySelector('.cm-ar'); out.textContent = 'جارٍ الترجمة إلى العربية...';
        TR.q = TR.q.then(async () => {
            try {
                const t = await getTr(), ps = el.querySelector('.cm-doc').textContent.split('\n').filter(s => s.trim());
                let h = '', n = 0;
                for (const p of ps) {
                    const i = p.lastIndexOf(' ('), tl = i > 0 ? p.slice(i) : '', ref = /\d{4}/.test(tl) && /\)\.?\s*$/.test(tl) ? tl : '', main = ref ? p.slice(0, i) : p;
                    h += '<p>' + esc(await t.translate(main)) + (ref ? ' <span class="cm-ref">' + esc(ref.trim()) + '</span>' : '') + '</p>';
                    out.className = 'cm-ar'; out.innerHTML = h + '<div class="cm-hint">جارٍ ترجمة الباقي... (' + (++n) + ' من ' + ps.length + ')</div>';
                }
                out.innerHTML = h + '<div class="cm-hint">ترجمة آلية فورية على جهازك، وللتحقق افتح النص الأصلي أدناه.</div>';
            } catch (e) {
                console.log('خطأ الترجمة:', e);
                out.className = 'cm-ar cm-note'; out.textContent = 'تعذرت الترجمة التلقائية في هذا المتصفح، النص الأصلي بالإنجليزية أدناه.';
                const d = el.querySelector('details.cm-o'); if (d) d.open = true;
            }
        });
    }
    function autoTr() { document.querySelectorAll('#winCameo details[open] .cm-dx:not([data-done])').forEach(trDoc); }

    // ---------- بناء الواجهة من البيانات ----------
    function wire() {
        if (wired) return; wired = true;
        const root = $q('#cm_app');
        new MutationObserver(autoTr).observe(root, { childList: true, subtree: true });
        root.addEventListener('toggle', (e) => { if (e.target.tagName == 'DETAILS' && e.target.open) autoTr(); }, true);
        $q('#cm_ware').onclick = (e) => {
            const r = e.target.closest('[data-r]'), p = e.target.closest('[data-p]');
            if (r) { W.splice(+r.dataset.r, 1); sel = null; rWare(); }
            else if (p) showW(...p.dataset.p.split(',').map(Number));
        };
        $q('#cm_tabs').querySelectorAll('button').forEach(b => b.onclick = () => {
            $q('#cm_tabs').querySelectorAll('button').forEach(x => x.setAttribute('aria-selected', x == b ? 'true' : 'false'));
            ['cm_pair', 'cm_one', 'cm_ware'].forEach(m => { $q('#' + m).hidden = m != b.dataset.m; });
        });
    }

    function build(d) {
        G = d.g; PAIRS = d.p; AR_G = d.ar_g || {}; AR_GAS = d.ar_gas || {}; AR_N = d.ar_n || {};
        chems = d.c.map(([id, n, g, s, u, cas]) => ({ id, n, g, s, u, cas }));
        unMap = {}; chems.forEach(c => c.u.forEach(u => (unMap[u] ??= []).push(c)));
        index = [];
        d.u.forEach(([u, n, syn]) => index.push({ t: 'un', u, label: 'UN ' + u + ' — ' + (AR_N[u] ? AR_N[u] + ' — ' : '') + n, s: (u + ' ' + syn + ' ' + (AR_N[u] || '')).toLowerCase() }));
        chems.forEach(c => index.push({ t: 'ch', c, label: c.n + (c.cas ? ' (' + c.cas + ')' : ''), s: (c.n + ' ' + c.cas).toLowerCase() }));
        Object.entries(G).forEach(([id, n]) => index.push({ t: 'gr', id: +id, label: 'مجموعة: ' + (AR_G[id] || n), s: (n + ' ' + (AR_G[id] || '')).toLowerCase() }));
        P1 = P2 = null; W = []; sel = null;
        wire();

        combo($q('#cm_a1'), 'مثال: 1090 أو Acetone', i => { P1 = i; rPair(); });
        combo($q('#cm_a2'), 'مثال: 1789 أو hydrochloric', i => { P2 = i; rPair(); });
        combo($q('#cm_b1'), 'رقم UN أو مادة أو مجموعة', window._cmPickOne = it => {
            const res = Object.keys(G).map(Number).map(id => { const rows = cmp(it, { g: new Set([id]) }); return { id, rows, c: rows.length ? rows[0].c : 0 }; });
            const sec = (c, t, open) => {
                const l = res.filter(x => x.c == c);
                return '<details' + (open ? ' open' : '') + '><summary><span class="cm-badge ' + CC[c] + '">' + t + '</span> ' + l.length + ' مجموعة</summary><div>' +
                    l.map(x => c ? '<details><summary class="cm-pr">' + gn(x.id) + '</summary><div>' + rowsHtml(x.rows) + '</div></details>' : '<div class="cm-pr">' + gn(x.id) + '</div>').join('') + '</div></details>';
            };
            $q('#cm_ro').innerHTML = card(it) + sp2(it, { sp: new Set() }) + '<div class="cm-card">' +
                (it.g.size ? sec(2, 'لا تُخزَّن معها', 1) + sec(1, 'بحذر وبفصل', 0) + sec(0, 'لا تعارض معروف', 0) : '<p class="cm-note">لا توجد مجموعات تفاعلية لهذه المادة، لا يمكن الحكم.</p>') + '</div>';
        });
        combo($q('#cm_c1'), 'أضف رقم UN أو مادة', it => { if (W.length < 25) { W.push(it); rWare(); } });

        $q('#cm_rp').innerHTML = ''; $q('#cm_ro').innerHTML = ''; rWare();
        $q('#cm_ft').textContent = 'المصدر: بيانات ' + (d.src || 'CAMEO Chemicals') + '، وتاريخ استيرادها ' + (d.date || '') + '. هذه الأداة إرشادية وتعتمد على التنبؤ بتفاعل المجموعات عند الخلط، ولا تغني عن ورقة بيانات السلامة (SDS) وقواعد الفصل المحلية وظروف التخزين الفعلية. المواد المعروفة بمجموعاتها فقط تُقيَّم، وغياب البيانات لا يعني التوافق.';
        window._cm.ver = d.ver;
    }

    async function fetchAll(meta) {
        const part = async (k, n) => {
            const ds = await Promise.all(Array.from({ length: n }, (_, i) => getDoc(_cmDoc(k + '_' + i))));
            return ds.flatMap(s => { if (!s.exists()) throw new Error('جزء ناقص: ' + s.id); return JSON.parse(s.data().json); });
        };
        const [c, u, pe] = await Promise.all([part('c', meta.parts.c), part('u', meta.parts.u), part('p', meta.parts.p)]);
        return { ver: meta.ver, src: meta.src, date: meta.date, g: meta.g, ar_g: meta.ar_g, ar_gas: meta.ar_gas, ar_n: meta.ar_n, c, u, p: Object.fromEntries(pe) };
    }

    // نقطة الدخول عند فتح النافذة: تحقق خفيف من الإصدار (قراءة واحدة) ثم استخدام النسخة المخزنة إن لم تتغير
    window.initCameo = async () => {
        const st = _cmEl('cm_status'), app = _cmEl('cm_app');
        const say = (h) => { st.innerHTML = h; st.classList.remove('hidden'); app.hidden = true; };
        const show = () => { st.classList.add('hidden'); app.hidden = false; };
        let meta = null;
        try {
            say('⏳ جارٍ فحص بيانات التوافق...');
            const ms = await getDoc(_cmDoc('meta'));
            if (!ms.exists()) {
                say('لا توجد بيانات كاميو في السحابة بعد.' + (window.userRole === 'master' ? ' ارفعها من «رفع البيانات ← رفع بيانات CAMEO».' : ' تواصل مع الإدارة.'));
                return;
            }
            meta = ms.data();
        } catch (e) {
            // بلا اتصال: نستخدم النسخة المخزنة محلياً إن وُجدت
            const cached = await cmIdb('get', 'data');
            if (cached) { if (window._cm.ver !== cached.ver) build(cached); show(); return; }
            console.error('Cameo meta error', e);
            say('❌ تعذّر الوصول لبيانات التوافق. تحقق من الاتصال والصلاحيات.');
            return;
        }
        try {
            if (window._cm.ver !== meta.ver) {
                let data = await cmIdb('get', 'data');
                if (!data || data.ver !== meta.ver) {
                    say('⏳ جارٍ تحميل بيانات التوافق من السحابة (مرة واحدة فقط)...');
                    data = await fetchAll(meta);
                    await cmIdb('put', 'data', data);
                }
                build(data);
            }
            show();
        } catch (e) {
            console.error('Cameo load error', e);
            say('❌ تعذّر تحميل بيانات التوافق. حاول مجدداً أو تواصل مع الإدارة.');
        }
    };

    // فتح الكاميو مباشرة على مادة برقم UN (يُستدعى من بطاقة مادة ERG)
    window.cameoOpenUN = async (un) => {
        if (!window.cameoAllowed || !window.cameoAllowed()) { window.showNotif('⛔ هذه الميزة غير مفعّلة في باقتك', 'error'); return; }
        const n = String(un).replace(/\D/g, '').replace(/^0+/, '');
        if (!n) { window.showNotif('لا يوجد رقم UN صالح لهذه المادة', 'error'); return; }
        window.openWin('winCameo');
        for (let i = 0; i < 60 && !(window._cm && window._cm.ver && index.length); i++) await new Promise(r => setTimeout(r, 250));
        const target = index.find(e => e.t === 'un' && String(e.u).replace(/^0+/, '') === n);
        if (!target) { window.showNotif('هذه المادة غير موجودة في قاعدة CAMEO (UN ' + un + ')', 'error'); return; }
        $q('#cm_tabs button[data-m="cm_one"]')?.click();
        window._cmPickOne(toItem(target));
    };
})();

// ================= الصلاحيات وربط فتح النوافذ =================
const _openWinBeforeCameo = window.openWin;
window.cameoAllowed = () => { const r = window.userRole; return r === 'master' || (r === 'leader' && (!window.myFeatures || window.myFeatures.cameo === true)); };
window.openWin = (id) => {
    const role = window.userRole;
    if (id === 'winCameo') {
        const allowed = role === 'master' || (role === 'leader' && (!window.myFeatures || window.myFeatures.cameo === true));
        if (!allowed) { window.showNotif('⛔ هذه الميزة غير مفعّلة في باقتك', 'error'); return; }
    }
    if ((id === 'winUploadHub' || id === 'winImportCameo') && role !== 'master') {
        window.showNotif('⛔ هذه الصفحة للمدير فقط', 'error'); return;
    }
    _openWinBeforeCameo(id);
    if (id === 'winCameo') setTimeout(window.initCameo, 50);
    if (id === 'winImportCameo') setTimeout(window.loadCameoStats, 300);
};
