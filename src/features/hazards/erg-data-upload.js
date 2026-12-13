// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, doc, query, getDocs, writeBatch, where } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';

// ======================================================
// محرك رفع بيانات ERG — النظام المطور
// ======================================================

// متغير عالمي لتخزين بيانات الملف المختار
window._ergFileData = null;

// --- التبديل بين التابَيْن ---
window.switchImportTab = (tab) => {
    const pane1 = document.getElementById('impPane1');
    const pane2 = document.getElementById('impPane2');
    const pane3 = document.getElementById('impPane3');
    const btn1  = document.getElementById('impTab1');
    const btn2  = document.getElementById('impTab2');
    const btn3  = document.getElementById('impTab3');

    const panes = { 1: pane1, 2: pane2, 3: pane3 };
    const btns  = { 1: btn1, 2: btn2, 3: btn3 };

    Object.keys(panes).forEach(k => {
        if (Number(k) === tab) {
            panes[k]?.classList.remove('hidden');
            btns[k]?.classList.replace('bg-white/5', 'bg-cyan-600');
            btns[k]?.classList.replace('text-white/50', 'text-white');
        } else {
            panes[k]?.classList.add('hidden');
            btns[k]?.classList.replace('bg-cyan-600', 'bg-white/5');
            btns[k]?.classList.replace('text-white', 'text-white/50');
        }
    });
};

// --- معالجة اختيار الملف ---
window.handleERGFileSelect = (file) => {
    if (!file || !file.name.endsWith('.json')) {
        window.showNotif('⚠️ يرجى اختيار ملف JSON فقط', 'error');
        return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const parsed = JSON.parse(e.target.result);

            // دعم صيغتين: {"erg":[...]} أو [...]
            const items = Array.isArray(parsed) ? parsed
                        : (parsed.erg ? parsed.erg : null);

            if (!items || items.length === 0) {
                window.showNotif('❌ الملف لا يحتوي على بيانات ERG صالحة', 'error');
                return;
            }

            // التحقق من وجود حقل un في البيانات
            const validItems = items.filter(i => i.un || i.UN);
            if (validItems.length === 0) {
                window.showNotif('❌ لا توجد مواد بحقل UN صالح', 'error');
                return;
            }

            window._ergFileData = validItems;

            // عرض المعاينة
            const preview = document.getElementById('ergFilePreview');
            if (preview) {
                preview.classList.remove('hidden');
                document.getElementById('erg_file_name').textContent = file.name;
                document.getElementById('erg_file_count').textContent =
                    `✅ ${validItems.length} مادة صالحة | ${items.length - validItems.length} تجاهل`;
                document.getElementById('erg_sample').textContent =
                    JSON.stringify(validItems[0], null, 2).substring(0, 300) + '...';
                document.getElementById('ergDropZone')?.classList.add('hidden');
            }

            // تفعيل زر الرفع
            const btn = document.getElementById('ergUploadBtn');
            if (btn) btn.removeAttribute('disabled');

            window.showNotif(`📂 تم تحميل: ${validItems.length} مادة — جاهز للرفع`, 'success');

        } catch (err) {
            window.showNotif('❌ ملف JSON تالف أو غير صالح', 'error');
            console.error('ERG Parse Error:', err);
        }
    };
    reader.readAsText(file);
};

