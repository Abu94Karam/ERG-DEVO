// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, doc, setDoc, query, deleteDoc, getDocs, where } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';

// ===================== تقييم مخاطر — الدفعة 9: الصور والمرفقات (بدون Firebase Storage) =====================
// تُضغط الصورة في المتصفح (حد أقصى 1280px، JPEG، حتى ~280KB) وتُحفظ كوثيقة في risk_photos مرتبطة بالحادث أو التدقيق أو الإجراء.
window.RISK_PHOTO_MAX = 6;
window.RISK_PHOTO_LIMIT = 280000;
window._risk.photos = {};

window.riskPhotoSafe = (s) => typeof s === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(s);

window.riskCompressImage = (file) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
        try {
            let scale = Math.min(1, 1280 / Math.max(img.width, img.height)), q = 0.7;
            for (let n = 0; n < 9; n++) {
                const c = document.createElement('canvas');
                c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
                c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                const out = c.toDataURL('image/jpeg', q);
                if (out.length <= window.RISK_PHOTO_LIMIT) { URL.revokeObjectURL(url); return resolve({ data: out, w: c.width, h: c.height }); }
                if (q > 0.45) q -= 0.1; else scale *= 0.8;
            }
            URL.revokeObjectURL(url); reject(new Error('too large'));
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
    img.src = url;
});

// الاستعلام يطابق ما تثبته القواعد: العضو يرى صوره فقط، والقائد/المالك صور قائده، والمدير الكل
window.riskPhotoQuery = (id, leaderId) => {
    const c = window.riskCtx(), col = collection(db, 'artifacts', appId, 'public', 'data', 'risk_photos');
    if (c.role === 'master') return query(col, where('parentId', '==', id));
    if (c.role === 'member') return query(col, where('parentId', '==', id), where('uploaderId', '==', c.uid));
    return query(col, where('parentId', '==', id), where('leaderId', '==', leaderId));
};

window.riskPhotoSection = (type, id, leaderId, canAdd) => `<div class="mt-4 rounded-xl p-3" style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.1);">
    <div class="flex items-center justify-between mb-2">${canAdd ? `<button onclick="window.riskPhotoAdd('${type}','${id}','${leaderId}')" class="px-3 py-1.5 rounded-lg text-[11px] font-black text-black" style="background:linear-gradient(135deg,#38bdf8,#7dd3fc);">📷 Add photo - إضافة صورة</button>` : '<span></span>'}<p class="text-slate-300 text-xs font-black">Photos - الصور</p></div>
    <div id="riskPh_${type}_${id}" class="flex flex-wrap gap-2"><span class="text-slate-500 text-[11px]">Loading... - جاري التحميل...</span></div></div>`;

window.riskPhotoLoad = async (type, id, leaderId) => {
    const key = type + '_' + id;
    try {
        const snap = await getDocs(window.riskPhotoQuery(id, leaderId));
        window._risk.photos[key] = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => p.parentType === type && window.riskPhotoSafe(p.data)).sort((a, b) => Number(a.slot) - Number(b.slot));
    } catch (e) { console.warn('photos load', e); window._risk.photos[key] = []; }
    const box = document.getElementById('riskPh_' + key); if (!box) return;
    const me = window.riskCtx(), list = window._risk.photos[key];
    box.innerHTML = list.length ? list.map(p => `<div style="position:relative"><img src="${p.data}" onclick="window.riskPhotoView('${type}','${id}','${p.slot}')" style="width:76px;height:76px;object-fit:cover;border-radius:10px;cursor:pointer;border:1px solid rgba(255,255,255,0.15)">${(p.uploaderId === me.uid || me.role === 'master') ? `<button onclick="window.riskPhotoDel('${type}','${id}','${p.slot}','${leaderId}')" style="position:absolute;top:-6px;left:-6px;width:20px;height:20px;border-radius:50%;background:#ef4444;color:#fff;font-size:11px;font-weight:900">✕</button>` : ''}</div>`).join('')
        : '<span class="text-slate-500 text-[11px]">No photos - لا توجد صور</span>';
};

