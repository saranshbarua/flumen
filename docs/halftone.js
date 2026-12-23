// Grains leave the banners, spread across the screen, then settle into the hero cloth.
// The cloth and the slowly varying light are rendered at different resolutions.
function createHalftone(intro, hero, reduced) {
    const canvas = hero.querySelector('canvas');
    const ctx = canvas?.getContext('2d');
    if (!ctx || !window.ResizeObserver || !window.IntersectionObserver) return null;
    const stack = intro.querySelector('.stack');
    const mask = document.createElement('canvas');
    const ink = mask.getContext('2d');
    const grain = document.createElement('canvas');
    const screen = grain.getContext('2d');
    const flight = document.createElement('canvas');
    const settled = flight.getContext('2d');
    const cover = document.createElement('canvas');
    const bite = cover.getContext('2d');
    const light = document.createElement('canvas');
    const glow = light.getContext('2d');
    const veil = document.createElement('canvas');
    const fade = veil.getContext('2d');
    if (!ink || !screen || !settled || !bite || !glow || !fade) return null;
    const erosionTime = 1080;
    const firstArrival = 260;
    const developTime = 560;
    // The cloth shares the travelers' squares, and starts while they are still landing.
    const handoff = 820;
    const settleTime = 1560;
    const clamp = x => Math.min(1, Math.max(0, x));
    function smooth(x) {
        x = clamp(x);
        return x * x * (3 - 2 * x);
    }
    let dots, pitch, width, height, maskX, maskY, tiles, covered, pixels, exposure, opacity, arrivals;
    let frame, last = 0, elapsed = 0, visible = true;
    let start, done, beat, position = 0;
    const pointer = { x: 0, y: 0, strength: 0, inside: false };
    let aimX = 0, aimY = 0;
    hero.addEventListener('pointermove', event => {
        if (event.pointerType !== 'mouse' || reduced.matches || intro.open) return;
        aimX = event.clientX;
        aimY = event.clientY;
        if (!pointer.inside && pointer.strength < .01) {
            pointer.x = aimX;
            pointer.y = aimY;
        }
        pointer.inside = true;
    }, { passive: true });
    hero.addEventListener('pointerleave', () => { pointer.inside = false; });

    // The envelope of the flights travels from the stack to the opposite corner.
    function arrival(u, v) {
        return firstArrival + 560 * Math.sqrt(.64 * (1 - u) ** 2 + .36 * v * v);
    }

    function print(context, x, y, size, alpha) {
        context.globalAlpha = alpha;
        context.fillStyle = '#fff';
        context.fillRect(x - size / 2, y - size / 2, size, size);
    }

    function layout() {
        const w = hero.clientWidth, h = hero.clientHeight;
        if (!w || !h) return;
        const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(5000000 / (w * h)));
        const rebuild = width !== w || height !== h || canvas.width !== Math.round(w * ratio);
        width = w;
        height = h;
        if (rebuild) {
            canvas.width = Math.round(width * ratio);
            canvas.height = Math.round(height * ratio);
            canvas.style.height = `${height}px`;
            grain.width = flight.width = canvas.width;
            grain.height = flight.height = canvas.height;
            cover.width = Math.max(1, Math.round(width));
            cover.height = Math.max(1, Math.round(height));
            const scaleX = canvas.width / width, scaleY = canvas.height / height;
            for (const context of [ctx, screen, settled]) context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
            bite.setTransform(cover.width / width, 0, 0, cover.height / height, 0, 0);
            buildScreen();
        }
        measureLight();
        if (rebuild && done && position < settleTime) sample();
        last = 0;
        if (done || !intro.open) paint();
        request();
    }

    // The hero cloth is fully printed. A dense subset of the same dots travels
    // out of the banners first, so the spread and the resting field share one screen.
    function buildScreen() {
        screen.clearRect(0, 0, width, height);
        settled.clearRect(0, 0, width, height);
        // One square size for the phone and the desktop, taken from the shorter side
        // so a tall screen does not pack the field tighter.
        const span = Math.min(width, height);
        pitch = width < 720
            ? Math.max(5, span / 72)
            : Math.max(3.5, Math.min(span / 210, Math.sqrt(width * height / 100000)));
        let seed = 103;
        const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        const cells = Math.ceil((width + pitch) / pitch) * Math.ceil((height + pitch) / pitch);
        const budget = Math.min(Math.round(cells * .82), width < 720 ? 24000 : 64000);
        const fraction = budget / cells;
        const size = pitch * .8;
        dots = [];
        const half = size / 2;
        screen.fillStyle = '#fff';
        for (let row = 0; row * pitch < height + pitch; row++) {
            const y = pitch * (row + .5);
            for (let col = 0; col * pitch < width + pitch; col++) {
                const x = pitch * (col + .5);
                const alpha = .78 + .22 * random();
                screen.globalAlpha = alpha;
                screen.fillRect(x - half, y - half, size, size);
                if (random() < fraction) dots.push({ x, y, size, alpha, arrival: arrival(x / width, y / height) });
            }
        }
    }

    function measureLight() {
        veil.width = light.width = Math.ceil(width / 6);
        veil.height = light.height = Math.ceil(height / 6);
        pixels = glow.createImageData(light.width, light.height);
        opacity = fade.createImageData(light.width, light.height);
        exposure = new Float32Array(light.width * light.height);
        arrivals = new Float32Array(exposure.length);
        const portrait = matchMedia('(max-width: 820px), (max-aspect-ratio: 4/5)').matches;
        const headline = hero.querySelector('h1');
        const copy = hero.querySelector('.hero-copy');
        const upper = headline.offsetTop + headline.offsetHeight;
        const lower = copy.offsetTop;
        const right = copy.offsetLeft + copy.offsetWidth;
        for (let row = 0; row < light.height; row++) {
            const y = (row + .5) * height / light.height;
            for (let col = 0; col < light.width; col++) {
                const x = (col + .5) * width / light.width;
                // On a phone, quiet only the type. The field between the lines stays broad.
                const edge = 42;
                const over = (top, bottom) => smooth((y - top + 6) / edge) * smooth((bottom + 6 - y) / edge);
                const onType = Math.max(
                    over(headline.offsetTop, upper),
                    over(lower, copy.offsetTop + copy.offsetHeight)
                );
                const bay = smooth((x - right + 30) / (width * .36)) * smooth((y - 55) / (height * .19));
                const amount = portrait && lower - upper > 100 ? 1 - .5 * onType : bay;
                exposure[row * light.width + col] = .24 + .76 * amount;
                arrivals[row * light.width + col] = arrival(x / width, y / height);
            }
        }
    }

    // Grain along the moving diagonal breaks up the actual DOM, including text and icons.
    function sample() {
        const rows = [...stack.children]
            .filter(row => Number(getComputedStyle(row).opacity) > .01)
            .map(row => row.getBoundingClientRect())
            .filter(r => r.left < width && r.top < height && r.bottom > 0);
        if (!rows.length) rows.push(stack.getBoundingClientRect());
        maskX = Math.floor(Math.min(...rows.map(r => r.left))) - 4;
        maskY = Math.floor(Math.min(...rows.map(r => r.top))) - 4;
        mask.width = Math.ceil((Math.min(width, Math.max(...rows.map(r => r.right))) - maskX + 4) / pitch);
        mask.height = Math.ceil((Math.min(height, Math.max(...rows.map(r => r.bottom))) - maskY + 4) / pitch);
        let seed = 37;
        const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        tiles = Array.from({ length: 240 }, () => []);
        const sources = [];
        for (let y = 0; y < mask.height; y++) {
            for (let x = 0; x < mask.width; x++) {
                const edge = .55 * x / mask.width + .45 * (1 - y / mask.height);
                const i = Math.floor(239 * (.73 * edge + .27 * random()));
                tiles[i].push(x, y);
                const sx = maskX + (x + .5) * pitch, sy = maskY + (y + .5) * pitch;
                // Weight by visible area, not row count: tucked banners overlap.
                if (rows.some(r => sx >= r.left && sx < r.right && sy >= r.top && sy < r.bottom)) {
                    sources.push({ sx, sy, birth: (i + 1) / tiles.length * erosionTime });
                }
            }
        }
        covered = 0;
        bite.clearRect(0, 0, width, height);
        for (const d of dots) {
            const source = sources[Math.floor(random() * sources.length)];
            d.sx = source?.sx ?? maskX;
            d.sy = source?.sy ?? maskY;
            d.birth = source?.birth ?? 0;
            d.travel = Math.max(340, d.arrival - .4 * d.birth + 100 * random());
            d.gust = (random() - .5) * Math.min(160, width * .24);
        }
    }
    function erode() {
        const next = Math.floor(position / erosionTime * tiles.length);
        if (covered < next) {
            bite.fillStyle = '#000';
            while (covered < next) {
                const cells = tiles[covered++];
                for (let i = 0; i < cells.length; i += 2) {
                    const x = maskX + (cells[i] + .5) * pitch;
                    const y = maskY + (cells[i + 1] + .5) * pitch;
                    bite.fillRect(x - pitch * .5, y - pitch * .5, pitch, pitch);
                }
            }
        }
        ctx.globalCompositeOperation = 'destination-over';
        ctx.drawImage(cover, 0, 0, width, height);
        ctx.globalCompositeOperation = 'source-over';
    }

    function paintLight() {
        const phase = elapsed * Math.PI * 2 / 1000;
        const radius = Math.min(280, width * .22);
        const px = pointer.x, py = pointer.y + window.scrollY;
        const strength = reduced.matches || intro.open ? 0 : pointer.strength;
        const data = pixels.data;
        let i = 0;
        for (let row = 0; row < light.height; row++) {
            const v = (row + .5) / light.height;
            const dy = (v * height - py) / radius;
            for (let col = 0; col < light.width; col++, i++) {
                const u = (col + .5) / light.width;
                const dx = (u * width - px) / radius;
                const influence = strength * smooth(1 - dx * dx - dy * dy);
                // A tall screen gets broader folds, so the light is not pressed into a narrow band.
                const spread = height > width * 1.15 ? Math.min(1, width / height / .7) : 1;
                const bend = 2.8 * Math.sin((5.8 * u - 2 * v) * spread + phase / 25)
                           + 1.7 * Math.cos((5 * v + 3 * u) * spread - phase / 30);
                const wave = .5 + .5 * Math.cos((9 * v + 4 * u) * spread + bend + phase / 35 + .42 * influence);
                // Keep the whole screen in the spread. Quiet the type only as the cloth settles.
                const coverMix = done ? smooth((position - handoff) / (settleTime - handoff)) : 1;
                const shade = exposure[i] * coverMix + (1 - coverMix);
                // Keep dim grains visible while the field is still made of travelers.
                const floor = .045 + (1 - coverMix) * .14;
                const base = (floor + (1 - floor) * wave * wave + .065 * influence) * shade;
                const warmth = done ? 1 - smooth((position - arrivals[i]) / developTime) : 0;
                const value = base + .08 * warmth * (1 - base);
                const highlight = value * value * value;
                data[i * 4] = 5 + 246 * value;
                data[i * 4 + 1] = 23 * value + 80 * highlight;
                data[i * 4 + 2] = 19 * value + 66 * highlight;
                data[i * 4 + 3] = 255;
            }
        }
        glow.putImageData(pixels, 0, 0);
    }

    function paint() {
        paintLight();
        const mixing = done && position < settleTime;
        const mix = mixing ? smooth((position - handoff) / (settleTime - handoff)) : 1;
        if (mixing) {
            for (let i = dots.length - 1; i >= 0; i--) {
                const d = dots[i];
                if (position < d.birth + d.travel) continue;
                print(settled, d.x, d.y, d.size, d.alpha);
                dots[i] = dots[dots.length - 1];
                dots.pop();
            }
        } else if (dots.length) dots.length = 0;
        ctx.clearRect(0, 0, width, height);
        if (mix < 1) {
            ctx.globalAlpha = 1 - mix;
            ctx.drawImage(flight, 0, 0, width, height);
            for (const d of dots) {
                if (position < d.birth) continue;
                const t = smooth((position - d.birth) / d.travel);
                const arc = 4 * t * (1 - t);
                const x = d.sx + (d.x - d.sx) * t + arc * (d.gust - width * .065);
                const y = d.sy + (d.y - d.sy) * t + arc * (d.gust * .6 + height * .05);
                print(ctx, x, y, d.size, d.alpha * (1 - mix));
            }
        }
        if (mix > 0) {
            ctx.globalAlpha = mix;
            ctx.drawImage(grain, 0, 0, width, height);
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-in';
        ctx.drawImage(light, 0, 0, width, height);
        ctx.globalCompositeOperation = 'source-over';
        if (done && position < erosionTime) erode();
    }

    function request() {
        if (!frame && !document.hidden) frame = requestAnimationFrame(tick);
    }
    function tick(now) {
        frame = 0;
        if (!dots) return;
        if (done) {
            if (beat) return;
            if (last && !reduced.matches) elapsed += Math.min(now - last, 80);
            last = now;
            position = reduced.matches ? settleTime : Math.min(settleTime, Math.max(0, now - start));
            stack.style.visibility = position >= erosionTime ? 'hidden' : '';
            paint();
            if (position < settleTime) return request();
            intro.classList.add('assembled');
            const finish = done;
            finish();
            return;
        }
        if (!visible || document.querySelector('dialog[open]')) return;
        if (!last || now - last >= 32 || reduced.matches) {
            const dt = last ? Math.min(now - last, 80) : 0;
            if (!reduced.matches) elapsed += dt;
            const follow = 1 - Math.exp(-dt / 145);
            pointer.x += (aimX - pointer.x) * follow;
            pointer.y += (aimY - pointer.y) * follow;
            pointer.strength += (Number(pointer.inside) - pointer.strength) * follow;
            last = now;
            paint();
        }
        if (!reduced.matches) request();
    }
    const observer = new IntersectionObserver(entries => {
        visible = entries.at(-1).isIntersecting;
        if (visible) request();
    });
    observer.observe(hero);
    let layoutScheduled = false;
    function scheduleLayout() {
        if (layoutScheduled) return;
        layoutScheduled = true;
        const run = () => {
            layoutScheduled = false;
            layout();
        };
        if (intro.open && 'requestIdleCallback' in window) {
            requestIdleCallback(run, { timeout: 600 });
        } else {
            requestAnimationFrame(() => requestAnimationFrame(run));
        }
    }
    const resize = new ResizeObserver(scheduleLayout);
    resize.observe(hero);
    resize.observe(hero.querySelector('.hero-copy'));
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            cancelAnimationFrame(frame);
            frame = 0;
        } else {
            if (done) start = performance.now() - position;
            request();
        }
    });
    document.addEventListener('close', request, true);
    reduced.addEventListener('change', request);
    return {
        dissolve(onSettled) {
            if (done) return;
            // A pending pause alone lets an incoming banner advance one more frame.
            stack.getAnimations({ subtree: true }).forEach(animation => {
                const time = animation.currentTime;
                animation.pause();
                animation.currentTime = time ?? 0;
            });
            if (!dots) layout();
            if (!dots || reduced.matches) return onSettled();
            if (!dots.length) buildScreen();
            pointer.inside = false;
            pointer.strength = 0;
            sample();
            ctx.clearRect(0, 0, width, height);
            intro.insertBefore(canvas, intro.querySelector('#hold'));
            position = 0;
            done = onSettled;
            start = performance.now();
            request();
        },
        reveal() {
            clearTimeout(beat);
            beat = done = null;
            if (!dots) layout();
            if (dots?.length) paint();
            stack.style.visibility = '';
            if (canvas.parentNode !== hero) hero.prepend(canvas);
            tiles = null;
            last = performance.now();
            request();
        }
    };
}
