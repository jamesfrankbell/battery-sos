'use strict';
// The private reference stays in the fragment and is submitted only in a POST body.
const session = location.hash.slice(1);
const get = id => document.getElementById(id);
async function verify() {
  get('retry').hidden = true;
  get('message').textContent = 'Checking your payment…';
  get('detail').textContent = 'Please keep this page open.';
  try {
    if (!session) throw Error('Missing session');
    const response = await fetch('/api/mac/download', {
      method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({session}),
      cache:'no-store', signal:AbortSignal.timeout(25000),
    });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('application/x-apple-diskimage')) throw Error('Pending');
    const file = await response.blob();
    get('save').href = URL.createObjectURL(file);
    get('save').hidden = get('setup').hidden = false;
    get('message').textContent = 'Battery SOS is yours.';
    get('detail').textContent = 'Payment confirmed. Save this private page to download again. No license key needed.';
  } catch {
    get('message').textContent = 'Download unavailable';
    get('detail').textContent = session
      ? 'We couldn’t confirm your download yet. Try again in a moment. If you’ve paid, don’t pay again.'
      : 'Open the complete private link from your purchase email.';
    get('retry').hidden = !session;
  }
}
get('retry').addEventListener('click', verify);
verify();
