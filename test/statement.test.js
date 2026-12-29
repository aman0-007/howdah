const test = require('node:test');
const assert = require('node:assert/strict');
const { hasMultipleStatements } = require('../src/db/statement');
const { normalize, explain } = require('../src/db/config');

test('statement counting ignores semicolons in strings, comments and dollar quotes', () => {
    const single = [
        'select 1', 'select 1;', 'select 1; -- done; really', 'select 1; /* a; /* b; */ c; */ ;',
        "select 'a;b'", "select 'it''s;'", "select E'\\';'", 'select "a;b"', '-- x;\nselect 1',
        'do $$ begin perform 1; end $$', 'do $x$ a; $$ b; $x$;', "select '\\'", '',
    ];
    for (const sql of single) assert.equal(hasMultipleStatements(sql), false, sql);
    for (const sql of ['select 1; select 2', "select '\\'; select 2", 'do $$ a; $$; select 1', 'begin;select 1;commit']) {
        assert.equal(hasMultipleStatements(sql), true, sql);
    }
});

test('connection settings', () => {
    assert.equal(normalize({ host: '', port: '' }).pg.host, 'localhost');
    assert.equal(normalize({}).pg.port, 5432);
    assert.throws(() => normalize({ port: '99999' }), /between 1 and 65535/);
    assert.throws(() => normalize({ sslmode: 'constructor' }), /Unknown SSL mode/);
    assert.throws(() => normalize({ connectionString: 'mysql://x' }), /postgresql:\/\//);
    assert.throws(() => normalize({ ssh: { host: 'h' } }), /SSH password or private key/);

    const uri = (q) => normalize({ connectionString: `postgresql://u:p%40ss@h:6543/d${q}` });
    assert.equal(uri('').pg.password, 'p@ss');
    assert.equal(uri('').sslOptional, true);
    assert.equal(uri('?sslmode=disable').pg.ssl, false);
    assert.equal(uri('?ssl=true').sslOptional, false);
    assert.equal(uri('?sslmode=require').pg.ssl.rejectUnauthorized, false);
    assert.equal(uri('?sslmode=require').sslOptional, false);
    assert.notEqual(uri('?sslmode=verify-full').pg.ssl.rejectUnauthorized, false);
});

test('a dual-stack refusal gets a readable message', () => {
    const inner = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
    assert.match(explain(new AggregateError([inner], ''), { host: 'localhost', port: 1 }), /localhost:1/);
});
