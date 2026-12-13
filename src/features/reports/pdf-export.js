// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { doc, setDoc } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';
import { getIsoValue } from '../subscriptions/renewal-trial.js';

// ===== تصدير PDF للمادة (alias) =====
window.exportMaterialPDF = async () => {
    if (!window.checkFeatureAccess('pdfExport')) return;
    await window.exportPDF();
};

// محرك تصدير التقارير التكتيكية المطور (الخطوة الأولى)
window.exportPDF = async () => {
    const m = window.activeMaterial;
    if (!m) return window.showNotif("يرجى اختيار مادة أولاً", "error");

    window.showNotif("جاري تجهيز التقرير التكتيكي الاحترافي...", "info");

    // لقطة المحاكي
    const canvas = document.getElementById('plumeCanvas');
    const plumeImage = canvas ? canvas.toDataURL('image/png') : null;

    // بناء قوائم البيانات
    const buildList = (data) => {
        const pts = Array.isArray(data) ? data : (typeof data === 'string' ? data.split('\n') : []);
        return pts.filter(Boolean).map(t => `
            <tr>
                <td style="padding:8px 14px; border-bottom:1px solid #1e293b; color:#cbd5e1; font-size:13px; line-height:1.6;">
                    <span style="color:#3b82f6; margin-left:8px;">●</span> ${t.trim()}
                </td>
            </tr>
        `).join('') || `<tr><td style="padding:8px 14px; color:#475569; font-size:12px;">لا توجد بيانات مسجلة.</td></tr>`;
    };

    const now = new Date();
    const dateStr = now.toLocaleDateString('ar-SA', { year:'numeric', month:'long', day:'numeric' });
    const timeStr = now.toLocaleTimeString('ar-SA');
    const reportId = 'RPT-' + Date.now().toString(36).toUpperCase();

    const reportContent = document.createElement('div');
    reportContent.style.cssText = `
        font-family: 'Segoe UI', Arial, sans-serif;
        direction: rtl;
        text-align: right;
        background: #0f172a;
        color: #f8fafc;
        padding: 0;
        width: 210mm;
    `;

    reportContent.innerHTML = `

        <!-- الترويسة -->
        <div style="background: linear-gradient(135deg, #1e3a5f 0%, #0f172a 100%);
                    padding: 32px 40px 24px;
                    border-bottom: 4px solid #3b82f6;
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;">
            <div>
                <div style="font-size: 11px; color:#60a5fa; letter-spacing:4px; text-transform:uppercase; margin-bottom:6px;">
                    ERG SYSTEM — Emergency Response System
                </div>
                <h1 style="font-size:28px; font-weight:900; color:#fff; margin:0 0 4px; letter-spacing:-0.5px;">
                    تقرير الاستجابة الطارئة
                </h1>
                <div style="font-size:12px; color:#94a3b8;">
                    Hazardous Material Incident Report
                </div>
            </div>
            <div style="text-align:left;">
                <div style="background:#1e293b; border:1px solid #334155; border-radius:12px; padding:12px 16px;">
                    <div style="font-size:9px; color:#64748b; letter-spacing:2px; text-transform:uppercase;">Report ID</div>
                    <div style="font-size:14px; font-weight:900; color:#3b82f6; font-family:monospace;">${reportId}</div>
                    <div style="font-size:10px; color:#94a3b8; margin-top:4px;">${dateStr}</div>
                    <div style="font-size:10px; color:#94a3b8;">${timeStr}</div>
                </div>
            </div>
        </div>

        <!-- بطاقة هوية المادة -->
        <div style="padding: 28px 40px; background:#0f172a; border-bottom:1px solid #1e293b;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:20px;">
                <div style="flex:1;">
                    <div style="font-size:11px; color:#ef4444; letter-spacing:3px; text-transform:uppercase; margin-bottom:8px;">
                        ● HAZARDOUS MATERIAL IDENTIFIED
                    </div>
                    <div style="font-size:36px; font-weight:900; color:#fff; line-height:1.1; margin-bottom:8px;">
                        ${esc(m.name || m.Name)}
                    </div>
                    <div style="font-size:16px; color:#60a5fa; font-family:monospace; letter-spacing:2px;">
                        ${(m.formula || '--').replace(/(\d+)/g, '<sub>$1</sub>')}
                    </div>
                    <div style="display:flex; gap:12px; margin-top:14px; flex-wrap:wrap;">
                        <span style="background:#1e293b; border:1px solid #334155; border-radius:8px;
                                     padding:4px 12px; font-size:11px; color:#94a3b8; font-family:monospace;">
                            Class: ${m.class || '--'}
                        </span>
                        <span style="background:#1e293b; border:1px solid #334155; border-radius:8px;
                                     padding:4px 12px; font-size:11px; color:#94a3b8; font-family:monospace;">
                            Guide: ${m.guide || m.Guide || '--'}
                        </span>
                        <span style="background:#ef4444; border-radius:8px;
                                     padding:4px 12px; font-size:11px; color:#fff; font-weight:900; font-family:monospace;">
                            UN ${m.un || m.UN}
                        </span>
                    </div>
                </div>
                <div style="text-align:center; background:#1e293b; border:1px solid #334155;
                            border-radius:16px; padding:20px 28px; min-width:140px;">
                    <div style="font-size:10px; color:#ef4444; letter-spacing:2px; text-transform:uppercase; margin-bottom:8px;">UN Number</div>
                    <div style="font-size:56px; font-weight:900; color:#fff; font-family:monospace; line-height:1;">
                        ${m.un || m.UN}
                    </div>
                </div>
            </div>
        </div>

        <!-- مسافات العزل -->
        <div style="padding: 24px 40px; background:#0a0f1d; border-bottom:1px solid #1e293b;">
            <div style="font-size:11px; color:#f59e0b; letter-spacing:3px; text-transform:uppercase; margin-bottom:14px;">
                ● ISOLATION & PROTECTIVE ACTION DISTANCES
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px;">
                <div style="background:#1e293b; border:1px solid #334155; border-top:3px solid #ef4444;
                            border-radius:12px; padding:16px; text-align:center;">
                    <div style="font-size:10px; color:#94a3b8; text-transform:uppercase; letter-spacing:1px; margin-bottom:6px;">العزل الأولي</div>
                    <div style="font-size:28px; font-weight:900; color:#ef4444;">${getIsoValue(m.isolation?.initial)}</div>
                    <div style="font-size:9px; color:#64748b; margin-top:4px;">Initial Isolation</div>
                </div>
                <div style="background:#1e293b; border:1px solid #334155; border-top:3px solid #f97316;
                            border-radius:12px; padding:16px; text-align:center;">
                    <div style="font-size:10px; color:#94a3b8; text-transform:uppercase; letter-spacing:1px; margin-bottom:6px;">الحماية النهارية</div>
                    <div style="font-size:28px; font-weight:900; color:#f97316;">${getIsoValue(m.isolation?.day)}</div>
                    <div style="font-size:9px; color:#64748b; margin-top:4px;">Protective Action Day</div>
                </div>
                <div style="background:#1e293b; border:1px solid #334155; border-top:3px solid #818cf8;
                            border-radius:12px; padding:16px; text-align:center;">
                    <div style="font-size:10px; color:#94a3b8; text-transform:uppercase; letter-spacing:1px; margin-bottom:6px;">الحماية الليلية</div>
                    <div style="font-size:28px; font-weight:900; color:#818cf8;">${getIsoValue(m.isolation?.night)}</div>
                    <div style="font-size:9px; color:#64748b; margin-top:4px;">Protective Action Night</div>
                </div>
            </div>
        </div>

        <!-- الجدول الرئيسي -->
        <div style="padding: 24px 40px; background:#0f172a; border-bottom:1px solid #1e293b;">

            <!-- مادة الإطفاء + PPE -->
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-bottom:20px;">
                <div style="background:#1e293b; border-radius:12px; overflow:hidden;">
                    <div style="background:#7c3aed; padding:10px 16px;">
                        <div style="font-size:10px; color:#ddd6fe; letter-spacing:2px; text-transform:uppercase; font-weight:700;">
                            🧯 مادة الإطفاء
                        </div>
                    </div>
                    <div style="padding:14px 16px; font-size:13px; color:#cbd5e1; line-height:1.6;">
                        ${m.extinguishingAgent || 'راجع الدليل'}
                    </div>
                </div>
                <div style="background:#1e293b; border-radius:12px; overflow:hidden;">
                    <div style="background:#065f46; padding:10px 16px;">
                        <div style="font-size:10px; color:#6ee7b7; letter-spacing:2px; text-transform:uppercase; font-weight:700;">
                            🛡️ معدات الوقاية PPE
                        </div>
                    </div>
                    <div style="padding:14px 16px; font-size:13px; color:#cbd5e1; line-height:1.6;">
                        ${m.ppe || 'وقاية كاملة'}
                    </div>
                </div>
            </div>

            <!-- المخاطر -->
            <div style="background:#1e293b; border-radius:12px; overflow:hidden; margin-bottom:14px;">
                <div style="background:#7f1d1d; padding:10px 16px;">
                    <div style="font-size:10px; color:#fca5a5; letter-spacing:2px; text-transform:uppercase; font-weight:700;">
                        ☠️ المخاطر الصحية والجسدية — Health Hazards
                    </div>
                </div>
                <table style="width:100%; border-collapse:collapse;">
                    ${buildList(m.hazards)}
                </table>
            </div>

            <!-- الحريق -->
            <div style="background:#1e293b; border-radius:12px; overflow:hidden; margin-bottom:14px;">
                <div style="background:#78350f; padding:10px 16px;">
                    <div style="font-size:10px; color:#fcd34d; letter-spacing:2px; text-transform:uppercase; font-weight:700;">
                        🔥 إجراءات مكافحة الحريق — Fire Response
                    </div>
                </div>
                <table style="width:100%; border-collapse:collapse;">
                    ${buildList(m.fire)}
                </table>
            </div>

            <!-- الانسكاب -->
            <div style="background:#1e293b; border-radius:12px; overflow:hidden; margin-bottom:14px;">
                <div style="background:#1e3a5f; padding:10px 16px;">
                    <div style="font-size:10px; color:#93c5fd; letter-spacing:2px; text-transform:uppercase; font-weight:700;">
                        💧 التعامل مع الانسكاب — Spill Response
                    </div>
                </div>
                <table style="width:100%; border-collapse:collapse;">
                    ${buildList(m.spill)}
                </table>
            </div>

        </div>

        <!-- صورة المحاكي -->
        ${plumeImage ? `
        <div style="padding: 24px 40px; background:#000; border-bottom:1px solid #1e293b;">
            <div style="font-size:11px; color:#00d1ff; letter-spacing:3px; text-transform:uppercase; margin-bottom:14px;">
                ● PLUME DISPERSION SIMULATION — محاكاة انتشار السحابة
            </div>
            <img src="${plumeImage}" alt="محاكاة انتشار السحابة الكيميائية" style="width:100%; border-radius:12px;
                 border:1px solid #334155; display:block;"/>
            <div style="display:flex; justify-content:space-between; margin-top:8px;">
                <span style="font-size:10px; color:#475569; font-family:monospace;">
                    Wind: ${window.windSpeed || '--'} km/h @ ${window.windDirection || '--'}°
                </span>
                <span style="font-size:10px; color:#475569; font-family:monospace;">
                    Temp: ${window.ambientTemp || '--'}°C
                </span>
                <span style="font-size:10px; color:#475569; font-family:monospace;">
                    Leak: ${window.leakSize === 'small' ? 'Small' : 'Large'}
                </span>
            </div>
        </div>` : ''}

        <!-- التذييل -->
        <div style="padding: 20px 40px;
                    background: linear-gradient(135deg, #0a0f1d 0%, #0f172a 100%);
                    border-top: 2px solid #1e293b;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;">
            <div style="font-size:10px; color:#334155; font-family:monospace;">
                ERG SYSTEM v2.0 — CLASSIFIED OPERATIONAL DOCUMENT
            </div>
            <div style="font-size:10px; color:#334155; font-family:monospace;">
                ${reportId} — ${dateStr}
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
                <div style="width:8px; height:8px; background:#22c55e; border-radius:50%;"></div>
                <span style="font-size:10px; color:#22c55e; font-family:monospace; font-weight:700;">VERIFIED</span>
            </div>
        </div>

    `;

    window.showNotif("📄 جاري تجهيز نافذة الطباعة...", "success");

    const printWin = window.open('', '_blank');
    if (!printWin) {
        window.showNotif("يرجى السماح بالنوافذ المنبثقة (Popups) لهذا الموقع من إعدادات المتصفح", "error");
        return;
    }
    printWin.document.open();
    printWin.document.write(`
        <!DOCTYPE html>
        <html dir="rtl" lang="ar">
        <head>
            <meta charset="UTF-8">
            <title>ERG_RPT_UN${m.un || m.UN}</title>
            <style>
                @page { size: A4; margin: 0; }
                * { -webkit-print-color-adjust: exact; print-color-adjust: exact; box-sizing: border-box; }
                body { margin: 0; }
            </style>
        </head>
        <body>${reportContent.outerHTML}</body>
        </html>
    `);
    printWin.document.close();
    printWin.onload = () => {
        setTimeout(() => {
            printWin.focus();
            printWin.print();
        }, 300);
    };
};

