// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).

// ===== تصدير PDF للوحة الإحصاء =====
window.exportDashboardPDF = () => {
    const reports   = window.allReports   || [];
    const materials = window.appData      || [];
    const members   = window.teamMembers  || [];
    const subs      = window.subscribers  || [];

    const now     = new Date();
    const dateStr = now.toLocaleDateString('ar-SA', { year:'numeric', month:'long', day:'numeric' });
    const timeStr = now.toLocaleTimeString('ar-SA');
    const rptId   = 'DSH-' + Date.now().toString(36).toUpperCase();

    const high   = reports.filter(r => r.priority === 'high').length;
    const medium = reports.filter(r => r.priority === 'medium').length;
    const low    = reports.filter(r => !r.priority || r.priority === 'low').length;

    const roleMap = { master: 'مدير سيادي', leader: 'قائد ميداني', member: 'عضو ميداني' };
    const roleLabel = roleMap[window.userRole] || '--';

    // توزيع المواد حسب التصنيف
    const colors = {
        '1':'#ef4444','2':'#3b82f6','3':'#f59e0b',
        '4':'#8b5cf6','5':'#10b981','6':'#ec4899',
        '7':'#06b6d4','8':'#f97316','9':'#64748b'
    };
    const counts = {};
    materials.forEach(m => {
        const c = String(m.class || '9').charAt(0);
        counts[c] = (counts[c] || 0) + 1;
    });
    const classRows = Object.entries(counts)
        .sort((a,b) => b[1]-a[1])
        .map(([cls, cnt]) => `
            <td style="text-align:center; padding:12px 8px;">
                <div style="background:${colors[cls]||'#64748b'}22;
                            border:1px solid ${colors[cls]||'#64748b'}44;
                            border-radius:12px; padding:12px 8px;">
                    <div style="font-size:28px; font-weight:900;
                                color:${colors[cls]||'#94a3b8'};">${cnt}</div>
                    <div style="font-size:9px; color:#64748b;
                                text-transform:uppercase; margin-top:4px;">Class ${cls}</div>
                </div>
            </td>
        `).join('');

    // آخر البلاغات
    const feedRows = reports.slice(0, 10).map(r => `
        <tr style="border-bottom:1px solid #1e293b;">
            <td style="padding:10px 14px; font-size:12px; color:#cbd5e1;">${esc(r.materialName || '--')}</td>
            <td style="padding:10px 14px; font-size:12px; color:#94a3b8;">${esc(r.memberName || '--')}</td>
            <td style="padding:10px 14px; font-size:11px; color:#64748b; font-family:monospace;">
                ${new Date(r.timestamp).toLocaleString('ar-SA')}
            </td>
            <td style="padding:10px 14px; text-align:center;">
                <span style="background:${r.priority === 'high' ? '#ef444422' : '#10b98122'};
                             color:${r.priority === 'high' ? '#ef4444' : '#10b981'};
                             border:1px solid ${r.priority === 'high' ? '#ef444444' : '#10b98144'};
                             border-radius:8px; padding:2px 10px;
                             font-size:10px; font-weight:900;">
                    ${r.priority === 'high' ? 'عاجل' : 'عادي'}
                </span>
            </td>
        </tr>
    `).join('') || `
        <tr>
            <td colspan="4" style="padding:20px; text-align:center;
                                   color:#475569; font-size:13px;">
                لا توجد بلاغات مسجلة
            </td>
        </tr>
    `;

    // بناء شريط البيانات المرئي
    const maxP  = Math.max(high, medium, low, 1);
    const MAX_H = 80;
    const barH  = (v) => Math.max(8, Math.round((v / maxP) * MAX_H));

    const el = document.createElement('div');
    el.style.cssText = `
        font-family: 'Segoe UI', Arial, sans-serif;
        direction: rtl;
        text-align: right;
        background: #0f172a;
        color: #f8fafc;
        width: 210mm;
        padding: 0;
    `;

    el.innerHTML = `

        <!-- الترويسة -->
        <div style="background:linear-gradient(135deg,#1e1b4b 0%,#0f172a 100%);
                    padding:32px 40px 24px;
                    border-bottom:4px solid #8b5cf6;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start;">
                <div>
                    <div style="font-size:11px; color:#a78bfa;
                                letter-spacing:4px; text-transform:uppercase; margin-bottom:6px;">
                        ERG SYSTEM — Operational Intelligence
                    </div>
                    <h1 style="font-size:30px; font-weight:900; color:#fff; margin:0 0 4px;">
                        تقرير لوحة الإحصاء
                    </h1>
                    <div style="font-size:12px; color:#94a3b8;">
                        Operational Statistics Report
                    </div>
                </div>
                <div style="background:#1e293b; border:1px solid #334155;
                            border-radius:12px; padding:12px 16px; text-align:left;">
                    <div style="font-size:9px; color:#64748b;
                                letter-spacing:2px; text-transform:uppercase;">Report ID</div>
                    <div style="font-size:14px; font-weight:900;
                                color:#8b5cf6; font-family:monospace;">${rptId}</div>
                    <div style="font-size:10px; color:#94a3b8; margin-top:4px;">${dateStr}</div>
                    <div style="font-size:10px; color:#94a3b8;">${timeStr}</div>
                    <div style="font-size:10px; color:#a78bfa; margin-top:4px;
                                font-weight:700; text-transform:uppercase;">${roleLabel}</div>
                </div>
            </div>
        </div>

        <!-- البطاقات الإحصائية الأربع -->
        <div style="padding:24px 40px; background:#0a0f1d;
                    border-bottom:1px solid #1e293b;">
            <div style="font-size:11px; color:#8b5cf6;
                        letter-spacing:3px; text-transform:uppercase; margin-bottom:16px;">
                ● OPERATIONAL SUMMARY
            </div>
            <table style="width:100%; border-collapse:separate; border-spacing:12px 0;">
                <tr>
                    <td style="width:25%; background:#1e293b; border-top:3px solid #ef4444;
                               border-radius:12px; padding:16px; text-align:center;">
                        <div style="font-size:36px; font-weight:900; color:#ef4444;">${reports.length}</div>
                        <div style="font-size:10px; color:#94a3b8; margin-top:4px;
                                    text-transform:uppercase; letter-spacing:1px;">البلاغات</div>
                    </td>
                    <td style="width:25%; background:#1e293b; border-top:3px solid #3b82f6;
                               border-radius:12px; padding:16px; text-align:center;">
                        <div style="font-size:36px; font-weight:900; color:#3b82f6;">${materials.length}</div>
                        <div style="font-size:10px; color:#94a3b8; margin-top:4px;
                                    text-transform:uppercase; letter-spacing:1px;">المواد</div>
                    </td>
                    <td style="width:25%; background:#1e293b; border-top:3px solid #10b981;
                               border-radius:12px; padding:16px; text-align:center;">
                        <div style="font-size:36px; font-weight:900; color:#10b981;">${members.length}</div>
                        <div style="font-size:10px; color:#94a3b8; margin-top:4px;
                                    text-transform:uppercase; letter-spacing:1px;">الأعضاء</div>
                    </td>
                    <td style="width:25%; background:#1e293b; border-top:3px solid #f59e0b;
                               border-radius:12px; padding:16px; text-align:center;">
                        <div style="font-size:36px; font-weight:900; color:#f59e0b;">${subs.length}</div>
                        <div style="font-size:10px; color:#94a3b8; margin-top:4px;
                                    text-transform:uppercase; letter-spacing:1px;">القادة</div>
                    </td>
                </tr>
            </table>
        </div>

        <!-- مخطط الأولويات -->
        <div style="padding:24px 40px; background:#0f172a;
                    border-bottom:1px solid #1e293b;">
            <div style="font-size:11px; color:#f59e0b;
                        letter-spacing:3px; text-transform:uppercase; margin-bottom:16px;">
                ● PRIORITY DISTRIBUTION — توزيع البلاغات حسب الأولوية
            </div>
            <table style="width:100%; border-collapse:separate; border-spacing:20px 0;">
                <tr>
                    <td style="width:33%; text-align:center; vertical-align:bottom; padding-bottom:8px;">
                        <div style="background:#ef4444;
                                    width:80%; margin:0 auto;
                                    height:${barH(high)}px;
                                    border-radius:8px 8px 0 0;"></div>
                    </td>
                    <td style="width:33%; text-align:center; vertical-align:bottom; padding-bottom:8px;">
                        <div style="background:#f59e0b;
                                    width:80%; margin:0 auto;
                                    height:${barH(medium)}px;
                                    border-radius:8px 8px 0 0;"></div>
                    </td>
                    <td style="width:33%; text-align:center; vertical-align:bottom; padding-bottom:8px;">
                        <div style="background:#10b981;
                                    width:80%; margin:0 auto;
                                    height:${barH(low)}px;
                                    border-radius:8px 8px 0 0;"></div>
                    </td>
                </tr>
                <tr style="border-top:2px solid #334155;">
                    <td style="text-align:center; padding-top:10px;">
                        <div style="font-size:22px; font-weight:900; color:#ef4444;">${high}</div>
                        <div style="font-size:10px; color:#94a3b8;
                                    text-transform:uppercase; letter-spacing:1px;">عاجل / High</div>
                    </td>
                    <td style="text-align:center; padding-top:10px;">
                        <div style="font-size:22px; font-weight:900; color:#f59e0b;">${medium}</div>
                        <div style="font-size:10px; color:#94a3b8;
                                    text-transform:uppercase; letter-spacing:1px;">متوسط / Medium</div>
                    </td>
                    <td style="text-align:center; padding-top:10px;">
                        <div style="font-size:22px; font-weight:900; color:#10b981;">${low}</div>
                        <div style="font-size:10px; color:#94a3b8;
                                    text-transform:uppercase; letter-spacing:1px;">عادي / Low</div>
                    </td>
                </tr>
            </table>
        </div>

        <!-- توزيع المواد -->
        ${Object.keys(counts).length > 0 ? `
        <div style="padding:24px 40px; background:#0a0f1d;
                    border-bottom:1px solid #1e293b;">
            <div style="font-size:11px; color:#f97316;
                        letter-spacing:3px; text-transform:uppercase; margin-bottom:16px;">
                ● MATERIAL CLASS DISTRIBUTION — توزيع المواد حسب التصنيف
            </div>
            <table style="width:100%; border-collapse:separate; border-spacing:10px 0;">
                <tr>${classRows}</tr>
            </table>
        </div>` : ''}

        <!-- سجل آخر البلاغات -->
        <div style="padding:24px 40px; background:#0f172a;
                    border-bottom:1px solid #1e293b;">
            <div style="font-size:11px; color:#06b6d4;
                        letter-spacing:3px; text-transform:uppercase; margin-bottom:16px;">
                ● RECENT FIELD REPORTS — آخر البلاغات الميدانية
            </div>
            <table style="width:100%; border-collapse:collapse;
                          background:#1e293b; border-radius:12px; overflow:hidden;">
                <thead>
                    <tr style="background:#0f172a; border-bottom:2px solid #334155;">
                        <th style="padding:12px 14px; font-size:10px; color:#64748b;
                                   text-transform:uppercase; letter-spacing:1px;
                                   text-align:right;">المادة</th>
                        <th style="padding:12px 14px; font-size:10px; color:#64748b;
                                   text-transform:uppercase; letter-spacing:1px;
                                   text-align:right;">المصدر</th>
                        <th style="padding:12px 14px; font-size:10px; color:#64748b;
                                   text-transform:uppercase; letter-spacing:1px;
                                   text-align:right;">الوقت</th>
                        <th style="padding:12px 14px; font-size:10px; color:#64748b;
                                   text-transform:uppercase; letter-spacing:1px;
                                   text-align:center;">الأولوية</th>
                    </tr>
                </thead>
                <tbody>${feedRows}</tbody>
            </table>
        </div>

        <!-- التذييل -->
        <div style="padding:20px 40px;
                    background:linear-gradient(135deg,#0a0f1d 0%,#0f172a 100%);
                    display:flex; justify-content:space-between; align-items:center;">
            <div style="font-size:10px; color:#334155; font-family:monospace;">
                ERG SYSTEM v2.0 — CLASSIFIED OPERATIONAL DOCUMENT
            </div>
            <div style="font-size:10px; color:#334155; font-family:monospace;">
                ${rptId} — ${dateStr}
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
                <div style="width:8px; height:8px;
                            background:#22c55e; border-radius:50%;"></div>
                <span style="font-size:10px; color:#22c55e;
                             font-family:monospace; font-weight:700;">VERIFIED</span>
            </div>
        </div>

    `;

    const opt = {
        margin: 0,
        filename: `ERG_DASHBOARD_${Date.now()}.pdf`,
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#0f172a' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };

    el.style.position = 'fixed';
    el.style.top = '0';
    el.style.left = '0';
    el.style.zIndex = '-9999';
    document.body.appendChild(el);

    window.showNotif("📊 جاري تصدير تقرير لوحة الإحصاء...", "info");

    setTimeout(() => {
        html2pdf().set(opt).from(el).save()
            .then(() => document.body.removeChild(el))
            .catch(() => { if (el.parentNode) document.body.removeChild(el); });
    }, 150);
};
