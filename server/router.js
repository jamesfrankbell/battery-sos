const { START, FILE } = require('./storefront');
const fs = require('node:fs');
const path = require('node:path');
const { clientAddress } = require('./client-address');
const { consumeRateLimit } = require('./rate-limit');
const {
  storefront,
  createCheckoutSession,
  finalizeCheckoutSession,
  getBillingAdminSummary,
  getBillingConfig,
  handleStripeWebhook,
  isValidAdminToken,
  recoverLicenseByEmail,
  renderCancelPage,
  renderSuccessPage,
  verifyLicenseKey,
} = require('./billing');

const {
  createDocument,
  createTask,
  deleteDocument,
  deleteTask,
  getState,
  updateDocument,
  updateTask,
} = require('./store');

const CLIENT_DIR = path.resolve(__dirname, '..', 'website');
const RELEASE_URL = 'https://github.com/jamesfrankbell/battery-sos/releases/download/v1.8.0/';

const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.dmg': 'application/x-apple-diskimage',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.sha256': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

function sendError(res, statusCode, message) {
  sendJson(res, statusCode, { error: message });
}

function enforceRateLimit(req, res, pathname) {
  const decision = consumeRateLimit(pathname, clientAddress(req));
  if (!decision.limited) return false;
  res.writeHead(429, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'retry-after': String(decision.retryAfterSeconds || 1),
  });
  res.end(JSON.stringify({ error: 'Too many requests. Try again later.' }));
  return true;
}

function sendHtml(res, html, statusCode = 200) {
  res.writeHead(statusCode, { 'content-type': 'text/html; charset=utf-8' });
  res.end(html);
}

function sendFile(res, filePath, extraHeaders = {}) {
  const extension = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[extension] || 'application/octet-stream';
  res.writeHead(200, {
    'content-type': contentType,
    ...extraHeaders,
  });
  fs.createReadStream(filePath).pipe(res);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';

    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error('Request body is too large.'));
      }
    });

    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body.'));
      }
    });

    req.on('error', reject);
  });
}

function parseRawBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';

    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2_000_000) {
        reject(new Error('Request body is too large.'));
      }
    });

    req.on('end', () => resolve(raw));
    req.on('error', reject);
  });
}

async function handleApi(req, res, pathname) {
  if (req.method === 'GET' && pathname === '/api/mac/offer') {
    return sendJson(res, 200, storefront.status());
  }
  if (req.method === 'POST' && ['/api/mac/checkout','/api/mac/download'].includes(pathname)) {
    if (enforceRateLimit(req, res, pathname)) return;
    if (req.headers.origin && req.headers.origin !== 'https://batterysos.app') return sendError(res, 403, 'Invalid origin.');
    if (!req.headers['content-type']?.startsWith('application/json')) return sendError(res, 415, 'JSON required.');
    const body = await parseBody(req);
    try {
      if (pathname === '/api/mac/checkout') {
        if (!storefront.status().active) return sendError(res, 409, 'The free offer is still active.');
        const url = await storefront.checkout();
        if (!url) return sendError(res, 503, 'Checkout temporarily unavailable.');
        return sendJson(res, 200, { url });
      }
      const bytes = await storefront.download(body?.session);
      if (!bytes) return sendError(res, 403, 'No completed payment found.');
      res.writeHead(200, {
        'content-type': 'application/x-apple-diskimage', 'content-length': bytes.length,
        'content-disposition': 'attachment; filename="' + FILE + '"',
        'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff',
      });
      return res.end(bytes);
    } catch {
      return sendError(res, 503, 'Temporarily unavailable. Please retry.');
    }
  }
  if (req.method === 'GET' && pathname === '/api/billing/status') {
    sendJson(res, 200, getBillingConfig());
    return;
  }

  if (req.method === 'POST' && pathname === '/api/billing/create-checkout-session') {
    if (enforceRateLimit(req, res, pathname)) return;
    const payload = await parseBody(req);
    const session = await createCheckoutSession(payload.machineName);
    sendJson(res, 200, session);
    return;
  }

  if (req.method === 'POST' && pathname === '/api/billing/verify-license') {
    if (enforceRateLimit(req, res, pathname)) return;
    const payload = await parseBody(req);
    sendJson(res, 200, verifyLicenseKey(payload.licenseKey, payload.machineName, payload.machineHash));
    return;
  }

  if (req.method === 'POST' && pathname === '/api/billing/recover') {
    if (enforceRateLimit(req, res, pathname)) return;
    const payload = await parseBody(req);
    sendJson(res, 200, await recoverLicenseByEmail(payload.email));
    return;
  }

  if (req.method === 'GET' && pathname === '/api/billing/admin/licenses') {
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : '';

    if (!isValidAdminToken(token)) {
      sendError(res, 401, 'Unauthorized');
      return;
    }

    sendJson(res, 200, getBillingAdminSummary());
    return;
  }

  if (req.method === 'GET' && pathname === '/api/billing/finalize-session') {
    const requestUrl = new URL(req.url || '/', 'http://localhost');
    const sessionId = requestUrl.searchParams.get('session_id') || '';
    sendJson(res, 200, await finalizeCheckoutSession(sessionId));
    return;
  }

  if (req.method === 'POST' && pathname === '/api/billing/webhook') {
    const raw = await parseRawBody(req);
    const signature = req.headers['stripe-signature'] || '';
    sendJson(res, 200, await handleStripeWebhook(raw, signature));
    return;
  }

  if (req.method === 'GET' && pathname === '/api/state') {
    sendJson(res, 200, getState());
    return;
  }

  if (req.method === 'POST' && pathname === '/api/tasks') {
    const payload = await parseBody(req);
    sendJson(res, 201, createTask(payload));
    return;
  }

  const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)$/);
  if (taskMatch) {
    const taskId = decodeURIComponent(taskMatch[1]);

    if (req.method === 'PATCH') {
      const payload = await parseBody(req);
      sendJson(res, 200, updateTask(taskId, payload));
      return;
    }

    if (req.method === 'DELETE') {
      sendJson(res, 200, deleteTask(taskId));
      return;
    }
  }

  if (req.method === 'POST' && pathname === '/api/documents') {
    const payload = await parseBody(req);
    sendJson(res, 201, createDocument(payload));
    return;
  }

  const documentMatch = pathname.match(/^\/api\/documents\/([^/]+)$/);
  if (documentMatch) {
    const documentId = decodeURIComponent(documentMatch[1]);

    if (req.method === 'PATCH') {
      const payload = await parseBody(req);
      sendJson(res, 200, updateDocument(documentId, payload));
      return;
    }

    if (req.method === 'DELETE') {
      sendJson(res, 200, deleteDocument(documentId));
      return;
    }
  }

  sendError(res, 404, 'API route not found.');
}

