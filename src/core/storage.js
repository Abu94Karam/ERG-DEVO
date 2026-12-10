// ES module — يعتمد على firebase-sdk.js، ويكشف ما تحتاجه الملفات الأخرى عبر window (انظر README).
import { doc, setDoc, getDoc, serverTimestamp } from './firebase-sdk.js';
import { appId } from './firebase.js';

// ===== مخزن IndexedDB لسجل المواد (بديل localStorage الذي حده نحو 5MB) =====
window._ergDbOpen = () => new Promise((res) => {
    try {
        const rq = indexedDB.open('erg_cache', 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
        rq.onsuccess = () => res(rq.result);
        rq.onerror = () => res(null);
    } catch (e) { res(null); }
});
window.ergIdbGet = async (key) => {
    const d = await (window._ergDbP ||= window._ergDbOpen());
    if (!d) return null;
    return new Promise((res) => {
        try {
            const r = d.transaction('kv').objectStore('kv').get(key);
            r.onsuccess = () => res(r.result ?? null);
            r.onerror = () => res(null);
        } catch (e) { res(null); }
    });
};
window.ergIdbPut = async (key, val) => {
    const d = await (window._ergDbP ||= window._ergDbOpen());
    if (!d) return false;
    return new Promise((res) => {
        try {
            const tx = d.transaction('kv', 'readwrite');
            tx.objectStore('kv').put(val, key);
            tx.oncomplete = () => res(true);
            tx.onerror = () => res(false);
        } catch (e) { res(false); }
    });
};


// --- المتغيرات الأمنية الجديدة للمنظومة ---
window.MASTER_HASH = ""; 
window.MASTER_SALT = ""; 
window.AUTH_APP_ENABLED = true;
window._adminOtpPhase = 0; 
window.MASTER_TOTP_SECRET = "";

let _totpTimeOffsetMs = 0;
async function syncServerTime() {
    try {
        const t0 = Date.now();
        const probeRef = doc(db, 'artifacts', appId, 'public', 'data', 'config', '_time_probe');
        await setDoc(probeRef, { ts: serverTimestamp() });
        const snap = await getDoc(probeRef);
        const t1 = Date.now();
        const serverMs = snap.data().ts.toMillis();
        _totpTimeOffsetMs = serverMs - Math.round((t0 + t1) / 2);
    } catch (e) {
        console.warn("تعذرت مزامنة وقت الخادم، سيُعتمد وقت الجهاز المحلي", e);
        _totpTimeOffsetMs = 0;
    }
}
window.syncServerTime = syncServerTime;
window.getTotpNow = () => Date.now() + _totpTimeOffsetMs;

export { syncServerTime };
