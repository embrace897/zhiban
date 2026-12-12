const assert = require("node:assert/strict");
const store = new Map([["zhibanToken", "main-token"]]);
const app = { globalData: { selectedAffair: "owner-affair" } };
let sequence = 0, expired = false, offline = false, hold = false;
const held = [], log = [];
global.getApp = () => app;
global.wx = {
  getStorageSync: (k) => store.get(k), setStorageSync: (k, v) => store.set(k, v),
  removeStorageSync: (k) => store.delete(k), showToast: () => {}, showModal: () => {},
  request: (o) => {
    log.push(o);
    if (hold && (o.url.endsWith("/api/affairs") || o.url.endsWith("/api/tasks"))) {
      held.push(() => o.success({ statusCode: 200, data: { data: o.url.endsWith("/api/affairs") ? [{ id: "owner-private" }] : [] } }));
      return;
    }
    if (offline) return o.fail();
    const code = expired && o.header.Authorization.includes("guest-") ? 401 : 200;
    const data = o.url.endsWith("/api/demo/experience") ? { token: "guest-"+(++sequence), experience: true } : { ok: true };
    setImmediate(() => o.success({ statusCode: code, data: code === 401 ? { error: "expired" } : { data } }));
  },
};
const api = require("../miniprogram/utils/api");
const config = require("../miniprogram/config");
async function main() {
  await api.beginExperience();
  assert.equal(api.isExperience(), true);
  assert.equal(store.get("zhibanExperience").previousToken, "main-token");
  const first = store.get("zhibanToken");
  await assert.rejects(api.beginExperience());
  await api.endExperience();
  assert.equal(store.get("zhibanToken"), "main-token");
  assert.equal(log.at(-1).header.Authorization, "Bearer "+first);
  await api.beginExperience();
  assert.notEqual(store.get("zhibanToken"), first);
  expired = true;
  await assert.rejects(api.request("/api/me"), (e) => e.message.includes("已返回原账户"));
  assert.equal(store.get("zhibanToken"), "main-token");
  assert.equal(api.isExperience(), false);
  expired = false;

  let definition;
  global.Page = (d) => { definition = d; };
  require("../miniprogram/pages/home/index");
  const home = { ...definition, data: structuredClone(definition.data), setData(v) { Object.assign(this.data, v); } };
  hold = true;
  const load = home.load();
  await new Promise((r) => setImmediate(r));
  await api.beginExperience();
  held.forEach((finish) => finish());
  await load;
  assert.equal(home.data.affairs.length, 0, "late owner response must not be shown to guest");
  hold = false;
  offline = true;
  const result = await api.endExperience();
  assert.equal(result.revoked, false);
  assert.equal(store.get("zhibanToken"), "main-token");
  offline = false;
  config.demo = false;
  await assert.rejects(api.beginExperience());
  config.demo = true;
  console.log("PASS: guest isolation, main account restoration, expiry recovery, stale-owner-response rejection, offline exit and production entry disabled");
}
main().catch((e) => { console.error(e); process.exit(1); });
