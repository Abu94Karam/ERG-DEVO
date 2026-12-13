// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, query, addDoc } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';

// ===== بحث وفلتر المشتركين =====
window.filterSubs = () => {
    const query = document.getElementById('subSearchInput')?.value.trim().toLowerCase() || '';
    const status = document.getElementById('subStatusFilter')?.value || 'all';
    const cards = document.querySelectorAll('#subTableBody .leader-card');
    let visible = 0, active = 0, expired = 0;
    cards.forEach(card => {
        const name = ((card.querySelector('.leader-name')?.textContent || '') + ' ' + (card.dataset.search || '')).toLowerCase();
        const isExpired = card.dataset.expired === 'true';
        const matchName = !query || name.includes(query);
        const matchStatus = status === 'all' ||
            (status === 'active' && !isExpired) ||
            (status === 'expired' && isExpired);
        card.style.display = (matchName && matchStatus) ? '' : 'none';
        if (matchName && matchStatus) visible++;
        if (!isExpired) active++; else expired++;
    });
    const empty = document.getElementById('subEmptyMsg');
    if (empty) empty.classList.toggle('hidden', visible > 0);
    // تحديث الإحصائيات
    const total = cards.length;
    const sa = document.getElementById('subs_stat_active');
    const se = document.getElementById('subs_stat_expired');
    const st = document.getElementById('subs_stat_total');
    if (sa) sa.textContent = active;
    if (se) se.textContent = expired;
    if (st) st.textContent = total;
    const sc = document.getElementById('subsCount');
    if (sc) sc.textContent = total + ' شركة';
};



