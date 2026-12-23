// The workshop page (workshop/index.html, 25 Nov 2026): the main page's BIS Advance screen, fixed (no skin picker), BIS masked
// by default with Reveal, the case picker, quiz and TCI pump always on, a large NTFGH / NUHS header in the NUHS page style
// (ws-page.css). Loaded last on that page only; uses app.js, demo.js, pump.js, cases.js and quiz.js globals.
// BIS masked unless ?blind=0; the Advance's own Unilateral / Bilateral sensor choice (2 or 4 channels) stays, ?bi=1 opens bilateral
const WS_SPEEDS=[1,3,5,10,30,60];
if(wsParams.get('blind')!=='0'&&!blind.on)setBlind(true);
function wsSetBi(on){const b=document.querySelector(`#channelChoice [data-ch="${on?4:2}"]`);if(b&&ADV.ch!==(on?4:2))b.click();}
if(wsParams.get('bi')==='1')wsSetBi(true);
document.querySelectorAll('#channelChoice button').forEach(b=>b.addEventListener('click',()=>{try{const u=new URL(location.href);
 if(b.dataset.ch==='4')u.searchParams.set('bi','1');else u.searchParams.delete('bi');history.replaceState(null,'',u);}catch(e){}}));
// the case caption sits in the control dock here (the main page's notes column is not used)
panel.querySelector('.story').append($('storyCap'));
// the pump is this page's drug source: on from the start (a case sets its own patient)
if(!PUMP.on){pumpStart();
 if(typeof TL!=='undefined'&&typeof tlSnap==='function'){TL.snaps=[];TL.events=[];TL.key='';TL.t0=simT;TL.max=simT;tlSnap();tlAfter();}}
// the NTF Anaesthesia logo heads the workshop banner (links back to the site)
{const b=$('wsBanner');if(b){const a=document.createElement('a');a.className='ws-logo';a.href='https://anantf.com/';a.setAttribute('aria-label','NTF Anaesthesia home');
 a.innerHTML='<img src="../assets/ana-ntf-logo.svg?v=clean" alt="NTF Anaesthesia" width="229" height="120">';b.prepend(a);
 const s=document.createElement('div');s.className='ws-stripe';s.setAttribute('aria-hidden','true');s.innerHTML='<i></i><i></i><i></i><i></i>';b.before(s);}}
const wsEventsLocked=()=>typeof qzRunning==='function'&&qzRunning()||typeof qzAtCp==='function'&&qzAtCp();
// Alpha dropout (a workshop colleague, 25 Nov 2026: "can have the alpha dropout"): one key beside Induce and Emerge that runs the
// engine's surgical stimulus as an alpha dropout (alpha band dips while the hypnotic target is unchanged, 100 s). Off during a
// quiz case, so it cannot change the EEG under a checkpoint question. Burst suppression needs no key: a deeper target gives it.
{const b=document.createElement('button');b.className='btn';b.id='wsAlpha';b.type='button';b.textContent='Alpha dropout';b.setAttribute('aria-pressed','false');
 $('wakeBtn').after(b);
 b.addEventListener('click',()=>{if(b.disabled||wsEventsLocked()||TL.busy||eng.stT>0)return;stimAll('alpha','wsAlpha');if(paused)$('pause').click();wsAlphaUI();if(typeof wsEventsSync==='function')wsEventsSync();});
 // also off in an awake patient (index above 80: no anaesthetic yet, or after emergence), where an alpha dropout means nothing
 function wsAlphaUI(){const quiz=wsEventsLocked()||(typeof qz!=='undefined'&&qz.on&&qz.open),on=!quiz&&eng.stT>0&&eng.stK==='alpha',other=!quiz&&eng.stT>0&&!on,awake=!quiz&&!eng.stT&&(bisS==null||bisS>80);
  b.disabled=!!quiz||on||other||awake||!!TL.busy;
  b.setAttribute('aria-pressed',String(on));b.textContent=on?'Alpha dropout…':'Alpha dropout';
  b.title=quiz?'Not during the quiz':on?'Running (about 100 s)':other?'Another stimulus is running':awake?'The patient is awake: give an anaesthetic first':'Alpha band dips while the drug target stays the same';}
 window.wsAlphaUI=wsAlphaUI;setInterval(wsAlphaUI,300);wsAlphaUI();}
