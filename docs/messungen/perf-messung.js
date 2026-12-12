// Messung: Audit-Eintrag anhaengen und Laufliste laden bei wachsender Datenmenge (gleiche Daten fuer vorher/nachher)
const fs=require("fs"),os=require("os"),path=require("path");
const { createEngine } = require(process.argv[2]+"/app/agenten/engine.js");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"perf-"));
const e=createEngine({dir,sandbox:{modus:"aus"},llm:async()=>({text:"{}"}),automationTickMs:0});
const tid=e.mandantNeu({name:"Perf AG",demoDaten:false}).mandant.id;
e.agentSpeichern(tid,{name:"Pia",werkzeuge:{datei_lesen:"autonom"}},"x");
const ms=(f,n)=>{const t=process.hrtime.bigint();for(let i=0;i<n;i++)f(i);return Number(process.hrtime.bigint()-t)/1e6/n;};
const out={};
for (const ziel of [1000,10000,50000]) {
  const ist=e.auditLesen(tid,1e9).length; for(let i=ist;i<ziel;i++) e.audit(tid,"x","test.eintrag",{i,text:"x".repeat(150)});
  out["audit_anhaengen_bei_"+ziel]=ms(i=>e.audit(tid,"x","test.mess",{i}),200).toFixed(3)+" ms";
}
// Laeufe: realistische Grösse mit Log/Verlauf
const ld=path.join(e._mandantDir(tid),"laeufe"); fs.mkdirSync(ld,{recursive:true});
const muster=e.laufLaden(tid,e.laufStarten(tid,{agent:"Pia",ziel:"Perf-Test Lauf mit Protokoll",stunden:0.1},"x").id);
e.stoppe(tid,muster.id,"x");
const voll=Object.assign({},e.laufLaden(tid,muster.id),{status:"fertig",log:Array.from({length:300},(_,i)=>({t:new Date().toISOString(),typ:"werkzeug",x:"y".repeat(200)})),verlauf:Array.from({length:60},()=>({antwort:"z".repeat(800),beobachtung:"w".repeat(2000)}))});
for (const ziel of [200,2000]) {
  const ist=fs.readdirSync(ld).length;
  for(let i=ist;i<ziel;i++){const id="l"+(1e11+i).toString(16).padStart(12,"0").slice(-12);fs.writeFileSync(path.join(ld,id+".json"),JSON.stringify(Object.assign({},voll,{id,erstellt:new Date(Date.now()-i*1000).toISOString()})));}
  e.laeufeListe(tid); // erster Aufruf (kalt)
  out["laufliste_bei_"+ziel]=ms(()=>e.laeufeListe(tid),10).toFixed(1)+" ms";
}
out.audit_kette_ok=e.auditPruefen(tid).ok; out.audit_eintraege=e.auditPruefen(tid).eintraege;
console.log(JSON.stringify(out,null,1)); process.exit(0);
