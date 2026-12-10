
// ===== دوال أمان مساعدة (تنظيف HTML + حماية محاولات الدخول) =====
window.esc = function(s){
    return String(s === null || s === undefined ? '' : s)
        .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
        .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
};
// للقيم داخل onclick="fn('...')" : تهريب JS أولاً ثم HTML
window.escJs = function(s){
    return window.esc(String(s === null || s === undefined ? '' : s)
        .replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/\r?\n/g,' '));
};
window._loginGuard = {
    KEY: 'erg_lg',
    state: function(){ try { return JSON.parse(localStorage.getItem(this.KEY) || '{}'); } catch(e) { return {}; } },
    save: function(s){ try { localStorage.setItem(this.KEY, JSON.stringify(s)); } catch(e) {} },
    remaining: function(){ var s = this.state(); return (s.until && s.until > Date.now()) ? Math.ceil((s.until - Date.now())/1000) : 0; },
    fail: function(){
        var s = this.state(); s.n = (s.n || 0) + 1;
        if (s.n % 5 === 0) { var lvl = Math.min(s.n/5, 7); s.until = Date.now() + Math.pow(2, lvl-1) * 60000; }
        this.save(s);
    },
    reset: function(){ try { localStorage.removeItem(this.KEY); } catch(e) {} }
};
