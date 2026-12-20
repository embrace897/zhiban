const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
let authorization, authorized=0, logins=0, sent=0;
const store=new Map(), endpoint={baseUrl:"https://fixture.invalid",key:""};
const wx={
  getStorageSync:k=>store.get(k),setStorageSync:(k,v)=>store.set(k,v),removeStorageSync:k=>store.delete(k),
  requirePrivacyAuthorize:o=>{authorized++;authorization=o;},
  login:o=>{logins++;o.success({code:"fictional-code"});},
  request:o=>{sent++;o.success({statusCode:200,data:{data:o.url.endsWith("/api/login")?{token:"fictional-token"}:[]}});},
};
const cfg={demo:false};
const cloudScope={module:{exports:{}},require:n=>n==="../config"?cfg:require(n),wx};
vm.runInNewContext(fs.readFileSync("miniprogram/utils/cloudbase.js","utf8"),cloudScope);
const scope={module:{exports:{}},require:n=>n==="../config"?cfg:n==="./cloudbase"?cloudScope.module.exports:n==="./privacyDiagnostics"?require("../miniprogram/utils/privacyDiagnostics"):{current:()=>endpoint,requestEndpoint:()=>endpoint},wx,getApp:()=>({globalData:{}})};
vm.runInNewContext(fs.readFileSync("miniprogram/utils/api.js","utf8"),scope);const api=scope.module.exports;
async function main(){
  const first=api.request("/api/affairs");const second=api.request("/api/tasks");
  assert.equal(authorized,1,"concurrent requests share the platform authorization prompt");assert.equal(logins,0);assert.equal(sent,0);
  const rejected=Promise.allSettled([first,second]);authorization.fail();const results=await rejected;
  assert.ok(results.every(r=>r.status==="rejected"&&r.reason.message.includes("未登录或发送业务请求")));
  assert.equal(sent,0);assert.equal(logins,0);
  const retry=api.request("/api/affairs");assert.equal(authorized,2);authorization.success();await retry;
  assert.equal(logins,1);assert.equal(sent,2);
  const existing=api.request("/api/tasks");assert.equal(authorized,3);const denied=assert.rejects(existing,e=>e.message.includes("隐私授权"));authorization.fail();await denied;
  assert.equal(sent,2,"an existing token cannot bypass privacy denial");
  const beforeRights=authorized;
  await api.request("/api/me");await api.request("/api/account/export");await api.request("/api/account","DELETE",{confirmed:true});await api.request("/api/logout","POST");
  assert.equal(authorized,beforeRights,"existing accounts can exercise rights without renewed consent");
  const afterRights=sent;assert.equal(afterRights,6);
  store.clear();delete wx.requirePrivacyAuthorize;await assert.rejects(api.request("/api/account/export"),e=>e.message.includes("升级微信"));assert.equal(sent,afterRights,"rights request without an identity cannot silently log in");
  console.log("PASS: production privacy denial sends no login or data, shared authorization, retry, existing token guard and compatibility");
}
main().catch(e=>{console.error(e);process.exit(1);});
