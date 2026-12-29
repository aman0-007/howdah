// Writes the static demo to docs/, which GitHub Pages serves.
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const out = path.join(root, 'docs');
const from = (...p) => path.join(root, ...p);
const pglite = JSON.parse(fs.readFileSync(from('node_modules/@electric-sql/pglite/package.json'))).version;
const codemirror = ['lib/codemirror.css', 'lib/codemirror.js', 'mode/sql/sql.js', 'addon/edit/matchbrackets.js',
    'addon/edit/closebrackets.js', 'addon/display/placeholder.js', 'LICENSE'];

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(from('public'), out, { recursive: true });
for (const file of codemirror) fs.cpSync(from('node_modules/codemirror', file), path.join(out, 'vendor/codemirror', file));
fs.copyFileSync(from('demo/api.js'), path.join(out, 'js/api.js'));
fs.copyFileSync(from('demo/demo.css'), path.join(out, 'css/demo.css'));
fs.writeFileSync(path.join(out, '.nojekyll'), '');

esbuild.buildSync({
    entryPoints: [from('demo/worker.js')],
    outfile: path.join(out, 'js/worker.js'),
    bundle: true,
    format: 'esm',
    target: 'es2022',
    loader: { '.sql': 'text' },
    external: ['__PGLITE_URL__'],
});
const worker = path.join(out, 'js/worker.js');
fs.writeFileSync(worker, fs.readFileSync(worker, 'utf8')
    .replace('__PGLITE_URL__', `https://cdn.jsdelivr.net/npm/@electric-sql/pglite@${pglite}/dist/index.js`));

const swap = (html, find, replacement) => {
    if (!html.includes(find)) throw new Error(`public/index.html no longer contains: ${find}`);
    return html.replace(find, replacement);
};
let html = fs.readFileSync(from('public/index.html'), 'utf8');
const summary = 'Try Howdah, a PostgreSQL client for desktop and phone, on a real database running in your browser.';
html = swap(html, '<title>Howdah</title>', `<title>Howdah: live demo</title>
    <meta property="og:type" content="website">
    <meta property="og:title" content="Howdah, a PostgreSQL client for desktop and phone">
    <meta property="og:description" content="${summary}">
    <meta property="og:image" content="https://raw.githubusercontent.com/aman0-007/howdah/main/.github/assets/social-preview.jpg">
    <meta property="og:url" content="https://aman0-007.github.io/howdah/">
    <meta name="twitter:card" content="summary_large_image">`);
html = swap(html, 'Howdah is a PostgreSQL client for desktop and mobile browsers.', summary);
html = swap(html, '<link rel="stylesheet" href="css/components.css">', '<link rel="stylesheet" href="css/components.css">\n    <link rel="stylesheet" href="css/demo.css">');
html = swap(html, '<body>', `<body class="demo">
    <div class="demo-bar"><span>Live demo with sample data, all inside this tab.</span>
        <a href="https://github.com/aman0-007/howdah">Use it with your own database</a></div>`);
html = swap(html, 'Connect to PostgreSQL</h1>', 'Sample spice shop database</h1>\n                <p class="demo-note">The first visit downloads PostgreSQL itself, about 5 MB.</p>');
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log(`Demo written to docs/ (PGlite ${pglite})`);
