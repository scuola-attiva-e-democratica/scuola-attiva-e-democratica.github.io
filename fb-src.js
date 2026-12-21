// Votazioni, proposte e accesso con Google del sito Scuola Attiva e Democratica.
import {initializeApp} from 'firebase/app';
import {getAuth,GoogleAuthProvider,signInWithPopup,signInWithRedirect,getRedirectResult,onAuthStateChanged,signOut} from 'firebase/auth';
import {getMessaging,getToken,deleteToken,isSupported} from 'firebase/messaging';
import {getFirestore,collection,doc,getDoc,getDocs,setDoc,addDoc,updateDoc,deleteDoc,onSnapshot,query,orderBy,serverTimestamp,Timestamp} from 'firebase/firestore';

const app=initializeApp({apiKey:"AIzaSyDJuEvPhPR0AIyEWlVcUnq0c1UB1RbBPXw",authDomain:"scuola-attiva-e-democratica.firebaseapp.com",projectId:"scuola-attiva-e-democratica",storageBucket:"scuola-attiva-e-democratica.firebasestorage.app",messagingSenderId:"904652752037",appId:"1:904652752037:web:ce35a74c5e8f64b49ff94c"});
const auth=getAuth(app),db=getFirestore(app);
// Chiave pubblica per le notifiche (Firebase → Impostazioni progetto → Cloud Messaging → Certificati web push). Vuota = notifiche spente.
const VAPID='BCxPHk_ombJ5AnSkxgdTewZ9zb8jLKUcGDjXfCl-AKvkSQemIn8Omb1XOQt9DrJ0PUkjGV0HnZEGdm_aav63TG8';
// Proprietario: l'account dei rappresentanti. Non vota; sceglie chi gestisce il sito (config/admins).
const OWNER='rappresentanti.ficino@gmail.com';
const OWNMSG='Con l\'account dei rappresentanti non si vota e non si firma: per farlo entra con il tuo account personale.';
const CLS=[['1M','1ª media'],['2M','2ª media'],['3M','3ª media'],['1L','1ª liceo'],['2L','2ª liceo'],['3L','3ª liceo'],['4L','4ª liceo'],['5L','5ª liceo']];
const LBL=Object.fromEntries(CLS);
const ALL=CLS.map(c=>c[0]),LICEO=['1L','2L','3L','4L','5L'],MEDIE=['1M','2M','3M'];
// Quanti studenti ci sono in ogni classe: se lo inserite, la partecipazione si vede in percentuale.
const SIZE={'1M':19,'2M':24,'3M':13,'1L':12,'2L':7,'3L':8,'4L':10,'5L':22}; // liceo 59 (1ª: 7 cl + 5 sc); medie da confermare
const FIRME=30; // maggioranza dei 59 studenti del liceo (più della metà)
const MAXOPT=20;
const ST={firme:['Raccolta firme','st-open'],esame:['Al Consiglio d\'istituto','st-soon'],voto:['In votazione','st-open'],ok:['Approvata','st-done'],no:['Respinta','st-closed']};
const SAD=window.SAD||{};

const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const day=t=>t?t.toDate().toLocaleDateString('it-IT',{day:'numeric',month:'long'}):'adesso';
const when=t=>t.toDate().toLocaleString('it-IT',{weekday:'long',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'});
function left(t){const ms=t.toDate()-Date.now();if(ms<=0)return 'chiusa';const m=Math.round(ms/6e4),h=Math.round(ms/36e5),d=Math.round(ms/864e5);
  return m<60?(m<=1?'tra un minuto':`tra ${m} minuti`):h<36?(h===1?'tra un\'ora':`tra ${h} ore`):`tra ${d} giorni`}
const who=c=>c.length===8?'tutti, liceo e medie':(c.length===5&&LICEO.every(x=>c.includes(x))?'tutto il liceo':(c.length===3&&MEDIE.every(x=>c.includes(x))?'tutte le medie':c.map(x=>LBL[x]).join(', ')));
const sel=(p,v)=>p.max>1?(v.os||[]):(typeof v.o==='number'?[v.o]:[]);
function toast(m){const t=$('toast');t.textContent=m;t.hidden=false;clearTimeout(toast.h);toast.h=setTimeout(()=>t.hidden=true,4500)}
// Finestra di conferma con la grafica del sito, al posto di quella grigia del browser.
function ask(title,msg,ok='Conferma',danger=false){return new Promise(res=>{
  const d=document.createElement('dialog');d.className='ask';
  d.innerHTML=`<p class="h5"></p><p class="meta"></p><div class="askb"><button class="btn sm ghost" value="0">Annulla</button><button class="btn sm${danger?' red':''}" value="1"></button></div>`;
  d.querySelector('.h5').textContent=title;d.querySelector('.meta').textContent=msg;d.querySelector('[value="1"]').textContent=ok;
  let v=false;d.addEventListener('click',e=>{const b=e.target.closest('button');if(b){v=b.value==='1';d.close()}else if(e.target===d)d.close()});
  d.addEventListener('close',()=>{d.remove();res(v)});document.body.append(d);d.showModal();d.querySelector('[value="1"]').focus()})}
function fail(e){console.warn(e);toast(e&&e.code==='permission-denied'?'Operazione non permessa: forse hai già votato o la votazione è chiusa.':'Qualcosa non ha funzionato. Riprova tra poco.')}
const SHARE='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>';
async function share(title,text,url){
  if(navigator.share){try{await navigator.share({title,text,url});return}catch(e){if(e.name==='AbortError')return}}
  window.open('https://wa.me/?text='+encodeURIComponent(text+'\n'+url),'_blank','noopener')}
const link=(k,id,page)=>location.origin+location.pathname+`?${k}=${id}#${page}`;
// Clic su un link alla stessa pagina con ?p= o ?pr=: niente ricarica, si scorre all'elemento.
document.addEventListener('click',e=>{const a=e.target.closest('a[href*="?p="],a[href*="?pr="]');if(!a||e.ctrlKey||e.metaKey)return;const u=new URL(a.href);if(u.pathname!==location.pathname)return;e.preventDefault();history.pushState(null,'',u.search+u.hash);dispatchEvent(new HashChangeEvent('hashchange'));want.delete('p');want.delete('pr');u.searchParams.forEach((v,k)=>want.set(k,v));jumped=false;jump()});

let user=null,cls=null,ind=null,admin=false,owner=false,admins=[];
const IND={C:'classico',S:'scientifico'};
const full=()=>cls?LBL[cls]+(ind?' '+IND[ind]:''):'';
let polls=[],votes={},props=[],signs={};const subs={};
let pFilter='tutte',pSort='firme';
const want=new URLSearchParams(location.search);let jumped=false,authed=false;

/* ---------- accesso ---------- */
async function login(){
  const p=new GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});
  try{await signInWithPopup(auth,p)}catch(e){
    if(['auth/popup-blocked','auth/operation-not-supported-in-this-environment','auth/cancelled-popup-request'].includes(e.code))return signInWithRedirect(auth,p);
    if(e.code!=='auth/popup-closed-by-user')fail(e)}
}
getRedirectResult(auth).catch(()=>{});

