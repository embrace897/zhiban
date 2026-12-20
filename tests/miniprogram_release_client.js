const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const review = require("../miniprogram/utils/review");
for (const value of ["2028-02-29", "2026-12-31 23:59", "2000-02-29"]) assert.ok(review.validDeadline(value));
for (const value of ["2026-02-29", "1900-02-29", "2026-04-31", "0000-01-01", "2026-12-20 24:00", "2026-12-20 18:60", "2026-12-20T18:30"]) assert.equal(review.validDeadline(value), false, value);
let definition, confirm, writes = 0;
const errors = [], requests = [];
const api = {isExperience:()=>false,error:e=>errors.push(e.message),confirm:()=>new Promise(resolve=>{confirm=resolve;}),request:(url,method)=>{
  if (method) {writes++;return Promise.resolve({id:"plan"});}
  return new Promise((resolve,reject)=>requests.push({resolve,reject,url}));
}};
function page(name) {
  vm.runInNewContext(fs.readFileSync("miniprogram/pages/"+name+"/index.js","utf8"),{
    Page:d=>{definition=d;},require:n=>n.endsWith("/api")?api:n.endsWith("/review")?review:n.endsWith("/config")?{demo:false}:{},wx:{navigateTo:()=>{}},
  });
  return {...definition,data:structuredClone(definition.data),setData(v){Object.assign(this.data,v);}};
}
async function main() {
  const change=page("change");
  const failed=change.onLoad({id:"a"});
  await change.preview();assert.equal(writes,0);
  requests.shift().reject(Error("连接失败"));await failed;
  await change.preview();assert.equal(writes,0);
  const loaded=change.load();requests.shift().resolve({deadline:"2026-12-30",title:"事务",materials:[],location:""});await loaded;
  await change.preview();assert.ok(errors.at(-1).includes("原文"));
  change.setData({source:"补充通知",deadline:"2026-02-30"});
  await change.preview();assert.ok(errors.at(-1).includes("真实日期"));
  change.setData({deadline:"2026-12-29"});
  const pending=change.preview();
  change.input({currentTarget:{dataset:{field:"deadline"}},detail:{value:"2026-12-28"}});
  assert.equal(change.data.deadline,"2026-12-29");
  await change.preview();confirm(false);await pending;assert.equal(change.data.busy,false);assert.equal(writes,0);
  const profile=page("profile");
  await profile.save();assert.ok(errors.at(-1).includes("填写"));
  profile.setData({content:"先材料后步骤"});
  const save=profile.save();await profile.save();assert.equal(profile.data.busy,true);
  profile.input({detail:{value:"确认中修改"}});assert.equal(profile.data.content,"先材料后步骤");
  confirm(false);await save;assert.equal(profile.data.busy,false);assert.equal(writes,0);
  profile.privacy();assert.ok(errors.at(-1).includes("升级微信"));
  const plan=page("plan");
  plan.setData({plan:{id:"p",digest:"reviewed",payload:{actions:[{key:"a",due:"2026-12-20"}]}}});
  const executing=plan.execute();await plan.execute();
  plan.editDate({currentTarget:{dataset:{key:"a"}},detail:{value:"2026-12-21"}});
  assert.equal(plan.data.plan.payload.actions[0].due,"2026-12-20");
  confirm(false);await executing;assert.equal(writes,0);assert.equal(plan.data.busy,false);
  const old=profile.load(), latest=profile.load();
  requests[2].resolve([]);requests[3].resolve({role:"student",mode:"production"});await latest;
  requests[0].resolve([{content:"旧偏好"}]);requests[1].resolve({role:"admin",mode:"demo"});await old;
  assert.equal(profile.data.role,"student");assert.equal(profile.data.items.length,0);
  console.log("PASS: real calendar dates, blocked incomplete review, locked confirmation input, profile duplicates, stale profile isolation, privacy compatibility");
}
main().catch(e=>{console.error(e);process.exit(1);});
