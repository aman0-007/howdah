const builtins = require('pg-types/lib/builtins');

const TYPE_NAMES = new Map(Object.entries(builtins).map(([name, oid]) => [oid, name.toLowerCase()]));
const COPY = /^(?:\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)*copy\b/i;
const MAX_RESULT_BYTES = 64 * 1024 * 1024;

/**
 * True when the text holds more than one statement. Understands quotes, dollar
 * quoting and (nested) comments.
 */
function hasMultipleStatements(sql) {
    let ended = false;
    let i = 0;
    while (i < sql.length) {
        const ch = sql[i];
        const two = sql.substr(i, 2);
        if (/\s/.test(ch)) { i++; continue; }
        if (two === '--') {
            const nl = sql.indexOf('\n', i);
            if (nl === -1) return false;
            i = nl + 1;
            continue;
        }
        if (two === '/*') {
            let depth = 1;
            i += 2;
            while (i < sql.length && depth) {
                const t = sql.substr(i, 2);
                if (t === '/*') { depth++; i += 2; } else if (t === '*/') { depth--; i += 2; } else i++;
            }
            continue;
        }
        if (ch === ';') { ended = true; i++; continue; }
        if (ended) return true;

        if (ch === "'" || ch === '"') {
            const escapes = ch === "'" && /[eE]/.test(sql[i - 1] || '') && !/[\w$]/.test(sql[i - 2] || '');
            i++;
            while (i < sql.length) {
                if (escapes && sql[i] === '\\') { i += 2; continue; }
                if (sql[i] === ch) {
                    if (sql[i + 1] === ch) { i += 2; continue; }
                    break;
                }
                i++;
            }
            i++;
            continue;
        }
        if (ch === '$' && !/[\w$]/.test(sql[i - 1] || '')) {
            const tag = /^\$(?:[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*)?\$/.exec(sql.slice(i, i + 80));
            if (tag) {
                const end = sql.indexOf(tag[0], i + tag[0].length);
                if (end === -1) return false;
                i = end + tag[0].length;
                continue;
            }
        }
        i++;
    }
    return false;
}

/**
 * Runs SQL text and keeps every value exactly as PostgreSQL prints it, so dates,
 * bigints, json and intervals are never reinterpreted on the way through.
 *
 * A single statement uses the extended protocol, whose Execute message takes a row
 * limit: the server stops there instead of sending the whole table. Scripts need the
 * simple protocol, where rows past the limit are received and dropped.
 */
class Statement {
    constructor(text, maxRows) {
        this.text = text;
        this.maxRows = maxRows;
        // COPY FROM STDIN loses protocol sync if anything is queued behind it.
        this.simple = COPY.test(text) || hasMultipleStatements(text);
        this.results = [];
        this.current = null;
        this.copyIn = false;
        this.promise = new Promise((resolve, reject) => {
            this.resolve = resolve;
            this.reject = reject;
        });
    }

    submit(con) {
        if (this.simple) {
            con.query(this.text);
            return;
        }
        con.stream.cork();
        con.parse({ text: this.text });
        con.bind({});
        con.describe({ type: 'P', name: '' });
        con.execute({ portal: '', rows: this.maxRows + 1 });
        // A suspended portal would keep the table "in use" inside a transaction.
        con.close({ type: 'P', name: '' });
        con.sync();
        con.stream.uncork();
    }

    start(columns) {
        this.current = { command: null, rowCount: null, columns, rows: [], truncated: false, bytes: 0 };
        return this.current;
    }

    finish() {
        const { bytes, ...result } = this.current || this.start([]);
        this.results.push(result);
        this.current = null;
    }

    addRow(values) {
        const result = this.current;
        if (result.truncated) return;
        if (result.rows.length >= this.maxRows || result.bytes > MAX_RESULT_BYTES) {
            result.truncated = true;
            return;
        }
        for (const value of values) if (value !== null) result.bytes += value.length;
        result.rows.push(values);
    }

    handleRowDescription(msg) {
        this.start(msg.fields.map((f) => ({
            name: f.name,
            type: TYPE_NAMES.get(f.dataTypeID) || null,
        })));
    }

    handleDataRow(msg) { this.addRow(msg.fields); }

    handlePortalSuspended() {
        this.current.command = 'SELECT';
        this.finish();
    }

    handleCommandComplete(msg) {
        if (!this.current) this.start([]);
        const tag = /^(.*?)(?: \d+)?(?: (\d+))?$/.exec(msg.text);
        this.current.command = tag[1];
        const count = /(\d+)$/.exec(msg.text);
        this.current.rowCount = count ? Number(count[1]) : null;
        this.finish();
    }

    handleEmptyQuery() {}

    handleCopyInResponse(con) {
        this.copyIn = true;
        con.sendCopyFail('not supported');
    }

    handleCopyData(msg) {
        if (!this.current) this.start([{ name: 'copy', type: 'text' }]);
        this.addRow([new TextDecoder().decode(msg.chunk).replace(/\n$/, '')]);
    }

    handleError(err) {
        if (this.copyIn) err.message = 'COPY ... FROM STDIN needs a data stream, which this editor does not have. Use INSERT, or COPY from a file on the server.';
        err.completed = this.results.length;
        this.reject(err);
    }

    handleReadyForQuery() {
        this.resolve(this.results);
    }
}

module.exports = { Statement, hasMultipleStatements };
