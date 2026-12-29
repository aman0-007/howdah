const express = require('express');
const path = require('path');
const apiRoutes = require('./routes/api');

const app = express();
app.disable('x-powered-by');

app.use((req, res, next) => {
    res.set({
        'Content-Security-Policy':
            "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; " +
            "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
    });
    next();
});

app.use(express.static(path.join(__dirname, '../public')));
// The editor is served from node_modules so the app also works without internet access.
app.use('/vendor/codemirror', express.static(path.dirname(require.resolve('codemirror/package.json')), { maxAge: '7d' }));

app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
}, express.json({ limit: '10mb' }), apiRoutes);

app.use('/api', (req, res) => res.status(404).json({ error: 'Unknown API endpoint.' }));

app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That script is larger than 10 MB.' });
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'Malformed request.' });
    console.error('Server error:', err);
    res.status(500).json({ error: 'Something went wrong on the server.' });
});

module.exports = app;
