// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { doc, setDoc, getDoc, updateDoc, deleteDoc } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';
import { hashInput } from '../../core/firebase-init.js';

// ===== طلب تجديد الاشتراك =====
window.requestRenewal = () => {
    if (window.myCompanyId && window.myCompanyId !== window.activeKey && !window.isCompanyOwner) {
        return window.showNotif('⛔ طلب التجديد متاح لمالك الشركة فقط', 'error');
    }
    const name = window.myLeaderName || 'قائد';
    window.showConfirm(
        'طلب تجديد الاشتراك 🔄',
        'سيتم إرسال طلب التجديد للإدارة عبر النظام.',
        async () => {
            try {
                await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'pending_requests', 'RNW-' + Date.now()), {
                    name: name,
                    type: 'renewal',
                    leaderKey: window.activeKey,
                    companyId: window.myCompanyId || '',
                    companyName: window.myCompanyName || '',
                    status: 'Pending Payment Verification',
                    timestamp: Date.now()
                });
                window.showNotif('✅ تم إرسال طلب التجديد للإدارة', 'success');
                document.getElementById('renewalBtn')?.classList.add('hidden');
                window.logActivity('renewal_request', `طلب تجديد من: ${name}`);
            } catch(e) {
                window.showNotif('❌ فشل إرسال الطلب', 'error');
            }
        }
    );
};


window.closeOrderTracking = () => {
    clearInterval(window._trackingInterval);
    document.getElementById('winOrderTracking')?.classList.add('hidden');
    document.getElementById('winOrderTracking')?.classList.remove('flex');
    window.resetEntryUI();
    const lock = document.getElementById('lockScreen');
    if (lock) { lock.classList.remove('hidden'); lock.classList.add('flex'); }
};



// --- محرك الإدارة والاستجابة المدمج (محدث لدعم التشفير) ---
window.changeUserKey = (type, oldDocId) => {
    // القائد يغير شفرة عضوه — مرة واحدة فقط بدون OTP (العلامة محفوظة في Firebase)
    if (window.userRole === 'leader' && type === 'member') {
        const m = (window.teamMembers || []).find(x => x.id === oldDocId);
        if (m && m.leaderKeyChanged === true && window.isCompanyOwner !== true) {
            window.showNotif("⛔ لقد نفّذت حقك بتغيير الشفرة — يرجى التواصل مع الدعم والصيانة", "error");
            return;
        }
    }

    // فتح النافذة
    const modal = document.getElementById('changeKeyModal');
    if (!modal) return;
    modal.style.display = 'flex';
    window._changeKeyContext = { type, oldDocId, isLeaderChange: window.userRole === 'leader' && window.isCompanyOwner !== true && type === 'member' };

    // تحديد البادئة حسب النوع
    const prefix = type === 'sub' ? 'LDR-' : 'MEM-';
    const prefixEl = document.getElementById('changeKeyPrefix');
    if (prefixEl) prefixEl.textContent = prefix;

    // تفريغ الحقول
    const suffix = document.getElementById('changeKeySuffix');
    const preview = document.getElementById('changeKeyPreview');
    const hidden = document.getElementById('changeKeyInput');
    if (suffix) { suffix.value = ''; suffix.focus(); }
    if (preview) preview.textContent = prefix + 'XXXXXX';
    if (hidden) hidden.value = '';
};

window._updateFullKey = () => {
    const ctx = window._changeKeyContext;
    const prefix = ctx?.type === 'sub' ? 'LDR-' : 'MEM-';
    const suffix = document.getElementById('changeKeySuffix')?.value.toUpperCase().trim() || '';
    const full = prefix + suffix;
    const preview = document.getElementById('changeKeyPreview');
    if (preview) preview.textContent = suffix ? full : prefix + 'XXXXXX';
    const hidden = document.getElementById('changeKeyInput');
    if (hidden) hidden.value = full;
};


