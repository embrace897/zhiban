// 官方模拟器的真实断网/恢复检查：只使用独立临时数据库，不上传小程序。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const {spawn} = require("node:child_process");
const automator = require(process.env.ZHIBAN_AUTOMATOR_MODULE || "miniprogram-automator");
const root = path.resolve(__dirname,"..");
const out = path.resolve(process.env.ZHIBAN_NETWORK_OUTPUT || "outputs/network-simulator");
const wait = ms => new Promise(r=>setTimeout(r,ms));
async function until(check,label) {
  const end=Date.now()+30000;
  while(Date.now()<end){if(await check())return;await wait(250);}
  throw Error("Timeout: "+label);
}
async function unusedPort() {
  const listener=net.createServer();
  await new Promise((resolve,reject)=>{listener.once("error",reject);listener.listen(0,"127.0.0.1",resolve);});
  const port=listener.address().port;
  await new Promise(resolve=>listener.close(resolve));
  return port;
}
let mini,saved,child,temp;
const errors=[];
async function main(){
  fs.mkdirSync(out,{recursive:true});
  const port=await unusedPort();
  mini=await automator.connect({wsEndpoint:process.env.ZHIBAN_AUTOMATION_WS || "ws://127.0.0.1:9420"});
  mini.on("exception",e=>errors.push(String(e.message||e.description||e)));
  saved=await mini.evaluate(()=>({
    token:wx.getStorageSync("zhibanToken")||null,
    connection:wx.getStorageSync("zhibanDevConnection")||null,
    experience:wx.getStorageSync("zhibanExperience")||null,
    selected:getApp().globalData.selectedAffair||"",
  }));
  await mini.evaluate(port=>{
    wx.removeStorageSync("zhibanToken");wx.removeStorageSync("zhibanExperience");
    wx.setStorageSync("zhibanDevConnection",{baseUrl:"http://10.0.0.1:"+port,key:"network-fixture-not-a-real-access-code"});
    getApp().globalData.selectedAffair="";
  },port);
  const page=await mini.reLaunch("/pages/home/index");
  await until(async()=>String((await page.data()).error).includes("后端已启动"),"real refused connection");
  const buttons=await page.$$("button");
  assert.ok((await Promise.all(buttons.map(b=>b.text()))).some(t=>t.includes("检查联调连接设置")));
  assert.equal((await page.$$(".summary")).length,0,"failed load must not show zero as fetched totals");
  assert.equal((await page.$$(".empty")).length,0,"network failure must not claim empty records");
  await mini.screenshot({path:path.join(out,"network-unavailable.png")});
  console.log("PASS: actual unavailable backend, actionable message and connection settings");
  temp=fs.mkdtempSync(path.join(os.tmpdir(),"zhiban-network-"));
  child=spawn(process.env.ZHIBAN_PYTHON || "python",["-m","server.app"],{cwd:root,windowsHide:true,stdio:"ignore",env:{...process.env,
    PORT:String(port),ZHIBAN_HOST:"127.0.0.1",ZHIBAN_MODE:"demo",ZHIBAN_DB:path.join(temp,"fixture.db"),
    ZHIBAN_DEMO_ADMIN:"",LLM_API_KEY:"",LLM_BASE_URL:"",
  }});
  let startError="";
  child.on("error",e=>{startError=e.message;});
  await until(async()=>{
    if(startError)throw Error(startError);
    if(child.exitCode!==null)throw Error("Isolated API exited before health check");
    try{return (await fetch("http://127.0.0.1:"+port+"/health",{signal:AbortSignal.timeout(1000)})).ok;}catch{return false;}
  },"isolated API ready");
  for(const b of await page.$$("button"))if((await b.text()).includes("重新连接")){await b.tap();break;}
  await until(async()=>!(await page.data()).error,"reconnect success");
  assert.equal((await page.data()).total,0);
  assert.equal((await page.$$(".summary")).length,1);
  await mini.screenshot({path:path.join(out,"network-restored.png")});
  assert.equal(errors.length,0,errors.join("\n"));
  const system=await mini.systemInfo();
  fs.writeFileSync(path.join(out,"network-results.json"),JSON.stringify({checked_at:new Date().toISOString(),status:"passed",
    checks:["real backend unavailable and recovery guidance","failure does not show empty fetched records","connection settings reachable","real backend start and retry restores homepage"],
    exception_count:errors.length,SDKVersion:system.SDKVersion,platform:system.platform,
    scope:"Official DevTools simulator; real refused TCP then isolated HTTP/SQLite; no network or confirmation mocks; not phone or real participants"},null,2)+"\n");
  console.log("PASS: real isolated backend startup and retry recovery");
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
  if(mini){
    if(saved)await mini.evaluate(data=>{
      for(const [key,value] of [["zhibanToken",data.token],["zhibanDevConnection",data.connection],["zhibanExperience",data.experience]]){
        if(value===null)wx.removeStorageSync(key);else wx.setStorageSync(key,value);
      }
      getApp().globalData.selectedAffair=data.selected;
    },saved).catch(()=>{});
    await mini.disconnect();
  }
  if(child && child.exitCode===null){child.kill();await new Promise(r=>child.once("exit",r));}
  // 临时夹具目录保留于系统temp，避免进程退出/文件锁竞争；不加入仓库。
});