onAuthStateChanged(auth,async u=>{
  user=u;cls=null;ind=null;owner=!!(u&&u.emailVerified&&(u.email||'').toLowerCase()===OWNER);admin=owner;admins=[];
  if(u){try{const a=await getDoc(doc(db,'config','admins'));admins=a.exists()?(a.data().emails||[]):[];if(!owner)admin=!!(u.emailVerified&&admins.includes((u.email||'').toLowerCase()))}catch(e){console.warn(e)}}
  if(u&&owner)deleteDoc(doc(db,'users',u.uid)).catch(()=>{});
  if(u&&!owner){try{const s=await getDoc(doc(db,'users',u.uid));cls=s.exists()?s.data().cls:null;ind=s.exists()?(s.data().ind||null):null}catch(e){console.warn(e)}
    if(!cls)openCls();else if(LICEO.includes(cls)&&!ind)openInd()}
  authed=true;acct();all();$('adminBox').hidden=!admin;if(admin){stats();dispAdm()}adminsUI();helpMe();
});
/* ---------- dispense: chi si offre e segnalazioni ---------- */
const HMAT=c=>{const y=+c[0],l=['Italiano','Latino'];if(ind!=='S')l.push('Greco');l.push(...(y<=2?['Geostoria']:['Storia','Filosofia']),'Matematica','Fisica','Scienze','Inglese',"Storia dell'arte",'Potenziamento');return l};
let helpDoc=null;
async function helpMe(){const p=$('helpMe');if(!p)return;helpDoc=null;p.textContent='';
  if(!user||owner)return;try{const d=await getDoc(doc(db,'helpers',user.uid));if(d.exists()){helpDoc=d.data();p.innerHTML=`Ti sei offerto per: <b>${esc(helpDoc.mat.join(', '))}</b>. Ti scriviamo noi.`;$('helpBtn').textContent='Modifica'}else $('helpBtn').textContent='Mi offro'}catch(e){console.warn(e)}}
async function needMe(){if(!user){toast('Accedi con Google: ci vuole un tocco.');await login();return false}
  if(owner){toast('Con l\'account dei rappresentanti non si può: entra con il tuo account personale.');return false}if(!cls){openCls();return false}if(LICEO.includes(cls)&&!ind){openInd();return false}return true}
$('helpBtn').onclick=async()=>{if(!await needMe())return;if(!LICEO.includes(cls))return toast('Per ora le dispense sono per il liceo.');
  const had=new Set(helpDoc?helpDoc.mat:[]);$('helpMat').innerHTML=HMAT(cls).map(m=>`<label><input type="checkbox" value="${esc(m)}"${had.has(m)?' checked':''}> ${esc(m)}</label>`).join('');
  $('helpOff').hidden=!helpDoc;$('helpDlg').showModal()};
$('helpDlg').addEventListener('close',async()=>{if($('helpDlg').returnValue!=='ok')return;
  const mat=[...$('helpMat').querySelectorAll('input:checked')].map(i=>i.value);if(!mat.length)return toast('Scegli almeno una materia.');
  const d={cls,mat,email:user.email,at:serverTimestamp()};if(ind)d.ind=ind;
  try{await setDoc(doc(db,'helpers',user.uid),d);toast('Grazie! I rappresentanti ti scrivono per darti accesso alla cartella.');helpMe()}catch(e){fail(e)}});
$('helpOff').onclick=async()=>{$('helpDlg').close();if(!await ask('Ritiri la tua disponibilità?','Puoi sempre offrirti di nuovo.','Ritira',true))return;
  try{await deleteDoc(doc(db,'helpers',user.uid));toast('Fatto.');helpMe()}catch(e){fail(e)}};
$('repBtn').onclick=async()=>{if(!await needMe())return;const D=window.SAD_DISP&&window.SAD_DISP();const fs=D?D.files:[];
  if(!fs.length)return toast('Le dispense non si sono ancora caricate: riprova tra un attimo.');
  const seen=new Set();$('repFile').innerHTML='<option value="">Scegli…</option>'+fs.filter(f=>{if(seen.has(D.mat(f)+f.n))return false;seen.add(D.mat(f)+f.n);return true})
    .map(f=>`<option value="${esc(D.mat(f)+'|'+f.n)}">${esc(D.mat(f)+' · '+D.title(f.n))}</option>`).join('');
  $('repTxt').value='';$('repDlg').dataset.p=D.cls+' · '+D.ind;$('repDlg').showModal()};
$('repDlg').addEventListener('close',async()=>{if($('repDlg').returnValue!=='ok')return;const v=$('repFile').value,t=$('repTxt').value.trim();
  if(!v||t.length<3)return toast('Scegli la dispensa e scrivi cosa non va.');const[m,n]=v.split('|');
  try{await addDoc(collection(db,'reports'),{f:n.slice(0,200),p:($('repDlg').dataset.p+' · '+m).slice(0,120),t:t.slice(0,600),uid:user.uid,at:serverTimestamp()});toast('Grazie, lo correggiamo.')}catch(e){fail(e)}});
async function dispAdm(){const box=$('dispAdm');if(!box)return;box.innerHTML='<p class="meta">Carico le dispense…</p>';
  try{const[h,r]=await Promise.all([getDocs(collection(db,'helpers')),getDocs(query(collection(db,'reports'),orderBy('at','desc')))]);
    const by={};h.docs.forEach(d=>{const x=d.data(),k=LBL[x.cls]+(x.ind?' '+IND[x.ind]:'');(by[k]=by[k]||[]).push(x)});
    const ks=Object.keys(by).sort();
    box.innerHTML=`<p class="h5">Dispense: chi si offre per caricare gli appunti</p>
      <p class="meta" style="margin:6px 0 14px">Condividi con loro la cartella «Carica qui le foto degli appunti» della loro classe (dal Drive «Appunti Ficino»). Se è una classe nuova, prima va creata la sua cartella.</p>
      ${ks.length?ks.map(k=>`<p style="margin-top:12px"><b>${esc(k)}</b> · ${by[k].length}</p><ul class="adl">${by[k].map(x=>`<li><span>${esc(x.email)}<br><small class="meta">${esc(x.mat.join(', '))}</small></span></li>`).join('')}</ul>`).join('')
        +`<button class="btn sm ghost" type="button" id="hCopy" style="margin-top:12px">Copia tutte le email</button>`:'<p class="meta">Ancora nessuno.</p>'}
      <p class="h5" style="margin-top:28px">Segnalazioni di errori</p>
      ${r.docs.length?`<ul class="adl">${r.docs.map(d=>{const x=d.data();return`<li><span><b>${esc(x.f)}</b><br><small class="meta">${esc(x.p)}${x.at?' · '+x.at.toDate().toLocaleDateString('it-IT'):''}</small><br>${esc(x.t)}</span><button class="btn sm ghost" type="button" data-rdel="${d.id}">Risolta</button></li>`}).join('')}</ul>`:'<p class="meta" style="margin-top:6px">Nessuna segnalazione.</p>'}`;
    const hc=$('hCopy');if(hc)hc.onclick=()=>navigator.clipboard.writeText(h.docs.map(d=>d.data().email).join(', ')).then(()=>toast('Email copiate.'),()=>toast('Non riesco a copiare.'));
    box.querySelectorAll('[data-rdel]').forEach(b=>b.onclick=async()=>{try{await deleteDoc(doc(db,'reports',b.dataset.rdel));dispAdm()}catch(e){fail(e)}});
  }catch(e){console.warn(e);box.innerHTML='<p class="meta">Le dispense nel pannello compaiono quando sono pubblicate le regole nuove del database.</p>'}}
