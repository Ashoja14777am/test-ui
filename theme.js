/* Theme + car skin.
 *  data-theme : auto | dark | light | sport | echo   (the Theme section; "auto" = follow the dashboard)
 *  data-skin  : the dashboard the user selected on the first page (supra-digital, supra-classic, charger, ferrari, m3-gtr)
 *  data-style : modern | classic | sport - shape and typography of the whole settings screen for that dashboard
 * The dashboard stores its choice in localStorage 'clusterState'.dashboard, the Theme section in 'carSettings'.theme. */
(function () {
    const KEY = 'carSettings', DASH = 'clusterState';
    const LIST = ['auto', 'dark', 'light', 'sport', 'echo'];
    const STYLE = { 'supra-digital': 'modern', 'supra-classic': 'classic', charger: 'classic', ferrari: 'sport', 'm3-gtr': 'sport' };
    const json = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } };
    const read = () => { const t = json(KEY).theme; return LIST.indexOf(t) >= 0 ? t : 'auto'; };
    // the dashboard stores its choice as an INDEX (0..4); the order is the DASHBOARDS array of dashboard.js
    const ORDER = ['supra-digital', 'supra-classic', 'charger', 'ferrari', 'm3-gtr'];
    const dash = () => {
        if (window.__pv) return window.__pv;                                   // preview page only
        const v = json(DASH).dashboard;
        return typeof v === 'number' ? (ORDER[v] || ORDER[0]) : (STYLE[v] ? v : ORDER[0]);
    };
    function apply(t) {
        t = LIST.indexOf(t) >= 0 ? t : read();
        const d = dash(), r = document.documentElement;
        r.setAttribute('data-theme', t);
        r.setAttribute('data-skin', STYLE[d] ? d : 'supra-digital');
        r.setAttribute('data-style', STYLE[d] || 'modern');
        window.dispatchEvent(new CustomEvent('themechange', { detail: t }));
    }
    window.Theme = { apply, read, dash, list: LIST };
    apply();
    window.addEventListener('storage', e => { if (e.key === KEY || e.key === DASH || e.key === null) apply(); });
    window.addEventListener('message', e => { if (e.data && e.data.type === 'dashboard-changed') apply(); });   // sent by the dashboard when settings opens
})();
