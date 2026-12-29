import { toast, plural } from './dom.js';

const RAW_JSON = new Set(['json', 'jsonb']);
const RAW_NUMBER = new Set(['int2', 'int4', 'float4', 'float8', 'oid']);

/** Duplicate column names (joins) would overwrite each other as JSON keys. */
function uniqueNames(columns) {
    const used = new Set();
    return columns.map(({ name }) => {
        let candidate = name;
        for (let n = 2; used.has(candidate); n++) candidate = `${name}_${n}`;
        used.add(candidate);
        return candidate;
    });
}

// int8 and numeric stay strings: JSON readers would round them.
function jsonValue(value, type) {
    if (value === null) return 'null';
    if (type === 'bool') return value === 't' ? 'true' : 'false';
    if (RAW_JSON.has(type)) return value;
    if (RAW_NUMBER.has(type) && Number.isFinite(Number(value))) return value;
    return JSON.stringify(value);
}

export function toJSON({ columns, rows }) {
    const keys = uniqueNames(columns).map((k) => JSON.stringify(k));
    if (!rows.length) return '[]\n';
    return `[\n${rows.map((row) =>
        `  {${row.map((v, i) => `${keys[i]}: ${jsonValue(v, columns[i].type)}`).join(', ')}}`).join(',\n')}\n]\n`;
}

// NULL becomes an empty field and an empty string becomes "", which is how PostgreSQL's COPY tells them apart.
export function toCSV({ columns, rows }) {
    const field = (v) => (v === null ? '' : v === '' || /[",\r\n]|^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    return `${[columns.map((c) => c.name), ...rows].map((row) => row.map(field).join(',')).join('\r\n')}\r\n`;
}

export function download(result, format) {
    const csv = format === 'csv';
    const blob = new Blob([csv ? toCSV(result) : toJSON(result)], { type: csv ? 'text/csv;charset=utf-8' : 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `howdah-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.${format}`;
    document.body.append(link);
    link.click();
    link.remove();
    // Revoking at once cancels the download in some browsers.
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast(result.truncated
        ? `Exported the first ${plural(result.rows.length, 'row')}. Raise the row limit and run again for more.`
        : `Exported ${plural(result.rows.length, 'row')}`, result.truncated ? 'info' : 'success');
}
