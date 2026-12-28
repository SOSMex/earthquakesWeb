// Run just the repository middleware with an ephemeral public challenge.
// Rendering a page with this key could submit URLs to the real indexing endpoint.
const assert = require('node:assert/strict');
const { NextRequest } = require('next/server');
const compiled = require('../../.tmp/cloudflare/middleware.js');

process.env.INDEXNOW_KEY = 'test-challenge';
const challenge = compiled.middleware(new NextRequest('http://localhost/test-challenge.txt'));
assert.equal(challenge.headers.get('content-type'), 'text/plain; charset=utf-8');
assert.equal(challenge.headers.get('cache-control'), 'public, max-age=3600');
const other = compiled.middleware(new NextRequest('http://localhost/other-key.txt'));
assert.equal(other.headers.get('x-middleware-next'), '1');
challenge.text().then(value => {
  assert.equal(value, 'test-challenge');
  console.log('PASS IndexNow middleware in isolation');
});