window.confirmChangeKey = async () => {
    const ctx = window._changeKeyContext;
    if (!ctx) return;

    const suffix = document.getElementById('changeKeySuffix')?.value.trim();
    if (!suffix) return window.showNotif("أدخل الجزء الجديد من الشفرة أولاً", "error");
    const prefix = ctx.type === 'sub' ? 'LDR-' : 'MEM-';
    const newPlainKey = prefix + suffix.toUpperCase();


    window.closeChangeKeyModal();

    const path = ctx.type === 'sub' ? 'subscribers' : 'team_keys';

    try {
        const oldRef = doc(db, 'artifacts', appId, 'public', 'data', path, ctx.oldDocId);
        const snap = await getDoc(oldRef);

        if (!snap.exists()) return window.showNotif("الملف غير موجود", "error");
        let data = snap.data();

        // الفحص الحاسم من Firebase: القائد له تغيير واحد فقط
        if (ctx.isLeaderChange && data.leaderKeyChanged === true) {
            return window.showNotif("⛔ لقد نفّذت حقك بتغيير الشفرة — يرجى التواصل مع الدعم والصيانة", "error");
        }
        if (ctx.isLeaderChange) data.leaderKeyChanged = true;   // يُنسخ مع المستند الجديد
        else delete data.leaderKeyChanged;                       // تغيير المدير يعيد الحق للقائد

                const _ns = data.nsId || '';
        if (!_ns) return window.showNotif("⛔ هذا الحساب بلا رمز شركة (nsId)، لا يمكن تغيير شفرته", "error");
        const hashedKey = await window.nsDocId(_ns, newPlainKey);
        const maskedKey = newPlainKey.substring(0, 4) + "***" + newPlainKey.slice(-2);

        if (ctx.type === 'sub') {
            data.subKey = maskedKey;
        } else {
            data.teamKey = maskedKey;
        }
        data.secretKey = newPlainKey;
        data.isEncrypted = true;
        data.updatedAt = Date.now();

        const newRef = doc(db, 'artifacts', appId, 'public', 'data', path, hashedKey);
        if (hashedKey !== ctx.oldDocId) {
            const _dup = await getDoc(newRef);
            const _dupLegacy = newPlainKey !== ctx.oldDocId ? await getDoc(doc(db, 'artifacts', appId, 'public', 'data', path, newPlainKey)) : null;
            if (_dup.exists() || (_dupLegacy && _dupLegacy.exists())) {
                return window.showNotif("⛔ هذه الشفرة غير متاحة، اختر شفرة أخرى", "error");
            }
        }
        await setDoc(newRef, data);

        if (hashedKey !== ctx.oldDocId) {
            await deleteDoc(oldRef);
        }

        window.showNotif("تم تغيير وتشفير الشفرة بنجاح 🔒", "success");
        window.closeMemberDetailModal?.(); window.closeSubDetailModal?.();
        let _tries = 0;
        const _t = setInterval(() => {
            _tries++;
            const list = ctx.type === 'sub' ? (window.subscribers || []) : (window.teamMembers || []);
            if (list.some(x => x.id === hashedKey)) {
                clearInterval(_t);
                if (ctx.type === 'sub') window.openSubDetail(hashedKey); else window.openMemberDetail(hashedKey);
            } else if (_tries > 20) clearInterval(_t);
        }, 300);
    } catch (e) {
        window.showNotif("فشل في تغيير الشفرة", "error");
        console.error(e);
    }
};

window.closeChangeKeyModal = () => {
    const m = document.getElementById('changeKeyModal');
    if (m) m.style.display = 'none';
    window._changeKeyContext = null;
};





const getIsoValue = (val) => {
    if (!val) return "--";
    const parts = String(val).split('/');
    if (window.leakSize === 'small') {
        return parts[0] ? parts[0].trim() : val;
    } else {
        return parts[1] ? parts[1].trim() : (parts[0] ? parts[0].trim() : val);
    }
};
window.getIsoValue = getIsoValue;





