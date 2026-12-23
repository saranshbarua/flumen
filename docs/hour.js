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
    const LENGTH = 26.36; // The film's running time in seconds.
    const FILM = 3.5, OPEN = .8, BLOCK = 3.1, REST = .25;
    // The circle on the film's last frame, as a share of the frame's height.
    const MARK = { x: 0, y: .4995, r: .309 };
    // On a tall screen the camera leans in on objects and backs off for words.
    const CROP = [[0, 1.9], [8, 1.9], [9, 1.2], [11, 1.2], [12.4, 0], [21.7, 0], [22.2, 1.25], [25.4, 1.25], [26.2, 1.6]];
    let live = false, frame = 0, visible = false, screen = 1, wide = 1;
    let filmAt = 0, second = 0, lastMinute = 0, lastDraw = 0, lastKey = '';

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
        const at = -story.getBoundingClientRect().top / screen;
        const target = clamp(at / FILM);
        filmAt += (target - filmAt) * (Math.abs(target - filmAt) > .2 ? 1 : .24);
        second = filmAt * LENGTH;
        player.show(filmAt);
        // The frame opens like a window until the film is the page.
        const grow = smooth((at + .62) / .72);
        const insetX = lerp(wide > 820 ? wide * .08 : 18, 0, grow), insetY = lerp(screen * .09, 0, grow);
        film.style.clipPath = `inset(${insetY}px ${insetX}px round ${lerp(26, 0, grow)}px)`;
        const crop = cropAt(second);
        reel.style.transform = `translate(-50%, -50%) scale(${crop * lerp(1.12, 1, grow)})`;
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
        const load = () => player.load(wide * Math.min(devicePixelRatio || 1, 2) > 1700 ? 'large' : 'medium');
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
        } else setDark(story, false);
    }).observe(story);
    let settled = 0;
    addEventListener('resize', () => {
        clearTimeout(settled);
        settled = setTimeout(() => {
            if (live) measure();
            else scene.draw({ minute: 40, time: 0 });
            lastKey = '';
        }, 90);
    });
    document.addEventListener('visibilitychange', request);
    addEventListener('pageshow', request);
    addEventListener('online', () => { if (live) fetchFilm(); });
    reduced.addEventListener('change', start);
    start();
    return { get live() { return live; } };
}

