// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, onSnapshot, query, where } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';

// ===== تصدير سجل البلاغات PDF =====
window.exportReportsPDF = () => {
    const reports = window.allReports || [];
    if (reports.length === 0) return window.showNotif("لا توجد بلاغات للتصدير", "error");

    const now = new Date();
    const dateStr = now.toLocaleDateString('ar-SA', { year: 'numeric', month: 'long', day: 'numeric' });
    const timeStr = now.toLocaleTimeString('ar-SA');
    const high = reports.filter(r => r.priority === 'high').length;
    const normal = reports.filter(r => r.priority === 'normal').length;

    const rows = reports.map((r, i) => `
        <tr style="background:${i % 2 === 0 ? '#0a0f1d' : '#050810'}">
            <td style="padding:10px;border:1px solid #1e293b;color:#94a3b8;font-size:11px;text-align:center">${i + 1}</td>
            <td style="padding:10px;border:1px solid #1e293b;color:#fff;font-weight:900">${esc(r.materialName || '--')} / UN ${esc(r.un || '--')}</td>
            <td style="padding:10px;border:1px solid #1e293b;color:#94a3b8">${esc(r.memberName || '--')}</td>
            <td style="padding:10px;border:1px solid #1e293b;text-align:center">
                <span style="background:${r.priority === 'high' ? '#991b1b' : '#14532d'};color:${r.priority === 'high' ? '#fca5a5' : '#86efac'};padding:3px 10px;border-radius:999px;font-size:10px;font-weight:900">
                    ${r.priority === 'high' ? '⚠️ عاجل' : '✅ عادي'}
                </span>
            </td>
            <td style="padding:10px;border:1px solid #1e293b;color:#94a3b8;font-size:10px">
                ${r.coords ? `${r.coords.lat.toFixed(4)}° / ${r.coords.lng.toFixed(4)}°` : 'غير متاح'}
            </td>
            <td style="padding:10px;border:1px solid #1e293b;color:#64748b;font-size:10px">
                ${new Date(r.timestamp).toLocaleString('ar-SA')}
            </td>
        </tr>
    `).join('');

    const html = `
        <!DOCTYPE html>
        <html dir="rtl">
        <head>
            <meta charset="UTF-8">
            <style>
                * { font-family: 'Segoe UI', Arial, sans-serif; margin: 0; padding: 0; box-sizing: border-box; }
                body { background: #020205; color: #fff; padding: 40px; }
                .header { text-align: center; margin-bottom: 40px; border-bottom: 3px solid #6366f1; padding-bottom: 30px; }
                .logo { font-size: 48px; margin-bottom: 10px; }
                h1 { font-size: 28px; font-weight: 900; letter-spacing: 4px; color: #6366f1; text-transform: uppercase; }
                h2 { font-size: 14px; color: #475569; margin-top: 6px; letter-spacing: 2px; }
                .meta { color: #64748b; font-size: 12px; margin-top: 8px; }
                .stats { display: flex; gap: 20px; justify-content: center; margin: 30px 0; }
                .stat { background: #0f172a; border: 1px solid #1e293b; border-radius: 16px; padding: 16px 30px; text-align: center; }
                .stat-num { font-size: 32px; font-weight: 900; }
                .stat-lbl { font-size: 11px; color: #64748b; margin-top: 4px; text-transform: uppercase; letter-spacing: 1px; }
                table { width: 100%; border-collapse: collapse; margin-top: 20px; }
                thead tr { background: #1e1b4b; }
                thead th { padding: 14px 10px; color: #818cf8; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; border: 1px solid #312e81; }
                .footer { text-align: center; margin-top: 40px; color: #334155; font-size: 11px; border-top: 1px solid #1e293b; padding-top: 20px; }


/* أنيميشن الانتقال بين النوافذ */
.app-window {
    animation: fadeSlideIn 0.3s ease forwards;
}
@keyframes fadeSlideIn {
    from { opacity: 0; transform: translateY(12px); }
    to   { opacity: 1; transform: translateY(0); }
}
.app-window.hidden {
    animation: none;
}

/* الشريط العلوي */
#mainNav {
    top: var(--safe-top);
    height: calc(4rem + var(--safe-top));
    padding-top: var(--safe-top);
    background:
        linear-gradient(90deg, rgba(220,38,38,0.08) 0%, transparent 30%),
        linear-gradient(270deg, rgba(37,99,235,0.06) 0%, transparent 30%),
        rgba(10, 15, 30, 0.85);
    -webkit-backdrop-filter: blur(24px);
    backdrop-filter: blur(24px);
    border-bottom: 1px solid rgba(255,255,255,0.07);
}


/* شريط علوي ذهبي للمدير */
body[data-role="master"] #mainNav {
    background:
        linear-gradient(90deg, rgba(245,158,11,0.12) 0%, transparent 30%),
        linear-gradient(270deg, rgba(220,38,38,0.08) 0%, transparent 30%),
        rgba(15, 12, 5, 0.88);
    border-bottom-color: rgba(245,158,11,0.15);
}

/* شريط علوي أخضر للقائد */
body[data-role="leader"] #mainNav {
    background:
        linear-gradient(90deg, rgba(16,185,129,0.12) 0%, transparent 30%),
        linear-gradient(270deg, rgba(6,182,212,0.08) 0%, transparent 30%),
        rgba(5, 15, 8, 0.88);
    border-bottom-color: rgba(16,185,129,0.15);
}

/* شريط علوي سيان للعضو */
body[data-role="member"] #mainNav {
    background:
        linear-gradient(90deg, rgba(6,182,212,0.12) 0%, transparent 30%),
        linear-gradient(270deg, rgba(37,99,235,0.08) 0%, transparent 30%),
        rgba(5, 10, 20, 0.88);
    border-bottom-color: rgba(6,182,212,0.15);
}


#leaderFilterSelect option {
    background: #1e1b3a;
    color: white;
    font-weight: bold;
    padding: 8px;
}
#leaderFilterSelect {
    background: #1e1b3a;
}

            </style>
        </head>
        <body>
            <div class="header">
                <div class="logo">🛡️</div>
                <h1>ERG SYSTEM</h1>
                <h2>سجل البلاغات الميدانية — Field Reports Log</h2>
                <div class="meta">${dateStr} — ${timeStr}</div>
            </div>
            <div class="stats">
                <div class="stat">
                    <div class="stat-num" style="color:#f87171">${high}</div>
                    <div class="stat-lbl">بلاغات عاجلة</div>
                </div>
                <div class="stat">
                    <div class="stat-num" style="color:#4ade80">${normal}</div>
                    <div class="stat-lbl">بلاغات عادية</div>
                </div>
                <div class="stat">
                    <div class="stat-num" style="color:#818cf8">${reports.length}</div>
                    <div class="stat-lbl">إجمالي البلاغات</div>
                </div>
            </div>
            <table>
                <thead>
                    <tr>
                        <th>#</th>
                        <th>المادة / UN</th>
                        <th>العضو</th>
                        <th>الأولوية</th>
                        <th>الإحداثيات</th>
                        <th>التوقيت</th>
                    </tr>
                </thead>
                <tbody>${rows}</tbody>
            </table>
            <div class="footer">
                ERG SYSTEM — Emergency Response System — تقرير سري للاستخدام الرسمي فقط
            </div>
        </body>
        </html>
    `;

    const opt = {
        margin: 10,
        filename: `ERG_REPORTS_${Date.now()}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, backgroundColor: '#020205' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' }
    };

    html2pdf().set(opt).from(html).save()
        .then(() => window.showNotif("✅ تم تصدير سجل البلاغات PDF", "success"))
        .catch(() => window.showNotif("فشل في التصدير", "error"));
};




// ===== مشاركة بلاغ عبر واتساب =====
window.shareReportWhatsApp = (index) => {
    const r = window.allReports[index];
    if (!r) return;

    const date = new Date(r.timestamp).toLocaleString('ar-SA');
    const coords = r.coords 
        ? `https://maps.google.com/?q=${r.coords.lat},${r.coords.lng}` 
        : 'غير متاح';
    const priority = r.priority === 'high' ? '🔴 عاجل' : '🟢 عادي';

    const msg = `
🚨 *بلاغ ميداني — ERG SYSTEM*
━━━━━━━━━━━━━━━━
🧪 *المادة:* ${r.materialName || '--'} (UN ${r.un || '--'})
👤 *المصدر:* ${r.memberName || 'غير معروف'}
${priority}
📍 *الموقع:* ${coords}
${r.notes ? `📝 *ملاحظات:* ${r.notes}` : ''}
🕐 *التوقيت:* ${date}
━━━━━━━━━━━━━━━━
    `.trim();

    const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
};



// ===== إشعارات الطوارئ للقائد =====
window.listenLeaderEmergencies = async (subKey) => {
    const _evKeys = (window.isCompanyOwner === true && window.getMyScopeKeys) ? ((await window.getMyScopeKeys()) || [subKey]).slice(0, 30) : [subKey];
    try {
      _evKeys.forEach(_k => {
        const q = query(
            collection(db, 'artifacts', appId, 'public', 'data', 'reports'),
            where('type', '==', 'emergency'),
            where('parentKey', '==', _k),
            where('status', '==', 'new')
        );
        onSnapshot(q, snap => {
            snap.docChanges().forEach(change => {
                if (change.type === 'added') {
                    const d = change.doc.data();
                    const age = Date.now() - (d.startedAt || d.timestamp || 0);
                    if (d.memberKey && d.memberKey === window.activeKey) return;   // لا تُنبّه صاحب البلاغ نفسه
                    if (age < 30000) { // فقط البلاغات الجديدة خلال 30 ثانية
                if (d.priority !== 'high') window.showNotif(`📡 بلاغ ميداني من ${d.memberName} — ${d.materialName || d.material || ''}`, "error");
 
                        // إضافة شارة على زر البلاغات
                        const badge = document.getElementById('emergencyBadge');
                        if (badge) { badge.classList.remove('hidden'); }
                    }
                }
            });
        });
      });
    } catch(e) { console.warn('Emergency listener failed:', e); }
};


window.openReportOnMap = (index) => {
    const r = (window.allReports || [])[index];
    if (!r?.coords) { window.showNotif("لا يوجد موقع لهذا البلاغ", "error"); return; }
    window.openWin('winMap');
    setTimeout(() => {
        if (window.map) {
            window.map.setView([r.coords.lat, r.coords.lng], 15);
            window.showNotif(`📍 تم تحديد موقع: ${r.materialName}`, "success");
        }
    }, 500);
};



// ===== هياكل التحميل الموحّدة =====
window.renderSkeletonCards = (containerId, count = 4) => {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = Array.from({ length: count }).map(() => `<div class="skeleton-card"></div>`).join('');
};
window.renderEmptyState = (containerId, icon, text) => {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = `<div class="empty-state-box"><span class="es-icon">${icon}</span><p class="es-text">${text}</p></div>`;
};

// ===== فلترة البلاغات =====
window.filterReports = () => {
    const search = document.getElementById('repSearchInput')?.value.trim().toLowerCase() || '';
    const priority = document.getElementById('repPriorityFilter')?.value || 'all';
    const feed = document.getElementById('reportFeedCont');
    if (!feed) return;

    const filtered = (window.allReports || []).filter(r => {
        const matchSearch = !search ||
            (r.materialName || '').toLowerCase().includes(search) ||
            (r.memberName || '').toLowerCase().includes(search);
        const matchPriority = priority === 'all' || r.priority === priority;
        return matchSearch && matchPriority;
    });

    const high = (window.allReports || []).filter(r => r.priority === 'high').length;
    const normal = (window.allReports || []).filter(r => r.priority === 'normal').length;
    const el = (id) => document.getElementById(id);
    if (el('rep_countHigh')) el('rep_countHigh').textContent = high;
    if (el('rep_countNormal')) el('rep_countNormal').textContent = normal;
    if (el('rep_countAll')) el('rep_countAll').textContent = (window.allReports || []).length;

    if (filtered.length === 0) {
        window.renderEmptyState('reportFeedCont', '📭', 'لا توجد بلاغات حاليًا');
        return;
    }

    feed.innerHTML = filtered.map((r, i) => `
        <div class="rounded-2xl p-4 text-right transition-all" style="background:rgba(255,255,255,0.02); border:1px solid ${r.priority === 'high' ? 'rgba(220,38,38,0.3)' : 'rgba(16,185,129,0.2)'}; border-right:3px solid ${r.priority === 'high' ? '#dc2626' : '#10b981'};">
            <div class="flex items-start justify-between gap-3">
                <div class="flex gap-2 shrink-0">
                    <button onclick="window.shareReportWhatsApp(${i})"
                        class="px-3 py-2 rounded-xl text-[10px] font-black text-emerald-400 transition-all"
                        style="background:rgba(16,185,129,0.1); border:1px solid rgba(16,185,129,0.25);">📤</button>
                    <button onclick="window.openReportOnMap(${i})"
                        class="px-3 py-2 rounded-xl text-[10px] font-black text-cyan-400 transition-all"
                        style="background:rgba(6,182,212,0.1); border:1px solid rgba(6,182,212,0.25);">📍</button>
                </div>
                <div class="flex-1">
                    <div class="flex items-center justify-end gap-2 mb-2">
                        <span class="text-[10px] font-black px-2 py-0.5 rounded-full" style="${r.priority === 'high' ? 'background:rgba(220,38,38,0.15); color:#f87171;' : 'background:rgba(16,185,129,0.15); color:#34d399;'}">${r.priority === 'high' ? '⚠️ عاجل' : '✅ عادي'}</span>
                        <p class="text-white font-black text-sm">${esc(r.materialName || '--')} <span class="text-slate-500 font-mono">UN ${esc(r.un || '--')}</span></p>
                    </div>
                    <div class="grid grid-cols-2 gap-2">
                        <div class="rounded-xl p-2" style="background:rgba(0,0,0,0.3);">
                            <p class="text-[9px] text-slate-500 uppercase font-black">العضو</p>
                            <p class="text-slate-300 text-xs font-bold">👤 ${esc(r.memberName || 'غير معروف')}</p>
                        </div>
                        <div class="rounded-xl p-2" style="background:rgba(0,0,0,0.3);">
                            <p class="text-[9px] text-slate-500 uppercase font-black">الموقع</p>
                            <p class="text-cyan-400 text-xs font-mono">${r.coords ? r.coords.lat.toFixed(3) + '° / ' + r.coords.lng.toFixed(3) + '°' : '—'}</p>
                        </div>
                    </div>
                    ${r.notes ? `<p class="text-slate-500 text-xs mt-2 italic">📝 ${esc(r.notes)}</p>` : ''}
                    <p class="text-slate-700 text-[10px] mt-2 text-left">${new Date(r.timestamp).toLocaleString('ar-SA')}</p>
                </div>
            </div>
        </div>
    `).join('');

};





// دالة رسم الأرشيف الرقمي للمدير (أضفها في أي مكان)
window.renderArchive = () => {
    const arch = document.getElementById('archiveLog');
    if(!arch) return;
    
    if (window.allReports.length === 0) {
        window.renderEmptyState('archiveLog', '🗄️', 'لا توجد سجلات مؤرشفة بعد');
        return;
    }

    arch.innerHTML = window.allReports.map(r => `
        <div class="p-5 bg-white/5 border-r-4 ${r.priority === 'high' ? 'border-rose-500' : 'border-indigo-500'} rounded-2xl mb-4 hover:bg-white/10 transition-all">
            <div class="flex justify-between items-center mb-2">
                <span class="text-lg font-black ${r.priority === 'high' ? 'text-rose-400' : 'text-indigo-400'}">
                    ${esc(r.materialName)} (UN ${esc(r.un)})
                </span>
                <span class="text-xs text-slate-400 bg-black/50 px-3 py-1 rounded-full">
                    ${new Date(r.timestamp).toLocaleString('ar-SA')}
                </span>
            </div>
            <div class="text-sm font-bold text-slate-300">
                👤 أبلغ عنه: <span class="text-white">${esc(r.memberName)}</span> | 
                📡 الموقع: ${r.coords ? r.coords.lat.toFixed(4) + ' / ' + r.coords.lng.toFixed(4) : 'غير متوفر'}
            </div>
        </div>
    `).join('');
};
