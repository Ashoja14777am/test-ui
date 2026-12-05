/* =====================================================================
 *  Loading screen – a 2D scene on a black page: an M3 GTR drives from the right edge to the left,
 *  and the smoke from its rear tyres spells "Hello From AM".
 *  Runs before everything else; dashboard.js waits for `window.loaderDone`. No sound.
 * ===================================================================== */
(function () {
    'use strict';

    // ---- settings -------------------------------------------------------
    const LOADER = {
        enabled: true,
        lines: [{ text: 'Hello From', size: 58, y: 190 }, { text: 'AM', size: 132, y: 318 }],   // the smoke text (scene units, 400 wide)
        background: '#000000',
        // Use your own side-view picture of the car instead of the drawn one: put a PNG/SVG with transparent background in img/
        // and set e.g. { href: 'img/m3gtr-side.png', width: 250, height: 70, facing: 'left', rearWheelX: 78 }
        // (width/height in scene units, facing = the way the car in the picture looks, rearWheelX = rear wheel, measured from the car centre)
        carImage: null,
        startDelayMs: 350,     // black screen before the car appears
        carMs: 3300,           // time the car needs to cross the screen
        holdMs: 1500,          // the smoke text stays visible
        fadeMs: 700,
        maxMs: 9000            // never block the app longer than this
    };
    const ROAD_Y = 420, CAR_SCALE = 1.3;        // ground line in scene units

    let finish;
    window.loaderDone = new Promise(resolve => { finish = resolve; });
    const pageLoaded = new Promise(resolve => {
        if (document.readyState === 'complete') resolve(); else window.addEventListener('load', resolve, { once: true });
    });
    try { if (sessionStorage.getItem('loaderSeen')) LOADER.enabled = false; else sessionStorage.setItem('loaderSeen', '1'); } catch (e) { /* ignore */ }   // plays once per browser session
    if (!LOADER.enabled || !document.body) { finish(); return; }

    // ---- markup ---------------------------------------------------------
    const style = document.createElement('style');
    style.textContent = `
        #loader { position: fixed; inset: 0; z-index: 20000; background: ${LOADER.background}; transition: opacity ${LOADER.fadeMs}ms ease; }
        #loader.out { opacity: 0; pointer-events: none; }
        #loader svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
    `;
    document.head.appendChild(style);

    const textMarkup = LOADER.lines.map(l =>
        `<text x="200" y="${l.y}" font-size="${l.size}" text-anchor="middle" font-weight="900" letter-spacing="2" font-style="italic">${l.text}</text>`).join('');
    const spokes = [0, 72, 144, 216, 288].map(a => `<path d="M0,0 L0,-11" stroke="#8d96a3" stroke-width="2.6" stroke-linecap="round" transform="rotate(${a})"/>`).join('');
    const wheel = id => `<g id="${id}"><circle r="17" fill="#0b0b0c"/><circle r="12.5" fill="#d3dae3"/><g class="spin">${spokes}<circle r="3.2" fill="#5b6370"/></g></g>`;

    const root = document.createElement('div');
    root.id = 'loader';
    root.setAttribute('role', 'status');
    root.setAttribute('aria-label', 'Loading');
    root.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 520" preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id="lSmoke"><stop offset="0" stop-color="#fff" stop-opacity=".36"/><stop offset=".55" stop-color="#e9edf2" stop-opacity=".14"/><stop offset="1" stop-color="#e9edf2" stop-opacity="0"/></radialGradient>
        <linearGradient id="lEdge"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient>
        <linearGradient id="lBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a74e8"/><stop offset=".55" stop-color="#1f4fbf"/><stop offset="1" stop-color="#112a73"/></linearGradient>
        <linearGradient id="lGlass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#27384f"/><stop offset="1" stop-color="#070b12"/></linearGradient>
        <radialGradient id="lShadow"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
        <filter id="lSmokeText" x="-15%" y="-25%" width="130%" height="150%">
          <feTurbulence id="lTurb" type="fractalNoise" baseFrequency="0.016 0.028" numOctaves="3" seed="7" result="n"/>
          <feDisplacementMap id="lDisp" in="SourceGraphic" in2="n" scale="3" xChannelSelector="R" yChannelSelector="G" result="d"/>
          <feGaussianBlur in="d" stdDeviation="1.3"/>
        </filter>
        <filter id="lSoft" x="-20%" y="-30%" width="140%" height="160%"><feGaussianBlur stdDeviation="9"/></filter>
        <clipPath id="lBodyClip"><path id="lBodyShape" d="M-108,-16 L-110,-27 Q-108,-32 -96,-34 L-64,-38 Q-50,-41 -40,-49 L-24,-59 Q-16,-62 -4,-62 L22,-62 Q36,-61 44,-53 L58,-43 Q62,-41 70,-41 L100,-41 Q108,-39 109,-31 L109,-16 Q109,-12 104,-12 L-104,-12 Q-108,-12 -108,-16 Z"/></clipPath>
        <mask id="lMask" maskUnits="userSpaceOnUse" x="-3000" y="-3000" width="7000" height="7000">
          <rect id="lMaskEdge" x="9999" y="0" width="90" height="600" fill="url(#lEdge)"/>
          <rect id="lMaskFill" x="9999" y="0" width="4000" height="600" fill="#fff"/>
        </mask>
      </defs>

      <line id="lRoad" x1="-2000" x2="2400" y1="${ROAD_Y + 1}" y2="${ROAD_Y + 1}" stroke="#23262b" stroke-width="2"/>
      <g id="lParticles"></g>
      <g mask="url(#lMask)" id="lText" fill="#fff">
        <g filter="url(#lSoft)" opacity=".38">${textMarkup}</g>
        <g filter="url(#lSmokeText)" opacity=".95">${textMarkup}</g>
      </g>

      <g id="lCar" transform="translate(900,${ROAD_Y})">
        <ellipse cx="0" cy="1" rx="130" ry="7" fill="url(#lShadow)"/>
        <g id="lBodyGroup">
          <!-- rear wing -->
          <path d="M86,-42 L90,-64 L94,-64 L92,-42 Z M99,-42 L103,-64 L107,-64 L103,-42 Z" fill="#15171b"/>
          <path d="M70,-69 L120,-69 Q123,-69 122,-65 L121,-62 L72,-62 Q68,-62 68,-66 Z" fill="#1a1d22"/>
          <rect x="68" y="-70" width="3" height="10" rx="1" fill="#2a2e35"/><rect x="119" y="-70" width="3" height="10" rx="1" fill="#2a2e35"/>
          <!-- body -->
          <use href="#lBodyShape" fill="url(#lBody)"/>
          <g clip-path="url(#lBodyClip)">
            <path d="M-62,-70 L-38,-70 L-6,-8 L-30,-8 Z" fill="#eef2f7"/>
            <path d="M-26,-70 L-4,-70 L28,-8 L10,-8 Z" fill="#eef2f7"/>
            <path d="M18,-70 L30,-70 L60,-8 L52,-8 Z" fill="#eef2f7" opacity=".9"/>
            <path d="M-108,-27 L109,-30 L109,-26 L-108,-23 Z" fill="#0f2468" opacity=".55"/>
          </g>
          <!-- glass -->
          <path d="M-44,-48 L-26,-59 L20,-60 Q32,-59 40,-52 L50,-44 L-40,-44 Z" fill="url(#lGlass)"/>
          <path d="M-34,-52 L-22,-58 L-6,-58.5" fill="none" stroke="#ffffff" stroke-opacity=".25" stroke-width="1.4" stroke-linecap="round"/>
          <!-- lights, splitter, exhaust -->
          <path d="M-109,-30 L-98,-33 L-98,-28 L-109,-26 Z" fill="#fff6c9"/>
          <rect x="106" y="-36" width="4" height="9" rx="1" fill="#ff2a1f"/>
          <path d="M-114,-13 L-92,-13 L-92,-10.5 L-114,-10.5 Z" fill="#101114"/>
          <rect x="104" y="-16" width="9" height="3" rx="1.4" fill="#8f98a5"/>
          <!-- wheel arches + wheels -->
          <circle cx="-68" cy="-17" r="21" fill="#05070b"/><circle cx="70" cy="-17" r="21" fill="#05070b"/>
          <g transform="translate(-68,-17)">${wheel('lWheelF')}</g>
          <g transform="translate(70,-17)">${wheel('lWheelR')}</g>
        </g>
      </g>
    </svg>`;
    document.body.appendChild(root);

    const svg = root.querySelector('svg');
    const custom = LOADER.carImage;
    const $ = id => root.querySelector('#' + id);
    const car = $('lCar'), bodyGroup = $('lBodyGroup'), maskEdge = $('lMaskEdge'), maskFill = $('lMaskFill');
    if (custom) {                                        // swap the drawn car for the picture
        const flip = custom.facing === 'right' ? -1 : 1;
        bodyGroup.innerHTML = `<image href="${custom.href}" x="${-custom.width / 2}" y="${-custom.height}" width="${custom.width}" height="${custom.height}" transform="scale(${flip},1)"/>`;
    }
    const REAR_X = custom ? (custom.rearWheelX ?? custom.width * .3) : 72;
    const spinF = custom ? null : $('lWheelF').querySelector('.spin'), spinR = custom ? null : $('lWheelR').querySelector('.spin');
    const disp = $('lDisp'), turb = $('lTurb'), textLayer = $('lText'), particleLayer = $('lParticles');

    // ---- fit: the 400 x 520 scene fills the window; extra width/height is shown as extra black ----
    const view = { left: 0, right: 400 };
    function fit() {
        const w = window.innerWidth || 400, h = window.innerHeight || 520;
        const s = Math.min(w / 400, h / 520);
        const vw = w / s, vh = h / s;
        view.left = 200 - vw / 2; view.right = 200 + vw / 2;
        svg.setAttribute('viewBox', `${view.left} ${290 - vh / 2} ${vw} ${vh}`);
        svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    }
    fit();
    window.addEventListener('resize', fit);

    // ---- smoke particles (pool of circles) --------------------------------
    const pool = Array.from({ length: 170 }, () => {
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        c.setAttribute('fill', 'url(#lSmoke)'); c.setAttribute('r', 0);
        particleLayer.appendChild(c);
        return { node: c, life: 0, age: 0, x: 0, y: 0, vx: 0, vy: 0, r0: 0, grow: 0 };
    });
    let nextParticle = 0, emitCarry = 0;
    function emit(x, y, speed) {
        const p = pool[nextParticle++ % pool.length];
        p.age = 0; p.life = 1.5 + Math.random() * .9;
        p.x = x + (Math.random() - .5) * 10; p.y = y - 2 + (Math.random() - .5) * 6;
        p.vx = 6 + Math.random() * 30 + speed * .02; p.vy = -(10 + Math.random() * 38);
        p.r0 = 8 + Math.random() * 7; p.grow = 22 + Math.random() * 18;
    }
    function stepParticles(dt) {
        pool.forEach(p => {
            if (p.age >= p.life) { if (p.node.getAttribute('r') !== '0') p.node.setAttribute('r', 0); return; }
            p.age += dt;
            const k = p.age / p.life;
            p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= (1 - dt * .6); p.vy *= (1 - dt * .8);
            p.node.setAttribute('cx', p.x.toFixed(1)); p.node.setAttribute('cy', p.y.toFixed(1));
            p.node.setAttribute('r', (p.r0 + p.grow * p.age).toFixed(1));
            p.node.setAttribute('opacity', (Math.sin(Math.PI * Math.min(1, k * 1.15)) * .8).toFixed(2));
        });
    }

    // ---- animation ----------------------------------------------------------
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const clamp01 = x => Math.max(0, Math.min(1, x));
    let startTime = 0, lastNow = 0, lastX = null, wheelAngle = 0, done = false;

    function setReveal(edgeX) { maskEdge.setAttribute('x', edgeX); maskFill.setAttribute('x', edgeX + 90); }

    function frame(now) {
        if (done) return;
        if (!startTime) { startTime = now; lastNow = now; }
        const dt = Math.min(.05, (now - lastNow) / 1000); lastNow = now;
        const t = now - startTime - LOADER.startDelayMs;
        const xStart = view.right + 190, xEnd = view.left - 210;

        if (t >= 0) {
            const u = clamp01(t / LOADER.carMs), p = Math.pow(u, 1.35);
            const x = xStart + (xEnd - xStart) * p;
            const speed = lastX == null ? 0 : (lastX - x) / Math.max(dt, .001);          // px per second, moving left
            if (lastX != null) wheelAngle += (x - lastX) / (17 * CAR_SCALE) * 180 / Math.PI;
            lastX = x;
            const bob = Math.sin(t / 16) * .5, pitch = 2.2 * (1 - clamp01(u * 3)) + Math.sin(t / 260) * .25;
            car.setAttribute('transform', `translate(${x.toFixed(1)},${ROAD_Y}) scale(${CAR_SCALE})`);
            bodyGroup.setAttribute('transform', `translate(0,${bob.toFixed(2)}) rotate(${pitch.toFixed(2)} 0 -12)`);
            if (spinF) { spinF.setAttribute('transform', `rotate(${wheelAngle.toFixed(1)})`); spinR.setAttribute('transform', `rotate(${wheelAngle.toFixed(1)})`); }

            // tyre smoke while the car is on screen
            if (x < view.right + 160 && x > view.left - 180 && u < 1) {
                emitCarry += Math.min(1, dt * 95);
                while (emitCarry >= 1) { emit(x + REAR_X * CAR_SCALE, ROAD_Y, speed); emitCarry -= 1; }
            }
            setReveal(x + (REAR_X + 28) * CAR_SCALE + 120);   // the text shows up once the smoke has risen behind the car                                   // the smoke text appears right behind the rear wheels
            const dissolve = clamp01((t - LOADER.carMs) / (LOADER.holdMs + 600));
            disp.setAttribute('scale', (3 + 3 * clamp01(t / LOADER.carMs) + 9 * dissolve).toFixed(1));
            turb.setAttribute('baseFrequency', `${(0.016 + t / 400000).toFixed(4)} ${(0.028 + t / 300000).toFixed(4)}`);
        }
        stepParticles(dt);
        requestAnimationFrame(frame);
    }
    if (reduced) {
        setReveal(-5000);
        car.style.display = 'none';
    } else {
        requestAnimationFrame(frame);
    }

    // ---- leave ----------------------------------------------------------------
    const shownFor = reduced ? 900 : LOADER.startDelayMs + LOADER.carMs + LOADER.holdMs;
    const minShown = new Promise(resolve => setTimeout(resolve, shownFor));
    const timeout = new Promise(resolve => setTimeout(resolve, LOADER.maxMs));
    Promise.race([Promise.all([minShown, pageLoaded]), timeout]).then(() => {
        root.classList.add('out');
        setTimeout(() => {
            done = true;
            window.removeEventListener('resize', fit);
            root.remove();
            style.remove();
            finish();
        }, LOADER.fadeMs);
    });
})();
