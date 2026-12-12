const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const demo = require("../miniprogram/utils/demo");
function setup(api) {
  let definition;
  const events = [];
  vm.runInNewContext(fs.readFileSync("miniprogram/pages/capture/index.js", "utf8"), {
    Page: (d) => { definition = d; },
    require: (name) => name.includes("/demo") ? demo : api,
    wx: { showToast: (e) => events.push(e), redirectTo: (e) => events.push(e) },
  });
  return { ...definition, data: structuredClone(definition.data), events,
    setData(v) { Object.assign(this.data, v); } };
}
const input = (field, value) => ({ currentTarget: { dataset: { field } }, detail: { value } });
async function main() {
  const errors = [];
  let resolveParse;
  const a = setup({ error: (e) => errors.push(e), request: () => new Promise((r) => { resolveParse = r; }) });
  a.input(input("source", "旧通知"));
  const pending = a.parse();
  a.input(input("source", "新通知"));
  resolveParse({ title: "旧标题", materials: ["旧材料"] });
  await pending;
  assert.equal(a.data.parsed, false);
  assert.equal(a.data.title, "");
  assert.equal(a.data.busy, false);
  assert.ok(a.events[0].title.includes("重新提取"));
  a.setData({ parsed: true });
  a.input(input("source", "再次修改"));
  assert.equal(a.data.parsed, false);
  await a.save();
  assert.ok(errors[0].message.includes("重新提取"));

  let confirm, created = 0, confirmations = 0;
  const b = setup({ error: (e) => { throw e; },
    confirm: () => { confirmations++; return new Promise((r) => { confirm = r; }); },
    request: async () => { created++; return { id: "only-one-affair" }; } });
  b.setData({ parsed: true, source: "已核对通知", title: "比赛", materialsText: "报名表" });
  const first = b.save();
  await b.save();
  assert.equal(confirmations, 1);
  confirm(true);
  await first;
  assert.equal(created, 1);
  assert.equal(b.data.busy, false);
  assert.equal(b.events.length, 1);
  const c = setup({ confirm: async () => false, request: async () => { throw Error("must not create"); } });
  c.setData({ parsed: true });
  await c.save();
  assert.equal(c.data.busy, false);
  console.log("PASS: changed source invalidates review; stale parse discarded; unreviewed save blocked; duplicate confirmation suppressed; cancellation releases state");
}
main().catch((e) => { console.error(e); process.exit(1); });
