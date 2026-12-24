const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRequestHandler } = require('./router');

test('lifetime downloads stay open before, at and after the former cutoff', async t => {
  const handler = createRequestHandler();
  const now = t.mock.method(Date, 'now');
  for (const suffix of ['', '.sha256']) {
    const file = 'battery-sos-macos.dmg' + suffix;
    const req = { url: '/downloads/' + file };
    for (const time of ['2027-02-01T04:59:59Z', '2027-02-01T05:00:00Z', '2035-05-01T00:00:00Z']) {
      now.mock.mockImplementation(() => Date.parse(time));
      const res = { writeHead(status, headers) { this.status = status; this.headers = headers; }, end() {} };
      await handler(req, res);
      assert.equal(res.status, 302);
      assert.equal(res.headers['cache-control'], 'no-store');
      assert.equal(res.headers.location, 'https://github.com/jamesfrankbell/battery-sos/releases/download/v1.8.0/' + file);
    }
  }
});

test('no future Mac checkout or price switch', async t => {
  t.mock.method(Date, 'now', () => Date.parse('2035-05-01T00:00:00Z'));
  const handler = createRequestHandler();
  for (const [method, url, status] of [['GET','/api/mac/offer',200], ['POST','/api/mac/checkout',410]]) {
    const res = { writeHead(code) { this.status = code; }, end(body) { this.body = JSON.parse(body); } };
    await handler({method,url}, res);
    assert.equal(res.status, status);
    if (method === 'GET') assert.deepEqual(res.body,{free:true,lifetime:true,amount:0,active:false});
    else assert.equal(res.body.download, '/downloads/battery-sos-macos.dmg');
  }
});
