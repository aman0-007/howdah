var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/pg-types/lib/builtins.js
var require_builtins = __commonJS({
  "node_modules/pg-types/lib/builtins.js"(exports, module) {
    module.exports = {
      BOOL: 16,
      BYTEA: 17,
      CHAR: 18,
      INT8: 20,
      INT2: 21,
      INT4: 23,
      REGPROC: 24,
      TEXT: 25,
      OID: 26,
      TID: 27,
      XID: 28,
      CID: 29,
      JSON: 114,
      XML: 142,
      PG_NODE_TREE: 194,
      SMGR: 210,
      PATH: 602,
      POLYGON: 604,
      CIDR: 650,
      FLOAT4: 700,
      FLOAT8: 701,
      ABSTIME: 702,
      RELTIME: 703,
      TINTERVAL: 704,
      CIRCLE: 718,
      MACADDR8: 774,
      MONEY: 790,
      MACADDR: 829,
      INET: 869,
      ACLITEM: 1033,
      BPCHAR: 1042,
      VARCHAR: 1043,
      DATE: 1082,
      TIME: 1083,
      TIMESTAMP: 1114,
      TIMESTAMPTZ: 1184,
      INTERVAL: 1186,
      TIMETZ: 1266,
      BIT: 1560,
      VARBIT: 1562,
      NUMERIC: 1700,
      REFCURSOR: 1790,
      REGPROCEDURE: 2202,
      REGOPER: 2203,
      REGOPERATOR: 2204,
      REGCLASS: 2205,
      REGTYPE: 2206,
      UUID: 2950,
      TXID_SNAPSHOT: 2970,
      PG_LSN: 3220,
      PG_NDISTINCT: 3361,
      PG_DEPENDENCIES: 3402,
      TSVECTOR: 3614,
      TSQUERY: 3615,
      GTSVECTOR: 3642,
      REGCONFIG: 3734,
      REGDICTIONARY: 3769,
      JSONB: 3802,
      REGNAMESPACE: 4089,
      REGROLE: 4096
    };
  }
});

// src/db/statement.js
var require_statement = __commonJS({
  "src/db/statement.js"(exports, module) {
    var builtins = require_builtins();
    var TYPE_NAMES = new Map(Object.entries(builtins).map(([name, oid]) => [oid, name.toLowerCase()]));
    var COPY = /^(?:\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)*copy\b/i;
    var MAX_RESULT_BYTES = 64 * 1024 * 1024;
    function hasMultipleStatements(sql) {
      let ended = false;
      let i = 0;
      while (i < sql.length) {
        const ch = sql[i];
        const two = sql.substr(i, 2);
        if (/\s/.test(ch)) {
          i++;
          continue;
        }
        if (two === "--") {
          const nl = sql.indexOf("\n", i);
          if (nl === -1) return false;
          i = nl + 1;
          continue;
        }
        if (two === "/*") {
          let depth = 1;
          i += 2;
          while (i < sql.length && depth) {
            const t = sql.substr(i, 2);
            if (t === "/*") {
              depth++;
              i += 2;
            } else if (t === "*/") {
              depth--;
              i += 2;
            } else i++;
          }
          continue;
        }
        if (ch === ";") {
          ended = true;
          i++;
          continue;
        }
        if (ended) return true;
        if (ch === "'" || ch === '"') {
          const escapes = ch === "'" && /[eE]/.test(sql[i - 1] || "") && !/[\w$]/.test(sql[i - 2] || "");
          i++;
          while (i < sql.length) {
            if (escapes && sql[i] === "\\") {
              i += 2;
              continue;
            }
            if (sql[i] === ch) {
              if (sql[i + 1] === ch) {
                i += 2;
                continue;
              }
              break;
            }
            i++;
          }
          i++;
          continue;
        }
        if (ch === "$" && !/[\w$]/.test(sql[i - 1] || "")) {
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
    var Statement2 = class {
      constructor(text, maxRows) {
        this.text = text;
        this.maxRows = maxRows;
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
        con.describe({ type: "P", name: "" });
        con.execute({ portal: "", rows: this.maxRows + 1 });
        con.close({ type: "P", name: "" });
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
          type: TYPE_NAMES.get(f.dataTypeID) || null
        })));
      }
      handleDataRow(msg) {
        this.addRow(msg.fields);
      }
      handlePortalSuspended() {
        this.current.command = "SELECT";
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
      handleEmptyQuery() {
      }
      handleCopyInResponse(con) {
        this.copyIn = true;
        con.sendCopyFail("not supported");
      }
      handleCopyData(msg) {
        if (!this.current) this.start([{ name: "copy", type: "text" }]);
        this.addRow([new TextDecoder().decode(msg.chunk).replace(/\n$/, "")]);
      }
      handleError(err) {
        if (this.copyIn) err.message = "COPY ... FROM STDIN needs a data stream, which this editor does not have. Use INSERT, or COPY from a file on the server.";
        err.completed = this.results.length;
        this.reject(err);
      }
      handleReadyForQuery() {
        this.resolve(this.results);
      }
    };
    module.exports = { Statement: Statement2, hasMultipleStatements };
  }
});

