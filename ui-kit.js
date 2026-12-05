/* UI kit for the settings screen:
 *  1. custom pickers (engine sound / horn / battery) instead of the browser's <select> list
 *  2. +/- steppers for the pneumatics ride height (finger drag is unreliable on a rotated screen)
 *  3. rotation-aware drag for every other range slider
 *  4. "Reset to Default" for each section
 * It only drives the existing inputs (value + input/change events), so settings.js keeps sending to the firmware. */
(function () {
    const $ = (s, r) => (r || document).querySelector(s);
    const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
    const root = document.documentElement;
    const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
    const toast = (m, t) => { try { settingsManager.showToast(m, t || 'success'); } catch (e) { /* no toast */ } };

    // ------------------------------------------------------------------ pickers
    const HORN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/></svg>';
    const CHEV = '<svg class="pick-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>';
    const META = {
        engineSound: { title: 'Engine Sound', info: {
            v8_deep: ['V8', 'V8 Deep Rumble', 'Low, heavy idle'], v6_sport: ['V6', 'V6 Sport', 'Tight, free-revving'],
            inline4_turbo: ['I4', 'Inline-4 Turbo', 'Whistle and flutter'], v12_supercar: ['V12', 'V12 Supercar', 'High, smooth wail'],
            electric_motor: ['EV', 'Electric Motor', 'Clean synthetic whine'], v8_muscle: ['V8', 'V8 Muscle Car', 'Loose, loud burble'],
            flat6_racing: ['F6', 'Flat-6 Racing', 'Raw and metallic'], v10_formula: ['V10', 'V10 Formula', 'Screaming top end'] } },
        hornSound: { title: 'Horn Sound', icon: HORN, info: {
            classic_horn: [0, 'Classic Horn', 'Single warm tone'], air_horn: [0, 'Air Horn', 'Loud truck-style blast'],
            musical_horn: [0, 'Musical Horn', 'Short melody'], truck_horn: [0, 'Truck Horn', 'Deep double blast'],
            sport_horn: [0, 'Sport Horn', 'Sharp, high tone'], melody_horn: [0, 'Melody Horn', 'Longer tune'],
            dual_tone: [0, 'Dual Tone', 'Two-note European'], custom_horn: [0, 'Custom Horn', 'Your own sound'] } },
        batteryType: { title: 'Battery Type', info: {
            lipo_2s: ['2S', 'LiPo 2S', '7.4 V \u00b7 2 cells'], lipo_3s: ['3S', 'LiPo 3S', '11.1 V \u00b7 3 cells'], lipo_4s: ['4S', 'LiPo 4S', '14.8 V \u00b7 4 cells'],
            lipo_5s: ['5S', 'LiPo 5S', '18.5 V \u00b7 5 cells'], lipo_6s: ['6S', 'LiPo 6S', '22.2 V \u00b7 6 cells'],
            nimh_6cell: ['6C', 'NiMH 6-Cell', '7.2 V \u00b7 6 cells'], nimh_7cell: ['7C', 'NiMH 7-Cell', '8.4 V \u00b7 7 cells'], nimh_8cell: ['8C', 'NiMH 8-Cell', '9.6 V \u00b7 8 cells'],
            liion_3s: ['3S', 'Li-Ion 3S', '10.8 V \u00b7 3 cells'], liion_4s: ['4S', 'Li-Ion 4S', '14.4 V \u00b7 4 cells'] } }
    };

    function pickerFor(sel) {
        const meta = META[sel.id];
        if (!meta || sel.dataset.picker) return;
        sel.dataset.picker = '1';
        sel.classList.add('sr'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
        const row = (v, withCheck) => {
            const i = meta.info[v] || [v.slice(0, 2).toUpperCase(), v, ''];
            const badge = meta.icon || i[0];
            return `<span class="pick-badge">${badge}</span><span class="pick-txt"><b>${i[1]}</b><span>${i[2]}</span></span>`;
        };
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'pick'; btn.setAttribute('aria-haspopup', 'dialog');
        sel.insertAdjacentElement('afterend', btn);
        const paint = () => { btn.innerHTML = row(sel.value) + CHEV; };

        const sheet = document.createElement('div');
        sheet.className = 'sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-label', meta.title);
        sheet.innerHTML = `<div class="sheet-panel"><div class="sheet-head"><h3>${meta.title}</h3><button type="button" class="sheet-x" aria-label="Close">\u00d7</button></div><div class="sheet-grid" role="listbox"></div></div>`;
        const grid = $('.sheet-grid', sheet);
        Array.from(sel.options).forEach(o => {
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'opt'; b.dataset.v = o.value; b.setAttribute('role', 'option');
            b.innerHTML = row(o.value);
            b.addEventListener('click', () => { sel.value = o.value; fire(sel, 'change'); paint(); close(); });
            grid.appendChild(b);
        });
        ($('.settings-container') || document.body).appendChild(sheet);   // inside the screen, so it rotates with it

        const mark = () => $$('.opt', sheet).forEach(b => b.setAttribute('aria-selected', b.dataset.v === sel.value ? 'true' : 'false'));
        function open() { mark(); sheet.classList.add('open'); const s = $('.opt[aria-selected=true]', sheet); if (s) s.scrollIntoView({ block: 'nearest' }); (s || $('.sheet-x', sheet)).focus({ preventScroll: true }); }
        function close() { sheet.classList.remove('open'); btn.focus({ preventScroll: true }); }
        btn.addEventListener('click', open);
        $('.sheet-x', sheet).addEventListener('click', close);
        sheet.addEventListener('click', e => { if (e.target === sheet) close(); });
        sheet.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
        paint();
        setInterval(() => { if (btn.dataset.v !== sel.value) { btn.dataset.v = sel.value; paint(); } }, 250);   // follows values coming from the car
    }

    // ------------------------------------------------------------------ pneumatics steppers
    function stepperFor(input) {
        const host = input.closest('.pneumatics-group') || input.parentElement;
        const min = +input.min, max = +input.max;
        const wrap = document.createElement('div');
        const title = $('h3', host);
        const cap = document.createElement('div'); cap.className = 'st-cap';
        if (title) { title.replaceWith(cap); cap.appendChild(title); }
        const out = document.createElement('output'); cap.appendChild(out);
        const st = document.createElement('div'); st.className = 'stepper';
        st.innerHTML = '<button type="button" class="st-btn" data-d="-1" aria-label="Lower"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 12h14"/></svg></button>' +
            '<div class="st-track" role="group"></div>' +
            '<button type="button" class="st-btn" data-d="1" aria-label="Higher"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button>';
        const track = $('.st-track', st);
        for (let v = min; v <= max; v++) { const c = document.createElement('button'); c.type = 'button'; c.className = 'st-cell'; c.dataset.v = v; c.textContent = v; c.setAttribute('aria-label', v + ' millimetres'); track.appendChild(c); }
        host.appendChild(st); void wrap;
        const set = v => { v = Math.max(min, Math.min(max, v)); if (+input.value !== v) { input.value = v; fire(input, 'input'); fire(input, 'change'); } draw(); };
        const draw = () => {
            const v = +input.value;
            out.textContent = v + ' mm';
            $$('.st-cell', st).forEach(c => { const n = +c.dataset.v; c.classList.toggle('on', n === v); c.classList.toggle('f', n < v); });
            $$('.st-btn', st).forEach(b => { b.disabled = (+b.dataset.d < 0 && v <= min) || (+b.dataset.d > 0 && v >= max); });
        };
        st.addEventListener('click', e => {
            const b = e.target.closest('.st-btn'), c = e.target.closest('.st-cell');
            if (b) set(+input.value + +b.dataset.d); else if (c) set(+c.dataset.v);
        });
        let last = '';
        setInterval(() => { if (input.value !== last) { last = input.value; draw(); } }, 120);   // follows the car
        draw();
    }

    // ------------------------------------------------------------------ range drag that survives rotation
    function rangeDrag() {
        let cur = null;
        const apply = (r, e) => {
            const b = r.getBoundingClientRect(), rot = root.classList.contains('rot');
            const f = Math.min(1, Math.max(0, rot ? (e.clientY - b.top) / b.height : (e.clientX - b.left) / b.width));
            const min = +r.min || 0, max = +r.max || 100, step = +r.step || 1;
            const v = Math.round((min + (max - min) * f) / step) * step;
            if (+r.value !== v) { r.value = Math.min(max, Math.max(min, v)); fire(r, 'input'); }
        };
        const isRange = t => t instanceof HTMLInputElement && t.type === 'range';
        const block = e => { if (isRange(e.target) && root.classList.contains('rot')) e.preventDefault(); };
        document.addEventListener('touchstart', block, { passive: false });
        document.addEventListener('mousedown', block);
        document.addEventListener('pointerdown', e => {
            const r = e.target; if (!isRange(r) || !root.classList.contains('rot')) return;
            cur = r; try { r.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
            apply(r, e);
        });
        document.addEventListener('pointermove', e => { if (cur) apply(cur, e); });
        const end = () => { if (cur) { fire(cur, 'change'); cur = null; } };
        document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
    }

    // ------------------------------------------------------------------ reset to default
    const DEFAULTS = {
        pneumatics: { frontSuspension: 7, rearSuspension: 7 },
        sound: { engineVolume: 65, engineSound: 'v8_deep', hornSound: 'classic_horn', turboSound: false, turboFlutter: false, pneumaticDump: false, turnDemoSound: true },
        battery: { batteryType: 'lipo_3s', lowBatteryAlert: true, batterySaverMode: false },
        led: { autoLights: false, autoHazard: false }
    };
    function applyDefaults(name) {
        const d = DEFAULTS[name]; if (!d) return;
        Object.keys(d).forEach(id => {
            const el = document.getElementById(id); if (!el) return;
            if (el.type === 'checkbox') { if (el.checked !== d[id]) { el.checked = d[id]; fire(el, 'change'); } }
            else if (el.tagName === 'SELECT') { el.value = d[id]; fire(el, 'change'); }
            else { el.value = d[id]; fire(el, 'input'); fire(el, 'change'); }
        });
        toast('Reset to default');
    }
    function addResetButtons() {
        Object.keys(DEFAULTS).forEach(name => {
            const sec = document.getElementById(name + '-section'); if (!sec || $('[data-reset]', sec)) return;
            const row = document.createElement('div'); row.className = 'sec-actions';
            row.innerHTML = '<button type="button" class="btn-secondary" data-reset="' + name + '">Reset to Default</button>';
            sec.appendChild(row);
        });
        document.addEventListener('click', e => { const b = e.target.closest('[data-reset]'); if (b) applyDefaults(b.dataset.reset); });
    }

    function init() {
        ['engineSound', 'hornSound', 'batteryType'].forEach(id => { const s = document.getElementById(id); if (s) pickerFor(s); });
        ['frontSuspension', 'rearSuspension'].forEach(id => { const s = document.getElementById(id); if (s) stepperFor(s); });
        rangeDrag(); addResetButtons();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(init, 0)); else setTimeout(init, 0);
})();
