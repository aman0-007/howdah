const sessions = require('../db/sessions');
const catalog = require('../db/catalog');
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
        const { rows } = await req.db.pool.query(catalog.TABLES);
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
        const { rows } = await req.db.pool.query(catalog.COLUMNS, [schema, table]);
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
