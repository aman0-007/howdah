import { $, el, plural } from './dom.js';
import { createGrid } from './grid.js';

let active = null;

const formatTime = (ms) => (ms < 1000 ? `${Math.max(1, Math.round(ms))} ms` : `${(ms / 1000).toFixed(2)} s`);

function describe(result) {
    if (result.columns.length) {
        return result.truncated ? `First ${plural(result.rows.length, 'row')}, more available` : plural(result.rows.length, 'row');
    }
    return result.rowCount === null ? `${result.command} done` : `${result.command}: ${plural(result.rowCount, 'row')} affected`;
}

function setNotices(notices = []) {
    $('notices').hidden = !notices.length;
    $('notices').textContent = notices.join('\n');
}

function message(title, text, className = '') {
    return el('div', { className: `empty ${className}` }, el('strong', { textContent: title }), text ? el('p', { textContent: text }) : null);
}

function setStatus(text) { $('results-status').textContent = text; }

export const getActive = () => active;

export function showIdle() {
    active = null;
    $('result-tabs').hidden = true;
    $('export-actions').hidden = true;
    setNotices();
    setStatus('');
    $('results-body').replaceChildren(message('No results yet', 'Run a query, or pick a table to see its rows.'));
}

/** Keeps earlier results out of the way and counts up while the query runs. */
export function showRunning() {
    showIdle();
    $('results-body').replaceChildren();
    const started = performance.now();
    setStatus('Running…');
    const timer = setInterval(() => setStatus(`Running… ${Math.floor((performance.now() - started) / 1000)} s`), 1000);
    return () => clearInterval(timer);
}

export function show({ results, notices, durationMs }, source) {
    setNotices(notices);
    const time = formatTime(durationMs);
    const tabs = $('result-tabs');

    const open = (index) => {
        active = results[index];
        [...tabs.children].forEach((tab, i) => {
            tab.setAttribute('aria-selected', String(i === index));
            tab.tabIndex = i === index ? 0 : -1;
        });
        setStatus([source, describe(active), time].filter(Boolean).join(' · '));
        $('export-actions').hidden = !active.columns.length;
        $('results-body').replaceChildren(
            !active.columns.length ? message(describe(active))
                : active.rows.length ? createGrid(active)
                    : message('No rows', `Columns: ${active.columns.map((c) => c.name).join(', ')}`));
    };

    if (!results.length) {
        setStatus(time);
        $('results-body').replaceChildren(message('Nothing to run', 'The text only contains comments or empty statements.'));
        return;
    }
    tabs.hidden = results.length < 2;
    tabs.replaceChildren(...(results.length < 2 ? [] : results.map((r, i) => {
        const tab = el('button', { type: 'button', role: 'tab', textContent: `${i + 1} ${r.command}` });
        tab.addEventListener('click', () => open(i));
        tab.addEventListener('keydown', (event) => {
            const next = { ArrowRight: i + 1, ArrowLeft: i - 1 }[event.key];
            if (next === undefined || !results[next]) return;
            open(next);
            tabs.children[next].focus();
        });
        return tab;
    })));
    // Land on the last statement that returned rows; that is usually the one of interest.
    const last = results.findLastIndex((r) => r.columns.length);
    open(last === -1 ? results.length - 1 : last);
}

export function showError(error, where) {
    active = null;
    setNotices(error.notices);
    $('result-tabs').hidden = true;
    $('export-actions').hidden = true;
    const cancelled = error.code === '57014';
    setStatus(cancelled ? 'Stopped' : ['Failed', where].filter(Boolean).join(' · '));
    const more = [error.detail, error.hint && `Hint: ${error.hint}`,
        error.completed ? `Failed at statement ${error.completed + 1}. Unless the script used its own COMMIT, the earlier statements were undone.` : null];
    const box = message(cancelled ? 'Query stopped' : error.message, null, cancelled ? '' : 'is-error');
    for (const line of more) if (line) box.append(el('p', { textContent: line }));
    $('results-body').replaceChildren(box);
}
