import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
const clean = v => String(v??'').trim().toLowerCase();
const sensitive = v => /[$€£¥]|\b(?:USD|invoice|receipt|payment|paid|deposit|balance|payout|profit|cost|revenue|financial|billing|bank|stripe|ACH|wire|budget|quote|price|salary|rate|tax|reconcil|settle|refund|expense|distribution|credit card|charge|commission|fee)\w*\b/i.test(String(v??''));
export function issueTeamToken(name, host, secret, now=Date.now()){
  if(typeof secret!=='string'||secret.length<32||!String(name).trim()||String(name).length>100)throw Error('invalid_invite');
  const expiresAt=now+8*60*60*1000;
  const body=Buffer.from(JSON.stringify({v:1,role:'contractor',name:String(name).trim(),aud:host,exp:expiresAt,nonce:randomBytes(16).toString('hex')})).toString('base64url');
  const mac=createHmac('sha256',secret).update('lvpt-team-v1:'+body).digest('base64url');
  return {token:body+'.'+mac,expiresAt};
}
export function verifyTeamToken(token,host,secret,now=Date.now()){
  try{
    if(typeof secret!=='string'||secret.length<32||typeof token!=='string'||token.length>2000)return null;
    const [b,m,...rest]=token.split('.');if(rest.length||!b||!m)return null;
    const expected=createHmac('sha256',secret).update('lvpt-team-v1:'+b).digest();
    const actual=Buffer.from(m,'base64url');if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return null;
    const p=JSON.parse(Buffer.from(b,'base64url').toString());if(p.v!==1||p.role!=='contractor'||p.aud!==host||!Number.isSafeInteger(p.exp)||p.exp<=now||p.exp>now+8*60*60*1000||typeof p.name!=='string'||!p.name.trim()||p.name.length>100)return null;return p;
  }catch{return null}
}
export function assignedNames(events){return [...new Set((events||[]).flatMap(e=>[...(e.staff||[]).map(s=>s.name),...(e.tasks||[]).map(t=>t.owner)]).filter(n=>typeof n==='string'&&n.trim()))]}
export function teamView(events,name){
  const wanted=clean(name),tasks=[],schedule=[];
  if(!wanted)return {tasks,schedule};
  const short=(x,n=180)=>String(x??'').slice(0,n);
  for(const e of events||[]){
    const staff=(e.staff||[]).filter(s=>clean(s.name)===wanted&&s.confirmed===true);
    const assigned=(e.tasks||[]).filter(t=>clean(t.owner)===wanted&&!/^(complete|completed|done|cancelled|canceled|closed|resolved)$/i.test(String(t.status||''))&&t.title&&!sensitive(t.title));
    const eventName=sensitive(e.eventName)?'Assigned engagement':short(e.eventName||'Assigned engagement');
    for(const t of assigned)tasks.push({title:short(t.title),dueDate:short(t.dueDate,20),status:short(t.status,30),priority:short(t.priority,30),engagement:eventName});
    if(staff.length&&/^(booked|booked - payment processing|pre-production|event day|completed)$/i.test(String(e.status||'')))schedule.push({engagement:eventName,date:short(e.eventDate,20),start:short(e.startTime,30),end:short(e.endTime,30),venue:sensitive(e.venue)?'Contact owner':short(e.venue),role:sensitive(staff[0].role)?'Assigned staff':short(staff[0].role,60),arrival:short(staff[0].arrivalTime,30)});
  }
  tasks.sort((a,b)=>(a.dueDate||'9999').localeCompare(b.dueDate||'9999'));schedule.sort((a,b)=>a.date.localeCompare(b.date));return {tasks,schedule};
}