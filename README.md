<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/logo-on-dark.svg">
  <img src="public/brand/logo-on-light.svg" alt="Howdah" height="72">
</picture>

A PostgreSQL client that runs in the browser, on desktop and on phones.

A *howdah* is the canopied seat on an elephant's back. PostgreSQL is the elephant; this is the seat.

## Run it

Needs Node.js 20 or newer.

```sh
npm install
npm start            # http://localhost:3001
npm run start:lan    # also reachable from a phone on the same network
```

`PORT` and `HOST` can be set in the environment or in a `.env` file.

Howdah has no login of its own, and anyone who can open it can use it to reach databases and SSH servers from
the machine it runs on. That is why it listens on localhost only by default. To host it, put it behind
something that asks for a password.

## What it does

- Connects with details or a connection string, over SSL, and through an SSH tunnel (password or private key).
- Runs one statement, a script, or just the selected text (Ctrl/⌘+Enter), with one result tab per statement.
- Keeps each browser tab on its own connection, so `BEGIN`, `SET` and temporary tables behave as in `psql`.
- Shows values exactly as PostgreSQL prints them, and exports them as CSV or JSON.
- Stops long queries, and stops reading at the row limit you choose.

Passwords stay in the current tab unless you tick "Remember passwords", which stores them unencrypted in the browser.
SSH host keys are not verified.

## Tests

```sh
npm test
TEST_DATABASE_URL=postgresql://user:password@localhost/scratch npm test   # adds the API tests
```

## Brand

Logo files are in `public/brand`. `icon.svg` is the main icon, `favicon.svg` a simplified cut for small sizes, and
`logo-on-dark.svg` / `logo-on-light.svg` pair it with the name. The lettering is drawn from Fredoka (SIL Open Font License).
