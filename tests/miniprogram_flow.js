// 在 Node 内执行真实页面 JS 和 wx.request 适配器，连接真实临时 HTTP 服务。
// 仅验证页面业务逻辑，不模拟微信 WXML 渲染或平台授权。
const assert = require("node:assert/strict");
const path = require("node:path");
const store = new Map();
let nav = "";
let registration;
let savedFile = "";
const app = { globalData: {} };
global.getApp = () => app;
global.Page = (p) => {
  registration = p;
};
global.wx = {
  getStorageSync: (k) => store.get(k),
  setStorageSync: (k, v) => store.set(k, v),
  removeStorageSync: (k) => store.delete(k),
  request: (o) =>
    fetch(o.url, {
      method: o.method,
      headers: o.header,
      body: o.method === "GET" ? undefined : JSON.stringify(o.data),
    })
      .then(async (r) =>
        o.success({ statusCode: r.status, data: await r.json() }),
      )
      .catch(o.fail),
  showModal: (o) => o.success && o.success({ confirm: true }),
  redirectTo: (o) => {
    nav = o.url;
  },
  navigateTo: (o) => {
    nav = o.url;
  },
  switchTab: (o) => {
    nav = o.url;
  },
  setClipboardData: () => {},
  showToast: () => {},
  getFileSystemManager: () => ({
    writeFile: (o) => {
      savedFile = o.data;
      o.success();
    },
  }),
  showActionSheet: () => {},
  env: { USER_DATA_PATH: "/tmp" },
};
const root = path.join(__dirname, "../miniprogram");
const config = require(path.join(root, "config"));
const api = require(path.join(root, "utils/api"));
const { campusTimestamp } = require(path.join(root, "utils/dates"));
const campusDay = (value) => new Date(value+8*3600000).toISOString().slice(0,10);
config.baseUrl = process.env.TEST_BASE_URL;
function page(name) {
  const file = path.join(root, "pages", name, "index.js");
  delete require.cache[require.resolve(file)];
  require(file);
  const obj = {
    ...registration,
    data: structuredClone(registration.data),
    setData(v) {
      Object.assign(this.data, v);
    },
  };
  for (const k of Object.keys(obj))
    if (typeof obj[k] === "function") obj[k] = obj[k].bind(obj);
  return obj;
}
const event = (id) => ({ currentTarget: { dataset: { id } } });
async function main() {
  const capture = page("capture");
  capture.sample();
  await capture.parse();
  assert.ok(capture.data.parsed);
  await capture.save();
  const affairId = nav.split("id=")[1];
  assert.ok(affairId);
  const detail = page("detail");
  detail.onLoad({ id: affairId });
  await detail.load();
  assert.equal(detail.data.a.materials.length, 2);
  await detail.plan();
  const plan = page("plan");
  await plan.onLoad({ id: nav.split("id=")[1] });
  const actionKey = plan.data.plan.payload.actions[0].key;
  const oldDigest = plan.data.plan.digest;
  const editedDue = campusDay(Date.now()+86400000)+" 12:00";
  plan.editDate({
    currentTarget: { dataset: { key: actionKey } },
    detail: { value: editedDue },
  });
  assert.equal(plan.data.dirty, true);
  await plan.saveDates();
  assert.equal(plan.data.dirty, false);
  assert.notEqual(plan.data.plan.digest, oldDigest);
  await plan.execute();
  assert.equal(plan.data.result.task_count, 5);
  await plan.execute();
  assert.equal(plan.data.result.replayed, true);
  const tasks = page("tasks");
  await tasks.load();
  assert.ok(tasks.data.items.some((t) => t.due === editedDue));
  await detail.plan();
  const stalePlan = page("plan");
  await stalePlan.onLoad({ id: nav.split("id=")[1] });
  await tasks.toggle(event(tasks.data.items[0].id));
  assert.equal(tasks.data.items.filter((t) => t.done).length, 1);
  await stalePlan.execute();
  assert.equal(stalePlan.data.stale, true);
  stalePlan.regenerate();
  assert.ok(nav.includes("/pages/detail/index?id=" + affairId));
  const change = page("change");
  await change.onLoad({ id: affairId });
  const changedDeadline = campusDay(campusTimestamp(detail.data.a.deadline)+86400000)+" 18:00";
  change.setData({
    source: "虚构补充通知：截止改为"+changedDeadline+"，增加承诺书",
    deadline: changedDeadline,
    materialsText: detail.data.a.materials.join("、")+"、承诺书",
  });
  await change.preview();
  const update = page("plan");
  await update.onLoad({ id: nav.split("id=")[1] });
  await update.execute();
  await detail.load();
  assert.equal(detail.data.a.deadline, changedDeadline);
  assert.equal(detail.data.a.tasks.length, 6);
  const freshPlan = page("plan");
  await freshPlan.onLoad({ id: update.data.plan.id });
  assert.equal(freshPlan.data.result.status, "succeeded");
  await detail.calendar();
  assert.equal(savedFile.split("BEGIN:VTODO").length - 1, 6);
  const profile = page("profile");
  profile.setData({ content: "希望先展示材料清单" });
  await profile.save();
  assert.equal(profile.data.items.length, 1);
  detail.ask();
  const assistant = page("assistant");
  await assistant.onShow();
  assistant.setData({ question: "竞赛报名需要什么材料？" });
  await assistant.send();
  assert.equal(assistant.data.reply.mode, "rules");
  assert.equal(assistant.data.reply.sources[0].id, "notice");
  assert.equal(assistant.data.reply.memories_used.length, 1);
  await profile.remove(event(profile.data.items[0].id));
  assert.equal(profile.data.items.length, 0);
  const home = page("home");
  await home.load();
  assert.equal(home.data.total, 1);
  assert.equal(home.data.pending, 5);
  const messages = page("messages");
  await messages.load();
  assert.equal(messages.data.items.length, 2);
  await messages.read(event(messages.data.items[0].id));
  assert.equal(messages.data.items[0].is_read, 1);

  const mainToken = store.get("zhibanToken");
  await home.startExperience();
  assert.equal(api.isExperience(), true);
  assert.equal((await api.request("/api/affairs")).length, 0);
  const guestCapture = page("capture");
  guestCapture.onLoad({ experience: "1" });
  assert.ok(guestCapture.data.source.includes("虚构体验"));
  await guestCapture.parse();
  await guestCapture.save();
  const guestId = nav.split("id=")[1];
  const guestDetail = page("detail");
  guestDetail.onLoad({ id: guestId });
  await guestDetail.load();
  await guestDetail.plan();
  const guestPlan = page("plan");
  await guestPlan.onLoad({ id: nav.split("id=")[1] });
  await guestPlan.execute();
  const guestTasks = page("tasks");
  await guestTasks.load();
  const doneId = guestTasks.data.items[0].id;
  await guestTasks.toggle(event(doneId));
  const guestChange = page("change");
  await guestChange.onLoad({ id: guestId });
  assert.equal(guestChange.data.canSample, true);
  guestChange.sampleChange();
  await guestChange.preview();
  const guestUpdate = page("plan");
  await guestUpdate.onLoad({ id: nav.split("id=")[1] });
  await guestUpdate.execute();
  await guestTasks.load();
  assert.equal(guestTasks.data.items.length, 6);
  assert.equal(guestTasks.data.items.find((t) => t.id === doneId).done, 1);
  await home.stopExperience();
  assert.equal(store.get("zhibanToken"), mainToken);
  assert.equal(home.data.total, 1);
  await home.startExperience();
  assert.equal((await api.request("/api/affairs")).length, 0);
  await assert.rejects(api.request("/api/affairs/"+guestId), (e) => e.status === 404);
  await home.stopExperience();
  assert.equal(home.data.total, 1);
  console.log(
    "PASS: native page JS → real HTTP → SQLite: capture, plan, replay, tasks, change, memory, assistant, home, messages, two isolated guest experiences and owner restoration",
  );
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
