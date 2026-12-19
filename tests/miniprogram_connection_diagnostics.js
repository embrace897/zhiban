const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const diagnostics=require("../miniprogram/utils/privacyDiagnostics"),validBaseUrl=require("../miniprogram/utils/connection").validBaseUrl;
let definition,pending,requests=0,backend=0;
vm.runInNewContext(fs.readFileSync("miniprogram/pages/connection/index.js","utf8"),{
  Page:d=>{definition=d;},require:n=>n.endsWith("/api")?{request:()=>{backend++;}}:n.endsWith("/connection")?{validBaseUrl}:diagnostics,
  wx:{request:o=>{requests++;pending=o;},getNetworkType:o=>o.success({networkType:"wifi"})},
});
const page={...definition,data:structuredClone(definition.data),setData(d){Object.assign(this.data,d);}};
page.setData({baseUrl:"http://192.168.1.2:8792",key:"fictional-code-1234567890123"});
page.checkNetwork();page.checkNetwork();assert.equal(requests,1);assert.equal(pending.method,"GET");assert.equal(pending.url,"http://192.168.1.2:8792/health");
assert.equal(pending.header,undefined,"health check sends no credentials");
pending.success({statusCode:200,data:{data:{status:"ok"}}});pending.complete();
assert.equal(page.data.busy,false);assert.equal(page.data.networkType,"wifi");assert.ok(page.data.status.includes("尚未登录"));
page.checkNetwork();pending.fail({errMsg:"request:fail "+page.data.key,errno:600001});pending.complete();
assert.ok(page.data.diagnostic.includes("600001"));assert.ok(!page.data.diagnostic.includes(page.data.key));
page.checkNetwork();pending.success({statusCode:200,data:"<html>unexpected proxy</html>"});pending.complete();assert.ok(page.data.status.includes("格式不符"));
page.setData({baseUrl:"https://invalid.example"});const count=requests;page.checkNetwork();assert.equal(requests,count);assert.equal(backend,0);
console.log("PASS: read-only phone network check, no login/credentials, duplicate suppression, detailed sanitized failures and invalid target rejection");