const G='<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M45 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.8-2.1 5.1-4.4 6.7v5.5h7.1c4.2-3.8 6.5-9.5 6.5-16.2z"/><path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-7.1-5.5c-2 1.3-4.5 2.1-7.4 2.1-5.7 0-10.5-3.8-12.2-9H4.5v5.7C8.1 41.1 15.5 46 24 46z"/><path fill="#FBBC05" d="M11.8 28.3c-.4-1.3-.7-2.8-.7-4.3s.3-3 .7-4.3V14H4.5C3 17 2 20.4 2 24s1 7 2.5 10z"/><path fill="#EA4335" d="M24 10.7c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 4.2 29.9 2 24 2 15.5 2 8.1 6.9 4.5 14l7.3 5.7c1.7-5.2 6.5-9 12.2-9z"/></svg>';
function acct(){setup();try{if(localStorage.getItem('sadCls')!==(cls||'')||localStorage.getItem('sadInd')!==(ind||'')){localStorage.setItem('sadCls',cls||'');localStorage.setItem('sadInd',ind||'');window.dispatchEvent(new Event('sad:me'))}}catch(_){}
  const b=$('lBtn').querySelector('span');
  if(!user){b.textContent='Accedi';$('acct').innerHTML=`<p class="h5">Accedi con Google</p><p class="meta" style="margin-top:8px">Serve per votare e firmare le proposte, una volta a testa. Basta il tuo account Google personale: sul sito non compaiono né il tuo nome né la tua email.</p><button class="gbtn on" data-login>${G}Accedi con Google</button>`;return}
  b.textContent=(user.displayName||'Account').split(' ')[0];
  $('acct').innerHTML=`<p class="h5">Ciao ${esc((user.displayName||'').split(' ')[0])}!</p><p class="meta" style="margin-top:8px">${owner?'Questo è l\'account dei rappresentanti: serve a gestire il sito e a scegliere chi lo gestisce. Per votare e firmare entra con il tuo account personale.':cls?`Classe: <b>${full()}</b>. Per correggerla scrivi ai rappresentanti.`:`<button class="lnk" data-pickcls>Scegli la tua classe</button> per poter votare e firmare.`}</p>${admin?'<a class="btn sm v" href="#votazioni" data-gopanel style="margin-top:12px">Apri il pannello dei rappresentanti</a>':''}<button class="gbtn on" id="logout">Esci</button>`;
  $('logout').onclick=()=>signOut(auth);
}

/* ---------- classe ---------- */
let pick=null,pickI=null,indOnly=false;
const CLSMETA='Serve per votare solo dove devi. <b>Si sceglie una volta sola</b>: se sbagli, scrivi ai rappresentanti.';
const dlgT=(t,m)=>{const h=document.querySelector('#clsDlg .h5'),p=document.querySelector('#clsDlg > p.meta');if(h)h.textContent=t;if(p)p.innerHTML=m||CLSMETA;$('indQ').hidden=!!m};
function goBtn(){const c=indOnly?cls:pick,need=LICEO.includes(c),ok=!!c&&(!need||!!pickI);$('clsGo').disabled=!ok;
  $('clsGo').textContent=ok?'Confermo: '+LBL[c]+(need?' '+IND[pickI]:''):'Conferma'}
function openCls(){if(owner)return toast(OWNMSG);const d=$('clsDlg');pick=null;pickI=null;indOnly=false;dlgT('In che classe sei?');
  $('clsGrid').hidden=false;$('indBox').hidden=true;[...$('indGrid').children].forEach(x=>x.classList.remove('sel'));
  $('clsGrid').innerHTML=CLS.map(([k,l])=>`<button type="button" class="chip" data-c="${k}">${l}</button>`).join('');goBtn();
  if(!d.open)d.showModal()}
// Chi si era iscritto prima dell'indirizzo: una sola domanda, classico o scientifico.
function openInd(){if(owner||!cls||ind||!LICEO.includes(cls))return;const d=$('clsDlg');pickI=null;indOnly=true;dlgT(LBL[cls]+': classico o scientifico?','Una sola domanda in più, poi non te la chiediamo più. Votazioni e firme restano come sono.');
  $('clsGrid').hidden=true;$('indBox').hidden=false;[...$('indGrid').children].forEach(x=>x.classList.remove('sel'));goBtn();
  if(!d.open)d.showModal()}
$('clsGrid').onclick=e=>{const b=e.target.closest('[data-c]');if(!b)return;pick=b.dataset.c;[...$('clsGrid').children].forEach(x=>x.classList.toggle('sel',x===b));
  $('indBox').hidden=!LICEO.includes(pick);if(!LICEO.includes(pick)){pickI=null;[...$('indGrid').children].forEach(x=>x.classList.remove('sel'))}goBtn()};
$('indGrid').onclick=e=>{const b=e.target.closest('[data-i]');if(!b)return;pickI=b.dataset.i;[...$('indGrid').children].forEach(x=>x.classList.toggle('sel',x===b));goBtn()};
$('clsLater').onclick=()=>$('clsDlg').close();
// Notifiche: "Avvisami quando si vota". Il token resta anonimo: serve solo a mandare l'avviso a questo telefono.
const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true,ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
let notifOK=false;
async function notifInit(){notifOK=!!VAPID&&'Notification' in window&&'serviceWorker' in navigator&&location.protocol==='https:'&&await isSupported().catch(()=>false);
  if(notifOK&&Notification.permission==='granted'&&localStorage.getItem('notif'))saveToken(true);notifUI()}
async function saveToken(quiet){try{const reg=await navigator.serviceWorker.ready;const t=await getToken(getMessaging(app),{vapidKey:VAPID,serviceWorkerRegistration:reg});
  if(t){await setDoc(doc(db,'tokens',t),{at:serverTimestamp(),cls:cls||null});localStorage.setItem('notif','1')}return !!t}catch(e){if(!quiet)fail(e);return false}}
async function notifOn(){if(!notifOK){if(ios&&!standalone)return toast('Su iPhone le notifiche funzionano dall\'app: prima installala (Condividi → Aggiungi alla schermata Home).');return toast('Questo browser non supporta le notifiche. Prova con Chrome.')}
  const p=await Notification.requestPermission();if(p!=='granted'){notifUI();return toast('Notifiche non attivate. Puoi cambiarle dalle impostazioni del browser.')}
  if(await saveToken())toast('Fatto! Ti avvisiamo quando si apre una votazione.');notifUI()}
function notifUI(){setup();const box=$('notifBox');if(!box)return;const on=notifOK&&Notification.permission==='granted'&&localStorage.getItem('notif'),blocked=notifOK&&Notification.permission==='denied';
  const show=!!VAPID&&(notifOK||(ios&&!standalone));box.hidden=!show;if(!show)return;
  box.innerHTML=on?`<span class="nb on"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/></svg></span><p><b>Notifiche attive</b>Ti avvisiamo quando si apre una votazione.</p><button class="lnk" data-notifoff>Disattiva</button>`
   :blocked?`<span class="nb off"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/></svg></span><p><b>Notifiche bloccate</b>Per riattivarle: lucchetto accanto all'indirizzo → Notifiche → Consenti.</p>`
   :`<span class="nb"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/></svg></span><p><b>Non perderti le votazioni</b>Ti mandiamo un avviso quando se ne apre una, niente altro.</p><button class="btn sm" data-notif>Avvisami</button>`}
document.addEventListener('click',e=>{if(e.target.closest('[data-notif]'))notifOn();if(e.target.closest('[data-notifoff]'))notifOff()});
async function notifOff(){if(!await ask('Disattivare le notifiche?','Non riceverai più gli avvisi delle votazioni su questo telefono. Puoi riattivarle quando vuoi.','Disattiva'))return;
  try{await deleteToken(getMessaging(app))}catch(e){}localStorage.removeItem('notif');notifUI();toast('Notifiche disattivate.')}
