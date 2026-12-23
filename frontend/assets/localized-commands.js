"use strict";
const localizedCommands=(()=>{
 const fold=s=>s.normalize("NFD").replace(/\p{M}/gu,"").replace(/[’‘]/g,"'").toLowerCase().replace(/[\u00a0\u202f]/g," ");
 const people={fr:/\b(?:appel|reunion|rendez-vous|evenement)s?\b/,es:/\b(?:llamada|reunion|reuniones|cita|evento)s?\b/};
 const start={
  fr:{book:/^(?:(?:peux-tu|pourrais-tu|pouvez-vous|pourriez-vous) )?(?:planifi(?:er|e|ez)|programm(?:er|e|ez)|organis(?:er|e|ez)|reserv(?:er|e|ez)|cre(?:er|e|ez))\b/,cancel:/^(?:(?:peux-tu|pouvez-vous) )?annul(?:e|er|ez)\b/,read:/^(?:(?:peux-tu|pouvez-vous) )?(?:affich(?:e|er|ez)|montr(?:e|er|ez)|liste|lister|consulte|consulter|quelles sont|quels sont|voir)\b/},
  es:{book:/^(?:(?:puedes|podrias|podria) )?(?:programa(?:r)?|agenda(?:r)?|reserva(?:r)?|crea(?:r)?|organiza(?:r)?)\b/,cancel:/^(?:(?:puedes|podrias) )?cancela(?:r)?\b/,read:/^(?:(?:puedes|podrias) )?(?:muestrame|muestreme|muestra|mostrar|lista(?:r)?|consulta(?:r)?|cuales son|ver|revisa(?:r)?)\b/}
 };
 const span={
  today:/\b(?:aujourd'hui|hoy)\b/,
  tomorrow:/\b(?:demain|manana)\b/,
  week:/\b(?:cette semaine|esta semana)\b/,
  next:/\b(?:la semaine prochaine|la proxima semana|la semana que viene)\b/,
  last:/\b(?:la semaine derniere|la semana pasada)\b/
 };
 const classify=s=>/\b(?:llamadas?|reuniones|citas?|correos?|calendario|hoy|manana|muestrame|programa|cancela)\b/.test(s)?"es":
   /\b(?:reunion|appel|rendez-vous|courriels?|e-mails?|agenda|aujourd'hui|demain|affiche|resume|planifie|annule)\b/.test(s)?"fr":"";
 const languages=(s,selected)=>[...new Set([classify(s),selected,"fr","es"].filter(l=>l==="fr"||l==="es"))];
 function parse(input,selected="en"){
  const original=String(input||"").trim();
  if(!original||original.length>2000)return null;
  const quotes=[];
  const scrub=original.replace(/"([^"\n]+)"|«([^»\n]+)»|“([^”\n]+)”/g,(_,a,b,c)=>{quotes.push((a||b||c).trim());return " qtitle"+(quotes.length-1)+" ";});
  let s=fold(scrub).replace(/[¿¡]/g,"").replace(/[?.!,]+$/,"").replace(/\s+/g," ").trim()
   .replace(/^(?:s'il vous plait|por favor)[, ]+/,"").replace(/(?:[, ]+)(?:s'il vous plait|por favor|merci|gracias)$/,"");
  const bad=language=>({kind:"clarify",language});
  for(const language of languages(s,selected)){
   const a=start[language],noun=people[language],isCalendar=noun.test(s)||/\b(?:agenda|calendario|calendrier)\b/.test(s);
   const isEmail=/\b(?:courriels?|e-mails?|emails?|correos?|gmail|boite de reception|bandeja de entrada)\b/.test(s);
   const summarize=/^(?:resume|resumez|resumer|resumir|resume los|haz un resumen)\b/.test(s);
   const booking=a.book.exec(s),cancellation=a.cancel.exec(s),view=a.read.exec(s);
   const negated=/\b(?:ne\s+(?:planifie|programme|reserve|annule)|no\s+(?:programes|programar|agendes|agendar|canceles|cancelar))\b/.test(s);
   if(negated)return null;
   if(!booking&&!cancellation&&!view&&!summarize&&!(isCalendar&&/^(?:(?:mes|mis|las|les) )?(?:appels?|reunions?|reuniones|llamadas?|agenda|calendario)\b/.test(s)))continue;
   const days=Object.entries(span).filter(([,re])=>re.test(s.replace(/\bpor la manana\b/g," "))).map(([k])=>k);
   const iso=s.match(/\b\d{4}-\d{2}-\d{2}\b/g)||[];
   if(days.length+iso.length>1)return bad(language);
   const day=iso[0]||({today:"today",tomorrow:"tomorrow",week:"this week",next:"next week",last:"last week"})[days[0]]||"";
   const provider=/\boutlook\b/.test(s)?"Outlook":/\bgoogle meet\b/.test(s)?"Google Meet":
     /\b(?:google calendar|google agenda|agenda google|calendario (?:de )?google|google)\b/.test(s)?"Google Calendar":
     /\b(?:microsoft teams|teams)\b/.test(s)?"Microsoft Teams":/\bzoom\b/.test(s)?"Zoom":"";
   if(isEmail&&(view||summarize)&&!booking&&!cancellation){
    if(isCalendar||provider==="Outlook")return bad(language);
    const count=s.match(/\b(\d{1,2})\b/)?.[1];
    const unread=/\b(?:non lus?|no leidos?)\b/.test(s);
    if((unread&&day)||["tomorrow","next week"].includes(day)||iso.length)return bad(language);
    let rest=s
      .replace(view?.[0]||/^(?:resumez?|resumer|resumir|haz un resumen)\b/," ")
      .replace(/\b(?:non lus?|no leidos?|aujourd'hui|hoy|cette semaine|esta semana|la semaine derniere|la semana pasada|boite de reception|bandeja de entrada)\b/g," ")
      .replace(/\b(?:mes|mis|les|los|las|des|de|du|del|el|la|l|derniers?|dernieres?|ultimos?|ultimas?|courriels?|e-mails?|emails?|correos?|gmail|me|moi|\d{1,2})\b/g," ").replace(/'/g,"").trim();
    if(rest)return bad(language);
    return {kind:"route",language,prompt:[summarize?"Summarize":"Show",count,unread?"unread":"", "emails",day].filter(Boolean).join(" ")};
   }
   if(!isCalendar)continue;
   if(booking||cancellation){
    if(!noun.test(s)||isEmail||((booking||cancellation)&&day&&/week/.test(day))||quotes.length>1)return bad(language);
    if(cancellation&&["Zoom","Google Meet","Microsoft Teams"].includes(provider))return bad(language);
    const duration=s.match(/\b(?:pendant|durante|por|de)\s+(\d{1,3})\s*(minutes?|minutos?|heures?|horas?|min|h)\b/);
    let work=duration?s.replace(duration[0]," "):s;
    let time="";
    let found=work.match(/\b(?:a(?: las)?|vers)\s*(\d{1,2})(?:(?:\s*h\s*(\d{2})?)|:(\d{2}))?\s*(a\s*\.?\s*m\.?|p\s*\.?\s*m\.?)?(?=\s|$)/);
    if(!found)found=work.match(/\b(\d{1,2})(?:\s*h\s*(\d{2})?|:(\d{2}))\s*(a\s*\.?\s*m\.?|p\s*\.?\s*m\.?)?(?=\s|$)/);
    if(found){
     const h=Number(found[1]),m=Number(found[2]||found[3]||0);
     const suffix=found[4]?.replace(/[^apm]/g,"");
     const military=/\d\s*h\b|:/.test(found[0]);
     if(m>59||suffix&&(h<1||h>12)||!suffix&&(!military||h>23))return bad(language);
     const hh=suffix?(h%12+(suffix==="pm"?12:0)):h;
     time=String(hh).padStart(2,"0")+":"+String(m).padStart(2,"0");
     work=work.replace(found[0]," ");
    }else if(/\b(?:a(?: las)?|vers)\s+(?:midi|mediodia)\b/.test(work)){time="12:00";work=work.replace(/\b(?:a(?: las)?|vers)\s+(?:midi|mediodia)\b/," ");}
    const noLink=/\b(?:en personne|en presencial|presencial|sans lien|sin enlace)\b/.test(work);
    let plain=work.replace((booking||cancellation)[0]," ");
    for(const re of Object.values(span))plain=plain.replace(re," ");
    if(iso.length)plain=plain.replace(iso[0]," ");
    plain=plain.replace(/\b(?:google meet|google calendar|google agenda|agenda google|calendario (?:de )?google|google|microsoft teams|teams|outlook|zoom|en personne|en presencial|presencial|sans lien|sin enlace)\b/g," ")
     .replace(/\b(?:appels?|reunions?|reuniones|llamadas?|rendez-vous|citas?|evenements?|eventos?|un|une|una|la|le|el|mi|mon|ma|me|de|del|du|a|sur|en|dans|pour|para|par|por|via|avec|con|nomme|intitule|intitulee|llamada|llamado|titulada|titulado|qtitle0|calendrier|calendario|agenda|calendario)\b/g," ").trim();
    if(plain||(!day&&time))return bad(language);
    if(cancellation&&time)return bad(language);
    const subject=/\b(?:call|appel|llamada)s?\b/.test(s)?"call":"meeting";
    const title=quotes[0]?String.fromCharCode(34)+quotes[0]+String.fromCharCode(34):'';
    const named=title?(booking?" called ":" ")+title:"";
    const len=duration?" for "+duration[1]+" "+(/^(?:h|heures?|horas?)$/.test(duration[2])?"hours":"minutes"):"";
    const prompt=(booking?"Book a ":"Cancel my ")+subject+named+(provider?" on "+provider:"")+(day?" "+day:"")+
      (time?" at "+time:"")+len+(noLink&&booking?" without a call link":"");
    return {kind:"route",language,prompt,defaultTitle:quotes.length?null:subject==="call"?(language==="fr"?"Appel":"Llamada"):(language==="fr"?"Réunion":"Reunión")};
   }
   if(quotes.length||isEmail)return bad(language);
   const filters=/\b(?:por la manana|le matin|avant midi|antes del mediodia)\b/.test(s)?"before noon":
     /\b(?:por la tarde|l'apres-midi|apres midi|despues del mediodia)\b/.test(s)?"after noon":"";
   const readProvider=provider==="Google Meet"?"Google Calendar":provider==="Microsoft Teams"?"Outlook":provider;
   let rest=s.replace(view?.[0]||/^$/," ").replace(/\b(?:por la manana|por la tarde|le matin|l'apres-midi)\b/g," ");
   for(const re of Object.values(span))rest=rest.replace(re," ");
   if(iso.length)rest=rest.replace(iso[0]," ");
   rest=rest.replace(/\b(?:por la manana|le matin|avant midi|antes del mediodia|por la tarde|l'apres-midi|apres midi|despues del mediodia|google calendar|google agenda|agenda google|calendario (?:de )?google|google meet|microsoft teams|teams|google|outlook|zoom)\b/g," ")
    .replace(/\b(?:mes|mis|me|moi|les|las|los|el|la|l|du|de|del|a|sur|en|dans|mon|mi|calendrier|calendario|agenda|appels?|reunions?|reuniones|llamadas?|rendez-vous|citas?|evenements?|eventos?|pour|para|prevues?|programadas?)\b/g," ").replace(/'/g,"").trim();
   if(rest)return bad(language);
   return {kind:"route",language,prompt:["Show my",readProvider,"meetings",filters,day].filter(Boolean).join(" ")};
  }
  return null;
 }
 return {parse};
})();