// ===== تقرير الحادث الكامل PDF =====
window.exportFullIncidentPDF = async () => {
    const m = window.currentMaterial;
    if (!m) { window.showNotif("افتح مادة أولاً ثم صدّر التقرير", "error"); return; }

    const now = new Date();
    const dateStr = now.toLocaleDateString('ar-SA', { year:'numeric', month:'long', day:'numeric' });
    const timeStr = now.toLocaleTimeString('ar-SA');
    const reportId = `INC-${Date.now()}`;
    const teamName = window.myLeaderName || window.myMemberName || 'فريق الدفاع المدني';

    const content = document.createElement('div');
    content.style.cssText = 'direction:rtl; font-family:Arial,sans-serif; background:#fff; padding:40px; color:#1a1a1a;';
    content.innerHTML = `
        <div style="border-bottom:3px solid #dc2626; padding-bottom:20px; margin-bottom:30px; display:flex; justify-content:space-between; align-items:center;">
            <div>
                <h1 style="font-size:22px; font-weight:900; color:#dc2626; margin:0;">🚨 تقرير حادث ميداني</h1>
                <p style="font-size:12px; color:#666; margin:4px 0;">الدفاع المدني</p>
                <p style="font-size:11px; color:#999;">رقم التقرير: ${reportId}</p>
            </div>
            <div style="text-align:left;">
                <p style="font-size:12px; font-weight:700;">${dateStr}</p>
                <p style="font-size:12px; color:#666;">${timeStr}</p>
            </div>
        </div>

        <table style="width:100%; border-collapse:collapse; margin-bottom:25px;">
            <tr style="background:#dc2626; color:white;">
                <th colspan="2" style="padding:10px; text-align:right; font-size:14px;">معلومات المادة الخطرة</th>
            </tr>
            <tr style="background:#fef2f2;">
                <td style="padding:8px 12px; font-weight:700; width:40%;">اسم المادة</td>
                <td style="padding:8px 12px;">${esc(m.name || m.NAME || '—')}</td>
            </tr>
            <tr>
                <td style="padding:8px 12px; font-weight:700;">رقم UN</td>
                <td style="padding:8px 12px; font-weight:900; color:#dc2626;">${m.un || m.UN || '—'}</td>
            </tr>
            <tr style="background:#fef2f2;">
                <td style="padding:8px 12px; font-weight:700;">درجة الخطورة</td>
                <td style="padding:8px 12px;">${m.hazard_class || m.HAZARD_CLASS || '—'}</td>
            </tr>
        </table>

        <table style="width:100%; border-collapse:collapse; margin-bottom:25px;">
            <tr style="background:#1e40af; color:white;">
                <th colspan="2" style="padding:10px; text-align:right; font-size:14px;">معلومات الفريق</th>
            </tr>
            <tr style="background:#eff6ff;">
                <td style="padding:8px 12px; font-weight:700; width:40%;">القائد / المشرف</td>
                <td style="padding:8px 12px;">${window.myLeaderName || '—'}</td>
            </tr>
            <tr>
                <td style="padding:8px 12px; font-weight:700;">اسم الفريق</td>
                <td style="padding:8px 12px;">${esc(teamName)}</td>
            </tr>
            <tr style="background:#eff6ff;">
                <td style="padding:8px 12px; font-weight:700;">التاريخ والوقت</td>
                <td style="padding:8px 12px;">${dateStr} — ${timeStr}</td>
            </tr>
        </table>

        <div style="background:#f0fdf4; border:1px solid #16a34a; border-radius:8px; padding:15px; margin-bottom:20px;">
            <h3 style="color:#16a34a; margin:0 0 10px; font-size:14px;">✅ الإجراءات المتخذة</h3>
            <ul style="margin:0; padding-right:20px; font-size:12px; line-height:2;">
                <li>تحديد نوع المادة ورقم UN</li>
                <li>تحديد منطقة العزل وإخلاء المنطقة</li>
                <li>ارتداء معدات الوقاية الشخصية المناسبة</li>
                <li>التواصل مع مركز العمليات</li>
                <li>توثيق الحادث في النظام</li>
            </ul>
        </div>

        <div style="background:#fefce8; border:1px solid #ca8a04; border-radius:8px; padding:15px; margin-bottom:20px;">
            <h3 style="color:#ca8a04; margin:0 0 10px; font-size:14px;">⚠️ ملاحظات الحادث</h3>
            <p style="font-size:12px; color:#666; min-height:60px;">${document.getElementById('incidentNotes')?.value || 'لا توجد ملاحظات مدخلة'}</p>
        </div>

        <div style="border-top:2px solid #e5e7eb; padding-top:15px; display:flex; justify-content:space-between; font-size:11px; color:#999;">
            <span>ERG SYSTEM — الدفاع المدني الأردني</span>
            <span>${reportId}</span>
            <span>وثيقة رسمية — سري</span>
        </div>
    `;

    const opt = {
        margin: 0,
        filename: `INCIDENT_REPORT_${reportId}.pdf`,
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };

    content.style.position = 'fixed';
    content.style.top = '0';
    content.style.left = '0';
    content.style.zIndex = '-9999';
    document.body.appendChild(content);

    window.showNotif("📄 جاري تصدير تقرير الحادث...", "success");

    setTimeout(() => {
        html2pdf().set(opt).from(content).save()
            .then(() => document.body.removeChild(content))
            .catch(() => { if (content.parentNode) document.body.removeChild(content); });
    }, 150);
};