// Optional collapsed-by-default 'Events & artefacts' drawer for facilitator-triggered clinical events and artefacts during free
// exploration; automatically locked/disabled during scripted quizzes (quiz.js qzLocks) so checkpoints cannot be corrupted.
{const WS_EV_CAP={
  stim:'Laryngoscopy / noxious stimulus: faster activity (around 18 Hz) and facial EMG rise at the same hypnotic level (about 100 s). An opioid blunts this response.',
  bolus:'Burst-suppression bolus: deep hypnotic target to demonstrate bursts alternating with flat EEG intervals.',
  emg:'EMG artefact on: high-frequency muscle activity raises the EMG indicator and can push BIS higher without lighter anaesthesia.',
  emgNmb:'EMG artefact enabled, but neuromuscular block is active: paralysis suppresses facial muscle activity until block wears off or is reversed.',
  dia:'Diathermy interference on: broadband electrical bursts degrade signal quality (SQI) and can hold or blank the index.'};
 const drawer=document.createElement('details');drawer.className='ws-events';drawer.id='wsEvents';drawer.dataset.locked='off';
 drawer.innerHTML='<summary id="wsEventsSummary"><span class="ws-events-title">Events &amp; artefacts</span><span class="ws-events-status" id="wsEventsStatus"></span></summary>'+
  '<div class="ws-events-body"><p class="ws-events-note" id="wsEventsNote">Trigger teaching events or artefacts during free exploration.</p>'+
  '<div class="ws-events-grid" role="group" aria-label="Clinical events and artefacts">'+
  '<button type="button" class="ws-ev-btn" id="wsEvStim" aria-pressed="false" title="Apply 100 s of noxious or laryngoscopy stimulation (beta arousal and facial EMG)"><span class="ws-ev-name">Laryngoscopy</span><small>Noxious stimulus</small></button>'+
  '<button type="button" class="ws-ev-btn" id="wsEvBolus" aria-pressed="false" title="Deliver a transient deep propofol TCI step to demonstrate burst suppression"><span class="ws-ev-name">Burst suppression</span><small>Propofol bolus</small></button>'+
  '<button type="button" class="ws-ev-btn" id="wsEvEmg" aria-pressed="false" title="Toggle facial EMG muscle artefact on the live EEG"><span class="ws-ev-name">EMG artefact</span><small>Muscle activity</small></button>'+
  '<button type="button" class="ws-ev-btn" id="wsEvDia" aria-pressed="false" title="Toggle diathermy electrical interference bursts"><span class="ws-ev-name">Diathermy</span><small>Electrical noise</small></button>'+
  '</div></div>';
 panel.querySelector('.story').after(drawer);
 const evStim=$('wsEvStim'),evBolus=$('wsEvBolus'),evEmg=$('wsEvEmg'),evDia=$('wsEvDia'),evStatus=$('wsEventsStatus'),evNote=$('wsEventsNote');
 const evBtns=[evStim,evBolus,evEmg,evDia];
 const isDrawerStim=()=>eng.stT>0&&eng.stK==='beta'&&eng.stSrc==='wsDrawer';
 const setCap=t=>{if(typeof capHidden==='function'&&capHidden())return;$('storyCap').textContent=t;};
 const clrCap=t=>{if($('storyCap').textContent===t)$('storyCap').textContent='';};
 function wsEventsSync(){
  const locked=wsEventsLocked(),busy=!!TL.busy;
  // Keep locked quiz display completely independent of scripted event state so no checkpoint answers leak.
  const stimOn=!locked&&isDrawerStim();
  const otherStim=!locked&&eng.stT>0&&!stimOn;
  const bolusOn=!locked&&!!(PUMP.on&&PUMP.next&&PUMP.next.ev==='bsBolus');
  const emgOn=!locked&&!!mods.emg,diaOn=!locked&&!!mods.diathermy;
  const activeCount=(stimOn?1:0)+(bolusOn?1:0)+(emgOn?1:0)+(diaOn?1:0);
  const otherSub=eng.stSrc==='wsAlpha'?'Alpha dropout active':eng.stSrc==='script'?'Case stimulus active':'Stimulus active';
  const otherTitle=eng.stSrc==='wsAlpha'?'Wait for Alpha dropout to finish':eng.stSrc==='script'?'A scripted case stimulus is running':'Another stimulus is running';
  evStim.setAttribute('aria-pressed',String(stimOn));
  evStim.querySelector('small').textContent=stimOn?'Active · tap to stop':otherStim?otherSub:'Noxious stimulus';
  evBolus.setAttribute('aria-pressed',String(bolusOn));
  evBolus.querySelector('small').textContent=bolusOn?'Running · tap to stop':'Propofol bolus';
  evEmg.setAttribute('aria-pressed',String(emgOn));
  evEmg.querySelector('small').textContent=emgOn?'Active · tap to off':'Muscle activity';
  evDia.setAttribute('aria-pressed',String(diaOn));
  evDia.querySelector('small').textContent=diaOn?'Active · tap to off':'Electrical noise';
  drawer.classList.toggle('locked',locked);drawer.dataset.locked=locked?'on':'off';
  if(locked){for(const b of evBtns){b.disabled=true;b.title='The quiz case is scripted';}}
  else{
   evStim.disabled=busy||otherStim;
   evStim.title=otherStim?otherTitle:(evStim.dataset.t0||'');
   for(const b of [evBolus,evEmg,evDia]){b.disabled=busy;if('t0' in b.dataset)b.title=b.dataset.t0;}
  }
  evStatus.textContent=locked?'Locked in quiz':activeCount?`${activeCount} active`:'';
  evStatus.className='ws-events-status'+(locked?' is-locked':activeCount?' is-active':'');
  evNote.textContent=locked?'Locked during scripted quizzes so checkpoints stay consistent.':'Trigger teaching events or artefacts during free exploration.';
 }
 window.wsEventsSync=wsEventsSync;
 evStim.addEventListener('click',()=>{if(evStim.disabled||wsEventsLocked()||TL.busy)return;
  if(isDrawerStim()){eng.stT=R.eng.stT=0;eng.stSrc=R.eng.stSrc='';clrCap(WS_EV_CAP.stim);}
  else if(eng.stT>0)return;
  else{stimAll('beta','wsDrawer');if(paused)$('pause').click();setCap(WS_EV_CAP.stim);}
  applyTarget();dirty=true;if(typeof wsAlphaUI==='function')wsAlphaUI();wsEventsSync();});
 evBolus.addEventListener('click',()=>{if(evBolus.disabled||wsEventsLocked()||TL.busy)return;
  wsWake=false;
  if(PUMP.on&&PUMP.next&&PUMP.next.ev==='bsBolus'){
   let back=PUMP.next.target,backMode=PUMP.next.mode,pending=PUMP.next.next||null;
   while(pending&&simT>=pending.at){back=pending.target;if(pending.mode)backMode=pending.mode;pending=pending.next||null;}
   pumpSet(backMode?{target:back,mode:backMode}:{target:back});
   const backLabel=backMode?`${backMode} ${pf(back)} µg/ml`:`${pf(back)} µg/ml`;
   if(pending){
    const stopCap=`Burst-suppression bolus stopped: propofol target returned to ${backLabel} (scheduled step to ${pf(pending.target)} µg/ml preserved).`;
    pending.was=stopCap;PUMP.next=pending;setCap(stopCap);
   }else setCap(`Burst-suppression bolus stopped: propofol target returned to ${backLabel}.`);
  }else{
   if(story?.case&&typeof caseUrl==='function')caseUrl(null);stopStory();
   if(PUMP.on){
    const prevNext=PUMP.next?(typeof nextSave==='function'?nextSave(PUMP.next):Object.assign({},PUMP.next)):null;
    const back=PUMP.target,backMode=PUMP.mode,switched=backMode!=='Ce',peak=back>=6.5?8:7;
    // Use temporary Ce targeting when invoked in Cp mode so plasma overshoot drives Ce into burst suppression,
    // and extend to 4 min from low Ce in slower-equilibrating models (Marsh/Eleveld); restore mode and target afterwards.
    const dur=PUMP.model==='schnider'||pumpCe()>=2.5?120:240,durLabel=dur===240?'4 min':'2 min',at=simT+dur;
    let endTarget=back,remNext=prevNext;
    while(remNext&&remNext.at<=at){endTarget=remNext.target;remNext=remNext.next||null;}
    const action=switched?`temporary Ce target ${pf(peak)} µg/ml`:(peak>back?`propofol target raised to ${pf(peak)} µg/ml`:`propofol target held at ${pf(peak)} µg/ml`);
    const backLabel=switched?`${backMode} ${pf(endTarget)} µg/ml`:`${pf(endTarget)} µg/ml`;
    const preserved=remNext?` (scheduled step to ${pf(remNext.target)} µg/ml preserved)`:'';
    const was=`Burst-suppression bolus: ${action} for ${durLabel}, then back to ${backLabel}${preserved}. Watch SR rise and bursts alternate with flat EEG.`;
    const after=`Bolus complete: propofol target returned to ${backLabel}${preserved}. Watch burst suppression clear as Ce falls.`;
    if(prevNext)prevNext.was=after;
    pumpSet(switched?{target:peak,mode:'Ce'}:{target:peak});
    PUMP.next={at,target:back,mode:switched?backMode:null,ev:'bsBolus',was,cap:after,next:prevNext};setCap(was);
   }else{depth=0.95;$('depth').value=95;applyTarget();setCap(WS_EV_CAP.bolus);}
   if(paused)$('pause').click();
  }
  dirty=true;wsEventsSync();});
 evEmg.addEventListener('click',()=>{if(evEmg.disabled||wsEventsLocked()||TL.busy)return;
  mods.emg=!mods.emg;if(typeof ownCaseMod==='function')ownCaseMod('emg',false);if($('mEmg'))$('mEmg').checked=mods.emg;
  applyTarget();if(mods.emg&&paused)$('pause').click();
  if(mods.emg)setCap(mods.nmbMode==='on'||mods.nmb?WS_EV_CAP.emgNmb:WS_EV_CAP.emg);
  else{clrCap(WS_EV_CAP.emg);clrCap(WS_EV_CAP.emgNmb);}
  dirty=true;wsEventsSync();});
 evDia.addEventListener('click',()=>{if(evDia.disabled||wsEventsLocked()||TL.busy)return;
  mods.diathermy=!mods.diathermy;if(typeof ownCaseMod==='function')ownCaseMod('diathermy',false);if($('mDia'))$('mDia').checked=mods.diathermy;
  applyTarget();if(mods.diathermy&&paused)$('pause').click();
  if(mods.diathermy)setCap(WS_EV_CAP.dia);else clrCap(WS_EV_CAP.dia);
  dirty=true;wsEventsSync();});
 if(typeof qzLocks==='function')qzLocks();
 wsEventsSync();setInterval(wsEventsSync,300);}
