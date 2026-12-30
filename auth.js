import * as cloud from "./cloud.js?v=20261222-dirty";
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.4.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signInWithPopup, GoogleAuthProvider, signOut } from "https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js";
import { getFirestore, doc, getDocFromServer } from "https://www.gstatic.com/firebasejs/12.4.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDPIAoqy9mbWU-4M4kPK9mfSjtVSSA2gI8",
  authDomain: "docsystem-c29ec.firebaseapp.com",
  projectId: "docsystem-c29ec",
  storageBucket: "docsystem-c29ec.firebasestorage.app",
  messagingSenderId: "25451628479",
  appId: "1:25451628479:web:ec00096fc84d744c48c30a",
  measurementId: "G-0ZZ1KHP7MH"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const screen = document.getElementById("authGate");
const message = document.getElementById("authMessage");
const form = document.getElementById("authForm");
const submit = document.getElementById("authSubmit");
const loginEmail = document.getElementById("loginEmail");
const loginPassword = document.getElementById("loginPassword");
const account = document.getElementById("authAccount");
const logout = document.getElementById("authLogout");

const installButton = document.getElementById("installApp");
let installPrompt = null;
const installed = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
installButton.hidden = installed;
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;
  installButton.hidden = false;
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  installButton.hidden = true;
});
installButton.addEventListener("click", async () => {
  if (installPrompt) {
    const prompt = installPrompt;
    installPrompt = null;
    await prompt.prompt();
  } else {
    alert("Use your browser menu and choose Install app (Chrome/Edge) or Add to Home Screen (Safari).");
  }
});
// Keep the Firebase session and the active editor through temporary connection failures.
// Only verified account/access failures or an explicit sign-out end the session.
const googleButton=document.getElementById('authGoogleSignIn');
const switchAccount=document.createElement('button');
switchAccount.type='button';switchAccount.textContent='Sign out / switch account';switchAccount.hidden=true;
form.after(switchAccount);
const CHECK_INTERVAL=30000, RETRY_INTERVAL=10000;
let generation=0,busy=false,phase='initial',monitor=null,lastOnlineCheck=0,initialTimer=null;
let healthAttempt=null,restoreAttempt=null,sessionUid=null,lastOpenedUid=null,accountLabel='',connectionPending=false;
function controls(disabled){submit.disabled=disabled;if(googleButton)googleButton.disabled=disabled;}
function lock(text){document.documentElement.classList.remove('auth-ready');screen.hidden=false;account.hidden=true;message.textContent=text;}
function stopMonitor(){clearTimeout(monitor);monitor=null;}
function scheduleCheck(delay=CHECK_INTERVAL){
 stopMonitor();
 if(phase==='open'||phase==='restoring')monitor=setTimeout(()=>phase==='open'?checkOpenSession():restoreSession(),delay);
}
function withTimeout(promise,label,ms=12000){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+' timed out')),ms)})]).finally(()=>clearTimeout(timer));}
function accessError(text){const error=new Error(text);error.code='docsystem/access-denied';return error;}
function accessDenied(error){
 return ['docsystem/access-denied','permission-denied','firestore/permission-denied','auth/user-disabled','auth/user-token-expired','auth/invalid-user-token','auth/user-not-found'].includes(error?.code);
}
function resetLogin(text){
 ++generation;clearTimeout(initialTimer);stopMonitor();phase='idle';busy=false;
 sessionUid=null;accountLabel='';connectionPending=false;switchAccount.hidden=true;
 window.DocSystemRole=null;window.DocSystemCloud=null;window.DocSystemInvoiceAccess=false;document.getElementById("invoiceTrackerTab").hidden=true;window.DocSystemInvoiceClear?.();cloud.clearCloud();
 loginPassword.value='';controls(false);lock(text||'Sign in with your approved account.');
}
async function endSession(text){
 resetLogin(text);phase='signing-out';busy=true;controls(true);const attempt=generation;
 try{await signOut(auth);}catch(error){console.warn('DocSystem sign-out:',error);if(generation===attempt)message.textContent='Could not sign out. Please try again.';}
 finally{if(generation===attempt){const stillSignedIn=!!auth.currentUser;phase=stillSignedIn?'signout-failed':'idle';busy=stillSignedIn;controls(stillSignedIn);switchAccount.hidden=!stillSignedIn;}}
}
function sameSession(attempt,user){return generation===attempt&&auth.currentUser?.uid===user.uid;}
function current(attempt,user){return sameSession(attempt,user)&&navigator.onLine;}
function showConnection(pending){
 connectionPending=pending;
 if(phase!=='open')return;
 account.hidden=false;
 account.textContent=accountLabel+(pending?' · Reconnecting…':'');
 account.title=pending?'Cloud connection interrupted. Your session and editor are preserved; online operations require a server connection.':'';
 account.setAttribute('aria-live','polite');
}
async function profileFor(user){
 const snap=await withTimeout(getDocFromServer(doc(db,'users',user.uid)),'Firebase account verification');
 const profile=snap.exists()?snap.data():null;
 if(!profile)throw accessError('No Firestore user profile found for this account');
 if(profile.status!=='active')throw accessError('Firestore account status is not active');
 if(!['superadmin','manager','user','staff'].includes(profile.role))throw accessError('Firestore account role is not authorized');
 if((profile.email||'').toLowerCase()!==(user.email||'').toLowerCase())throw accessError('Firestore profile email does not match the signed-in account');
 return {...profile,role:profile.role==='staff'?'user':profile.role};
}
async function verify(user,attempt){
 if(!current(attempt,user))throw new Error('Waiting for live connection');
 lock('Verifying live online access...');
 const profile=await profileFor(user);
 if(!current(attempt,user))throw new Error('Authentication session changed during verification');
 lock('Loading live business settings...');
 // Invalidate a timed-out settings load before retrying, so late results cannot replace current settings.
 let loading=true;
 try{await withTimeout(cloud.startCloud(user,profile,()=>loading&&current(attempt,user)),'Business settings');}
 finally{loading=false;}
 if(!current(attempt,user))throw new Error('Authentication session changed during settings loading');
 window.DocSystemRole=profile.role;window.DocSystemCloud=cloud;
 window.DocSystemInvoiceAccess=profile.role==="superadmin"||profile.invoiceTrackerAccess===true;
 document.getElementById("invoiceTrackerTab").hidden=!window.DocSystemInvoiceAccess;
 const manager=['superadmin','manager'].includes(profile.role);
 document.querySelectorAll('#settingsNavTab, nav.tabs [data-tab="library"], [data-subpage="template"], #cloudMenuUsers').forEach(x=>x.hidden=!manager);
 phase='open';lastOpenedUid=user.uid;busy=false;controls(false);loginPassword.value='';switchAccount.hidden=true;
 screen.hidden=true;message.textContent='';accountLabel=(profile.email||user.email)+' · '+profile.role;
 document.documentElement.classList.add('auth-ready');lastOnlineCheck=Date.now();showConnection(false);
 scheduleCheck();
 cloud.refreshStartupLists().catch(console.error);
}
async function restoreSession(){
 if(phase!=='restoring'||restoreAttempt===generation)return;
 const user=auth.currentUser,attempt=generation;
 if(!user||user.uid!==sessionUid){resetLogin('Session ended. Please sign in again.');return;}
 if(!navigator.onLine){lock('Connection unavailable. Your sign-in is remembered; waiting to reconnect…');scheduleCheck(RETRY_INTERVAL);return;}
 restoreAttempt=attempt;
 try{await verify(user,attempt);}
 catch(error){
  if(!sameSession(attempt,user))return;
  if(accessDenied(error)){await endSession('Access ended: '+(error.message||error.code)+'. Please sign in again.');return;}
  console.warn('DocSystem session verification will retry:',error);
  lock('Unable to reach the live service. Your sign-in is remembered; retrying automatically…');
  scheduleCheck(RETRY_INTERVAL);
 }finally{if(restoreAttempt===attempt)restoreAttempt=null;}
}
function rememberSession(user){
 if(lastOpenedUid&&lastOpenedUid!==user.uid){lock('Account changed. Reloading…');++generation;stopMonitor();window.location.reload();return;}
 ++generation;sessionUid=user.uid;phase='restoring';busy=true;controls(true);
 loginPassword.value='';switchAccount.hidden=false;restoreSession();
}
async function checkOpenSession(){
 if(phase!=='open'||healthAttempt===generation)return;
 const attempt=generation,user=auth.currentUser;
 if(!user||user.uid!==sessionUid){resetLogin('Session ended. Please sign in again.');return;}
 if(!navigator.onLine){showConnection(true);scheduleCheck(RETRY_INTERVAL);return;}
 healthAttempt=attempt;
 try{
  const profile=await profileFor(user);
  if(!sameSession(attempt,user))return;
  if(profile.role!==window.DocSystemRole||(profile.role==='superadmin'||profile.invoiceTrackerAccess===true)!==window.DocSystemInvoiceAccess)throw accessError('Account permissions changed');
  if(!navigator.onLine){showConnection(true);scheduleCheck(RETRY_INTERVAL);return;}
  lastOnlineCheck=Date.now();showConnection(false);scheduleCheck();
 }catch(error){
  if(!sameSession(attempt,user))return;
  if(accessDenied(error)){await endSession('Access ended: '+(error.message||error.code)+'. Please sign in again.');return;}
  console.warn('DocSystem connection check will retry:',error);
  showConnection(true);scheduleCheck(RETRY_INTERVAL);
 }finally{if(healthAttempt===attempt)healthAttempt=null;}
}
async function login(action,label,ms){
 if(busy||phase==='open'||phase==='initial')return;
 if(!navigator.onLine){lock('Internet connection required. Please reconnect and sign in.');return;}
 const attempt=++generation;phase='manual';busy=true;controls(true);switchAccount.hidden=true;lock(label+'...');
 try{
  const credential=await withTimeout(action(),label,ms);
  if(generation!==attempt)return;
  rememberSession(credential.user);
 }catch(error){
  if(generation!==attempt)return;
  console.error('DocSystem sign-in failed:',error);
  if(auth.currentUser){rememberSession(auth.currentUser);return;}
  resetLogin('Sign-in failed: '+(error.code||error.message)+'. Please try again.');
 }
}
form.addEventListener('submit',event=>{event.preventDefault();login(()=>signInWithEmailAndPassword(auth,loginEmail.value.trim(),loginPassword.value),'Sign-in',20000);});
googleButton?.addEventListener('click',()=>{login(()=>{const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});return signInWithPopup(auth,provider);},'Google sign-in',60000);});
logout.addEventListener('click',()=>endSession('Signed out. Sign in with your approved account.'));
switchAccount.addEventListener('click',()=>endSession('Signed out. Sign in with your approved account.'));
lock(navigator.onLine?'Checking sign-in…':'Waiting for connection…');controls(true);
initialTimer=setTimeout(()=>{if(phase==='initial')lock('Still restoring your sign-in. Please wait…');},12000);
// Firebase Auth retains the browser session; never erase it because startup is slow.
onAuthStateChanged(auth,user=>{
 if(phase==='initial'){
  clearTimeout(initialTimer);
  if(!user){resetLogin('Sign in with your approved account.');return;}
  rememberSession(user);
 }else if(phase==='idle'&&user){rememberSession(user);}
 else if(phase==='signout-failed'&&!user){resetLogin('Signed out. Sign in with your approved account.');}
 else if((phase==='open'||phase==='restoring')&&!user){resetLogin('Session ended. Please sign in again.');}
 else if((phase==='open'||phase==='restoring')&&user.uid!==sessionUid){
  // A different account in another tab must not inherit the previous account's editor.
  lock('Account changed. Reloading…');++generation;stopMonitor();window.location.reload();
 }
});
window.addEventListener('offline',()=>{
 if(phase==='open'){showConnection(true);scheduleCheck(RETRY_INTERVAL);}
 else if(phase==='restoring'){lock('Connection unavailable. Your sign-in is remembered; waiting to reconnect…');scheduleCheck(RETRY_INTERVAL);}
});
window.addEventListener('online',()=>{
 if(phase==='open')checkOpenSession();
 else if(phase==='restoring')restoreSession();
 else if(phase==='idle')lock('Sign in with your approved account.');
});
function checkOnReturn(){
 if(document.hidden)return;
 if(phase==='open'&&(connectionPending||Date.now()-lastOnlineCheck>=CHECK_INTERVAL))checkOpenSession();
 else if(phase==='restoring')restoreSession();
}
window.addEventListener('focus',checkOnReturn);
document.addEventListener('visibilitychange',checkOnReturn);