// src/db/catalog.js
var require_catalog = __commonJS({
  "src/db/catalog.js"(exports) {
    exports.TABLES = `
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
    ORDER BY n.nspname <> 'public', n.nspname, c.relname`;
    exports.COLUMNS = `
    SELECT a.attname AS name,
           format_type(a.atttypid, a.atttypmod) AS type,
           a.attnotnull AS "notNull",
           EXISTS (SELECT 1 FROM pg_catalog.pg_index i
                   WHERE i.indrelid = a.attrelid AND i.indisprimary AND a.attnum = ANY (i.indkey)) AS "primaryKey"
    FROM pg_catalog.pg_attribute a
    JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = $1 AND c.relname = $2 AND a.attnum > 0 AND NOT a.attisdropped
    ORDER BY a.attnum`;
  }
});

// demo/worker.js
var import_statement = __toESM(require_statement());
var import_catalog = __toESM(require_catalog());
import { PGlite, protocol } from "https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.6.4/dist/index.js";

// demo/seed.sql
var seed_default = "CREATE TABLE customers (\n    id serial PRIMARY KEY,\n    name text NOT NULL,\n    email varchar(120) NOT NULL UNIQUE,\n    city text NOT NULL,\n    joined date NOT NULL,\n    preferences jsonb\n);\n\nCREATE TABLE products (\n    id serial PRIMARY KEY,\n    name text NOT NULL,\n    origin text NOT NULL,\n    price numeric(8,2) NOT NULL CHECK (price > 0),\n    stock integer NOT NULL DEFAULT 0,\n    tags text[]\n);\n\nCREATE TABLE orders (\n    id bigserial PRIMARY KEY,\n    customer_id integer NOT NULL REFERENCES customers,\n    status text NOT NULL,\n    placed_at timestamptz NOT NULL,\n    note text\n);\n\nCREATE TABLE order_items (\n    order_id bigint REFERENCES orders ON DELETE CASCADE,\n    product_id integer REFERENCES products,\n    quantity integer NOT NULL,\n    unit_price numeric(8,2) NOT NULL,\n    PRIMARY KEY (order_id, product_id)\n);\n\nINSERT INTO products (name, origin, price, stock, tags) VALUES\n    ('Green cardamom', 'Idukki', 420, 85, '{whole,sweet}'),\n    ('Tellicherry pepper', 'Kannur', 310, 140, '{whole,hot}'),\n    ('Kashmiri saffron', 'Pampore', 690, 12, '{premium}'),\n    ('Lakadong turmeric', 'Jaintia Hills', 180, 220, '{ground}'),\n    ('Byadgi chilli', 'Haveri', 150, 310, '{whole,hot}'),\n    ('Guntur chilli', 'Guntur', 130, 290, '{whole,hot}'),\n    ('Ceylon cinnamon', 'Galle', 260, 64, '{whole,sweet}'),\n    ('Malabar cloves', 'Wayanad', 340, 71, '{whole}'),\n    ('Nutmeg', 'Thrissur', 295, 58, '{whole,sweet}'),\n    ('Unjha cumin', 'Unjha', 120, 400, '{whole}'),\n    ('Coriander seed', 'Kota', 80, 510, '{whole}'),\n    ('Star anise', 'Arunachal', 275, 0, NULL);\n\nINSERT INTO customers (name, email, city, joined, preferences)\nSELECT f || ' ' || l, lower(f || '.' || l) || '@example.com',\n       (ARRAY['Mumbai','Pune','Bengaluru','Delhi','Kochi','Chennai','Jaipur','Kolkata'])[1 + (n * 5) % 8],\n       date '2025-01-01' + (n * 37) % 700,\n       CASE WHEN n % 4 = 0 THEN NULL ELSE jsonb_build_object('newsletter', n % 3 = 0, 'heat', (ARRAY['mild','medium','hot'])[1 + n % 3]) END\nFROM (SELECT f, l, (row_number() OVER (ORDER BY fo * 7 % 12, lo))::int AS n\n      FROM unnest(ARRAY['Asha','Rohan','Meera','Kabir','Leela','Arjun','Nisha','Dev','Tara','Vikram','Isha','Farhan']) WITH ORDINALITY a(f, fo),\n           unnest(ARRAY['Rao','Patil','Menon','Shah','Iyer','Khan','Das','Gill','Bose','Nair']) WITH ORDINALITY b(l, lo)) people;\n\nINSERT INTO orders (customer_id, status, placed_at, note)\nSELECT 1 + (n * 47) % 120,\n       (ARRAY['delivered','delivered','delivered','shipped','packing','cancelled'])[1 + (n * 7) % 6],\n       timestamptz '2026-01-02 09:15+05:30' + n * interval '6 hours 47 minutes',\n       CASE WHEN n % 9 = 0 THEN 'Gift wrap, please' END\nFROM generate_series(1, 1200) n;\n\nINSERT INTO order_items\nSELECT o.id, p.id, 1 + (hashint8(o.id * 31 + p.id) & 65535) % 4, p.price\nFROM orders o JOIN products p ON p.id = 1 + o.id % 12 OR (hashint8(o.id * 100 + p.id) & 65535) % (4 + p.id % 5) = 0;\n\nCREATE SCHEMA reports;\nCREATE VIEW reports.monthly_sales AS\nSELECT date_trunc('month', o.placed_at)::date AS month,\n       count(DISTINCT o.id) AS orders,\n       sum(i.quantity * i.unit_price) AS revenue\nFROM public.orders o JOIN public.order_items i ON i.order_id = o.id\nWHERE o.status <> 'cancelled'\nGROUP BY 1 ORDER BY 1;\n\nCREATE VIEW reports.low_stock AS SELECT name, stock FROM public.products WHERE stock < 60 ORDER BY stock;\n";

