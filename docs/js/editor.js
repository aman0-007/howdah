import { $ } from './dom.js';
import { getPref, setPref } from './store.js';

let cm;
let errorMark = null;
const GENERATED = /^SELECT \* FROM .+ LIMIT 100;$/;

export function init(onRun) {
    cm = window.CodeMirror.fromTextArea($('sql-input'), {
        mode: 'text/x-pgsql',
        theme: 'howdah',
        lineNumbers: true,
        indentUnit: 4,
        matchBrackets: true,
        autoCloseBrackets: true,
        placeholder: 'Write SQL here, or pick a table from the explorer.',
        screenReaderLabel: 'SQL editor',
        extraKeys: {
            'Ctrl-Enter': onRun,
            'Cmd-Enter': onRun,
            Tab: (editor) => (editor.somethingSelected() ? editor.indentSelection('add') : editor.execCommand('insertSoftTab')),
            'Shift-Tab': (editor) => editor.indentSelection('subtract'),
            // Tab indents, so keyboard users need another way out of the editor.
            Esc: () => $('run-btn').focus(),
        },
    });
    cm.setValue(getPref('draft', ''));
    cm.clearHistory();
    let timer;
    cm.on('change', () => {
        clearError();
        clearTimeout(timer);
        timer = setTimeout(() => setPref('draft', cm.getValue()), 400);
    });
    new ResizeObserver(() => cm.refresh()).observe(cm.getWrapperElement().parentElement);
}

/** The selection when there is one, otherwise everything; with where it starts, for errors. */
export function getRunnable() {
    const selection = cm.getSelection();
    return selection.trim()
        ? { sql: selection, offset: cm.indexFromPos(cm.getCursor('from')) }
        : { sql: cm.getValue(), offset: 0 };
}

/** Shows generated SQL, but never at the cost of something the user typed. */
export function offer(sql) {
    const current = cm.getValue();
    if (current.trim() && !GENERATED.test(current.trim())) return false;
    cm.setValue(sql);
    return true;
}

export function clearError() {
    errorMark?.clear();
    errorMark = null;
}

/** position: 1-based, in characters, as PostgreSQL reports it. */
export function markError(sql, offset, position) {
    const units = Array.from(sql).slice(0, position - 1).join('').length;
    const from = cm.posFromIndex(offset + units);
    const rest = cm.getLine(from.line).slice(from.ch);
    const length = /^[\w$]+/.exec(rest)?.[0].length || 1;
    clearError();
    errorMark = cm.markText(from, { line: from.line, ch: from.ch + length }, { className: 'sql-error' });
    cm.scrollIntoView(from, 40);
    return `line ${from.line + 1}, column ${from.ch + 1}`;
}
