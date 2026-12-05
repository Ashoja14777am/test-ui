/* Pneumatics: the car chosen on the dashboard, shown at the ride height set with the buttons.
 *
 * The picture is split into layers and the BODY IS RIGID - it is only moved (and tilted a little, like real
 * pitch). Nothing is stretched or warped, so fenders keep their exact shape:
 *     floor (reflections, static)  ->  well (dark wheel-arch interior, moves with the body)
 *  -> tyres (static, never move)   ->  body (moves/tilts, drawn in front: a lowered fender covers the tyre top)
 * Realism extras: air-ride spring motion with a small overshoot, a soft shadow under the sill,
 * shading near the sill that deepens when the car is low, and a contact shadow that follows the height. */
(function () {
    // all four renders share one 800x440 canvas: same width, same ground line (img/pn-*.webp)
    const CARS = {
        supra:   { name: 'Toyota Supra',       src: 'img/pn-supra.webp',   ground: 376, wheels: [[135, 214, 36, 42], [480, 330, 42, 42]] },
        charger: { name: '1969 Dodge Charger', src: 'img/pn-charger.webp', ground: 376, wheels: [[97, 288, 26, 44], [309, 309, 36, 63]] },
        ferrari: { name: 'Ferrari F40',        src: 'img/pn-ferrari.webp', ground: 378, wheels: [[103, 278, 28, 63], [309, 294, 40, 78]] },
        m3:      { name: 'BMW M3 GTR',         src: 'img/pn-m3.webp',      ground: 378, wheels: [[81, 293, 29, 66], [303, 299, 39, 73]] }
    };
    const DASH_TO_CAR = { 'supra-digital': 'supra', 'supra-classic': 'supra', charger: 'charger', ferrari: 'ferrari', 'm3-gtr': 'm3' };
    const STYLE = { 'supra-digital': 'modern', 'supra-classic': 'classic', charger: 'classic', ferrari: 'sport', 'm3-gtr': 'sport' };
    const MIN = 6, MAX = 9, MID = 7.5, PAD = 30;               // natural travel: 6-9 mm
    const TYRE_PAD = 6;                                        // the rubber is wider than the fitted rim ellipse
    const PX_PER_MM = 0.022;                                   // 6-9 mm = about 29 px of body travel on the 440 px picture
    const cv = document.getElementById('pneuCanvas');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const front = document.getElementById('frontSuspension'), rear = document.getElementById('rearSuspension');
    const section = document.getElementById('pneumatics-section');
    let car = null, key = '', cur = { f: 0, r: 0 }, vel = { f: 0, r: 0 }, dirty = true;

    const css = n => getComputedStyle(cv).getPropertyValue(n).trim();
    const look = () => ({ glow: css('--glow') || '200,210,230', acc: css('--acc') || '#e5333f' });

    // the dashboard saves its selection as an INDEX (0..4); the ids below follow the DASHBOARDS order in dashboard.js
    const ORDER = ['supra-digital', 'supra-classic', 'charger', 'ferrari', 'm3-gtr'];
    function dash() {
        if (window.__pv) return window.__pv;                               // preview page only
        try {
            const v = (JSON.parse(localStorage.getItem('clusterState')) || {}).dashboard;
            return typeof v === 'number' ? (ORDER[v] || ORDER[0]) : (v || ORDER[0]);
        } catch (e) { return ORDER[0]; }
    }

    const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

    // whole-pixel horizontal spans of every tyre (a slightly enlarged ellipse). The same spans cut the tyre
    // out of the body and copy it into the tyre layer, so the two always fit with no gap and no overlap.
    function tyreSpans(wheels, H) {
        const out = [];
        wheels.forEach(([cx, cy, rx, ry]) => {
            rx += TYRE_PAD; ry += TYRE_PAD;
            for (let y = Math.max(0, cy - ry); y <= Math.min(H - 1, cy + ry); y++) {
                const v = (y - cy) / ry, hw = rx * Math.sqrt(Math.max(0, 1 - v * v));
                const x0 = Math.ceil(cx - hw), x1 = Math.floor(cx + hw);
                if (x1 >= x0) out.push([y, x0, x1 - x0 + 1, cx, cy]);
            }
        });
        return out;
    }

    function build(k, img) {
        const def = CARS[k], W = img.naturalWidth, H = img.naturalHeight, g = def.ground, rows = H + PAD * 2;
        const spans = tyreSpans(def.wheels, H);

        const floorCv = mk(W, H), tireCv = mk(W, H), bodyCv = mk(W, H), wellCv = mk(W, H), aoCv = mk(W, H), gapCv = mk(W, rows);
        const fc = floorCv.getContext('2d'), tc = tireCv.getContext('2d'), bc = bodyCv.getContext('2d');
        if (g < H) fc.drawImage(img, 0, g, W, H - g, 0, g, W, H - g);
        bc.drawImage(img, 0, 0, W, g, 0, 0, W, g);
        spans.forEach(([y, x0, w]) => {
            tc.drawImage(img, x0, y, w, 1, x0, y, w, 1);           // tyre layer: exact original pixels
            if (y < g) bc.clearRect(x0, y, w, 1); else fc.clearRect(x0, y, w, 1);
        });

        // optional polish that needs to read pixels (not possible if the browser taints the canvas)
        let bottom = null, data = null;
        try { const t = mk(W, H), c = t.getContext('2d'); c.drawImage(img, 0, 0); data = c.getImageData(0, 0, W, H).data; } catch (e) { data = null; }
        if (data) {
            const inE = new Uint8Array(W * H);
            spans.forEach(([y, x0, w]) => { for (let x = x0; x < x0 + w; x++) inE[y * W + x] = 1; });

            // 1) clear paint of the fender that reaches into the tyre ellipse belongs to the BODY (flood fill from outside).
            // 2) the soft reddish/bluish fringe left around it is darkened inside the tyre layer (so no coloured dust stays behind).
            const sat = i => Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
            // "paintness" 0..1: bright and colourful = body paint. Partly painted edge pixels are split between body and tyre
            // by this weight, so the arch edge is smooth instead of a pixel staircase.
            const pn = i => data[i + 3] < 60 ? 0 : Math.min(1, Math.max(0, (Math.max(data[i], data[i + 1], data[i + 2]) - 50) / 70)) * Math.min(1, Math.max(0, (sat(i) - 18) / 45));
            const bodyIn = new Uint8Array(W * H), stack = [];
            const consider = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const k = y * W + x; if (!inE[k] || bodyIn[k]) return; if (pn(k * 4) > .03) { bodyIn[k] = 1; stack.push(k); } };
            for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
                if (inE[y * W + x] || pn((y * W + x) * 4) < .5) continue;
                consider(x - 1, y); consider(x + 1, y); consider(x, y - 1); consider(x, y + 1);
            }
            while (stack.length) {
                const k = stack.pop(), x = k % W, y = (k / W) | 0;
                for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) consider(x + dx, y + dy);
            }
            // fringe: tinted pixels of the outer ring of the ellipse (calipers / badges are further inside, so they are kept)
            const dark = new Uint8Array(W * H);
            def.wheels.forEach(([cx, cy, rx, ry]) => {
                rx += TYRE_PAD; ry += TYRE_PAD;
                for (let y = Math.max(0, cy - ry); y <= Math.min(H - 1, cy + ry); y++) for (let x = Math.max(0, cx - rx); x <= Math.min(W - 1, cx + rx); x++) {
                    const k = y * W + x; if (!inE[k] || bodyIn[k]) continue;
                    const rho = Math.hypot((x - cx) / rx, (y - cy) / ry);
                    if (rho > .72 && data[k * 4 + 3] > 20 && sat(k * 4) > 22 && Math.max(data[k * 4], data[k * 4 + 1], data[k * 4 + 2]) > 30 && y < cy + ry * .2) dark[k] = 1;
                }
            });
            let n = 0; for (let k = 0; k < bodyIn.length; k++) n += bodyIn[k] + dark[k];
            if (n) {
                const fix = new Uint8ClampedArray(W * H * 4), msk = new Uint8ClampedArray(W * H * 4), dk = new Uint8ClampedArray(W * H * 4);
                const soft = k => { const x = k % W, y = (k / W) | 0; let c = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const q = (y + dy) * W + x + dx; if (q >= 0 && q < bodyIn.length && bodyIn[q]) c++; } return c / 9; };
                for (let k = 0; k < bodyIn.length; k++) {
                    const i = k * 4;
                    if (bodyIn[k]) { const cov = Math.max(.35, soft(k)); fix[i] = data[i]; fix[i + 1] = data[i + 1]; fix[i + 2] = data[i + 2]; fix[i + 3] = data[i + 3] * (cov > .78 ? 1 : cov + .22); msk[i + 3] = 255; inE[k] = 0; }
                    else if (dark[k]) { dk[i] = 5; dk[i + 1] = 6; dk[i + 2] = 8; dk[i + 3] = data[i + 3]; msk[i + 3] = 255; }
                }
                const fixCv = mk(W, H), mskCv = mk(W, H), dkCv = mk(W, H);
                fixCv.getContext('2d').putImageData(new ImageData(fix, W, H), 0, 0);
                mskCv.getContext('2d').putImageData(new ImageData(msk, W, H), 0, 0);
                dkCv.getContext('2d').putImageData(new ImageData(dk, W, H), 0, 0);
                tc.save(); tc.globalCompositeOperation = 'destination-out'; tc.drawImage(mskCv, 0, 0); tc.restore();   // out of the tyre layer
                tc.drawImage(dkCv, 0, 0);                                                                               // darkened fringe back in
                bc.drawImage(fixCv, 0, 0);                                                                              // clear paint into the body layer
            }

            // wheel well: dark fill inside the arch only - the columns of each tyre that have body above them
            const wd = new Uint8ClampedArray(W * H * 4);
            def.wheels.forEach(([cx, cy, rx, ry]) => {
                for (let x = Math.max(0, cx - rx - TYRE_PAD); x <= Math.min(W - 1, cx + rx + TYRE_PAD); x++) {
                    let top = -1;
                    for (let y = Math.max(0, cy - ry - TYRE_PAD - 3); y <= cy; y++) if (inE[y * W + x]) { top = y; break; }
                    if (top < 0) continue;
                    let body = false;
                    for (let y = top - 1; y >= Math.max(0, top - 70); y--) if (!inE[y * W + x] && data[(y * W + x) * 4 + 3] > 120) { body = true; break; }
                    if (!body) continue;
                    for (let y = top; y <= cy; y++) if (inE[y * W + x]) { const i = (y * W + x) * 4; wd[i] = 5; wd[i + 1] = 6; wd[i + 2] = 8; wd[i + 3] = Math.round(255 * Math.min(1, (cy - y) / 18)); }   // fades out at the centre line: no straight edge
                }
            });
            wellCv.getContext('2d').putImageData(new ImageData(wd, W, H), 0, 0);
            // underside of the body (columns without a tyre) + a black shading ramp above it
            bottom = new Int16Array(W).fill(-1);
            const tyreCol = new Uint8Array(W);
            def.wheels.forEach(([cx, , rx]) => { for (let x = Math.max(0, cx - rx - TYRE_PAD - 3); x <= Math.min(W - 1, cx + rx + TYRE_PAD + 3); x++) tyreCol[x] = 1; });
            const ad = new Uint8ClampedArray(W * H * 4);
            for (let x = 0; x < W; x++) {
                if (tyreCol[x]) continue;
                for (let y = g - 1; y >= 0; y--) if (!inE[y * W + x] && data[(y * W + x) * 4 + 3] > 110) { bottom[x] = y; break; }
            }
            const sm = new Float32Array(W).fill(-1), edge = new Float32Array(W);        // smooth underside, fade near the tyres
            for (let x = 0; x < W; x++) {
                if (bottom[x] < 0) continue;
                let s0 = 0, n0 = 0; for (let q = x - 10; q <= x + 10; q++) if (q >= 0 && q < W && bottom[q] >= 0) { s0 += bottom[q]; n0++; }
                sm[x] = s0 / n0;
                let dist = 99; for (let q = 1; q <= 16; q++) if ((x - q >= 0 && tyreCol[x - q]) || (x + q < W && tyreCol[x + q])) { dist = q; break; }
                edge[x] = Math.min(1, dist / 16);
            }
            for (let x = 0; x < W; x++) {
                const b = sm[x] < 0 ? -1 : Math.round(sm[x]); if (b < 0) continue;
                for (let d = 0; d < 26; d++) {
                    const y = b - d, i = (y * W + x) * 4;
                    if (y < 0 || inE[y * W + x] || data[i + 3] < 40) continue;
                    ad[i + 3] = Math.round(255 * .9 * edge[x] * (1 - d / 26) * (1 - d / 26) * Math.min(1, data[i + 3] / 255));
                }
            }
            aoCv.getContext('2d').putImageData(new ImageData(ad, W, H), 0, 0);
        }

        cv.width = W; cv.height = rows;
        const tmpCv = mk(W, rows);
        car = { tmpCv, tmpCtx: tmpCv.getContext('2d'), def, img, W, H, floorCv, tireCv, bodyCv, wellCv, aoCv, gapCv, bottom, hasWell: !!data };
        document.getElementById('pneuCarName').textContent = def.name;
        dirty = true;
    }

    function load() {
        const d = dash(), k = DASH_TO_CAR[d] || 'supra';
        section.dataset.style = STYLE[d] || 'modern';        // classic / modern / sport follows the dashboard
        section.dataset.car = k;
        if (k === key && car) { dirty = true; return; }
        key = k;
        const img = new Image();
        img.onload = () => { if (key === k) build(k, img); };
        img.src = CARS[k].src;
    }

    // mm -> pixels of body travel
    const target = v => -(Math.min(MAX, Math.max(MIN, +v || MID)) - MID) * (car.H * PX_PER_MM);
    // 0 = raised .. 1 = lowered
    const lowness = () => Math.min(1, Math.max(0, .5 + (cur.f + cur.r) / 2 / (3 * car.H * PX_PER_MM)));

    // body offset at column x: rear value at the rear axle, front value at the front axle, straight line between
    function dyAt(x) {
        const [fw, rw] = car.def.wheels;
        return cur.r + (cur.r - cur.f) / (rw[0] - fw[0]) * (x - rw[0]);
    }
    // run fn with the rigid body transform: lift by the rear value and pitch about the rear axle
    function withBody(fn) {
        const [fw, rw] = car.def.wheels, px = rw[0], py = PAD + rw[1];
        ctx.save();
        ctx.translate(0, cur.r); ctx.translate(px, py);
        ctx.rotate((cur.r - cur.f) / (rw[0] - fw[0]));
        ctx.translate(-px, -py);
        fn(); ctx.restore();
    }

    function draw() {
        const { def, W, H, bottom } = car, g = def.ground, [fw, rw] = def.wheels, L = look(), low = lowness();
        ctx.clearRect(0, 0, cv.width, cv.height);
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(car.floorCv, 0, PAD);                    // reflections stay on the floor
        // floor light: soft neutral glow + a single accent line
        const gx = (fw[0] + rw[0]) / 2, gy = PAD + g;
        ctx.save(); ctx.translate(gx, gy + 4); ctx.scale((rw[0] - fw[0]) / 2 + 150, 34);
        const gl = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        gl.addColorStop(0, 'rgba(' + L.glow + ',.22)'); gl.addColorStop(.55, 'rgba(' + L.glow + ',.07)'); gl.addColorStop(1, 'rgba(' + L.glow + ',0)');
        ctx.fillStyle = gl; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
        const lx0 = fw[0] - 70, lx1 = rw[0] + 150, ln = ctx.createLinearGradient(lx0, 0, lx1, 0);
        ln.addColorStop(0, 'rgba(0,0,0,0)'); ln.addColorStop(.2, L.acc); ln.addColorStop(.5, L.acc); ln.addColorStop(.8, L.acc); ln.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.save(); ctx.shadowColor = L.acc; ctx.shadowBlur = 10; ctx.globalAlpha = .9; ctx.fillStyle = ln; ctx.fillRect(lx0, gy + 9, lx1 - lx0, 2); ctx.restore();
        // contact shadow: tighter and darker when low, lighter when high
        ctx.save(); ctx.translate(gx, gy - 6); ctx.scale((rw[0] - fw[0]) / 2 + 90 - 18 * low, 20 - 4 * low);
        const sh = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        sh.addColorStop(0, 'rgba(0,0,0,' + (.38 + .4 * low).toFixed(2) + ')'); sh.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sh; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
        // soft shadow under the sill: it follows the body
        if (bottom) {
            const gc = car.gapCv.getContext('2d'); gc.clearRect(0, 0, car.gapCv.width, car.gapCv.height);
            gc.fillStyle = 'rgba(2,4,6,.8)';
            for (let x = 0; x < W; x += 2) {
                const b = bottom[x]; if (b < 0) continue;
                const top = PAD + b + dyAt(x) - 3, bot = Math.min(gy - 3, top + 25);
                if (bot - top > 2) gc.fillRect(x, top, 2, bot - top);
            }
            ctx.save(); try { ctx.filter = 'blur(5px)'; } catch (e) { /* no filter support: hard edge */ }
            ctx.drawImage(car.gapCv, 0, 0); ctx.restore();
        }
        if (car.hasWell) {                                                       // dark arch interior (behind the tyre)
            const t = car.tmpCtx;
            def.wheels.forEach(([cx, cy, rx]) => {
                t.save(); t.clearRect(0, 0, cv.width, cv.height); t.imageSmoothingQuality = 'high';
                const px = rw[0], py = PAD + rw[1];
                t.translate(0, cur.r); t.translate(px, py); t.rotate((cur.r - cur.f) / (rw[0] - fw[0])); t.translate(-px, -py);
                t.drawImage(car.wellCv, 0, PAD); t.restore();
                t.save(); t.globalCompositeOperation = 'destination-in';
                const gr = t.createLinearGradient(0, PAD + cy - 26, 0, PAD + cy);     // full above the centre line, gone at it
                gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
                t.fillStyle = gr; t.fillRect(cx - rx - TYRE_PAD - 10, 0, 2 * (rx + TYRE_PAD + 10), PAD + cy); t.restore();
                ctx.drawImage(car.tmpCv, 0, 0);
            });
        }
        ctx.drawImage(car.tireCv, 0, PAD);                                       // tyres: never move
        withBody(() => {                                                         // body in front: moves, tilts, covers the tyre top when low
            ctx.drawImage(car.bodyCv, 0, PAD);
            if (car.hasWell) { ctx.globalAlpha = .12 + .38 * low; ctx.drawImage(car.aoCv, 0, PAD); }
        });
    }

    function frame() {
        requestAnimationFrame(frame);
        if (!car || !section || !section.classList.contains('active') || document.hidden) return;
        const tf = target(front.value), tr = target(rear.value);
        // air-ride spring: a light underdamped response (about 9 % overshoot, settles in ~0.4 s)
        const STIFF = .06, DAMP = .74;
        [['f', tf], ['r', tr]].forEach(([k, t]) => {
            if (Math.abs(t - cur[k]) < .03 && Math.abs(vel[k]) < .03) { if (cur[k] !== t) { cur[k] = t; dirty = true; } vel[k] = 0; return; }
            vel[k] = vel[k] * DAMP + (t - cur[k]) * STIFF; cur[k] += vel[k]; dirty = true;
        });
        if (dirty) { draw(); dirty = false; }
    }

    const refresh = () => { load(); dirty = true; };
    window.addEventListener('hashchange', () => { if (location.hash === '#pneumatics') refresh(); });
    window.addEventListener('storage', refresh);
    window.addEventListener('themechange', () => { dirty = true; });
    window.addEventListener('message', e => { if (e.data && e.data.type === 'dashboard-changed') refresh(); });   // dashboard tells us when it is reopened
    document.addEventListener('visibilitychange', refresh);
    load(); requestAnimationFrame(frame);
})();
