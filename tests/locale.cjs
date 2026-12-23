const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
const ctx=vm.createContext({Date,Intl,navigator:{language:"fr-FR"},localStorage:{getItem:()=>null},console});
for(const f of ["locale.js","localized-commands.js","schedule.js","calendar-query.js","inbox.js"])vm.runInContext(read("frontend/assets/"+f),ctx);
const parse=vm.runInContext("localizedCommands.parse",ctx), draft=vm.runInContext("scheduleView.eventDraft",ctx),
 calendar=vm.runInContext("calendarQuery.parse",ctx), inbox=vm.runInContext("inbox.parse",ctx), t=vm.runInContext("eaznLocale.t",ctx);
assert.equal(vm.runInContext("eaznLocale.language()",ctx),"fr");
assert.equal(t("Quick Actions"),"Actions rapides");
assert.equal(t("Confirm & Save","es"),"Confirmar y guardar");
assert.equal(t("Confirm cancellation","es"),"Confirmar cancelación");
assert.equal(t("Confirm & send","fr"),"Confirmer et envoyer");
assert.equal(t("Existing private content","es"),"Existing private content");
const now=new Date(2026,11,19,11);
const cases=[
 ["Planifie un appel demain à 9 h sur Google Agenda","fr","google","meet",9],
 ["Programme une réunion intitulée « Révision de l’équipe » demain à 14:30 sur Outlook","fr","office","teams",14],
 ["Programa una reunión mañana a las 14:00 en Outlook","es","office","teams",14],
 ["Agenda una llamada mañana a las 9 a. m. en Google Calendar","es","google","meet",9],
 ["Programa una reunión mañana a las 10:00 en Zoom","es","google","zoom",10],
];
for(const [s,l,provider,conference,hour] of cases){
 const x=parse(s,"en");assert.equal(x?.language,l,s);
 const p=draft(x.prompt,now);assert.equal(p?.provider,provider,s);assert.equal(p.conference,conference,s);assert.equal(new Date(p.start).getHours(),hour,s);
}
assert.equal(draft(parse(cases[1][0]).prompt,now).title,"Révision de l’équipe");
assert.equal(calendar(parse("Réunions avant midi aujourd’hui").prompt,now).selection.clock.from,720);
assert.equal(calendar(parse("Mis reuniones por la mañana hoy").prompt,now).selection.clock.from,720);
assert.equal(calendar(parse("Mis reuniones mañana").prompt,now).plan.period,"tomorrow");
assert.equal(calendar(parse("Mes réunions demain").prompt,now).plan.period,"tomorrow");
assert.match(parse("Cancela mi reunión de mañana en Outlook").prompt,/^Cancel my meeting on Outlook tomorrow$/);
assert.match(parse("Annule ma réunion demain").prompt,/^Cancel my meeting tomorrow$/);
assert.equal(inbox(parse("Affiche mes 5 derniers e-mails").prompt).count,5);
assert.equal(inbox(parse("Muéstrame mis últimos 5 correos").prompt).count,5);
assert.equal(inbox(parse("Résume mes e-mails non lus").prompt).summary,true);
assert.equal(inbox(parse("Resume mis correos de hoy").prompt).filter,"today");
for(const s of ["Programa una reunión mañana a las 9","Programa una reunión hoy o mañana a las 14:00","Programa una llamada mañana a las 14:00 e invita a Juan","Cancela mi reunión mañana a las 14:00"]){
 assert.equal(parse(s,"es").kind,"clarify",s);
}
for(const s of ["Show my meetings today","No canceles mi reunión mañana","Explique comment réserver une réunion","Wie kann ich Zeit sparen?","Me gustaría recibir ayuda"]){
 assert.equal(parse(s,"es"),null,s);
}
const html=read("frontend/index.html");
assert.equal((html.match(/data-language-select/g)||[]).length,2);
assert.match(html,/draftPlan=scheduleView\.eventDraft\(calendarActionPrompt\)/);
assert.match(html,/thread_id: thread, prompt }/);
assert.match(html,/localized\?\.kind==="clarify"/);
assert.match(read("frontend/assets/actions.js"),/ticket:item.proof,confirmed:true/);
console.log("French and Spanish chat commands, explicit ambiguity handling, quoted titles, review controls and unchanged general Chat payload passed.");
