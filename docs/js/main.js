import * as api from './api.js';
import * as store from './store.js';
import * as connectScreen from './connect.js';
import * as editor from './editor.js';
import * as layout from './layout.js';
import * as results from './results.js';
import * as tree from './tree.js';
import { initCellDialog } from './grid.js';
import { download } from './export.js';
import { quoteIdent } from './sql.js';
import { $, toast } from './dom.js';

const CHANGES_SCHEMA = /^(CREATE|DROP|ALTER|COMMIT|IMPORT|DO|CALL)\b/;

let running = false;
let transaction = 'I';

function setTransaction(status) {
    transaction = status;
    $('tx').hidden = status === 'I';
    $('tx').classList.toggle('is-failed', status === 'E');
    $('tx-label').textContent = status === 'E' ? 'Transaction failed' : 'Transaction open';
    $('tx-commit').hidden = status === 'E';
}

function setRunning(value) {
    running = value;
    const button = $('run-btn');
    button.textContent = value ? 'Stop' : 'Run';
    button.classList.toggle('is-stop', value);
    button.disabled = false;
}

function showConnection(info) {
    $('db-name').textContent = info.database;
    $('topbar-db').textContent = info.database;
    const extras = [`PostgreSQL ${info.version.split(' ')[0]}`, info.encrypted ? 'SSL' : null, info.ssh ? 'SSH' : null].filter(Boolean);
    $('db-detail').textContent = `${info.user}@${info.host}\n${extras.join(' · ')}`;
    $('db-detail').title = $('db-detail').textContent;
    document.title = `${info.database} · Howdah`;
}

async function refreshTables() {
    $('refresh-btn').disabled = true;
    try {
        tree.setTables(await api.getTables());
    } catch (error) {
        tree.showMessage(`Could not load tables: ${error.message}`);
    } finally {
        $('refresh-btn').disabled = false;
    }
}

async function handleConnect(config, form) {
    const info = await api.connect(config);
    store.setActive(form);
    store.saveRecent(form);
    showConnection(info);
    setTransaction('I');
    results.showIdle();
    refreshTables();
}

async function handleDisconnect() {
    if (transaction !== 'I' && !confirm('A transaction is still open. Disconnecting will roll it back.')) return;
    store.clearActive();
    api.disconnect().catch(() => { /* the server drops the session on its own */ });
    layout.closeDrawer();
    tree.clear();
    results.showIdle();
    setTransaction('I');
    $('db-name').textContent = 'Not connected';
    $('topbar-db').textContent = 'Howdah';
    $('db-detail').textContent = '';
    document.title = 'Howdah';
    connectScreen.show();
}

async function execute(sql, { source, offset } = {}) {
    if (running) {
        toast('A query is still running. Stop it first.', 'info');
        return;
    }
    if (!sql.trim()) {
        toast('Write some SQL first.', 'info');
        return;
    }
    setRunning(true);
    editor.clearError();
    const stopTimer = results.showRunning();
    try {
        const data = await api.runQuery(sql, Number($('row-limit').value));
        stopTimer();
        // Disconnected while waiting: there is nothing left to show it in.
        if (!store.getActive()) return;
        setTransaction(data.transaction);
        results.show(data, source);
        // CREATE TABLE AS reports itself as a SELECT without columns.
        if (data.results.some((r) => CHANGES_SCHEMA.test(r.command) || (r.command === 'SELECT' && !r.columns.length))) refreshTables();
    } catch (error) {
        stopTimer();
        if (!store.getActive()) return;
        if (error.transaction) setTransaction(error.transaction);
        const where = error.position && offset !== undefined ? editor.markError(sql, offset, error.position) : null;
        results.showError(error, where);
    } finally {
        stopTimer();
        setRunning(false);
    }
}

function runEditor() {
    const { sql, offset } = editor.getRunnable();
    execute(sql, { offset });
}

async function handleRunButton() {
    if (!running) return runEditor();
    $('run-btn').disabled = true;
    $('run-btn').textContent = 'Stopping…';
    try {
        await api.cancelQuery();
    } catch (error) {
        toast(`Could not stop the query: ${error.message}`, 'error');
        if (running) setRunning(true);
    }
}

function openTable(table) {
    layout.closeDrawer();
    if (running) return toast('A query is still running. Stop it first.', 'info');
    const name = `${quoteIdent(table.schema)}.${quoteIdent(table.name)}`;
    const sql = `SELECT * FROM ${name} LIMIT 100;`;
    editor.offer(sql);
    execute(sql, { source: name });
}

async function start() {
    store.migrate();
    layout.init();
    editor.init(runEditor);
    tree.init(openTable);
    initCellDialog();
    connectScreen.init(handleConnect);
    results.showIdle();

    $('run-btn').addEventListener('click', handleRunButton);
    $('run-hint').textContent = `${/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'}Enter runs all, or just the selection`;
    $('tx-commit').addEventListener('click', () => execute('COMMIT'));
    $('tx-rollback').addEventListener('click', () => execute('ROLLBACK'));
    $('disconnect-btn').addEventListener('click', handleDisconnect);
    $('refresh-btn').addEventListener('click', refreshTables);
    $('export-csv-btn').addEventListener('click', () => download(results.getActive(), 'csv'));
    $('export-json-btn').addEventListener('click', () => download(results.getActive(), 'json'));

    const limit = String(store.getPref('rowLimit', 1000));
    if ([...$('row-limit').options].some((o) => o.value === limit)) $('row-limit').value = limit;
    $('row-limit').addEventListener('change', () => store.setPref('rowLimit', Number($('row-limit').value)));

    api.setReconnectHandler((info) => {
        showConnection(info);
        if (transaction !== 'I') toast('The connection was lost and reopened. The open transaction was rolled back.', 'error');
        setTransaction('I');
    });

    window.addEventListener('beforeunload', (event) => { if (transaction !== 'I') event.preventDefault(); });
    window.addEventListener('pagehide', () => { api.disconnect({ keepalive: true }).catch(() => {}); });
    // Restored from the back/forward cache: the session was closed on the way out.
    window.addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });

    connectScreen.show();
    const active = api.demo?.form || store.getActive();
    if (active) {
        connectScreen.fill(active);
        await connectScreen.submit();
        if (api.demo && store.getActive() && editor.offer(api.demo.sql)) runEditor();
    }
}

start();
