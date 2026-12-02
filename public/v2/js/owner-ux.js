(() => {
  'use strict';
  const $=(s,r=document)=>r.querySelector(s), all=(s,r=document)=>Array.from(r.querySelectorAll(s));
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=c=>Number.isSafeInteger(c)?(c/100).toLocaleString('en-US',{style:'currency',currency:'USD'}):'Unavailable';
  const prefs={get(k,f){try{return localStorage.getItem(k)||f}catch{return f}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
  const presets={events:{one:'Event',many:'Events',proposal:'Proposals',venue:'Venue'},projects:{one:'Project',many:'Projects',proposal:'Proposals',venue:'Location'},jobs:{one:'Job',many:'Jobs',proposal:'Estimates',venue:'Job site'},orders:{one:'Order',many:'Orders',proposal:'Quotes',venue:'Location'}};
  const labels=()=>presets[prefs.get('lvptTerminology','events')]||presets.events;
  const admin=()=>prefs.get('lvptAdminMode','off')==='on';
  function paintNav(){
    const l=labels(), nav=$('#commandNav'); if(!nav)return;
    for(const [k,v] of Object.entries({active:'Active '+l.many,archive:'Past '+l.many,proposals:l.proposal,finance:'Financials',contacts:'Contacts',health:'Settings / System'})){
      const b=nav.querySelector('[data-command-view="'+k+'"]');if(b&&b.textContent!==v)b.textContent=v;
    }
    document.body.classList.toggle('lvpt-admin-mode',admin());
  }
  const pageState=new WeakMap();
  function paginate(host,items,matched,pageSize=10){
    let st=pageState.get(host);
    if(!st){
      const bar=document.createElement('div');bar.className='lvpt-pager';
      bar.innerHTML='<button type="button" class="btn small" data-prev>Previous</button><span aria-live="polite"></span><button type="button" class="btn small" data-next>Next</button>';
      host.after(bar);st={bar,page:0,items:[],matched:[],size:pageSize};pageState.set(host,st);
      bar.querySelector('[data-prev]').onclick=()=>{st.page--;draw(st)};
      bar.querySelector('[data-next]').onclick=()=>{st.page++;draw(st)};
    }
    st.items=items;st.matched=matched;st.size=pageSize;st.page=0;draw(st);
  }
  function draw(s){
    const n=s.matched.length,pages=Math.max(1,Math.ceil(n/s.size));s.page=Math.max(0,Math.min(s.page,pages-1));
    const visible=new Set(s.matched.slice(s.page*s.size,(s.page+1)*s.size));s.items.forEach(x=>x.hidden=!visible.has(x));
    s.bar.querySelector('span').textContent=n?((s.page*s.size+1)+'–'+Math.min(n,(s.page+1)*s.size)+' of '+n):'No matches';
    s.bar.querySelector('[data-prev]').disabled=s.page===0;s.bar.querySelector('[data-next]').disabled=s.page>=pages-1;s.bar.hidden=n<=s.size&&n>0;
  }
  function compact(view,name){
    paintNav();paintCapabilities(view);if(!view||view.querySelector('[data-lvpt-compact]'))return;
    const groups=name==='pipeline'?all('.pipeline-cards',view).map(host=>({host,items:all(':scope > .pipeline-card',host)})):
      name==='followup'?all('.followup-grid',view).map(host=>({host,items:all(':scope > .followup-item',host)})):
      name==='finance'?all('.hub-table tbody',view).map(host=>({host,items:all(':scope > tr',host).filter(r=>!r.querySelector('[colspan]'))})):null;
    if(!groups||!groups.length)return;
    const bar=document.createElement('div');bar.dataset.lvptCompact='1';bar.className='lvpt-list-tools';
    bar.innerHTML='<label>Search <input class="input" type="search" placeholder="Name, company, status…" aria-label="Search this view"></label><label>Rows per section <select class="input"><option>10</option><option>20</option><option>50</option></select></label>';
    const input=$('input',bar), size=$('select',bar);
    const body=$('.command-view-body',view);if(!body)return;body.prepend(bar);
    if(name==='finance'){
      for(const {host} of groups){const table=host.closest('table'), wrap=table?.closest('.hub-table-wrap');if(!wrap)continue;const h=wrap.previousElementSibling;
        const d=document.createElement('details');d.className='lvpt-finance-section';d.open=table.dataset.financeTable==='client-invoices';const s=document.createElement('summary');s.textContent=(h?.tagName==='H3'?h.textContent:table.dataset.financeTable?.replaceAll('-',' '))||'Details';d.append(s);wrap.before(d);d.append(wrap);
        // Table pagination controls belong inside the same collapsible section.
      }
    }
    function apply(){
      const q=input.value.trim().toLowerCase(), n=Number(size.value);
      for(const {host,items} of groups){
        // A pager cannot be a child of a table. Place it after the table wrapper.
        const target=name==='finance'?host.closest('.hub-table-wrap'):host;
        if(target)paginate(target,items,items.filter(x=>!q||x.textContent.toLowerCase().includes(q)),n);
        if(q&&name==='finance'&&target?.parentElement?.tagName==='DETAILS'&&items.some(x=>!x.hidden))target.parentElement.open=true;
      }
    }
    input.oninput=apply;size.onchange=apply;apply();
  }
  function actionPage(view,matched){const host=$('.action-list',view);if(host)paginate(host,all('.action-card',host),matched,10);paintCapabilities(view)}
  function groupContacts(events){
    const groups=new Map();
    for(const e of events||[]){
      if(!e||!e.id)continue;const email=String(e.contactEmail||'').trim().toLowerCase();
      const key=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?'email:'+email:'record:'+e.id;
      if(!groups.has(key))groups.set(key,{key,email:key.startsWith('email:')?email:'',name:e.contactName||e.company||'Unknown contact',company:e.company||'',events:[],messages:[]});
      const g=groups.get(key);g.events.push(e);for(const m of (e.emailActivity||[])){const addresses=[m?.from,m?.to,m?.cc].join(' ').toLowerCase().match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}/g)||[];if(g.email&&addresses.includes(g.email)&&m?.id&&!g.messages.some(x=>x.id===m.id))g.messages.push(m);}
    }
    return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name));
  }
  function contacts(view){
    const snap=window.lvptSheetSnapshot;
    view.innerHTML='<div class="command-view-shell"><div class="command-view-head"><div><p class="eyebrow">CRM</p><h2>Contacts / Clients</h2><p>Client relationships, recorded revenue and correspondence.</p></div></div><div class="command-view-body"><p data-contact-status role="status">Reading contacts…</p></div></div>';
    const body=$('.command-view-body',view);if(!snap||snap.state!=='ready'){body.innerHTML='<p>Sign in to load contacts.</p><button class="btn" data-owner-sign-in>Owner sign-in</button>';return;}
    const groups=groupContacts(snap.events), generation=window.lvptCommandViewGeneration;
    function show(result){
      if(generation!==window.lvptCommandViewGeneration||window.lvptActiveCommandView!=='contacts')return;
      const by=new Map((result?.data?.report?.byEvent||[]).map(x=>[x.eventId,x]));
      body.innerHTML='<div class="lvpt-list-tools"><label>Find a client <input class="input" type="search" placeholder="Name, company or email"></label></div><p class="muted">Exact email matches only; missing emails remain separate. Lifetime value is recorded client receipts from linked records, not verified bank deposits. History covers collected Gmail activity only.</p><div data-contact-list></div>';
      const host=$('[data-contact-list]',body), l=labels();
      for(const g of groups){
        const amounts=g.events.map(e=>by.get(e.id));const qualified=amounts.length&&amounts.every(x=>x&&x.totalsIncomplete===false&&Number.isSafeInteger(x.collectedCents));
        const value=qualified?money(amounts.reduce((s,x)=>s+x.collectedCents,0)):'Unavailable';
        const card=document.createElement('details');card.className='lvpt-contact-card';
        card.innerHTML='<summary><strong>'+esc(g.name)+'</strong><span>'+esc(g.company)+'</span><span>'+esc(value)+'</span><span>'+g.events.length+' '+esc(l.many.toLowerCase())+'</span></summary><p>'+esc(g.email||'Email not recorded')+'</p><h3>'+esc(l.many)+'</h3><ul>'+g.events.map(e=>'<li><button type="button" class="btn small" data-crm-event="'+esc(e.id)+'">'+esc(e.eventName||e.id)+'</button> '+esc(e.status||'Unknown')+'</li>').join('')+'</ul><h3>Collected communication history ('+g.messages.length+')</h3><div data-crm-history></div>';
        const hist=$('[data-crm-history]',card);const sorted=g.messages.slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
        for(const m of sorted){const p=document.createElement('p');p.className='lvpt-history-row';p.textContent=[String(m.date||'').slice(0,10),m.direction,m.subject||'(No subject)'].filter(Boolean).join(' · ');try{const u=new URL(m.gmailUrl);if(u.protocol==='https:'&&u.hostname==='mail.google.com'){const a=document.createElement('a');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';a.textContent=' Open in Gmail';p.append(a)}}catch{}hist.append(p)}
        if(!sorted.length)hist.textContent='No collected email history.';
        host.append(card);if(sorted.length)paginate(hist,all(':scope > p',hist),all(':scope > p',hist),10);
      }
      host.onclick=e=>{const b=e.target.closest('[data-crm-event]');if(b&&typeof window.lvptOpenRecord==='function')window.lvptOpenRecord(b.dataset.crmEvent)};
      const input=$('input',body),cards=all(':scope > details',host);input.oninput=()=>paginate(host,cards,cards.filter(c=>c.textContent.toLowerCase().includes(input.value.trim().toLowerCase())),10);input.oninput();
    }
    Promise.resolve(window.lvptLoadOperatingPicture?.()).then(show,()=>show(null));
  }
  async function request(url,body){
    const r=await fetch(url,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
    const d=await r.json().catch(()=>({}));if(!r.ok||d.ok!==true)throw Error(r.status===401?'Owner sign-in required.':d.message||'The action could not be saved.');return d;
  }
  let capability=null, capabilityPromise=null;
  async function capabilityCheck(){if(capabilityPromise)return capabilityPromise;capabilityPromise=request('/api/sync/owner-actions').then(r=>capability=r.available===true).catch(()=>capability=false).finally(()=>{capabilityPromise=null});return capabilityPromise}
  function paintCapabilities(view){if(!view)return;const buttons=all('[data-owner-task],[data-owner-lead],[data-owner-payment]',view);if(!buttons.length)return;buttons.forEach(b=>{b.disabled=true;b.title='Checking write availability'});capabilityCheck().then(ok=>{if(!view.isConnected)return;buttons.forEach(b=>{if(b.isConnected){b.disabled=!ok;b.title=ok?'':'Spreadsheet write bridge not enabled'}});if(!ok&&!view.querySelector('[data-owner-write-note]')){const p=document.createElement('p');p.dataset.ownerWriteNote='1';p.className='muted';p.textContent='New task, payment and lead actions are not enabled on the spreadsheet backend. Existing status, snooze and expense controls remain separate.';view.querySelector('.command-view-body')?.prepend(p)}})}
  async function directAction(kind,fields,button){
    if(!await capabilityCheck()){alert('This action needs the spreadsheet write bridge to be enabled. Nothing was changed.');return}
    if(button)button.disabled=true;
    try{const id=crypto.randomUUID();await request('/api/sync/owner-actions',{kind,requestId:id,...fields});await window.lvptReloadSheetSnapshot?.();await window.lvptReloadOperatingPicture?.();alert('Saved.');}catch(e){alert(e.message)}finally{if(button?.isConnected)button.disabled=false}
  }
  function taskButton(taskId,eventId){
    return '<button type="button" class="btn small" data-owner-task="'+esc(taskId)+'" data-owner-event="'+esc(eventId)+'">Complete</button>';
  }
  function settings(view,renderHealth){
    view.innerHTML='<div class="command-view-shell"><div class="command-view-head"><div><p class="eyebrow">Workspace</p><h2>Settings / System</h2><p>Personalize your workspace and manage secure team access.</p></div></div><div class="command-view-body"><section class="hub-callout"><h3>Terminology</h3><label>Business type <select class="input" data-terms><option value="events">Events</option><option value="projects">Projects</option><option value="jobs">Jobs</option><option value="orders">Orders</option></select></label><p class="muted">Changes navigation labels on this browser. Existing records and underlying database fields are unchanged.</p></section><section class="hub-callout"><h3>Team access</h3><p>Create an 8-hour read-only link for an exact assigned staff member. No financials, receipts or client contact details. Links are bearer credentials; send privately. Expiration is automatic; early revocation and persistent accounts are not implemented.</p><form data-team-invite><label>Assigned name <input class="input" name="name" required maxlength="100" list="lvpt-team-names"></label><datalist id="lvpt-team-names"></datalist><button class="btn" type="submit">Create staff link</button><p data-team-result role="status"></p><input class="input" data-team-link readonly hidden aria-label="Private staff link"></form></section><section class="hub-callout"><h3>System diagnostics</h3><label><input type="checkbox" data-admin> Show advanced audit details</label><p class="muted">Operational errors remain visible. Detailed source health and engineering terminology are available here.</p><details data-admin-drawer><summary>Open source diagnostics</summary><div data-health-host></div></details></section></div></div>';
    const select=$('[data-terms]',view);select.value=prefs.get('lvptTerminology','events');select.onchange=()=>{prefs.set('lvptTerminology',select.value);paintNav()};
    const checkbox=$('[data-admin]',view);checkbox.checked=admin();checkbox.onchange=()=>{prefs.set('lvptAdminMode',checkbox.checked?'on':'off');paintNav()};
    const names=new Set();for(const e of window.lvptSheetSnapshot?.events||[]){for(const s of e.staff||[])if(s.name)names.add(s.name);for(const t of e.tasks||[])if(t.owner)names.add(t.owner)}
    const dl=$('#lvpt-team-names',view);[...names].sort().forEach(n=>{const o=document.createElement('option');o.value=n;dl.append(o)});
    const form=$('[data-team-invite]',view);form.onsubmit=async ev=>{ev.preventDefault();const result=$('[data-team-result]',form),link=$('[data-team-link]',form),b=$('button',form);link.hidden=true;link.value='';b.disabled=true;try{const d=await request('/api/sync/team-access',{name:new FormData(form).get('name')});link.value=location.origin+'/team/index.html#'+encodeURIComponent(d.token);link.hidden=false;link.select();result.textContent='Private link created. Expires '+new Date(d.expiresAt).toLocaleString()+'. Copy and share directly.'}catch(e){result.textContent=e.message}finally{b.disabled=false}};
    const drawer=$('[data-admin-drawer]',view);drawer.addEventListener('toggle',()=>{if(drawer.open&&!drawer.dataset.loaded){drawer.dataset.loaded='1';renderHealth($('[data-health-host]',drawer))}});
  }
  document.addEventListener('click',async e=>{
    const task=e.target.closest('[data-owner-task]');
    if(task){e.preventDefault();if(confirm('Mark this task complete?'))await directAction('completeTask',{taskId:task.dataset.ownerTask,eventId:task.dataset.ownerEvent},task);return}
    const lead=e.target.closest('[data-owner-lead]');if(lead){const name=prompt('Lead / project name');if(!name?.trim())return;const contact=prompt('Contact name')||'';const email=prompt('Contact email (optional)')||'';const company=prompt('Company (optional)')||'';await directAction('createLead',{name,contact,email,company},lead);return}
    const pay=e.target.closest('[data-owner-payment]');if(pay){const amount=prompt('Additional payment received (USD)');if(!amount)return;const reference=prompt('Receipt / transaction reference (required)');if(!reference?.trim())return;await directAction('logPayment',{paymentId:pay.dataset.ownerPayment,eventId:pay.dataset.ownerEvent,amount,reference},pay)}
  });
  window.LVPTOwnerUX={paintNav,compact,actionPage,contacts,settings,taskButton,groupContacts,paintCapabilities};
  paintNav();
  if(window.lvptSheetSnapshot?.state==='ready'&&typeof render==='function')render();
})();