// Private company-owned Apps Script. No client-side credentials, no writes to Firestore.
function trackerSettings_() {
  const p=PropertiesService.getScriptProperties();
  const project=p.getProperty('FIRESTORE_PROJECT_ID'),sheet=p.getProperty('SPREADSHEET_ID');
  const recipients=(p.getProperty('REMINDER_RECIPIENTS')||'').split(',').map(x=>x.trim()).filter(Boolean);
  const days=Number(p.getProperty('DUE_SOON_DAYS')||7);
  if(!project||!sheet||!recipients.length||!recipients.every(x=>/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(x))||!Number.isInteger(days)||days<0||days>90)throw Error('Set valid script properties before running.');
  return {project,sheet,recipients:[...new Set(recipients)],days};
}
function field_(v){
  if(!v)return null;
  if('stringValue' in v)return v.stringValue;
  if('integerValue' in v)return Number(v.integerValue);
  if('booleanValue' in v)return v.booleanValue;
  if('arrayValue' in v)return (v.arrayValue.values||[]).map(field_);
  if('mapValue' in v)return Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,field_(x)]));
  return null;
}
function firestore_(s,path){
  const url='https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(s.project)+'/databases/(default)/documents/'+path;
  const response=UrlFetchApp.fetch(url,{headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},muteHttpExceptions:true});
  if(response.getResponseCode()!==200)throw Error('Firestore read failed: '+response.getResponseCode());
  return JSON.parse(response.getContentText());
}
function invoiceSnapshot_(s){
  const cfg=firestore_(s,'invoiceTrackerConfig/main');
  if(!field_(cfg.fields.enabled))throw Error('Invoice Tracker is not enabled.');
  const days=field_(cfg.fields.dueSoonDays);if(Number.isInteger(days)&&days>=0&&days<=90)s.days=days;
  let page='',rows=[];
  const today=Utilities.formatDate(new Date(),'Asia/Kuala_Lumpur','yyyy-MM-dd');
  const day=x=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(x))throw Error('Invalid invoice date');const t=Date.parse(x+'T00:00:00Z');if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==x)throw Error('Invalid invoice date');return t/86400000};
  do {
    const json=firestore_(s,'invoiceTrackerInvoices?pageSize=300'+(page?'&pageToken='+encodeURIComponent(page):''));
    for(const doc of json.documents||[]){
      const r=Object.fromEntries(Object.entries(doc.fields||{}).map(([k,v])=>[k,field_(v)]));
      if(r.voided)continue;
      const paid=(r.payments||[]).filter(p=>!p.voided).reduce((sum,p)=>{if(!Number.isSafeInteger(p.amountMinor)||p.amountMinor<=0)throw Error('Invalid payment');return sum+p.amountMinor},0);
      if(!Number.isSafeInteger(r.amountMinor)||r.amountMinor<=0||paid>r.amountMinor||!['IN','OUT'].includes(r.direction))throw Error('Invalid invoice balance');
      const balance=r.amountMinor-paid,delta=day(r.dueDate)-day(today),state=!balance?'Settled':delta<0?'Overdue':delta===0?'Due Today':delta<=s.days?'Due Soon':'Outstanding';
      rows.push([doc.name.split('/').pop(),r.direction,r.company,r.reference,r.date,r.dueDate,r.currency,r.amountMinor/100,paid/100,balance/100,state]);
    }
    page=json.nextPageToken||'';
  }while(page);
  return {today,rows};
}
function sheet_(book,name){return book.getSheetByName(name)||book.insertSheet(name)}
function safeCell_(x){return typeof x==='string'&&/^\s*[=+\-@]/.test(x)?"'"+x:x}
function mirror_(s,snapshot){
  const book=SpreadsheetApp.openById(s.sheet),tab=sheet_(book,'Invoice Tracker');
  const data=[['ID','Direction','Company','Invoice','Invoice Date','Due Date','Currency','Amount','Paid','Balance','Status'],...snapshot.rows.map(r=>r.map(safeCell_))];
  const prior=tab.getLastRow();tab.getRange(1,1,data.length,data[0].length).setValues(data);
  if(prior>data.length)tab.getRange(data.length+1,1,prior-data.length,11).clearContent();
  tab.setFrozenRows(1);if(data.length>1)tab.getRange(2,8,data.length-1,3).setNumberFormat('#,##0.00');
  SpreadsheetApp.flush();
  return book;
}
function report_(snapshot){const due=snapshot.rows.filter(r=>['Due Soon','Due Today','Overdue'].includes(r[10])).sort((a,b)=>a[5].localeCompare(b[5]));return {count:due.length,body:['Wellora Invoice Tracker — '+snapshot.today,'','IN = supplier payment due; OUT = client collection due.','',...due.map(r=>[r[10],r[1],r[2],r[3],'Due '+r[5],r[6]+' '+r[9].toFixed(2)].join(' | '))].join('\n')}}
function syncAndPreview(){const s=trackerSettings_(),snapshot=invoiceSnapshot_(s);mirror_(s,snapshot);const report=report_(snapshot);console.log('Synchronized '+snapshot.rows.length+' records; '+report.count+' due reminders. No email sent.')}
function sendDailyReminder(){
 const lock=LockService.getScriptLock();if(!lock.tryLock(10000))throw Error('Another reminder is running');
 try{
  const s=trackerSettings_(),snapshot=invoiceSnapshot_(s),book=mirror_(s,snapshot),report=report_(snapshot);
  const log=sheet_(book,'Alert Log');if(!log.getLastRow())log.appendRow(['Date','Status','Count','Timestamp']);
  const dateKey='day:'+snapshot.today;
  const prior=log.getDataRange().getDisplayValues().some(r=>r[0]===dateKey&&['SENT','SENDING','UNCERTAIN'].includes(r[1]));
  if(prior||!report.count)return;
  if(MailApp.getRemainingDailyQuota()<s.recipients.length)throw Error('Email quota unavailable');
  const row=log.getLastRow()+1;log.getRange(row,1,1,4).setValues([[dateKey,'SENDING',report.count,new Date().toISOString()]]);SpreadsheetApp.flush();
  try{MailApp.sendEmail({to:s.recipients.join(','),subject:'Wellora invoice reminders — '+snapshot.today,body:report.body});log.getRange(row,2).setValue('SENT');}
  catch(e){log.getRange(row,2).setValue('UNCERTAIN');throw e}
 }finally{lock.releaseLock()}
}
function installDailyReminder(){trackerSettings_();if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='sendDailyReminder'))ScriptApp.newTrigger('sendDailyReminder').timeBased().everyDays(1).atHour(8).inTimezone('Asia/Kuala_Lumpur').create()}