// The night between the break and the morning, seen from the water. It stays behind
// the features, the agents, the questions and the maker, and answers what is open:
// the app lights the river, lanterns wait for their turn, a week becomes seven lamps.
function createNight({ reduced }) {
    const root = document.querySelector('.night');
    const canvas = root?.querySelector('#river');
    const ctx = canvas?.getContext('2d');
    const field = document.createElement('canvas');
    const ink = field.getContext('2d');
    const seams = document.createElement('canvas');
    const gap = seams.getContext('2d');
    if (!ctx || !ink || !gap || !window.IntersectionObserver) return;
    const clamp = x => x < 0 ? 0 : x > 1 ? 1 : x;
    const lerp = (a, b, t) => a + (b - a) * t;
    const HORIZON = .85, TONES = 12;
    // The hero's crimson at one end, the break's blue at the other.
    const tones = Array.from({ length: TONES + 1 }, (_, step) => {
        const k = step / TONES, colors = new Uint8Array(256 * 3);
        for (let i = 0; i < 256; i++) {
            const v = i / 255, h = v * v * v;
            colors.set([
                lerp(5 + 246 * v, 5 + 38 * v + 190 * h, k),
                lerp(6 + 23 * v + 80 * h, 7 + 92 * v + 138 * h, k),
                lerp(8 + 19 * v + 66 * h, 11 + 205 * v + 30 * h, k)
            ], i * 3);
        }
        return colors;
    });

    // Seven lamps are always there. Each chapter moves and lights them: [x, light, length, blue].
    const out = x => [x, 0, .2, 0];
    const week = days => days.map((hours, i) => [.535 + i * .066, hours ? .95 : .16, .14 + hours * .86, 0]);
    const CHAPTERS = {
        focus: [out(.05), [.13, .3, .3, 0], out(.3), out(.5), out(.66), out(.8), out(.95)],
        shelf: [out(.05), out(.13), [.56, .9, .3, 0], [.65, .7, .24, 0], [.75, .8, .34, 0], [.84, .6, .2, 0], [.93, .7, .28, 0]],
        breaks: [out(.05), out(.13), out(.4), out(.56), [.7, .34, .8, 1], out(.84), out(.95)],
        reports: week([.45, .8, .3, 1, .62, .12, 0]),
        local: [out(.05), out(.13), out(.4), [.52, .95, .55, 0], out(.7), out(.84), out(.95)],
        flow: [out(.05), out(.13), ['boat', 1, .6, 0], out(.6), out(.7), out(.84), out(.95)],
        history: [.6, .35, 0, .9, 0, .7, 0].map((hours, i) => [.06 + i * .06, hours ? .95 : .16, .14 + hours * .86, 0]),
        proposals: [out(.05), out(.13), [.3, .9, .5, 1], ['gate', 1, .8, 0], out(.6), out(.84), out(.95)],
        rest: [out(.05), out(.2), out(.35), [.5, .3, .3, 0], [.66, .4, .4, 0], [.8, .3, .3, 0], out(.95)]
    };
    const lamps = CHAPTERS.focus.map(([x]) => ({ x, light: 0, length: .2, blue: 0 }));
    const halo = { left: 0, right: 0, top: 0, bottom: 0, light: 0, blue: 0 };

    let width = 0, height = 0, pitch = 0, cols = 0, rows = 0, horizon = 0;
    let data, grain, spark, bridge, narrow = false;
    let visible = false, frame = 0, last = 0, warmth = 0;

    function layout() {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (!w || !h) return false;
        if (w === width && h === height) return true;
        width = w;
        height = h;
        narrow = w <= 820 || w / h < .8;
        const span = Math.min(w, h);
        pitch = w < 720 ? Math.max(4, span / 92) : Math.max(3.5, span / 210, Math.sqrt(w * h / 90000));
        cols = Math.ceil(w / pitch);
        rows = Math.ceil(h / pitch);
        horizon = Math.round(rows * HORIZON);
        const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(5000000 / (w * h)));
        canvas.width = seams.width = Math.round(w * ratio);
        canvas.height = seams.height = Math.round(h * ratio);
        field.width = cols;
        field.height = rows;
        data = ink.createImageData(cols, rows);
        const cell = pitch * ratio, seam = cell * .17;
        gap.fillStyle = '#000';
        for (let c = 0; c <= cols; c++) gap.fillRect(c * cell - seam / 2, 0, seam, seams.height);
        for (let r = 0; r <= rows; r++) gap.fillRect(0, r * cell - seam / 2, seams.width, seam);
        let seed = 211;
        const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        grain = new Float32Array(cols * rows);
        spark = new Float32Array(cols * rows);
        for (let i = 0; i < grain.length; i++) {
            grain[i] = random();
            spark[i] = random() * 6.283;
        }
        // The finished bridge, a long way upstream now.
        bridge = new Float32Array(cols * rows);
        const middle = cols * (narrow ? .5 : .735), half = cols * (narrow ? .2 : .1), tall = rows * (narrow ? .05 : .082);
        const deck = horizon - 3;
        const mark = (x, y, v) => {
            x = Math.round(x);
            y = Math.round(y);
            if (x >= 0 && x < cols && y >= 0 && y < rows) bridge[y * cols + x] = Math.max(bridge[y * cols + x], v);
        };
        for (let x = middle - half * 2; x <= middle + half * 2; x++) {
            const u = Math.abs(x - middle) / half;
            const y = u <= 1 ? deck - tall * (.12 + .88 * u * u) : deck - tall * Math.max(0, 2 - u) ** 1.2;
            mark(x, deck, .8);
            mark(x, y, .8);
            if (Math.round(x - middle) % 4 === 0) for (let s = y; s < deck; s++) mark(x, s, .32);
        }
        for (const side of [-1, 1]) for (let y = deck - tall - 1; y < horizon; y++) {
            mark(middle + side * half, y, 1);
            mark(middle + side * half + 1, y, 1);
        }
        return true;
    }

    // What the reader is looking at decides what the river does.
    function read() {
        const line = innerHeight * .5;
        const section = [...root.querySelectorAll(':scope > section')].findLast(item => item.getBoundingClientRect().top < line);
        const inside = root.getBoundingClientRect();
        const through = clamp((line - inside.top) / inside.height);
        let chapter = 'rest', stage = null, fill = 0;
        if (!section || section.id === 'features') {
            chapter = root.querySelector('.stage-viewport').dataset.tone || 'focus';
            stage = root.querySelector('.stage-slide.is-active > img');
        } else if (section.id === 'agents') {
            const tab = section.querySelector('.agent-case.is-active');
            chapter = tab.dataset.agentCase;
            fill = Number(tab.style.getPropertyValue('--fill')) || 0;
            stage = section.querySelector('.agent-stage');
        }
        return { chapter, stage, fill, through };
    }

    function draw(time, ease) {
        if (!layout()) return;
        const t = time / 1000;
        const { chapter, stage, fill, through } = read();
        const boat = lerp(.02, .4, fill);
        CHAPTERS[chapter].forEach(([x, light, length, blue], i) => {
            const lamp = lamps[i];
            const at = x === 'boat' ? boat : x === 'gate' ? .43 : x;
            // A lamp that is out can move unseen. A lit one drifts.
            lamp.x = lamp.light < .03 ? at : lerp(lamp.x, at, ease * .8);
            const pulse = x === 'gate' ? .72 + .28 * Math.sin(t * 2.6) : 1;
            lamp.light = lerp(lamp.light, light * pulse, ease);
            lamp.length = lerp(lamp.length, length, ease);
            lamp.blue = lerp(lamp.blue, blue, ease);
        });
        warmth = lerp(warmth, clamp((through - .62) / .38), ease);
        const box = stage?.getBoundingClientRect();
        const on = box && box.bottom > 0 && box.top < height;
        const breath = chapter === 'breaks' ? .72 + .28 * Math.sin(t * .97) : 1;
        halo.light = lerp(halo.light, on ? (chapter in { flow: 1, history: 1, proposals: 1 } ? .3 : .62) * breath : 0, ease);
        halo.blue = lerp(halo.blue, chapter === 'breaks' ? 1 : 0, ease);
        if (on) {
            // The screenshots carry a clear margin of their own.
            const margin = stage.localName === 'img' ? box.width * .03 : 0;
            halo.left = (box.left + margin) / pitch;
            halo.right = (box.right - margin) / pitch;
            halo.top = (box.top + margin) / pitch;
            halo.bottom = (box.bottom - margin) / pitch;
        }
        const haloX = (halo.left + halo.right) / 2, haloHalf = (halo.right - halo.left) / 2;
        const reach = Math.min(rows, cols) * .16;
        // On a narrow screen words pass over the water, so it stays quieter there.
        const calm = narrow ? .42 : 1;
        const pixels = data.data, flow = t * .8, deepest = rows - horizon;
        const night = 1 - warmth;
        for (let r = 0, i = 0; r < rows; r++) {
            const shore = r >= horizon;
            const near = clamp((r - horizon) / deepest);
            const ripple = 1.55 / (.16 + near);
            const sky = r / horizon;
            const low = sky ** 7;
            for (let c = 0; c < cols; c++, i++) {
                const n = grain[i], p = i * 4;
                let v, hue;
                if (!shore) {
                    const cold = night * (.035 + .1 * low), dawn = warmth * (.05 * sky + .5 * low * (1 - .5 * Math.abs(c / cols - .5)));
                    v = cold + dawn;
                    hue = cold;
                    if (halo.light > .01) {
                        const dx = Math.max(halo.left - c, 0, c - halo.right), dy = Math.max(halo.top - r, 0, r - halo.bottom);
                        const d = Math.sqrt(dx * dx + dy * dy) / reach;
                        if (d < 3) {
                            const glow = halo.light * Math.exp(-d * 1.5) * (.9 + .1 * Math.sin(r * .16 - t * .7 + c * .03)) * (1 - d / 3);
                            v += glow;
                            hue += glow * halo.blue;
                        }
                    }
                    if (n > .9976 && sky < .9) {
                        const star = night * (.24 + .3 * (.5 + .5 * Math.sin(t * (1 + n * 3) + spark[i])));
                        v += star;
                        hue += star;
                    }
                    if (bridge[i]) {
                        const steel = bridge[i] * (.34 + .1 * warmth);
                        if (steel > v) {
                            v = steel;
                            hue = steel * night;
                        }
                    }
                    for (const lamp of lamps) {
                        if (lamp.light < .03 || r < horizon - 7) continue;
                        const dx = c - lamp.x * cols, dy = r - (horizon - 2 + Math.sin(t * .9 + lamp.x * 40) * .5);
                        const d = dx * dx + dy * dy;
                        const light = lamp.light * (d < 1.7 ? 1 : .5 / (1 + d * .3)) * (narrow ? .7 : 1);
                        v += light;
                        hue += light * lamp.blue;
                    }
                } else {
                    const wash = .5 + .5 * Math.sin(r * ripple * .5 + Math.sin(c * .052 + flow * .7) * 1.9 + Math.sin(c * .021 - flow * .5 + r * .1) * 2.4 - flow * 1.6);
                    const wet = wash * wash;
                    const cold = night * (.035 + .13 * wet) * (1 - .5 * near), dawn = warmth * (.05 + .36 * wet) * (1 - .6 * near);
                    v = cold + dawn;
                    hue = cold;
                    if (halo.light > .01) {
                        const u = Math.abs(c - haloX) / (haloHalf * (.8 + near * .7));
                        const light = halo.light * calm * clamp(1.2 - u) * wet * (1.1 - .6 * near);
                        v += light;
                        hue += light * halo.blue;
                    }
                    for (const lamp of lamps) {
                        if (lamp.light < .03 || near > lamp.length) continue;
                        const sway = Math.sin(r * .9 + flow * 2.2 + lamp.x * 30) * (.4 + near * 1.6);
                        const u = Math.abs(c - lamp.x * cols + sway) / (1.3 + near * 3.2);
                        if (u > 1.2) continue;
                        const light = lamp.light * calm * (1.2 - u) * (.3 + .7 * wet) * (1 - .55 * near / lamp.length);
                        v += light;
                        hue += light * lamp.blue;
                    }
                }
                const colors = tones[Math.round(TONES * clamp(hue / v))];
                const k = Math.min(255, v * 255 | 0) * 3;
                pixels[p] = colors[k];
                pixels[p + 1] = colors[k + 1];
                pixels[p + 2] = colors[k + 2];
                pixels[p + 3] = 255;
            }
        }
        ink.putImageData(data, 0, 0);
        ctx.imageSmoothingEnabled = false;
        const scale = canvas.width / width * pitch;
        ctx.drawImage(field, 0, 0, cols * scale, rows * scale);
        ctx.drawImage(seams, 0, 0);
    }
    function tick(now) {
        frame = 0;
        if (!visible || document.hidden) return;
        if (reduced.matches) {
            draw(0, 1);
            return;
        }
        if (now - last >= 32) {
            // The same pace on a slow machine as on a fast one.
            draw(now, 1 - Math.exp(-Math.min(200, now - last) / 260));
            last = now;
        }
        request();
    }
    function request() {
        if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick);
    }
    new IntersectionObserver(entries => {
        visible = entries.at(-1).isIntersecting;
        request();
    }).observe(root);
    // Without motion the river is a still picture, redrawn only when the page has moved.
    addEventListener('scroll', request, { passive: true });
    addEventListener('resize', request);
    document.addEventListener('visibilitychange', request);
    reduced.addEventListener('change', request);
}

