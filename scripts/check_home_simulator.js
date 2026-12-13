// 用独立HTTP夹具创建虚构计划，再验证官方模拟器中的老用户首页；不读取原业务库。
const assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path");
const automator=require(process.env.ZHIBAN_AUTOMATOR_MODULE||"miniprogram-automator");
const demo=require("../miniprogram/utils/demo");
const port=Number(process.env.ZHIBAN_BETA_PORT||8791);
const out=path.resolve(process.env.ZHIBAN_HOME_OUTPUT||"outputs/home-priority");
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let mini,saved;
const exceptions=[];
async function until(check,label){const end=Date.now()+25000;while(Date.now()<end){if(await check())return;await wait(200);}throw Error("Timeout: "+label);}
async function call(route,data,token=""){
  const response=await fetch("http://127.0.0.1:"+port+route,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(data)});
  const body=await response.json();assert.ok(response.ok,body.error);return body.data;
}
async function tap(page,label){for(const button of await page.$$("button"))if((await button.text()).includes(label)){await button.tap();return;}throw Error("Missing button: "+label);}
async function main(){
  fs.mkdirSync(out,{recursive:true});
  const login=await call("/api/login",{}),source=demo.notice();
  const parsed=await call("/api/parse",{source},login.token);
  const affair=await call("/api/affairs",{...parsed,source,reviewed:true},login.token);
  const plan=await call("/api/affairs/"+affair.id+"/plans",{},login.token);
  await call("/api/plans/"+plan.id+"/execute",{confirmed:true,digest:plan.digest},login.token);
  mini=await automator.connect({wsEndpoint:process.env.ZHIBAN_AUTOMATION_WS||"ws://127.0.0.1:9420"});
  mini.on("exception",e=>exceptions.push(String(e.message||e.description||e)));
  saved=await mini.evaluate(()=>({token:wx.getStorageSync("zhibanToken")||null,connection:wx.getStorageSync("zhibanDevConnection")||null,experience:wx.getStorageSync("zhibanExperience")||null,selected:getApp().globalData.selectedAffair||""}));
  await mini.evaluate(data=>{wx.setStorageSync("zhibanToken",data.token);wx.removeStorageSync("zhibanExperience");wx.setStorageSync("zhibanDevConnection",{baseUrl:"http://10.0.0.1:"+data.port,key:"isolated-home-fixture-access-code"});getApp().globalData.selectedAffair="";},{token:login.token,port});
  let page=await mini.reLaunch("/pages/home/index");
  await until(async()=>{const d=await page.data();return d.total===1&&d.nextTask&&!d.error;},"home priority");
  assert.equal((await page.data()).nextTask.done,0);
  assert.equal((await page.$$(".guide-steps")).length,0,"returning user guide collapsed");
  await mini.screenshot({path:path.join(out,"home-returning.png")});
  await (await page.$(".next-task")).tap();
  await until(async()=>{page=await mini.currentPage();return page&&page.path==="pages/tasks/index";},"tasks from priority card");
  await until(async()=>(await page.data()).items.length===5,"task list");
  page=await mini.switchTab("/pages/home/index");
  await until(async()=>(await page.data()).total===1,"home again");
  await tap(page,"使用指引");
  await until(async()=>(await page.data()).guideOpen,"guide open");
  assert.equal((await page.$$(".guide-steps")).length,1);
  await mini.screenshot({path:path.join(out,"home-guide-expanded.png")});
  await mini.evaluate(id=>{getApp().globalData.selectedAffair=id;},affair.id);
  page=await mini.switchTab("/pages/assistant/index");
  await until(async()=>(await page.data()).affairs.length>0&&!((await page.data()).loading),"assistant ready");
  await tap(page,"这件事需要准备哪些材料");
  await until(async()=>(await page.data()).question.length>0,"question filled");
  await tap(page,"发送问题");
  await until(async()=>!!(await page.data()).reply,"answer ready");
  for(const section of await page.$$(".section"))if((await section.text()).includes("规则辅助回答")){
    const offset=await section.offset();await mini.pageScrollTo(Math.max(0,Number(await page.scrollTop())+offset.top-60));break;
  }
  await mini.screenshot({path:path.join(out,"ux-answer-summary.png")});
  assert.equal(exceptions.length,0,exceptions.join("\n"));
  fs.writeFileSync(path.join(out,"home-results.json"),JSON.stringify({checked_at:new Date().toISOString(),status:"passed",checks:["returning-user guide collapsed and pending task prioritized","priority task opens actual task list","guide can be expanded on demand","assistant quick question and revised answer layout"],exception_count:exceptions.length,SDKVersion:(await mini.systemInfo()).SDKVersion,scope:"Official simulator; fictional plan seeded through isolated HTTP/SQLite with explicit test confirmation; not phone or real users"},null,2)+"\n");
  console.log("PASS: returning homepage priority, task navigation and expandable guide");
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(mini){if(saved){await mini.evaluate(d=>{for(const[k,v]of[["zhibanToken",d.token],["zhibanDevConnection",d.connection],["zhibanExperience",d.experience]]){if(v===null)wx.removeStorageSync(k);else wx.setStorageSync(k,v);}getApp().globalData.selectedAffair=d.selected;},saved).catch(()=>{});await mini.reLaunch("/pages/home/index").catch(()=>{});}await mini.disconnect();}});