function resolveStaticFile(pathname) {
  const requested = pathname === '/' ? '/index.html' : pathname;
  const safePath = path.normalize(requested).replace(/^([.][.][/\\])+/, '').replace(/^[/\\]+/, '');
  const absolutePath = path.join(CLIENT_DIR, safePath);

  if (!absolutePath.startsWith(CLIENT_DIR)) {
    return null;
  }

  if (fs.existsSync(absolutePath) && fs.statSync(absolutePath).isFile()) {
    return absolutePath;
  }

  return null;
}

function handleStatic(res, pathname) {
  const filePath = resolveStaticFile(pathname);

  if (filePath) {
    sendFile(res, filePath);
    return;
  }

  if (!path.extname(pathname)) {
    sendFile(res, path.join(CLIENT_DIR, 'index.html'));
    return;
  }

  sendError(res, 404, 'File not found.');
}

function handleBillingPage(res, requestUrl) {
  if (requestUrl.pathname === '/billing/success') {
    const sessionId = requestUrl.searchParams.get('session_id') || '';
    sendHtml(res, renderSuccessPage(sessionId));
    return true;
  }

  if (requestUrl.pathname === '/billing/cancel') {
    sendHtml(res, renderCancelPage());
    return true;
  }

  return false;
}

function handleDownloads(res, pathname) {
  if (pathname !== '/downloads/battery-sos-macos.dmg' &&
      pathname !== '/downloads/battery-sos-macos.dmg.sha256') return false;

  if (Date.now() >= START) {
    sendError(res, 410, 'The free download period has ended.');
    return true;
  }
  res.writeHead(302, {
    'location': RELEASE_URL + path.basename(pathname),
    'cache-control': 'no-store',
  });
  res.end();
  return true;
}

function createRequestHandler() {
  return async (req, res) => {
    try {
      const requestUrl = new URL(req.url || '/', 'http://localhost');

      if (requestUrl.pathname.startsWith('/api/')) {
        await handleApi(req, res, requestUrl.pathname);
        return;
      }

      if (handleBillingPage(res, requestUrl)) {
        return;
      }

      if (handleDownloads(res, requestUrl.pathname)) {
        return;
      }

      handleStatic(res, requestUrl.pathname);
    } catch (error) {
      const statusCode = Number(error.statusCode) || 400;
      sendError(res, statusCode, error.message || 'Request failed.');
    }
  };
}

module.exports = { createRequestHandler };
