const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createStore, SKU, START, privateInstaller, SHA } = require('./storefront');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'battery-store-'));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const id = 'cs_test_12345678901234567890';
  const price = { id:'price_mac', lookup_key:SKU, active:true, type:'one_time', currency:'usd', unit_amount:299, livemode:false };
  const session = { id, livemode:false, created:START/1000, mode:'payment', currency:'usd', amount_total:299,
    status:'complete', payment_status:'paid', metadata:{sku:SKU,purpose:'download'},
    customer_details:{email:'customer@example.com'},
    payment_intent:{status:'succeeded',latest_charge:{amount_refunded:0,disputed:false}},
    line_items:{data:[{price,quantity:1}]} };
  const state = { now:START-1, forms:[], expired:0, messages:[], result:session };
  const installer = { async prepare(){}, read(){return Buffer.from('verified');} };
  async function request(url, options) {
    const route = new URL(url).pathname.slice(4);
    const form = Object.fromEntries(options.body || []);
    let data;
    if(route==='prices') {
      if(options.method==='POST') { assert.equal(form.unit_amount,'299'); assert.equal(form.currency,'usd'); data=price; }
      else data={data:[]};
    } else if(route==='checkout/sessions'){
      state.forms.push(form);
      data={...session,status:'open',payment_status:'unpaid',url:'https://checkout.stripe.com/c/pay/example'};
    } else if(route==='checkout/sessions/'+id+'/expire') {
      state.expired++; data={status:'expired'};
    } else if(route==='checkout/sessions/'+id) data=state.expired ? state.result : {
      ...session,metadata:{sku:SKU,purpose:'preflight'},payment_status:'unpaid',
      success_url:state.forms[0].success_url,
    };
    else if(route==='webhook_endpoints') data={data:[{livemode:false,status:'enabled',url:'https://pay.batterysos.app/api/billing/webhook',enabled_events:['checkout.session.completed']}]};
    else throw Error(route);
    return {ok:true,json:async()=>data};
  }
  const args = { key:'sk_test_fixture',dir,installer,request,clock:()=>state.now,
    mail:()=>({provider:'http',send:async m=>{state.messages.push(m);}}) };
  return {store:createStore(args),args,state,id,session};
}

test('one-time hosted checkout opens at exactly midnight Eastern, with an expired private probe', async t=>{
  const {store,state,args}=fixture(t);
  await store.prepare();
  assert.equal(state.expired,1);
  assert.equal(state.forms[0]['metadata[purpose]'],'preflight');
  assert.equal(await store.checkout(),null);
  assert.equal(state.forms.length,1);
  assert.equal(store.status().webhook,true);
  state.now=Date.parse('2027-02-01T05:00:00Z');
  assert.match(await store.checkout(),/^https:\/\/checkout.stripe.com/);
  assert.equal(state.forms[1].mode,'payment');
  assert.equal(state.forms[1]['line_items[0][price]'],'price_mac');
  assert.equal(state.forms[1]['metadata[purpose]'],'download');
  assert.equal(state.forms[1].cancel_url,'https://batterysos.app/#cancelled');
  assert.match(state.forms[1].success_url,/#\{CHECKOUT_SESSION_ID\}$/);
  args.installer.read=()=>{ throw Error('missing file'); };
  await assert.rejects(store.checkout(),/missing file/);
  assert.equal(state.forms.length,2);
});

test('declines unpaid, canceled, refunded, disputed, old and unrelated sessions', async t=>{
  const {store,state,id,session}=fixture(t);
  await store.prepare();
  assert.equal(await store.download(id),null);
  state.now=START;
  assert.equal(await store.download('invalid'),null);
  for(const change of [{status:'expired'},{payment_status:'unpaid'},{currency:'eur'},{amount_total:100},
    {mode:'subscription'},{created:START/1000-1},{livemode:true},{metadata:{}},{metadata:{sku:SKU,purpose:'preflight'}},
    {line_items:{data:[{price:{id:'old'},quantity:1}]}},{payment_intent:{status:'succeeded',latest_charge:{amount_refunded:299}}},
    {payment_intent:{status:'succeeded',latest_charge:{amount_refunded:0,disputed:true}}}]) {
    state.result={...session,...change};
    assert.equal(await store.download(id),null);
  }
  assert.equal(state.messages.length,0);
});

test('paid download and repeated payment events deliver once across restarts',async t=>{
  const {store,state,id,args}=fixture(t);
  await store.prepare();
  state.now=START;
  await Promise.all([store.fulfill(id),store.fulfill(id),store.download(id)]);
  const restarted=createStore(args);
  await restarted.prepare();
  assert.equal((await restarted.download(id)).toString(),'verified');
  assert.equal(state.messages.length,1);
  assert.equal(state.messages[0].to,'customer@example.com');
  assert.ok(state.messages[0].text.includes('/purchase.html#'+id));
  assert.equal(state.expired,1);
});

test('verified private storage rejects changed bytes',t=>{
  const {args}=fixture(t);
  fs.writeFileSync(path.join(args.dir,SHA+'.dmg'),'corrupt');
  assert.throws(()=>privateInstaller(args.dir).read(),/checksum/);
});

test('email failure retries on webhook and never blocks a paid download',async t=>{
  const {store,state,id,args}=fixture(t);
  await store.prepare();
  state.now=START;
  let tries=0;
  const retry=createStore({...args,mail:()=>({provider:'http',send:async()=>{
    tries++;
    if(tries===1) throw Error('provider offline');
  }})});
  await retry.prepare();
  await assert.rejects(retry.fulfill(id),/offline/);
  assert.equal((await retry.download(id)).toString(),'verified');
  await retry.fulfill(id);
  assert.equal(tries,2);
});
