// Needs a disposable database: TEST_DATABASE_URL=postgresql://user:pass@localhost/db npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { generateKeyPairSync } = require('node:crypto');
const { Server } = require('ssh2');
const app = require('../src/app');
const sessions = require('../src/db/sessions');

const url = process.env.TEST_DATABASE_URL;

test('API', { skip: !url && 'TEST_DATABASE_URL is not set' }, async (t) => {
    const server = app.listen(0, '127.0.0.1');
    t.after(async () => {
        await sessions.closeAll();
        server.close();
    });
    await new Promise((r) => server.once('listening', r));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const call = async (path, body, id, raw) => {
        const res = await fetch(base + path, {
            method: body === undefined ? 'GET' : 'POST',
            headers: { 'Content-Type': 'application/json', ...(id && { 'X-Session-Id': id }) },
            body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
        });
        return { status: res.status, body: await res.json() };
    };
    const connect = async (extra) => {
        const r = await call('/connect', { connectionString: url, ...extra });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        return r.body.sessionId;
    };
    const id = await connect();
    const run = async (sql, opts = {}) => (await call('/query', { sql, ...opts }, opts.id || id)).body;

    await t.test('refuses requests without a session', async () => {
        const r = await call('/query', { sql: 'select 1' });
        assert.equal(r.status, 401);
        assert.equal(r.body.code, 'NOT_CONNECTED');
    });

    await t.test('bad input is a 4xx, not a crash', async () => {
        assert.equal((await call('/connect', '{bad', null, true)).status, 400);
        assert.equal((await call('/nope')).status, 404);
        assert.equal((await call('/query', { sql: 5 }, id)).status, 400);
        assert.equal((await call('/columns', undefined, id)).status, 400);
        const r = await call('/connect', { host: 'localhost', port: 1 });
        assert.equal(r.status, 400);
        assert.match(r.body.error, /Nothing is accepting connections/);
    });

    await t.test('keeps values exactly as PostgreSQL prints them', async () => {
        const { results: [r] } = await run(
            `select date '2024-01-01' d, 9007199254740993::int8 n, interval '1 day' i, '{"a":1}'::jsonb j, null x, 1 as d`);
        assert.deepEqual(r.columns.map((c) => c.name), ['d', 'n', 'i', 'j', 'x', 'd']);
        assert.deepEqual(r.rows, [['2024-01-01', '9007199254740993', '1 day', '{"a": 1}', null, '1']]);
    });

    await t.test('returns one result per statement', async () => {
        const { results } = await run('select 1; select 2 as two; create temp table tt(id int); insert into tt values (1),(2)');
        assert.deepEqual(results.map((r) => [r.command, r.rowCount]), [['SELECT', 1], ['SELECT', 1], ['CREATE TABLE', null], ['INSERT', 2]]);
        assert.equal((await run('select * from tt')).results[0].rows.length, 2, 'temp table persists');
        assert.deepEqual((await run('-- nothing')).results, []);
    });

    await t.test('row limit stops large results; writes still complete', async () => {
        const big = (await run('select generate_series(1,100000000)', { maxRows: 10 })).results[0];
        assert.equal(big.rows.length, 10);
        assert.equal(big.truncated, true);
        assert.equal((await run('select generate_series(1,10)', { maxRows: 10 })).results[0].truncated, false);
        assert.equal((await run('select 1; select generate_series(1,50)', { maxRows: 10 })).results[1].truncated, true);
        await run('create temp table w(id int)');
        await run('insert into w select generate_series(1,100) returning id', { maxRows: 10 });
        assert.deepEqual((await run('select count(*) from w')).results[0].rows, [['100']]);
    });

    await t.test('transactions stay on one connection and report their state', async () => {
        await run('create temp table x(id int)');
        assert.equal((await run('BEGIN')).transaction, 'T');
        await run('insert into x values (1)');
        const bad = await run('select nope');
        assert.equal(bad.transaction, 'E');
        assert.equal(bad.position, 8);
        assert.equal((await run('ROLLBACK')).transaction, 'I');
        assert.deepEqual((await run('select count(*) from x')).results[0].rows, [['0']]);
    });

    await t.test('constraint errors raised at commit are not swallowed', async () => {
        await run('create temp table u(id int unique deferrable initially deferred)');
        assert.match((await run('insert into u values (1),(1)')).error, /duplicate key/);
        assert.deepEqual((await run('select count(*) from u')).results[0].rows, [['0']]);
    });

    await t.test('COPY', async () => {
        await run('create temp table c(id int)');
        assert.match((await run('copy c from stdin')).error, /COPY/);
        assert.match((await run('select 1; copy c from stdin')).error, /COPY/);
        assert.deepEqual((await run('copy (select 1, 2) to stdout')).results[0].rows, [['1\t2']]);
        assert.deepEqual((await run('select 1')).results[0].rows, [['1']]);
    });

    await t.test('notices are returned', async () => {
        assert.deepEqual((await run("do $$ begin raise notice 'hi; there'; end $$")).notices, ['NOTICE: hi; there']);
    });

    await t.test('explorer covers every schema and awkward names', async () => {
        await run('drop schema if exists "How Dah" cascade; create schema "How Dah"; create table "How Dah"."Ta/ble?"(id int primary key, "N" varchar(5) not null); create view "How Dah".v as select 1 a');
        const { body: tables } = await call('/tables', undefined, id);
        assert.ok(tables.some((x) => x.schema === 'How Dah' && x.name === 'v' && x.kind === 'view'));
        assert.ok(!tables.some((x) => x.schema.startsWith('pg_')));
        const { body: cols } = await call(`/columns?schema=${encodeURIComponent('How Dah')}&table=${encodeURIComponent('Ta/ble?')}`, undefined, id);
        assert.deepEqual(cols, [
            { name: 'id', type: 'integer', notNull: true, primaryKey: true },
            { name: 'N', type: 'character varying(5)', notNull: true, primaryKey: false },
        ]);
        await run('drop schema "How Dah" cascade');
    });

    await t.test('a running query can be cancelled; a second one is refused', async () => {
        const slow = run('select pg_sleep(20)');
        await new Promise((r) => setTimeout(r, 200));
        assert.match((await run('select 1')).error, /already running/);
        assert.equal((await call('/cancel', {}, id)).body.cancelled, true);
        assert.match((await slow).error, /cancel/);
        assert.deepEqual((await run('select 1')).results[0].rows, [['1']]);
    });

    await t.test('sessions are isolated from each other', async () => {
        const other = await connect();
        await run("set application_name = 'mine'");
        assert.notEqual((await run('show application_name', { id: other })).results[0].rows[0][0], 'mine');
        await call('/disconnect', {}, other);
        assert.equal((await call('/tables', undefined, other)).status, 401);
        assert.equal((await run('select 1')).error, undefined);
    });

    await t.test('disconnecting during a query does not hang', async () => {
        const other = await connect();
        const slow = run('select pg_sleep(20)', { id: other });
        await new Promise((r) => setTimeout(r, 200));
        const started = Date.now();
        await call('/disconnect', {}, other);
        assert.ok(Date.now() - started < 4000);
        assert.ok((await slow).error);
    });

    await t.test('recovers when the server kills the connection', async () => {
        const other = await connect();
        assert.ok((await run('select pg_terminate_backend(pg_backend_pid())', { id: other })).error);
        const again = await run('select 1', { id: other });
        assert.deepEqual(again.results[0].rows, [['1']]);
        assert.match(again.notices[0], /reopened/);
    });

    await t.test('SSH tunnel', async () => {
        const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'pkcs1', format: 'pem' } });
        const clients = new Set();
        const ssh = new Server({ hostKeys: [privateKey] }, (client) => {
            clients.add(client);
            client.on('error', () => {});
            client.on('authentication', (ctx) => (ctx.method === 'password' && ctx.password === 'pw' ? ctx.accept() : ctx.reject(['password'])));
            client.on('ready', () => client.on('session', (_a, reject) => reject()));
            client.on('tcpip', (accept, reject, info) => {
                const s = net.connect(info.destPort, info.destIP);
                s.once('error', () => reject());
                s.once('connect', () => { const c = accept(); c.on('error', () => {}); s.on('error', () => {}); s.pipe(c).pipe(s); });
            });
        });
        await new Promise((r) => ssh.listen(0, '127.0.0.1', r));
        const cfg = { host: '127.0.0.1', port: ssh.address().port, user: 'u', password: 'pw' };

        const viaSsh = await connect({ ssh: cfg });
        assert.deepEqual((await run('select 1', { id: viaSsh })).results[0].rows, [['1']]);

        const wrong = await call('/connect', { connectionString: url, ssh: { ...cfg, password: 'no' } });
        assert.match(wrong.body.error, /rejected this user/);
        const unreachable = await call('/connect', { host: '127.0.0.1', port: 1, ssh: cfg });
        assert.match(unreachable.body.error, /SSH connected, but/);

        // The tunnel dropping must neither crash the process nor leave a zombie session.
        for (const c of clients) c.end();
        await new Promise((r) => setTimeout(r, 300));
        assert.equal((await call('/tables', undefined, viaSsh)).status, 401);
        ssh.close();
    });
});
