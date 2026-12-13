# ERG — منصة الاستجابة الطارئة

## طريقة التحميل (مهم)

كل ملفات `src/` (عدا `src/boot/`) صارت **ES modules** (`type="module"`) تُنفَّذ بترتيب ظهورها في `index.html`:

1. `src/core/firebase-sdk.js` يستورد Firebase SDK ويصدّر دوالها، ويكشفها أيضاً على `window`.
2. باقي الملفات تستورد ما تحتاجه من الملفات **التي سبقتها** بمسارات نسبية (مثل `../../core/firebase.js`).
3. `src/boot/` سكربتات عادية صغيرة تُحمَّل أولاً.

**جسر التوافق:** ما يحتاجه ملف من ملف **تأخّر عنه** في الترتيب، أو يحتاجه كود يُستدعى بالاسم المجرّد، مكشوف على `window` بعد تعريفه (مثل `appId` و`db` و`auth` و`hashInput` و`getDeviceId` و`map` و`fetchSecurityConfig` و`startDataSync`). المتغيرات التي تتغير قيمتها (`db` و`map` و`MASTER_HASH` و`MASTER_SALT` و`MASTER_TOTP_SECRET`) أصبحت خصائص على `window`. دوال `window.xxx` التي تستدعيها أزرار `onclick` في الواجهة لم تتغير.

> **لا تغيّر ترتيب وسوم `<script>` في `index.html`**: كثير من الملفات يغلّف دوالَ ملفات سبقته (نمط `_riskXxxPrev`) أو يعيد تعريفها.
> **لإضافة ملف جديد:** (1) `import` للدوال من `firebase-sdk.js` ومن الملفات السابقة، (2) `export` لما يحتاجه غيره، (3) إن احتاجه ملف أقدم أو كود بالاسم المجرّد فأضف `window.الاسم = الاسم;`، (4) أضف وسمه `type="module"` في المكان المناسب، (5) لا تستورد إلا من ملف سبقه في الترتيب.

## الهيكل

```
index.html                  الواجهة فقط (HTML) + قائمة تحميل الملفات
assets/css/                 base → layout → forms (ثم login-overrides و cameo-windows و risk داخل الصفحة بالترتيب نفسه)
src/boot/                   سكربتات الإقلاع الصغيرة (تُحمَّل أولاً)
src/core/                   Firebase والتخزين والجلسة والصلاحيات ومزامنة البيانات
src/features/               الميزات: subscriptions, auth, companies, incidents, reports, map, hazards, comms, risk
src/ui/                     التنقل والبحث والإشعارات والثيم
api/                        دوال Vercel (login-v2, admin-login)
tools/check.mjs             أداة فحص الهيكل (npm run check)
sw.js                       Service Worker (يخزّن src/ و assets/ للعمل دون اتصال)
```

## ملفات src/ بترتيب التحميل

| الملف | KB | أسطر الأصل (داخل السكربت) |
|---|---|---|
| `src/core/firebase.js` | 1 | 1–18 |
| `src/core/storage.js` | 2 | 19–75 |
| `src/core/firebase-init.js` | 10 | 76–247 |
| `src/features/subscriptions/packages-payment.js` | 28 | 248–761 |
| `src/features/subscriptions/renewal-trial.js` | 24 | 762–1286 |
| `src/features/auth/login.js` | 37 | 1287–1994 |
| `src/features/incidents/emergency-report.js` | 10 | 1995–2174 |
| `src/features/subscriptions/finance.js` | 19 | 2175–2482 |
| `src/features/companies/hierarchy-hub.js` | 28 | 2483–2985 |
| `src/features/companies/leader-sidebar-team.js` | 26 | 2986–3497 |
| `src/core/session.js` | 11 | 3498–3611 |
| `src/core/permissions.js` | 21 | 3612–3969 |
| `src/features/companies/admin-tree.js` | 30 | 3970–4550 |
| `src/features/companies/company-detail.js` | 15 | 4551–4832 |
| `src/features/companies/leaders-members.js` | 26 | 4833–5259 |
| `src/features/companies/company-add-totp.js` | 26 | 5260–5755 |
| `src/ui/navigation.js` | 26 | 5756–6272 |
| `src/features/map/map.js` | 12 | 6273–6520 |
| `src/features/reports/field-reports.js` | 21 | 6521–6916 |
| `src/core/data-sync.js` | 19 | 6917–7290 |
| `src/features/reports/pdf-export.js` | 23 | 7291–7728 |
| `src/ui/entry-updates-pwa.js` | 16 | 7729–8097 |
| `src/ui/search.js` | 6 | 8098–8185 |
| `src/ui/notifications.js` | 6 | 8186–8315 |
| `src/features/reports/stats-pdf.js` | 15 | 8316–8606 |
| `src/features/subscriptions/pending-requests.js` | 21 | 8607–8975 |
| `src/features/hazards/material-public-qr.js` | 18 | 8976–9277 |
| `src/features/comms/chat-log.js` | 15 | 9278–9589 |
| `src/features/reports/stats-engine.js` | 12 | 9590–9845 |
| `src/features/risk/permits.js` | 24 | 9846–10211 |
| `src/features/risk/permit-approval-qr.js` | 33 | 10212–10663 |
| `src/features/risk/risk-core.js` | 54 | 10664–11355 |
| `src/features/risk/incidents-capas.js` | 52 | 11356–11771 |
| `src/features/risk/audits.js` | 35 | 11772–12050 |
| `src/features/risk/attachments.js` | 9 | 12051–12177 |
| `src/features/risk/training.js` | 33 | 12178–12414 |
| `src/features/risk/compliance-linking.js` | 28 | 12415–12720 |
| `src/ui/theme-offline.js` | 15 | 12721–13058 |
| `src/features/reports/reports-log.js` | 17 | 13059–13420 |
| `src/features/hazards/cameo-storage.js` | 31 | 13421–13901 |
| `src/features/hazards/erg-data-upload.js` | 18 | 13902–14323 |
| `src/features/auth/company-gate.js` | 11 | 14324–14524 |
| `src/features/companies/company-management-v2.js` | 23 | 14525–14929 |
| `src/features/risk/hazard-identification.js` | 28 | 14930–15214 |
| `src/features/risk/risk-assessment.js` | 42 | 15215–15634 |
| `src/features/risk/jsa-swp-ppe.js` | 29 | 15635–15942 |
| `src/features/risk/contractor-audit.js` | 14 | 15943–16044 |
| `src/features/risk/incident-investigation.js` | 20 | 16045–16226 |
| `src/features/risk/quality-path.js` | 13 | 16227–16347 |
| `src/features/risk/bilingual-audit.js` | 3 | 16348–16375 |
| `src/features/risk/risk-nav.js` | 18 | جديد |
| `src/features/risk/permit-guide.js` | 8 | جديد |
| `src/features/risk/library-manager.js` | 39 | جديد |