// --- 2. محرك الاستجابة MASTER (المحاكي والملصقات) ---
        window.renderMaterialUI = (m) => {
            document.getElementById('resView')?.classList.remove('hidden');
            document.getElementById('sideQuickNav')?.classList.remove('hidden');
            window.applySideFeatures?.();


// --- تحديث مسافات العزل في التصميم المطور الجديد ---
const isoInit = document.getElementById('iso_initial');
    const isoDay = document.getElementById('iso_day');
    const isoNight = document.getElementById('iso_night');

    if (isoInit && isoDay && isoNight) {
        // استخدام الدالة الذكية getIsoValue لكل حالة
        isoInit.textContent = getIsoValue(m.isolation?.initial);
        isoDay.textContent = getIsoValue(m.isolation?.day);
        isoNight.textContent = getIsoValue(m.isolation?.night);
    }

            
            const safeUpdate = (id, val, isHTML = false) => {
                const el = document.getElementById(id);
                if (el) { if (isHTML) el.innerHTML = val; else el.textContent = val; }
            };

            safeUpdate('resU', m.un || m.UN || "----");
            safeUpdate('resN', m.name || m.Name || "غير معروف");
            safeUpdate('resForm', (m.formula || "--").replace(/(\d+)/g, '<span class="formula-sub">$1</span>'), true);
            safeUpdate('resGuideNum', m.guide || m.Guide || "--");
            safeUpdate('resA', m.extinguishingAgent || "راجع الدليل.");
            safeUpdate('resPpe', m.ppe || "وقاية كاملة.");


// --- الخطوة الجديدة: تحديث نقاط استخدام المادة (4 نقاط) ---
    const usagePointsCont = document.getElementById('usagePoints');
    if (usagePointsCont) {
        // جلب البيانات من حقل 'uses' أو 'Usage' في السحابة
        const points = Array.isArray(m.uses) ? m.uses : (m.Usage ? m.Usage.split('\n') : ["لا توجد بروتوكولات استخدام مسجلة."]);
        usagePointsCont.innerHTML = points.slice(0, 4).map(point => `
            <div class="flex items-start gap-4 p-4 bg-white/5 rounded-2xl border border-white/5 hover:bg-blue-600/5 transition-all">
                <span class="text-blue-500 font-black text-xl">✦</span>
                <p class="text-slate-200 font-bold italic text-lg leading-tight text-right">${point.trim()}</p>
            </div>
        `).join('');
    }


            const lb = (id, data) => { 
                const el = document.getElementById(id);
                if(el) {
                    let pts = Array.isArray(data) ? data : (typeof data === 'string' ? data.split('\n') : []);
                    el.innerHTML = pts.map(t => `<li class='flex gap-3 text-lg font-bold italic text-right'><span class='text-blue-500'>●</span>${t.trim()}</li>`).join('');
                }
            };
            lb('listH', m.hazards); lb('listF', m.fire); lb('listS', m.spill);
            lb('listHandling', m.handling);
            const handlingSec = document.getElementById('handlingSection');
            if (handlingSec) handlingSec.classList.toggle('hidden', !m.handling || m.handling.length === 0);
            if(window.drawPlacard) window.drawPlacard(m.class || "خطر");
            document.getElementById('btnCameoCheck')?.classList.toggle('hidden', !(window.cameoAllowed && window.cameoAllowed()));
                    if(window.drawPlume) window.drawPlume(m);
        };


