import { $, el, icon } from './dom.js';
import { getColumns } from './api.js';

const expanded = new Set();
const closedSchemas = new Set();
let tables = [];
let onOpen;

const keyOf = (t) => JSON.stringify([t.schema, t.name]);

const SHORT = [
    [/^character varying/, 'varchar'],
    [/^character\b/, 'char'],
    [/^timestamp(\(\d\))? with time zone/, 'timestamptz$1'],
    [/^timestamp(\(\d\))? without time zone/, 'timestamp$1'],
    [/^time(\(\d\))? with time zone/, 'timetz$1'],
    [/^time(\(\d\))? without time zone/, 'time$1'],
    [/^double precision/, 'float8'],
];
const shortType = (type) => SHORT.reduce((t, [from, to]) => t.replace(from, (_m, p) => to.replace('$1', p || '')), type);

async function fillColumns(list, table) {
    list.replaceChildren(el('li', { className: 'tree-note', textContent: 'Loading columns…' }));
    try {
        const columns = await getColumns(table.schema, table.name);
        list.replaceChildren(...(columns.length ? columns.map((c) => el('li', {
            className: 'column',
            title: `${c.name} ${c.type}${c.primaryKey ? ', primary key' : c.notNull ? ', not null' : ', nullable'}`,
        },
        el('span', { className: c.primaryKey ? 'column-name is-key' : 'column-name', textContent: c.name }),
        el('span', { className: 'column-type', textContent: shortType(c.type) })))
            : [el('li', { className: 'tree-note', textContent: 'No columns' })]));
    } catch (error) {
        const retry = el('button', { type: 'button', className: 'link', textContent: 'Try again' });
        retry.addEventListener('click', () => fillColumns(list, table));
        list.replaceChildren(el('li', { className: 'tree-note' }, `${error.message} `, retry));
    }
}

function tableNode(table) {
    const key = keyOf(table);
    const columns = el('ul', { className: 'columns', hidden: true });
    const toggle = el('button', {
        type: 'button', className: 'tree-toggle', 'aria-label': `Columns of ${table.name}`, 'aria-expanded': 'false',
    }, icon('chevron'));
    const setOpen = (open) => {
        columns.hidden = !open;
        toggle.setAttribute('aria-expanded', String(open));
        if (open) {
            expanded.add(key);
            fillColumns(columns, table);
        } else {
            expanded.delete(key);
        }
    };
    toggle.addEventListener('click', () => setOpen(columns.hidden));

    const open = el('button', { type: 'button', className: 'tree-open', title: `${table.name} (${table.kind}). Click to see its rows.` },
        icon(table.kind.includes('view') ? 'view' : 'table'), el('span', { textContent: table.name }));
    open.addEventListener('click', () => onOpen(table));

    if (expanded.has(key)) setOpen(true);
    return el('li', { className: 'tree-table' }, el('div', { className: 'tree-row' }, toggle, open), columns);
}

function render() {
    const query = $('table-filter').value.trim().toLowerCase();
    const shown = tables.filter((t) => `${t.schema}.${t.name}`.toLowerCase().includes(query));
    const root = $('tree');
    if (!shown.length) {
        root.replaceChildren(el('p', {
            className: 'tree-note',
            textContent: tables.length ? 'No tables match this filter.' : 'This database has no tables yet. Create one in the editor and it will show up here.',
        }));
        return;
    }
    const groups = Map.groupBy ? Map.groupBy(shown, (t) => t.schema) : shown.reduce((m, t) => m.set(t.schema, [...(m.get(t.schema) || []), t]), new Map());
    const single = new Set(tables.map((t) => t.schema)).size === 1;
    root.replaceChildren(...[...groups].map(([schema, items]) => {
        const list = el('ul', { className: 'tree-list' }, ...items.map(tableNode));
        if (single) return list;
        const group = el('details', { className: 'schema', open: Boolean(query) || !closedSchemas.has(schema) },
            el('summary', {}, icon('chevron'), el('span', { textContent: schema }), el('small', { textContent: items.length })), list);
        group.addEventListener('toggle', () => {
            if ($('table-filter').value) return;
            if (group.open) closedSchemas.delete(schema); else closedSchemas.add(schema);
        });
        return group;
    }));
}

export function setTables(next) {
    tables = next;
    render();
}

export function showMessage(message) {
    tables = [];
    $('tree').replaceChildren(el('p', { className: 'tree-note', textContent: message }));
}

export function clear() {
    tables = [];
    expanded.clear();
    closedSchemas.clear();
    $('table-filter').value = '';
    $('tree').replaceChildren();
}

export function init(openHandler) {
    onOpen = openHandler;
    let timer;
    $('table-filter').addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(render, 80);
    });
}