notifInit();

/* ---------- pronto in un minuto: i passi che mancano, uno alla volta ---------- */
function notifState(){const supported=!!VAPID&&(notifOK||(ios&&!standalone));const on=notifOK&&'Notification' in window&&Notification.permission==='granted'&&!!localStorage.getItem('notif');return{supported,on}}
function setup(){const box=$('setup');if(!box||!authed)return;ping();if(owner){box.hidden=true;return}
  const n=notifState(),steps=[
    {done:!!user,t:'Accedi con Google',d:'Serve per votare e firmare, una volta a testa.',b:'Accedi',a:'data-login'},
    {done:!!cls,t:'Scegli la tua classe',d:'Così vedi le votazioni che ti riguardano.',b:'Scegli',a:'data-pickcls'},
    ...(n.supported?[{done:n.on,t:'Attiva le notifiche',d:'Un avviso solo quando si apre una votazione.',b:'Attiva',a:'data-notif'}]:[]),
    ...(SAD.mobile?[{done:standalone,t:"Installa l'app",d:'La apri con un tocco dalla schermata Home.',b:'Installa',a:'data-install'}]:[])];
  const k=steps.filter(x=>x.done).length,next=steps.findIndex(x=>!x.done),no=+localStorage.getItem('setupNo')||0;
  if(next<0||Date.now()-no<12096e5){box.hidden=true;return}
  box.hidden=false;
  box.innerHTML=`<div class="sh"><p><b>Pronto in un minuto</b><span>${k} di ${steps.length} fatti</span></p><button class="x" data-setupno aria-label="Nascondi">×</button></div>
  <ol>${steps.map((x,i)=>`<li class="${x.done?'ok':i===next?'now':''}"><i>${x.done?'✓':i+1}</i><p><b>${x.t}</b>${i===next?`<span>${x.d}</span>`:''}</p>${i===next?`<button class="btn sm" ${x.a}>${x.b}</button>`:''}</li>`).join('')}</ol>`}
document.addEventListener('click',e=>{if(e.target.closest('[data-install]'))SAD.install&&SAD.install();
  if(e.target.closest('[data-setupno]')){localStorage.setItem('setupNo',Date.now());$('setup').hidden=true}});
addEventListener('appinstalled',()=>setTimeout(setup,500));

/* ---------- statistiche anonime: un documento per telefono o computer, senza nomi né email ---------- */
function ping(){if(owner)return;try{let id=localStorage.getItem('dev');if(!id){id=(crypto.randomUUID?crypto.randomUUID():Math.random().toString(36).slice(2)+Date.now().toString(36));localStorage.setItem('dev',id)}
  const d={app:standalone,notif:notifState().on,in:!!user,cls:cls||null},k=JSON.stringify(d);
  if(k===localStorage.getItem('devK')&&Date.now()-(+localStorage.getItem('devT')||0)<6048e5)return;
  setDoc(doc(db,'devices',id),{...d,at:serverTimestamp()}).then(()=>{localStorage.setItem('devK',k);localStorage.setItem('devT',Date.now())}).catch(()=>{})}catch(e){}}

/* ---------- pannello: chi gestisce il sito (lo cambia solo l'account dei rappresentanti) ---------- */
function adminsUI(){const box=$('admins');if(!box)return;box.hidden=!owner;if(!owner)return;
  box.innerHTML=`<p class="h5">Chi gestisce il sito</p><p class="meta" style="margin-top:6px">Aggiungi l'email Google <b>personale</b> di ogni rappresentante: con quella vota come tutti e in più vede questo pannello. Solo questo account può cambiare l'elenco.</p>
  <ul class="adl">${admins.length?admins.map(m=>`<li><span>${esc(m)}</span><button class="lnk" data-unadm="${esc(m)}">Togli</button></li>`).join(''):'<li class="meta">Per ora il sito lo gestisce solo l\'account dei rappresentanti. Aggiungi qui sotto le vostre email.</li>'}</ul>
  <form id="admForm" class="adf"><input type="email" name="m" required placeholder="nome.cognome@gmail.com" aria-label="Email da autorizzare"><button class="btn sm">Aggiungi</button></form>`}
async function saveAdmins(list){try{await setDoc(doc(db,'config','admins'),{emails:list});admins=list;adminsUI();return true}catch(e){fail(e);return false}}
document.addEventListener('submit',async e=>{if(e.target.id!=='admForm')return;e.preventDefault();const m=e.target.m.value.trim().toLowerCase();
  if(m===OWNER||admins.includes(m))return toast('Questa email è già tra chi gestisce il sito.');
  if(await saveAdmins([...admins,m]))toast('Fatto! Ora '+m+' vede il pannello.')});
document.addEventListener('click',async e=>{const b=e.target.closest('[data-unadm]');if(!b)return;const m=b.dataset.unadm;
  if(await ask('Togliere '+m+'?','Non vedrà più il pannello di gestione. Potrà comunque votare e firmare come tutti.','Togli',true))saveAdmins(admins.filter(x=>x!==m))});

/* ---------- pannello: quanti si sono iscritti, classe per classe ---------- */
async function stats(){const box=$('stats');if(!box)return;box.innerHTML='<p class="meta">Conto gli iscritti…</p>';
  try{const [s,dv]=await Promise.all([getDocs(collection(db,'users')),getDocs(collection(db,'devices')).catch(()=>null)]);const n={},ni={};s.forEach(d=>{const x=d.data(),c=x.cls;n[c]=(n[c]||0)+1;if(x.ind){ni[c+x.ind]=(ni[c+x.ind]||0)+1}});
    const tot=s.size,sz=ALL.every(c=>SIZE[c])?Object.values(SIZE).reduce((a,b)=>a+b,0):0;let dev={t:0,in:0,app:0,notif:0};
    if(dv)dv.forEach(d=>{const x=d.data();dev.t++;if(x.in)dev.in++;if(x.app)dev.app++;if(x.notif)dev.notif++});
    box.innerHTML=`<div class="sh"><p class="h5">Iscritti: ${tot}${sz?` su ${sz} (${Math.round(tot*100/sz)}%)`:''}</p><button class="btn sm ghost" data-stats>Aggiorna</button></div>
    ${dv?`<div class="tiles"><div><b>${dev.t}</b><span>hanno aperto il sito</span></div><div><b>${dev.in}</b><span>hanno fatto l'accesso con Google</span></div><div><b>${dev.app}</b><span>hanno installato l'app</span></div><div><b>${dev.notif}</b><span>hanno attivato le notifiche</span></div></div>`:''}
    <ul class="stl">${CLS.map(([c,l])=>{const k=n[c]||0,z=SIZE[c],pc=z?Math.min(100,Math.round(k*100/z)):null;
      return `<li><span>${l}${LICEO.includes(c)&&(ni[c+'C']||ni[c+'S'])?`<small class="ind">cl. ${ni[c+'C']||0} · sc. ${ni[c+'S']||0}</small>`:''}</span><span class="pb"><i style="width:${pc??Math.min(100,k*4)}%"></i></span><b>${k}${z?` su ${z}`:''}</b></li>`}).join('')}</ul>
    <p class="meta" style="margin-top:12px">${sz?'Chi manca all\'appello: chiedete ai rappresentanti di classe di girare di nuovo il link.':'Accanto alle classi di cui sappiamo il numero c\'è «su quanti». Il totale in percentuale compare quando ci sono tutte.'} <b>Iscritti</b>: ogni persona conta una volta sola (account Google con la classe scelta). I quattro riquadri invece contano telefoni e computer: chi usa tutti e due conta due volte, quindi sono numeri indicativi.</p>`}
  catch(e){box.innerHTML='<p class="meta">Non riesco a contare gli iscritti adesso. Riprova tra poco.</p>';console.warn(e)}}
