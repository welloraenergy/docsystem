// Shared Firestore-safe preset persistence. No browser-local document storage.
export function encodePreset(value,nested=false){
 if(value===undefined)return null;
 if(Array.isArray(value)){
  const entries=value.map(v=>encodePreset(v,true));
  return nested?{nestedArrayData:entries}:entries;
 }
 if(value&&typeof value==='object'){
  const result={};
  for(const [key,entry] of Object.entries(value)){
   if(entry!==undefined)result[key]=encodePreset(entry);
  }
  return result;
 }
 return value;
}
export function decodePreset(value){
 if(Array.isArray(value))return value.map(decodePreset);
 if(value&&typeof value==='object'){
  if(Object.keys(value).length===1&&Array.isArray(value.nestedArrayData))
   return value.nestedArrayData.map(decodePreset);
  return Object.fromEntries(Object.entries(value).map(([key,entry])=>[key,decodePreset(entry)]));
 }
 return value;
}
export function reportPresetSaved(number,id,date=''){
 currentTracker?.saved();
 if(window.parent!==window){
  window.parent.postMessage({type:'docsystem-preset-saved',number:String(number||''),id:String(id||''),date:String(date||''),isDraft:document.getElementById('documentDraft')?.checked===true},location.origin);
 }
}
export function reportPresetSaveError(error){
 const description=String(error?.code||error?.message||error||'Unknown Firebase error');
 if(window.parent!==window){
  window.parent.postMessage({type:'docsystem-preset-save-error',message:description},location.origin);
 }
}

/* Track the persisted document model, not the fact that a form is open.
   A ready/new document starts clean; successful writes establish a new baseline. */
let currentTracker=null;
export function installPresetChangeTracking(readState,readExtra=()=>null){
 let baselineState=null,baseline=null,write=null,revision=0;
 const draft=()=>document.getElementById('documentDraft')?.checked===true;
 const snapshot=(draftValue=draft())=>JSON.stringify([readState(),draftValue,readExtra()]);
 const markClean=()=>{baselineState=readState();baseline=snapshot();write=null};
 const ready=()=>{if(readState()!==baselineState||baseline===null)markClean()};
 const hasChanges=(draftValue=draft())=>!!readState()&&baseline!==null&&readState()===baselineState&&snapshot(draftValue)!==baseline;
 const startSave=(isDraft)=>{write={state:readState(),snapshot:snapshot(isDraft),revision}};
 const saved=()=>{
  if(write&&readState()===write.state&&revision!==write.revision&&snapshot()!==write.snapshot){
   // Retain edits made during the network write.
   baselineState=write.state;baseline=write.snapshot;write=null;
  }else markClean();
 };
 // These events do not make a document dirty by themselves. They only guard
 // against erasing changes that arrive while a save is awaiting Firebase.
 for(const event of ['input','change','click','pointerup'])document.addEventListener(event,()=>revision++,true);
 window.addEventListener('message',e=>{if(e.source===window.parent&&e.origin===location.origin&&e.data?.type==='docsystem-preset-command'&&e.data.action==='draft')revision++});
 window.hasUnsavedPresetChanges=hasChanges;
 return currentTracker={ready,markClean,hasChanges,startSave,saved};
}
