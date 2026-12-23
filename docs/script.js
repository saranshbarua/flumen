(() => {
    'use strict';
    const $ = selector => document.querySelector(selector);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const intro = $('#prelude');
    // A word cut into letters loses its kerning. Give every letter the exact width it
    // has in the whole word, so split text is set the same as plain text.
    const split = new Set();
    function fitLetters() {
        const jobs = [];
        for (const group of split) {
            if (!group.isConnected) {
                split.delete(group);
                continue;
            }
            const letters = [...group.children];
            const probe = document.createElement('span');
            probe.className = 'letter-probe';
            probe.textContent = letters.map(letter => letter.dataset.glyph ?? letter.textContent).join('');
            jobs.push({ group, letters, probe });
        }
        for (const { group, probe } of jobs) group.append(probe);
        for (const job of jobs) {
            const text = job.probe.firstChild, range = document.createRange();
            job.size = parseFloat(getComputedStyle(job.probe).fontSize);
            let at = 0;
            job.widths = job.letters.map(letter => {
                const length = (letter.dataset.glyph ?? letter.textContent).length;
                range.setStart(text, at);
                range.setEnd(text, at += length);
                return range.getBoundingClientRect();
            }).map((box, index, all) => (all[index + 1]?.left ?? box.right) - box.left);
        }
        for (const { group, letters, probe, widths, size } of jobs) {
            probe.remove();
            if (!widths.some(Boolean)) continue; // Hidden for now. Resizing tries again.
            letters.forEach((letter, index) => { letter.style.width = `${(widths[index] / size).toFixed(4)}em`; });
            split.delete(group);
        }
    }
    document.fonts?.ready.then(fitLetters);
    addEventListener('resize', () => { if (split.size) fitLetters(); });

    // Letters rise through a mask. The headline stays one name for assistive tech.
    if (!reduced.matches) {
        const headline = $('#headline');
        headline?.setAttribute('aria-label', headline.textContent.replace(/\s+/g, ' ').trim());
        headline?.querySelectorAll('span').forEach(line => {
            const words = line.textContent.trim().split(' ');
            line.replaceChildren();
            line.classList.add('line');
            let index = 0;
            words.forEach((word, position) => {
                if (position) line.append(document.createTextNode(' '));
                const group = document.createElement('span');
                group.className = 'word';
                [...word].forEach(glyph => {
                    const char = document.createElement('span');
                    char.className = 'char';
                    char.setAttribute('aria-hidden', 'true');
                    char.style.setProperty('--i', index++);
                    char.textContent = glyph;
                    group.append(char);
                });
                line.append(group);
                split.add(group);
            });
        });
        // The same masked roll as a word, played one letter at a time.
        // Short labels use the headline's 26ms step. Longer ones tighten so the last letter still starts within 160ms.
        if (matchMedia('(hover: hover)').matches) {
            document.querySelectorAll('nav a, .revisit, .social a, .link').forEach(el => {
                const textNode = [...el.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
                if (!textNode) return;
                const label = textNode.textContent.trim();
                const glyphs = [...label];
                const step = glyphs.length > 1 ? Math.min(26, 160 / (glyphs.length - 1)) : 0;
                const slots = document.createElement('span');
                slots.className = 'slots';
                slots.style.setProperty('--step', step);
                slots.setAttribute('aria-hidden', 'true');
                glyphs.forEach((glyph, index) => {
                    const slot = document.createElement('span');
                    slot.className = 'slot';
                    slot.dataset.glyph = glyph === ' ' ? '\u00a0' : glyph;
                    slot.style.setProperty('--i', index);
                    const text = glyph === ' ' ? '\u00a0' : glyph;
                    const rest = document.createElement('span');
                    const incoming = document.createElement('span');
                    rest.textContent = text;
                    incoming.textContent = text;
                    slot.append(rest, incoming);
                    slots.append(slot);
                });
                if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', label);
                split.add(slots);
                el.replaceChild(slots, textNode);
            });
        }
    }
    const cinema = $('#cinema');
    const install = $('#download-modal');
    const stillness = $('#stillness');
    const track = (name, params = {}) => window.gtag?.('event', name, { transport_type: 'beacon', ...params });
    // Keep touch and keyboard scrolling native. Don't intercept wheel events in dialogs.
    let scroll;
    function setMotion() {
        scroll?.destroy();
        scroll = !reduced.matches && window.Lenis ? new Lenis({
            autoRaf: true, lerp: .115,
            prevent: node => node instanceof HTMLDialogElement
        }) : null;
    }
    setMotion();
    reduced.addEventListener('change', setMotion);
    document.querySelectorAll('a[href^="#"]').forEach(link => {
        link.addEventListener('click', event => {
            if (!scroll || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            const target = $(link.hash);
            if (location.hash !== link.hash) history.pushState(null, '', link.hash);
            scroll.scrollTo(target, { onComplete() {
                target.tabIndex = -1;
                target.focus({ preventScroll: true });
            } });
        });
    });

    // Only animate content approaching from below. Direct links and focus remain usable.
    if ('IntersectionObserver' in window && !reduced.matches) {
        const reveal = new IntersectionObserver(entries => {
            for (const { target, isIntersecting } of entries) {
                if (!isIntersecting) continue;
                target.classList.remove('waiting');
                reveal.unobserve(target);
            }
        }, { rootMargin: '0px 0px -10% 0px', threshold: 0.01 });

        const splitProseLines = node => {
            const raw = node.dataset.rawText ?? node.textContent.replace(/\s+/g, ' ').trim();
            node.dataset.rawText = raw;
            const words = raw.split(' ');
            const spans = words.map(word => {
                const span = document.createElement('span');
                span.textContent = word;
                return span;
            });
            node.replaceChildren(...spans.flatMap((span, i) => (i ? [document.createTextNode(' '), span] : [span])));
            const groups = [];
            let currentTop = null;
            for (const span of spans) {
                const top = span.offsetTop;
                if (currentTop === null || Math.abs(top - currentTop) > 2) {
                    groups.push([span.textContent]);
                    currentTop = top;
                } else {
                    groups[groups.length - 1].push(span.textContent);
                }
            }
            node.replaceChildren(...groups.map((lineWords, index) => {
                const line = document.createElement('span');
                line.className = 'prose-line';
                line.style.setProperty('--line', index);
                const inner = document.createElement('span');
                inner.className = 'prose-line-inner';
                inner.textContent = lineWords.join(' ');
                line.append(inner);
                return line;
            }));
        };

        const titleNodes = new Set(document.querySelectorAll('#philosophy > h2, .features-lead > h2, #agents-heading, #still-question, #faq > h2, .byline > h2, .closing > h2'));
        const proseNodes = new Set(document.querySelectorAll('#philosophy .philosophy-copy p, .agents-lead, .maker blockquote p'));
        const metaNodes = new Set(document.querySelectorAll('.still .breath, .still .link, .byline > .social, .maker .support, .closing-actions'));
        const trackedProse = [];

        // Batch all geometry reads before mutating the DOM to prevent layout thrashing.
        const candidates = [...document.querySelectorAll('#philosophy > h2, #philosophy .philosophy-copy p, .features-lead > h2, .bezel-stage, .instruments details, #agents-heading, .agents-lead, .agent-case, .bezel-agent, #still-question, .still .breath, .still .link, #faq > h2, #faq details, .byline > h2, .byline > .social, .maker blockquote p, .maker .support, .closing > h2, .closing-actions')];
        const initReveals = () => {
            const belowFold = candidates.filter(node => node.getBoundingClientRect().top >= innerHeight);

            belowFold.forEach(node => {
                if (titleNodes.has(node)) {
                    const lines = node.innerHTML.split(/<br\s*\/?>/i).map(s => s.trim()).filter(Boolean);
                    const parsedLines = lines.map(html => {
                        const tmp = document.createElement('span');
                        tmp.innerHTML = html;
                        return tmp.textContent.trim();
                    });
                    node.setAttribute('aria-label', parsedLines.join(' '));
                    const fragments = [];
                    parsedLines.forEach((text, lineIndex) => {
                        if (lineIndex) fragments.push(document.createElement('br'), document.createTextNode(' '));
                        const lineChars = text.replace(/\s+/g, '').length;
                        const lineStep = lineChars > 1 ? Math.min(24, 240 / (lineChars - 1)) : 0;
                        const lineStart = lineIndex * 130;
                        let idx = 0;
                        text.split(/\s+/).forEach((word, wordIndex) => {
                            if (wordIndex) fragments.push(document.createTextNode(' '));
                            const group = document.createElement('span');
                            group.className = 'reveal-word';
                            [...word].forEach(glyph => {
                                const char = document.createElement('span');
                                char.className = 'reveal-char';
                                char.setAttribute('aria-hidden', 'true');
                                char.style.setProperty('--char-delay', `${Math.round(lineStart + idx++ * lineStep)}ms`);
                                char.textContent = glyph;
                                group.append(char);
                            });
                            fragments.push(group);
                            split.add(group);
                        });
                    });
                    node.replaceChildren(...fragments);
                    node.classList.add('reveal-masked', 'waiting');
                } else if (proseNodes.has(node)) {
                    node.classList.add('reveal-prose', 'waiting');
                    trackedProse.push(node);
                } else if (metaNodes.has(node)) {
                    node.classList.add('reveal-meta', 'waiting');
                } else {
                    node.classList.add('reveal', 'waiting');
                }
                reveal.observe(node);
            });

            if (document.fonts?.status !== 'loading') fitLetters();
            if (trackedProse.length) {
                requestAnimationFrame(() => {
                    for (const node of trackedProse) {
                        if (node.classList.contains('waiting')) splitProseLines(node);
                    }
                });
            }
        };
        if ('requestIdleCallback' in window) requestIdleCallback(initReveals, { timeout: 300 });
        else requestAnimationFrame(initReveals);

        let lastWidth = innerWidth;
        let resizeTimer;
        addEventListener('resize', () => {
            if (innerWidth === lastWidth) return;
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => {
                lastWidth = innerWidth;
                for (const node of trackedProse) {
                    if (node.classList.contains('waiting')) {
                        splitProseLines(node);
                    } else if (node.classList.contains('reveal-prose') && node.dataset.rawText) {
                        node.textContent = node.dataset.rawText;
                        node.classList.remove('reveal-prose');
                    }
                }
            }, 140);
        });

        document.fonts?.ready.then(() => {
            for (const node of trackedProse) {
                if (node.classList.contains('waiting')) splitProseLines(node);
            }
        });
    }

    // Original, short sounds. No samples, background loop or audio before a gesture.
    let audio, voice, enabled = true;
    try { enabled = localStorage.getItem('flumen.sound') !== 'off'; } catch { /* Optional. */ }
    const switches = document.querySelectorAll('[data-sound]');
    function quiet() {
        if (voice) voice.gain.setTargetAtTime(0, audio.currentTime, .015);
    }
    function prepareAudio(name) {
        if (!enabled || !window.AudioContext || document.hidden) return;
        if ((name === 'message' || name === 'bell') && audio?.state !== 'running') return;
        try { audio ??= new AudioContext(); } catch { return; }
        if (audio.state === 'suspended' && name !== 'message') audio.resume().catch(() => {});
        return true;
    }
    function cue(name) {
        if (!prepareAudio(name)) return;
        quiet();
        const now = audio.currentTime;
        voice = audio.createGain();
        voice.connect(audio.destination);
        function note(hz, gain, attack, decay, delay = 0) {
            const tone = audio.createOscillator();
            const envelope = audio.createGain();
            const start = now + delay;
            tone.frequency.value = hz;
            envelope.gain.setValueAtTime(0, start);
            envelope.gain.linearRampToValueAtTime(gain, start + attack);
            envelope.gain.exponentialRampToValueAtTime(.00001, start + attack + decay);
            tone.connect(envelope).connect(voice);
            tone.start(start);
            tone.stop(start + attack + decay);
        }
        if (name === 'bell') {
            // One struck bowl: a fundamental, two slightly sharp partials, a long tail.
            note(392, .06, .004, 2.6);
            note(787, .026, .004, 1.7);
            note(1181, .012, .003, .9);
        } else if (name === 'open') {
            // A soft fifth opens into air, resolving just as the light fills the screen.
            note(196, .038, .32, .93);
            note(293.66, .033, .49, .79);
            note(587.33, .012, .32, .56, .34);
            const breath = audio.createBufferSource();
            const length = Math.floor(audio.sampleRate * 1.2);
            breath.buffer = audio.createBuffer(1, length, audio.sampleRate);
            const samples = breath.buffer.getChannelData(0);
            for (let i = 0; i < length; i++) {
                samples[i] = (Math.random() - .5) * .14 * Math.sin(Math.PI * i / length) ** 3;
            }
            const filter = audio.createBiquadFilter();
            filter.frequency.setValueAtTime(240, now);
            filter.frequency.exponentialRampToValueAtTime(2900, now + .96);
            breath.connect(filter).connect(voice);
            breath.start();
        } else if (name === 'message') {
            note(587.33, .036, .006, .19);
            note(880, .027, .009, .28, .066);
        } else {
            note(392, .042, .002, .068);
            note(1176, .011, .001, .045);
        }
    }
    function updateSwitches() {
        for (const control of switches) {
            control.hidden = !window.AudioContext;
            control.setAttribute('aria-pressed', enabled);
            control.querySelector('span').textContent = enabled ? 'on' : 'off';
        }
    }
    updateSwitches();
    for (const control of switches) control.addEventListener('click', () => {
        enabled = !enabled;
        try { localStorage.setItem('flumen.sound', enabled ? 'on' : 'off'); } catch { /* Optional. */ }
        updateSwitches();
        if (!enabled) quiet();
    });

    // Carry campaigns all the way to the ZIP without overwriting the badge's own UTMs.
    const campaign = [...new URLSearchParams(location.search)].filter(([key]) => /^utm_/i.test(key));
    for (const link of document.querySelectorAll('a[href^="https:"]')) {
        if (campaign.length && !link.classList.contains('hunt')) {
            const url = new URL(link.href);
            for (const [key, value] of campaign) url.searchParams.append(key, value);
            link.href = url.href;
        }
        if (link.dataset.event) link.addEventListener('click', () => track(link.dataset.event));
    }
    function show(dialog) {
        scroll?.stop();
        dialog.showModal();
        dialog.scrollTop = 0;
        dialog.addEventListener('close', () => scroll?.start(), { once: true });
    }
    for (const button of document.querySelectorAll('[data-close]')) {
        button.addEventListener('click', () => button.closest('dialog').close());
    }
    // Flumen is a Mac app. On a phone or tablet, hand the link over instead of a ZIP.
    const handheld = matchMedia('(hover: none) and (pointer: coarse)').matches;
    if (handheld) {
        document.documentElement.classList.add('handheld');
        for (const link of document.querySelectorAll('[data-download]')) {
            const label = [...link.childNodes].findLast(node => node.nodeType === 3 && node.textContent.trim())
                || link.querySelector('.still-label');
            const text = link.dataset.download === 'header' ? 'Send to Mac' : 'Send to my Mac';
            if (label) label.textContent = ` ${text} `;
            link.setAttribute('aria-label', text);
        }
    }
    const toast = $('.toast');
    let toastTimer;
    function say(text) {
        clearTimeout(toastTimer);
        toast.textContent = text;
        toast.classList.add('show');
        toastTimer = setTimeout(() => toast.classList.remove('show'), 4200);
    }
    async function sendToMac() {
        const url = 'https://useflumen.com/';
        if (navigator.share) {
            try {
                await navigator.share({ title: 'Flumen, a focus timer for Mac', url });
                return;
            } catch (error) {
                if (error.name === 'AbortError') return;
            }
        }
        try {
            await navigator.clipboard.writeText(url);
            say('Link copied. Paste it somewhere your Mac can see.');
        } catch { say('Open useflumen.com on your Mac.'); }
    }
    let downloadSource = 'unknown';
    for (const link of document.querySelectorAll('[data-download]')) {
        link.addEventListener('click', event => {
            const placement = /^(header|hero|guide|closing)$/.test(link.dataset.download)
                ? link.dataset.download
                : 'other';
            if (handheld) {
                event.preventDefault();
                track('send_to_mac_clicked', { placement });
                if (stillness.open) stillness.close();
                sendToMac();
                return;
            }
            downloadSource = placement;
            track(`download_${placement}_clicked`, { placement });
            if (!install.showModal) {
                track(`download_${placement}_confirmed`, { placement });
                return;
            }
            event.preventDefault();
            show(install);
        });
    }
    $('#modal-download-btn').addEventListener('click', () => {
        track(`download_${downloadSource}_confirmed`, { placement: downloadSource });
        install.close();
    });
    install.addEventListener('click', event => {
        if (event.target !== install) return;
        const rect = install.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right ||
            event.clientY < rect.top || event.clientY > rect.bottom) install.close();
    });

    // The canvas moves from the notification stack to the hero before the copy enters.
    const stack = $('.stack');
    const hold = $('#hold');
    const field = window.createHalftone?.(intro, $('.hero'), reduced);
    const messages = [
        ['messages', 'Alex', 'Quick question?'],
        ['mail', 'Mail', 'Re: Re: Following up'],
        ['calendar', 'Calendar', 'Sync in 5m'],
        ['messages', 'Sam', 'Got a minute?'],
        ['screen', 'Screen Time', 'Your screen time is up 23% this week'],
        ['messages', 'Alex', '14 unread messages'],
        ['mail', 'Mail', 'Just checking in on my check-in'],
        ['messages', 'Sam', 'Did you see my last message?'],
        ['calendar', 'Calendar', 'Starting now: Pre-sync sync'],
        ['messages', 'Alex', 'Can we hop on a call?'],
        ['news', 'News', '7 things you need to read right now'],
        ['mail', 'Mail', '26 new messages']
    ];
    const ring = hold.querySelector('circle.progress');
    const holdDuration = 1000;
    const maxRows = 7;
    const layers = 2;
    const lip = 6;
    let cursor, feed, input, started, frame, leaving;
    function arrange(animate = false) {
        // Commit the incoming row one step above the first, so both move together.
        stack.classList.toggle('instant', animate !== true);
        const { top, left, height } = stack.getBoundingClientRect();
        const prompt = hold.getBoundingClientRect();
        const limit = left < prompt.right + 24 ? prompt.top : $('.skip').getBoundingClientRect().top;
        const visible = Math.max(0, Math.min(maxRows, Math.floor((limit - top - layers * lip - 8) / height)));
        const rows = [...stack.children].reverse();
        rows.forEach((row, age) => {
            const depth = Math.max(0, age - visible + 1);
            row.hidden = !visible || depth > layers;
            row.classList.toggle('tucked', depth > 0);
            row.classList.toggle('in', visible > 0 && depth <= layers);
            const y = Math.min(age, visible - 1) * height + depth * lip;
            const squeeze = 1 - depth * .05;
            row.style.transform = `translateY(${y}px) scaleX(${squeeze})`;
            const icon = row.querySelector('svg');
            if (icon) icon.style.transform = squeeze === 1 ? '' : `scaleX(${1 / squeeze})`;
            row.querySelector('small').textContent = age ? `${Math.ceil(age / 2)}m ago` : 'now';
        });
    }
    function noticeIcon(name) {
        const symbol = document.getElementById(name);
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 40 40');
        svg.setAttribute('aria-hidden', 'true');
        const stamp = `${name}${cursor}`;
        // A copied icon keeps its own gradient ids. Shared ids inside a blurred card
        // paint blank or stretched on mobile Safari.
        svg.innerHTML = symbol.innerHTML
            .replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${id}-${stamp})`)
            .replace(/\sid="([^"]+)"/g, (_, id) => ` id="${id}-${stamp}"`);
        return svg;
    }
    function push() {
        const [icon, title, message] = messages[cursor++ % messages.length];
        const row = document.createElement('div');
        row.className = 'notice';
        const copy = document.createElement('div');
        copy.innerHTML = `<b>${title}<small></small></b>${message}`;
        row.append(noticeIcon(icon), copy);
        stack.append(row);
        if (stack.children.length > maxRows + layers) stack.firstElementChild.remove();
        return row;
    }
    function next() {
        if (input == null && !leaving && !document.hidden && !reduced.matches) {
            const row = push();
            // Commit the initial offset/opacity before transitioning smoothly into place.
            row.getBoundingClientRect();
            arrange(true);
            cue('message');
        }
        feed = setTimeout(next, Math.max(1950, 3100 - cursor * 90));
    }
    function prelude() {
        cursor = 0;
        leaving = false;
        hold.classList.remove('keyboard');
        show(intro);
        for (let i = 0; i < (reduced.matches ? maxRows : 4); i++) push();
        arrange();
        addEventListener('resize', arrange);
        feed = setTimeout(next, 1300);
    }
    async function finish(skipped) {
        if (leaving) return;
        leaving = true;
        cancelAnimationFrame(frame);
        input = null;
        clearTimeout(feed);
        removeEventListener('resize', arrange);
        try { sessionStorage.setItem('flumen.intro', 'seen'); } catch { /* Optional. */ }
        track(skipped ? 'prelude_skipped' : 'prelude_completed');
        function enter() {
            intro.close();
            intro.classList.remove('holding', 'fading', 'assembled');
            ring.style.strokeDashoffset = 1;
            stack.replaceChildren();
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        }
        if (skipped) {
            quiet();
            field?.reveal();
            if (reduced.matches || !intro.animate) return enter();
            intro.animate([{ opacity: 1 }, { opacity: 0 }], {
                duration: 340, easing: 'cubic-bezier(.25,.65,.25,1)'
            }).onfinish = enter;
            return;
        }

        ring.style.strokeDashoffset = 0;
        // Give the complete circle a painted frame before fading the controls.
        await new Promise(resolve => requestAnimationFrame(resolve));
        intro.classList.add('fading');
        if (!reduced.matches) {
            const fade = hold.getAnimations?.().find(animation => animation.transitionProperty === 'opacity');
            if (fade) await Promise.allSettled([fade.finished]);
            else await new Promise(resolve => setTimeout(resolve, 420));
        }
        cue('open');
        function reveal() {
            field?.reveal();
            enter();
        }
        if (reduced.matches || !field?.dissolve) return reveal();
        field.dissolve(reveal);
    }
    function progress() {
        const elapsed = performance.now() - started;
        if (elapsed >= holdDuration) return finish(false);
        ring.style.strokeDashoffset = 1 - elapsed / holdDuration;
        frame = requestAnimationFrame(progress);
    }
    function begin(source) {
        if (input != null || leaving) return;
        ring.getAnimations().forEach(animation => animation.cancel());
        input = source;
        started = performance.now();
        intro.classList.add('holding');
        frame = requestAnimationFrame(progress);
        prepareAudio('open');
    }
    function release(source) {
        if (input !== source) return;
        if (performance.now() - started >= holdDuration) finish(false);
        else cancel();
    }
    function cancel() {
        if (input == null) return;
        cancelAnimationFrame(frame);
        input = null;
        const from = Number(ring.style.strokeDashoffset);
        if (!reduced.matches && from < 1) {
            ring.animate([{ strokeDashoffset: from }, { strokeDashoffset: 1 }], {
                duration: 220, easing: 'cubic-bezier(.23,.77,.21,1)', fill: 'forwards'
            }).onfinish = () => { ring.style.strokeDashoffset = 1; };
        } else ring.style.strokeDashoffset = 1;
        intro.classList.remove('holding');
    }
    hold.addEventListener('pointerdown', event => {
        if (event.button || !event.isPrimary || leaving || input != null) return;
        hold.setPointerCapture?.(event.pointerId);
        begin(event.pointerId);
    });
    addEventListener('pointerup', event => release(event.pointerId));
    for (const type of ['pointercancel', 'lostpointercapture']) {
        hold.addEventListener(type, event => {
            if (input === event.pointerId) cancel();
        });
    }
    hold.addEventListener('contextmenu', event => event.preventDefault());
    hold.addEventListener('keydown', event => {
        if (event.key !== ' ' && event.key !== 'Enter') return;
        event.preventDefault();
        if (!event.repeat) begin(event.key);
    });
    hold.addEventListener('keyup', event => {
        release(event.key);
    });
    hold.addEventListener('blur', cancel);
    addEventListener('blur', cancel);
    addEventListener('pagehide', cancel);
    intro.addEventListener('keydown', () => hold.classList.add('keyboard'));
    intro.addEventListener('cancel', event => {
        event.preventDefault();
        finish(true);
    });
    $('.skip').addEventListener('click', () => finish(true));
    $('.revisit').addEventListener('click', () => {
        scrollTo({ top: 0, behavior: 'instant' });
        $('.brand').focus({ preventScroll: true });
        prelude();
    });
    if (document.documentElement.classList.contains('introducing') && intro.showModal) prelude();
    document.documentElement.classList.remove('introducing');

    // Scrolling drags content under a resting cursor. Only a hand that moves counts as pointing.
    function onPoint(element, act) {
        let over = false;
        element.addEventListener('pointermove', event => {
            if (over || event.pointerType !== 'mouse' || !(event.movementX || event.movementY)) return;
            over = true;
            act();
        });
        element.addEventListener('pointerleave', () => { over = false; });
    }

    // Hold a section on screen while ordinary scrolling steps through its items, then let it go.
    // The page keeps its own scroll speed. Phones, short windows and reduced motion keep the plain layout.
    const roomy = matchMedia('(min-width: 821px) and (min-aspect-ratio: 4/5) and (min-height: 600px) and (prefers-reduced-motion: no-preference)');
    function createHold(section, items, step, show) {
        const screen = section.querySelector('.hold-screen');
        let holding = false, current = -1, frame = 0;
        section.style.setProperty('--steps', items.length);
        section.style.setProperty('--step', step);
        function update() {
            frame = 0;
            if (!holding) return;
            const at = -section.getBoundingClientRect().top / (screen.clientHeight * step);
            const next = Math.min(items.length - 1, Math.max(0, Math.floor(at)));
            items.forEach((item, index) => item.style.setProperty('--fill', Math.min(1, Math.max(0, at - index)).toFixed(3)));
            if (next === current) return;
            current = next;
            show(items[next]);
        }
        function measure() {
            holding = roomy.matches;
            section.classList.toggle('holding', holding);
            // Large text or a narrow window can outgrow one screen. Never hold what can't be seen whole.
            const spills = box => box && box.scrollHeight > box.clientHeight + 1;
            if (holding && (spills(screen) || spills(section.querySelector('.agent-stage')))) {
                holding = false;
                section.classList.remove('holding');
            }
            current = -1;
            update();
        }
        addEventListener('scroll', () => { frame ||= requestAnimationFrame(update); }, { passive: true });
        addEventListener('resize', measure);
        roomy.addEventListener('change', measure);
        document.fonts?.ready.then(measure);
        measure();
        return {
            get active() { return holding; },
            // Choosing an item moves the page to its place, so the scroll and the screen always agree.
            go(item) {
                const top = section.getBoundingClientRect().top + scrollY + (items.indexOf(item) + .3) * step * screen.clientHeight;
                if (scroll) scroll.scrollTo(top, { duration: .7 });
                else scrollTo({ top });
            }
        };
    }

    // Sync the app screenshots with the feature being pointed at, focused or opened.
    const instruments = $('.instruments');
    const stageSlides = [...document.querySelectorAll('.stage-slide')];
    if (instruments && stageSlides.length) {
        const rows = [...instruments.querySelectorAll('details[data-feature]')];
        function activateFeature(row) {
            if (!row) return;
            const key = row.dataset.feature;
            rows.forEach(item => item.classList.toggle('is-previewing', item === row));
            stageSlides.forEach(slide => slide.classList.toggle('is-active', slide.dataset.slide === key));
            stageSlides[0].parentElement.dataset.tone = key;
        }
        const hold = createHold($('#features'), rows, .32, row => {
            row.open = true;
            activateFeature(row);
        });
        rows.forEach(row => {
            onPoint(row, () => hold.active || activateFeature(row));
            row.addEventListener('focusin', () => hold.active || activateFeature(row));
            row.querySelector('summary').addEventListener('click', event => {
                if (!hold.active) return;
                event.preventDefault();
                hold.go(row);
            });
            row.addEventListener('toggle', () => {
                if (row.open) activateFeature(row);
            });
        });
        instruments.addEventListener('pointerleave', () => {
            const current = rows.find(item => item.open) || rows[0];
            activateFeature(current);
        });
    }

    // Agent Access examples. The cards are pictures of the app, so only the tabs respond.
    const agentCases = [...document.querySelectorAll('[data-agent-case]')];
    const agentPanels = [...document.querySelectorAll('[data-agent-panel]')];
    function selectCase(tab) {
        for (const item of agentCases) {
            const active = item === tab;
            item.classList.toggle('is-active', active);
            item.setAttribute('aria-selected', String(active));
            item.tabIndex = active ? 0 : -1;
        }
        for (const panel of agentPanels) panel.classList.toggle('is-active', panel.dataset.agentPanel === tab.dataset.agentCase);
    }
    const agentHold = agentCases.length ? createHold($('#agents'), agentCases, .4, selectCase) : null;
    function chooseCase(tab) {
        if (agentHold.active) agentHold.go(tab);
        else selectCase(tab);
    }
    agentCases.forEach((tab, index) => {
        tab.addEventListener('click', () => {
            chooseCase(tab);
            cue('click');
        });
        onPoint(tab, () => agentHold.active || selectCase(tab));
        tab.addEventListener('keydown', event => {
            const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
            if (!step) return;
            event.preventDefault();
            const next = agentCases.at((index + step) % agentCases.length);
            chooseCase(next);
            next.focus({ preventScroll: true });
        });
    });

    // Context-aware Fluid Island header via IntersectionObserver (zero scroll listeners).
    const siteHeader = $('header.dark');
    let setDark = () => {};
    const heroSection = $('.hero');
    const darkSections = [...document.querySelectorAll('main > .dark, footer.dark')];
    if (siteHeader && heroSection && 'IntersectionObserver' in window) {
        let heroVisible = true;
        const activeDark = new Set();
        function syncIsland() {
            const stuck = !heroVisible;
            siteHeader.classList.toggle('is-stuck', stuck);
            siteHeader.classList.toggle('on-light', stuck && activeDark.size === 0);
        }
        const heroObserver = new IntersectionObserver(entries => {
            heroVisible = entries.at(-1).isIntersecting;
            syncIsland();
        }, { threshold: 0.28 });
        heroObserver.observe(heroSection);

        const darkObserver = new IntersectionObserver(entries => {
            for (const entry of entries) {
                if (entry.isIntersecting) activeDark.add(entry.target);
                else activeDark.delete(entry.target);
            }
            syncIsland();
        }, { rootMargin: '-32px 0px -92% 0px' });
        // The story changes from paper to night while it is pinned, so it reports for itself.
        setDark = (section, dark) => {
            if (dark === activeDark.has(section)) return;
            activeDark[dark ? 'add' : 'delete'](section);
            syncIsland();
        };
        darkSections.forEach(section => {
            if (section !== heroSection) darkObserver.observe(section);
        });
    }

    window.createDawn?.({ reduced });
    window.createNight?.({ reduced });
    const story = window.createStory?.({
        reduced,
        ring: () => cue('bell'),
        setDark: (section, dark) => setDark(section, dark)
    });

    // Play the supplied film on demand. Keep the controls outside its frame.
    const video = cinema.querySelector('video');
    const seek = cinema.querySelector('input');
    const playback = $('.playback');
    const sound = $('.sound');
    const fullscreen = $('.fullscreen');
    const projection = $('.projection');
    const status = cinema.querySelector('[role=status]');
    async function play() {
        try {
            await video.play();
        } catch (error) {
            if (error.name === 'NotAllowedError' && !video.muted && cinema.open) {
                mute(true);
                return play();
            }
            if (error.name !== 'AbortError') status.textContent = 'Unable to play this film.';
        }
    }
    function togglePlayback() {
        if (video.paused) play();
        else video.pause();
    }
    function mute(muted) {
        video.muted = muted;
        sound.textContent = muted ? 'Unmute' : 'Mute';
    }
    const screen = $('#film');
    let opening = false;
    let expandTimer = 0;
    let playTimer = 0;
    let onGrow;
    function clearFilmTimers() {
        clearTimeout(expandTimer);
        clearTimeout(playTimer);
        expandTimer = playTimer = 0;
    }
    function detachGrow() {
        if (!onGrow) return;
        screen.removeEventListener('transitionend', onGrow);
        onGrow = null;
    }
    function restoreScreen() {
        opening = false;
        clearFilmTimers();
        detachGrow();
        screen.classList.remove('lifted');
        screen.removeAttribute('style');
        screen.parentElement.style.minHeight = '';
        document.documentElement.classList.remove('holding-film');
        removeEventListener('keydown', cancelOpening);
    }
    function cancelOpening(event) {
        if (event.key !== 'Escape' || cinema.open || !opening) return;
        event.preventDefault();
        restoreScreen();
        scroll?.start();
    }
    function beginFilm() {
        if (!opening) return;
        cinema.classList.add('ready');
        show(cinema);
        mute(!enabled);
        play();
        restoreScreen();
    }
    function armPlayback() {
        playTimer = setTimeout(beginFilm, 1000);
    }
    function openFilm() {
        if (opening || cinema.open) return;
        opening = true;
        quiet();
        // The pinned film already fills the page. Go straight to the version with sound.
        if (story?.live) return beginFilm();
        if (video.preload === 'none') video.preload = 'auto';
        scroll?.stop();
        document.documentElement.classList.add('holding-film');
        addEventListener('keydown', cancelOpening);
        const rect = screen.getBoundingClientRect();
        const radius = getComputedStyle(screen).borderRadius;
        screen.parentElement.style.minHeight = `${screen.parentElement.getBoundingClientRect().height}px`;
        Object.assign(screen.style, {
            position: 'fixed',
            zIndex: '8',
            top: `${rect.top}px`,
            left: `${rect.left}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
            margin: '0',
            minHeight: '0',
            maxHeight: 'none',
            aspectRatio: 'auto',
            borderRadius: radius
        });
        if (reduced.matches) {
            Object.assign(screen.style, {
                top: '0px', left: '0px', width: '100%', height: '100%', borderRadius: '0px'
            });
            armPlayback();
            return;
        }
        screen.classList.add('lifted');
        screen.offsetWidth;
        onGrow = event => {
            if (event.target !== screen || event.propertyName !== 'height') return;
            detachGrow();
            armPlayback();
        };
        screen.addEventListener('transitionend', onGrow);
        requestAnimationFrame(() => requestAnimationFrame(() => {
            if (!opening) return;
            Object.assign(screen.style, {
                top: '0px',
                left: '0px',
                width: `${innerWidth}px`,
                height: `${innerHeight}px`,
                borderRadius: '0px'
            });
        }));
        expandTimer = setTimeout(() => {
            if (!opening || playTimer) return;
            detachGrow();
            armPlayback();
        }, 1100);
    }
    screen.addEventListener('click', event => {
        if (!cinema.showModal || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        openFilm();
    });
    cinema.addEventListener('close', () => {
        cinema.classList.remove('ready');
        video.pause();
        video.currentTime = 0;
        seek.value = 0;
        if (document.fullscreenElement === projection) document.exitFullscreen().catch(() => {});
    });
    sound.addEventListener('click', () => mute(!video.muted));
    fullscreen.hidden = !document.fullscreenEnabled;
    fullscreen.addEventListener('click', async () => {
        try {
            if (document.fullscreenElement === projection) await document.exitFullscreen();
            else await projection.requestFullscreen();
        } catch { fullscreen.hidden = true; }
    });
    playback.addEventListener('click', togglePlayback);
    video.addEventListener('click', togglePlayback);
    video.addEventListener('play', () => {
        playback.textContent = 'Pause';
        status.textContent = '';
    });
    video.addEventListener('pause', () => { playback.textContent = 'Play'; });
    video.addEventListener('ended', () => { playback.textContent = 'Replay'; });
    video.addEventListener('timeupdate', () => {
        if (video.duration) seek.value = video.currentTime / video.duration * 100;
    });
    seek.addEventListener('input', () => {
        if (video.duration) video.currentTime = seek.value / 100 * video.duration;
    });

    // Only visible, uninterrupted time counts.
    const testText = stillness.querySelector('.still-cue');
    const stillResult = stillness.querySelector('.still-result');
    const stillGrain = $('#still-grain');
    const stillDownload = stillness.querySelector('.still-download');
    const stillLabel = [...(stillDownload?.childNodes || [])].find(node => node.nodeType === 3 && node.textContent.trim());
    if (stillDownload && stillLabel) {
        const label = stillLabel.textContent.trim();
        stillDownload.setAttribute('aria-label', label);
        const line = document.createElement('span');
        line.className = 'still-label';
        [...label].forEach((glyph, index) => {
            const char = document.createElement('span');
            char.className = 'char';
            char.style.setProperty('--i', index);
            char.textContent = glyph === ' ' ? '\u00a0' : glyph;
            line.append(char);
        });
        stillLabel.replaceWith(line);
    }
    let testTimeout, dissolveFrame = 0, dissolveTimer = 0, dissolveToken = 0;
    function clearGrain() {
        dissolveToken++;
        cancelAnimationFrame(dissolveFrame);
        clearTimeout(dissolveTimer);
        dissolveFrame = 0;
        stillness.classList.remove('shed');
        if (!stillGrain) return;
        stillGrain.getAnimations().forEach(animation => animation.cancel());
        stillGrain.style.opacity = '';
        const context = stillGrain.getContext('2d');
        if (!context) return;
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, stillGrain.width, stillGrain.height);
    }
    function showDownload() {
        if (!stillDownload) return;
        stillDownload.hidden = false;
        stillDownload.tabIndex = 0;
        stillDownload.removeAttribute('aria-hidden');
        requestAnimationFrame(() => stillDownload.classList.add('show'));
    }
    function revealLabel() {
        stillDownload?.classList.add('letters');
    }
    // Same square erosion as the notification banners: bites eat the word on a
    // diagonal, and the squares arc across the screen into the download button.
    function dissolveStill() {
        const word = stillness.querySelector('.composition');
        const letters = [...word.children];
        const context = stillGrain?.getContext('2d');
        const width = stillness.clientWidth, height = stillness.clientHeight;
        if (!context || !width || !height || !letters.length || !stillDownload) {
            stillness.classList.add('shed');
            showDownload();
            revealLabel();
            return;
        }
        const ratio = Math.min(devicePixelRatio || 1, 2);
        stillGrain.width = Math.round(width * ratio);
        stillGrain.height = Math.round(height * ratio);
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        stillGrain.style.opacity = '1';
        stillDownload.hidden = false;
        stillDownload.tabIndex = -1;
        stillDownload.setAttribute('aria-hidden', 'true');
        const root = stillness.getBoundingClientRect();
        const button = stillDownload.getBoundingClientRect();
        const span = Math.min(width, height);
        const pitch = width < 720
            ? Math.max(5, span / 72)
            : Math.max(3.5, Math.min(span / 210, Math.sqrt(width * height / 100000)));
        const plate = document.createElement('canvas');
        plate.width = stillGrain.width;
        plate.height = stillGrain.height;
        const ink = plate.getContext('2d', { willReadFrequently: true });
        if (!ink || button.width < 8) {
            stillGrain.style.opacity = '';
            stillness.classList.add('shed');
            showDownload();
            revealLabel();
            return;
        }
        ink.setTransform(ratio, 0, 0, ratio, 0, 0);
        ink.textAlign = 'center';
        ink.textBaseline = 'middle';
        let minX = width, minY = height, maxX = 0, maxY = 0;
        for (const letter of letters) {
            const style = getComputedStyle(letter);
            const box = letter.getBoundingClientRect();
            const left = box.left - root.left, top = box.top - root.top;
            minX = Math.min(minX, left);
            minY = Math.min(minY, top);
            maxX = Math.max(maxX, left + box.width);
            maxY = Math.max(maxY, top + box.height);
            ink.font = style.font;
            ink.fillStyle = style.color;
            ink.fillText(letter.textContent, left + box.width / 2, top + box.height / 2);
        }
        const pixels = ink.getImageData(0, 0, plate.width, plate.height).data;
        const hit = (x, y) => {
            const px = Math.round(x * ratio), py = Math.round(y * ratio);
            const reach = Math.max(1, Math.round(pitch * ratio * .34));
            for (let oy = -reach; oy <= reach; oy += reach) {
                for (let ox = -reach; ox <= reach; ox += reach) {
                    const sx = Math.min(plate.width - 1, Math.max(0, px + ox));
                    const sy = Math.min(plate.height - 1, Math.max(0, py + oy));
                    if (pixels[(sy * plate.width + sx) * 4 + 3] > 110) return [sx, sy];
                }
            }
            return null;
        };
        let seed = 37;
        const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        const erosionTime = 1080;
        const tiles = Array.from({ length: 240 }, () => []);
        const cells = [];
        const x0 = Math.max(0, minX - pitch), y0 = Math.max(0, minY - pitch);
        const x1 = Math.min(width, maxX + pitch), y1 = Math.min(height, maxY + pitch);
        for (let y = y0; y < y1; y += pitch) {
            for (let x = x0; x < x1; x += pitch) {
                const sample = hit(x + pitch * .5, y + pitch * .5);
                if (!sample) continue;
                const i = (sample[1] * plate.width + sample[0]) * 4;
                const edge = .55 * ((x - x0) / (x1 - x0 || 1)) + .45 * (1 - (y - y0) / (y1 - y0 || 1));
                const band = Math.floor(239 * (.73 * edge + .27 * random()));
                const cell = { x, y, band, r: pixels[i], g: pixels[i + 1], b: pixels[i + 2] };
                cells.push(cell);
                tiles[band].push(cell);
            }
        }
        ink.clearRect(0, 0, width, height);
        const bx = button.left - root.left, by = button.top - root.top;
        ink.beginPath();
        ink.roundRect(bx, by, button.width, button.height, button.height / 2);
        ink.fill();
        const stamp = ink.getImageData(0, 0, plate.width, plate.height).data;
        const mote = 1.8;
        const step = 2.5;
        const targets = [];
        for (let y = by; y < by + button.height; y += step) {
            for (let x = bx; x < bx + button.width; x += step) {
                const px = Math.min(plate.width - 1, Math.max(0, Math.round((x + step * .5) * ratio)));
                const py = Math.min(plate.height - 1, Math.max(0, Math.round((y + step * .5) * ratio)));
                if (stamp[(py * plate.width + px) * 4 + 3] > 140) targets.push(x + step * .5, y + step * .5);
            }
        }
        if (cells.length < 4) {
            const color = getComputedStyle(letters[0]).color.match(/\d+/g) || [9, 10, 12];
            for (const letter of letters) {
                const box = letter.getBoundingClientRect();
                const left = box.left - root.left, top = box.top - root.top;
                for (let y = top; y < top + box.height; y += pitch) {
                    for (let x = left; x < left + box.width; x += pitch) {
                        const edge = .55 * ((x - left) / (box.width || 1)) + .45 * (1 - (y - top) / (box.height || 1));
                        const band = Math.floor(239 * (.73 * edge + .27 * random()));
                        const cell = { x, y, band, r: +color[0], g: +color[1], b: +color[2] };
                        cells.push(cell);
                        tiles[band].push(cell);
                    }
                }
            }
        }
        if (targets.length < 4 && button.width >= 8) {
            const radius = button.height / 2;
            const midX = bx + button.width / 2, midY = by + button.height / 2;
            for (let y = by; y < by + button.height; y += step) {
                for (let x = bx; x < bx + button.width; x += step) {
                    const cx = x + step * .5, cy = y + step * .5;
                    const inset = Math.max(0, Math.abs(cx - midX) - (button.width / 2 - radius));
                    const dy = Math.abs(cy - midY);
                    if (inset * inset + dy * dy <= radius * radius) targets.push(cx, cy);
                }
            }
        }
        if (cells.length < 4 || targets.length < 4) {
            stillGrain.style.opacity = '';
            stillness.classList.add('shed');
            showDownload();
            revealLabel();
            return;
        }
        const sources = cells.slice().sort((a, b) => a.x - b.x || a.y - b.y);
        const landing = [];
        for (let n = 0; n < targets.length; n += 2) landing.push({ x: targets[n], y: targets[n + 1] });
        landing.sort((a, b) => a.x - b.x || a.y - b.y);
        const clamp = value => Math.min(1, Math.max(0, value));
        const smooth = value => { value = clamp(value); return value * value * (3 - 2 * value); };
        const dots = landing.map((point, index) => {
            const source = sources[Math.floor((index + .5) * sources.length / landing.length)];
            return {
                sx: source.x + pitch * .5,
                sy: source.y + pitch * .5,
                x: point.x,
                y: point.y,
                birth: (source.band + 1) / tiles.length * erosionTime,
                travel: Math.max(420, 640 + 220 * random()),
                gust: (random() - .5) * Math.min(220, width * .3),
                size: mote,
                alpha: .78 + .22 * random(),
                r: source.r, g: source.g, b: source.b
            };
        });
        const cover = document.createElement('canvas');
        cover.width = stillGrain.width;
        cover.height = stillGrain.height;
        const bite = cover.getContext('2d');
        bite.setTransform(ratio, 0, 0, ratio, 0, 0);
        const paper = getComputedStyle(stillness).backgroundColor || '#f8f7f3';
        let covered = 0;
        const token = ++dissolveToken;
        const started = performance.now();
        const frame = now => {
            if (token !== dissolveToken) return;
            const position = now - started;
            const next = Math.min(tiles.length, Math.floor(position / erosionTime * tiles.length));
            if (covered < next) {
                bite.fillStyle = paper;
                while (covered < next) {
                    for (const cell of tiles[covered++]) bite.fillRect(cell.x - .5, cell.y - .5, pitch + 1, pitch + 1);
                }
            }
            context.clearRect(0, 0, width, height);
            if (position < erosionTime) context.drawImage(cover, 0, 0, width, height);
            else if (!stillness.classList.contains('shed')) {
                stillness.classList.add('shed');
                stillResult?.removeAttribute('aria-hidden');
            }
            for (const d of dots) {
                if (position < d.birth) continue;
                const t = smooth((position - d.birth) / d.travel);
                const arc = 4 * t * (1 - t);
                const x = d.sx + (d.x - d.sx) * t + arc * (d.gust - width * .065);
                const y = d.sy + (d.y - d.sy) * t + arc * (d.gust * .6 + height * .05);
                const inkMix = t * t;
                context.globalAlpha = d.alpha;
                context.fillStyle = `rgb(${d.r + (9 - d.r) * inkMix | 0},${d.g + (10 - d.g) * inkMix | 0},${d.b + (12 - d.b) * inkMix | 0})`;
                context.fillRect(x - d.size / 2, y - d.size / 2, d.size, d.size);
            }
            context.globalAlpha = 1;
            if (dots.some(d => position < d.birth + d.travel) && position < 3200) {
                dissolveFrame = requestAnimationFrame(frame);
                return;
            }
            const solidStarted = performance.now();
            const solidMs = 800;
            showDownload();
            const solid = now => {
                if (token !== dissolveToken) return;
                const u = smooth((now - solidStarted) / solidMs);
                context.clearRect(0, 0, width, height);
                context.fillStyle = '#090a0c';
                for (const d of dots) {
                    context.globalAlpha = d.alpha * (1 - u);
                    context.fillRect(d.x - d.size / 2, d.y - d.size / 2, d.size, d.size);
                }
                context.globalAlpha = u;
                context.beginPath();
                context.roundRect(bx, by, button.width, button.height, button.height / 2);
                context.fill();
                context.globalAlpha = 1;
                if (u < 1) {
                    dissolveFrame = requestAnimationFrame(solid);
                    return;
                }
                revealLabel();
                stillGrain.animate(
                    [{ opacity: 1 }, { opacity: 0 }],
                    { duration: 420, easing: 'cubic-bezier(.23,.77,.21,1)', fill: 'forwards' }
                );
            };
            dissolveFrame = requestAnimationFrame(solid);
        };
        dissolveFrame = requestAnimationFrame(frame);
    }
    // The word only comes together while nobody moves. Any real movement scatters it,
    // and the minute waits for quiet before it starts again.
    const MINUTE = 60_000, SETTLE = 2500, CUE = 4500, BEAT = 1500;
    const stillLetters = [...stillness.querySelectorAll('.composition span')];
    const settleText = handheld ? 'Put it down. Stay still for one minute.' : 'Let go of the mouse. Stay still for one minute.';
    let testPhase = 'closed', testStarted = 0, testTries = 0, settleTimer = 0, cueTimer = 0;
    let gathering = [], drift = 0, lastPoint = null, lastDrift = 0, wakeLock = null;

    // A phone that dims halfway through would end the minute by itself.
    async function keepAwake() {
        try {
            const lock = await navigator.wakeLock?.request('screen');
            if (testPhase === 'closed' || testPhase === 'done') lock?.release();
            else wakeLock = lock;
        } catch { /* The minute still works without it. */ }
    }
    function letSleep() {
        wakeLock?.release().catch(() => {});
        wakeLock = null;
    }
    function resetTest() {
        clearTimeout(testTimeout);
        clearTimeout(settleTimer);
        clearTimeout(cueTimer);
        clearGrain();
        gathering.forEach(animation => animation.cancel());
        gathering = [];
        stillness.classList.remove('alone', 'done');
        if (stillResult) {
            stillResult.hidden = true;
            stillResult.setAttribute('aria-hidden', 'true');
        }
        if (stillDownload) {
            stillDownload.classList.remove('show', 'letters');
            stillDownload.hidden = true;
        }
    }
    function closeTest() {
        testPhase = 'closed';
        resetTest();
        letSleep();
    }
    function settle() {
        testPhase = 'settling';
        clearTimeout(settleTimer);
        settleTimer = setTimeout(beginMinute, SETTLE);
    }
    function beginMinute() {
        testPhase = 'still';
        testTries++;
        testStarted = performance.now();
        drift = 0;
        gathering.forEach(animation => animation.cancel());
        gathering = reduced.matches ? [] : stillLetters.map(letter => letter.animate(
            [{}, { translate: '0 0', opacity: 1 }],
            { duration: MINUTE, easing: 'cubic-bezier(.39,.18,.61,.82)', fill: 'forwards' }
        ));
        cueTimer = setTimeout(() => stillness.classList.add('alone'), CUE);
        testTimeout = setTimeout(completeTest, MINUTE);
        if (!wakeLock || wakeLock.released) keepAwake();
    }
    function breakMinute(what) {
        const seconds = Math.floor((performance.now() - testStarted) / 1000);
        clearTimeout(testTimeout);
        clearTimeout(cueTimer);
        const from = stillLetters.map(letter => {
            const { translate, opacity } = getComputedStyle(letter);
            return { translate, opacity };
        });
        gathering.forEach(animation => animation.cancel());
        gathering = reduced.matches ? [] : stillLetters.map((letter, index) => letter.animate(
            [from[index], {}],
            { duration: 900, delay: index * 22, easing: 'cubic-bezier(.3,1.35,.5,1)', fill: 'backwards' }
        ));
        stillness.classList.remove('alone');
        const when = seconds < 1 ? '' : ` after ${seconds} second${seconds === 1 ? '' : 's'}`;
        testText.textContent = `You ${what}${when}. Stay still and it starts again.`;
        settle();
    }
    function disturb(what = 'moved') {
        if (testPhase === 'still') breakMinute(what);
        else if (testPhase === 'settling') settle();
    }
    // A bumped desk is not a wandering hand: only travel that adds up counts.
    function travelled(distance) {
        const now = performance.now();
        if (now - lastDrift > 500) drift = 0;
        lastDrift = now;
        drift += distance;
        if (drift < 18) return;
        drift = 0;
        disturb();
    }
    function completeTest() {
        if (document.hidden || !stillness.open) return;
        testPhase = 'done';
        letSleep();
        stillness.classList.add('done');
        gathering.forEach(animation => animation.cancel());
        gathering = [];
        cue('bell');
        const nth = ['', '', ' on your second try', ' on your third try', ' on your fourth try', ' on your fifth try'][testTries] ?? ` after ${testTries} tries`;
        stillResult.textContent = `Sixty unbroken seconds${nth}. Imagine twenty-five minutes like that.`;
        stillResult.hidden = false;
        track('stillness_test_completed');
        document.querySelector('#stillness-minute .breath')?.classList.add('kept');
        const again = document.querySelector('[data-still-label]');
        if (again) again.textContent = 'You sat still for a minute. Go again';
        // Let the finished word stand alone for a moment before it gives way.
        dissolveTimer = setTimeout(() => {
            stillness.classList.remove('alone');
            if (!reduced.matches) return dissolveStill();
            stillness.classList.add('shed');
            stillResult.removeAttribute('aria-hidden');
            showDownload();
            revealLabel();
        }, BEAT);
    }
    function openTest(opener) {
        testTries = 0;
        lastPoint = null;
        resetTest();
        testText.textContent = settleText;
        show(stillness);
        if (!reduced.matches) {
            // The one-minute circle opens until it is the whole screen.
            const source = (opener.closest('.still')?.querySelector('.breath') || opener);
            const box = source.getBoundingClientRect();
            const x = box.left + box.width / 2, y = box.top + box.height / 2;
            const small = source.matches('.breath') ? box.width / 2 : 0;
            const full = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
            stillness.animate([
                { clipPath: `circle(${small}px at ${x}px ${y}px)`, ...(small && { backgroundColor: getComputedStyle(source).backgroundColor }) },
                { clipPath: `circle(${full}px at ${x}px ${y}px)` }
            ], { duration: 950, easing: 'cubic-bezier(.7,0,.2,1)' });
            stillness.querySelectorAll('.composition, .still-foot, .close').forEach(part => part.animate(
                [{ opacity: 0 }, { opacity: 0, offset: .45 }, {}], { duration: 1500, easing: 'ease-out' }
            ));
        }
        settle();
    }
    for (const opener of document.querySelectorAll('[data-open="stillness"]')) {
        opener.addEventListener('click', () => openTest(opener));
    }
    stillness.addEventListener('pointermove', event => {
        const { clientX: x, clientY: y } = event;
        if (lastPoint) travelled(Math.hypot(x - lastPoint.x, y - lastPoint.y));
        lastPoint = { x, y };
    });
    stillness.addEventListener('pointerdown', () => disturb());
    stillness.addEventListener('wheel', event => travelled(Math.abs(event.deltaX) + Math.abs(event.deltaY)), { passive: true });
    stillness.addEventListener('keydown', event => {
        if (event.key !== 'Escape') disturb();
    });
    stillness.addEventListener('close', closeTest);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            cancel();
            quiet();
            if (cinema.open) video.pause();
            if (testPhase === 'still') breakMinute('left');
            clearTimeout(settleTimer);
        } else if (testPhase === 'settling') {
            settle();
        }
    });

    // Cursor-anchored halftone dither fill on primary pills, using the exact halftone.js cloth light.
    if (!reduced.matches && matchMedia('(hover: hover)').matches) {
        const smooth = t => {
            t = Math.min(1, Math.max(0, t));
            return t * t * (3 - 2 * t);
        };
        const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
        // Same incandescent crimson-coral transfer curve as docs/halftone.js.
        function clothColor(value) {
            value = clamp(value, 0, 1);
            const highlight = value * value * value;
            const r = 5 + 246 * value;
            const g = 23 * value + 80 * highlight;
            const b = 19 * value + 66 * highlight;
            return `rgb(${r | 0},${g | 0},${b | 0})`;
        }

        function attachDither(btn) {
            const canvas = document.createElement('canvas');
            canvas.className = 'btn-dither';
            canvas.setAttribute('aria-hidden', 'true');
            btn.prepend(canvas);
            const ctx = canvas.getContext('2d');
            if (!ctx) return;

            const pitch = 4.2;
            let w = 0, h = 0, cells = [];
            let raf = 0, last = 0, elapsed = 0;
            let inside = false, fill = 0, hover = 0;
            let tx = 0, ty = 0, px = 0, py = 0;

            function hash(i) {
                const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
                return s - Math.floor(s);
            }

            function buildGrid() {
                const rect = canvas.getBoundingClientRect();
                if (!rect.width || !rect.height) return;
                w = rect.width;
                h = rect.height;
                const dpr = Math.min(devicePixelRatio || 1, 2);
                canvas.width = Math.round(w * dpr);
                canvas.height = Math.round(h * dpr);
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                cells = [];
                let idx = 0;
                for (let y = pitch * .5; y < h + pitch; y += pitch) {
                    for (let x = pitch * .5; x < w + pitch; x += pitch) {
                        const u = x / w, v = y / h;
                        cells.push({
                            x, y,
                            u, v,
                            alpha: .8 + .2 * hash(idx + 53),
                            n: hash(idx++),
                            dist: 0
                        });
                    }
                }
                setOrigin(w * .5, h * .5);
            }

            function setOrigin(ox, oy) {
                const maxD = Math.max(
                    Math.hypot(ox, oy),
                    Math.hypot(w - ox, oy),
                    Math.hypot(ox, h - oy),
                    Math.hypot(w - ox, h - oy),
                    1
                );
                for (const c of cells) c.dist = Math.hypot(c.x - ox, c.y - oy) / maxD;
            }

            function wake() {
                if (!raf) {
                    last = performance.now();
                    raf = requestAnimationFrame(loop);
                }
            }

            function loop(now) {
                raf = 0;
                const dt = Math.min(now - last, 48);
                last = now;
                elapsed += dt;

                const follow = 1 - Math.exp(-dt / 55);
                px += (tx - px) * follow;
                py += (ty - py) * follow;
                hover += ((inside ? 1 : 0) - hover) * (1 - Math.exp(-dt / 85));
                fill = clamp(fill + (inside ? dt / 290 : -dt / 250), 0, 1);

                ctx.clearRect(0, 0, w, h);
                if (fill > .001) {
                    const phase = elapsed * .0012;
                    const baseSize = pitch * .8;
                    for (const c of cells) {
                        // Cap max threshold at 0.86 so every cell reaches edge = 1 before fill = 1.
                        const threshold = c.dist * .62 + c.n * .24;
                        if (threshold >= fill) continue;
                        const edge = smooth((fill - threshold) / .14);
                        const near = smooth(1 - Math.hypot(c.x - px, c.y - py) / 92) * hover;

                        // Pure black seams match the hero cloth and keep white text contrast high.
                        ctx.globalAlpha = edge;
                        ctx.fillStyle = '#000';
                        ctx.fillRect(c.x - pitch * .5 - .25, c.y - pitch * .5 - .25, pitch + .5, pitch + .5);

                        // Warm cloth wave lifted into the glowing crimson-coral band so it stands off the dark hero.
                        const wave = .5 + .5 * Math.cos(c.u * 4.2 + c.v * 2.4 + phase + .45 * near);
                        const value = .44 + .22 * wave + .32 * near + (1 - edge) * .22;
                        const size = baseSize * (.62 + .38 * edge);
                        ctx.globalAlpha = c.alpha * edge;
                        ctx.fillStyle = clothColor(value);
                        ctx.fillRect(c.x - size * .5, c.y - size * .5, size, size);
                    }
                    ctx.globalAlpha = 1;
                }

                if (inside || fill > .001) raf = requestAnimationFrame(loop);
            }

            btn.addEventListener('pointerenter', event => {
                if (event.pointerType !== 'mouse') return;
                const rect = btn.getBoundingClientRect();
                if (!w || Math.abs(rect.width - w) > 1 || Math.abs(rect.height - h) > 1) buildGrid();
                tx = px = event.clientX - rect.left;
                ty = py = event.clientY - rect.top;
                inside = true;
                setOrigin(tx, ty);
                wake();
            });
            btn.addEventListener('pointermove', event => {
                if (event.pointerType !== 'mouse') return;
                const rect = btn.getBoundingClientRect();
                tx = event.clientX - rect.left;
                ty = event.clientY - rect.top;
                if (!inside) {
                    px = tx; py = ty;
                    inside = true;
                    setOrigin(tx, ty);
                }
                wake();
            }, { passive: true });
            btn.addEventListener('pointerleave', event => {
                if (event.pointerType !== 'mouse') return;
                const rect = btn.getBoundingClientRect();
                inside = false;
                setOrigin(event.clientX - rect.left, event.clientY - rect.top);
                wake();
            });

            if (window.ResizeObserver) new ResizeObserver(buildGrid).observe(btn);
            else buildGrid();
        }

        document.querySelectorAll('.primary').forEach(attachDither);
    }
})();