document.addEventListener('click',e=>{if(e.target.closest('[data-stats]'))stats()});
document.addEventListener('click',e=>{if(!e.target.closest('[data-gopanel]'))return;e.preventDefault();
  const lp=$('lPanel');if(lp)lp.hidden=true;$('lBtn').setAttribute('aria-expanded','false');
  if(location.hash!=='#votazioni')location.hash='#votazioni';setTimeout(()=>$('adminBox').scrollIntoView({behavior:'smooth'}),350)});
$('clsGo').onclick=async()=>{if(!user)return;
  if(indOnly){if(!pickI)return;$('clsGo').disabled=true;try{await updateDoc(doc(db,'users',user.uid),{ind:pickI});ind=pickI;$('clsDlg').close();toast('Fatto, grazie!');acct()}catch(e){$('clsDlg').close();if(e.code!=='permission-denied')fail(e)}return}
  if(!pick)return;$('clsGo').disabled=true;
  try{const d={cls:pick,at:serverTimestamp()};if(LICEO.includes(pick)&&pickI)d.ind=pickI;
    // Se le regole del database non conoscono ancora l'indirizzo, si salva almeno la classe: nessuno resta bloccato.
    try{await setDoc(doc(db,'users',user.uid),d)}catch(er){if(!d.ind||er.code!=='permission-denied')throw er;delete d.ind;await setDoc(doc(db,'users',user.uid),d)}cls=pick;ind=d.ind||null;$('clsDlg').close();setup();toast('Fatto! Ora puoi votare e firmare.');acct();all();if(localStorage.getItem('notif')&&notifOK&&Notification.permission==='granted')saveToken(true)}catch(e){fail(e);$('clsGo').disabled=false}};

/* ---------- dati in tempo reale ---------- */
onSnapshot(query(collection(db,'polls'),orderBy('created','desc')),s=>{
  polls=s.docs.map(d=>({id:d.id,...d.data()}));
  polls.forEach(p=>{if(!subs['p'+p.id])subs['p'+p.id]=onSnapshot(collection(db,'polls',p.id,'votes'),v=>{votes[p.id]=v.docs.map(d=>({id:d.id,...d.data()}));all()},e=>console.warn(e))});
  all()},e=>{console.warn(e);$('polls').innerHTML='<p class="meta center">Le votazioni online non si sono caricate. Controlla la connessione e ricarica la pagina.</p>'});
onSnapshot(query(collection(db,'proposals'),orderBy('at','desc')),s=>{
  props=s.docs.map(d=>({id:d.id,...d.data()}));
  props.forEach(p=>{if(!subs['s'+p.id])subs['s'+p.id]=onSnapshot(collection(db,'proposals',p.id,'signs'),v=>{signs[p.id]=v.docs.map(d=>({id:d.id,...d.data()}));all()},e=>console.warn(e))});
  all()},e=>{console.warn(e);$('props').innerHTML='<p class="meta center">Le proposte non si sono caricate. Controlla la connessione e ricarica la pagina.</p>'});
setInterval(()=>{renderPolls();live()},60000);
function all(){renderPolls();renderProps();live();jump()}

const isOpen=p=>p.open&&p.closes&&p.closes.toDate()>new Date();
const myVote=p=>user&&(votes[p.id]||[]).find(v=>v.id===user.uid);
const canVote=p=>isOpen(p)&&!myVote(p)&&(!cls||p.classes.includes(cls));

/* ---------- avviso in alto, pallino nel menu, pulsante in home ---------- */
function live(){
  const open=polls.filter(isOpen),todo=open.filter(canVote),bar=$('liveBar'),cta=$('heroCta'),dot=document.querySelector('#nav a[href="#votazioni"]');
  dot&&dot.classList.toggle('live',todo.length>0);
  if(todo.length){const p=todo[0];
    bar.href=link('p',p.id,'votazioni');
    bar.innerHTML=`<span class="pulse" aria-hidden="true"></span><span>${todo.length>1?`<b>${todo.length} votazioni aperte</b>, la prima chiude ${left(p.closes)}`:`<b>Si vota:</b> ${esc(p.t)} · chiude ${left(p.closes)}`}</span><span class="go">Vota ora →</span>`;
    bar.hidden=false;cta.textContent='Vota ora';cta.href=link('p',p.id,'votazioni');
  }else{bar.hidden=true;cta.textContent='Scrivi una proposta';cta.href='#proposte'}
  // Etichette sui riquadri della home: cosa c'è da fare adesso.
  const fv=$('fVot'),fp=$('fProp'),nf=props.filter(p=>p.st==='firme').length;
  if(fv){fv.hidden=!open.length;fv.innerHTML=`<span class="pulse" aria-hidden="true"></span>${open.length===1?'Si vota ora':open.length+' votazioni aperte'}`}
  if(fp){fp.hidden=!nf;fp.className='flag calm';fp.textContent=nf===1?'1 proposta da firmare':nf+' proposte da firmare'}
}

/* ---------- votazioni ---------- */
// Le barre si riempiono solo la prima volta che compaiono, non a ogni voto in arrivo.
const grown=new Set();
function bars(p,vs){const g=grown.has(p.id)?'':' class="grow"';grown.add(p.id);const n=p.options.map((_,i)=>vs.filter(v=>sel(p,v).includes(i)).length),tot=vs.length,mx=Math.max(...n);
  const order=p.options.map((o,i)=>i);if(!isOpen(p))order.sort((a,b)=>n[b]-n[a]);
  return `<ul class="bars">${order.map(i=>{const pc=tot?Math.round(n[i]*100/tot):0;return `<li class="${n[i]===mx&&tot?'top':''}"><span class="bl"><b>${esc(p.options[i])}</b><span>${n[i]} · ${pc}%</span></span><span class="bt"><i${g} style="width:${pc}%"></i></span></li>`}).join('')}</ul><p class="meta">${tot} ${tot===1?'persona ha':'persone hanno'} votato${p.max>1?`, ognuna fino a ${p.max} scelte`:''}.</p>`}
// Partecipazione per classe: solo quanti hanno votato, mai cosa.
function part(p,vs){if(!vs.length)return'';const n={};vs.forEach(v=>n[v.cls]=(n[v.cls]||0)+1);
  const rows=p.classes.map(c=>{const k=n[c]||0,sz=SIZE[c];return{c,k,pc:sz?Math.min(100,Math.round(k*100/sz)):null}}).sort((a,b)=>(b.pc??b.k)-(a.pc??a.k));
  const mx=Math.max(1,...rows.map(r=>r.pc??r.k)),top=rows[0]&&rows[0].k?rows[0].c:null;
  return `<details class="part"><summary>Partecipazione per classe${top?` · più attiva: <b>${LBL[top]}</b>`:''}</summary><ul>${rows.map(r=>`<li><span>${LBL[r.c]}</span><span class="pb"><i style="width:${(r.pc??r.k)*100/mx}%"></i></span><b>${r.pc!=null?r.pc+'%':r.k}</b></li>`).join('')}</ul><p class="meta">${Object.keys(SIZE).length?'Percentuale di chi ha votato in ogni classe.':'Quanti hanno votato in ogni classe.'} Nessuno vede cosa ha votato la singola classe.</p></details>`}