// ===== صفحة المادة العامة (بدون تسجيل دخول) =====
window.showPublicHazmatCard = (mat, un) => {
    const body = document.body;
    body.innerHTML = '';
    body.style.cssText = 'margin:0;padding:0;background:#060a14;font-family:Arial,sans-serif;min-height:100vh;direction:rtl;';

    // أسماء الحقول الصحيحة من قاعدة البيانات
    const name     = mat ? (mat.name || mat.Name || `مادة UN ${un}`) : `مادة UN ${un}`;
    const hazClass = mat ? (mat.class || mat.Class || '—') : '—';
    const guide    = mat ? (mat.guide || mat.Guide || '—') : '—';
    const formula  = mat ? (mat.formula || '') : '';
    const ppe      = mat ? (mat.ppe || '—') : '—';
    const extAgent = mat ? (mat.extinguishingAgent || '—') : '—';

    // حقول مصفوفات
    const _arr = (v) => Array.isArray(v) ? v.join(' • ') : (typeof v === 'string' ? v : '—');
    const fireRisk   = mat ? _arr(mat.fire)    : '—';
    const healthRisk = mat ? _arr(mat.hazards) : '—';
    const spillResp  = mat ? _arr(mat.spill)   : '—';
    const handling   = mat ? _arr(mat.handling): '—';

    // مسافات العزل
    const isoInit  = mat?.isolation?.initial || '—';
    const isoDay   = mat?.isolation?.day     || '—';
    const isoNight = mat?.isolation?.night   || '—';

    // الاستخدامات
    const uses = mat ? (Array.isArray(mat.uses) ? mat.uses : (mat.Usage ? mat.Usage.split('\n') : [])) : [];

    body.innerHTML = `
    <div style="max-width:600px;margin:0 auto;padding:1rem;">

        <!-- الرأس -->
        <div style="background:linear-gradient(135deg,#1a0505,#120808);border:1px solid rgba(220,38,38,0.3);border-top:4px solid #dc2626;border-radius:1.5rem;padding:1.5rem;margin-bottom:1rem;text-align:center;">
            <p style="color:rgba(220,38,38,0.6);font-size:0.625rem;font-family:monospace;text-transform:uppercase;letter-spacing:0.2em;margin-bottom:0.5rem;">⚡ ERG SYSTEM — HAZMAT PUBLIC CARD</p>
            <h1 style="color:white;font-size:1.75rem;font-weight:900;margin:0.25rem 0;">${esc(name)}</h1>
            <div style="display:flex;justify-content:center;gap:0.75rem;margin-top:0.75rem;flex-wrap:wrap;">
                <span style="background:rgba(220,38,38,0.15);border:1px solid rgba(220,38,38,0.4);color:#f87171;padding:0.375rem 1rem;border-radius:2rem;font-weight:900;font-size:1.5rem;font-family:monospace;">UN ${un}</span>
                <span style="background:rgba(245,158,11,0.15);border:1px solid rgba(245,158,11,0.4);color:#fbbf24;padding:0.375rem 0.75rem;border-radius:2rem;font-weight:900;font-size:0.75rem;">CLASS ${hazClass}</span>
                <span style="background:rgba(59,130,246,0.15);border:1px solid rgba(59,130,246,0.4);color:#60a5fa;padding:0.375rem 0.75rem;border-radius:2rem;font-weight:900;font-size:0.75rem;">GUIDE ${guide}</span>
            </div>
        </div>

        <!-- بطاقات خطر الحريق والمخاطر الصحية -->
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;margin-bottom:0.75rem;">
            <div style="background:rgba(220,38,38,0.08);border:1px solid rgba(220,38,38,0.2);border-radius:1rem;padding:1rem;">
                <p style="color:rgba(220,38,38,0.6);font-size:0.625rem;text-transform:uppercase;font-weight:900;margin-bottom:0.5rem;">🔥 خطر الحريق</p>
                <p style="color:white;font-size:0.8rem;font-weight:700;line-height:1.6;">${fireRisk}</p>
            </div>
            <div style="background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.2);border-radius:1rem;padding:1rem;">
                <p style="color:rgba(245,158,11,0.6);font-size:0.625rem;text-transform:uppercase;font-weight:900;margin-bottom:0.5rem;">☣️ المخاطر الصحية</p>
                <p style="color:white;font-size:0.8rem;font-weight:700;line-height:1.6;">${healthRisk}</p>
            </div>
        </div>

        <!-- مسافات العزل -->
        <div style="background:rgba(6,182,212,0.08);border:1px solid rgba(6,182,212,0.2);border-radius:1rem;padding:1rem;margin-bottom:0.75rem;">
            <p style="color:rgba(6,182,212,0.6);font-size:0.625rem;text-transform:uppercase;font-weight:900;margin-bottom:0.75rem;">📏 مسافات العزل</p>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:0.5rem;text-align:center;">
                <div style="background:rgba(0,0,0,0.3);border-radius:0.75rem;padding:0.75rem;">
                    <p style="color:rgba(6,182,212,0.5);font-size:0.55rem;font-weight:900;text-transform:uppercase;margin-bottom:0.25rem;">أولي</p>
                    <p style="color:#22d3ee;font-size:0.875rem;font-weight:900;">${isoInit}</p>
                </div>
                <div style="background:rgba(0,0,0,0.3);border-radius:0.75rem;padding:0.75rem;">
                    <p style="color:rgba(6,182,212,0.5);font-size:0.55rem;font-weight:900;text-transform:uppercase;margin-bottom:0.25rem;">نهاري</p>
                    <p style="color:#22d3ee;font-size:0.875rem;font-weight:900;">${isoDay}</p>
                </div>
                <div style="background:rgba(0,0,0,0.3);border-radius:0.75rem;padding:0.75rem;">
                    <p style="color:rgba(6,182,212,0.5);font-size:0.55rem;font-weight:900;text-transform:uppercase;margin-bottom:0.25rem;">ليلي</p>
                    <p style="color:#22d3ee;font-size:0.875rem;font-weight:900;">${isoNight}</p>
                </div>
            </div>
        </div>

        <!-- معدات الوقاية -->
        <div style="background:rgba(16,185,129,0.08);border:1px solid rgba(16,185,129,0.2);border-radius:1rem;padding:1rem;margin-bottom:0.75rem;">
            <p style="color:rgba(16,185,129,0.6);font-size:0.625rem;text-transform:uppercase;font-weight:900;margin-bottom:0.5rem;">🦺 معدات الوقاية الشخصية</p>
            <p style="color:white;font-size:0.8rem;font-weight:700;line-height:1.6;">${ppe}</p>
        </div>

        <!-- عامل الإطفاء -->
        ${extAgent !== '—' ? `<div style="background:rgba(239,68,68,0.08);border:1px solid rgba(239,68,68,0.2);border-radius:1rem;padding:1rem;margin-bottom:0.75rem;">
            <p style="color:rgba(239,68,68,0.6);font-size:0.625rem;text-transform:uppercase;font-weight:900;margin-bottom:0.5rem;">🚒 عامل الإطفاء</p>
            <p style="color:white;font-size:0.8rem;font-weight:700;line-height:1.6;">${extAgent}</p>
        </div>` : ''}

        <!-- الاستجابة للتسرب -->
        ${spillResp !== '—' ? `<div style="background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.2);border-radius:1rem;padding:1rem;margin-bottom:0.75rem;">
            <p style="color:rgba(245,158,11,0.6);font-size:0.625rem;text-transform:uppercase;font-weight:900;margin-bottom:0.5rem;">🧹 الاستجابة للتسرب</p>
            <p style="color:white;font-size:0.8rem;font-weight:700;line-height:1.6;">${spillResp}</p>
        </div>` : ''}

        <!-- التداول والتخزين -->
        ${handling !== '—' ? `<div style="background:rgba(139,92,246,0.08);border:1px solid rgba(139,92,246,0.2);border-radius:1rem;padding:1rem;margin-bottom:0.75rem;">
            <p style="color:rgba(139,92,246,0.6);font-size:0.625rem;text-transform:uppercase;font-weight:900;margin-bottom:0.5rem;">📦 التداول والتخزين</p>
            <p style="color:white;font-size:0.8rem;font-weight:700;line-height:1.6;">${handling}</p>
        </div>` : ''}

        <!-- الاستخدامات -->
        ${uses.length > 0 ? `<div style="background:rgba(59,130,246,0.08);border:1px solid rgba(59,130,246,0.2);border-radius:1rem;padding:1rem;margin-bottom:0.75rem;">
            <p style="color:rgba(59,130,246,0.6);font-size:0.625rem;text-transform:uppercase;font-weight:900;margin-bottom:0.75rem;">🔬 الاستخدامات الشائعة</p>
            <ul style="margin:0;padding:0;list-style:none;space-y:0.5rem;">
                ${uses.slice(0,4).map(u => `<li style="color:rgba(255,255,255,0.8);font-size:0.8rem;padding:0.4rem 0;border-bottom:1px solid rgba(255,255,255,0.05);">✦ ${u.trim()}</li>`).join('')}
            </ul>
        </div>` : ''}

        <!-- تذييل -->
        <div style="text-align:center;padding:1rem;">
            <p style="color:rgba(255,255,255,0.15);font-size:0.625rem;font-family:monospace;">ERG SYSTEM — الدفاع المدني الأردني</p>
            <p style="color:rgba(220,38,38,0.3);font-size:0.625rem;margin-top:0.25rem;">⚠️ هذه المعلومات للاستخدام الميداني فقط</p>
        </div>
    </div>`;
};



