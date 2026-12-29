const RECENT = 'howdah.recent';
const ACTIVE = 'howdah.active';
const SECRETS = ['password', 'sshPassword', 'sshKey', 'sshPassphrase'];
const MAX_RECENT = 5;

function read(storage, key, fallback) {
    try {
        return JSON.parse(storage.getItem(key)) ?? fallback;
    } catch {
        return fallback;
    }
}

function write(storage, key, value) {
    try {
        storage.setItem(key, JSON.stringify(value));
    } catch { /* private mode or full: the app works without it */ }
}

function withoutSecrets(form) {
    const safe = { ...form };
    for (const key of SECRETS) delete safe[key];
    if (safe.connectionString) {
        safe.connectionString = safe.connectionString
            .replace(/^(\w+:\/\/[^:/@]*):.*@/, '$1@')
            .replace(/([?&]password=)[^&]*/i, '$1');
    }
    return safe;
}

export function describe(form) {
    const via = form.useSsh ? ` via ${form.sshHost}` : '';
    if (form.mode === 'uri') {
        const target = withoutSecrets(form).connectionString.replace(/^\w+:\/\//, '').replace(/\?.*$/, '');
        const slash = target.indexOf('/');
        return slash > 0
            ? { name: target.slice(slash + 1) || 'postgres', detail: target.slice(0, slash) + via }
            : { name: target, detail: `Connection string${via}` };
    }
    const user = form.user || 'postgres';
    return {
        name: form.database || user,
        detail: `${user}@${form.host || 'localhost'}${form.port ? `:${form.port}` : ''}${via}`,
    };
}

const identity = (form) => { const d = describe(form); return `${d.name}|${d.detail}`; };

export const getRecent = () => {
    const list = read(localStorage, RECENT, []);
    return Array.isArray(list) ? list : [];
};

export function saveRecent(form) {
    const entry = form.remember ? form : withoutSecrets(form);
    const others = getRecent().filter((r) => identity(r) !== identity(form));
    write(localStorage, RECENT, [entry, ...others].slice(0, MAX_RECENT));
}

export function removeRecent(form) {
    write(localStorage, RECENT, getRecent().filter((r) => identity(r) !== identity(form)));
}

/** Kept for this tab only, so a page reload reconnects and closing the tab forgets it. */
export const getActive = () => read(sessionStorage, ACTIVE, null);
export const setActive = (form) => write(sessionStorage, ACTIVE, form);
export const clearActive = () => sessionStorage.removeItem(ACTIVE);

export const getPref = (key, fallback) => read(localStorage, `howdah.${key}`, fallback);
export const setPref = (key, value) => write(localStorage, `howdah.${key}`, value);

/** Earlier versions kept the whole login, password included, in localStorage. */
export function migrate() {
    const old = read(localStorage, 'pg_client_config', null);
    localStorage.removeItem('pg_client_config');
    if (!old) return;
    saveRecent(old.connectionString
        ? { mode: 'uri', connectionString: old.connectionString }
        : {
            mode: 'fields', host: old.host, port: String(old.port || ''), user: old.user, database: old.database,
            useSsh: Boolean(old.ssh), sshHost: old.ssh?.host, sshPort: String(old.ssh?.port || ''), sshUser: old.ssh?.user,
        });
}
