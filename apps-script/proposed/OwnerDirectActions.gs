/**
 * Owner actions — granular authenticated write bridge.
 * Install in the EXISTING authenticated Event Command Center Apps Script backend.
 * In doPost, AFTER lvptAuthorize_(payload.secret), add:
 * if (action === 'ownerActionCapabilities') return lvptJson_(lvptOwnerActionCapabilities_());
 * if (action === 'applyOwnerAction') return lvptJson_(lvptApplyOwnerAction_(payload.operation));
 * Do not change any existing action, shared secret, scope, trigger, or Calendar writer.
 */
function lvptOwnerActionCapabilities_() {
  var ss=lvptSpreadsheet_();
  var required=['Events','Tasks','Payments','Change Log'];
  var available=required.every(function(n){return !!ss.getSheetByName(n);});
  return {ok:true,available:available,version:1};
}
function lvptOwnerActionTable_(ss,name){
  var sh=ss.getSheetByName(name);if(!sh)throw Error('Required sheet missing.');
  var h=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0].map(function(v){return String(v).trim();});
  var rows=sh.getLastRow()>1?sh.getRange(2,1,sh.getLastRow()-1,h.length).getValues():[];
  return {sheet:sh,headers:h,rows:rows};
}
function lvptOwnerActionCol_(t,k){var i=t.headers.indexOf(k);if(i<0)throw Error('Required field missing: '+k);return i;}
function lvptOwnerActionFind_(t,k,v){
  var i=lvptOwnerActionCol_(t,k),hits=[];t.rows.forEach(function(r,j){if(String(r[i]).trim()===v)hits.push({row:j+2,values:r});});
  if(hits.length!==1)throw Error('Record missing or ambiguous.');return hits[0];
}
function lvptOwnerActionText_(v,max,required){
  if(typeof v!=='string'||v.length>max||/^[=+@\-\t\r\n]/.test(v.trim()))throw Error('Invalid text.');
  var s=v.trim();if(required&&!s)throw Error('Required field missing.');return s;
}
function lvptOwnerActionNumber_(v){
  if(typeof v==='number'&&isFinite(v)&&Math.abs(v*100-Math.round(v*100))<0.000001)return Math.round(v*100);
  if(typeof v==='string'&&/^\d+(?:\.\d{1,2})?$/.test(v.trim()))return Math.round(Number(v)*100);
  throw Error('Invalid ledger amount.');
}
function lvptOwnerActionAppend_(t,o){
  var row=t.headers.map(function(k){return Object.prototype.hasOwnProperty.call(o,k)?o[k]:'';});
  var next=t.sheet.getLastRow()+1;if(next>t.sheet.getMaxRows())t.sheet.insertRowsAfter(t.sheet.getMaxRows(),1);
  t.sheet.getRange(next,1,1,row.length).setValues([row]);
}
function lvptOwnerActionPatch_(t,row,changes){
  // Write only a contiguous slice of requested columns, preserving intervening formulas.
  var keys=Object.keys(changes),idx=keys.map(function(k){return lvptOwnerActionCol_(t,k);}),lo=Math.min.apply(null,idx),hi=Math.max.apply(null,idx);
  var range=t.sheet.getRange(row,lo+1,1,hi-lo+1),values=range.getValues()[0],formulas=range.getFormulas()[0];
  for(var i=0;i<values.length;i++)if(formulas[i])values[i]=formulas[i];
  keys.forEach(function(k){var j=lvptOwnerActionCol_(t,k)-lo;if(formulas[j])throw Error('Requested field is formula-controlled.');values[j]=changes[k];});
  range.setValues([values]);
}
function lvptApplyOwnerAction_(op){
  if(!op||typeof op!=='object'||!(/^[a-f0-9-]{36}$/i.test(String(op.requestId||''))))throw Error('Invalid action.');
  var kind=String(op.kind||''),keys={completeTask:['taskId','eventId'],createLead:['name','contact','email','company'],logPayment:['paymentId','eventId','amount','reference']};
  if(!Object.prototype.hasOwnProperty.call(keys,kind)||Object.keys(op).some(function(k){return ['kind','requestId'].concat(keys[kind]).indexOf(k)<0;}))throw Error('Unsupported action.');
  var lock=LockService.getScriptLock();lock.waitLock(20000);
  try{
    var ss=lvptSpreadsheet_(),events=lvptOwnerActionTable_(ss,'Events'),audit=lvptOwnerActionTable_(ss,'Change Log'),now=new Date(),id='owner-action-'+op.requestId;
    var auditId=lvptOwnerActionCol_(audit,'change_id');
    if(audit.rows.some(function(r){return r[auditId]===id;}))return {ok:true,writesPerformed:true,replayed:true};
    var eventId='',recordId='',oldValue='',newValue='',sheetName='',field='';
    if(kind==='completeTask'){
      eventId=lvptOwnerActionText_(op.eventId,120,true);recordId=lvptOwnerActionText_(op.taskId,180,true);
      lvptOwnerActionFind_(events,'event_id',eventId);
      var tasks=lvptOwnerActionTable_(ss,'Tasks'),t=lvptOwnerActionFind_(tasks,'task_id',recordId);
      if(String(t.values[lvptOwnerActionCol_(tasks,'event_id')])!==eventId)throw Error('Task assignment changed.');
      oldValue=String(t.values[lvptOwnerActionCol_(tasks,'status')]);
      if(/^(cancelled|canceled|closed|declined)$/i.test(oldValue))throw Error('Task is already closed.');
      if(!/^(complete|completed|done|resolved)$/i.test(oldValue))lvptOwnerActionPatch_(tasks,t.row,{status:'Complete',completed_at:now});
      newValue='Complete';sheetName='Tasks';field='status';
    }else if(kind==='createLead'){
      var name=lvptOwnerActionText_(op.name,180,true),contact=lvptOwnerActionText_(op.contact,120,false),email=lvptOwnerActionText_(op.email,180,false),company=lvptOwnerActionText_(op.company,160,false);
      if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Invalid email.');
      eventId='lead-'+op.requestId;recordId=eventId;
      if(!events.rows.some(function(r){return r[lvptOwnerActionCol_(events,'event_id')]===eventId;}))
        lvptOwnerActionAppend_(events,{event_id:eventId,event_name:name,company:company,contact_name:contact,contact_email:email,invoice_email:email,lead_source:'Owner entry',planning_stage:'New Lead',status:'New Lead',internal_owner:'Matt',close_probability:0,auto_email_match:'no',next_action:'Review new lead',created_at:now,updated_at:now,record_version:1,last_actor:'Owner'});
      sheetName='Events';field='event_id';newValue=eventId;
    }else{
      eventId=lvptOwnerActionText_(op.eventId,120,true);recordId=lvptOwnerActionText_(op.paymentId,180,true);
      var reference=lvptOwnerActionText_(op.reference,180,true),amount=lvptOwnerActionNumber_(op.amount);
      if(amount<=0)throw Error('Payment must be positive.');
      var event=lvptOwnerActionFind_(events,'event_id',eventId),pays=lvptOwnerActionTable_(ss,'Payments'),p=lvptOwnerActionFind_(pays,'payment_id',recordId);
      var get=function(k){return p.values[lvptOwnerActionCol_(pays,k)];};
      if(String(get('event_id'))!==eventId)throw Error('Invoice assignment changed.');
      // Older schema lacks an explicit ledger_role. Require exact client AP email
      // and reject vendor/ambiguous rows; no inference from the invoice amount.
      var ap=String(get('ap_email')||'').trim().toLowerCase();
      var clients=['contact_email','invoice_email'].map(function(k){return String(event.values[lvptOwnerActionCol_(events,k)]||'').trim().toLowerCase();});
      var roleIndex=pays.headers.indexOf('ledger_role'),role=roleIndex<0?'':String(p.values[roleIndex]||'').trim().toLowerCase();
      if((role&&role!=='client_receivable')||(!role&&(!ap||clients.indexOf(ap)<0||/vendor|venetian-heo|venue-order/i.test(recordId)||/^HEO\b/i.test(String(get('invoice_number'))))))throw Error('Client invoice role not verified.');
      if(!String(get('invoice_number')||'').trim())throw Error('An invoice number is required.');
      if(/refund|cancel|not invoiced|paid in full/i.test(String(get('payment_status'))))throw Error('Invoice is not open.');
      var invoice=lvptOwnerActionNumber_(get('invoice_total')),paid=lvptOwnerActionNumber_(get('amount_paid')),balance=lvptOwnerActionNumber_(get('balance_due'));
      if(invoice-paid!==balance||balance<=0||amount>balance)throw Error('Invoice balance changed or payment exceeds balance.');
      var marker='[owner-receipt:'+encodeURIComponent(reference.toLowerCase())+']';
      var noteCol=lvptOwnerActionCol_(pays,'notes');
      if(pays.rows.some(function(r){return String(r[noteCol]||'').indexOf(marker)>=0;}))throw Error('Receipt reference already recorded; refresh.');
      oldValue=String(paid/100);newValue=String((paid+amount)/100);
      var notes=String(get('notes')||'')+' | '+marker+' Owner recorded receipt '+amount/100+' USD at '+now.toISOString()+'. Not independent bank verification; do not add to cash ledger without cleared movement confirmation.';
      lvptOwnerActionPatch_(pays,p.row,{amount_paid:(paid+amount)/100,payment_status:balance===amount?'Paid In Full':'Deposit Paid',balance_due:(balance-amount)/100,notes:notes});
      sheetName='Payments';field='amount_paid';
    }
    lvptOwnerActionAppend_(audit,{change_id:id,timestamp:now,event_id:eventId,actor:'Owner',action:kind,sheet:sheetName,record_id:recordId,field:field,old_value:oldValue,new_value:newValue,source:'Command Center direct action',note:'Explicit owner action.'});
    SpreadsheetApp.flush();
    return {ok:true,writesPerformed:true,recordId:recordId};
  }finally{lock.releaseLock();}
}