const assert = require('node:assert/strict');
const config = require('../miniprogram/config');
delete config.baseUrl;
Object.assign(config, {demo: false, transport: 'cloudbase',
  cloudbase: {env: 'fixture-env-123', service: 'zhiban-api'}});
const store = new Map([['zhibanToken', 'old-http-token']]);
let pending, initCount = 0, logins = 0, calls = 0;
global.wx = {
  getStorageSync: k => store.get(k), setStorageSync: (k,v) => store.set(k,v),
  removeStorageSync: k => store.delete(k),
  request: () => {throw new Error('CloudBase must not fall back to HTTP');},
  requirePrivacyAuthorize: o => o.success(),
  login: o => {logins++;o.success({code: 'fictional-code'});},
  cloud: {init: o => {assert.equal(o.traceUser, false); initCount++;},
    callContainer: o => {pending = o; calls++;}},
};
const api = require('../miniprogram/utils/api');
const tick = () => new Promise(setImmediate);
async function main() {
  const first = api.request('/api/tasks'); await tick();
  assert.equal(logins, 1); assert.equal(pending.path, '/api/login');
  assert.equal(pending.header.Authorization, '');
  assert.equal(pending.header['X-WX-SERVICE'], 'zhiban-api');
  assert.equal(pending.header['X-Zhiban-Demo-Key'], undefined);
  assert.equal(pending.url, undefined); assert.equal(pending.baseUrl, undefined);
  pending.success({statusCode:200, data:{data:{token:'cloud-token'}}}); await tick();
  assert.equal(pending.path,'/api/tasks');
  assert.equal(pending.header.Authorization,'Bearer cloud-token');
  pending.success({statusCode:200,data:{data:[]}});
  assert.deepEqual(await first,[]); assert.equal(initCount,1);
  const ask=api.request('/api/affairs/fixture/ask','POST',{question:'虚构材料'}); await tick();
  assert.equal(pending.timeout,60000); assert.equal(pending.method,'POST');
  pending.success({statusCode:200,data:{data:{mode:'rules'}}}); await ask;
  const denied=api.request('/api/account/export'); await tick();
  pending.success({statusCode:401,data:{error:'expired'}});
  await assert.rejects(denied,e=>e.status===401); assert.equal(store.has('zhibanToken'),false);
  store.set('zhibanToken','cloud-token');
  const failed=api.request('/api/tasks'); await tick();
  pending.fail({errMsg:'callContainer:fail fictional-secret'});
  await assert.rejects(failed,e=>e.message.includes('无法连接')&&!e.message.includes('fictional-secret'));
  config.cloudbase.env='fixture-env-456';
  const changed=api.request('/api/tasks'); await tick();
  assert.equal(pending.path,'/api/login'); assert.equal(pending.header.Authorization,'');
  pending.success({statusCode:200,data:{data:{token:'second-cloud-token'}}}); await tick();
  pending.success({statusCode:200,data:{data:[]}}); await changed;
  assert.equal(initCount,2);
  const before=calls; config.cloudbase.env='REPLACE_ENV';
  await assert.rejects(api.request('/api/tasks'),e=>e.message.includes('尚未配置'));
  assert.equal(calls,before);
  config.cloudbase.env='fixture-env-456'; delete wx.cloud;
  await assert.rejects(api.request('/api/tasks'),e=>e.message.includes('升级微信'));
  console.log('PASS CloudBase login, token scopes, CRUD envelope, 401, errors, no HTTP fallback and timeout');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
