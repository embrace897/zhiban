const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
let definition, resolveConfirm, confirmValue = true, confirmations = 0, writes = 0;
const requests = [], errors = [], routes = [];
vm.runInNewContext(fs.readFileSync("miniprogram/pages/detail/index.js", "utf8"), {
  Page: value => { definition = value; },
  require: () => ({
    request: (url, method) => {
      if (method === "POST") { writes++; return Promise.resolve({}); }
      return new Promise((resolve, reject) => requests.push({resolve, reject}));
    },
    confirm: () => { confirmations++; return confirmValue === "pending" ? new Promise(resolve => {resolveConfirm = resolve;}) : Promise.resolve(confirmValue); },
    error: error => errors.push(error),
  }),
  wx: {switchTab: value => routes.push(value.url)},
});
const page = {...definition, data: structuredClone(definition.data), setData(value) {Object.assign(this.data, value);} };
const affair = {status:"active",title:"报名"};
async function main() {
  page.onLoad({id:"a"});
  const old = page.onShow(), latest = page.load();
  requests[1].resolve(affair);
  await latest;
  requests[0].reject(Error("旧错误"));
  await old;
  assert.equal(page.data.a.title, "报名");
  assert.equal(page.data.error, "");
  const failed = page.load();
  assert.equal(page.data.a, null);
  requests[2].reject(Error("连接失败"));
  await failed;
  assert.equal(page.data.error, "连接失败");
  assert.equal(page.data.loading, false);
  await page.complete();
  assert.equal(confirmations, 0);
  page.setData({a:affair});
  confirmValue = "pending";
  const first = page.complete();
  await page.complete();
  assert.equal(confirmations, 1);
  resolveConfirm(false);
  await first;
  assert.equal(writes, 0);
  assert.equal(page.data.busy, false);
  confirmValue = true;
  const completed = page.complete();
  await new Promise(setImmediate);
  requests[3].resolve({...affair,status:"completed"});
  await completed;
  await page.complete();
  assert.equal(writes, 1);
  assert.equal(confirmations, 2);
  assert.equal(page.data.busy, false);
  page.tasks();
  assert.equal(routes[0], "/pages/tasks/index");
  assert.equal(errors.length, 0);
  console.log("PASS: detail refresh races, failure state, completion cancellation/duplicate suppression, task navigation");
}
main().catch(error => {console.error(error);process.exit(1);});