window.startVoiceRec = () => {
    if (window.featDenied('voiceSearch')) return;
    const SR = window.webkitSpeechRecognition || window.SpeechRecognition;
    if (!SR) return window.showNotif("المتصفح لا يدعم البحث الصوتي", "error");
    const r = new SR(); r.lang = 'ar-SA'; r.start();
    r.onresult = (e) => { document.getElementById('sInput').value = e.results[0][0].transcript; window.handleSearch(); };
};


// 3. تأكد من تحديث دالة setLeakSize لتعيد تشغيل العرض فوراً
window.setLeakSize = (s) => { 
    window.leakSize = s; 
    
    // تحديث شكل الأزرار في القسم الجديد
    document.querySelectorAll('.leak-btn').forEach(b => {
        b.classList.remove('bg-indigo-600', 'text-white');
        b.classList.add('bg-white/5', 'text-white/50');
    }); 
    
    const activeBtn = (s === 'small') ? document.getElementById('smallBtn') : document.getElementById('largeBtn');
    if (activeBtn) {
        activeBtn.classList.add('bg-indigo-600', 'text-white');
        activeBtn.classList.remove('bg-white/5', 'text-white/50');
    }
    
    if(window.activeMaterial) { 
        window.renderMaterialUI(window.activeMaterial);
    } 
};

        // 2. محرك استعادة النسخ الاحتياطية
        window.importBackup = async (file) => { 
            if(!file) return; 
            const r = new FileReader(); 
            r.onload = async (e) => { 
                try { 
                    const data = JSON.parse(e.target.result); 
                    if(data.registry) {
                        window.showNotif("جاري حقن البيانات سحابياً...", "info");
                        for(let it of data.registry) {
                            await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'erg_full_registry', String(it.un)), it);
                        }
                    } 
                    window.showNotif("تمت استعادة المنظومة بنجاح", "success"); 
                } catch(err) { window.showNotif("ملف النسخة غير صالح", "error"); } 
            }; 
            r.readAsText(file); 
        };
