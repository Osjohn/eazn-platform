const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const html=fs.readFileSync("frontend/index.html","utf8"),css=fs.readFileSync("frontend/assets/liquid-glass.css","utf8");
test("approved glass effect reaches live sign-in, workspace and dialogs without demo controls",()=>{
 assert.match(html,/<body class="glass-ui">/);
 assert.ok(html.indexOf("liquid-glass.css")>html.indexOf("workspace-refresh.css"));
 for(const id of ["auth","email","pass","enter","rail","workTools","workspaceSettings","briefingOpen","workQueueOpen","approvalsOpen"]){
   assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id);
 }
 assert.match(html,/client\.signInWithPassword/);
 assert.doesNotMatch(html,/previewEnter|previewDialog|demo\.js|Fictional data only/);
 assert.match(css,/\.dark \.glass-ui\{/);
 assert.match(css,/#login \.gate/);
 assert.match(css,/#workTools/);
 assert.match(css,/\.glass-ui dialog/);
 assert.match(css,/backdrop-filter:blur\(18px\)/);
 assert.match(css,/prefers-reduced-transparency/);
});

test("glass notification rows retain their original oval outline",()=>{
 assert.match(css,/#workTools \.providerNotice\{border-radius:50%\}/);
 assert.match(html,/liquid-glass\.css\?v=2/);
});
