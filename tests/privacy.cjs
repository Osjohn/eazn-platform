const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const root=path.join(__dirname,".."),read=p=>fs.readFileSync(path.join(root,p),"utf8");
const page=read("frontend/privacy.html"),home=read("frontend/index.html");
assert.match(page,/<title>Privacy policy/);
assert.match(home,/href="\.\/privacy\.html"/);
for(const term of ["Gmail","Calendar","Supabase","Gemini","n8n","Limited Use","Microsoft","refresh token"])
 assert.ok(page.includes(term),term);
assert.ok(fs.existsSync(path.join(root,"frontend/assets/privacy.css")));
assert.ok(!page.includes("<script"));
console.log("Public privacy page and homepage links passed");