// Immagine dei risultati, formato storia di Instagram.
async function story(p){const vs=votes[p.id]||[],tot=vs.length,n=p.options.map((_,i)=>vs.filter(v=>sel(p,v).includes(i)).length);
  const order=p.options.map((_,i)=>i).sort((a,b)=>n[b]-n[a]).slice(0,8);
  const W=1080,H=1920,c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');
  await document.fonts.ready;
  const g=x.createLinearGradient(0,0,W,H);g.addColorStop(0,'#0b1a4a');g.addColorStop(.55,'#0066CC');g.addColorStop(1,'#7B68EE');x.fillStyle=g;x.fillRect(0,0,W,H);
  try{const im=new Image();im.src='logo-sito.svg';await im.decode();x.drawImage(im,90,110,120,120)}catch(e){}
  x.fillStyle='#fff';x.font='700 40px Montserrat,sans-serif';x.fillText('Scuola Attiva',236,160);x.fillText('e Democratica',236,208);
  const wrap=(t,f,y,lh,max=900,lines=4)=>{x.font=f;const w=t.split(' ');let l='',k=0;for(const word of w){const tt=l?l+' '+word:word;if(x.measureText(tt).width>max&&l){x.fillText(l,90,y);y+=lh;l=word;if(++k>=lines-1){l+='…';break}}else l=tt}x.fillText(l,90,y);return y+lh};
  x.font='700 34px "Open Sans",sans-serif';x.fillStyle='rgba(255,255,255,.75)';x.fillText(isOpen(p)?'RISULTATI PARZIALI':'RISULTATI',90,380);
  x.fillStyle='#fff';let y=wrap(p.t,'800 68px Montserrat,sans-serif',470,82);y+=40;
  order.forEach((i,r)=>{const pc=tot?Math.round(n[i]*100/tot):0;x.fillStyle='#fff';x.font=(r?'600':'800')+' 40px "Open Sans",sans-serif';
    let lab=p.options[i];while(x.measureText(lab).width>700&&lab.length>4)lab=lab.slice(0,-2);if(lab!==p.options[i])lab+='…';
    x.fillText(lab,90,y);x.textAlign='right';x.fillText(pc+'%',990,y);x.textAlign='left';
    x.fillStyle='rgba(255,255,255,.22)';x.beginPath();x.roundRect(90,y+22,900,26,13);x.fill();
    if(pc){x.fillStyle=r?'rgba(255,255,255,.75)':'#fff';x.beginPath();x.roundRect(90,y+22,Math.max(26,900*pc/100),26,13);x.fill()}y+=120});
  x.fillStyle='rgba(255,255,255,.85)';x.font='600 36px "Open Sans",sans-serif';x.fillText(`${tot} ${tot===1?'persona ha':'persone hanno'} votato`,90,Math.max(y+20,1560));
  x.fillStyle='#fff';x.font='700 36px Montserrat,sans-serif';x.fillText('scuola-attiva-e-democratica.github.io',90,1800);
  const blob=await new Promise(r=>c.toBlob(r,'image/png'));const file=new File([blob],'risultati.png',{type:'image/png'});
  if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],title:p.t})}catch(e){}return}
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='risultati.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);toast('Immagine scaricata: la trovi nei download.')}
function renderPolls(){
  const box=$('polls');if(!box)return;
  if(!polls.length){box.innerHTML=`<div class="ballot" style="text-align:center;justify-items:center"><p class="h5">Nessuna votazione online in corso</p><p class="meta">Quando ne apriamo una, la trovi qui e in cima a ogni pagina. ${user?'':'Intanto puoi già fare l\'accesso: poi votare richiede un tocco.'}</p>${user?'':`<button class="btn" data-login>Accedi con Google</button>`}</div>`;return}
  const list=[...polls].sort((a,b)=>isOpen(b)-isOpen(a));
  // Le scelte non ancora inviate restano selezionate anche quando arrivano voti di altri.
  const keep={};box.querySelectorAll('form.vform').forEach(f=>keep[f.dataset.p]=[...f.querySelectorAll('[name=o]:checked')].map(x=>x.value));
  box.innerHTML=list.map(p=>{
    const vs=votes[p.id]||[],mine=myVote(p),open=isOpen(p),allowed=cls&&p.classes.includes(cls),multi=p.max>1;
    const head=`<div class="bhead"><span class="state ${open?'st-open':'st-closed'}">${open?'Aperta · chiude '+left(p.closes):'Chiusa'}</span><button class="share" data-share="p:${p.id}" aria-label="Condividi questa votazione">${SHARE}<span>Condividi</span></button></div><p class="h5">${esc(p.t)}</p>${p.d?`<p class="meta ptext">${esc(p.d)}</p>`:''}<p class="meta">Votano: <b>${who(p.classes)}</b>${open?` · fino a ${when(p.closes)}`:''}</p>`;
    let body='';
    if(open&&!mine){
      if(!user)body=`<ul class="opts one">${p.options.map(o=>`<li>${esc(o)}</li>`).join('')}</ul><button class="btn" data-login>Accedi per votare</button>`;
      else if(owner)body=`<p class="meta">${OWNMSG}</p>`;
      else if(!cls)body=`<button class="btn" data-pickcls>Scegli la tua classe per votare</button>`;
      else if(!allowed)body=`<p class="meta">Questa votazione è riservata a ${who(p.classes)}. Tu sei in ${LBL[cls]}.</p>`;
      else body=`<form class="vform" data-p="${p.id}">${multi?`<p class="meta"><b>Puoi scegliere fino a ${p.max} opzioni.</b></p>`:''}${p.options.map((o,i)=>`<label class="vopt"><input type="${multi?'checkbox':'radio'}" name="o" value="${i}"${multi?'':' required'}><span>${esc(o)}</span></label>`).join('')}<button class="btn" type="submit">Vota</button><p class="meta">Il voto non si può cambiare. Sul sito nessuno vede cosa hai votato.</p></form>`}
    if(mine)body+=`<p class="voted">Hai votato: <b>${sel(p,mine).map(i=>esc(p.options[i])).join(', ')}</b> ✓</p>`;
    if(mine||!open||admin)body+=(open&&admin&&!mine?'<p class="meta"><b>Risultati parziali:</b> finché la votazione è aperta li vedete voi e chi ha già votato.</p>':'')+bars(p,vs);
    else if(open)body+=`<p class="meta">${vs.length} ${vs.length===1?'persona ha':'persone hanno'} già votato. I risultati compaiono dopo il tuo voto.</p>`;
    body+=part(p,vs);
    if(!open||admin)body+=vs.length?`<button class="btn sm v story" data-story="${p.id}">Condividi i risultati</button>`:'';
    if(admin)body+=`<div class="adm"><button class="btn sm" data-toggle="${p.id}">${p.open?'Chiudi ora':'Riapri per 7 giorni'}</button><button class="btn sm red" data-del="${p.id}">Elimina</button></div>`;
    return `<div class="ballot${open&&!mine?' hot':''}" id="poll-${p.id}">${head}${body}</div>`}).join('');
  box.querySelectorAll('form.vform').forEach(f=>{const k=keep[f.dataset.p];if(!k)return;f.querySelectorAll('[name=o]').forEach(x=>x.checked=k.includes(x.value));const p=polls.find(x=>x.id===f.dataset.p);if(p.max>1&&k.length>=p.max)f.querySelectorAll('[name=o]:not(:checked)').forEach(x=>x.disabled=true)});
}
document.addEventListener('submit',async e=>{const f=e.target.closest('form.vform');if(!f)return;e.preventDefault();
  const p=polls.find(x=>x.id===f.dataset.p);if(!p)return;
  const picked=[...f.querySelectorAll('[name=o]:checked')].map(x=>+x.value);
  if(!picked.length)return toast('Scegli almeno un\'opzione.');
  if(p.max>1&&picked.length>p.max)return toast(`Puoi scegliere al massimo ${p.max} opzioni.`);
  if(!await ask('Confermi il voto?',`Hai scelto: ${picked.map(i=>p.options[i]).join(', ')}. Il voto non si potrà cambiare.`,'Vota'))return;
  f.querySelector('button').disabled=true;
  const data=p.max>1?{os:picked,cls,at:serverTimestamp()}:{o:picked[0],cls,at:serverTimestamp()};
  try{await setDoc(doc(db,'polls',p.id,'votes',user.uid),data);toast('Voto registrato. Grazie!');SAD.offerInstall&&setTimeout(()=>SAD.offerInstall(true),1500)}catch(er){fail(er);f.querySelector('button').disabled=false}});
