# ERG — منصة الاستجابة الطارئة

## طريقة التحميل (مهم)

التطبيق كان سكربتاً واحداً يتشارك متغيرات على مستوى الملف. يجري تحويله تدريجياً إلى ES modules:

1. `src/core/firebase-sdk.js` — module يستورد Firebase SDK، **يصدّر** دوالها (`export`) ويكشفها أيضاً على `window` للملفات القديمة.
2. ملفات `src/core/` الستة (`firebase` و`storage` و`firebase-init` و`session` و`permissions` و`data-sync`) — **ES modules حقيقية** تستعمل `import` من `firebase-sdk.js` ومن بعضها.
3. ملفات `features/auth/` (`login` و`company-gate`) و`features/subscriptions/` (`packages-payment` و`renewal-trial` و`finance` و`pending-requests`) — **ES modules** أيضاً، وتستورد من `core/` عبر مسارات نسبية.
4. بقية الملفات (`features/` الأخرى و`ui/`) — سكربتات عادية بـ`defer` تتشارك نفس النطاق كما كانت، وتُحوَّل تباعاً.

**جسر التوافق:** ما تحتاجه الملفات القديمة من الـmodules (`appId` و`db` و`auth` و`MASTER_SALT` و`hashInput` و`startDataSync`...) مكشوف على `window` مباشرة بعد تعريفه، فتبقى الإشارة إليه بالاسم المجرّد تعمل. المتغيرات التي تتغير قيمتها (`db` و`MASTER_HASH` و`MASTER_SALT` و`MASTER_TOTP_SECRET`) أصبحت خصائص على `window`.

> **لا تغيّر ترتيب وسوم `<script>` في `index.html`**، فالـmodules والسكربتات العادية تُنفَّذ بترتيب ظهورها.
> قاعدة التحويل لأي ملف جديد: (1) `import` للدوال من `firebase-sdk.js`، (2) `export` لما يستعمله غيره، (3) إن استعمله ملف عادي فأضف `window.الاسم = الاسم;`، (4) غيّر وسمه إلى `type="module"`، (5) لا تستورد إلا من ملفات سبقته في الترتيب.

## الهيكل

```
index.html                  الواجهة فقط (HTML) + قائمة تحميل الملفات
assets/css/                 base → layout → forms (ثم login-overrides و cameo-windows و risk داخل الصفحة بالترتيب نفسه)
src/boot/                   سكربتات الإقلاع الصغيرة (تُحمَّل أولاً)
src/core/                   Firebase والتخزين والجلسة والصلاحيات ومزامنة البيانات
src/features/               الميزات: subscriptions, auth, companies, incidents, reports, map, hazards, comms, risk
src/ui/                     التنقل والبحث والإشعارات والثيم
api/                        دوال Vercel (login-v2, admin-login)
sw.js                       Service Worker (يخزّن src/ و assets/ للعمل دون اتصال)
```

## ملفات src/ بترتيب التحميل

| الملف | KB | أسطر الأصل (داخل السكربت) |
|---|---|---|
| `src/core/firebase.js` | 1 | 1–18 |
| `src/core/storage.js` | 2 | 19–75 |
| `src/core/firebase-init.js` | 9 | 76–247 |
| `src/features/subscriptions/packages-payment.js` | 28 | 248–761 |
| `src/features/subscriptions/renewal-trial.js` | 24 | 762–1286 |
| `src/features/auth/login.js` | 36 | 1287–1994 |
| `src/features/incidents/emergency-report.js` | 10 | 1995–2174 |
| `src/features/subscriptions/finance.js` | 19 | 2175–2482 |
| `src/features/companies/hierarchy-hub.js` | 53 | 2483–3497 |
| `src/core/session.js` | 10 | 3498–3611 |
| `src/core/permissions.js` | 21 | 3612–3969 |
| `src/features/companies/admin-tree.js` | 30 | 3970–4550 |
| `src/features/companies/company-detail.js` | 15 | 4551–4832 |
| `src/features/companies/leaders-members.js` | 51 | 4833–5755 |
| `src/ui/navigation.js` | 26 | 5756–6272 |
| `src/features/map/map.js` | 11 | 6273–6520 |
| `src/features/reports/field-reports.js` | 21 | 6521–6916 |
| `src/core/data-sync.js` | 18 | 6917–7290 |
| `src/features/reports/pdf-export.js` | 23 | 7291–7728 |
| `src/ui/entry-updates-pwa.js` | 16 | 7729–8097 |
| `src/ui/search.js` | 6 | 8098–8185 |
| `src/ui/notifications.js` | 6 | 8186–8315 |
| `src/features/reports/stats-pdf.js` | 15 | 8316–8606 |
| `src/features/subscriptions/pending-requests.js` | 20 | 8607–8975 |
| `src/features/hazards/material-public-qr.js` | 18 | 8976–9277 |
| `src/features/comms/chat-log.js` | 14 | 9278–9589 |
| `src/features/reports/stats-engine.js` | 11 | 9590–9845 |
| `src/features/risk/permits.js` | 57 | 9846–10663 |
| `src/features/risk/risk-core.js` | 54 | 10664–11355 |
| `src/features/risk/incidents-capas.js` | 52 | 11356–11771 |
| `src/features/risk/audits.js` | 35 | 11772–12050 |
| `src/features/risk/attachments.js` | 9 | 12051–12177 |
| `src/features/risk/training.js` | 33 | 12178–12414 |
| `src/features/risk/compliance-linking.js` | 28 | 12415–12720 |
| `src/ui/theme-offline.js` | 14 | 12721–13058 |
| `src/features/reports/reports-log.js` | 17 | 13059–13420 |
| `src/features/hazards/cameo-storage.js` | 30 | 13421–13901 |
| `src/features/hazards/erg-data-upload.js` | 18 | 13902–14323 |
| `src/features/auth/company-gate.js` | 11 | 14324–14524 |
| `src/features/companies/company-management-v2.js` | 23 | 14525–14929 |
| `src/features/risk/hazard-identification.js` | 28 | 14930–15214 |
| `src/features/risk/risk-assessment.js` | 41 | 15215–15634 |
| `src/features/risk/jsa-swp-ppe.js` | 28 | 15635–15942 |
| `src/features/risk/contractor-audit.js` | 14 | 15943–16044 |
| `src/features/risk/incident-investigation.js` | 20 | 16045–16226 |
| `src/features/risk/quality-path.js` | 13 | 16227–16347 |
| `src/features/risk/bilingual-audit.js` | 2 | 16348–16375 |

**المعاينة محلياً:** شغّل خادماً بسيطاً (مثل `npx serve`) ولا تفتح الملف بالنقر المزدوج.
