const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const root=path.join(__dirname,"../frontend"),read=p=>fs.readFileSync(path.join(root,p),"utf8");
const page=read("privacy.html"),home=read("index.html");
assert.match(page,/<title>Privacy policy/);
assert.match(home,/href="\.\/privacy\.html"/);
for(const term of ["Gmail","Calendar","Supabase","Gemini","n8n","Limited Use","Microsoft","refresh token"])
 assert.ok(page.includes(term),term);
assert.ok(fs.existsSync(path.join(root,"assets/privacy.css")));
assert.ok(!page.includes("<script"));
console.log("Public privacy page and homepage links passed");
