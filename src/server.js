require('dotenv').config({ quiet: true });
const app = require('./app');
const sessions = require('./db/sessions');

const PORT = Number(process.env.PORT) || 3001;
// Loopback by default: anyone who can reach this port can open database and SSH
// connections *from this machine*. Use --lan or HOST to reach it from a phone or LAN.
const HOST = process.env.HOST || (process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1');

const server = app.listen(PORT, HOST, (err) => {
    if (err) {
        console.error(err.code === 'EADDRINUSE'
            ? `Port ${PORT} is already in use. Start with another one, e.g. PORT=3002 npm start`
            : `Could not start: ${err.message}`);
        process.exit(1);
    }
    const shown = HOST === '127.0.0.1' ? 'localhost' : HOST;
    console.log(`Howdah is running at http://${shown}:${PORT}`);
    if (!['127.0.0.1', 'localhost', '::1'].includes(HOST)) {
        console.warn('Listening beyond this machine without a login. Keep this on a trusted network.');
    }
});

let stopping = false;
const shutdown = async () => {
    if (stopping) return process.exit(1);
    stopping = true;
    server.close();
    await sessions.closeAll();
    process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
