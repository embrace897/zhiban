const assert = require("node:assert/strict");
const config = require("../miniprogram/config");
const store = new Map();
let pending;
global.wx = {
  getStorageSync: (k) => store.get(k),
  setStorageSync: (k, v) => store.set(k, v),
  removeStorageSync: (k) => store.delete(k),
  request: (o) => {
    pending = o;
  },
};
const connection = require("../miniprogram/utils/connection");
for (const url of [
  "http://10.1.2.3:8788",
  "http://192.168.1.2:8788",
  "http://172.16.0.2:8788",
])
  assert.ok(connection.validBaseUrl(url));
for (const url of [
  "http://8.8.8.8:8788",
  "http://0.0.0.0:8788",
  "http://172.32.0.2:8788",
  "http://010.0.0.1:8788",
  "http://10.00.0.1:8788",
  "http://10.0.0.1:0",
  "http://10.0.0.1:65536",
  "http://10.0.0.1:8788@evil.com",
  "https://10.0.0.1:8788",
])
  assert.ok(!connection.validBaseUrl(url), url);
const key = "test-only-key-1234567890123456";
store.set("zhibanToken", "old");
connection.save("http://192.168.1.2:8788", key);
assert.ok(!store.has("zhibanToken"));
assert.equal(connection.current().key, key);
wx.getDeviceInfo=()=>({platform:'devtools'});
assert.equal(connection.requestEndpoint().baseUrl,'http://127.0.0.1:8788');
wx.getDeviceInfo=()=>({platform:'ios'});
assert.equal(connection.requestEndpoint().baseUrl,'http://192.168.1.2:8788');
config.demo = false;
assert.equal(connection.current().baseUrl, config.baseUrl);
assert.throws(() => connection.save("http://192.168.1.2:8788", key));
config.demo = true;
async function main() {
  const api = require("../miniprogram/utils/api");
  const request = api.request("/api/me");
  await new Promise((r) => setImmediate(r));
  assert.equal(pending.url, "http://192.168.1.2:8788/api/login");
  assert.equal(pending.header["X-Zhiban-Demo-Key"], key);
  connection.reset();
  pending.success({
    statusCode: 200,
    data: { data: { token: "stale-origin-token" } },
  });
  await assert.rejects(request, (e) => e.message.includes("连接已切换"));
  assert.ok(!store.has("zhibanToken"));
  assert.equal(connection.current().baseUrl, config.baseUrl);
  const app={globalData:{selectedAffair:"owner-affair"}};global.getApp=()=>app;
  store.set("zhibanDevConnection",{baseUrl:"http://192.168.1.2:8788",key});
  store.set("zhibanToken","original-owner-token");store.set("zhibanExperience",{token:"original-owner-token",previousToken:"prior"});
  assert.throws(()=>connection.saveTemporary("https://invalid",key));assert.equal(connection.hasTemporaryBackup(),false);
  connection.saveTemporary("http://192.168.1.2:8792",key);
  assert.equal(connection.hasTemporaryBackup(),true);assert.equal(app.globalData.selectedAffair,"");assert.equal(store.has("zhibanToken"),false);
  store.set("zhibanToken","temporary-phone-token");
  connection.saveTemporary("http://192.168.1.2:8793",key);
  config.demo=false;assert.throws(()=>connection.restoreTemporary());config.demo=true;
  connection.restoreTemporary();
  assert.equal(store.get("zhibanToken"),"original-owner-token");assert.equal(store.get("zhibanExperience").previousToken,"prior");
  assert.equal(connection.current().baseUrl,"http://192.168.1.2:8788");assert.equal(app.globalData.selectedAffair,"owner-affair");
  assert.equal(connection.hasTemporaryBackup(),false);assert.throws(()=>connection.restoreTemporary());
  console.log(
    "PASS: private endpoint validation, code header, token clearing, stale-login rejection, production isolation",
  );
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
