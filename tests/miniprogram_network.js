const assert = require("node:assert/strict");
const config = require("../miniprogram/config");
const store = new Map([["zhibanToken", "fixture-token"]]);
let pending;
global.wx = {
  getStorageSync: k => store.get(k), setStorageSync: (k,v) => store.set(k,v),
  removeStorageSync: k => store.delete(k), request: o => { pending = o; },
};
const api = require("../miniprogram/utils/api");
async function main() {
  for (const [detail,word] of [
    ["request:fail url not in domain list fixture-secret","域名"],
    ["request:fail ssl certificate error fixture-secret","证书"],
    ["request:fail timeout fixture-secret","超时"],
    ["request:fail connect refused fixture-secret","后端已启动"],
  ]) {
    const result=api.request("/api/tasks");
    assert.equal(pending.timeout,15000);
    pending.fail({errMsg:detail});
    await assert.rejects(result,e => e.message.includes(word) && !e.message.includes("fixture-secret"));
  }
  const write=api.request("/api/plans/example/execute","POST",{});
  pending.fail({errMsg:"request:fail timeout"});
  await assert.rejects(write,e => e.message.includes("先刷新查看结果"));
  const privateKey="fictional-local-code-123456789";
  store.set("zhibanDevConnection",{baseUrl:"http://192.168.1.2:8792",key:privateKey});
  const detailed=api.request("/api/me");
  pending.fail({errMsg:"request:fail fixture-token "+privateKey+" http://192.168.1.2:8792/api/me",errno:600001});
  await assert.rejects(detailed,e=>e.diagnostic.includes("errno 600001")&&!e.diagnostic.includes(privateKey)&&!e.diagnostic.includes("fixture-token")&&!e.diagnostic.includes("http://"));
  store.delete("zhibanDevConnection");
  const question=api.request("/api/affairs/example/ask","POST",{});
  assert.equal(pending.timeout,65000);
  pending.success({statusCode:200,data:{data:{mode:"rules"}}});
  assert.deepEqual(await question,{mode:"rules"});
  for (const data of [null,"<html>proxy error</html>",[],{}]) {
    const invalid=api.request("/api/tasks");
    pending.success({statusCode:200,data});
    await assert.rejects(invalid,e => e.message.includes("响应格式异常"));
  }
  for (const data of [null,"<html>bad gateway</html>",{error:{internal:"fixture-secret"}}]) {
    const invalid=api.request("/api/tasks");
    pending.success({statusCode:502,data});
    await assert.rejects(invalid,e => e.status===502 && e.message.includes("HTTP 502") && !e.message.includes("fixture-secret"));
  }
  config.demo=false;
  wx.requirePrivacyAuthorize=o=>o.success();
  const production=api.request("/api/tasks");
  await new Promise(setImmediate);
  pending.fail({errMsg:"connect refused"});
  await assert.rejects(production,e => !e.message.includes("临时访问码") && !Object.hasOwn(e,"diagnostic"));
  config.demo=true;
  console.log("PASS: network causes, uncertain write result, timeout budgets and malformed proxy responses");
}
main().catch(e=>{console.error(e);process.exit(1)});
