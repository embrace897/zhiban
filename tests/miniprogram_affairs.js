const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
let definition;
const requests = [];
vm.runInNewContext(fs.readFileSync("miniprogram/pages/affairs/index.js", "utf8"), {
  Page: value => { definition = value; },
  require: () => ({request: () => new Promise((resolve, reject) => requests.push({resolve, reject}))}),
});
const page = {...definition, data: structuredClone(definition.data), setData(value) {Object.assign(this.data, value);} };
const items = [
  {id:"a",title:"AI竞赛报名",location:"学院平台",status:"active"},
  {id:"b",title:"课程材料",location:"教学楼",status:"completed"},
];
const ids = () => Array.from(page.data.visibleItems, item => item.id);
async function main() {
  const first = page.onShow();
  page.search({detail:{value:" ai "}});
  requests[0].resolve(items);
  await first;
  assert.deepEqual(ids(), ["a"]);
  page.filter({currentTarget:{dataset:{filter:"completed"}}});
  assert.deepEqual(ids(), []);
  page.search({detail:{value:"教学"}});
  assert.deepEqual(ids(), ["b"]);
  page.reset();
  assert.deepEqual(ids(), ["a", "b"]);
  const older = page.load(), newer = page.load();
  requests[2].resolve([items[1]]);
  await newer;
  requests[1].resolve(items);
  await older;
  assert.deepEqual(ids(), ["b"]);
  const failed = page.onShow();
  assert.deepEqual(ids(), []);
  requests[3].reject(Error("连接失败"));
  await failed;
  assert.equal(page.data.error, "连接失败");
  assert.equal(page.data.loading, false);
  console.log("PASS: combined title/location search and status filters, reset, latest load wins, failure clears stale rows");
}
main().catch(error => {console.error(error);process.exit(1);});
