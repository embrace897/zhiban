// 可选真实IDE测试：先启动隔离API，再通过官方cli auto --auto-port 9420打开工程。
// 不上传代码、不发送文件、不清理现有账号或任务；只新增带标识的虚构演示事务。
const automator = require(
  process.env.ZHIBAN_AUTOMATOR_MODULE || "miniprogram-automator",
);
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const output = path.resolve(
  process.env.ZHIBAN_WECHAT_OUTPUT || "../../outputs/微信验证",
);
fs.mkdirSync(output, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const steps = [];
const errors = [];
let mini;
async function until(check, label) {
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    if (await check()) return;
    await sleep(250);
  }
  throw new Error("Timeout: " + label);
}
async function route(expected) {
  let p;
  await until(async () => {
    p = await mini.currentPage();
    return p && p.path === expected;
  }, expected);
  return p;
}
async function button(page, label) {
  let found;
  await until(async()=>{
    for(const element of await page.$$('button'))if((await element.text()).includes(label)){found=element;return true;}
    return false;
  },'button '+label);
  return found;
}
async function tap(page, label) {
  await (await button(page, label)).tap();
}
async function confirmed(page, label) {
  await tap(page, label);
  await sleep(350);
  if (process.env.ZHIBAN_NATIVE_CONFIRM === "1")
    await mini.native().confirmModal();
}
function passed(name) {
  steps.push({ name, passed: true });
  console.log("PASS:", name);
}
async function screenshot(name) {
  await mini.screenshot({ path: path.join(output, name + ".png") });
}
async function screenshotSection(page,label,name){
 for(const item of await page.$$('.section'))if((await item.text()).includes(label)){
  const offset=await item.offset();
  await mini.pageScrollTo(Math.max(0,Number(await page.scrollTop())+offset.top-70));
  break;
 }
 await screenshot(name);
 await mini.pageScrollTo(0);
}
async function main() {
  mini = await automator.connect({
    wsEndpoint: process.env.ZHIBAN_AUTOMATION_WS || "ws://127.0.0.1:9420",
  });
  if (process.env.ZHIBAN_NATIVE_CONFIRM !== "1")
    await mini.mockWxMethod("showModal", { confirm: true, cancel: false });
  mini.on("exception", (e) =>
    errors.push(String(e.message || e.description || e)),
  );
  const sys = await mini.systemInfo();
  let page = await mini.reLaunch("/pages/home/index");
  await until(
    async () => await mini.evaluate(() => !!wx.getStorageSync("zhibanToken")),
    "real API session",
  );
  await until(async () => !(await page.data()).error, "home API");
  await screenshot("模拟器-首页");
  passed("真实小程序首页及API会话");
  await tap(page, "录入一则通知");
  page = await route("pages/capture/index");
  const finish = new Date(Date.now() + 10 * 86400000);
  const day = finish.toISOString().slice(0, 10);
  const title =
    "创新竞赛报名（模拟器验证-" +
    new Date().toISOString().replace(/[:.]/g, "-") +
    "）";
  const source =
    title +
    "\n截止时间：" +
    day +
    " 18:00\n提交平台：学院教学平台\n材料：报名表、作品说明\n本通知仅为虚构验证样例。";
  await (await page.$("textarea")).input(source);
  await tap(page, "辅助提取");
  await until(async () => (await page.data()).parsed, "notice parse");
  assert.equal((await page.data()).title, title);
  await screenshot("模拟器-通知核对");
  await confirmed(page, "已核对");
  page = await route("pages/detail/index");
  await until(async () => !!(await page.data()).a, "affair details");
  const affair = (await page.data()).a;
  assert.equal(affair.materials.length, 2);
  passed("文本输入、解析、核对及真实建档");
  await tap(page, "生成待确认");
  page = await route("pages/plan/index");
  await until(async () => !!(await page.data()).plan, "plan");
  const original = (await page.data()).plan;
  const editDay =
    new Date(Date.now() + 86400000).toISOString().slice(0, 10) + " 12:00";
  await (await page.$("input")).input(editDay);
  await until(async()=>(await page.data()).dirty,'date input binding');
  await tap(page, "保存任务日期");
  await until(async () => !(await page.data()).dirty, "save dates");
  assert.notEqual((await page.data()).plan.digest, original.digest);
  passed("原生输入控件编辑日期并更新确认摘要");
  await confirmed(page, "确认并执行");
  await until(async () => !!(await page.data()).result, "execute");
  const first = (await page.data()).result;
  assert.equal(first.task_count, 5);
  await screenshotSection(page,'执行成功',"模拟器-执行成功");
  await confirmed(page, "再次核验");
  await until(
    async () => (await page.data()).result.replayed,
    "execution replay",
  );
  assert.equal((await page.data()).result.id, first.id);
  passed("确认后落库执行及重复确认幂等（确认回调自动化桩）");
  await tap(page, "查看待办");
  page = await route("pages/tasks/index");
  await until(
    async () =>
      (await page.data()).items.some((t) => t.affair_id === affair.id),
    "tasks",
  );
  const before = (await page.data()).items.filter(
    (t) => t.affair_id === affair.id,
  );
  const card = await page.$('[data-id="' + before[0].id + '"]');
  assert.ok(card);
  await card.tap();
  await until(
    async () =>
      (await page.data()).items.some((t) => t.id === before[0].id && t.done),
    "task complete",
  );
  await screenshot("模拟器-待办");
  passed("待办真实勾选和完成状态持久化");
  page = await mini.navigateTo("/pages/detail/index?id=" + affair.id);
  await until(async () => !!(await page.data()).a, "detail reload");
  await tap(page, "分析变化");
  page = await route("pages/change/index");
  await until(
    async () => (await page.data()).materialsText.length > 0,
    "change initialized",
  );
  const newDay =
    new Date(finish.getTime() + 2 * 86400000).toISOString().slice(0, 10) +
    " 18:00";
  const textareas = await page.$$("textarea");
  await textareas[0].input("补充通知（虚构）：截止顺延两天，增加承诺书。");
  await (await page.$("input")).input(newDay);
  await textareas[1].input("报名表、作品说明、承诺书");
  await confirmed(page, "预览变化");
  page = await route("pages/plan/index");
  await until(async () => !!(await page.data()).plan, "change plan");
  assert.equal((await page.data()).plan.payload.kind, "change");
  await screenshotSection(page,'变化与影响',"模拟器-变更方案");
  await confirmed(page, "确认并执行");
  await until(async () => !!(await page.data()).result, "change execute");
  assert.equal((await page.data()).result.task_count, 6);
  page = await mini.navigateTo("/pages/detail/index?id=" + affair.id);
  await until(async () => !!(await page.data()).a, "changed detail");
  const after = (await page.data()).a;
  assert.equal(after.deadline, newDay);
  assert.equal(after.tasks.find((t) => t.id === before[0].id).done, 1);
  passed("补充通知、影响预览、确认调整及完成状态保留");
  // 新版IDE切换页面后，旧连接的App执行上下文可能失效，重新建立连接再访问全局API。
  await mini.disconnect();
  mini = await automator.connect({
    wsEndpoint: process.env.ZHIBAN_AUTOMATION_WS || "ws://127.0.0.1:9420",
  });
  mini.on("exception", (e) =>
    errors.push(String(e.message || e.description || e)),
  );
  page = await mini.currentPage();
  // 屏蔽选择分享目标面板；网络、业务和文件写入为真实调用。
  await mini.mockWxMethod("showActionSheet", { tapIndex: 0 });
  try {
    await tap(page, "导出待办");
    const file = await mini.evaluate(() => {
      const p = wx.env.USER_DATA_PATH + "/知办待办.ics";
      return wx.getFileSystemManager().readFileSync(p, "utf8");
    });
    assert.ok(file.includes("BEGIN:VCALENDAR"));
    assert.equal(file.split("BEGIN:VTODO").length - 1, 6);
    passed("真实小程序文件系统写入ICS（选择面板返回复制正文，未发送文件）");
  } finally {
    await mini.restoreWxMethod("showActionSheet");
  }
  await tap(page, "继续提问");
  page = await route("pages/assistant/index");
  await until(
    async () => (await page.data()).affairs.length > 0,
    "assistant context",
  );
  await (
    await page.$("textarea")
  ).input("请列出这次报名需要准备的材料和截止时间。");
  await tap(page, "发送问题");
  await until(async () => !!(await page.data()).reply, "assistant answer");
  const reply = (await page.data()).reply;
  assert.equal(reply.confirmed_fields.deadline, newDay);
  assert.ok(reply.sources.some((s) => s.id === "notice"));
  await screenshot("模拟器-助手来源");
  passed("真实助手请求、更新后的核对字段及原文来源");
  page = await mini.navigateTo("/pages/messages/index");
  await until(
    async () => (await page.data()).items.some((m) => m.title === title),
    "messages",
  );
  const messages = (await page.data()).items.filter((m) => m.title === title);
  assert.equal(messages.length, 2);
  await (await page.$('[data-id="' + messages[0].id + '"]')).tap();
  await until(
    async () =>
      (await page.data()).items.find((m) => m.id === messages[0].id).is_read,
    "read message",
  );
  passed("内部消息与已读更新");
  assert.equal(errors.length, 0, errors.join("\n"));
  const report = {
    checked_at: new Date().toISOString(),
    status: "passed",
    steps,
    exception_count: errors.length,
    environment: {
      platform: sys.platform,
      model: sys.model,
      SDKVersion: sys.SDKVersion,
      screenWidth: sys.screenWidth,
      screenHeight: sys.screenHeight,
    },
    mode: "real WeChat DevTools simulator + real configured API + isolated SQLite",
    boundaries: [
      "Not a phone device test",
      "showModal confirmation callbacks mocked unless ZHIBAN_NATIVE_CONFIRM=1; not manual confirmation UI validation",
      "Native share target panel suppressed; no file sent",
      "No WeChat account login API or external model credentials tested",
    ],
    confirmed_task_count: 6,
    appId: "not included in report",
  };
  fs.writeFileSync(
    path.join(output, "模拟器验证报告.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log("PASS: all simulator flow checks");
}
main()
  .catch((e) => {
    console.error(e);
    fs.writeFileSync(
      path.join(output, "模拟器验证失败.json"),
      JSON.stringify(
        { at: new Date().toISOString(), error: String(e), steps },
        null,
        2,
      ),
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mini) {
      await mini.restoreWxMethod("showModal").catch(() => {});
      await mini.disconnect();
    }
  });