// ===== QR Code للمواد =====
window.generateMaterialQR = (un, name) => {
    if (window.featDenied('qrCode')) return;
    const modal = document.createElement('div');
    modal.id = 'qrModal';
        modal.className = 'lux-modal-cyan';
    modal.style.cssText = 'position:fixed;inset:0;z-index:999999;display:flex;align-items:center;justify-content:center;padding:1rem;';
    const url = `${location.href.split('?')[0]}?un=${un}`;
    modal.innerHTML = `
        <div style="background:linear-gradient(145deg,#0e0b1a,#080814);border:1px solid rgba(139,92,246,0.3);border-radius:2rem;padding:2rem;max-width:340px;width:100%;text-align:center;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.5rem;">
                <button onclick="document.getElementById('qrModal').remove()" style="background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:0.75rem;width:2rem;height:2rem;color:rgba(255,255,255,0.4);cursor:pointer;font-size:0.875rem;">✕</button>
                <div>
                    <p style="color:white;font-weight:900;font-size:0.875rem;">QR المادة الخطرة</p>
                    <p style="color:rgba(139,92,246,0.6);font-size:0.625rem;font-family:monospace;text-transform:uppercase;">Hazmat QR Code</p>
                </div>
                <div style="width:2rem;"></div>
            </div>
            <div id="qrContainer" style="background:white;border-radius:1rem;padding:1rem;margin-bottom:1rem;display:flex;justify-content:center;"></div>
            <p style="color:#a78bfa;font-weight:900;font-size:0.875rem;margin-bottom:0.25rem;">${esc(name)}</p>
            <p style="color:rgba(255,255,255,0.4);font-size:0.75rem;font-family:monospace;">UN ${un}</p>
            <p style="color:rgba(255,255,255,0.2);font-size:0.625rem;margin-top:0.5rem;word-break:break-all;">${url}</p>
            <button onclick="
                const img = document.querySelector('#qrContainer img');
                if (img) {
                    const a = document.createElement('a');
                    a.href = img.src;
                    a.download = 'QR_UN${un}.png';
                    a.click();
                }" style="margin-top:1rem;width:100%;padding:0.75rem;border-radius:1rem;background:rgba(139,92,246,0.2);border:1px solid rgba(139,92,246,0.4);color:#a78bfa;font-weight:900;font-size:0.75rem;cursor:pointer;">
                ⬇️ تحميل QR
            </button>
        </div>`;
    document.body.appendChild(modal);

    // توليد QR باستخدام مكتبة خارجية
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';
    script.onload = () => {
        new QRCode(document.getElementById('qrContainer'), {
            text: url,
            width: 200,
            height: 200,
            colorDark: '#1e1b4b',
            colorLight: '#ffffff',
            correctLevel: QRCode.CorrectLevel.H
        });
    };
    document.head.appendChild(script);
};



