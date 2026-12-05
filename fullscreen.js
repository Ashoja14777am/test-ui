/* Shared by dashboard + settings.
 * Fs.gate(cb)  fullscreen is mandatory: a "tap to continue" screen blocks the page until fullscreen is entered
 *              (a browser only allows it after a tap). It comes back if fullscreen is left. Embedded pages and
 *              browsers without the Fullscreen API (iPhone Safari) are never blocked.
 * Rotation     pages with <html data-force-land> are turned into landscape on touch devices held upright.
 * Links with data-back close the embedded settings instead of reloading the dashboard. */
(function () {
    const de = document.documentElement;
    const req = de.requestFullscreen || de.webkitRequestFullscreen;
    const supported = !!req;
    const embedded = window.parent !== window;
    const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    const enter = () => { try { return Promise.resolve(req.call(de)).catch(() => {}); } catch (e) { return Promise.resolve(); } };

    // ---------- forced landscape ----------
    function fit() {
        const w = window.innerWidth, h = window.innerHeight;
        const rot = de.hasAttribute('data-force-land') && h > w && (w < 700 || window.matchMedia('(pointer:coarse)').matches);
        de.classList.toggle('rot', rot);
        de.style.setProperty('--rw', w + 'px');
        de.style.setProperty('--rh', h + 'px');
    }
    fit();
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', () => setTimeout(fit, 120));
    try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* only works in fullscreen on Android */ }

    // ---------- mandatory fullscreen ----------
    const css = document.createElement('style');
    css.textContent = '#fsGate{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;text-align:center;' +
        'background:radial-gradient(60% 50% at 50% 50%,rgba(255,42,69,.18),rgba(0,0,0,.96));color:#fff;font-family:"Helvetica Neue",Arial,sans-serif;cursor:pointer;outline:0;user-select:none}' +
        '#fsGate b{display:block;font-size:clamp(20px,3.4vmin,34px);font-weight:600;letter-spacing:.5px;background:linear-gradient(90deg,#2bd9ff,#fff 45%,#ff5a72);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 0 10px rgba(255,42,69,.6))}' +
        '#fsGate span{display:block;margin-top:10px;font-size:clamp(12px,2vmin,16px);color:#9a9ea5}' +
        'html.rot #fsGate{inset:auto;top:0;left:0;width:var(--rh);height:var(--rw);transform-origin:0 0;transform:translateX(var(--rw)) rotate(90deg)}';
    document.head.appendChild(css);

    let gateOn = false, leaving = false, done = null;
    ['pagehide', 'beforeunload'].forEach(ev => window.addEventListener(ev, () => { leaving = true; }));

    function showGate() {
        if (document.getElementById('fsGate')) return;
        const g = document.createElement('div');
        g.id = 'fsGate'; g.tabIndex = 0;
        g.innerHTML = '<div><b>Tap to continue</b><span>Fullscreen is required</span></div>';
        document.body.appendChild(g); g.focus();
        const go = () => {
            enter().finally(() => {            // never lock the user out if the browser refuses
                g.remove();
                if (done) { const f = done; done = null; f(); }
            });
        };
        g.addEventListener('click', go);
        g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') go(); });   // TV remote OK
    }

    const Fs = {
        supported, embedded, isFs, enter,
        gate(cb) {
            if (!supported || embedded) { if (cb) cb(); return; }
            gateOn = true; done = cb || null;
            if (isFs()) { if (done) { const f = done; done = null; f(); } return; }
            showGate();
        }
    };
    window.Fs = Fs;

    const back = () => { if (gateOn && !isFs() && !leaving) showGate(); };
    document.addEventListener('fullscreenchange', back);
    document.addEventListener('webkitfullscreenchange', back);

    document.addEventListener('click', e => {
        const a = e.target.closest && e.target.closest('a[data-back]');
        if (!a) return;
        if (embedded) { e.preventDefault(); window.parent.postMessage({ type: 'close-settings' }, '*'); }
        else leaving = true;
    }, true);
})();
