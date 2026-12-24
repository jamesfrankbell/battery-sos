const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRequestHandler } = require('./router');

test('launch downloads close at midnight Eastern on February 1', async t => {
  const handler = createRequestHandler();
  const now = t.mock.method(Date, 'now');
  for (const suffix of ['', '.sha256']) {
    const file = 'battery-sos-macos.dmg' + suffix;
    const req = { url: '/downloads/' + file };
    for (const [time, expected] of [['04:59:59', 302], ['05:00:00', 410]]) {
      now.mock.mockImplementation(() => Date.parse('2027-02-01T' + time + 'Z'));
      const res = { writeHead(status, headers) { this.status = status; this.headers = headers; }, end() {} };
      await handler(req, res);
      assert.equal(res.status, expected);
      assert.equal(res.headers['cache-control'], 'no-store');
      assert.equal(res.headers.location, expected === 302
        ? 'https://github.com/jamesfrankbell/battery-sos/releases/download/v1.8.0/' + file : undefined);
    }
  }
});
