// 官方真实模拟器 + 独立loopback API；确认框使用显式测试桩。不是手机或真实同学试用。
const automator = require(process.env.ZHIBAN_AUTOMATOR_MODULE || "miniprogram-automator");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const output = path.resolve(process.env.ZHIBAN_BETA_OUTPUT || "docs/assignment-4");
fs.mkdirSync(path.join(output, "screenshots"), { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const steps = [], exceptions = [];
let mini, saved, modalMocked = false;
async function until(check, name) {
  const end = Date.now()+25000;
  while (Date.now()<end) { if (await check()) return; await sleep(200); }
  throw Error("Timeout: "+name);
}
async function route(name) {
  let page;
  await until(async () => { page=await mini.currentPage(); return page && page.path===name; }, name);
  return page;
}
async function tap(page, text) {
  let button;
  await until(async () => {
    for (const item of await page.$$("button")) if ((await item.text()).includes(text)) { button=item; return true; }
    return false;
  }, "button "+text);
  await button.tap();
}
async function shot(name) {
  await sleep(250);
  await mini.screenshot({ path:path.join(output,"screenshots",name+".png") });
}
async function section(page, text, name) {
  for (const item of await page.$$(".section")) if ((await item.text()).includes(text)) {
    const off=await item.offset();
    await mini.pageScrollTo(Math.max(0,Number(await page.scrollTop())+off.top-60));
    break;
  }
  await shot(name);
  await mini.pageScrollTo(0);
}
function pass(name) { steps.push({name,passed:true}); console.log("PASS:",name); }
async function main() {
  mini=await automator.connect({wsEndpoint:process.env.ZHIBAN_AUTOMATION_WS || "ws://127.0.0.1:9420"});
  mini.on("exception", (e) => exceptions.push(String(e.message || e.description || e)));
  await until(async () => {
    try { return await mini.evaluate(() => typeof getApp === "function" && !!getApp() && typeof wx.showModal === "function" && typeof wx.getStorageSync === "function"); }
    catch (_) { return false; }
  }, "app initialized");
  saved=await mini.evaluate(() => {
    const data={};
    for (const k of ["zhibanToken","zhibanDevConnection","zhibanExperience"]) data[k]=wx.getStorageSync(k)||null;
    data.selectedAffair=getApp().globalData.selectedAffair || "";
    return data;
  });
  await mini.mockWxMethod("showModal",{confirm:true,cancel:false});
  modalMocked = true;
  await mini.evaluate((port) => {
    wx.removeStorageSync("zhibanToken"); wx.removeStorageSync("zhibanExperience");
    wx.setStorageSync("zhibanDevConnection",{baseUrl:"http://10.0.0.1:"+port,key:"isolated-simulator-fixture-code"});
    getApp().globalData.selectedAffair="";
  },Number(process.env.ZHIBAN_BETA_PORT || 8791));
  const sys=await mini.systemInfo();
  let page=await mini.reLaunch("/pages/home/index");
  await until(async () => await mini.evaluate(() => !!wx.getStorageSync("zhibanToken")),"demo login");
  await until(async () => !(await page.data()).error,"home API");
  await shot("beta-home");
  const mainToken=await mini.evaluate(() => wx.getStorageSync("zhibanToken"));
  pass("真实首页与三步首次使用引导");
  await tap(page,"先用虚构样例");
  page=await route("pages/capture/index");
  await until(async () => (await page.data()).source.includes("虚构体验"),"rolling sample");
  const firstGuest=await mini.evaluate(() => wx.getStorageSync("zhibanToken"));
  assert.notEqual(firstGuest,mainToken);
  await tap(page,"辅助提取");
  await until(async () => (await page.data()).parsed,"review fields");
  await shot("beta-review");
  pass("独立嘉宾身份、滚动样例与真实核对页面");
  await tap(page,"已核对");
  page=await route("pages/detail/index");
  await until(async () => !!(await page.data()).a,"affair details");
  const affair=(await page.data()).a;
  await tap(page,"生成待确认");
  page=await route("pages/plan/index");
  await until(async () => !!(await page.data()).plan,"pending plan");
  await shot("beta-plan");
  await tap(page,"确认并执行");
  await until(async () => !!(await page.data()).result,"execute");
  assert.equal((await page.data()).result.task_count,5);
  await section(page,"执行成功","beta-executed");
  pass("确认后实际创建五项任务及材料提纲");
  await tap(page,"查看待办");
  page=await route("pages/tasks/index");
  await until(async () => (await page.data()).items.length===5,"tasks");
  await tap(page,"待完成");
  await until(async () => (await page.data()).filter==="pending","pending filter");
  const done=(await page.data()).items.find((t) => t.title.includes("准备材料：报名表"));
  await (await page.$('[data-id="'+done.id+'"]')).tap();
  await until(async () => (await page.data()).items.find((t) => t.id===done.id).done,"checked task");
  await until(async () => (await page.data()).visibleItems.length===4,"pending task removed after completion");
  await shot("ux-pending-filter");
  await tap(page,"已完成");
  await until(async () => (await page.data()).visibleItems.length===1 && (await page.data()).completed===1,"completed filter");
  await shot("ux-completed-filter");
  await tap(page,"全部");
  await until(async () => (await page.data()).visibleItems.length===5,"all filter restored");
  pass("待办筛选、完成计数与勾选后的列表即时更新");
  pass("原生待办控件勾选并写入数据库");
  page=await mini.navigateTo("/pages/detail/index?id="+affair.id);
  await until(async () => !!(await page.data()).a,"reload affair");
  await tap(page,"收到补充通知");
  page=await route("pages/change/index");
  await until(async () => (await page.data()).canSample,"sample eligibility");
  await tap(page,"填入补充通知样例");
  await until(async () => (await page.data()).deadline !== affair.deadline,"sample fields applied");
  const changed=(await page.data()).deadline;
  await shot("beta-change-input");
  await tap(page,"核对完成");
  page=await route("pages/plan/index");
  await until(async () => !!(await page.data()).plan,"change preview");
  assert.equal((await page.data()).plan.payload.diff.deadline[0],affair.deadline);
  await section(page,"变化与影响","beta-change-preview");
  pass("补充通知样例与执行前差异预览");
  await tap(page,"确认并执行");
  await until(async () => !!(await page.data()).result,"execute change");
  await tap(page,"查看待办");
  page=await route("pages/tasks/index");
  await until(async () => (await page.data()).items.length===6,"six tasks");
  assert.equal((await page.data()).items.find((t) => t.id===done.id).done,1);
  await shot("beta-tasks-after-change");
  const completedElement=await page.$('[data-id="'+done.id+'"]');
  const completedOffset=await completedElement.offset();
  await mini.pageScrollTo(Math.max(0,Number(await page.scrollTop())+completedOffset.top-160));
  await shot("beta-completed-task-retained");
  pass("变更后六项任务，原已完成状态保留");
  page=await mini.navigateTo("/pages/detail/index?id="+affair.id);
  await until(async () => !!(await page.data()).a,"updated detail");
  await tap(page,"继续提问");
  page=await route("pages/assistant/index");
  await until(async () => (await page.data()).affairs.length>0,"assistant context");
  await tap(page,"这件事需要准备哪些材料");
  await until(async () => (await page.data()).question.includes("准备哪些材料"),"suggestion filled");
  assert.equal((await page.data()).reply,null,"suggestion does not send automatically");
  await shot("ux-question-suggestions");
  pass("常用问题填入输入框，由用户继续编辑并确认发送");
  await (await page.$("textarea")).input("最新截止时间、提交平台和材料是什么？");
  await tap(page,"发送问题");
  await until(async () => !!(await page.data()).reply,"answer");
  const reply=(await page.data()).reply;
  assert.equal(reply.confirmed_fields.deadline,changed);
  assert.equal(reply.tool_trace[1].status,"completed");
  assert.equal((await page.data()).showProcess,false);
  await section(page,"规则辅助回答","ux-answer-summary");
  await tap(page,"查看处理过程");
  await section(page,"本次处理步骤","beta-assistant");
  pass("真实问答、更新字段、MCP处理步骤与来源");
  page=await mini.switchTab("/pages/home/index");
  await until(async () => (await page.data()).experience,"guest home");
  await tap(page,"退出体验");
  await until(async () => !(await page.data()).experience,"restore owner");
  assert.equal(await mini.evaluate(() => wx.getStorageSync("zhibanToken")),mainToken);
  await tap(page,"先用虚构样例");
  await route("pages/capture/index");
  assert.notEqual(await mini.evaluate(() => wx.getStorageSync("zhibanToken")),firstGuest);
  page=await mini.switchTab("/pages/affairs/index");
  await until(async () => (await page.data()).items.length===0,"second guest empty records");
  page=await mini.switchTab("/pages/home/index");
  await until(async () => (await page.data()).experience && (await page.data()).total===0,"second guest home");
  await shot("beta-second-guest");
  await tap(page,"退出体验");
  await until(async () => !(await page.data()).experience,"final restore");
  pass("两次独立体验会话与原账户恢复（自动化，非真实同学试用）");
  assert.equal(exceptions.length,0,exceptions.join("\n"));
  fs.writeFileSync(path.join(output,"simulator-results.json"),JSON.stringify({checked_at:new Date().toISOString(),status:"passed",steps,exception_count:exceptions.length,
    environment:{platform:sys.platform,model:sys.model,SDKVersion:sys.SDKVersion,screenWidth:sys.screenWidth,screenHeight:sys.screenHeight},
    scope:"real WeChat DevTools simulator + isolated loopback HTTP/SQLite; showModal callbacks mocked; no phone, real participants, real WeChat login or external model validation"},null,2)+"\n");
}
main().catch((e) => {
  console.error(e);
  fs.writeFileSync(path.join(output,"simulator-failure.json"),JSON.stringify({at:new Date().toISOString(),error:String(e),steps},null,2));
  process.exitCode=1;
}).finally(async () => {
  if (mini) {
    if (saved) await mini.evaluate((data) => {
      for (const k of ["zhibanToken","zhibanDevConnection","zhibanExperience"]) {
        if (data[k]===null) wx.removeStorageSync(k); else wx.setStorageSync(k,data[k]);
      }
      getApp().globalData.selectedAffair=data.selectedAffair;
    },saved).catch(() => {});
    if (modalMocked) await mini.restoreWxMethod("showModal").catch(() => {});
    await mini.disconnect();
  }
});
