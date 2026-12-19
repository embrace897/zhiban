// 仅用于独立临时演示数据库；恢复原会话，不对真实账号或联系人操作。
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const automator = require(process.env.ZHIBAN_AUTOMATOR_MODULE || "miniprogram-automator");
const demo = require("../miniprogram/utils/demo");
const out = path.resolve(process.env.ZHIBAN_ACCOUNT_OUTPUT || "outputs/account-simulator");
const port = Number(process.env.ZHIBAN_BETA_PORT || 8791);
if (process.env.ZHIBAN_ISOLATED_ACCOUNT_FIXTURE !== "1") throw Error("Requires an isolated disposable fixture database");
let mini, saved, filesBefore, gateIndex=0;
const testDialogs=process.env.ZHIBAN_ACCOUNT_TEST_DIALOGS==="1",mocked=[];
const gateDirectory=process.env.ZHIBAN_ACCOUNT_GATE;
if(!gateDirectory)throw Error("Requires a desktop confirmation gate directory");
const exceptions = [], steps = [];
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(check, label) { const end=Date.now()+25000;while(Date.now()<end) { if (await check()) return; await wait(200); } throw Error("Timeout: "+label); }
async function call(route, method="GET", data, token="", status=200) {
  const response = await fetch("http://127.0.0.1:"+port+route, {method, headers:{"Content-Type":"application/json",Authorization:"Bearer "+token}, ...(data ? {body:JSON.stringify(data)} : {})});
  const body = await response.json(); assert.equal(response.status,status,body.error); return body.data;
}
async function tap(page, text) { for (const button of await page.$$("button")) if ((await button.text()).includes(text)) { await button.tap(); return; } throw Error("Missing button: "+text); }
async function shot(name) { await mini.screenshot({path:path.join(out,name+".png")}); }
async function gate(label) { if(testDialogs){await wait(400);return;}const name=path.join(gateDirectory,String(++gateIndex));console.log("DESKTOP ACTION",gateIndex,label);const end=Date.now()+180000;while(!fs.existsSync(name)){if(Date.now()>end)throw Error("Desktop action timeout: "+label);await wait(200);}await wait(300); }
async function modal(confirm) { await gate(confirm ? "确认弹窗" : "取消弹窗"); }
function pass(name) { steps.push(name); console.log("PASS:",name); }
async function main() {
  fs.mkdirSync(out,{recursive:true});
  const login=await call("/api/login","POST",{}), other=await call("/api/login","POST",{});
  const source=demo.notice(), parsed=await call("/api/parse","POST",{source},login.token);
  const affair=await call("/api/affairs","POST",{...parsed,source,reviewed:true},login.token);
  const plan=await call("/api/affairs/"+affair.id+"/plans","POST",{},login.token);
  await call("/api/plans/"+plan.id+"/execute","POST",{confirmed:true,digest:plan.digest},login.token);
  await call("/api/memories","POST",{confirmed:true,content:"虚构测试偏好：先列清单"},login.token);
  const otherAffair=await call("/api/affairs","POST",{...parsed,title:"OTHER_ACCOUNT_FIXTURE",source,reviewed:true},other.token);
  mini=await automator.connect({wsEndpoint:process.env.ZHIBAN_AUTOMATION_WS||"ws://127.0.0.1:9420"});
  mini.on("exception",e=>exceptions.push(String(e.message||e.description||e)));
  saved=await mini.evaluate(()=>({token:wx.getStorageSync("zhibanToken")||null,connection:wx.getStorageSync("zhibanDevConnection")||null,experience:wx.getStorageSync("zhibanExperience")||null,selected:getApp().globalData.selectedAffair||""}));
  if(testDialogs){
    await mini.evaluate(()=>{getApp().globalData.__accountDialogQueue=[true,false,true,false,true,true,true];});
    await mini.mockWxMethod("showModal",function(){const confirm=getApp().globalData.__accountDialogQueue.shift();return {confirm,cancel:!confirm};});mocked.push("showModal");
    await mini.mockWxMethod("showActionSheet",{tapIndex:0});mocked.push("showActionSheet");
    await mini.mockWxMethod("setClipboardData",{errMsg:"setClipboardData:ok"});mocked.push("setClipboardData");
  }
  filesBefore=await mini.evaluate(()=>wx.getFileSystemManager().readdirSync(wx.env.USER_DATA_PATH));
  await mini.evaluate(d=>{wx.setStorageSync("zhibanToken",d.token);wx.removeStorageSync("zhibanExperience");wx.setStorageSync("zhibanDevConnection",{baseUrl:"http://10.0.0.1:"+d.port,key:"isolated-account-fixture-code"});getApp().globalData.selectedAffair=d.affair;},{token:login.token,port,affair:affair.id});
  let page=await mini.reLaunch("/pages/profile/index");
  await until(async()=>!(await page.data()).loading && !(await page.data()).error,"profile ready");
  console.log("READY: isolated fictional profile");
  await tap(page,"隐私与数据处理说明");await wait(3000);
  await until(async()=>{page=await mini.currentPage();return page.path==="pages/privacy/index";},"privacy page");
  const policy=await page.data();for(const key of ["operator","supportEmail","privacyEmail","effectiveDate"])assert.equal(policy[key],"");
  assert.ok(policy.sections.some(s=>s.body.includes("未启用按固定天数自动清理")));
  assert.equal(await mini.evaluate(()=>wx.getStorageSync("zhibanToken")),login.token);await shot("privacy-data-rules");
  await mini.pageScrollTo(10000);await shot("privacy-rights-and-blank-contact");
  page=await mini.navigateBack();await until(async()=>!(await page.data()).loading,"back from privacy");pass("客户端可读数据规则、个人资料留空及阅读不改变身份");
  await tap(page,"导出我的数据"); await shot("export-confirmation"); await modal(true);
  await until(async()=>await mini.evaluate(before=>wx.getFileSystemManager().readdirSync(wx.env.USER_DATA_PATH).some(n=>!before.includes(n)&&/^zhiban-personal-data.*\.json$/.test(n)),filesBefore),"export written");
  if(!testDialogs)assert.equal((await page.data()).busy,true,"export remains locked while destination choice is pending");
  const exported=await mini.evaluate(before=>{
    const f=wx.getFileSystemManager(), names=f.readdirSync(wx.env.USER_DATA_PATH).filter(n=>!before.includes(n)&&/^zhiban-personal-data.*\.json$/.test(n));
    return names.map(name=>({name,content:f.readFileSync(wx.env.USER_DATA_PATH+"/"+name,"utf8")}));
  },filesBefore);
  assert.equal(exported.length,1);const content=exported[0].content, records=JSON.parse(content).records;
  assert.equal(records.affairs[0].id,affair.id);assert.ok(records.tasks.length);assert.ok(records.plans.length);assert.ok(records.executions.length);assert.ok(records.messages.length);assert.ok(records.memories.length);assert.ok(records.audit_logs.length);
  assert.ok(!content.includes("OTHER_ACCOUNT_FIXTURE"));assert.ok(!content.includes(login.token));assert.ok(!content.includes("token_hash"));
  fs.writeFileSync(path.join(out,"fictional-personal-data.json"),content+"\n");
  await shot("export-destination-choice");await gate("取消文件复制分享菜单，不发送文件");
  await until(async()=>!(await page.data()).busy,"export finished");pass(testDialogs?"实际写入JSON、七类本人数据、账号隔离（复制结果为测试桩）":"实际写入JSON、七类本人数据、账号隔离、文件选择取消与操作锁");
  await tap(page,"注销账号及在线数据");await shot("delete-first-confirmation");await modal(false);
  assert.equal((await page.data()).deleted,false);assert.equal((await call("/api/affairs","GET",null,login.token)).length,1);pass("首次确认取消保留账号与数据");
  await tap(page,"注销账号及在线数据");await modal(true);await shot("delete-second-confirmation");await modal(false);
  assert.equal((await page.data()).deleted,false);assert.equal((await call("/api/memories","GET",null,login.token)).length,1);pass("第二次确认取消保留账号与数据");
  await tap(page,"注销账号及在线数据");await modal(true);await modal(true);
  await until(async()=>(await page.data()).deleted && !(await page.data()).busy,"account deleted");
  const local=await mini.evaluate(()=>({token:!!wx.getStorageSync("zhibanToken"),experience:!!wx.getStorageSync("zhibanExperience"),selected:getApp().globalData.selectedAffair}));
  assert.deepEqual(local,{token:false,experience:false,selected:""});await shot("account-deleted");
  await call("/api/account/export","GET",null,login.token,401);
  assert.equal((await call("/api/affairs","GET",null,other.token))[0].id,otherAffair.id);
  await wait(500);assert.equal(await mini.evaluate(()=>!!wx.getStorageSync("zhibanToken")),false);pass("双重确认注销成功、旧会话失效、其他账号保留、结果页不自动登录");
  await tap(page,"返回首页");
  await until(async()=>{page=await mini.currentPage();return page.path==="pages/home/index"&&!(await page.data()).loading;},"return home");
  assert.equal((await page.data()).total,0);assert.equal((await page.data()).pending,0);
  assert.notEqual(await mini.evaluate(()=>wx.getStorageSync("zhibanToken")),login.token);
  await shot("fresh-empty-home");pass("主动返回首页后获得空白身份与空待办");
  page=await mini.switchTab("/pages/profile/index");await until(async()=>!(await page.data()).loading,"profile before logout");
  await tap(page,"退出当前身份");await modal(true);await until(async()=>(await page.data()).loggedOut,"logged out");
  assert.equal(await mini.evaluate(()=>!!wx.getStorageSync("zhibanToken")),false);await shot("logged-out-with-data-notice");
  await tap(page,"隐私与数据处理说明");await wait(3000);await until(async()=>{page=await mini.currentPage();return page.path==="pages/privacy/index";},"privacy after logout");
  assert.equal(await mini.evaluate(()=>!!wx.getStorageSync("zhibanToken")),false);pass("退出不自动创建账号，退出后仍可离线查看隐私说明");
  assert.equal(exceptions.length,0,exceptions.join("\n"));
  if(testDialogs)assert.equal(await mini.evaluate(()=>getApp().globalData.__accountDialogQueue.length),0,"all expected confirmations consumed");
  fs.writeFileSync(path.join(out,"account-results.json"),JSON.stringify({checked_at:new Date().toISOString(),status:"passed",steps,exception_count:exceptions.length,SDKVersion:(await mini.systemInfo()).SDKVersion,scope:testDialogs?"Official WeChat DevTools real pages, isolated HTTP/SQLite and real sandbox file writing. Explicit confirmation, destination choice and clipboard result stubs. No system clipboard writes, file sends, phone, real WeChat login or production verification.":"Official WeChat DevTools, real confirmation dialogs and destination menu clicked through desktop UI, isolated HTTP/SQLite, real sandbox file writing. No dialog mocks, clipboard writes, file sends, phone, real WeChat login or production verification."},null,2)+"\n");
}
main().catch(async e=>{console.error(e);if(mini){await shot("failure-state").catch(()=>{});const p=await mini.currentPage();const d=await p.data();console.error("Failure state",JSON.stringify({path:p.path,busy:d.busy,loading:d.loading,error:d.error,deleted:d.deleted}));}process.exitCode=1;}).finally(async()=>{
  if(!mini)return;
  try {
    for(const method of mocked)await mini.restoreWxMethod(method);
    await mini.evaluate(()=>{delete getApp().globalData.__accountDialogQueue;});
    if(filesBefore)await mini.evaluate(before=>{const f=wx.getFileSystemManager();for(const name of f.readdirSync(wx.env.USER_DATA_PATH))if(!before.includes(name)&&/^zhiban-personal-data.*\.json$/.test(name))f.unlinkSync(wx.env.USER_DATA_PATH+"/"+name);delete getApp().globalData.__accountFixtureSheet;},filesBefore);
  } finally {
    if(saved){await mini.evaluate(d=>{for(const[k,v]of[["zhibanToken",d.token],["zhibanDevConnection",d.connection],["zhibanExperience",d.experience]]){if(v===null)wx.removeStorageSync(k);else wx.setStorageSync(k,v);}getApp().globalData.selectedAffair=d.selected;},saved);await mini.reLaunch("/pages/home/index");}
    await mini.disconnect();
  }
});
