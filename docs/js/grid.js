import { $, el, copyText } from './dom.js';

const NUMERIC = new Set(['int2', 'int4', 'int8', 'float4', 'float8', 'numeric', 'money', 'oid']);
const PREVIEW = 300;
const OVERSCAN = 8;

const preview = (value) => {
    const head = value.length > PREVIEW ? `${value.slice(0, PREVIEW)}…` : value;
    return head.replace(/\r\n|\r|\n/g, ' ↵ ');
};

/** Fixed from the whole result up front, so columns hold still while rows are swapped in and out. */
function columnWidths(result) {
    return result.columns.map((column, i) => {
        let longest = column.name.length;
        for (const row of result.rows) {
            const length = row[i] === null ? 4 : row[i].length;
            if (length > longest) longest = length;
        }
        return Math.min(Math.max(longest, 4), 48);
    });
}

function showCell(column, value) {
    let text = value ?? 'NULL';
    if (value && (column.type === 'json' || column.type === 'jsonb')) {
        // Re-indent only when that cannot change a number too large for JavaScript.
        if (!/\d{16,}|\d[eE.]\d/.test(value)) {
            try { text = JSON.stringify(JSON.parse(value), null, 2); } catch { /* show it as it is */ }
        }
    }
    $('cell-title').textContent = column.type ? `${column.name} · ${column.type}` : column.name;
    $('cell-value').textContent = text;
    $('cell-copy').onclick = () => copyText(value ?? '');
    $('cell-dialog').showModal();
}