// --- رفع الملف المختار إلى السحابة ---
window.uploadERGFromFile = async () => {
    if (!window._ergFileData || window._ergFileData.length === 0) {
        window.showNotif('يرجى اختيار ملف أولاً', 'error');
        return;
    }

    const progressEl  = document.getElementById('ergUploadProgress');
    const progressBar = document.getElementById('ergProgressBar');
    const progressTxt = document.getElementById('ergProgressText');
    const uploadBtn   = document.getElementById('ergUploadBtn');

    if (progressEl) progressEl.classList.remove('hidden');
    if (uploadBtn)  uploadBtn.setAttribute('disabled', '');

    const data     = window._ergFileData;
    const total    = data.length;
    let   uploaded = 0;
    let   batchOps = 0;

    try {
        let batch = writeBatch(db);

        for (const item of data) {
            const unKey = String(item.un || item.UN);
            const ref   = doc(db, 'artifacts', appId, 'public', 'data', 'erg_full_registry', unKey);
            batch.set(ref, item);
            batchOps++;
            uploaded++;

            // تحديث شريط التقدم
            const pct = Math.round((uploaded / total) * 100);
            if (progressBar) progressBar.style.width = pct + '%';
            if (progressTxt) progressTxt.textContent = pct + '%';

            // Firebase: أقصى 500 عملية لكل Batch
            if (batchOps === 500) {
                await batch.commit();
                batch = writeBatch(db);
                batchOps = 0;
            }
        }

        if (batchOps > 0) await batch.commit();

        // تحديث قاعدة البيانات المحلية فوراً
        window.appData = data;

        window.showNotif(`🚀 تم رفع ${total} مادة بنجاح`, 'success');
        window.logActivity('erg_upload', `رفع ${total} مادة من ملف JSON`);
        window.clearERGFile();
        window.loadImportStats();

    } catch (err) {
        console.error('ERG Upload Error:', err);
        window.showNotif('❌ فشل الرفع — تحقق من الاتصال', 'error');
    } finally {
        if (uploadBtn) uploadBtn.removeAttribute('disabled');
    }
};

// --- مسح الملف المختار ---
window.clearERGFile = () => {
    window._ergFileData = null;
    document.getElementById('ergFileInput').value = '';
    document.getElementById('ergFilePreview')?.classList.add('hidden');
    document.getElementById('ergDropZone')?.classList.remove('hidden');
    document.getElementById('ergUploadProgress')?.classList.add('hidden');
    const bar = document.getElementById('ergProgressBar');
if (bar) bar.style.width = '0%';
    document.getElementById('ergUploadBtn')?.setAttribute('disabled', '');
};



// ======================================================
// محرك رفع أدلة ERG (Guides) — يدعم ملفات متعددة
// ======================================================

window._guidesFileData = null;

// --- معالجة اختيار ملف/ملفات الأدلة ---
window.handleGuidesFileSelect = (files) => {
    if (!files || files.length === 0) return;

    const fileArray = Array.from(files).filter(f => f.name.endsWith('.json'));
    if (fileArray.length === 0) {
        window.showNotif('⚠️ يرجى اختيار ملفات JSON فقط', 'error');
        return;
    }

    let combined = [];
    let fileNames = [];
    let filesProcessed = 0;
    let hadError = false;

    fileArray.forEach(file => {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const parsed = JSON.parse(e.target.result);

                // دعم صيغة {"hazmat": [...]}
                const items = Array.isArray(parsed) ? parsed
                            : (parsed.hazmat ? parsed.hazmat : null);

                if (!items || items.length === 0) {
                    throw new Error('لا توجد بيانات أدلة صالحة في ' + file.name);
                }

                combined = combined.concat(items);
                fileNames.push(file.name);

            } catch (err) {
                hadError = true;
                window.showNotif(`❌ ملف ${file.name} غير صالح أو تالف`, 'error');
                console.error('Guides Parse Error:', err);
            } finally {
                filesProcessed++;

                if (filesProcessed === fileArray.length) {
                    if (combined.length === 0) {
                        window.showNotif('❌ لم يتم العثور على أي أدلة صالحة', 'error');
                        return;
                    }

                    // التحقق من وجود حقل id بصيغة erg-guide-XXX
                    const validItems = combined.filter(g => g.id && /erg-guide-\d+/.test(g.id));
                    if (validItems.length === 0) {
                        window.showNotif('❌ لا توجد أدلة بحقل id صالح (erg-guide-XXX)', 'error');
                        return;
                    }

                    window._guidesFileData = validItems;

                    const preview = document.getElementById('guidesFilePreview');
                    if (preview) {
                        preview.classList.remove('hidden');
                        document.getElementById('guides_file_names').textContent = fileNames.join(', ');
                        document.getElementById('guides_file_count').textContent =
                            `✅ ${validItems.length} دليل صالح من ${fileArray.length} ملف${hadError ? ' (بعض الملفات تجاهلت لوجود خطأ)' : ''}`;
                        document.getElementById('guides_sample').textContent =
                            JSON.stringify(validItems[0], null, 2).substring(0, 300) + '...';
                        document.getElementById('guidesDropZone')?.classList.add('hidden');
                    }

                    const btn = document.getElementById('guidesUploadBtn');
                    if (btn) btn.removeAttribute('disabled');

                    window.showNotif(`📂 تم تحميل: ${validItems.length} دليل — جاهز للرفع`, 'success');
                }
            }
        };
        reader.readAsText(file);
    });
};

