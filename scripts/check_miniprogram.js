// 无第三方依赖的源码契约检查；不代替微信开发者工具编译与真机测试。
const fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
const root = path.join(__dirname, "../miniprogram");
const app = JSON.parse(fs.readFileSync(path.join(root, "app.json")));
const project = JSON.parse(
  fs.readFileSync(path.join(root, "project.config.json")),
);
assert.equal(project.compileType, "miniprogram");
assert.equal(app.lazyCodeLoading, "requiredComponents");
let count = 0;
for (const name of app.pages) {
  for (const ext of ["js", "json", "wxml", "wxss"])
    assert.ok(
      fs.existsSync(path.join(root, name + "." + ext)),
      name + "." + ext,
    );
  JSON.parse(fs.readFileSync(path.join(root, name + ".json")));
  const code = fs.readFileSync(path.join(root, name + ".js"), "utf8");
  let page;
  vm.runInNewContext(
    code,
    {
      Page: (p) => (page = p),
      require: () => ({}),
      getApp: () => ({ globalData: {} }),
      wx: {},
    },
    { filename: name },
  );
  assert.ok(page && page.data, name + " must register a page");
  const wxml = fs.readFileSync(path.join(root, name + ".wxml"), "utf8");
  const supported = new Set([
    "view",
    "text",
    "button",
    "input",
    "textarea",
    "picker",
  ]);
  for (const tag of wxml.matchAll(/<\/?([a-z][a-z-]*)\b/g))
    assert.ok(
      supported.has(tag[1]),
      name + ": unexpected native component " + tag[1],
    );
  for (const match of wxml.matchAll(/bind(?:tap|input|change)="([^"]+)"/g))
    assert.equal(typeof page[match[1]], "function", name + ": " + match[1]);
  count++;
}
for (const item of app.tabBar.list) {
  assert.ok(app.pages.includes(item.pagePath));
  for (const key of ["iconPath", "selectedIconPath"]) {
    const b = fs.readFileSync(path.join(root, item[key]));
    assert.equal(b.subarray(1, 4).toString(), "PNG");
    assert.ok(b.length < 40000);
  }
}
for (const f of [
  "app.js",
  "config.js",
  ...fs
    .readdirSync(path.join(root, "utils"))
    .filter((f) => f.endsWith(".js"))
    .map((f) => "utils/" + f),
])
  new vm.Script(fs.readFileSync(path.join(root, f), "utf8"), { filename: f });
console.log(
  `PASS: ${count} pages, event handlers, 10 PNG icons, JS syntax and app configuration`,
);