document.addEventListener('change',e=>{const f=e.target.closest('form.vform');if(!f||e.target.type!=='checkbox')return;
  const p=polls.find(x=>x.id===f.dataset.p),n=f.querySelectorAll('[name=o]:checked').length;
  f.querySelectorAll('[name=o]:not(:checked)').forEach(x=>x.disabled=n>=p.max)});

/* ---------- click: accesso, condivisione, gestione ---------- */
document.addEventListener('click',async e=>{
  const t=e.target;
  if(t.closest('[data-login]')){e.preventDefault();return login()}
  if(t.closest('[data-pickcls]'))return openCls();
  const sh=t.closest('[data-share]');if(sh){const [k,id]=sh.dataset.share.split(':');
    if(k==='p'){const p=polls.find(x=>x.id===id);return share(p.t,`Vota anche tu: «${p.t}». Si chiude ${left(p.closes)}.`,link('p',id,'votazioni'))}
    const p=props.find(x=>x.id===id);return share(p.t,`Firma anche tu la proposta «${p.t}»: con 30 firme del liceo arriva al Consiglio d'istituto.`,link('pr',id,'proposte'))}
  const fc=t.closest('[data-pf]');if(fc){pFilter=fc.dataset.pf;return renderProps()}
  const sy=t.closest('[data-story]');if(sy){const p=polls.find(x=>x.id===sy.dataset.story);if(p)story(p);return}
  const ae=t.closest('[data-ansedit]');if(ae){const f=document.querySelector(`form.ans[data-ans="${ae.dataset.ansedit}"]`);if(f){f.hidden=!f.hidden;if(!f.hidden)f.r.focus()}return}
  if(!admin)return;
  const tg=t.closest('[data-toggle]');if(tg){const p=polls.find(x=>x.id===tg.dataset.toggle);
    const upd={open:!p.open};if(!p.open&&p.closes.toDate()<new Date(Date.now()+864e5))upd.closes=Timestamp.fromDate(new Date(Date.now()+7*864e5));
    try{await updateDoc(doc(db,'polls',p.id),upd)}catch(er){fail(er)}return}
  const dl=t.closest('[data-del]');if(dl){if(!await ask('Eliminare la votazione?','Sparisce dal sito per tutti, con i voti già dati.','Elimina',true))return;try{await deleteDoc(doc(db,'polls',dl.dataset.del))}catch(er){fail(er)}return}
  const dp=t.closest('[data-delp]');if(dp){if(!await ask('Eliminare la proposta?','Sparisce dal sito per tutti, con le firme raccolte.','Elimina',true))return;try{await deleteDoc(doc(db,'proposals',dp.dataset.delp))}catch(er){fail(er)}return}
  const tv=t.closest('[data-tovote]');if(tv){const p=props.find(x=>x.id===tv.dataset.tovote);
    fill({t:'Proposta: '+p.t,d:p.x,opts:['Favorevole','Contrario','Astenuto'],classes:ALL,max:1,from:p.id});
    toast('Controlla chi vota e la chiusura, poi tocca «Apri la votazione».');return}
  const tm=t.closest('[data-tpl]');if(tm){const k=tm.dataset.tpl;
    if(k==='film')fill({t:'Cineforum: quali film vediamo alle assemblee?',d:'Documentari e spettacoli da vedere insieme e poi discutere. Alcuni titoli sono in lingua originale con sottotitoli; ogni proiezione va confermata con il docente.',opts:(SAD.FILMS||[]).map(f=>f[0]).slice(0,MAXOPT),classes:LICEO,max:3});
    if(k==='prio')fill({t:'Su cosa lavoriamo prima?',d:'Scegli le tre proposte del programma che ti stanno più a cuore. Se ne hai una che non c\'è, scrivila nella pagina Proposte.',opts:(SAD.PRIO||[]).slice(0,MAXOPT),classes:ALL,max:3});
    if(k==='sino')fill({t:'',d:'',opts:['Sì','No'],classes:ALL,max:1});
    return}
  const sg=t.closest('[data-sign]');if(sg)return;
});
document.addEventListener('click',async e=>{const sg=e.target.closest('[data-sign]');if(!sg)return;
  if(!await ask('Firmi questa proposta?','La firma conta per arrivare alle 30 necessarie e non si può togliere. Il tuo nome non compare.','Firma'))return;sg.disabled=true;
  try{await setDoc(doc(db,'proposals',sg.dataset.sign,'signs',user.uid),{cls,at:serverTimestamp()});toast('Firma aggiunta. Grazie! Ora condividila con i compagni.')}catch(er){fail(er);sg.disabled=false}});
document.addEventListener('change',async e=>{
  const s=e.target.closest('[data-st]');if(s&&admin){try{await updateDoc(doc(db,'proposals',s.dataset.st),{st:s.value})}catch(er){fail(er)}return}
  if(e.target.name==='psort'){pSort=e.target.value;renderProps()}});

/* ---------- link condivisi: porta alla votazione o proposta giusta ---------- */
function jump(){if(jumped)return;const pid=want.get('p'),rid=want.get('pr');if(!pid&&!rid)return;
  const el=$(pid?'poll-'+pid:'prop-'+rid);if(!el){if((pid&&polls.length)||(rid&&props.length))jumped=true;return}
  jumped=true;setTimeout(()=>{el.scrollIntoView({block:'center'});el.classList.add('flash');setTimeout(()=>el.classList.remove('flash'),2600)},350)}

/* ---------- pannello dei rappresentanti ---------- */
const nf=$('newPoll');
const soon=()=>new Date(Date.now()+7*864e5-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,16);
nf.closes.value=soon();
$('npCls').innerHTML=CLS.map(([k,l])=>`<label class="chk"><input type="checkbox" name="c" value="${k}">${l}</label>`).join('');
function fill(o){nf.t.value=o.t;nf.d.value=o.d;nf.opts.value=o.opts.join('\n');nf.max.value=String(o.max||1);nf.from.value=o.from||'';
  nf.querySelectorAll('[name=c]').forEach(x=>x.checked=o.classes.includes(x.value));nf.closes.value=soon();
  const go=()=>{nf.scrollIntoView({block:'start'});setTimeout(()=>(o.t?nf.closes:nf.t).focus({preventScroll:true}),300)};
  if(location.hash!=='#votazioni'){location.hash='votazioni';setTimeout(go,120)}else go()}
