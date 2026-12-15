const origin='https://eazn.com.ng';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
const json=(data,status=200)=>Response.json(data,{status,headers});
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const random=()=>encode(crypto.getRandomValues(new Uint8Array(32)));
const digest=async value=>encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))));
const valid=value=>typeof value==='string' && /^[\w-]{43}$/.test(value);
const links='eazn_google_links', requests='eazn_google_requests';
const http=(url,opts={})=>fetch(url,{...opts,redirect:'error',signal:AbortSignal.timeout(12000)});
export function createGoogle(env){
 const base=env('SUPABASE_URL'), key=env('SUPABASE_SERVICE_ROLE_KEY');
 const client_id=env('GOOGLE_CLIENT_ID'), client_secret=env('GOOGLE_CLIENT_SECRET');
 const redirect_uri=base+'/functions/v1/google-oauth-callback';
 const ready=!!(client_id?.endsWith('.apps.googleusercontent.com') && client_secret && key);
 async function db(table,query,method='GET',body){
   const res=await http(base+'/rest/v1/'+table+'?'+new URLSearchParams(query),{
    method,headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',
    Prefer:'return=representation'+(table===requests && method==='POST'?',resolution=merge-duplicates':'')},
    body:body?JSON.stringify(body):undefined});
   if(!res.ok)throw Error('Storage unavailable');
   return await res.json();
 }
 async function connection(req){
  if(req.headers.get('origin')!==origin)return json({},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return json({},405);
  try{
   const authorization=req.headers.get('authorization');
   if(!authorization?.startsWith('Bearer '))return json({},401);
   const auth=await http(base+'/auth/v1/user',{headers:{authorization,apikey:key}});
   if(!auth.ok)return json({},401);
   const {id}=await auth.json();
   if(!id)return json({},401);
   const {action,ticket}=await req.json();
   const mine={user_id:'eq.'+id};
   if(action==='disconnect'){
    await db(requests,mine,'DELETE');
    await db(links,mine,'DELETE');
    return json({connected:false,ready});
   }
   const [link]=await db(links,{...mine,select:'email'});
   if(link)return json({connected:true,email:link.email});
   if(action==='status')return json({connected:false,ready});
   if(!ready)return json({},503);
   if(action==='start'){
    const state=random(), verifier=random(), proof=random();
    await db(requests,{expires_at:'lte.'+new Date().toISOString()},'DELETE');
    await db(requests,{},'POST',{user_id:id,state:await digest(state),verifier,ticket:await digest(proof),
      expires_at:new Date(Date.now()+600000).toISOString(),subject:null,email:null});
    const args=new URLSearchParams({client_id,redirect_uri,response_type:'code',scope:'openid email',prompt:'select_account',
       state,code_challenge:await digest(verifier),code_challenge_method:'S256'});
    return json({url:'https://accounts.google.com/o/oauth2/v2/auth?'+args,ticket:proof});
   }
   if(!valid(ticket)||!['review','confirm'].includes(action))return json({},400);
   const [row]=await db(requests,{...mine,ticket:'eq.'+await digest(ticket),expires_at:'gt.'+new Date().toISOString(),
      subject:'not.is.null',select:'subject,email'},action==='confirm'?'DELETE':'GET');
   if(!row)return json({pending:true});
   if(action==='review')return json({review:row.email});
   await db(links,{},'POST',{user_id:id,subject:row.subject,email:row.email});
   return json({connected:true,email:row.email});
  }catch{return json({error:'connection_failed'},400)}
 }
 async function callback(req){
  const finish=ok=>new Response(ok?'Google verified. Return to the original EazN tab and click Check connection.':'Connection incomplete. Return to EazN and try again.',{headers:{...headers,'Content-Type':'text/plain; charset=utf-8','X-Content-Type-Options':'nosniff'},status:ok?200:400});
  try{
   const args=new URL(req.url).searchParams, state=args.get('state'),code=args.get('code');
   if(!ready||req.method!=='GET'||!valid(state)||!code||args.has('error'))return finish(false);
   const filter={state:'eq.'+await digest(state),expires_at:'gt.'+new Date().toISOString(),subject:'is.null'};
   const [row]=await db(requests,{...filter,select:'verifier'});
   if(!row)return finish(false);
   const token=await http('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({
    client_id,client_secret,code,redirect_uri,code_verifier:row.verifier,grant_type:'authorization_code'})});
   if(!token.ok)return finish(false);
   const {access_token}=await token.json();
   if(!access_token)return finish(false);
   const info=await http('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+access_token}});
   if(!info.ok)return finish(false);
   const {sub,email,email_verified}=await info.json();
   if(!sub||!email||email_verified!==true)return finish(false);
   const saved=await db(requests,filter,'PATCH',{subject:sub,email,verifier:''});
   return finish(saved.length===1);
  }catch{return finish(false)}
 }
 return {connection,callback};
}
