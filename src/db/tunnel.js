const net = require('net');
const { Client } = require('ssh2');

/**
 * Opens an SSH connection and a loopback port that forwards to dstHost:dstPort
 * as seen from the SSH server.
 */
async function openTunnel(ssh, dstHost, dstPort) {
    const client = new Client();
    const sockets = new Set();
    const tunnel = { port: null, closed: false, lastError: null, close: null };

    const server = net.createServer((socket) => {
        sockets.add(socket);
        socket.on('close', () => sockets.delete(socket));
        socket.on('error', () => socket.destroy());

        client.forwardOut('127.0.0.1', socket.remotePort || 0, dstHost, dstPort, (err, stream) => {
            if (err) {
                tunnel.lastError = err;
                socket.destroy();
                return;
            }
            stream.on('error', () => socket.destroy());
            stream.on('close', () => socket.destroy());
            socket.on('close', () => stream.destroy());
            socket.pipe(stream).pipe(socket);
        });
    });

    tunnel.close = () => {
        if (tunnel.closed) return;
        tunnel.closed = true;
        for (const socket of sockets) socket.destroy();
        server.close();
        client.end();
    };

    try {
        await new Promise((resolve, reject) => {
            client.once('ready', resolve);
            // Stays attached: an SSH error after "ready" must never crash the process.
            client.on('error', reject);
            client.on('close', () => reject(new Error('The SSH server closed the connection.')));
            // Many servers only offer keyboard-interactive for passwords.
            client.on('keyboard-interactive', (_n, _i, _l, prompts, finish) =>
                finish(prompts.map(() => ssh.password || '')));
            client.connect({
                host: ssh.host,
                port: ssh.port,
                username: ssh.user,
                password: ssh.password || undefined,
                privateKey: ssh.privateKey || undefined,
                passphrase: ssh.passphrase || undefined,
                tryKeyboard: Boolean(ssh.password),
                readyTimeout: 15000,
                keepaliveInterval: 10000,
                keepaliveCountMax: 3,
            });
        });
        client.on('close', tunnel.close);

        await new Promise((resolve, reject) => {
            server.once('error', reject);
            server.listen(0, '127.0.0.1', resolve); // port 0: the OS picks a free one
        });
        server.on('error', tunnel.close);
        tunnel.port = server.address().port;
        return tunnel;
    } catch (err) {
        tunnel.close();
        throw err;
    }
}

module.exports = { openTunnel };
