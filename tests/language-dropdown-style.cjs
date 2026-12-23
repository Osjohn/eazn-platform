const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const read=f=>fs.readFileSync(require.resolve("../"+f),"utf8");
test("sign-in language dropdown shares workspace select styling without changing options",()=>{
 const html=read("frontend/index.html"),css=read("frontend/assets/workspace-modes.css");
 const login=html.split('<main id="desk"')[0];
 assert.match(login,/<label class="localePicker">[\s\S]*?data-language-select[\s\S]*?value="en"[\s\S]*?value="fr"[\s\S]*?value="es"/);
 const shared=css.split("/* Shared Quick Actions finish")[1];
 assert.match(shared,/:is\(#quickPickerFields,#desk:not\(\[hidden\]\) ~ dialog,\.localePicker\) select[^\{]+\{\s*appearance:none/);
 assert.match(shared,/focus-visible\{/);
 assert.match(shared,/forced-colors:active[\s\S]+appearance:auto/);
 assert.match(css,/\.dark \.localePicker,[^\{]+\{color-scheme:dark/);
});
