// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).

// ===== مراجعة الثنائية اللغة: ترجمة كل نافذة منبثقة للمخاطر (لا النوافذ السبع الأولى فقط) =====
Object.assign(window.RISK_TR, {
    'المراجِع': 'Reviewer - المراجِع', 'توقيع المدقق': 'Auditor signature - توقيع المدقق',
    'توقيع ممثل المقاول': 'Contractor representative signature - توقيع ممثل المقاول', 'مراجعة الإدارة': 'Management review - مراجعة الإدارة',
    'مسؤول السلامة': 'Safety officer - مسؤول السلامة', 'مقدّم البلاغ': 'Reporter - مقدّم البلاغ'
});
(() => {
    if (window._riskTrBodyObs || typeof window.riskTrNode !== 'function') return;
    const skip = '.rk-ar,.rk-dar,.s2,.rk-lb small';
    const inRisk = (n) => { const e = n.nodeType === 1 ? n : n.parentElement; return !!(e && e.closest && e.closest('#winRiskPermits,[id^="risk"]') && !e.closest(skip)); };
    window._riskTrBodyObs = new MutationObserver(ms => ms.forEach(m => { m.addedNodes.forEach(n => { if (inRisk(n)) window.riskTrNode(n); }); }));
    window._riskTrBodyObs.observe(document.body, { childList: true, subtree: true });
})();
// أداة تشخيص: شغّلها من الكونسول وفي أي شاشة مفتوحة لتعرف النصوص العربية التي بلا نظير إنجليزي بجانبها (وأرسلها لي لأضيفها)
window.riskTrAudit = () => {
    const out = new Set(), has = (t) => /[\u0600-\u06FF]/.test(t) && !/[A-Za-z]/.test(t) && t.length >= 2;
    const pureEn = (x) => !!x && /[A-Za-z]{3,}/.test(x.textContent || '') && !/[\u0600-\u06FF]/.test(x.textContent || '');
    const paired = (e) => Array.from(e.children).some(pureEn) || pureEn(e.nextElementSibling) || pureEn(e.previousElementSibling);
    document.querySelectorAll('#winRiskPermits,[id^="risk"]').forEach(root => {
        const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
        while ((n = w.nextNode())) { const t = n.nodeValue.trim(), pe = n.parentElement; if (has(t) && pe && !/^(SCRIPT|STYLE)$/.test(pe.nodeName) && !paired(pe)) out.add(t); }
        root.querySelectorAll('[placeholder],[title]').forEach(e => ['placeholder', 'title'].forEach(a => { const t = (e.getAttribute(a) || '').trim(); if (has(t)) out.add(t); }));
    });
    const list = [...out].sort(); console.log('Arabic-only texts: ' + list.length); console.log(JSON.stringify(list, null, 1)); return list;
};