// demo/worker.js
var { serialize } = protocol;
var db;
var ready;
var HANDLERS = {
  rowDescription: "handleRowDescription",
  dataRow: "handleDataRow",
  portalSuspended: "handlePortalSuspended",
  commandComplete: "handleCommandComplete",
  copyData: "handleCopyData"
};
function recorder() {
  const chunks = [];
  const con = { stream: { cork() {
  }, uncork() {
  } } };
  for (const name of ["query", "parse", "bind", "describe", "execute", "close", "sync"]) {
    con[name] = (arg) => chunks.push(serialize[name](arg));
  }
  con.bytes = async () => new Uint8Array(await new Blob(chunks).arrayBuffer());
  return con;
}
async function query(sql, maxRows) {
  if (/^\s*copy\b[^;]*\bfrom\s+stdin\b/i.test(sql)) throw new Error("COPY ... FROM STDIN is not available in the demo.");
  const statement = new import_statement.Statement(sql, maxRows);
  const con = recorder();
  statement.submit(con);
  const started = performance.now();
  const { messages } = await db.execProtocol(await con.bytes(), { throwOnError: false });
  const outcome = { durationMs: performance.now() - started, notices: [], transaction: "I" };
  let error = null;
  for (const message2 of messages) {
    if (message2.name === "notice") outcome.notices.push(`${message2.severity}: ${message2.message}`);
    else if (message2.name === "error") error ??= message2;
    else if (message2.name === "readyForQuery") outcome.transaction = message2.status;
    else if (HANDLERS[message2.name]) statement[HANDLERS[message2.name]](message2);
  }
  if (!error) return { ...outcome, results: statement.results };
  const { message, code, detail, hint, position } = error;
  throw { ...outcome, error: message, code, detail, hint, position: position && Number(position), completed: statement.results.length };
}
var methods = {
  async connect() {
    ready = PGlite.create().then(async (created) => {
      await created.exec(seed_default);
      db = created;
    });
    await ready;
    const { rows: [{ version }] } = await db.query("SELECT current_setting('server_version') AS version");
    return { database: "spice_shop", user: "demo", host: "your browser", version, encrypted: false, ssh: null };
  },
  tables: async () => (await db.query(import_catalog.TABLES)).rows,
  columns: async (schema, table) => (await db.query(import_catalog.COLUMNS, [schema, table])).rows,
  query
};
self.onmessage = async ({ data: { id, method, args } }) => {
  try {
    if (method !== "connect") await ready;
    self.postMessage({ id, result: await methods[method](...args) });
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? { error: err.message } : err });
  }
};
