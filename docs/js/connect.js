import { $, el, icon } from './dom.js';
import * as store from './store.js';

const form = () => $('connect-form');
let submitHandler;

function readForm() {
    const values = Object.fromEntries(new FormData(form()));
    values.useSsh = form().elements.useSsh.checked;
    values.remember = form().elements.remember.checked;
    return values;
}

function toConfig(v) {
    const base = v.mode === 'uri'
        ? { connectionString: v.connectionString }
        : { host: v.host, port: v.port, user: v.user, password: v.password, database: v.database, sslmode: v.sslmode };
    if (v.useSsh) {
        base.ssh = { host: v.sshHost, port: v.sshPort, user: v.sshUser };
        if (v.sshAuth === 'key') Object.assign(base.ssh, { privateKey: v.sshKey, passphrase: v.sshPassphrase });
        else base.ssh.password = v.sshPassword;
    }
    return base;
}

function syncVisibility() {
    const v = readForm();
    $('mode-fields').hidden = v.mode === 'uri';
    $('mode-uri').hidden = v.mode !== 'uri';
    $('ssh-fields').hidden = !v.useSsh;
    $('ssh-password-field').hidden = v.sshAuth === 'key';
    $('ssh-key-field').hidden = v.sshAuth !== 'key';
    $('ssh-passphrase-field').hidden = v.sshAuth !== 'key';
}

export function fill(values) {
    form().reset();
    for (const [name, value] of Object.entries(values)) {
        const input = form().elements[name];
        if (!input || value === undefined || value === null) continue;
        if (input.type === 'checkbox') input.checked = Boolean(value);
        else input.value = value;
    }
    syncVisibility();
}

export function showError(message) {
    $('connect-error').textContent = message || '';
    $('connect-error').hidden = !message;
    if (message) $('connect-error').scrollIntoView({ block: 'nearest' });
}

function renderRecent() {
    const recent = store.getRecent();
    $('recent').hidden = recent.length === 0;
    $('recent-list').replaceChildren(...recent.map((entry) => {
        const { name, detail } = store.describe(entry);
        const open = el('button', { type: 'button', className: 'recent-open' },
            el('strong', { textContent: name }), el('span', { textContent: detail }));
        open.addEventListener('click', () => {
            fill(entry);
            showError();
            if (entry.remember) return submit();
            const wanted = entry.mode === 'uri' ? 'connectionString'
                : entry.useSsh && entry.sshAuth !== 'key' ? 'sshPassword' : 'password';
            form().elements[wanted].focus();
        });
        const forget = el('button', { type: 'button', className: 'icon-btn', title: 'Forget', 'aria-label': `Forget ${name}` }, icon('close'));
        forget.addEventListener('click', () => { store.removeRecent(entry); renderRecent(); });
        return el('li', {}, open, forget);
    }));
}

export function show() {
    $('app').inert = true;
    $('connect-screen').hidden = false;
    renderRecent();
}

export function hide() {
    $('connect-screen').hidden = true;
    $('app').inert = false;
    form().reset();
    syncVisibility();
    showError();
}

export async function submit() {
    const button = $('connect-btn');
    if (button.disabled) return;
    const values = readForm();
    button.disabled = true;
    button.textContent = 'Connecting…';
    showError();
    try {
        await submitHandler(toConfig(values), values);
        hide();
    } catch (error) {
        showError(error.message);
    } finally {
        button.disabled = false;
        button.textContent = 'Connect';
    }
}

export function init(onSubmit) {
    submitHandler = onSubmit;
    form().addEventListener('change', syncVisibility);
    form().addEventListener('submit', (event) => { event.preventDefault(); submit(); });
    // Pasting a URI into the host box is a common shortcut.
    form().elements.host.addEventListener('paste', (event) => {
        const text = event.clipboardData.getData('text').trim();
        if (!/^postgres(ql)?:\/\//i.test(text)) return;
        event.preventDefault();
        form().elements.mode.value = 'uri';
        form().elements.connectionString.value = text;
        syncVisibility();
        form().elements.connectionString.focus();
    });
    syncVisibility();
}
