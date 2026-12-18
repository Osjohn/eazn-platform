"use strict";
const approvalHistory=(()=>{
 const cols=[
  ["request_id","Request ID"],["item","Item"],["requester","Requester"],["amount","Amount"],["currency","Currency"],
  ["reason","Reason"],["status","Status"],["requested_at","Requested at (UTC)"],["updated_at","Last updated (UTC)"],
  ["date_basis","Month based on"],["reviewer","Reviewed by"],["reviewed_at","Reviewed at (UTC)"],["review_note","Review note"]
 ];
 function validMonth(v){return typeof v==="string"&&/^(?!0000)\d{4}-(?:0[1-9]|1[0-2])$/.test(v)&&v.length===7;}
 function quote(value,literal=true){
  let s=String(value??"");
  if(literal&&(/^[\t\r\n]/.test(s)||/^[\s\p{Cf}]*[=+\-@＝＋－＠]/u.test(s)))s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
 }
 function csv(rows){
  if(!Array.isArray(rows)||rows.length>2000)throw Error("Couldn’t verify the approval export.");
  const header=cols.map(([,label])=>quote(label)).join(",");
  const results=rows.map(row=>{
   if(!row||typeof row!=="object")throw Error("Couldn’t verify the approval export.");
   return cols.map(([key])=>{
    const value=row[key];
    if(key==="amount"&&/^[0-9]{1,10}(?:\.[0-9]{1,2})?$/.test(String(value??"")))return value;
    return quote(value);
   }).join(",");
  });
  return [header,...results].join("\r\n")+"\r\n";
 }
 function download(rows,month){
  if(!validMonth(month))throw Error("Choose a valid report month.");
  const url=URL.createObjectURL(new Blob(["\uFEFF",csv(rows)],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");
  link.href=url;link.download="eazn-approvals-"+month+".csv";
  try {document.body.append(link);link.click();}
  finally {link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 }
 return {validMonth,csv,download};
})();
