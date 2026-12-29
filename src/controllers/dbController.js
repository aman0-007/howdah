const sessions = require('../db/sessions');
const { ConfigError } = require('../db/config');

const DEFAULT_ROWS = 1000;
const MAX_ROWS = 50000;

exports.connect = async (req, res) => {
    try {
        res.json(await sessions.open(req.body));
    } catch (err) {
        if (!(err instanceof ConfigError)) throw err;
        res.status(400).json({ error: err.message });
    }
};

exports.disconnect = async (req, res) => {
    await sessions.get(req.get('x-session-id'))?.close();
    res.json({ success: true });
};

exports.requireSession = (req, res, next) => {
    req.db = sessions.get(req.get('x-session-id'));
    if (!req.db) return res.status(401).json({ error: 'Not connected to a database.', code: 'NOT_CONNECTED' });
    next();
};

const fail = (res, err) => res.status(err.status || 400).json({ error: err.message || 'The database connection failed.' });

exports.getTables = async (req, res) => {
    try {
        const { rows } = await req.db.pool.query(`
            SELECT n.nspname AS schema, c.relname AS name,
                   CASE c.relkind WHEN 'v' THEN 'view' WHEN 'm' THEN 'materialized view'
                                  WHEN 'f' THEN 'foreign table' ELSE 'table' END AS kind
            FROM pg_catalog.pg_class c
            JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
            WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f')
              AND NOT c.relispartition
              AND n.nspname <> 'information_schema'
              AND n.nspname NOT LIKE 'pg\\_%'
              AND has_schema_privilege(n.oid, 'USAGE')
            ORDER BY n.nspname <> 'public', n.nspname, c.relname`);
        res.json(rows);
    } catch (err) {
        fail(res, err);
    }
};

exports.getColumns = async (req, res) => {
    const { schema, table } = req.query;
    if (typeof schema !== 'string' || typeof table !== 'string') {
        return res.status(400).json({ error: 'schema and table are required.' });
    }
    try {
        const { rows } = await req.db.pool.query(`
            SELECT a.attname AS name,
                   format_type(a.atttypid, a.atttypmod) AS type,
                   a.attnotnull AS "notNull",
                   EXISTS (SELECT 1 FROM pg_catalog.pg_index i
                           WHERE i.indrelid = a.attrelid AND i.indisprimary AND a.attnum = ANY (i.indkey)) AS "primaryKey"
            FROM pg_catalog.pg_attribute a
            JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
            JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = $1 AND c.relname = $2 AND a.attnum > 0 AND NOT a.attisdropped
            ORDER BY a.attnum`, [schema, table]);
        res.json(rows);
    } catch (err) {
        fail(res, err);
    }
};

exports.executeQuery = async (req, res) => {
    const { sql, maxRows } = req.body || {};
    if (typeof sql !== 'string' || !sql.trim()) return res.status(400).json({ error: 'There is no SQL to run.' });
    const limit = Number.isInteger(maxRows) && maxRows > 0 ? Math.min(maxRows, MAX_ROWS) : DEFAULT_ROWS;

    let outcome;
    try {
        outcome = await req.db.run(sql, limit);
    } catch (err) {
        return fail(res, err);
    }
    const { error, ...rest } = outcome;
    if (!error) return res.json(rest);
    res.status(400).json({
        ...rest,
        error: error.message || 'The database connection failed.',
        code: error.code,
        detail: error.detail,
        hint: error.hint,
        position: error.position ? Number(error.position) : undefined,
        completed: error.completed,
    });
};

exports.cancelQuery = async (req, res) => {
    try {
        res.json({ cancelled: await req.db.cancel() });
    } catch (err) {
        fail(res, err);
    }
};
