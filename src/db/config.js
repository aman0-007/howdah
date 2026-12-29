const { parse } = require('pg-connection-string');

class ConfigError extends Error {}

const text = (value) => (typeof value === 'string' ? value.trim() : '');

const port = (value, fallback, label) => {
    if (value === undefined || value === null || value === '') return fallback;
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 65535) throw new ConfigError(`${label} must be between 1 and 65535.`);
    return n;
};

const SSL_MODES = {
    disable: false,
    require: { rejectUnauthorized: false },
    'verify-full': { rejectUnauthorized: true },
};

function fromUri(uri) {
    if (!/^postgres(ql)?:\/\//i.test(uri)) {
        throw new ConfigError('The connection string must start with postgresql://');
    }
    let parsed;
    try {
        parsed = parse(uri, { useLibpqCompat: !/[?&]uselibpqcompat=/i.test(uri) });
    } catch (err) {
        throw new ConfigError(err instanceof URIError || /invalid url/i.test(err.message)
            ? 'That connection string could not be read. Special characters in the password (such as @ # / %) must be URL-encoded.'
            : err.message);
    }
    const prefer = parsed.sslmode ? ['prefer', 'allow'].includes(parsed.sslmode) : parsed.ssl === undefined;
    return {
        pg: {
            host: parsed.host || 'localhost',
            port: port(parsed.port, 5432, 'Port'),
            user: parsed.user || 'postgres',
            password: parsed.password || undefined,
            database: parsed.database || parsed.user || 'postgres',
            options: parsed.options || undefined,
            sslnegotiation: parsed.sslnegotiation,
            ssl: prefer ? SSL_MODES.require : parsed.ssl ?? false,
        },
        sslOptional: prefer,
    };
}

function fromFields(input) {
    const mode = input.sslmode || 'prefer';
    if (mode !== 'prefer' && !Object.hasOwn(SSL_MODES, mode)) throw new ConfigError('Unknown SSL mode.');
    const user = text(input.user) || 'postgres';
    return {
        pg: {
            host: text(input.host) || 'localhost',
            port: port(input.port, 5432, 'Port'),
            user,
            password: typeof input.password === 'string' && input.password ? input.password : undefined,
            database: text(input.database) || user,
            ssl: mode === 'prefer' ? SSL_MODES.require : SSL_MODES[mode],
        },
        sslOptional: mode === 'prefer',
    };
}

function normalize(input) {
    if (!input || typeof input !== 'object') throw new ConfigError('Connection details are missing.');
    const uri = text(input.connectionString);
    const config = uri ? fromUri(uri) : fromFields(input);

    if (input.ssh) {
        const ssh = input.ssh;
        if (!text(ssh.host)) throw new ConfigError('SSH host is required.');
        if (!ssh.password && !text(ssh.privateKey)) throw new ConfigError('Enter an SSH password or private key.');
        config.ssh = {
            host: text(ssh.host),
            port: port(ssh.port, 22, 'SSH port'),
            user: text(ssh.user) || 'root',
            password: ssh.password || undefined,
            privateKey: text(ssh.privateKey) ? `${text(ssh.privateKey)}\n` : undefined,
            passphrase: ssh.passphrase || undefined,
        };
    }
    return config;
}

/** Turns driver and socket errors into something a person can act on. */
function explain(err, { host, port: p } = {}) {
    // Node reports "tried both ::1 and 127.0.0.1" as an AggregateError with an empty message.
    const cause = err.errors?.[0] || err;
    const where = host ? `${host}:${p}` : 'the server';
    switch (cause.code) {
        case 'ECONNREFUSED': return `Nothing is accepting connections at ${where}. Check the host and port, and that the server is running.`;
        case 'ENOTFOUND':
        case 'EAI_AGAIN': return `The host name "${host}" could not be found.`;
        case 'ETIMEDOUT':
        case 'EHOSTUNREACH':
        case 'ENETUNREACH': return `${where} did not respond. A firewall may be blocking it.`;
        case 'ECONNRESET': return `${where} closed the connection.`;
    }
    if (/timeout exceeded|connection timeout|terminated due to connection timeout/i.test(cause.message)) {
        return `${where} did not respond in time.`;
    }
    return cause.message || cause.code || 'Unknown connection error.';
}

module.exports = { normalize, explain, ConfigError };
