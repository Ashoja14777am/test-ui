/* Small helpers: status-bar clock, filled part of range sliders (--p), keep the active menu entry visible. */
(function () {
    const clock = () => { const e = document.getElementById('idrClock'); if (e) e.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }); };
    clock(); setInterval(clock, 15000);

    const sync = () => document.querySelectorAll('input[type=range]').forEach(r => {
        const min = +r.min || 0, max = +r.max || 100, p = max > min ? (r.value - min) / (max - min) * 100 : 0;
        const v = p.toFixed(1) + '%'; if (r.style.getPropertyValue('--p') !== v) r.style.setProperty('--p', v);
    });
    document.addEventListener('input', sync, true);
    sync(); setInterval(sync, 250);

    const go = () => setTimeout(() => {
        const a = document.querySelector('.nav-item.active');
        if (a && a.scrollIntoView) a.scrollIntoView({ block: 'nearest', inline: 'center' });
    }, 50);
    window.addEventListener('hashchange', go); window.addEventListener('load', go);
})();