window.riskPhotoAdd = (type, id, leaderId) => {
    const key = type + '_' + id, items = window._risk.photos[key] || [];
    if (items.length >= window.RISK_PHOTO_MAX) return window.showNotif('Maximum ' + window.RISK_PHOTO_MAX + ' photos - الحد الأقصى ' + window.RISK_PHOTO_MAX + ' صور', 'error');
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => {
        const f = inp.files && inp.files[0]; if (!f) return;
        window.showNotif('Processing photo... - جاري معالجة الصورة...', 'success');
        try {
            const r = await window.riskCompressImage(f), used = items.map(x => String(x.slot));
            const free = ['1', '2', '3', '4', '5', '6'].find(s => !used.includes(s));
            if (!free) return window.showNotif('Maximum photos reached - اكتمل عدد الصور', 'error');
            const c = window.riskCtx();
            await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_photos', id + '_' + free), {
                parentType: type, parentId: id, leaderId, slot: free, uploaderId: c.uid, uploaderName: c.name, uploaderRole: c.role,
                caption: '', data: r.data, w: r.w, h: r.h, createdAt: Date.now()
            });
            window.showNotif('✅ Photo added - أُضيفت الصورة', 'success');
            window.riskPhotoLoad(type, id, leaderId);
        } catch (e) {
            console.error('photo add', e);
            window.showNotif('Could not add the photo (size or permissions) - تعذر إضافة الصورة (الحجم أو الصلاحيات)', 'error');
        }
    };
    inp.click();
};

window.riskPhotoDel = (type, id, slot, leaderId) => {
    window.showConfirm('Delete photo - حذف الصورة', 'This photo will be deleted permanently. - ستُحذف الصورة نهائياً.', async () => {
        try {
            await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'risk_photos', id + '_' + slot));
            window.showNotif('Deleted - تم الحذف', 'success');
            window.riskPhotoLoad(type, id, leaderId);
        } catch (e) { console.error(e); window.showNotif('Could not delete, check permissions - تعذر الحذف، تحقق من الصلاحيات', 'error'); }
    });
};

window.riskPhotoView = (type, id, slot) => {
    const p = (window._risk.photos[type + '_' + id] || []).find(x => String(x.slot) === String(slot));
    if (!p || !window.riskPhotoSafe(p.data)) return;
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:10090;background:rgba(0,0,0,0.92);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:14px;';
    ov.onclick = () => ov.remove();
    const im = document.createElement('img'); im.src = p.data; im.style.cssText = 'max-width:100%;max-height:82vh;border-radius:12px;';
    const cap = document.createElement('p'); cap.style.cssText = 'color:#cbd5e1;font-size:12px;margin-top:10px;font-weight:700;';
    cap.textContent = (p.uploaderName || '') + ' · ' + window.riskFmt(p.createdAt);
    ov.appendChild(im); ov.appendChild(cap); document.body.appendChild(ov);
};

// ---------- إضافة قسم الصور إلى بطاقات الحادث والتدقيق والإجراء ----------
const _riskIncOpenPrev9 = window.riskIncOpen;
window.riskIncOpen = (id) => {
    _riskIncOpenPrev9(id);
    const i = (window._risk.incidents || []).find(x => x.id === id), c = window.riskCtx(); if (!i) return;
    const canAdd = i.requesterId === c.uid || c.role !== 'member';
    document.getElementById('riskIncDetailBody')?.insertAdjacentHTML('beforeend', window.riskPhotoSection('incident', id, i.leaderId, canAdd));
    window.riskPhotoLoad('incident', id, i.leaderId);
};
const _riskAuOpenPrev9 = window.riskAuOpen;
window.riskAuOpen = (id) => {
    _riskAuOpenPrev9(id);
    const a = (window._risk.audits || []).find(x => x.id === id); if (!a) return;
    document.getElementById('riskAuDetailBody')?.insertAdjacentHTML('beforeend', window.riskPhotoSection('audit', id, a.leaderId, window.riskCapaManager()));
    window.riskPhotoLoad('audit', id, a.leaderId);
};
const _riskCapaOpenPrev9 = window.riskCapaOpen;
window.riskCapaOpen = (id) => {
    _riskCapaOpenPrev9(id);
    const c = (window._risk.capas || []).find(x => x.id === id); if (!c) return;
    document.getElementById('riskCapaDetailBody')?.insertAdjacentHTML('beforeend', window.riskPhotoSection('capa', id, c.leaderId, window.riskCapaManager()));
    window.riskPhotoLoad('capa', id, c.leaderId);
};
