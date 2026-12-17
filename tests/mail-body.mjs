import assert from 'node:assert/strict';
import {mailBody,summarizeMail} from '../supabase/functions/_shared/google.js';
const data=s=>Buffer.from(s).toString('base64url');
const payload={mimeType:'multipart/mixed',parts:[
 {mimeType:'text/plain',body:{data:data('Hi John,\nPlease review the procurement order.\nOn Monday someone wrote:\nOld request')}},
 {mimeType:'text/plain',filename:'private.txt',body:{data:data('Attachment secret')}}
]};
const body=mailBody(payload,'Different snippet');
assert.match(body,/procurement order/);assert.doesNotMatch(body,/Old request|Attachment secret|Different snippet/);
assert.match(summarizeMail(payload),/procurement order/);
assert.match(mailBody({mimeType:'text/html',body:{data:data('<p>My blender is broken.</p><script>secret()</script>')}}),/My blender is broken/);
assert.doesNotMatch(mailBody({mimeType:'text/html',body:{data:data('<script>secret()</script>')}}),/secret/);
assert.equal(mailBody(null,'A short snippet'),'A short snippet');
console.log('Bounded message body extraction, HTML and attachment exclusion passed');
