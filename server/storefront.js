'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const START = Date.parse('2027-02-01T00:00:00-05:00');
const ORIGIN = 'https://batterysos.app';
const SKU = 'battery_sos_mac_180_usd_299';
const FILE = 'battery-sos-macos.dmg';
const SHA = 'abc95a10f3386be186cadefe1114344c998695dc1075752770e446b2976a1c63';
const SOURCE = 'https://github.com/jamesfrankbell/battery-sos/releases/download/v1.8.0/' + FILE;
const amount = 299;
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const validId = value => typeof value === 'string' && /^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(value);

function privateInstaller(dir) {
  const file = path.join(dir, SHA + '.dmg');
  const verified = data => {
    if (digest(data) !== SHA) throw new Error('Installer checksum mismatch');
    return data;
  };
  return {
    async prepare() {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      if (fs.existsSync(file)) {
        try { return verified(fs.readFileSync(file)); } catch { /* restore below */ }
      }
      const response = await fetch(SOURCE, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error('Installer unavailable');
      const data = verified(Buffer.from(await response.arrayBuffer()));
      const tmp = file + '.' + crypto.randomUUID();
      fs.writeFileSync(tmp, data, { mode: 0o600 });
      fs.renameSync(tmp, file);
      return verified(fs.readFileSync(file));
    },
    read() { return verified(fs.readFileSync(file)); },
  };
}

function createStore({ key, dir, mail, installer = privateInstaller(dir), request = global.fetch, clock = Date.now }) {
  const live = key.startsWith('sk_live_');
  const state = { live, storage: false, durable: false, price: false, checkout: false, webhook: false, email: false };
  const inflight = new Map();
  let priceId;
  let preparing;
  const active = () => clock() >= START;
  const ready = () => state.storage && state.durable && state.price && state.checkout && state.webhook && state.email;
  const status = () => ({ ...state, ready: ready(), active: active(), now: clock(), amount, currency: 'usd', starts: START });
  async function stripe(route, form, idempotency) {
    const headers = { Authorization: 'Bearer ' + key, 'Stripe-Version': '2022-11-15' };
    if (idempotency) headers['Idempotency-Key'] = idempotency;
    const response = await request('https://api.stripe.com/v1/' + route, {
      method: form ? 'POST' : 'GET', headers,
      body: form ? new URLSearchParams(form) : undefined, signal: AbortSignal.timeout(15000),
    });
    const data = await response.json();
    if (!response.ok) {
      state.issue = 'stripe_' + response.status + '_' + (data.error?.code || 'request_failed');
      throw new Error(state.issue);
    }
    return data;
  }

  async function price() {
    const list = await stripe('prices?lookup_keys%5B%5D=' + SKU);
    const item = list.data[0] || await stripe('prices', {
      lookup_key: SKU, currency: 'usd', unit_amount: amount,
      'product_data[name]': 'Battery SOS for Mac',
      'product_data[metadata][sku]': SKU,
    }, SKU + '-create-price');
    if (!item.active || item.type !== 'one_time' || item.livemode !== live ||
        item.currency !== 'usd' || item.unit_amount !== amount || item.lookup_key !== SKU) {
      throw new Error('Unexpected Stripe price');
    }
    return item.id;
  }

  async function newSession(probe = false) {
    const session = await stripe('checkout/sessions', {
      mode: 'payment', 'payment_method_types[0]': 'card',
      'line_items[0][price]': priceId, 'line_items[0][quantity]': 1,
      'metadata[sku]': SKU, 'metadata[purpose]': probe ? 'preflight' : 'download',
      'payment_intent_data[description]': 'Battery SOS for Mac · One-time purchase',
      success_url: ORIGIN + '/purchase.html#{CHECKOUT_SESSION_ID}',
      cancel_url: ORIGIN + '/#cancelled',
    });
    if (session.amount_total !== amount || session.currency !== 'usd' || session.livemode !== live ||
        session.mode !== 'payment' || session.status !== 'open' || !validId(session.id) ||
        new URL(session.url).origin !== 'https://checkout.stripe.com') throw new Error('Invalid checkout');
    return session;
  }

  async function setup() {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    state.durable = !live || fs.statSync(dir).dev !== fs.statSync(__dirname).dev;
    state.email = mail().provider === 'http';
    state.restored = fs.existsSync(path.join(dir, SHA + '.dmg'));
    await installer.prepare();
    state.storage = true;
    priceId = await price();
    state.price = true;
    delete state.issue;
    // Never expose the readiness session to a browser or a buyer.
    const marker = path.join(dir, 'verified-v2-' + priceId);
    if (!fs.existsSync(marker)) {
      const check = await newSession(true);
      let loaded, expired;
      try {
        loaded = await retrieve(check.id);
      } finally {
        expired = await stripe('checkout/sessions/' + check.id + '/expire', {});
      }
      if (loaded.line_items?.data[0]?.price?.id !== priceId ||
          loaded.success_url !== ORIGIN + '/purchase.html#{CHECKOUT_SESSION_ID}' ||
          loaded.metadata?.purpose !== 'preflight' || loaded.payment_status !== 'unpaid') {
        throw new Error('Checkout retrieval failed');
      }
      if (expired.status !== 'expired') throw new Error('Checkout preflight failed');
      fs.writeFileSync(marker, 'expired', { mode: 0o600 });
    }
    state.checkout = true;
    const endpoints = await stripe('webhook_endpoints?limit=100');
    state.webhook = endpoints.data.some(e => e.status === 'enabled' && e.livemode === live &&
      [ORIGIN, 'https://pay.batterysos.app'].some(base => e.url === base + '/api/billing/webhook') &&
      e.enabled_events.some(type => ['*','checkout.session.completed'].includes(type)));
    if (!state.webhook) throw new Error('Checkout webhook unavailable');
  }

  function prepare() {
    if (!preparing) preparing = setup().finally(() => { preparing = null; });
    return preparing;
  }
  async function checkout() {
    if (!active() || !ready() || (!live && process.env.NODE_ENV === 'production')) return null;
    installer.read();
    return (await newSession()).url;
  }
  function retrieve(id) {
    return stripe('checkout/sessions/' + id + '?expand[]=line_items&expand[]=payment_intent.latest_charge');
  }
  async function paid(id) {
    if (!active() || !validId(id) || !priceId) return null;
    const s = await retrieve(id);
    const lines = s.line_items?.data;
    if (s.id !== id || s.livemode !== live || s.metadata?.sku !== SKU || s.metadata?.purpose !== 'download' ||
        s.mode !== 'payment' || s.status !== 'complete' || s.payment_status !== 'paid' ||
        s.created < START / 1000 || !Number.isFinite(s.created) || s.amount_total !== amount ||
        s.currency !== 'usd' || lines?.length !== 1 || lines[0].price?.id !== priceId ||
        lines[0].quantity !== 1 || s.payment_intent?.status !== 'succeeded' ||
        s.payment_intent.latest_charge?.amount_refunded !== 0 || s.payment_intent.latest_charge.disputed) return null;
    return s;
  }
  async function notify(session) {
    const id = digest(session.id);
    const marker = path.join(dir, 'sent-' + id);
    if (fs.existsSync(marker)) return;
    if (inflight.has(id)) return inflight.get(id);
    const send = async () => {
      const to = session.customer_details?.email;
      if (!to) throw new Error('Missing receipt address');
      const url = ORIGIN + '/purchase.html#' + session.id;
      await mail().send({
        to, subject: 'Your Battery SOS download', idempotencyKey: 'mac-' + id,
        text: 'Thanks for buying Battery SOS for Mac. Save this private link to download again:\n' + url +
          '\n\nOpen the disk image, drag Battery SOS to Applications, then open the app. No license key is needed.',
        html: '<p>Thanks for buying Battery SOS for Mac.</p><p><a href="' + url +
          '">Download Battery SOS</a></p><p>Save this private link to download again. Open the disk image, drag Battery SOS to Applications, then open the app. No license key is needed.</p>',
      });
      fs.writeFileSync(marker, 'sent', { mode: 0o600 });
    };
    inflight.set(id, send().finally(() => inflight.delete(id)));
    return inflight.get(id);
  }
  async function fulfill(id) {
    const s = await paid(id);
    if (!s) return false;
    await notify(s);
    return true;
  }
  async function download(id) {
    const s = await paid(id);
    if (!s) return null;
    const bytes = installer.read();
    notify(s).catch(() => console.error('Download email pending'));
    return bytes;
  }
  return { prepare, status, checkout, fulfill, download };
}

module.exports = { createStore, privateInstaller, SKU, START, FILE, SHA };