window.drawPlume = (m) => {
    const canvas = document.getElementById('plumeCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    // تنظيف الكانفاس مع إضافة لمسة تباين
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const cx = canvas.width / 2;
    const cy = canvas.height * 0.75; // رفع نقطة المركز قليلاً للأعلى

    const parse = (s) => { 
        if (!s) return 0; 
        let v = parseFloat(String(s).match(/\d+(\.\d+)?/)?.[0] || 0); 
        return String(s).includes("كم") ? v * 1000 : v; 
    };

    const iVal = window.leakSize === "small" ? parse(m.isolation?.initial?.split('/')[0] || m.isolation?.initial) : parse(m.isolation?.initial?.split('/')[1] || m.isolation?.initial);
    const eVal = window.leakSize === "small" ? parse(m.isolation?.day?.split('/')[0] || m.isolation?.day) : parse(m.isolation?.day?.split('/')[1] || m.isolation?.day);

    const scale = 0.25; // تحسين مقياس الرسم
    const r_iso = Math.max(40, Math.min(iVal * scale, 150)); 
    const l_evac = Math.max(100, Math.min(eVal * scale, 450)); 

    // --- 1. رسم دوائر المدى الرادارية (Background Grid) ---
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = "rgba(0, 209, 255, 0.1)";
    ctx.setLineDash([2, 4]);
    for(let r = 50; r <= 400; r += 50) {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
    }
    
    // رسم خطوط الزوايا (Crosshair)
    ctx.beginPath();
    ctx.moveTo(-canvas.width, 0); ctx.lineTo(canvas.width, 0);
    ctx.moveTo(0, -canvas.height); ctx.lineTo(0, canvas.height);
    ctx.stroke();
    ctx.restore();

    // --- 2. رسم السحابة التكتيكية (The Plume) ---
    ctx.save();
    ctx.translate(cx, cy);
    const angleRad = (window.windDirection - 180) * (Math.PI / 180);
    ctx.rotate(angleRad);

    if (eVal > 0) {
        const spreadWidth = 50 + (window.ambientTemp * 0.5) + (window.windSpeed * 0.2);
        
        ctx.shadowBlur = 20;
        ctx.shadowColor = "rgba(249, 115, 22, 0.5)"; // توهج السحابة

        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(-spreadWidth, -l_evac/3, -spreadWidth/1.5, -l_evac, 0, -l_evac);
        ctx.bezierCurveTo(spreadWidth/1.5, -l_evac, spreadWidth, -l_evac/3, 0, 0);
        
        const grad = ctx.createLinearGradient(0, 0, 0, -l_evac);
        grad.addColorStop(0, 'rgba(249, 115, 22, 0.8)'); // لون برتقالي تكتيكي كثيف
        grad.addColorStop(0.5, 'rgba(249, 115, 22, 0.3)');
        grad.addColorStop(1, 'rgba(249, 115, 22, 0)'); 
        
        ctx.fillStyle = grad;
        ctx.fill();
        
        // رسم حدود السحابة بخط متوهج
        ctx.setLineDash([]);
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(249, 115, 22, 0.6)';
        ctx.stroke();
    }

    // --- 3. منطقة العزل (Danger Zone) ---
    ctx.shadowBlur = 15;
    ctx.shadowColor = "rgba(255, 0, 0, 0.5)";
    ctx.beginPath();
    ctx.arc(0, 0, r_iso, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.2)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#ef4444';
    ctx.stroke();

    // --- 4. نقطة التصادم (Impact Point) ---
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.strokeStyle = "#ff0000";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.restore();

    // --- 5. تسميات البيانات على الكانفاس ---
    ctx.fillStyle = "rgba(0, 209, 255, 0.8)";
    ctx.font = "bold 12px monospace";
    ctx.textAlign = "right";
    ctx.fillText(`RANGE: ${eVal}m`, canvas.width - 20, canvas.height - 20);
    ctx.textAlign = "left";
    ctx.fillText(`ZONE: ${iVal}m`, 20, canvas.height - 20);
    
    // علامة "بؤرة الحادث" التكتيكية
    ctx.fillStyle = "white";
    ctx.font = "900 14px Tajawal";
    ctx.textAlign = "center";
    ctx.shadowBlur = 10;
    ctx.shadowColor = "#000";
    ctx.fillText("⚠️ موقع الحادث", cx, cy + 40);
};




// --- 3. بوابة الدخول السيادية (مقفل تشفيرياً 100%) ---


// ===== نظام الفترة التجريبية =====
window.startTrialMode = () => {
    document.getElementById('entryOptions')?.classList.add('hidden');
    document.getElementById('trialFields')?.classList.remove('hidden');
};

window.requestTrial = async () => {
    const name = document.getElementById('trialNameInput')?.value.trim();
    const phone = document.getElementById('trialPhoneInput')?.value.trim();
    const trialEmail = document.getElementById('trialEmailInput')?.value.trim();
    const msgEl = document.getElementById('trialMsg');

    if (!name || name.length < 3) { if(msgEl){msgEl.textContent='⚠️ أدخل الاسم الكامل';msgEl.style.color='#f59e0b';} return; }
    if (!phone || phone.length < 9) { if(msgEl){msgEl.textContent='⚠️ أدخل رقم هاتف صحيح';msgEl.style.color='#f59e0b';} return; }

    if(msgEl){msgEl.textContent='⏳ جاري إرسال الطلب...';msgEl.style.color='#60a5fa';}

    try {
        // التحقق من الحظر
        const phoneHash = await hashInput(phone, 'TRIAL_SALT_2024');
        const blockedSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'blocked_trials', phoneHash));
        if (blockedSnap.exists()) {
            if(msgEl){msgEl.textContent='⛔ هذا الرقم محظور من التجربة المجانية';msgEl.style.color='#ef4444';}
            return;
        }

        // التحقق من وجود طلب سابق
        const existingSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'trials', phoneHash));
        if (existingSnap.exists()) {
            const d = existingSnap.data();
            if (d.status === 'pending') {
                if(msgEl){msgEl.textContent='⏳ طلبك قيد المراجعة من الإدارة';msgEl.style.color='#f59e0b';}
                return;
            }
            if (d.status === 'active' && d.expiryDate > Date.now()) {
                if (msgEl) { msgEl.textContent = '✅ تجربتك مفعّلة. ادخل من «تسجيل الدخول» برمز الشركة وكود القائد المرسلين لك.'; msgEl.style.color = '#10b981'; }
                return;
                const daysLeft = Math.ceil((d.expiryDate - Date.now()) / (1000*60*60*24));
                window.activeKey = phoneHash;
                window.listenMasterBroadcast?.();
                window.isTrial = true;
                window.trialDaysLeft = daysLeft;
                return window.launchOS('leader', phoneHash, `مرحباً ${name} — تجربتك نشطة (${daysLeft} أيام متبقية)`);
            }
            if (d.status === 'rejected') {
                if(msgEl){msgEl.textContent='❌ تم رفض طلب تجربتك من الإدارة';msgEl.style.color='#ef4444';}
                return;
            }
            if (d.expiryDate && d.expiryDate < Date.now()) {
                if(msgEl){msgEl.textContent='⛔ انتهت فترة تجربتك المجانية';msgEl.style.color='#ef4444';}
                return;
            }
        }

        // حفظ الطلب بحالة pending
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'trials', phoneHash), {
            name, phone, email: trialEmail || '',
            phoneHash, status: 'pending',
            requestedAt: Date.now(),
            expiryDate: null,
            maxMembers: 2
        });

        // إشعار المدير
        const notifyTime = new Date().toLocaleString('ar-SA');
        window.sendEmail('template_mf871pf', 'gh247121@gmail.com', 'المدير', {
            activation_code: `طلب تجربة مجانية جديد\n\nالاسم: ${name}\nالهاتف: ${phone}\nالوقت: ${notifyTime}\n\nيرجى الموافقة أو الرفض من نافذة المالية والاشتراكات`
        });

        if(msgEl){msgEl.textContent='✅ تم إرسال طلبك — انتظر موافقة الإدارة خلال 24 ساعة';msgEl.style.color='#10b981';}

    } catch(e) {
        if(msgEl){msgEl.textContent='❌ خطأ في الإرسال، حاول مجدداً';msgEl.style.color='#ef4444';}
    }
};