// Collapsible clinical states & artefacts on the workshop page (closed by default; hidden/locked during quiz)
{if(typeof CLINICAL_STATES!=='undefined'&&typeof toggleClinicalState==='function'){
 const det=document.createElement('details');det.id='wsStates';det.className='ws-states';
 det.innerHTML='<summary><span>States &amp; artefacts</span><span id="wsStatesBadge" class="state-badge"></span></summary><div class="ws-state-btns" role="group" aria-label="Clinical states and artefacts">'+CLINICAL_STATES.map(s=>`<button type="button" id="ws_${s.key}" data-clinical-state="${s.key}" aria-pressed="false">${s.label}</button>`).join('')+'</div>';
 panel.append(det);
 det.querySelectorAll('[data-clinical-state]').forEach(b=>b.addEventListener('click',()=>toggleClinicalState(b.dataset.clinicalState)));
 if(typeof syncClinicalStates==='function')syncClinicalStates();}}
// Playback speed: six keys instead of the main page's slider popover, which the dock's scrolling clipped in the side column
// (owner, 25 Nov 2026: "It should increase the speed of everything, except of course the EEG itself. I don't need a slider
// that is so precise, it can just be like six buttons"). Speed scales the sim clock: engine, DSA, index, SEF, trends, pump,
// case script, timeline and quiz checkpoints; the raw EEG sweeps at real time (app.js DSIG). Cases start at 5x.
{const seg=document.createElement('div');seg.id='speedSeg';seg.className='ws-speed';seg.setAttribute('role','group');seg.setAttribute('aria-label','Playback speed');
 seg.innerHTML=WS_SPEEDS.map(s=>`<button type="button" data-speed="${s}" aria-pressed="${s===speed}" aria-label="${s} times speed">${s}×</button>`).join('');
 panel.querySelector('.transport').after(seg);
 seg.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{window.speedPicked=true;setSpeed(+b.dataset.speed);syncPlayback();}));}
