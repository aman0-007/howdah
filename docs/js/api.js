// Stands in for public/js/api.js in the demo: same functions, but the "server" is a
// worker running PostgreSQL in this browser tab.
let worker = null;
let nextId = 1;
const waiting = new Map();

export const demo = {
    form: { mode: 'fields', user: 'postgres', database: 'spice_shop' },
    sql: `-- Best sellers of the spice shop. Change anything and run it again.
SELECT p.name, p.origin,
       sum(i.quantity) AS packs_sold,
       sum(i.quantity * i.unit_price) AS revenue
FROM order_items i
JOIN products p ON p.id = i.product_id
GROUP BY p.id
ORDER BY revenue DESC;`,
};

function stop(reason) {
    worker?.terminate();
    worker = null;
    for (const { reject } of waiting.values()) reject(reason);
    waiting.clear();
}

function call(method, ...args) {
    if (!worker) {
        worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => {
            const call = waiting.get(data.id);
            waiting.delete(data.id);
            if (data.error) call.reject(Object.assign(new Error(data.error.error), data.error));
            else call.resolve(data.result);
        };
        worker.onerror = () => stop(new Error('PostgreSQL could not be loaded. Check your internet connection and try again.'));
    }
    return new Promise((resolve, reject) => {
        const id = nextId++;
        waiting.set(id, { resolve, reject });
        worker.postMessage({ id, method, args });
    });
}

export const connect = () => call('connect');
export const disconnect = async () => stop(new Error('Disconnected.'));
export const setReconnectHandler = () => {};
export const getTables = () => call('tables');
export const getColumns = (schema, table) => call('columns', schema, table);
export const runQuery = (sql, maxRows) => call('query', sql, maxRows);

/** WebAssembly cannot be interrupted, so stopping a query means starting the database again. */
export async function cancelQuery() {
    stop(Object.assign(new Error('Query stopped'), {
        code: '57014',
        detail: 'The demo database was restarted with its original sample data.',
        transaction: 'I',
    }));
    await call('connect');
}