// --- رفع الأدلة إلى erg_guides ---
window.uploadGuidesFromFile = async () => {
    if (!window._guidesFileData || window._guidesFileData.length === 0) {
        window.showNotif('يرجى اختيار ملف أولاً', 'error');
        return;
    }

    const progressEl  = document.getElementById('guidesUploadProgress');
    const progressBar = document.getElementById('guidesProgressBar');
    const progressTxt = document.getElementById('guidesProgressText');
    const uploadBtn   = document.getElementById('guidesUploadBtn');

    if (progressEl) progressEl.classList.remove('hidden');
    if (uploadBtn)  uploadBtn.setAttribute('disabled', '');

    const data     = window._guidesFileData;
    const total    = data.length;
    let   uploaded = 0;
    let   batchOps = 0;

    try {
        let batch = writeBatch(db);

        for (const item of data) {
            // استخراج رقم الدليل من id مثل "erg-guide-111" → "111"
            const guideNumMatch = String(item.id).match(/erg-guide-(\d+)/);
            const docKey = guideNumMatch ? guideNumMatch[1] : String(item.id);

            const ref = doc(db, 'artifacts', appId, 'public', 'data', 'erg_guides', docKey);
            batch.set(ref, item);
            batchOps++;
            uploaded++;

            const pct = Math.round((uploaded / total) * 100);
            if (progressBar) progressBar.style.width = pct + '%';
            if (progressTxt) progressTxt.textContent = pct + '%';

            if (batchOps === 500) {
                await batch.commit();
                batch = writeBatch(db);
                batchOps = 0;
            }
        }

        if (batchOps > 0) await batch.commit();

        window.showNotif(`🚀 تم رفع ${total} دليل بنجاح`, 'success');
        window.logActivity('guides_upload', `رفع ${total} دليل من ملفات JSON`);
        window.clearGuidesFile();

    } catch (err) {
        console.error('Guides Upload Error:', err);
        window.showNotif('❌ فشل الرفع — تحقق من الاتصال', 'error');
    } finally {
        if (uploadBtn) uploadBtn.removeAttribute('disabled');
    }
};

// --- مسح الملف المختار ---
window.clearGuidesFile = () => {
    window._guidesFileData = null;
    document.getElementById('guidesFileInput').value = '';
    document.getElementById('guidesFilePreview')?.classList.add('hidden');
    document.getElementById('guidesDropZone')?.classList.remove('hidden');
    document.getElementById('guidesUploadProgress')?.classList.add('hidden');
    const bar = document.getElementById('guidesProgressBar');
    if (bar) bar.style.width = '0%';
    document.getElementById('guidesUploadBtn')?.setAttribute('disabled', '');
};

