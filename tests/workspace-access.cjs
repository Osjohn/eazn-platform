const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
require("../frontend/assets/workspace-access.js");
const {verify}=globalThis.EazNWorkspaceAccess;
test("access checks rely on the signed-in server decision",async()=>{
  const mock=async (url,init)=>{
    assert.equal(url,"https://example.invalid/rest/v1/rpc/eazn_workspace_status");
    assert.equal(init.headers.Authorization,"Bearer test");
    assert.equal(init.body,"{}");
    return Response.json({allowed:false,admin:false,restricted:true});
  };
  assert.equal((await verify({base:"https://example.invalid",key:"public",token:"test",fetcher:mock})).allowed,false);
});
test("bad or unavailable access state cannot open workspace",async()=>{
  const options={base:"https://example.invalid",key:"public",token:"test"};
  await assert.rejects(verify({...options,fetcher:async()=>Response.json({allowed:"false"})}),/verify workspace access/);
  await assert.rejects(verify({...options,fetcher:async()=>new Response(null,{status:500})}),/verify workspace access/);
  const s=fs.readFileSync(require.resolve("../frontend/index.html"),"utf8");
  const enter=s.split("async function enterDesk")[1].split("async function endSession")[0];
  assert.ok(enter.indexOf("if(!status.allowed)")<enter.indexOf('$("desk").hidden='));
  assert.match(s,/managePlatformAccess\(status[.]admin===true\)/);
});
test("only verified owners see the panel or submit member changes", async()=>{
  const make=()=>({hidden:true,inert:true,open:false,value:"new@example.invalid",children:[],
    append(...xs){this.children.push(...xs);},replaceChildren(...xs){this.children=xs;},reset(){}});
  const panel=make(), rows=make(), form=make(), status=make(), email=make();
  rows.ownerDocument={createElement:make};
  const calls=[];
  const access=globalThis.EazNWorkspaceAccess.install({
    $:name=>({workspaceAccess:panel,workspaceAccessRows:rows,workspaceAccessForm:form,workspaceAccessStatus:status,workspaceAccessEmail:email})[name],
    act:fn=>fn,confirmRevoke:()=>true,db:async(path,method,body)=>{calls.push(body.p_action);return [{email:"member@example.invalid",owner:false}];}
  });
  access.manage(false);
  assert.equal(panel.hidden,true);
  assert.equal(panel.inert,true);
  await form.onsubmit();
  assert.deepEqual(calls,[]);
  access.manage(true);
  assert.equal(panel.hidden,false);
  assert.equal(panel.inert,false);
  await form.onsubmit();
  assert.deepEqual(calls,["approve"]);
  const oldRevoke=rows.children[0].children[1].children[1].onclick;
  access.manage(false);
  await oldRevoke();
  assert.deepEqual(calls,["approve"]);
  assert.equal(rows.children.length,0);
});
