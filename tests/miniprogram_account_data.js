const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
let definition, finish, failDelete=false, guest=false, uncertain=false, activeToken="fictional-phone-token";
const confirmations=[],requests=[],artifacts=[],errors=[],removed=[];
const labels=[];
const app={globalData:{selectedAffair:"old"}};
vm.runInNewContext(fs.readFileSync("miniprogram/pages/profile/index.js","utf8"),{
  Page:d=>{definition=d;},getApp:()=>app,wx:{getStorageSync:()=>activeToken,removeStorageSync:k=>{removed.push(k);if(k==="zhibanToken")activeToken="";}},
  require:n=>n.endsWith("/config")?{demo:true}:n.endsWith("/files")?{exportArtifact:async a=>artifacts.push(a)}:{
    isExperience:()=>guest,
    confirm:(message,options)=>{confirmations.push(message);labels.push(options);return new Promise(r=>{finish=r;});},error:e=>errors.push(e.message),
    request:async(url,method,data)=>{requests.push({url,method,data});if(failDelete)throw {message:"未能确认结果"};return url==="/api/account"?(uncertain?{}:{account_deleted:true}):url==="/api/logout"?(uncertain?{}:{ok:true}):{filename:"personal.json",content:"fixture"};},
  },
});
const page={...definition,data:structuredClone(definition.data),setData(v){Object.assign(this.data,v);}};
const tick=()=>new Promise(setImmediate);
async function main(){
  guest=true;await page.deleteAccount();assert.equal(confirmations.length,0);assert.ok(errors.pop().includes("退出嘉宾体验"));guest=false;
  const cancelled=page.deleteAccount();await page.deleteAccount();assert.equal(confirmations.length,1);finish(false);await cancelled;
  assert.equal(requests.length,0);assert.equal(page.data.busy,false);
  assert.equal(labels[0].confirmText,"下一步");assert.equal(labels[0].cancelText,"保留账号");assert.ok(page.data.accountNotice.includes("未发送注销请求"));
  const exported=page.exportData();finish(true);await exported;assert.equal(artifacts.length,1);assert.equal(requests[0].url,"/api/account/export");
  const secondCancelled=page.deleteAccount();finish(true);await tick();finish(false);await secondCancelled;assert.equal(requests.length,1);
  assert.equal(labels.at(-1).confirmText,"确认注销");assert.equal(labels.at(-1).cancelText,"保留账号");
  const changed=page.deleteAccount();finish(true);await tick();activeToken="different-fixture-token";finish(true);await changed;
  assert.equal(requests.length,1,"identity change during confirmation must not delete a different account");assert.ok(errors.pop().includes("身份已变化"));activeToken="fictional-phone-token";
  failDelete=true;const failed=page.deleteAccount();finish(true);await tick();finish(true);await failed;
  assert.equal(page.data.deleted,false);assert.equal(removed.length,0);assert.equal(errors.length,1);
  failDelete=false;const deleted=page.deleteAccount();finish(true);await tick();finish(true);await deleted;
  assert.equal(requests.at(-1).data.confirmation,"DELETE_MY_ACCOUNT");
  assert.equal(page.data.deleted,true);assert.equal(page.data.busy,false);assert.equal(app.globalData.selectedAffair,"");
  assert.ok(removed.includes("zhibanToken"));assert.ok(removed.includes("zhibanExperience"));
  const count=requests.length;await page.onShow();await page.exportData();await page.deleteAccount();assert.equal(requests.length,count,"deletion screen cannot silently log in again");
  page.setData({deleted:false});activeToken="second-fixture-token";uncertain=true;
  const unknown=page.deleteAccount();finish(true);await tick();finish(true);await unknown;
  assert.equal(page.data.deleted,false,"a malformed success response cannot be reported as deletion");
  assert.ok(errors.at(-1).includes("未能确认注销结果"));
  const unknownLogout=page.logout();finish(true);await unknownLogout;assert.equal(page.data.loggedOut,false);
  assert.ok(errors.at(-1).includes("未能确认退出结果"));uncertain=false;
  const loggedOut=page.logout();finish(true);await loggedOut;
  assert.equal(page.data.loggedOut,true);const afterLogout=requests.length;
  await page.onShow();await page.exportData();await page.deleteAccount();await page.save();await page.logout();
  assert.equal(requests.length,afterLogout,"logout screen must not create another account");
  page.setData({loggedOut:false});activeToken="";const beforeMissing=requests.length;await page.deleteAccount();assert.equal(requests.length,beforeMissing);assert.ok(errors.at(-1).includes("没有有效登录身份"));
  page.setData({loggedOut:false});guest=true;const beforeGuest=requests.length;await page.logout();
  assert.equal(requests.length,beforeGuest);assert.ok(errors.at(-1).includes("退出嘉宾体验"));
  const policy=require("../miniprogram/utils/privacy");let privacy;
  const routes=[];let reads=0;
  vm.runInNewContext(fs.readFileSync("miniprogram/pages/privacy/index.js","utf8"),{
    Page:d=>{privacy=d;},require:n=>n.endsWith("/privacy")?policy:{request:()=>{reads++;throw Error("must stay offline");},error:e=>errors.push(e.message)},
    wx:{switchTab:o=>routes.push(o.url),openPrivacyContract:o=>o.fail()},
  });
  assert.equal(reads,0);for(const field of ["operator","supportEmail","privacyEmail","effectiveDate"])assert.equal(privacy.data[field],"");
  privacy.platformPrivacy();assert.ok(errors.at(-1).includes("本页是当前功能说明"));assert.equal(reads,0);
  privacy.manage();assert.equal(routes[0],"/pages/profile/index");
  console.log("PASS: export consent, double deletion confirmation, duplicate suppression, failure retains identity, success clears local identity without silent login");
}
main().catch(e=>{console.error(e);process.exit(1);});
