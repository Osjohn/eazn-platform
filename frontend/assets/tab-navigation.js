"use strict";
// Only the current tab's navigation is saved. No message bodies, access grants,
// pending confirmations, attachments or rendered provider responses are cached.
const eaznTabNavigation=(()=>{
  const key="eazn-tab-navigation-v1";
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const screens=new Set(["quickPicker","dailyBriefing","taskQueue","taskDetail","teamWorkPanel","approvalPanel","approvalMembersPanel","activityHistory","settings","dataInfo","noticeDialog","calendarResults","outlookDialog","zoomDialog","slackDmsDialog","taskEditor","approvalEditor","draftReview","cancelReview","discardReview","bookingHandoffDialog"]);
  function read(storage,owner){
    try{
      const v=JSON.parse(storage.getItem(key)||"null");
      if(!v||v.owner!==owner||!uuid.test(owner)||!["chat","quick"].includes(v.mode))return null;
      return {...v,thread:uuid.test(v.thread||"")?v.thread:"",screen:screens.has(v.screen)?v.screen:""};
    }catch{return null;}
  }
  function write(storage,owner,state){
    if(!uuid.test(owner||""))return;
    try{storage.setItem(key,JSON.stringify({...state,owner}));}catch{}
  }
  function clear(storage){try{storage.removeItem(key)}catch{}}
  // Explicit creation of a tab must not inherit a copied session from an opener.
  // Browsers can restore a closed tab including its sessionStorage; no reliable
  // unload event distinguishes all closes from reloads.
  function prepareSession(storage,legacy,legacyKey,navigation,randomId){
    const idKey="eazn-tab-id-v1";
    let id=randomId(),authKey=legacyKey+"-"+id;
    try{
      const reload=["reload","back_forward"].includes(navigation);
      const previous=storage.getItem(idKey);
      if(reload&&uuid.test(previous||"")){id=previous;authKey=legacyKey+"-"+id;}
      else{
        if(uuid.test(previous||""))storage.removeItem(legacyKey+"-"+previous);
        clear(storage);
      }
      storage.setItem(idKey,id);
      if(reload&&!storage.getItem(authKey)){
        const old=legacy.getItem(legacyKey);
        if(old)storage.setItem(authKey,old);
      }
      legacy.removeItem(legacyKey);
    }catch{}
    return authKey;
  }
  return {read,write,clear,prepareSession,screens};
})();
