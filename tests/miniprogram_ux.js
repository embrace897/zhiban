const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const store=new Map([["zhibanToken","owner"]]);
const app={globalData:{selectedAffair:"a"}};
const toasts=[],errors=[];
let clipboard, calls=[], handler=async()=>[];
const wx={getStorageSync:k=>store.get(k),showToast:o=>toasts.push(o.title),navigateTo:()=>{},switchTab:()=>{},getClipboardData:o=>{clipboard=o;}};
wx.requirePrivacyAuthorize=o=>o.success();
const api={request:(...args)=>{calls.push(args);return handler(...args);},error:e=>errors.push(e.message),isExperience:()=>store.get("zhibanToken")==="guest"};
function page(name){
  let definition;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../miniprogram/pages",name,"index.js"),"utf8"),{
    Page:d=>{definition=d;},wx,getApp:()=>app,
    require:n=>n.endsWith("/api")?api:n.endsWith("/connection")?{current:()=>({baseUrl:"fixture",key:""})}:require(path.resolve(__dirname,"../miniprogram/pages",name,n)),
  });
  return {...definition,data:structuredClone(definition.data),setData(v){Object.assign(this.data,v);}};
}
const field=(name,value)=>({currentTarget:{dataset:{field:name}},detail:{value}});
async function main(){
  const capture=page("capture");
  capture.paste(); assert.equal(calls.length,0,"clipboard is not sent to server automatically");
  capture.input(field("source","manual newer text"));clipboard.success({data:"late clipboard"});
  assert.equal(capture.data.source,"manual newer text");
  capture.paste();clipboard.success({data:"new clipboard notice"});assert.equal(capture.data.parsed,false);
  capture.data.source=" ";await capture.parse();assert.equal(calls.length,0);assert.ok(toasts.at(-1).includes("通知文字"));
  capture.paste();clipboard.success({data:"x".repeat(16001)});assert.ok(errors.at(-1).includes("16000"));
  let privacy;
  wx.requirePrivacyAuthorize=o=>{privacy=o;};
  clipboard=null;capture.paste();assert.equal(clipboard,null);
  privacy.fail({errMsg:"requirePrivacyAuthorize:fail fixture",errCode:123});assert.equal(clipboard,null,"refusing privacy authorization must not read clipboard");
  assert.ok(capture.data.privacyError.includes("错误码 123"));
  capture.paste();capture.input(field("source","typed while permission pending"));privacy.success();
  assert.equal(clipboard,null,"late authorization must not read after source changes");
  capture.paste();privacy.success();assert.ok(clipboard);
  delete wx.requirePrivacyAuthorize;
  clipboard=null;capture.paste();assert.equal(clipboard,null,"unsupported authorization cannot silently read clipboard");
  assert.ok(capture.data.privacyError.includes("请升级微信"));

  const tasks=page("tasks");
  let list=[{id:"one",done:0,due:"2099-01-01"},{id:"two",done:1,due:"2099-01-02"}];
  handler=async(url,method,data)=>{if(method==="PATCH"){list=list.map(t=>t.id===url.split("/").pop()?{...t,done:data.done}:t);return{};}return list;};
  await tasks.load();assert.equal(tasks.data.pending,1);assert.equal(tasks.data.completed,1);
  tasks.filter({currentTarget:{dataset:{filter:"pending"}}});assert.equal(tasks.data.visibleItems.length,1);
  await tasks.toggle({currentTarget:{dataset:{id:"one"}}});assert.equal(tasks.data.visibleItems.length,0);assert.equal(tasks.data.completed,2);
  tasks.filter({currentTarget:{dataset:{filter:"done"}}});assert.equal(tasks.data.visibleItems.length,2);
  let finishOld;handler=()=>new Promise(r=>{finishOld=r;});const old=tasks.load();handler=async()=>[];await tasks.load();finishOld(list);await old;
  assert.equal(tasks.data.items.length,0,"late list cannot overwrite latest refresh");
  tasks.data.items=list;tasks.data.visibleItems=list;
  let finishShow;handler=()=>new Promise(r=>{finishShow=r;});const showing=tasks.onShow();
  assert.equal(tasks.data.items.length,0,"returning to task page clears previous identity's cached list before fetching");
  finishShow([]);await showing;

  const assistant=page("assistant");let affairs=[{id:"a",title:"A",revision:1},{id:"b",title:"B",revision:1}];
  handler=async()=>affairs;await assistant.onShow();
  const before=calls.length;assistant.suggest({currentTarget:{dataset:{question:assistant.data.suggestions[0]}}});assert.equal(calls.length,before);
  assistant.data.question=" ";await assistant.send();assert.equal(calls.length,before,"blank question stays local");
  assistant.data.question=" materials? ";handler=async()=>({answer:"answer A"});await assistant.send();assert.equal(assistant.data.question,"materials?");
  handler=async()=>affairs;await assistant.onShow();assert.equal(assistant.data.reply.answer,"answer A","same affair keeps last answer on return");
  affairs=[{...affairs[0],revision:2},affairs[1]];await assistant.onShow();assert.equal(assistant.data.reply,null,"notice revision invalidates old answer");
  let finishAnswer;assistant.data.question="pending";handler=()=>new Promise(r=>{finishAnswer=r;});const pending=assistant.send();
  const selected=assistant.data.index;assistant.choose({detail:{value:"1"}});assert.equal(assistant.data.index,selected,"selection locked during answer");
  store.set("zhibanToken","guest");handler=async()=>[];await assistant.onShow();assert.equal(assistant.data.affairs.length,0);
  finishAnswer({answer:"private owner response"});await pending;assert.equal(assistant.data.reply,null,"owner answer never shown after identity switch");
  const home=page("home");
  handler=async url=>url.endsWith("/api/affairs")?[{id:"a",title:"Notice"}]:[
    {id:"done",done:1,due:"2098-01-01"},{id:"later",done:0,due:"2099-02-01"},{id:"first",done:0,due:"2099-01-01"}];
  await home.load();assert.equal(home.data.nextTask.id,"first");assert.equal(home.data.pending,2);
  home.guide();assert.equal(home.data.guideOpen,true);
  const oldReads=[];
  handler=()=>new Promise(r=>oldReads.push(r));
  const oldHome=home.load();assert.equal(home.data.loading,true);
  handler=async()=>[];await home.load();
  oldReads[0]([{id:"stale",title:"Old"}]);oldReads[1]([{id:"stale-task",done:0,due:"2099-01-01"}]);await oldHome;
  assert.equal(home.data.total,0);assert.equal(home.data.nextTask,null);assert.equal(home.data.loading,false);
  console.log("PASS: clipboard intent/races, filters and counts, stale refresh, suggested questions, context retention and identity isolation");
}
main().catch(e=>{console.error(e);process.exit(1)});