// رفض التجربة من المدير
window.rejectTrialByAdmin = async (phoneHash, name) => {
    window.showConfirm('رفض الطلب', `رفض طلب تجربة ${name}؟`, async () => {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'trials', phoneHash), {
            status: 'rejected',
            rejectedAt: Date.now()
        });
        window.showNotif(`❌ تم رفض طلب ${name}`, 'error');
        window.loadTrials();
    });
};
// تفعيل التجربة من المدير — ينشئ حساباً حقيقياً مؤقتاً (مساحة أسماء مستقلة + قائد واحد) بدل جلسة مجهولة
window.activateTrialByAdmin = async (phoneHash, name, phone, email) => {
    try {
        const trialRef = doc(db, 'artifacts', appId, 'public', 'data', 'trials', phoneHash);
        const tSnap = await getDoc(trialRef);
        if (tSnap.exists() && tSnap.data().status === 'active') {
            return window.showNotif('ℹ️ هذه التجربة مفعّلة مسبقاً', 'error');
        }
        const expiryMs = Date.now() + 3 * 24 * 60 * 60 * 1000;
        const expiryStr = new Date(expiryMs).toISOString().split('T')[0];

        // حساب حقيقي مؤقت: رمز تعريفي خاص + قائد واحد (يضيف حتى عضوين)
        const nsId = 'NS-' + window.genAccessCode().slice(0, 8);
        const accessCode = await window.ensureCompanyAccess(nsId, 'تجربة: ' + name);
        const plainKey = 'LDR-' + window.genAccessCode().slice(0, 8);
        const maskedKey = plainKey.substring(0, 4) + '***' + plainKey.slice(-2);
        const hk = await window.nsDocId(nsId, plainKey);
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'subscribers', hk), {
            ownerName: name,
            phone: phone || '',
            subKey: maskedKey,
            secretKey: plainKey,
            nsId,
            isEncrypted: true,
            isPaid: true,
            paymentStatus: 'comp',
            paymentMethod: 'trial',
            pricePaid: 0,
            status: 'active',
            expiryDate: expiryStr,
            maxMembers: 2,
            features: null,
            companyId: nsId,
            companyName: 'تجربة: ' + name,
            isCompanyOwner: true,
            isLeader: true,
            isTrial: true,
            trialPhoneHash: phoneHash,
            createdAt: Date.now(),
            updatedAt: Date.now()
        });

        await updateDoc(trialRef, {
            status: 'active',
            expiryDate: expiryMs,
            activatedAt: Date.now(),
            maxMembers: 2
        });

        const codesText = 'تجربتك المجانية مفعّلة لمدة 3 أيام (حتى ' + expiryStr + ')\n\n' +
            'للدخول: افتح «تسجيل الدخول» ثم أدخل:\n' +
            '1) الرمز التعريفي: ' + accessCode + '\n' +
            '2) اختر «قائد»\n' +
            '3) الكود: ' + plainKey.replace(/^LDR-/, '');

        // إشعار المشترك: موعد التجربة + بيانات الدخول (إن وُجد بريده)
        if (email) {
            const startDate = new Date().toLocaleDateString('ar-SA');
            const expiryDateStr = new Date(expiryMs).toLocaleDateString('ar-SA');
            window.sendEmail('template_6stfptk', email, name, { start_date: startDate, expiry_date: expiryDateStr });
            window.sendEmail('template_mf871pf', email, name, { activation_code: codesText });
        }

        window.showKeyAlert('✅ تجربة ' + name + ' — أرسل له هذه البيانات', codesText.replace(/\n/g, '   |   '));
        window.logActivity?.('trial_activate', 'تفعيل تجربة مجانية: ' + name);
        window.loadTrials();
    } catch (e) {
        console.error('activateTrialByAdmin error:', e);
        window.showNotif('⛔ فشل تفعيل التجربة', 'error');
    }
};

export { getIsoValue };