## واجهة تقييم المخاطر

- **`features/risk/risk-nav.js`** (آخر ملفات المخاطر تحميلاً): شاشة «ابدأ من هنا» وقائمة مجمّعة في أقسام (قبل بدء العمل · أثناء العمل وبعده · المتابعة والامتثال · المرجع والإعدادات). يعيد تعريف `riskTabsRefresh` و`riskTabSet` و`riskTabsInit` كطبقة نهائية، ولا يمس البيانات ولا القواعد.
  - **تسمية تبويب جديد وتصنيفه:** أضف إدخالاً في `RISK_PLAIN` (الاسم العربي والإنجليزي والرمز والشرح) وضع مفتاحه في مجموعة من `RISK_GROUPS`. التبويب الذي لا يُصنَّف يظهر تلقائياً تحت «المتابعة والامتثال».
  - **مسار العمل الآمن (١ إلى ٦)** تحسبه الدالة النقية `riskHomePathState(بيانات, الوقت)`: خطوة منجزة / التالي / بانتظار الاعتماد / مقفلة، وفق صلاحية الخطوات وتقييم المخاطر المعتمد والتصريح.
- **`features/risk/permit-guide.js`** (بعد `risk-nav.js`): طبقة إرشاد فوق معالج التصريح: لوحة «ما يلزم قبل التصريح» عند اختيار نوع عمل متوسط فما فوق، وأزرار «أكمله الآن» للخطوات الناقصة (تسأل قبل مغادرة المعالج إن أُدخلت بيانات)، ورسائل تسمّي الخطوة الناقصة برقمها واسمها، وملخص «ماذا بعد الإرسال؟» في المراجعة (من سيعتمد، ومدة السريان، والسجلات المرتبطة). **لا يغيّر شروط القبول ولا الحقول ولا القواعد**: الفحوصات الأصلية تعمل كما هي بعده.
- **`features/risk/library-manager.js`**: لوحة المدير العام لمكتبة المخاطر: أنواع العمل (بحث وتصفية وتفعيل/تعطيل ونسخ وترتيب وتعديل بالعربية والإنجليزية وشروط الأردن والعالمية)، والقاموس، وقوائم التدقيق (مع تنبيه سقف 150 بنداً الذي تفرضه قواعد Firestore)، وأسماء تصنيفات الحوادث (المفاتيح ثابتة لأن القواعد تعتمد عليها)، والنسخ الاحتياطي، والاستيراد بمعاينة قبل الحفظ. تكتب في المجموعات نفسها (`risk_library` و`risk_glossary`...) بنفس صيغة المستندات.

## أدوات المطوّر

```
npm run dev      # معاينة محلية (يشغّل خادماً بسيطاً؛ لا تفتح index.html بالنقر المزدوج)
npm run check    # فحص سلامة الهيكل قبل كل رفع (لا يحتاج تثبيت مكتبات)
```

`npm run check` يتحقق من: وجود كل الملفات المرتبطة، وأن كل ملف في `src/` له وسم في `index.html`، وصحة الصياغة،
وأن كل `import` يشير إلى ملف **يُحمَّل قبله**. ويعمل تلقائياً على GitHub عند كل رفع (`.github/workflows/check.yml`).
عند ظهور خطأ تحميل بعد تعديل، شغّله أولاً: غالباً يدلّك على السبب مباشرة.

**المعاينة محلياً:** شغّل خادماً بسيطاً (مثل `npx serve`) ولا تفتح الملف بالنقر المزدوج.
