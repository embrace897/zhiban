const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const diagnostics=require("../miniprogram/utils/privacyDiagnostics");
const disk=new Map(),statuses=[];let sheet,share,modal,shared=0,copied=0;
global.wx={env:{USER_DATA_PATH:"/private"},getFileSystemManager:()=>({writeFile:o=>{disk.set(o.filePath,o.data);o.success();}}),
  showActionSheet:o=>{sheet=o;},shareFileMessage:o=>{shared++;share=o;},setClipboardData:o=>{copied++;o.success();},
  showToast:()=>{},showModal:o=>{modal=o;}};
const files=require("../miniprogram/utils/files"),tick=()=>new Promise(setImmediate);
const artifact={filename:"zhiban-share-check.json",content:JSON.stringify({test_marker:"ZHIBAN_FILE_SHARE_CHECK_V1"})};
const start=()=>files.exportArtifact(artifact,r=>statuses.push(r));
async function main(){
  for(const result of [undefined,{tapIndex:"1"},{tapIndex:2}]){
    const task=start();await tick();sheet.success(result);await task;
    assert.equal(shared,0);assert.equal(copied,0);assert.equal(statuses.at(-1).status,"no_choice");
  }
  let finished=false;const cancelled=start().then(p=>{finished=true;return p;});await tick();sheet.success({tapIndex:1});await tick();
  assert.equal(finished,false);assert.equal(disk.get(share.filePath),artifact.content);assert.equal(share.fileName,artifact.filename);
  assert.equal(Object.hasOwn(share,"toUser"),false,"caller does not preselect a recipient");
  share.fail({errMsg:"shareFileMessage:fail cancel"});const cancelledPath=await cancelled;
  assert.equal(statuses.at(-1).status,"share_cancelled");assert.ok(disk.has(cancelledPath));
  const failed=start();await tick();sheet.success({tapIndex:1});share.fail({errMsg:"shareFileMessage:fail unsupported file",errno:42});await failed;
  assert.equal(statuses.at(-1).status,"share_failed");assert.ok(statuses.at(-1).message.includes("errno 42"));
  const successful=start();await tick();sheet.success({tapIndex:1});share.success();await successful;
  assert.equal(statuses.at(-1).status,"share_api_success");assert.ok(statuses.at(-1).message.includes("不单独证明送达"));
  delete wx.shareFileMessage;let fallbackDone=false;
  const unsupported=start().then(()=>{fallbackDone=true;});await tick();sheet.success({tapIndex:1});await tick();assert.equal(fallbackDone,false);
  assert.equal(statuses.at(-1).status,"share_unsupported");modal.complete();await unsupported;
  const menuError=start();await tick();sheet.fail({errMsg:"showActionSheet:fail unavailable"});await menuError;assert.equal(statuses.at(-1).status,"menu_failed");
  const menuCancel=start();await tick();sheet.fail({errMsg:"showActionSheet:fail cancel"});await menuCancel;assert.equal(statuses.at(-1).status,"menu_cancelled");
  let definition,release,fixture,report,generated=0,backend=0;
  const config={demo:true};
  vm.runInNewContext(fs.readFileSync("miniprogram/pages/privacy/index.js","utf8"),{
    Page:d=>{definition=d;},wx:{},require:n=>n.endsWith("/privacy")?require("../miniprogram/utils/privacy"):n.endsWith("/config")?config:n.endsWith("/privacyDiagnostics")?diagnostics:n.endsWith("/acceptanceArtifacts")?require("../miniprogram/utils/acceptanceArtifacts"):n.endsWith("/files")?{exportArtifact:(a,r)=>{generated++;fixture=a;report=r;return new Promise(resolve=>{release=resolve;});}}:{request:()=>{backend++;throw Error("must stay offline");}},
  });
  const page={...definition,data:structuredClone(definition.data),setData(d){Object.assign(this.data,d);}};
  const generating=page.testFile();await page.testFile();assert.equal(generated,1);assert.equal(page.data.fileTestBusy,true);
  const payload=JSON.parse(fixture.content);assert.equal(payload.test_marker,"ZHIBAN_FILE_SHARE_CHECK_V1");assert.equal(payload.operator,"");assert.equal(payload.support_email,"");assert.equal(payload.privacy_email,"");
  report({message:"fixture status"});release();await generating;assert.equal(page.data.fileTestResult,"fixture status");assert.equal(page.data.fileTestBusy,false);
  for(const kind of ["material","calendar"]){
    const operation=page.testFile({currentTarget:{dataset:{kind}}});
    assert.ok(fixture.filename.endsWith(kind==="material"?".md":".ics"));
    assert.ok(fixture.content.includes(kind==="material"?"ZHIBAN_MATERIAL_CHECK_V1":"ZHIBAN_CALENDAR_CHECK_V1"));
    if(kind==="calendar") { assert.ok(fixture.content.includes("BEGIN:VTODO"));assert.ok(fixture.content.includes("DUE:20300115T100000Z"));assert.ok(!fixture.content.includes("VALARM")); }
    release();await operation;
  }
  await page.testFile({currentTarget:{dataset:{kind:"unknown"}}});assert.equal(generated,3);
  config.demo=false;await page.testFile();await page.testFile({currentTarget:{dataset:{kind:"calendar"}}});assert.equal(generated,3);assert.equal(backend,0);
  console.log("PASS: explicit sharing choice, cancel/failure/unsupported reporting, callback is not delivery proof, offline fictional fixture and production guard");
}
main().catch(e=>{console.error(e);process.exit(1);});
