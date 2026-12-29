import { PGlite, protocol } from '__PGLITE_URL__';
import { Statement } from '../src/db/statement.js';
import { TABLES, COLUMNS } from '../src/db/catalog.js';
import seed from './seed.sql';

const { serialize } = protocol;
let db;
let ready;

const HANDLERS = {
    rowDescription: 'handleRowDescription',
    dataRow: 'handleDataRow',
    portalSuspended: 'handlePortalSuspended',
    commandComplete: 'handleCommandComplete',
    copyData: 'handleCopyData',
};

/** Collects what Statement would write to a socket. */
function recorder() {
    const chunks = [];
    const con = { stream: { cork() {}, uncork() {} } };
    for (const name of ['query', 'parse', 'bind', 'describe', 'execute', 'close', 'sync']) {
        con[name] = (arg) => chunks.push(serialize[name](arg));
    }
    con.bytes = async () => new Uint8Array(await new Blob(chunks).arrayBuffer());
    return con;
}

async function query(sql, maxRows) {
    if (/^\s*copy\b[^;]*\bfrom\s+stdin\b/i.test(sql)) throw new Error('COPY ... FROM STDIN is not available in the demo.');
    const statement = new Statement(sql, maxRows);
    const con = recorder();
    statement.submit(con);
    const started = performance.now();
    const { messages } = await db.execProtocol(await con.bytes(), { throwOnError: false });
    const outcome = { durationMs: performance.now() - started, notices: [], transaction: 'I' };
    let error = null;
    for (const message of messages) {
        if (message.name === 'notice') outcome.notices.push(`${message.severity}: ${message.message}`);
        else if (message.name === 'error') error ??= message;
        else if (message.name === 'readyForQuery') outcome.transaction = message.status;
        else if (HANDLERS[message.name]) statement[HANDLERS[message.name]](message);
    }
    if (!error) return { ...outcome, results: statement.results };
    const { message, code, detail, hint, position } = error;
    throw { ...outcome, error: message, code, detail, hint, position: position && Number(position), completed: statement.results.length };
}

const methods = {
    async connect() {
        ready = PGlite.create().then(async (created) => {
            await created.exec(seed);
            db = created;
        });
        await ready;
        const { rows: [{ version }] } = await db.query("SELECT current_setting('server_version') AS version");
        return { database: 'spice_shop', user: 'demo', host: 'your browser', version, encrypted: false, ssh: null };
    },
    tables: async () => (await db.query(TABLES)).rows,
    columns: async (schema, table) => (await db.query(COLUMNS, [schema, table])).rows,
    query,
};

self.onmessage = async ({ data: { id, method, args } }) => {
    try {
        // After a restart, queries can arrive while the sample data is still loading.
        if (method !== 'connect') await ready;
        self.postMessage({ id, result: await methods[method](...args) });
    } catch (err) {
        self.postMessage({ id, error: err instanceof Error ? { error: err.message } : err });
    }
};
