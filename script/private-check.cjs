// Run from repository root with Miniflare 3 installed.
const {Miniflare} = require("miniflare");
const assert = require("node:assert/strict");
const mf = new Miniflare({modules:true,scriptPath:"inkpost-worker.js",
  modulesRules:[{type:"ESModule",include:["**/*.js"]}],
  compatibilityDate:"2025-06-01",durableObjects:{PRIVATE_INBOX:{className:"PrivateInbox",useSQLite:true}}});
async function check(){
  const request = (path,method="GET",token) => mf.dispatchFetch("https://test/api/"+path,
    {method,headers:token?{Authorization:"Bearer "+token}:{}});
  const {address,recoveryToken:key,expiresAt} = await (await request("private","POST")).json();
  const q = "?email="+address;
  assert.equal((await request("restore"+q,"GET",key)).status,200);
  const ns = await mf.getDurableObjectNamespace("PRIVATE_INBOX");
  const stub = ns.get(ns.idFromName(address));
  const deliver = () => stub.fetch("https://internal/",{method:"POST",body:JSON.stringify({
    op:"deliver",record:{id:"sample",textBody:"test",isRead:false}})});
  assert.equal((await deliver()).status,200);
  assert.equal((await (await request("inbox"+q,"GET",key)).json()).messages.length,1);
  const mail = await (await request("message"+q+"&id=sample","GET",key)).json();
  assert.equal(mail.isRead,true);
  assert.equal(mail.expiresAt,expiresAt);
  assert.equal((await request("inbox"+q,"DELETE",key)).status,200);
  assert.equal((await deliver()).status,403);
  assert.equal((await request("restore"+q,"GET",key)).status,403);
  console.log("Private inbox lifecycle passed");
}
check().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>mf.dispose());
