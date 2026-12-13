// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { query } from '../core/firebase-sdk.js';

// ===== نافذة عرض الكود السري =====
window.showKeyAlert = (title, key) => {
    const modal = document.getElementById('keyAlertModal');
    const titleEl = document.getElementById('keyAlertTitle');
    const keyEl = document.getElementById('keyAlertValue');
if (!modal || !titleEl || !keyEl) {
        window.showNotif(`${title} — ${key}`, "success");
        return;
    }

titleEl.textContent = title;
    keyEl.textContent = key;
    modal.style.display = 'flex';
};

window.closeKeyAlert = () => {
    const m = document.getElementById('keyAlertModal');
    if (m) m.style.display = 'none';
};




// ===== البحث الموحّد بكل النظام =====
window.openCommandPalette = () => {
    const modal = document.getElementById('commandPaletteModal');
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    const input = document.getElementById('cmdPaletteInput');
    input.value = '';
    document.getElementById('cmdPaletteResults').innerHTML = `<div class="empty-state-box"><span class="es-icon">⌨️</span><p class="es-text">ابدأ الكتابة للبحث بكل النظام</p></div>`;
    setTimeout(() => input.focus(), 50);
};
window.closeCommandPalette = () => {
    document.getElementById('commandPaletteModal')?.classList.add('hidden');
};

window.runCommandSearch = (q) => {
    const query = (q || '').trim().toLowerCase();
    const results = document.getElementById('cmdPaletteResults');
    if (!results) return;
    if (query.length < 2) {
        results.innerHTML = `<div class="empty-state-box"><span class="es-icon">⌨️</span><p class="es-text">اكتب حرفين على الأقل للبحث</p></div>`;
        return;
    }

    const members = (window.teamMembers || []).filter(m => (m.name || m.Name || '').toLowerCase().includes(query)).slice(0, 5);
    const leaders = (window.subscribers || []).filter(s => (s.ownerName || '').toLowerCase().includes(query) || (s.companyName || '').toLowerCase().includes(query)).slice(0, 5);
    const companies = Object.values(window._companiesIndex || {}).filter(c => (c.name || '').toLowerCase().includes(query)).slice(0, 5);
    const materials = (window.appData || []).filter(m => (m.name || m.Name || '').toLowerCase().includes(query) || String(m.un || '').includes(query)).slice(0, 5);
    const reports = (window.allReports || []).filter(r => (r.materialName || '').toLowerCase().includes(query) || (r.memberName || '').toLowerCase().includes(query)).slice(0, 5);

    if (!members.length && !leaders.length && !companies.length && !materials.length && !reports.length) {
        results.innerHTML = `<div class="empty-state-box"><span class="es-icon">🔍</span><p class="es-text">لا نتائج مطابقة</p></div>`;
        return;
    }

    let html = '';
    if (members.length) {
        html += `<div class="cmd-result-cat">👤 الأعضاء</div>`;
        html += members.map(m => `<div class="cmd-result-item" onclick="window.cmdGoMember('${escJs(m.id)}')"><span>👤</span><span class="flex-1 text-white text-sm font-bold">${esc(m.name || m.Name)}</span></div>`).join('');
    }
    if (companies.length) {
        html += `<div class="cmd-result-cat">🏢 الشركات</div>`;
        html += companies.map(c => `<div class="cmd-result-item" onclick="window.cmdGoCompany('${escJs(c.id)}')"><span>🏢</span><span class="flex-1 text-white text-sm font-bold">${esc(c.name)} <span class="text-slate-500 text-xs">— ${c.leaders.length} قائد</span></span></div>`).join('');
    }
    if (leaders.length) {
        html += `<div class="cmd-result-cat">🎖️ القادة</div>`;
html += leaders.map(s => `<div class="cmd-result-item" onclick="window.cmdGoLeader('${escJs(s.id)}')"><span>${s.isCompanyOwner === true ? '👑' : '🎖️'}</span><span class="flex-1 text-white text-sm font-bold">${esc(s.ownerName)} <span class="text-slate-500 text-xs">— ${esc(s.companyName || '')}</span></span></div>`).join('');
    }
    if (materials.length) {
        html += `<div class="cmd-result-cat">⚠️ المواد الخطرة</div>`;
        html += materials.map(m => `<div class="cmd-result-item" onclick="window.cmdGoMaterial('${escJs(m.name || m.Name || '')}')"><span>⚠️</span><span class="flex-1 text-white text-sm font-bold">${esc(m.name || m.Name)} <span class="text-slate-500 font-mono text-xs">UN ${esc(m.un || '--')}</span></span></div>`).join('');
    }
    if (reports.length) {
        html += `<div class="cmd-result-cat">🚨 البلاغات</div>`;
        html += reports.map(r => `<div class="cmd-result-item" onclick="window.cmdGoReport()"><span>🚨</span><span class="flex-1 text-white text-sm font-bold">${esc(r.materialName || '--')} <span class="text-slate-500 text-xs">— ${esc(r.memberName || '')}</span></span></div>`).join('');
    }
    results.innerHTML = html;
};

window.cmdGoMember = (id) => { window.closeCommandPalette(); window.openWin('winTeam'); setTimeout(() => window.openMemberDetail?.(id), 300); };
window.cmdGoLeader = (id) => { window.closeCommandPalette(); window.openWin('winSubs'); setTimeout(() => window.openSubDetail?.(id), 300); };
window.cmdGoCompany = (id) => { window.closeCommandPalette(); window.coOpen(); window.coSelect(id); };
window.cmdGoMaterial = (name) => { window.closeCommandPalette(); window.openWin('winERG'); setTimeout(() => { const inp = document.getElementById('sInput'); if (inp) { inp.value = name; window.handleSearch?.(); } }, 300); };
window.cmdGoReport = () => { window.closeCommandPalette(); window.openWin('winReports'); };
