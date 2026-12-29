/** The demo build swaps this file for one that has sample details here. */
export const demo = null;

let sessionId = null;
let config = null;
let reconnecting = null;
let onReconnect = () => {};

async function send(path, { body, keepalive } = {}) {
    let response;
    try {
        response = await fetch(`/api${path}`, {
            method: body === undefined ? 'GET' : 'POST',
            headers: {
                ...(body !== undefined && { 'Content-Type': 'application/json' }),
                ...(sessionId && { 'X-Session-Id': sessionId }),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
            keepalive,
        });
    } catch {
        throw new Error('The Howdah server did not answer. Check that it is still running.');
    }
    let data;
    try {
        data = await response.json();
    } catch {
        throw new Error(`Unexpected response from the server (${response.status}).`);
    }
    if (!response.ok) throw Object.assign(new Error(data.error || 'Request failed.'), data);
    return data;
}

/** The server drops idle sessions; open a new one and repeat the call, which never ran. */
async function request(path, options) {
    try {
        return await send(path, options);
    } catch (error) {
        if (error.code !== 'NOT_CONNECTED' || !config) throw error;
        reconnecting ??= connect(config).then(onReconnect).finally(() => { reconnecting = null; });
        await reconnecting;
        return send(path, options);
    }
}

export async function connect(newConfig) {
    const info = await send('/connect', { body: newConfig });
    sessionId = info.sessionId;
    config = newConfig;
    return info;
}

export async function disconnect({ keepalive = false } = {}) {
    if (!sessionId) return;
    const done = send('/disconnect', { body: {}, keepalive });
    sessionId = null;
    config = null;
    await done;
}

export const setReconnectHandler = (fn) => { onReconnect = fn; };
export const getTables = () => request('/tables');
export const getColumns = (schema, table) => request(`/columns?${new URLSearchParams({ schema, table })}`);
export const runQuery = (sql, maxRows) => request('/query', { body: { sql, maxRows } });
export const cancelQuery = () => send('/cancel', { body: {} });
