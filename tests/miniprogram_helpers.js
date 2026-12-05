const assert = require("node:assert/strict");
const dates = require("../miniprogram/utils/dates");
const when = Date.parse("2026-12-04T10:00:00+08:00");
assert.equal(dates.campusTimestamp("2026-12-04 10:00"), when);
assert.equal(
  dates.campusTimestamp("2026-12-04"),
  Date.parse("2026-12-04T23:59:00+08:00"),
);
const items = dates.decorate(
  [
    { id: "done", due: "2026-12-03 08:00", done: 1 },
    { id: "later", due: "2026-12-06 18:00", done: 0 },
    { id: "soon", due: "2026-12-04 11:00", done: 0 },
    { id: "late", due: "2026-12-04 09:59", done: 0 },
  ],
  when,
);
assert.deepEqual(
  items.map((t) => t.id),
  ["late", "soon", "later", "done"],
);
assert.equal(items[0].overdue, true);
assert.equal(items[1].dueSoon, true);
assert.equal(items[3].overdue, false);
let action;
let written;
let shared = 0;
let copied = "";
global.wx = {
  env: { USER_DATA_PATH: "/private" },
  getFileSystemManager: () => ({
    writeFile: (o) => {
      written = o;
      o.success();
    },
  }),
  showActionSheet: (o) => {
    action = o;
  },
  setClipboardData: (o) => {
    copied = o.data;
  },
  shareFileMessage: () => {
    shared++;
  },
  showToast: () => {},
  showModal: () => {},
};
async function main() {
  const files = require("../miniprogram/utils/files");
  const artifact = {
    filename: "../材料.ics",
    content: "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n",
  };
  await files.exportArtifact(artifact);
  assert.ok(written.filePath.startsWith("/private/"));
  assert.ok(!written.filePath.includes("../"));
  assert.equal(shared, 0);
  assert.equal(copied, "");
  action.success({ tapIndex: 0 });
  assert.equal(copied, artifact.content);
  assert.equal(shared, 0);
  action.success({ tapIndex: 1 });
  assert.equal(shared, 1);
  wx.getFileSystemManager = () => ({ writeFile: (o) => o.fail() });
  await assert.rejects(files.saveArtifact(artifact), (e) =>
    e.message.includes("保存失败"),
  );
  const store = new Map([["zhibanToken", "old-token"]]);
  let held;
  wx.getStorageSync = (k) => store.get(k);
  wx.setStorageSync = (k, v) => store.set(k, v);
  wx.removeStorageSync = (k) => store.delete(k);
  wx.request = (o) => {
    held = o;
  };
  const api = require("../miniprogram/utils/api");
  const oldRequest = api.request("/api/old-write", "POST", {});
  store.set("zhibanToken", "new-token");
  held.success({ statusCode: 401, data: { error: "expired" } });
  await assert.rejects(oldRequest, (e) => e.status === 401);
  assert.equal(store.get("zhibanToken"), "new-token");
  store.clear();
  let logins = 0;
  let loginResponse;
  wx.request = (o) => {
    if (o.url.endsWith("/api/login")) {
      logins++;
      loginResponse = o;
    } else o.success({ statusCode: 200, data: { data: [] } });
  };
  const first = api.request("/api/tasks");
  const second = api.request("/api/affairs");
  await Promise.resolve();
  assert.equal(logins, 1);
  loginResponse.success({
    statusCode: 200,
    data: { data: { token: "shared-token" } },
  });
  await Promise.all([first, second]);
  assert.equal(logins, 1);
  console.log(
    "PASS: campus timezone, urgency order, explicit file export, expired-session race, shared login",
  );
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
