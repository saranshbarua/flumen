// One block of focus and its break, drawn on the same square screen as the hero.
// Noise settles, the sun crosses the sky, and a bridge is built over the river.
// The scene keeps its own time from 0 to 60: the bell is at 45, whatever the clock says.
function createScene(canvas) {
    const ctx = canvas.getContext('2d');
    const field = document.createElement('canvas');
    const ink = field.getContext('2d');
    const seams = document.createElement('canvas');
    const gap = seams.getContext('2d');
    const plate = document.createElement('canvas');
    const pen = plate.getContext('2d', { willReadFrequently: true });
    if (!ctx || !ink || !gap || !pen) return null;
    const BELL = 45;
    const clamp = x => x < 0 ? 0 : x > 1 ? 1 : x;
    const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
    const lerp = (a, b, t) => a + (b - a) * t;

    // The hero's crimson, and the break's blue from the app.
    const warm = new Float32Array(256 * 3), cool = new Float32Array(256 * 3), palette = new Uint8Array(256 * 3);
    for (let i = 0; i < 256; i++) {
        const v = i / 255, h = v * v * v;
        warm.set([5 + 246 * v, 23 * v + 80 * h, 19 * v + 66 * h], i * 3);
        cool.set([5 + 38 * v + 190 * h, 7 + 92 * v + 138 * h, 12 + 205 * v + 30 * h], i * 3);
    }
    let blend = -1;
    function mixPalette(k) {
        if (Math.abs(k - blend) < .002) return;
        blend = k;
        for (let i = 0; i < palette.length; i++) palette[i] = lerp(warm[i], cool[i], k);
    }

    let width = 0, height = 0, pitch = 0, cols = 0, rows = 0, data;
    let grain, spark, cover, order, horizon, portrait, deckRow;

    function layout() {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (!w || !h) return false;
        if (w === width && h === height) return true;
        width = w;
        height = h;
        portrait = w <= 820 || w / h < .8;
        const span = Math.min(w, h);
        pitch = w < 720 ? Math.max(4, span / 92) : Math.max(3.5, span / 210, Math.sqrt(w * h / 90000));
        cols = Math.ceil(w / pitch);
        rows = Math.ceil(h / pitch);
        const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(5000000 / (w * h)));
        canvas.width = seams.width = Math.round(w * ratio);
        canvas.height = seams.height = Math.round(h * ratio);
        field.width = plate.width = cols;
        field.height = plate.height = rows;
        data = ink.createImageData(cols, rows);
        const cell = pitch * ratio, seam = cell * .17;
        gap.fillStyle = '#000';
        for (let c = 0; c <= cols; c++) gap.fillRect(c * cell - seam / 2, 0, seam, seams.height);
        for (let r = 0; r <= rows; r++) gap.fillRect(0, r * cell - seam / 2, seams.width, seam);
        let seed = 103;
        const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        grain = new Float32Array(cols * rows);
        spark = new Float32Array(cols * rows);
        for (let i = 0; i < grain.length; i++) {
            grain[i] = random();
            spark[i] = random() * 6.283;
        }
        raise();
        return true;
    }

    // Each part of the bridge is drawn once, with the minute that every square goes up.
    function raise() {
        cover = new Float32Array(cols * rows);
        order = new Float32Array(cols * rows).fill(99);
        horizon = Math.round(rows * (portrait ? .455 : .62));
        const left = cols * (portrait ? .13 : .2), right = cols - left;
        const top = rows * (portrait ? .2 : .16);
        const deck = deckRow = horizon - Math.round(rows * (portrait ? .035 : .055));
        const middle = cols / 2, half = middle - left;
        const low = deck - rows * .035;
        const leg = Math.max(1.6, cols * (portrait ? .012 : .0055));
        const nearest = x => Math.min(Math.abs(x - left), Math.abs(x - right));
        const cable = x => {
            if (x >= left && x <= right) return lerp(low, top, ((x - middle) / half) ** 2);
            return lerp(top, deck, Math.min(1, nearest(x) / (half * .72)) ** .82);
        };
        function piece(draw, minute) {
            pen.clearRect(0, 0, cols, rows);
            pen.fillStyle = pen.strokeStyle = '#fff';
            draw();
            const pixels = pen.getImageData(0, 0, cols, rows).data;
            for (let i = 0; i < cover.length; i++) {
                const amount = pixels[i * 4 + 3] / 255;
                if (amount < .12) continue;
                const at = minute(i % cols, Math.floor(i / cols));
                cover[i] = Math.max(cover[i], amount);
                order[i] = Math.min(order[i], at);
            }
        }
        piece(() => {
            for (const x of [left, right]) {
                const spread = leg * 2.1;
                pen.fillRect(x - spread, top - 1, leg, horizon - top + 1);
                pen.fillRect(x + spread - leg, top - 1, leg, horizon - top + 1);
                for (const at of [0, .2, .42, .66]) pen.fillRect(x - spread, lerp(top, deck, at), spread * 2, Math.max(1.4, leg * .7));
                pen.fillRect(x - spread * 1.5, horizon - 2, spread * 3, 3);
            }
        }, (x, y) => lerp(3, 14, (horizon - y) / (horizon - top)));
        piece(() => {
            pen.lineWidth = portrait ? 1.3 : 1.6;
            pen.beginPath();
            for (let x = 0; x <= cols; x++) pen.lineTo(x, cable(x));
            pen.stroke();
        }, x => 14 + 10 * clamp(nearest(x) / half));
        const spacing = Math.max(5, Math.round(cols / (portrait ? 17 : 46)));
        piece(() => {
            for (let x = middle % spacing; x < cols; x += spacing) {
                const from = cable(x);
                if (nearest(x) > leg * 3 && from < deck) pen.fillRect(Math.round(x), from, 1, deck - from);
            }
        }, (x, y) => 23 + 10 * clamp(nearest(x) / half) + 1.5 * clamp((y - top) / (deck - top)));
        // The two halves of the road meet in the middle as the bell rings.
        piece(() => pen.fillRect(0, deck, cols, portrait ? 2 : 3),
            x => 30 + 14.8 * clamp(nearest(x) / half));
    }

    // state: minute 0–60, open 0–1 (paper giving way), start: the mark's circle in px,
    // dawn 0–1: the sun coming back up behind the finished bridge.
    function draw({ minute: built = 60, open = 1, start, dawn, time }) {
        if (!layout()) return;
        const t = time / 1000;
        const minute = dawn === undefined ? built : BELL * (1 - dawn * .84);
        const dusk = smooth((minute - BELL) / 3.4);
        mixPalette(dusk);
        const settle = start ? smooth((open - .45) / .55) : 1;
        const home = Math.min(rows * (portrait ? .13 : .19), cols * .24);
        const middle = cols / 2;
        const sunR = lerp((start?.r ?? 0) / pitch, home, settle);
        const fall = minute / BELL;
        const sunX = lerp((start?.x ?? 0) / pitch, middle, settle);
        const skyY = lerp(horizon - home * (portrait ? 1.5 : 1.42), horizon + home * 1.12, fall * fall * .35 + fall * .65);
        const sunY = lerp((start?.y ?? 0) / pitch, skyY, settle);
        const rise = smooth((minute - BELL - 1) / 12);
        const moonR = home * .5, moonX = middle + (portrait ? cols * .12 : cols * .1);
        const moonY = lerp(horizon + moonR * 1.2, horizon - rows * (portrait ? .2 : .3), rise);
        const day = clamp((horizon + home - sunY) / (home * 1.6));
        const noise = dawn === undefined ? (1 - smooth(minute / 34)) * .92 : 0;
        const wide = Math.max(1, middle);
        const out = data.data;
        const flow = t * .9;
        const deepest = rows - horizon;
        // Paper is eaten from the corners toward the circle.
        const far = Math.hypot(Math.max(sunX, cols - sunX), Math.max(sunY, rows - sunY));
        const shut = open < .5;
        const front = shut ? lerp(1.02, sunR / far - .3, smooth(open / .46)) : 0;
        for (let r = 0, i = 0; r < rows; r++) {
            const water = (r - horizon) / deepest;
            const near = clamp(water);
            const shore = r >= horizon;
            const ripple = 1.55 / (.16 + near);
            const mirror = shore ? Math.round(horizon - (r - horizon) * 1.25) : 0;
            for (let c = 0; c < cols; c++, i++) {
                const n = grain[i], p = i * 4;
                const dx = c - sunX, dy = r - sunY;
                const distance = dx * dx + dy * dy;
                const inSun = distance < sunR * sunR;
                if (shut && (inSun ? open < .3 + n * .16 : Math.sqrt(distance) / far + (n - .5) * .16 < front)) {
                    out[p + 3] = 0;
                    continue;
                }
                // Where the mark's wave used to be, the river takes over.
                let line = horizon;
                if (settle < 1 && sunR > 0) {
                    const u = dx / sunR;
                    const wave = u < -.61 ? .077 + .26 * (u + .61) ** 2 : lerp(.077, .4, 1 - (1 - clamp((u + .61) / 1.6)) ** 1.7);
                    line = lerp(sunY + wave * sunR, horizon, settle);
                }
                const under = r >= line;
                let v;
                if (!under) {
                    if (inSun && dusk < 1) {
                        v = .93 - .1 * near + .05 * Math.sin(r * .16 - t * .7 + c * .03);
                    } else {
                        const glow = distance / (sunR * sunR);
                        const sky = r / Math.max(1, horizon);
                        v = settle * (.36 / (.55 + glow * .62) * (.3 + .7 * day) + .13 * sky * sky * sky);
                        const mx = c - moonX, my = r - moonY, md = (mx * mx + my * my) / (moonR * moonR);
                        if (rise > 0) v = md < 1 ? lerp(v, .97 - .16 * smooth(md) - .12 * smooth(Math.sin(c * .5 + r * .22) * .6), rise) : v + rise * .17 / (.4 + md * .5);
                        // Every grain is loud at first. By the break the few that are left are stars.
                        const flicker = .5 + .5 * Math.sin(t * (1.2 + n * 4.4) + spark[i]);
                        if (n < noise * .62) v = Math.max(v, settle * noise * (.12 + .62 * flicker * n / .62));
                        else if (n > .9955 && md > 1.6 && sky < .86) v = Math.max(v, dusk * (.34 + .36 * flicker));
                    }
                } else {
                    const wash = .5 + .5 * Math.sin(r * ripple * .42 + Math.sin(c * .052 + flow * .7) * 1.9 + Math.sin(c * .021 - flow * .5 + r * .1) * 2.4 - flow * 1.6);
                    v = settle * (.05 + .15 * wash * wash) * (1 - .55 * near);
                    const bright = day * (1 - dusk);
                    if (bright > 0) {
                        const u = Math.abs(dx) / (home * (.72 + near * 1.5));
                        v += settle * bright * clamp(1.15 - u) * wash * wash * (.74 - .6 * near);
                    }
                    if (rise > 0) {
                        const u = Math.abs(c - moonX) / (moonR * (.8 + near * 2));
                        v += rise * clamp(1.1 - u) * wash * wash * (.72 - .58 * near);
                    }
                    if (settle < 1 && inSun) v = lerp(.46, v, settle);
                    if (mirror > 0) {
                        const sway = Math.round(Math.sin(r * .7 + flow * 2 + c * .02) * (1 + near * 2));
                        const m = mirror * cols + Math.min(cols - 1, Math.max(0, c + sway));
                        if (cover[m] && built > order[m]) v = lerp(v, .3, cover[m] * .5 * (1 - near) * wash);
                    }
                    if (n < noise * .3) v = Math.max(v, settle * noise * .3 * n / .3 * (1 - near));
                }
                const age = cover[i] ? built - order[i] - (n - .5) * 1.1 : -1;
                if (age > 0) {
                    const fresh = clamp(1 - age / 1.7);
                    const sunlit = inSun && !under && dusk < .5;
                    const steel = sunlit ? .1 : .5 + .2 * (1 - Math.abs(c - middle) / wide);
                    v = lerp(v, Math.max(steel, fresh), clamp(cover[i] * 1.15));
                    // Traffic, once there is something to cross.
                    if ((dusk > .4 || dawn !== undefined) && r === deckRow) {
                        const lane = (c * .013 - t * .05 + 9) % .31;
                        if (lane < .013) v = 1;
                    }
                }
                const k = Math.min(255, Math.max(0, v * 255 | 0)) * 3;
                out[p] = palette[k];
                out[p + 1] = palette[k + 1];
                out[p + 2] = palette[k + 2];
                out[p + 3] = 255;
            }
        }
        ink.putImageData(data, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = false;
        const scale = canvas.width / width * pitch;
        ctx.drawImage(field, 0, 0, cols * scale, rows * scale);
        // Seams arrive with the scene, so the circle first matches the film exactly.
        ctx.globalCompositeOperation = 'source-atop';
        ctx.globalAlpha = start ? smooth((open - .2) / .5) : 1;
        ctx.drawImage(seams, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
    }
    return { draw };
}

// The last thing on the page: morning over the finished bridge, raised by the scroll.
function createDawn({ reduced }) {
    const canvas = document.querySelector('#dawn');
    const scene = canvas && createScene(canvas);
    if (!scene || !window.IntersectionObserver) return;
    let visible = false, frame = 0, last = 0, light = 0;
    function draw(now) {
        frame = 0;
        if (!visible || document.hidden) return;
        const left = document.documentElement.scrollHeight - innerHeight - scrollY;
        const target = Math.min(1, Math.max(0, 1 - left / (canvas.clientHeight * .9)));
        if (reduced.matches) {
            scene.draw({ dawn: 1, time: 0 });
            return;
        }
        if (now - last >= 32) {
            last = now;
            light += (target - light) * .14;
            scene.draw({ dawn: light, time: now });
        }
        request();
    }
    function request() {
        if (!frame && visible && !document.hidden) frame = requestAnimationFrame(draw);
    }
    new IntersectionObserver(entries => {
        visible = entries.at(-1).isIntersecting;
        request();
    }).observe(canvas);
    addEventListener('resize', request);
    document.addEventListener('visibilitychange', request);
    reduced.addEventListener('change', request);
}

// The film and the block share one pinned stage. Scrolling is the only control.
function createStory({ reduced, setDark, ring }) {
    const story = document.querySelector('.story');
    const stage = story?.querySelector('.story-stage');
    const film = story?.querySelector('#film');
    const reel = story?.querySelector('.film-reel');
    const canvas = story?.querySelector('#hour-canvas');
    const scene = canvas && createScene(canvas);
    if (!scene || !window.IntersectionObserver) return null;
    const clock = story.querySelector('[data-hour-clock]');
    const beats = [...story.querySelectorAll('[data-from]')];
    const thought = story.querySelector('.thought');
    const shelf = story.querySelector('.shelf-pill');
    const face = story.querySelector('.hour-face');
    const clamp = x => Math.min(1, Math.max(0, x));
    const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
    const lerp = (a, b, t) => a + (b - a) * t;
    // The film in stretches: the frame each ends on, the scroll it takes in screens, and the
    // fewest seconds it may play in. Its three lines get the most of both, so a fast flick
    // can't skip them. The frames come from scripts/pack-film.py.
    const PARTS = [
        { to: 0, screens: .25, least: .5, line: true },  // Everything we have ever made
        { to: 154, screens: 1, least: 1 },
        { to: 194, screens: .28, least: .4 },
        { to: 200, screens: .5, least: .9, line: true }, // took human focus.
        { to: 244, screens: .28, least: .4 },
        { to: 379, screens: .68, least: 1 },
        { to: 423, screens: .28, least: .4 },
        { to: 437, screens: .5, least: .9, line: true }, // Claim yours.
        { to: 469, screens: .22, least: .35 }
    ];
    let from = 0, begin = 0;
    for (const part of PARTS) {
        Object.assign(part, { from, begin, end: begin + part.screens });
        from = part.to;
        begin = part.end;
    }
    const FILM = begin, OPEN = .8, BLOCK = 3.1, REST = .25;
    const PACE = [...PARTS, { end: FILM + OPEN, screens: OPEN, least: .5 }, { end: FILM + OPEN + BLOCK, screens: BLOCK, least: 2.6, line: true }];
    // The circle on the film's last frame, as a share of the frame's height.
    const MARK = { x: 0, y: .4995, r: .309 };
    // On a tall screen the camera leans in on objects and backs off for words.
    const CROP = [[0, 1.9], [8, 1.9], [9, 1.2], [11, 1.2], [12.4, 0], [21.7, 0], [22.2, 1.25], [25.4, 1.25], [26.2, 1.6]];
    let live = false, frame = 0, visible = false, screen = 1, wide = 1;
    let head = null, was = 0, stillFor = 0, free = false, lastTick = 0, lastMinute = 0, lastDraw = 0, lastKey = '';

    const player = createFilm(reel, reel.dataset, () => film.classList.add('moving'));

    function measure() {
        screen = stage.clientHeight || innerHeight;
        wide = stage.clientWidth;
        story.style.height = `${(FILM + OPEN + BLOCK + REST + 1) * screen}px`;
        // The block has a real address, though it shares the film's screen.
        const anchor = document.getElementById('block');
        if (anchor) anchor.style.top = `${(FILM + OPEN) * screen + 2}px`;
    }
    function cropAt(second) {
        const full = Math.max(1, screen / (wide * 9 / 16));
        const tall = wide / screen < 1.05;
        if (!tall) return full;
        for (let i = 1; i < CROP.length; i++) {
            const [to, b] = CROP[i], [from, a] = CROP[i - 1];
            if (second <= to) return lerp(a || full, b || full, smooth((second - from) / (to - from)));
        }
        return CROP.at(-1)[1];
    }
    function frameAt(at) {
        const part = PARTS.find(part => at <= part.end) ?? PARTS.at(-1);
        return lerp(part.from, part.to, clamp((at - part.begin) / part.screens));
    }
    // The nearest place where the film shows one whole picture.
    function restAt(at) {
        const part = PARTS.find(part => at <= part.end);
        if (!part || part.line) return at;
        let best = at, gap = Infinity;
        for (const stop of player.stops) {
            if (stop < part.from || stop > part.to) continue;
            const place = part.begin + part.screens * (stop - part.from) / (part.to - part.from);
            if (Math.abs(place - at) < gap) {
                gap = Math.abs(place - at);
                best = place;
            }
        }
        return best;
    }
    // The scene follows the scroll, but keeps its own feet. It never outruns its own lines,
    // and when the reader stops it glides on to a whole picture. The page itself scrolls freely.
    function follow(place, dt) {
        const goal = Math.min(FILM + OPEN + BLOCK, Math.max(0, place));
        const moved = Math.abs(place - was);
        was = place;
        stillFor = moved < .04 * dt + .0002 ? stillFor + dt : 0;
        const still = stillFor > .12;
        if (still) free = false;
        // Arriving by a link, a reload or from below: be there already.
        if (head === null || free || moved > 2.5) return head = goal;
        const gap = (still ? restAt(goal) : goal) - head;
        let step = gap * (1 - Math.exp(-dt / (still ? .13 : .05)));
        if (step <= 0) return head += step;
        const hurry = goal - head > .8;
        for (const part of PACE) {
            if (head >= part.end - 1e-6) continue;
            const rate = part.screens / part.least * (hurry ? part.line ? 1.2 : 2.5 : 1);
            const go = Math.min(step, rate * dt, part.end - head);
            head += go;
            step -= go;
            dt -= go / rate;
            if (step < 1e-6 || dt < 1e-6) break;
        }
        return head;
    }
    function setBeats(minute, shown) {
        for (const beat of beats) {
            const from = Number(beat.dataset.from), to = Number(beat.dataset.to);
            const inside = shown && minute >= from && minute < to;
            beat.classList.toggle('on', inside);
            beat.classList.toggle('past', minute >= to);
        }
        // Twenty-five minutes of focus, then a five-minute break: the app's own defaults.
        const total = minute < 45 ? 1500 * (1 - minute / 45) : 300 * Math.max(0, 60 - minute) / 15;
        // Whole steps of a few seconds read as a clock running, not as a slot machine.
        const step = minute < 45 ? 7 : 3;
        const seconds = Math.min(Math.ceil(total / step) * step, minute < 45 ? 1500 : 300);
        clock.textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
        const arrive = smooth((minute - 13.5) / 2.5), leave = smooth((minute - 19) / 3);
        const a = thought.parentElement.getBoundingClientRect();
        const target = shelf.getBoundingClientRect();
        const x = target.left - a.left + target.width / 2, y = target.top - a.top + target.height / 2;
        const box = thought.offsetWidth / 2, tall = thought.offsetHeight / 2;
        const sx = wide > 820 ? wide * .7 : wide / 2, sy = screen * (wide > 820 ? .3 : .2);
        thought.style.opacity = shown ? arrive * (1 - smooth((leave - .82) / .18)) : 0;
        thought.style.transform = `translate(${lerp(sx, x, leave) - box}px, ${lerp(sy, y, leave) - tall + (1 - arrive) * -26 - 60 * Math.sin(leave * Math.PI)}px) scale(${lerp(1, .3, leave)})`;
        shelf.classList.toggle('full', minute >= 21.6);
        face.classList.toggle('resting', minute >= 45);
    }

    function tick(now) {
        frame = 0;
        if (!live || !visible || document.hidden) return;
        // Measured fresh each frame, so a late layout shift can't leave the film behind.
        const place = -story.getBoundingClientRect().top / screen;
        const at = follow(place, Math.min(.1, (now - lastTick) / 1000));
        lastTick = now;
        // The frame opens like a window until the film is the page.
        const grow = smooth((place + .62) / .72);
        const insetX = lerp(wide > 820 ? wide * .08 : 18, 0, grow), insetY = lerp(screen * .09, 0, grow);
        film.style.clipPath = `inset(${insetY}px ${insetX}px round ${lerp(26, 0, grow)}px)`;
        const shot = frameAt(at);
        const crop = cropAt(player.time(Math.round(shot)));
        player.show(shot, wide, screen, crop * lerp(1.12, 1, grow));
        film.classList.toggle('open', at > .3 && at < FILM);
        const open = clamp((at - FILM) / OPEN);
        const minute = clamp((at - FILM - OPEN) / BLOCK) * 60;
        const dark = open > .2;
        setDark(story, dark);
        stage.classList.toggle('night', open > .5);
        const shown = open >= .93;
        face.classList.toggle('on', shown);
        const key = `${minute.toFixed(3)}${open.toFixed(3)}`;
        if (open > 0) {
            canvas.style.visibility = 'visible';
            if (key !== lastKey || now - lastDraw >= 32) {
                lastDraw = now;
                const frameHeight = wide * 9 / 16 * crop;
                scene.draw({
                    minute, open, time: now,
                    start: open < 1 ? { x: wide / 2 + MARK.x * frameHeight, y: screen / 2 + (MARK.y - .5) * frameHeight, r: MARK.r * frameHeight } : null
                });
            }
        } else canvas.style.visibility = 'hidden';
        if (key !== lastKey) setBeats(minute, shown);
        if (lastMinute < 45 && minute >= 45 && minute < 50) ring();
        lastMinute = minute;
        lastKey = key;
        request();
    }
    function request() {
        if (!frame && live && visible && !document.hidden) frame = requestAnimationFrame(tick);
    }
    // Start early and in the background: the film should be here before the reader is.
    function fetchFilm() {
        const load = () => player.load(wide / screen <= .62 ? 'tall' : wide * Math.min(devicePixelRatio || 1, 2) > 1700 ? 'large' : 'medium');
        if (navigator.connection?.saveData && !visible) return;
        if (document.readyState === 'complete' || visible) load();
        else addEventListener('load', () => setTimeout(load, 300), { once: true });
    }
    function start() {
        live = !reduced.matches;
        story.classList.toggle('live', live);
        if (live) {
            measure();
            request();
            fetchFilm();
            return;
        }
        // Without motion: the finished bridge, and the chapters as a list.
        cancelAnimationFrame(frame);
        frame = 0;
        story.style.height = '';
        film.style.clipPath = '';
        canvas.style.visibility = 'visible';
        clock.textContent = '25:00';
        requestAnimationFrame(() => scene.draw({ minute: 40, time: 0 }));
    }
    new IntersectionObserver(entries => {
        // A fast flick queues several entries. Only the last one is still true.
        visible = entries.at(-1).isIntersecting;
        if (visible) {
            if (live) fetchFilm();
            request();
        } else {
            setDark(story, false);
            head = null;
        }
    }).observe(story);
    let settled = 0;
    addEventListener('resize', () => {
        clearTimeout(settled);
        settled = setTimeout(() => {
            if (live) {
                measure();
                fetchFilm(); // A turned phone needs the other cut.
            } else scene.draw({ minute: 40, time: 0 });
            lastKey = '';
        }, 90);
    });
    document.addEventListener('visibilitychange', request);
    addEventListener('pageshow', request);
    addEventListener('online', () => { if (live) fetchFilm(); });
    reduced.addEventListener('change', start);
    start();
    return {
        get live() { return live; },
        // A link is on its way past. Keep up with it instead of playing everything between.
        pass() { free = true; stillFor = 0; }
    };
}

// The film, drawn frame by frame. Seeking a video while the page scrolls can stall,
// and some phones refuse it. A numbered frame is always there to draw.
// The files are written by scripts/pack-film.py: a header, then still frames ordered
// coarse to fine, so the whole film can be scrubbed soon after it starts to arrive.
function createFilm(canvas, sources, onReady) {
    const ctx = canvas.getContext('2d', { alpha: false });
    let paper = getComputedStyle(canvas.parentElement).backgroundColor, matched = false;
    let frames = [], bitmaps = new Map(), decoding = new Set();
    let film = { stops: [], time: [] }, count = 0;
    let target = 0, heading = 1, pace = 1, painted = -1, key = '', ready = false;
    let wide = 1, high = 1, crop = 1;
    let size = '', run = 0, loading = false, complete = false;

    // One small gray square, to ask whether this browser reads AVIF.
    const AVIF = 'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAAD5bWV0YQAAAAAAAAAvaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAFBpY3R1cmVIYW5kbGVyAAAAAA5waXRtAAAAAAABAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAASEAAAATAAAAKGlpbmYAAAAAAAEAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAAGppcHJwAAAAS2lwY28AAAAUaXNwZQAAAAAAAAAQAAAAEAAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EADAAAAAATY29scm5jbHgAAgACAAIAAAAAF2lwbWEAAAAAAAAAAQABBAECgwQAAAAbbWRhdAoGGAz/2wCAMgkfAAAAWAAAQAU=';
    async function readsAvif() {
        const image = new Image();
        image.src = AVIF;
        try {
            await image.decode();
            return image.width > 0;
        } catch { return false; }
    }
    async function decode(blob) {
        if (window.createImageBitmap) return createImageBitmap(blob);
        const image = new Image();
        image.src = URL.createObjectURL(blob);
        try { await image.decode(); } finally { URL.revokeObjectURL(image.src); }
        return image;
    }
    function held(to) {
        for (let d = 0; d < count; d++) {
            if (frames[to - d]) return to - d;
            if (frames[to + d]) return to + d;
        }
        return -1;
    }
    // Decoders differ by a shade. Take the paper from the film itself, so its edge never shows.
    function matchPaper(picture) {
        const dot = document.createElement('canvas');
        dot.width = dot.height = 1;
        const pen = dot.getContext('2d');
        pen.drawImage(picture, 4, 4, 1, 1, 0, 0, 1, 1);
        paper = `rgb(${[...pen.getImageData(0, 0, 1, 1).data].slice(0, 3).join(' ')})`;
        canvas.parentElement.style.backgroundColor = paper;
        matched = true;
    }
    // The canvas matches the screen, so a frame is only ever scaled once.
    function paint() {
        let best = -1;
        for (const n of bitmaps.keys()) if (best < 0 || Math.abs(n - target) < Math.abs(best - target)) best = n;
        if (best < 0) return;
        const density = Math.min(devicePixelRatio || 1, 3, Math.sqrt(5000000 / (wide * high)));
        const w = Math.round(wide * density), h = Math.round(high * density);
        const next = `${w} ${h} ${crop.toFixed(4)}`;
        if (best === painted && next === key) return;
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }
        if (!matched && best <= film.stops[24]) matchPaper(bitmaps.get(best)); // An object on bare paper
        ctx.fillStyle = paper;
        ctx.fillRect(0, 0, w, h);
        ctx.imageSmoothingQuality = 'high';
        const across = w * crop * (film.view?.[best] ?? 1), down = w * crop * 9 / 16;
        ctx.drawImage(bitmaps.get(best), (w - across) / 2, (h - down) / 2, across, down);
        painted = best;
        key = next;
        if (!ready) onReady();
        ready = true;
    }
    function want(n) {
        if (!frames[n] || bitmaps.has(n) || decoding.has(n) || decoding.size > 3) return;
        const pending = decoding, pictures = bitmaps, blobs = frames;
        pending.add(n);
        decode(blobs[n]).then(picture => {
            if (pictures !== bitmaps) return picture.close?.();
            pictures.set(n, picture);
            while (pictures.size > (picture.width > 2000 ? 12 : 18)) {
                let far = n;
                for (const other of pictures.keys()) if (Math.abs(other - target) > Math.abs(far - target)) far = other;
                pictures.get(far).close?.();
                pictures.delete(far);
            }
        }).catch(() => {
            // A neighbour stands in for a frame that will not decode.
            delete blobs[n];
        }).finally(() => {
            pending.delete(n);
            if (pictures === bitmaps) update();
        });
    }
    function update() {
        if (!count) return;
        paint();
        // The frame on screen first, then the ones the reader is heading for. At speed, skip some.
        want(held(target));
        const stride = Math.max(1, Math.round(pace));
        for (let step = 1; step < 6; step++) want(target + step * stride * heading);
    }
    async function stream(url, mine) {
        const response = await fetch(url);
        if (!response.ok) throw new Error(String(response.status));
        const reader = response.body.getReader();
        let parts = [], waiting = 0, head = null, next = 0;
        const join = () => {
            const all = new Uint8Array(waiting);
            let at = 0;
            for (const part of parts) {
                all.set(part, at);
                at += part.length;
            }
            return all;
        };
        // Returns exactly `size` bytes, or null until they have arrived.
        const take = size => {
            if (waiting < size) return null;
            if (parts[0].length < size) parts = [join()];
            const bytes = parts[0].subarray(0, size);
            parts[0] = parts[0].subarray(size);
            if (!parts[0].length) parts.shift();
            waiting -= size;
            return bytes;
        };
        let headSize = 0;
        for (;;) {
            const { done, value } = await reader.read();
            if (mine !== run) return reader.cancel();
            if (value) { parts.push(value); waiting += value.length; }
            if (!headSize) {
                const bytes = take(4);
                if (bytes) headSize = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true);
            }
            if (headSize && !head) {
                const bytes = take(headSize);
                if (bytes) {
                    head = JSON.parse(new TextDecoder().decode(bytes));
                    if (film.url !== url) {
                        for (const picture of bitmaps.values()) picture.close?.();
                        frames = [];
                        bitmaps = new Map();
                        decoding = new Set();
                        painted = -1;
                    }
                    film = { ...head, url };
                    count = head.count;
                }
            }
            while (head && next < head.order.length) {
                const bytes = take(head.sizes[next]);
                if (!bytes) break;
                frames[head.order[next++]] ??= new Blob([bytes], { type: head.type });
            }
            update();
            if (done) break;
        }
        if (!head || next < head.order.length) throw new Error('The film was cut short');
    }
    return {
        async load(wanted) {
            if (wanted === size && (loading || complete)) return;
            size = wanted;
            const mine = ++run;
            loading = true;
            complete = false;
            const url = await readsAvif() ? sources[size] : sources.fallback;
            for (let attempt = 0; attempt < 4 && !complete && mine === run; attempt++) {
                if (attempt) await new Promise(resolve => setTimeout(resolve, 800 * 2 ** attempt));
                try {
                    await stream(url, mine);
                    if (mine === run) complete = true;
                } catch { /* Keep the frames that arrived and ask again. */ }
            }
            if (mine === run) loading = false;
        },
        get stops() { return film.stops; },
        time: frame => film.time[frame] ?? 0,
        show(frame, w, h, scale) {
            wide = w;
            high = h;
            crop = scale;
            const to = Math.round(frame);
            pace = pace * .8 + Math.abs(to - target) * .2;
            if (to !== target) heading = to > target ? 1 : -1;
            target = to;
            update();
        }
    };
}
