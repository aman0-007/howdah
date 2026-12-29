import { $ } from './dom.js';
import { getPref, setPref } from './store.js';

const mobile = matchMedia('(max-width: 768px)');

/** A drag- and arrow-key-operated splitter that stores its size in a CSS variable. */
function splitter(handle, { axis, variable, pref, read, max, min }) {
    const apply = (size) => {
        const value = Math.round(Math.max(min, Math.min(size, max())));
        document.documentElement.style.setProperty(variable, `${value}px`);
        handle.setAttribute('aria-valuenow', value);
        return value;
    };
    const saved = getPref(pref, null);
    if (typeof saved === 'number') apply(saved);

    handle.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        handle.setPointerCapture(event.pointerId);
        handle.classList.add('is-resizing');
        const start = event[axis];
        const size = read();
        let value = size;
        const move = (e) => { value = apply(size + e[axis] - start); };
        const stop = () => {
            handle.classList.remove('is-resizing');
            handle.removeEventListener('pointermove', move);
            handle.removeEventListener('lostpointercapture', stop);
            setPref(pref, value);
        };
        handle.addEventListener('pointermove', move);
        handle.addEventListener('lostpointercapture', stop);
    });
    handle.addEventListener('keydown', (event) => {
        const step = { ArrowLeft: -16, ArrowUp: -16, ArrowRight: 16, ArrowDown: 16 }[event.key];
        if (!step) return;
        event.preventDefault();
        setPref(pref, apply(read() + step));
    });
}

export function closeDrawer() {
    $('sidebar').classList.remove('is-open');
    $('scrim').hidden = true;
    $('menu-btn').setAttribute('aria-expanded', 'false');
    syncDrawer();
}

function openDrawer() {
    $('sidebar').classList.add('is-open');
    $('scrim').hidden = false;
    $('menu-btn').setAttribute('aria-expanded', 'true');
    syncDrawer();
    $('menu-close').focus();
}

function syncDrawer() {
    const open = $('sidebar').classList.contains('is-open');
    $('sidebar').inert = mobile.matches && !open;
    $('workspace').inert = mobile.matches && open;
}

export function init() {
    splitter($('resizer-sidebar'), {
        axis: 'clientX', variable: '--sidebar-width', pref: 'sidebarWidth', min: 180,
        max: () => Math.max(180, Math.min(560, innerWidth * 0.5)),
        read: () => $('sidebar').getBoundingClientRect().width,
    });
    splitter($('resizer-editor'), {
        axis: 'clientY', variable: '--editor-height', pref: 'editorHeight', min: 100,
        max: () => Math.max(100, $('workspace').clientHeight - 140 || innerHeight * 0.6),
        read: () => $('editor-pane').getBoundingClientRect().height,
    });

    $('menu-btn').addEventListener('click', openDrawer);
    $('menu-close').addEventListener('click', () => { closeDrawer(); $('menu-btn').focus(); });
    $('scrim').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && $('sidebar').classList.contains('is-open')) { closeDrawer(); $('menu-btn').focus(); }
    });
    mobile.addEventListener('change', closeDrawer);
    syncDrawer();
}
