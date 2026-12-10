// ES module — يعتمد على firebase-sdk.js، ويكشف ما تحتاجه الملفات الأخرى عبر window (انظر README).


// استيراد المكتبات (تمت إضافة getFirestore للعمل كخطة طوارئ)




// --- 1. إعدادات Firebase السيادية المعتمدة ---
const firebaseConfig = {
    apiKey: "AIzaSyBAJnOdr-dD4bOWAbkXDOPl_HN7zF2uj3Q",
    authDomain: "erg2024.firebaseapp.com",
    projectId: "erg2024",
    storageBucket: "erg2024.firebasestorage.app",
    messagingSenderId: "153113293441",
    appId: "1:153113293441:web:e6caf929409d4c15ce9380"
};
window.firebaseConfig = firebaseConfig;

const appId = "erg2024";
window.appId = appId;

export { firebaseConfig, appId };