// The quiz card opens at the top of the control column, which shows only the card while it is open (QA pass, 25 Nov 2026: the
// floating card covered the BIS / SEF column on iPads): beside the monitor in landscape, straight under it in portrait; the
// controls come back on Continue (ws-page.css)
{const q=$('quizCard');if(q){panel.prepend(q);q.classList.add('ws-qcard');
 const sync=()=>{const open=!q.hidden;if(open!==workspace.hasAttribute('data-qopen')){workspace.toggleAttribute('data-qopen',open);panel.scrollTop=0;}dirty=true;};
 new MutationObserver(sync).observe(q,{attributes:true,attributeFilter:['hidden'],childList:true});sync();}}
// Side-by-side row height from the header actually above the monitor (QA pass, 25 Nov 2026: at 1920x1080 the monitor ran past the
// fold because the CSS guessed the header at 110 px); phone landscape, portrait and full screen keep their CSS
function wsRow(){const st=workspace.querySelector('.screens');if(!st)return;
 if(workspace.classList.contains('presenting')||innerHeight<=540||matchMedia('(orientation:portrait),(max-width:639px)').matches){if(workspace.style.getPropertyValue('--ws-row')){workspace.style.removeProperty('--ws-row');scheduleFit();}return;}
 const psd=document.getElementById('psdPanel'),psdH=psd&&!psd.hidden?psd.offsetHeight+12:0;
 const pin=document.getElementById('pinTray'),pinH=pin&&!pin.hidden?pin.offsetHeight+12:0;
 const extraH=psdH+pinH;
 const v=Math.round(Math.max(extraH?260:300,Math.min(1100,innerHeight-(st.getBoundingClientRect().top+scrollY)-12-extraH)))+'px';
 if(workspace.style.getPropertyValue('--ws-row')!==v){workspace.style.setProperty('--ws-row',v);scheduleFit();}}
