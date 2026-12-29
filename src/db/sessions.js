const crypto = require('crypto');
const { Client, Pool } = require('pg');
const { openTunnel } = require('./tunnel');
const { Statement } = require('./statement');
const { normalize, explain, ConfigError } = require('./config');

const CONNECT_TIMEOUT = 15000;
const IDLE_LIMIT = 30 * 60 * 1000;
const MAX_SESSIONS = 100;

/** One per browser tab, so two people (or tabs) never share or replace a connection. */
const sessions = new Map();

class Session {
    constructor(pgConfig, tunnel) {
        this.id = crypto.randomBytes(24).toString('hex');
        this.pgConfig = pgConfig;
        this.tunnel = tunnel;
        this.editor = null;
        this.running = false;
        this.notices = [];
        this.closed = false;
        this.lastUsed = Date.now();
        // Explorer look-ups and cancel requests; they must work while a query is running.
        this.pool = new Pool({ ...pgConfig, max: 2, idleTimeoutMillis: 30000, query_timeout: 20000 });
        this.pool.on('error', (err) => console.error('Idle connection lost:', err.message));
    }

    get alive() { return !this.closed && !this.tunnel?.closed; }

    /** User SQL always runs on this one connection, so BEGIN, SET and temp tables persist. */
    async openEditor() {
        const client = new Client(this.pgConfig);
        const drop = () => { if (this.editor === client) this.editor = null; };
        client.on('error', drop);
        client.on('end', drop);
        client.on('notice', (n) => {
            if (this.notices.length < 200) this.notices.push(`${n.severity}: ${n.message}`);
        });
        try {
            await client.connect();
        } catch (err) {
            client.end().catch(() => {});
            throw err;
        }
        this.editor = client;
        return client;
    }

    async run(sql, maxRows) {
        if (this.running) throw Object.assign(new Error('A query is already running.'), { status: 409 });
        this.running = true;
        this.notices = [];
        try {
            if (!this.editor) {
                await this.openEditor();
                this.notices.push('The connection had dropped and was reopened. Any open transaction, SET values and temporary tables were lost.');
            }
            const client = this.editor;
            const statement = new Statement(sql, maxRows);
            const started = process.hrtime.bigint();
            // After an error the server still has to report the transaction state; wait for that.
            const settled = new Promise((resolve) => {
                const done = () => {
                    client.off('drain', done);
                    client.off('end', done);
                    resolve();
                };
                client.on('drain', done);
                client.on('end', done);
            });
            client.query(statement);
            const outcome = await statement.promise.then((results) => ({ results }), (error) => ({ error }));
            await settled;
            return {
                ...outcome,
                durationMs: Number(process.hrtime.bigint() - started) / 1e6,
                notices: this.notices,
                transaction: this.editor ? client.getTransactionStatus() || 'I' : 'I',
            };
        } finally {
            this.running = false;
            this.lastUsed = Date.now();
        }
    }

    async cancel() {
        const pid = this.running && this.editor?.processID;
        if (!pid) return false;
        const { rows } = await this.pool.query('SELECT pg_cancel_backend($1) AS ok', [pid]);
        return rows[0].ok;
    }

    async close() {
        if (this.closed) return;
        this.closed = true;
        sessions.delete(this.id);
        const graceful = (async () => {
            await this.cancel().catch(() => {});
            await Promise.allSettled([this.editor?.end(), this.pool.end()]);
        })();
        let timer;
        await Promise.race([graceful, new Promise((r) => { timer = setTimeout(r, 3000); })]);
        clearTimeout(timer);
        this.editor?.connection?.stream?.destroy();
        this.tunnel?.close();
    }
}

async function open(input) {
    if (sessions.size >= MAX_SESSIONS) throw new ConfigError('Too many open connections. Close another tab and try again.');
    const config = normalize(input);
    const target = { host: config.pg.host, port: config.pg.port };
    const pgConfig = {
        ...config.pg,
        application_name: 'Howdah',
        connectionTimeoutMillis: CONNECT_TIMEOUT,
        keepAlive: true,
    };

    let tunnel = null;
    if (config.ssh) {
        try {
            tunnel = await openTunnel(config.ssh, target.host, target.port);
        } catch (err) {
            throw new ConfigError(`SSH: ${/authentication methods failed/i.test(err.message)
                ? 'the server rejected this user, password or key.'
                : explain(err, config.ssh)}`);
        }
        pgConfig.host = '127.0.0.1';
        pgConfig.port = tunnel.port;
        // Certificates are checked against the real host name, not the tunnel's.
        if (pgConfig.ssl) pgConfig.ssl = { ...(pgConfig.ssl === true ? {} : pgConfig.ssl), servername: target.host };
    }

    let session = new Session(pgConfig, tunnel);
    try {
        try {
            await session.openEditor();
        } catch (err) {
            if (!config.sslOptional || !/does not support SSL/i.test(err.message)) throw err;
            session.pool.end();
            session = new Session({ ...pgConfig, ssl: false }, tunnel);
            await session.openEditor();
        }
        const { rows: [info] } = await session.editor.query(
            "SELECT current_database() AS database, current_user AS user, current_setting('server_version') AS version");
        sessions.set(session.id, session);
        return {
            sessionId: session.id,
            ...info,
            host: target.host,
            port: target.port,
            encrypted: Boolean(session.pgConfig.ssl),
            ssh: config.ssh ? config.ssh.host : null,
        };
    } catch (err) {
        await session.close();
        if (tunnel?.lastError) {
            throw new ConfigError(`SSH connected, but ${target.host}:${target.port} could not be reached from ${config.ssh.host} (${tunnel.lastError.message}).`);
        }
        throw new ConfigError(explain(err, target));
    }
}

function get(id) {
    const session = typeof id === 'string' ? sessions.get(id) : undefined;
    if (!session) return null;
    if (!session.alive) {
        session.close();
        return null;
    }
    session.lastUsed = Date.now();
    return session;
}

const closeAll = () => Promise.all([...sessions.values()].map((s) => s.close()));

setInterval(() => {
    for (const session of sessions.values()) {
        if (!session.alive || (!session.running && Date.now() - session.lastUsed > IDLE_LIMIT)) session.close();
    }
}, 60000).unref();

module.exports = { open, get, closeAll };