// The film, drawn frame by frame. Seeking a video while the page scrolls can stall,
// and some phones refuse it. A numbered frame is always there to draw.
// The files are written by scripts/pack-film.py: a header, then still frames ordered
// coarse to fine, so the whole film can be scrubbed soon after it starts to arrive.
function createFilm(canvas, sources, onReady) {
    const ctx = canvas.getContext('2d', { alpha: false });
    const frames = [], bitmaps = new Map(), decoding = new Set();
    let rest = [], asked = 0, movedAt = 0;
    let count = 0, target = 0, heading = 1, painted = -1, loading = false, complete = false;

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
    function nearest(list, to) {
        let best = -1;
        for (const n of list) if (best < 0 || Math.abs(n - to) < Math.abs(best - to)) best = n;
        return best;
    }
    function held(to) {
        for (let d = 0; d < count; d++) {
            if (frames[to - d]) return to - d;
            if (frames[to + d]) return to + d;
        }
        return -1;
    }
    function paint() {
        const best = nearest(bitmaps.keys(), target);
        if (best < 0 || best === painted) return;
        const picture = bitmaps.get(best);
        if (canvas.width !== picture.width) {
            canvas.width = picture.width;
            canvas.height = picture.height;
        }
        ctx.drawImage(picture, 0, 0);
        if (painted < 0) onReady();
        painted = best;
    }
    function want(n) {
        if (n < 0 || bitmaps.has(n) || decoding.has(n) || decoding.size > 3) return;
        decoding.add(n);
        decode(frames[n]).then(picture => {
            bitmaps.set(n, picture);
            while (bitmaps.size > (picture.width > 2000 ? 12 : 18)) {
                let far = n;
                for (const key of bitmaps.keys()) if (Math.abs(key - target) > Math.abs(far - target)) far = key;
                bitmaps.get(far).close?.();
                bitmaps.delete(far);
            }
        }).catch(() => {
            // A neighbour stands in for a frame that will not decode.
            delete frames[n];
        }).finally(() => {
            decoding.delete(n);
            update();
        });
    }
    function update() {
        if (!count) return;
        paint();
        // The frame on screen first, then the ones the reader is heading for.
        want(held(target));
        for (let step = 1; step < 5; step++) {
            const next = target + step * heading;
            if (frames[next]) want(next);
        }
    }
    async function stream(url) {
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
            if (value) { parts.push(value); waiting += value.length; }
            if (!headSize) {
                const bytes = take(4);
                if (bytes) headSize = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true);
            }
            if (headSize && !head) {
                const bytes = take(headSize);
                if (bytes) {
                    head = JSON.parse(new TextDecoder().decode(bytes));
                    count = head.count;
                    rest = head.rest;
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
        async load(size) {
            if (loading || complete) return;
            loading = true;
            const url = await readsAvif() ? sources[size] : sources.fallback;
            for (let attempt = 0; attempt < 4 && !complete; attempt++) {
                if (attempt) await new Promise(resolve => setTimeout(resolve, 800 * 2 ** attempt));
                try {
                    await stream(url);
                    complete = true;
                } catch { /* Keep the frames that arrived and ask again. */ }
            }
            loading = false;
        },
        show(share) {
            if (!count) return;
            const now = performance.now();
            const at = Math.round(share * (count - 1));
            if (at !== asked) {
                asked = at;
                movedAt = now;
            }
            // Come to rest on a whole object, never on two halfway through a fade.
            const calm = now - movedAt > 110 ? nearest(rest, at) : -1;
            const to = calm >= 0 && Math.abs(calm - at) < 4 ? calm : at;
            if (to !== target) heading = to > target ? 1 : -1;
            target = to;
            update();
        }
    };
}
