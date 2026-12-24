const http = require('node:http');

const { assertProductionConfig, storefront } = require('./billing');
const { createRequestHandler } = require('./router');

try {
  assertProductionConfig();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || '0.0.0.0';

const server = http.createServer(createRequestHandler());

server.listen(port, host, () => {
  // Use HOST=0.0.0.0 for LAN/VPN access.
  console.log(`LocalFlow running at http://${host}:${port}`);
});

// Prepare the verified private copy before the public GitHub release closes.
if (process.env.PUBLIC_BASE_URL === 'https://pay.batterysos.app' && process.env.STRIPE_SECRET_KEY?.startsWith('sk_live_')) {
  const init = () => storefront.prepare().catch(err => {
    console.error('Store setup failed:', err.message);
    setTimeout(init, 300000).unref();
  });
  init();
}
