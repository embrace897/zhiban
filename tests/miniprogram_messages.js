const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
let definition;
const requests = [], errors = [];
vm.runInNewContext(fs.readFileSync("miniprogram/pages/messages/index.js", "utf8"), {
  Page: value => { definition = value; },
  require: () => ({request: (url, method) => new Promise((resolve, reject) => requests.push({url, method, resolve, reject})), error: error => errors.push(error)}),
});
const page = {...definition, data: structuredClone(definition.data), setData(value) {Object.assign(this.data, value);} };
const items = [{id:"a",is_read:0},{id:"b",is_read:1}];
const event = id => ({currentTarget:{dataset:{id}}});
async function main() {
  const first = page.onShow();
  assert.equal(page.data.loading, true);
  requests[0].resolve(items);
  await first;
  assert.equal(page.data.unread, 1);
  page.filter({currentTarget:{dataset:{filter:"unread"}}});
  assert.equal(page.data.visibleItems.length, 1);
  await page.read(event("b"));
  assert.equal(requests.length, 1);
  const read = page.read(event("a"));
  await page.read(event("a"));
  assert.equal(requests.length, 2);
  requests[1].reject(Error("更新失败"));
  await read;
  assert.equal(page.data.unread, 1);
  assert.equal(page.data.readingId, "");
  assert.equal(errors.length, 1);
  const retry = page.read(event("a"));
  requests[2].resolve({});
  await retry;
  assert.equal(page.data.unread, 0);
  assert.equal(page.data.visibleItems.length, 0);
  assert.equal(requests.length, 3); // 标记成功无需重新拉取整页。
  const old = page.load(), latest = page.load();
  requests[4].resolve(items);
  await latest;
  requests[3].reject(Error("旧失败"));
  await old;
  assert.equal(page.data.error, "");
  const staleRead = page.read(event("a"));
  const refresh = page.onShow();
  requests[6].resolve([{id:"a",is_read:0}]);
  await refresh;
  requests[5].resolve({});
  await staleRead;
  assert.equal(page.data.unread, 1); // 旧写入响应不可回填新加载的列表。
  const failed = page.load();
  requests[7].reject(Error("连接失败"));
  await failed;
  assert.equal(page.data.error, "连接失败");
  assert.equal(page.data.items.length, 0);
  assert.equal(page.data.loading, false);
  console.log("PASS: message filtering, read deduplication, failed write retention, latest load and stale write isolation");
}
main().catch(error => {console.error(error);process.exit(1);});