// ===== Barcode / QR Scanner =====
window.openBarcodeScanner = () => {
    const modal = document.getElementById('barcodeScannerModal');
    if (modal) { modal.classList.remove('hidden'); modal.classList.add('flex'); }
    window.startBarcodeStream();
};

window.closeBarcodeScanner = () => {
    const modal = document.getElementById('barcodeScannerModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); }
    const video = document.getElementById('barcodeVideo');
    if (video?.srcObject) {
        video.srcObject.getTracks().forEach(t => t.stop());
        video.srcObject = null;
    }
    if (window._barcodeInterval) { clearInterval(window._barcodeInterval); window._barcodeInterval = null; }
};

window.startBarcodeStream = async () => {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        const video = document.getElementById('barcodeVideo');
        if (video) { video.srcObject = stream; video.play(); }

        if (!('BarcodeDetector' in window)) {
            document.getElementById('barcodeScanStatus').textContent = '⚠️ المتصفح لا يدعم المسح التلقائي — أدخل الرقم يدوياً';
            return;
        }

        const detector = new BarcodeDetector({ formats: ['qr_code', 'code_128', 'ean_13', 'code_39'] });
        window._barcodeInterval = setInterval(async () => {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                canvas.getContext('2d').drawImage(video, 0, 0);
                const barcodes = await detector.detect(canvas);
                if (barcodes.length > 0) {
                    const code = barcodes[0].rawValue;
                    document.getElementById('barcodeScanStatus').textContent = `✅ تم المسح: ${code}`;
                    clearInterval(window._barcodeInterval);
                    window.closeBarcodeScanner();
                    // البحث التلقائي بالكود الممسوح
                    const sInput = document.getElementById('sInput');
                    if (sInput) {
                        sInput.value = code;
                        window.handleSearch();
                        window.showNotif(`✅ تم مسح الكود: ${code}`, 'success');
                    }
                }
            } catch(e) {}
        }, 500);
    } catch(e) {
        document.getElementById('barcodeScanStatus').textContent = '⛔ لا يمكن الوصول للكاميرا';
    }
};


window.switchChatRoom = () => {
    const sel = document.getElementById('chatTargetSelect');
    if (!sel) return;
    window._activeChatKey = sel.value;
    window.loadChatMessages(sel.value);
};

window.sendMaintenanceAlert = async () => {
    window.showConfirm('تنبيه صيانة', 'إرسال تنبيه صيانة لجميع القادة؟', async () => {
        try {
            await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'chats', 'MASTER_BROADCAST', 'messages'), {
                text: '🔧 تنبيه: التطبيق قيد الصيانة والتحديث حالياً. نعتذر عن أي انقطاع مؤقت.',
                senderId: 'MASTER',
                senderName: '🛡️ الدعم والصيانة - الإدارة',
                senderRole: 'master',
                timestamp: Date.now()
            });
            window.showNotif('✅ تم إرسال تنبيه الصيانة لجميع القادة', 'success');
        } catch(e) { window.showNotif('❌ فشل الإرسال', 'error'); }
    });
};

window.populateChatLeaders = () => {
    const sel = document.getElementById('chatTargetSelect');
    if (!sel) return;
    const leaders = window.subscribers || [];
    const options = `<option value="MASTER_BROADCAST">📢 جميع القادة (بث عام)</option>` +
        leaders.map(l => `<option value="${esc(l.subKey || l.id)}">👤 ${esc(l.ownerName)}</option>`).join('');
    sel.innerHTML = options;
};

window.toggleChat = () => {
    if (window.featDenied('internalChat')) return;
    const win = document.getElementById('winChat');
    if (win && !win.classList.contains('hidden')) {
        window.closeChat();
    } else {
        window.openChat();
    }
};