export function initCellDialog() {
    const dialog = $('cell-dialog');
    $('cell-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
}

/** Renders only the rows in view, so 50,000 rows scroll like 50. */
export function createGrid(result) {
    const { columns, rows } = result;
    const widths = columnWidths(result);
    const gutter = String(rows.length).length;

    const table = el('table', { className: 'grid', role: 'grid', 'aria-rowcount': rows.length + 1 });
    const colgroup = el('colgroup');
    for (const width of [gutter, ...widths]) {
        const col = el('col');
        col.style.width = `calc(${width}ch + 25px)`;
        colgroup.append(col);
    }
    table.style.width = `calc(${widths.reduce((a, b) => a + b, gutter)}ch + ${(widths.length + 1) * 25}px)`;
    table.append(colgroup, el('thead', {}, el('tr', {},
        el('th', { className: 'row-number', textContent: '#', scope: 'col' }),
        ...columns.map((c) => el('th', {
            textContent: c.name, title: c.type ? `${c.name} (${c.type})` : c.name, scope: 'col',
            className: NUMERIC.has(c.type) ? 'is-number' : '',
        })))));
    const body = el('tbody');
    table.append(body);
    const wrapper = el('div', { className: 'grid-scroll', tabIndex: 0, 'aria-label': 'Query results' }, table);

    let rowHeight = 28;
    let first = -1;
    let last = -1;
    let selected = null;

    const spacer = (height) => {
        const td = el('td', { colSpan: columns.length + 1 });
        td.style.height = `${height}px`;
        return el('tr', { className: 'spacer', 'aria-hidden': 'true' }, td);
    };

    const rowNode = (r) => {
        const tr = el('tr', { 'aria-rowindex': r + 2 }, el('th', { className: 'row-number', textContent: r + 1, scope: 'row' }));
        rows[r].forEach((value, c) => {
            const td = el('td', { textContent: value === null ? 'NULL' : preview(value) });
            td.dataset.c = c;
            td.className = [value === null && 'is-null', NUMERIC.has(columns[c].type) && 'is-number',
                selected?.r === r && selected.c === c && 'is-selected'].filter(Boolean).join(' ');
            tr.append(td);
        });
        tr.dataset.r = r;
        return tr;
    };

    const draw = (force) => {
        const top = Math.max(0, Math.floor(wrapper.scrollTop / rowHeight) - OVERSCAN);
        const bottom = Math.min(rows.length, Math.ceil((wrapper.scrollTop + wrapper.clientHeight) / rowHeight) + OVERSCAN);
        if (!force && top === first && bottom === last) return;
        first = top;
        last = bottom;
        const nodes = [];
        if (top > 0) nodes.push(spacer(top * rowHeight));
        for (let r = top; r < bottom; r++) nodes.push(rowNode(r));
        if (bottom < rows.length) nodes.push(spacer((rows.length - bottom) * rowHeight));
        body.replaceChildren(...nodes);
    };

    const select = (r, c) => {
        selected = { r: Math.min(Math.max(r, 0), rows.length - 1), c: Math.min(Math.max(c, 0), columns.length - 1) };
        const y = selected.r * rowHeight;
        const head = table.tHead.offsetHeight;
        if (y < wrapper.scrollTop) wrapper.scrollTop = y;
        else if (y + rowHeight + head > wrapper.scrollTop + wrapper.clientHeight) wrapper.scrollTop = y + rowHeight + head - wrapper.clientHeight;
        draw(true);
        const cell = body.querySelector('.is-selected');
        if (!cell) return;
        const left = cell.offsetLeft - table.tHead.rows[0].cells[0].offsetWidth;
        const right = cell.offsetLeft + cell.offsetWidth;
        if (left < wrapper.scrollLeft) wrapper.scrollLeft = left;
        else if (right > wrapper.scrollLeft + wrapper.clientWidth) wrapper.scrollLeft = right - wrapper.clientWidth;
    };

    const openSelected = () => selected && showCell(columns[selected.c], rows[selected.r][selected.c]);

    const cellAt = (event) => {
        const td = event.target.closest('td[data-c]');
        return td && { r: Number(td.parentElement.dataset.r), c: Number(td.dataset.c) };
    };
    wrapper.addEventListener('click', (event) => {
        const cell = cellAt(event);
        // Leave the DOM alone while text is being selected, or on the second click of a double-click.
        if (!cell || event.detail > 1 || String(getSelection())) return;
        body.querySelector('.is-selected')?.classList.remove('is-selected');
        event.target.closest('td').classList.add('is-selected');
        selected = cell;
        if (event.pointerType === 'touch') openSelected();
    });
    wrapper.addEventListener('dblclick', (event) => { if (cellAt(event)) openSelected(); });
    wrapper.addEventListener('keydown', (event) => {
        if (!rows.length) return;
        const page = Math.max(1, Math.floor(wrapper.clientHeight / rowHeight) - 2);
        const { r, c } = selected || { r: -1, c: 0 };
        const moves = {
            ArrowDown: [r + 1, c], ArrowUp: [r - 1, c], ArrowLeft: [Math.max(r, 0), c - 1], ArrowRight: [Math.max(r, 0), c + (selected ? 1 : 0)],
            PageDown: [r + page, c], PageUp: [r - page, c], Home: [Math.max(r, 0), 0], End: [Math.max(r, 0), columns.length - 1],
        };
        const mod = event.ctrlKey || event.metaKey;
        if (mod && event.key.toLowerCase() === 'c' && selected && !String(getSelection())) {
            copyText(rows[selected.r][selected.c] ?? '');
        } else if (!mod && moves[event.key]) {
            select(...moves[event.key]);
        } else if (event.key === 'Enter' && !mod) {
            openSelected();
        } else {
            return;
        }
        event.preventDefault();
    });

    let frame = 0;
    const schedule = () => { frame ||= requestAnimationFrame(() => { frame = 0; draw(); }); };
    wrapper.addEventListener('scroll', schedule, { passive: true });
    new ResizeObserver(() => {
        // Row height differs between mouse and touch layouts.
        const actual = parseFloat(getComputedStyle(table).getPropertyValue('--row-height'));
        const changed = actual && actual !== rowHeight;
        if (changed) rowHeight = actual;
        draw(changed);
    }).observe(wrapper);
    return wrapper;
}
