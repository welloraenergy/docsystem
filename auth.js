import * as cloud from "./cloud.js?v=20261208-login-recovery";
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
// Authentication is a single bounded attempt. No retry or reconnect loop on the login page.
const googleButton=document.getElementById('authGoogleSignIn');
let generation=0,busy=false,phase='initial',monitor=null,lastOnlineCheck=0,initialTimer=null;
function controls(disabled){submit.disabled=disabled;if(googleButton)googleButton.disabled=disabled;}
function lock(text){document.documentElement.classList.remove('auth-ready');screen.hidden=false;account.hidden=true;message.textContent=text;}
function stopMonitor(){clearInterval(monitor);monitor=null;}
function withTimeout(promise,label,ms=12000){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+' timed out')),ms)})]).finally(()=>clearTimeout(timer));}
function resetLogin(text){
 ++generation;clearTimeout(initialTimer);stopMonitor();phase='idle';busy=false;
 window.DocSystemRole=null;window.DocSystemCloud=null;cloud.clearCloud();
 loginPassword.value='';controls(false);lock(text||'Sign in with your approved account.');
}
async function endSession(text){
 resetLogin(text);phase='signing-out';busy=true;controls(true);const attempt=generation;
 try{await withTimeout(signOut(auth),'Session reset',8000);}catch(error){console.warn('DocSystem sign-out:',error);}
 finally{if(generation===attempt){phase='idle';busy=false;controls(false);}}
}
function current(attempt,user){return generation===attempt&&navigator.onLine&&auth.currentUser?.uid===user.uid;}
async function profileFor(user){
 const snap=await withTimeout(getDocFromServer(doc(db,'users',user.uid)),'Firebase account verification');
 const profile=snap.exists()?snap.data():null;
 if(!profile)throw new Error('No Firestore user profile found for this account');
 if(profile.status!=='active')throw new Error('Firestore account status is not active');
 if(!['superadmin','manager','user','staff'].includes(profile.role))throw new Error('Firestore account role is not authorized');
 if((profile.email||'').toLowerCase()!==(user.email||'').toLowerCase())throw new Error('Firestore profile email does not match the signed-in account');
 return {...profile,role:profile.role==='staff'?'user':profile.role};
}
async function verify(user,attempt){
 if(generation!==attempt)return;
 if(!navigator.onLine)throw new Error('Internet connection required.');
 lock('Verifying live online access...');
 const profile=await profileFor(user);
 if(!current(attempt,user))throw new Error('Authentication session changed during verification');
 lock('Loading live business settings...');
 await withTimeout(cloud.startCloud(user,profile,()=>current(attempt,user)),'Business settings');
 if(!current(attempt,user))throw new Error('Authentication session changed during settings loading');
 window.DocSystemRole=profile.role;window.DocSystemCloud=cloud;
 const manager=['superadmin','manager'].includes(profile.role);
 document.querySelectorAll('#settingsNavTab, nav.tabs [data-tab="library"], [data-subpage="template"], #cloudMenuUsers').forEach(x=>x.hidden=!manager);
 phase='open';busy=false;controls(false);loginPassword.value='';
 screen.hidden=true;message.textContent='';account.hidden=false;account.textContent=(profile.email||user.email)+' · '+profile.role;
 document.documentElement.classList.add('auth-ready');lastOnlineCheck=Date.now();
 stopMonitor();monitor=setInterval(checkOpenSession,15000);
 cloud.refreshStartupLists().catch(console.error);
}
let healthBusy=false;
async function checkOpenSession(){
 if(phase!=='open'||healthBusy)return;
 const attempt=generation,user=auth.currentUser;
 if(!user||!navigator.onLine){await endSession('Live connection lost. Please sign in again.');return;}
 healthBusy=true;
 try{const profile=await profileFor(user);if(current(attempt,user)&&profile.role!==window.DocSystemRole)throw new Error('Account permissions changed');if(current(attempt,user))lastOnlineCheck=Date.now();}
 catch(error){if(generation===attempt)await endSession('Live connection lost. Please sign in again.');}
 finally{healthBusy=false;}
}
async function login(action,label,ms){
 if(busy||phase==='open')return;
 if(!navigator.onLine){resetLogin('Internet connection required. Please reconnect and sign in.');return;}
 const attempt=++generation;phase='manual';busy=true;controls(true);lock(label+'...');
 try{
  const credential=await withTimeout(action(),label,ms);
  if(generation!==attempt)return;
  await verify(credential.user,attempt);
 }catch(error){
  if(generation!==attempt)return;
  console.error('DocSystem sign-in failed:',error);
  await endSession('Sign-in failed: '+(error.code||error.message)+'. Please try again.');
 }finally{if(generation===attempt&&phase!=='open'){busy=false;controls(false);}}
}
form.addEventListener('submit',event=>{event.preventDefault();login(()=>signInWithEmailAndPassword(auth,loginEmail.value.trim(),loginPassword.value),'Sign-in',20000);});
googleButton?.addEventListener('click',()=>{login(()=>{const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});return signInWithPopup(auth,provider);},'Google sign-in',60000);});
logout.addEventListener('click',()=>endSession('Signed out. Sign in with your approved account.'));
lock(navigator.onLine?'Checking sign-in...':'Internet connection required.');controls(true);
initialTimer=setTimeout(()=>{if(phase==='initial')endSession('Firebase authentication startup timed out. Please sign in manually.');},12000);
// Restore an existing session once on page load, never on reconnect or after failure.
onAuthStateChanged(auth,user=>{
 if(phase==='initial'){
  clearTimeout(initialTimer);
  if(!user){resetLogin('Sign in with your approved account.');return;}
  const attempt=++generation;phase='initial-check';busy=true;
  verify(user,attempt).catch(error=>{if(generation===attempt)endSession('Sign-in failed: '+(error.code||error.message)+'. Please try again.');});
 }else if(phase==='idle'&&user){signOut(auth).catch(console.warn);}
 else if(phase==='open'&&!user){resetLogin('Session ended. Please sign in again.');}
});
window.addEventListener('offline',()=>endSession('Internet connection lost. Reconnect and sign in manually.'));
window.addEventListener('focus',()=>{if(phase==='open'&&Date.now()-lastOnlineCheck>15000)checkOpenSession();});
