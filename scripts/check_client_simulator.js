// 当前客户端增量的官方模拟器检查；虚构数据、独立HTTP库，原连接与身份在finally恢复。
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const automator=require(process.env.ZHIBAN_AUTOMATOR_MODULE||"miniprogram-automator");
const demo=require("../miniprogram/utils/demo");
const out=path.resolve(process.env.ZHIBAN_CLIENT_OUTPUT||"outputs/client-simulator");
const port=Number(process.env.ZHIBAN_BETA_PORT||8791);
let mini,saved;const exceptions=[],steps=[];
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check,label){const end=Date.now()+25000;while(Date.now()<end){if(await check())return;await wait(150);}throw Error("Timeout: "+label);}
async function call(route,data,token=""){const r=await fetch("http://127.0.0.1:"+port+route,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(data)});const b=await r.json();assert.ok(r.ok,b.error);return b.data;}
async function tap(page,label){for(const b of await page.$$("button"))if((await b.text()).includes(label)){await b.tap();return;}throw Error("Missing button: "+label);}
async function shot(name){await mini.screenshot({path:path.join(out,name+".png")});}
function pass(name){steps.push(name);console.log("PASS:",name);}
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
  await mini.evaluate(d=>{wx.setStorageSync("zhibanToken",d.token);wx.removeStorageSync("zhibanExperience");wx.setStorageSync("zhibanDevConnection",{baseUrl:"http://10.0.0.1:"+d.port,key:"isolated-client-fixture-access-code"});getApp().globalData.selectedAffair="";},{token:login.token,port});
  let page=await mini.reLaunch("/pages/affairs/index");
  await until(async()=>!(await page.data()).loading&&(await page.data()).items.length===1,"affairs");
  await (await page.$("input")).input("没有这项事务");
  await until(async()=>(await page.data()).visibleItems.length===0,"search empty");await shot("affairs-empty-search");
  await tap(page,"清除搜索和筛选");
  await until(async()=>(await page.data()).visibleItems.length===1,"reset");
  await tap(page,"已办结");await until(async()=>(await page.data()).visibleItems.length===0,"status filter");
  pass("事务搜索、空结果重置和状态筛选");
  page=await mini.navigateTo("/pages/messages/index");
  await until(async()=>!(await page.data()).loading&&(await page.data()).unread>0,"messages");
  await tap(page,"未读");
  const messages=(await page.data()).visibleItems;
  for(const message of messages){await (await page.$('[data-id="'+message.id+'"]')).tap();await until(async()=>!(await page.data()).readingId,"read complete");}
  assert.equal((await page.data()).unread,0);assert.equal((await page.data()).visibleItems.length,0);
  await shot("messages-all-read");await tap(page,"全部消息");
  assert.ok((await page.data()).visibleItems.every(item=>item.is_read));pass("内部消息未读筛选、实际标记与计数更新");
  page=await mini.navigateTo("/pages/detail/index?id="+affair.id);
  await until(async()=>!!(await page.data()).a,"detail");await shot("detail-ready");
  await tap(page,"去待办页");
  await until(async()=>(await mini.currentPage()).path==="pages/tasks/index","task navigation");pass("事务详情直达待办");
  page=await mini.switchTab("/pages/profile/index");
  await until(async()=>!(await page.data()).loading&&!(await page.data()).error,"profile");
  const labels=await Promise.all((await page.$$("button")).map(b=>b.text()));assert.ok(labels.some(t=>t.includes("隐私保护指引")));
  await shot("profile-privacy-entry");pass("个人设置加载与隐私指引入口（未替代后台隐私配置验收）");
  assert.equal(exceptions.length,0,exceptions.join("\n"));
  fs.writeFileSync(path.join(out,"client-results.json"),JSON.stringify({checked_at:new Date().toISOString(),status:"passed",steps,exception_count:exceptions.length,SDKVersion:(await mini.systemInfo()).SDKVersion,scope:"Official simulator, isolated real HTTP/SQLite. No phone, real login, platform privacy contract or production verification."},null,2)+"\n");
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(mini){if(saved){await mini.evaluate(d=>{for(const[k,v]of[["zhibanToken",d.token],["zhibanDevConnection",d.connection],["zhibanExperience",d.experience]]){if(v===null)wx.removeStorageSync(k);else wx.setStorageSync(k,v);}getApp().globalData.selectedAffair=d.selected;},saved).catch(()=>{});await mini.reLaunch("/pages/home/index").catch(()=>{});}await mini.disconnect();}});
