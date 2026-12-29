<div align="center">

<img src="public/brand/icon.svg" alt="Howdah logo" width="130" />

# Howdah

**The seat on top of your Postgres**

A PostgreSQL client that runs in the browser, on your computer and on your phone.

[![Node.js](https://img.shields.io/badge/Node.js-20+-5fa04e?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![Express](https://img.shields.io/badge/Express-5-1c2538?logo=express&logoColor=white)](https://expressjs.com)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-client-4169e1?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![JavaScript](https://img.shields.io/badge/JavaScript-no_framework-b8860b?logo=javascript&logoColor=white)](public/js)
[![Demo](https://img.shields.io/badge/demo-PGlite_in_WebAssembly-654ff0?logo=webassembly&logoColor=white)](https://aman0-007.github.io/howdah/)
[![License: all rights reserved](https://img.shields.io/badge/license-all_rights_reserved-5b667a)](LICENSE)

[**Try it in your browser**](https://aman0-007.github.io/howdah/), with nothing to install

</div>

![Howdah on a computer and on a phone](.github/assets/social-preview.jpg)

- **Works on a phone:** the table list slides away, rows are easy to tap, and long values open in full.
- **True to the data:** dates, big numbers and JSON are shown exactly as PostgreSQL prints them.
- **Handles big tables:** it reads only up to the row limit you choose, and long queries can be stopped.
- **Real transactions:** each browser tab has its own connection, so `BEGIN`, `SET` and temporary tables behave as in `psql`.

A *howdah* is the canopied seat on an elephant's back. PostgreSQL is the elephant.

## Try it

Open the [live demo](https://aman0-007.github.io/howdah/). It runs PostgreSQL itself inside your browser tab, with a sample spice
shop to query. Change or delete anything you like: reloading the page brings it back.

![Browsing a table, running a query and opening a value](.github/assets/try-it.gif)

## Run it with your own database

Needs Node.js 20 or newer.

```bash
git clone https://github.com/aman0-007/howdah.git
cd howdah
npm install
npm start            # http://localhost:3001
```

| Command | What it does |
|---|---|
| `npm start` | Runs Howdah for this computer only |
| `npm run start:lan` | Also lets your phone open it, at this computer's address on your Wi-Fi |
| `npm test` | Runs the tests. The API tests need `TEST_DATABASE_URL` set to a scratch database |
| `npm run build:demo` | Rebuilds the live demo in `docs/`. Push it to update the page |

`PORT` and `HOST` can be set in the environment or in a `.env` file.

> [!WARNING]
> Howdah has no login of its own. Anyone who can open it can use it to reach databases and SSH servers from the machine it runs on.
> To host it, put it behind something that asks for a password.

## What is in it

| Area | What you get |
|---|---|
| Connecting | Details or a connection string, SSL, SSH tunnel with a password or private key, recent connections |
| Explorer | Tables and views in every schema, columns with their types and primary keys, a filter |
| Editor | Highlighting, `Ctrl`/`⌘` + `Enter` to run everything or just the selection, the exact spot of an error underlined |
| Results | One tab per statement, up to 50,000 rows with smooth scrolling, keyboard navigation, notices |
| Transactions | A reminder while one is open, with Commit and Roll back buttons |
| Export | CSV and JSON |

## How it works

```mermaid
flowchart LR
  B["Browser tab"] -->|its own session| N["Node.js server"]
  N -->|directly, or over SSL| P[("PostgreSQL")]
  N -. through an SSH tunnel .-> P
  D["Live demo"] --> W["PostgreSQL in WebAssembly,<br/>inside the tab"]
```

- **Server:** Express and `pg`. Your SQL runs on one connection per tab; a second small pool loads the table list and stops queries.
- **Page:** plain JavaScript modules, no build step. Only the rows on screen are drawn.
- **Demo:** the same page and the same result code, with [PGlite](https://pglite.dev) in place of the server.
- **Idle tabs:** closed on the server after 30 minutes, and reopened when you run something.

### Passwords

They stay in the current tab and are gone when you close it. "Remember passwords" keeps them in the browser, unencrypted.
Howdah does not yet check the identity of an SSH server, so use tunnels on networks you trust.

## Where things are

```
src/db/             Connections, SSH tunnel, running SQL
src/controllers/    What each API call does
public/js/          The page: explorer, editor, results, export
public/brand/       Logo and icons
demo/               Sample data and the in-browser database
docs/               The built demo, on GitHub Pages. Do not edit by hand
test/               Tests
```

## Problems

Please [open an issue](https://github.com/aman0-007/howdah/issues/new/choose), without passwords or connection strings.

## Licence

© 2026 aman0-007. All rights reserved. You can read the code here, but not reuse it without permission. See [LICENSE](LICENSE).