nf.addEventListener('click',e=>{const q=e.target.closest('[data-q]');if(!q)return;const set={liceo:LICEO,medie:MEDIE,tutti:ALL}[q.dataset.q];nf.querySelectorAll('[name=c]').forEach(x=>x.checked=set.includes(x.value))});
nf.addEventListener('submit',async e=>{e.preventDefault();if(!admin)return;
  const options=nf.opts.value.split('\n').map(s=>s.trim()).filter(Boolean),classes=[...nf.querySelectorAll('[name=c]:checked')].map(x=>x.value),cl=new Date(nf.closes.value),max=+nf.max.value||1;
  if(options.length<2||options.length>MAXOPT)return toast(`Servono da 2 a ${MAXOPT} opzioni, una per riga.`);
  if(new Set(options).size!==options.length)return toast('Ci sono opzioni ripetute.');
  if(max>=options.length)return toast('Le scelte possibili devono essere meno delle opzioni.');
  if(!classes.length)return toast('Scegli almeno una classe che vota.');
  if(!(cl>new Date()))return toast('La chiusura deve essere nel futuro.');
  const from=nf.from.value;
  const data={t:nf.t.value.trim(),d:nf.d.value.trim(),options,classes,max,open:true,closes:Timestamp.fromDate(cl),created:serverTimestamp()};if(from)data.from=from;
  try{const r=await addDoc(collection(db,'polls'),data);if(from)await updateDoc(doc(db,'proposals',from),{st:'voto'});
    nf.reset();nf.closes.value=soon();nf.from.value='';toast('Votazione aperta! Ora condividila nei gruppi di classe.');
    location.hash!=='#votazioni'?location.hash='votazioni':$('poll-'+r.id)?.scrollIntoView({behavior:'smooth',block:'center'})}catch(er){fail(er)}});

/* ---------- proposte ---------- */
function renderProps(){
  const box=$('props');if(!box)return;
  const pc=$('propCount');if(pc)pc.textContent=props.length;
  $('propForm').hidden=!(user&&cls);$('propLogin').hidden=!!(user&&cls);
  $('propLogin').innerHTML=owner?`<p class="meta">${OWNMSG}</p>`:user?`<button class="btn" data-pickcls>Scegli la tua classe per scrivere una proposta</button>`:`<button class="btn" data-login>Accedi per scrivere o firmare</button>`;
  const tools=$('propTools');
  if(!props.length){tools.hidden=true;box.innerHTML='<p class="meta center">Ancora nessuna proposta online. La prima può essere la tua.</p>';return}
  const li=p=>(signs[p.id]||[]).filter(s=>LICEO.includes(s.cls)).length;
  const counts={tutte:props.length};props.forEach(p=>counts[p.st]=(counts[p.st]||0)+1);
  tools.hidden=false;
  $('pFilters').innerHTML=[['tutte','Tutte'],...Object.entries(ST).map(([k,v])=>[k,v[0]])].filter(([k])=>counts[k]).map(([k,l])=>`<button type="button" class="chip${pFilter===k?' sel':''}" data-pf="${k}">${l} <small>${counts[k]}</small></button>`).join('');
  if(!counts[pFilter])pFilter='tutte';
  let list=props.filter(p=>pFilter==='tutte'||p.st===pFilter);
  if(pSort==='firme')list=[...list].sort((a,b)=>(signs[b.id]||[]).length-(signs[a.id]||[]).length);
  box.innerHTML=list.map(p=>{const ss=signs[p.id]||[],l=li(p),mine=user&&ss.some(s=>s.id===user.uid),st=ST[p.st]||ST.firme,reached=l>=FIRME&&p.st==='firme',pl=p.st==='voto'&&polls.find(x=>x.from===p.id);
    return `<div class="ballot" id="prop-${p.id}"><div class="bhead"><span class="state ${reached?'st-done':st[1]}">${reached?'Firme raggiunte! Va al Consiglio':st[0]}</span><button class="share" data-share="r:${p.id}" aria-label="Condividi questa proposta">${SHARE}<span>Condividi</span></button></div><p class="h5">${esc(p.t)}</p><p class="ptext">${esc(p.x)}</p><p class="meta">Da uno studente di ${LBL[p.cls]||'?'} · ${day(p.at)}</p>
    <div><span class="bl"><b>Firme del liceo</b><span>${l} su ${FIRME}</span></span><span class="bt"><i style="width:${Math.min(100,l*100/FIRME)}%"></i></span>${l<FIRME&&p.st==='firme'?`<p class="meta" style="margin-top:6px">${FIRME-l===1?'Manca una firma':`Mancano ${FIRME-l} firme`}${ss.length>l?` · più ${ss.length-l} dalle medie`:''}.</p>`:(ss.length>l?`<p class="meta" style="margin-top:6px">Più ${ss.length-l} ${ss.length-l===1?'firma':'firme'} dalle medie.</p>`:'')}</div>
    ${p.r?`<div class="answer"><p class="lbl">Risposta${p.rat?' · '+day(p.rat):''}</p><p>${esc(p.r)}</p></div>`:''}
    ${pl?`<a class="btn v" href="${link('p',pl.id,'votazioni')}">Vai alla votazione</a>`:''}
    ${mine?'<p class="voted">Hai firmato ✓</p>':(p.st==='firme'?(user&&cls?`<button class="btn" data-sign="${p.id}">Firma</button>`:(owner?'':user?'<button class="btn" data-pickcls>Scegli la classe per firmare</button>':'<button class="btn" data-login>Accedi per firmare</button>')):'')}
    ${admin?`<div class="adm"><select data-st="${p.id}" aria-label="Stato della proposta">${Object.entries(ST).map(([k,v])=>`<option value="${k}"${p.st===k?' selected':''}>${v[0]}</option>`).join('')}</select>${p.st!=='voto'?`<button class="btn sm" data-tovote="${p.id}">Mettila ai voti</button>`:''}<button class="btn sm ghost" data-ansedit="${p.id}">${p.r?'Modifica la risposta':'Scrivi la risposta'}</button><button class="btn sm red" data-delp="${p.id}">Elimina</button></div><form class="ans form" data-ans="${p.id}" hidden><label>Risposta pubblica (del Consiglio o vostra)<textarea name="r" rows="3" maxlength="1500">${esc(p.r||'')}</textarea></label><button class="btn sm" type="submit">Pubblica la risposta</button></form>`:''}</div>`}).join('')||'<p class="meta center">Nessuna proposta in questo stato.</p>';
}
document.addEventListener('submit',async e=>{const f=e.target.closest('form.ans');if(!f||!admin)return;e.preventDefault();const r=f.r.value.trim();
  try{await updateDoc(doc(db,'proposals',f.dataset.ans),r?{r,rat:serverTimestamp()}:{r:'',rat:null});toast(r?'Risposta pubblicata.':'Risposta tolta.')}catch(er){fail(er)}});
$('propForm').addEventListener('submit',async e=>{e.preventDefault();const f=e.target,t=f.t.value.trim(),x=f.x.value.trim();
  if(t.length<5||x.length<10)return toast('Scrivi un titolo e qualche riga di spiegazione.');
  if(!await ask('Pubblichi la proposta?','La vedranno tutti, con la tua classe ma senza il tuo nome.','Pubblica'))return;
  f.querySelector('button').disabled=true;
  try{await addDoc(collection(db,'proposals'),{t,x,cls,by:user.uid,at:serverTimestamp(),st:'firme'});f.reset();toast('Proposta pubblicata! Ora condividila per raccogliere le firme.')}catch(er){fail(er)}f.querySelector('button').disabled=false});