addEventListener('resize',wsRow);addEventListener('load',wsRow);document.addEventListener('fullscreenchange',()=>setTimeout(wsRow,50));
new MutationObserver(()=>setTimeout(wsRow,0)).observe(workspace,{attributes:true,attributeFilter:['class']});
if(window.ResizeObserver)new ResizeObserver(wsRow).observe($('wsStrip')||workspace);wsRow();
// The page opens with an empty trend and DSA too (a case resets it at its own start); also reset the timeline baseline so TL.snaps[0] captures the active TCI pump even if a frame ran before pump.js/ws-page.js loaded.
if(!story?.case){ADV.booted=true;wsTrendStart();TL.snaps=[];TL.events=[];TL.key='';TL.t0=simT;TL.max=simT;tlSnap();tlAfter();}
// Auto-pause after Emerge (owner, 25 Nov 2026): once the index is back to about 95 the sim pauses with a caption. A new target,
// sevoflurane, a case or Induce cancels it. The masked index still counts (the pause gives nothing away the caption does not).
const WS_AWAKE=90; // the sim's awake index sits at 90-93 (the owner asked for about 95, which it never reaches)
let wsWake=false;
$('wakeBtn').addEventListener('click',()=>{wsWake=true;});$('induceBtn').addEventListener('click',()=>{wsWake=false;});
setInterval(()=>{if(!wsWake)return;if(story||PUMP.on&&(PUMP.target>0||PUMP.sevoEt>0)){wsWake=false;return;}
 if(!paused&&bisS!=null&&bisS>=WS_AWAKE){wsWake=false;$('pause').click();$('storyCap').textContent='Paused: the patient is awake (index back to about 90). Press play to carry on.';}},250);
// Home screen app: the workshop page's own service worker (scope ./ = /workshop/ only) keeps the page working if the venue Wi-Fi drops
if('serviceWorker' in navigator&&location.protocol!=='file:')addEventListener('load',()=>navigator.serviceWorker.register('sw.js',{scope:'./'}).catch(()=>{}));
