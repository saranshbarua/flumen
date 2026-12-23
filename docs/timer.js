// The real loop from the app, small enough for a web page: focus, bell, break.
function createTimer({ cue, track }) {
    const desk = document.querySelector('#desk');
    if (!desk) return;
    const $ = selector => desk.querySelector(selector);
    const LENGTH = { focus: 25 * 60, short: 5 * 60, long: 15 * 60 };
    const NAME = { focus: 'Focus', short: 'Short break', long: 'Long break' };
    const panel = $('.panel'), ring = $('.ring'), arc = $('.arc'), knob = $('.knob');
    const status = $('.desk-status'), task = $('#try-task'), tag = $('[data-active-tag]');
    const tabs = document.querySelectorAll('[data-try]');
    const title = document.title;
    let mode = 'focus', left = LENGTH.focus, endsAt = 0, ticker = 0, done = 0, dragging = false, used = false;
    let tasks = [
        { name: 'Write launch post', tag: 'Marketing', done: false, sample: true },
        { name: 'Review pull requests', tag: 'Code', done: false }
    ];
    let active = tasks[0];
    const log = new Map();

    const clock = seconds => {
        const s = Math.ceil(seconds - .001);
        return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    };
    function paint() {
        const share = Math.min(1, Math.max(0, left / LENGTH[mode]));
        arc.style.strokeDasharray = `${share} 1`;
        arc.style.opacity = share < .002 ? 0 : 1;
        knob.style.transform = `rotate(${share * 360}deg)`;
        const text = clock(left);
        $('[data-digits]').textContent = text;
        $('[data-menubar-time]').textContent = text;
        const minutes = Math.ceil(left / 60);
        ring.setAttribute('aria-valuenow', Math.round(left));
        ring.setAttribute('aria-valuemax', LENGTH[mode]);
        ring.setAttribute('aria-valuetext', `${minutes} minute${minutes === 1 ? '' : 's'} left`);
        document.title = endsAt ? `${text} · ${mode === 'focus' ? active?.name || 'Focus' : NAME[mode]}` : title;
    }
    function sync() {
        const running = endsAt > 0;
        panel.dataset.mode = mode;
        panel.classList.toggle('running', running);
        $('.mode').textContent = NAME[mode];
        $('[data-key=play]').setAttribute('aria-label', running ? 'Pause timer' : 'Start timer');
        desk.querySelectorAll('.cycle i').forEach((dot, index) => dot.classList.toggle('on', index < done));
        if (document.activeElement !== task) task.value = active?.name || '';
        tag.hidden = !active?.tag;
        tag.textContent = active?.tag || '';
        paint();
    }
    function step() {
        if (!endsAt || dragging) return;
        left = Math.max(0, (endsAt - Date.now()) / 1000);
        if (left <= 0) finish();
        else paint();
    }
    function play() {
        if (!used) { used = true; track('page_timer_started'); }
        endsAt = Date.now() + left * 1000;
        clearInterval(ticker);
        ticker = setInterval(step, 200);
        cue('click');
        sync();
    }
    function pause() {
        endsAt = 0;
        clearInterval(ticker);
        sync();
    }
    function change(next) {
        endsAt = 0;
        clearInterval(ticker);
        mode = next;
        left = LENGTH[mode];
        sync();
    }
    function advance() {
        if (mode === 'focus') {
            done = done === 4 ? 1 : done + 1;
            return change(done === 4 ? 'long' : 'short');
        }
        if (mode === 'long') done = 0;
        change('focus');
    }
    function finish() {
        const was = mode;
        if (was === 'focus') {
            const key = active?.tag || 'General focus';
            log.set(key, (log.get(key) || 0) + LENGTH.focus / 60);
            drawReports();
        }
        cue('bell');
        advance();
        panel.classList.remove('rang');
        void panel.offsetWidth;
        panel.classList.add('rang');
        status.textContent = was === 'focus'
            ? `Block finished. ${mode === 'long' ? 'Fifteen' : 'Five'} minutes off.`
            : 'Break over. Ready when you are.';
    }

    // Dragging the ring sets the time left. The arrow keys do the same.
    function aim(event) {
        const box = ring.getBoundingClientRect();
        const x = event.clientX - box.left - box.width / 2, y = event.clientY - box.top - box.height / 2;
        let share = Math.atan2(x, -y) / (Math.PI * 2);
        if (share < 0) share += 1;
        const now = left / LENGTH[mode];
        // Stop at the top instead of jumping from empty to full.
        if (now < .25 && share > .75) share = 0;
        else if (now > .75 && share < .25) share = 1;
        set(share * LENGTH[mode]);
    }
    function set(seconds) {
        left = Math.min(LENGTH[mode], Math.max(0, seconds));
        if (endsAt) endsAt = Date.now() + left * 1000;
        paint();
    }
    function onBand(event) {
        const box = ring.getBoundingClientRect();
        const r = Math.hypot(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2) / box.width;
        return r > .37 && r < .56;
    }
    ring.addEventListener('pointerdown', event => {
        if (!onBand(event)) return;
        dragging = true;
        ring.setPointerCapture(event.pointerId);
        ring.classList.add('dragging');
        aim(event);
        event.preventDefault();
    });
    // Let a finger scroll the page unless it starts on the ring itself.
    ring.addEventListener('touchstart', event => {
        if (onBand(event.touches[0])) event.preventDefault();
    }, { passive: false });
    ring.addEventListener('pointermove', event => {
        if (dragging) aim(event);
        else ring.classList.toggle('near', onBand(event));
    });
    ring.addEventListener('pointerleave', () => ring.classList.remove('near'));
    for (const type of ['pointerup', 'pointercancel']) ring.addEventListener(type, () => {
        if (!dragging) return;
        dragging = false;
        ring.classList.remove('dragging');
        if (left <= 0) finish();
    });
    ring.addEventListener('keydown', event => {
        const by = { ArrowUp: 60, ArrowRight: 60, ArrowDown: -60, ArrowLeft: -60, PageUp: 300, PageDown: -300 }[event.key];
        if (event.key === 'Home') set(0);
        else if (event.key === 'End') set(LENGTH[mode]);
        else if (by) set(left + by);
        else return;
        event.preventDefault();
        if (left <= 0) finish();
    });

    $('[data-key=play]').addEventListener('click', () => endsAt ? pause() : play());
    $('[data-key=reset]').addEventListener('click', () => change(mode));
    $('[data-key=skip]').addEventListener('click', advance);

    function view(name, focus) {
        if ($('.menubar-item').getAttribute('aria-expanded') === 'false') toggle(true);
        panel.dataset.view = name;
        for (const key of ['timer', 'shelf', 'reports']) $(`.view-${key}`).hidden = key !== name;
        document.querySelectorAll('.try-list [data-try]').forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.try === name)));
        if (focus) panel.querySelector(name === 'shelf' ? '#try-new' : name === 'reports' ? '.view-reports .round' : '[data-key=play]').focus({ preventScroll: true });
    }
    tabs.forEach(tab => tab.addEventListener('click', () => {
        view(tab.dataset.try, panel.contains(tab));
        cue('click');
        // On a phone the panel sits below the list.
        if (!panel.contains(tab) && desk.getBoundingClientRect().top > innerHeight * .6) {
            desk.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        }
    }));
    function toggle(open) {
        $('.menubar-item').setAttribute('aria-expanded', String(open));
        panel.classList.toggle('away', !open);
        panel.inert = !open;
    }
    $('.menubar-item').addEventListener('click', event => toggle(event.currentTarget.getAttribute('aria-expanded') === 'false'));

    task.addEventListener('input', () => {
        if (!active) tasks.unshift(active = { name: '', tag: '', done: false });
        active.name = task.value;
        // The sample's project belongs to the sample's name.
        if (active.sample) {
            active.sample = false;
            active.tag = '';
            tag.hidden = true;
        }
        drawTasks();
        if (endsAt) paint();
    });
    task.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        task.blur();
        if (!endsAt) play();
    });

    function el(name, className, text) {
        const node = document.createElement(name);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    }
    function drawTasks() {
        $('.tasks').replaceChildren(...tasks.filter(item => item.name.trim()).map(item => {
            const row = el('li', item === active ? 'active' : '');
            const check = el('button', 'check');
            check.type = 'button';
            check.setAttribute('role', 'checkbox');
            check.setAttribute('aria-checked', String(item.done));
            check.setAttribute('aria-label', `Finish ${item.name}`);
            check.addEventListener('click', () => {
                item.done = !item.done;
                if (item.done && item === active) active = tasks.find(other => !other.done);
                cue('click');
                drawTasks();
                sync();
            });
            const pick = el('button', 'pick');
            pick.type = 'button';
            pick.append(el('span', '', item.name));
            if (item.tag) pick.append(el('span', 'tag', item.tag));
            pick.addEventListener('click', () => {
                item.done = false;
                active = item;
                drawTasks();
                sync();
                view('timer', true);
            });
            row.append(check, pick);
            return row;
        }));
    }
    $('.add').addEventListener('submit', event => {
        event.preventDefault();
        const name = $('#try-new'), project = $('#try-tag');
        if (!name.value.trim()) return name.focus();
        tasks.unshift({ name: name.value.trim(), tag: project.value.trim(), done: false });
        active ??= tasks[0];
        status.textContent = `${tasks[0].name} is on the shelf.`;
        name.value = project.value = '';
        cue('click');
        drawTasks();
        sync();
        $('.tasks').scrollTop = 0;
        name.focus();
    });

    const time = minutes => minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
    function drawReports() {
        const rows = [...log].sort((a, b) => b[1] - a[1]);
        const total = rows.reduce((sum, row) => sum + row[1], 0);
        $('[data-total]').textContent = time(total);
        $('.mix').replaceChildren(...(rows.length ? rows.map(([name, minutes]) => {
            const row = el('li');
            const bar = el('i');
            bar.style.setProperty('--share', minutes / rows[0][1]);
            row.append(el('span', '', name), el('b', '', time(minutes)), bar);
            return row;
        }) : [el('li', 'empty', 'Finish a focus block and it shows up here, under its project.')]));
    }

    // The app's own shortcut, while its panel is on screen.
    let near = false;
    if (window.IntersectionObserver) new IntersectionObserver(([entry]) => { near = entry.isIntersecting; }, { threshold: .4 }).observe(desk);
    addEventListener('keydown', event => {
        if (!near || event.code !== 'KeyP' || !event.altKey || !event.shiftKey || event.metaKey || event.ctrlKey) return;
        if (document.querySelector('dialog[open]')) return;
        event.preventDefault();
        if (endsAt) pause();
        else play();
    });
    function wall() {
        $('[data-wall-clock]').textContent = new Date().toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    }
    wall();
    setInterval(wall, 15_000);
    document.addEventListener('visibilitychange', step);
    drawTasks();
    drawReports();
    sync();
}
