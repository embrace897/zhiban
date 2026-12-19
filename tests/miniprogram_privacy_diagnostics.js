const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const diagnostics=require("../miniprogram/utils/privacyDiagnostics"),policy=require("../miniprogram/utils/privacy");
let definition, setting, authorization, requests=0, clipboard=0;
const wx={getAppBaseInfo:()=>({version:"fixture-WeChat",SDKVersion:"fixture-SDK"}),getPrivacySetting:o=>{setting=o;},requirePrivacyAuthorize:o=>{authorization=o;},getClipboardData:()=>{clipboard++;}};
vm.runInNewContext(fs.readFileSync("miniprogram/pages/privacy/index.js","utf8"),{
  Page:d=>{definition=d;},wx,require:n=>n.endsWith("/privacy")?policy:n.endsWith("/privacyDiagnostics")?diagnostics:{request:()=>{requests++;throw Error("unexpected backend request");}},
});
const page={...definition,data:structuredClone(definition.data),setData(d){Object.assign(this.data,d);}};
page.checkPrivacy();const first=setting;page.checkPrivacy();assert.equal(setting,first,"prevent overlapping privacy checks");
setting.success({needAuthorization:true,privacyContractName:"《虚构测试指引》"});setting.complete();
assert.equal(page.data.privacyNeed,"需要授权");assert.equal(page.data.sdkVersion,"fixture-SDK");
page.testAuthorization();authorization.fail({errMsg:"requirePrivacyAuthorize:fail fixture",errCode:112});authorization.complete();
assert.ok(page.data.authorizationResult.includes("错误码 112"));assert.equal(page.data.authorizing,false);
page.checkPrivacy();assert.equal(page.data.authorizationResult,"");setting.success({needAuthorization:false});setting.complete();assert.equal(page.data.privacyNeed,"当前无需授权");assert.ok(page.data.privacyStateNote.includes("未在后台声明"));
page.testAuthorization();authorization.success();authorization.complete();assert.ok(page.data.authorizationResult.includes("接口返回成功"));
page.checkPrivacy();setting.fail({errMsg:"getPrivacySetting:fail unavailable"});setting.complete();assert.equal(page.data.privacyNeed,"检查失败");
delete wx.requirePrivacyAuthorize;page.testAuthorization();assert.ok(page.data.authorizationResult.includes("请升级微信"));
assert.equal(requests,0);assert.equal(clipboard,0);for(const field of ["operator","supportEmail","privacyEmail","effectiveDate"])assert.equal(page.data[field],"");
assert.ok(!diagnostics.describe({errMsg:"fixture wx0123456789abcdef https://fixture.invalid/path"}).includes("wx0123456789abcdef"));
console.log("PASS: visible privacy state, failure reason, success/denial distinction, unsupported API, no clipboard/backend calls or invented identity");
