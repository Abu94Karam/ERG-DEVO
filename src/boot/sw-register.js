
// ===== Service Worker للعمل بدون إنترنت =====
if ('serviceWorker' in navigator) {
        const swUrl = './sw.js';
        navigator.serviceWorker.register(swUrl, { updateViaCache: 'none' }).then(reg => {
    }).catch(e => console.warn('SW registration failed:', e));
}