// ======================================================
// مسح شامل لبيانات ERG فقط (المواد + الأدلة)
// لا يمسح المستخدمين/المشتركين/البلاغات
// ======================================================
window.clearAllERGData = () => {
    window.showConfirm(
        "⚠️ مسح كل بيانات ERG",
        "سيتم حذف جميع المواد (erg_full_registry) وجميع الأدلة (erg_guides) نهائياً من السحابة. لن يتم حذف المستخدمين أو المشتركين أو البلاغات. هذا الإجراء لا يمكن التراجع عنه. هل أنت متأكد؟",
        async () => {
            // تأكيد ثانٍ احترازي
            window.showConfirm(
                "🚨 تأكيد نهائي",
                "هذا هو التأكيد الأخير. سيتم حذف كل المواد والأدلة بشكل نهائي الآن. متابعة؟",
                async () => {
                    try {
                        window.showNotif("جاري حذف بيانات ERG...", "info");

                        const collections = ['erg_full_registry', 'erg_guides'];
                        let totalDeleted = 0;

                        for (const colName of collections) {
                            const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', colName));
                            let batch = writeBatch(db);
                            let ops = 0;

                            for (const d of snap.docs) {
                                batch.delete(d.ref);
                                ops++;
                                totalDeleted++;

                                if (ops === 500) {
                                    await batch.commit();
                                    batch = writeBatch(db);
                                    ops = 0;
                                }
                            }

                            if (ops > 0) await batch.commit();
                        }

                        // تنظيف البيانات المحلية كذلك
                        window.appData = [];
                        window.guideData = {};

                        window.showNotif(`✅ تم حذف ${totalDeleted} وثيقة (مواد + أدلة) بنجاح`, "success");
                        window.logActivity('erg_full_wipe', `مسح شامل لبيانات ERG — ${totalDeleted} وثيقة`);
                        window.loadImportStats?.();

                    } catch (err) {
                        console.error('Clear ERG Data Error:', err);
                        window.showNotif('❌ فشل المسح — تحقق من الاتصال', 'error');
                    }
                }
            );
        }
    );
};

// --- تحميل إحصائيات قاعدة البيانات ---
window.loadImportStats = async () => {
    try {
        // عدد المواد السحابية
        const snap = await getDocs(
            collection(db, 'artifacts', appId, 'public', 'data', 'erg_full_registry')
        );
        const cloudCount = snap.size;
        const localCount = window.appData?.length || 0;

        // عدد الأدلة السحابية
        const guidesSnap = await getDocs(
            collection(db, 'artifacts', appId, 'public', 'data', 'erg_guides')
        );
        const guidesCount = guidesSnap.size;

        const lastUpdate = new Date().toLocaleDateString('ar-SA');

        const el = (id) => document.getElementById(id);
        if (el('imp_count_cloud')) el('imp_count_cloud').textContent = cloudCount;
        if (el('imp_count_local')) el('imp_count_local').textContent = localCount;
        if (el('imp_count_guides')) el('imp_count_guides').textContent = guidesCount;
        if (el('imp_last_update')) el('imp_last_update').textContent = lastUpdate;

    } catch(e) {
        console.warn('Stats load failed', e);
    }
};


// --- تحميل إحصائيات سطح المكتب ---
window.loadDesktopStats = async () => {
    const bar = document.getElementById('desktopStats');
    if (!bar) return;
    bar.classList.remove('hidden');
    try {
        const matCount = window.appData?.length || 0;
        document.getElementById('statMaterials').textContent = matCount;
        const statDateEl = document.getElementById('statDate');
        if (statDateEl) statDateEl.textContent = new Date().toLocaleDateString('ar-SA');
        if (window.userRole === 'master' || window.userRole === 'leader') {
            const _tk = collection(db, 'artifacts', appId, 'public', 'data', 'team_keys');
            const membersSnap = await getDocs(window.userRole === 'master' ? _tk : query(_tk, where('parentKey', '==', window.activeKey)));
            document.getElementById('statMembers').textContent = membersSnap.size;
        }
    } catch(e) { console.warn('Desktop stats failed', e); }
};
