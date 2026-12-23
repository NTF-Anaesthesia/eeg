// Workshop quiz (25 Nov 2026): in a blinded case the simulation pauses at checkpoints and asks about the phase, the likely
// agent and whether an arousal response is present; the answer shows a teaching note and the hidden BIS, and the case ends with
// a score. Also the workshop header strip (?workshop=1): text name banners only, no logos. Loaded last (after cases.js and
// workshop.js: uses startCase, setBlind and wsParams).
// Deep link: ?case=<id>&quiz=1 (the quiz turns blinded mode on). Teaching notes stay general: the DSA patterns are clues,
// not tests, and the simulator's patterns are a teaching approximation (docs/engine-and-wording.md).
const QZ_OPTS={
 phase:['Awake or lightly sedated','General anaesthesia','Too deep: burst suppression','Lightening or emerging'],
 agent:['Propofol','Sevoflurane','Propofol with ketamine','Propofol with dexmedetomidine'],
 arousal:['No','Yes'],
 pattern:['Symmetric EEG','EMG / diathermy','Weak alpha / SR','Asymmetry'],
 action:['Continue; observe','Check EEG & EMG','Reduce hypnotic','Check perfusion']};
const QZ_ASK={phase:'Depth or phase?',agent:'Most likely agent?',arousal:'Arousal response to stimulation?',
 pattern:'EEG / monitor pattern?',action:'Immediate clinical step?'};
const QZ_SHORT={phase:'Phase',agent:'Agent',arousal:'Arousal',pattern:'Pattern',action:'Step'};
const QN={ // shared teaching notes
 prop:'Two bands: strong alpha (8–12 Hz) and slow-delta, dark above about 15 Hz, SEF95 near 15 Hz: the usual propofol pattern at a general anaesthetic level. Propofol and sevoflurane look alike; sevoflurane adds theta (around 5 Hz) from about 1 MAC, filling the gap between slow and alpha. Treat that as a clue, not a test.',
 sevo:'Alpha and slow-delta with theta (around 5 Hz) filling the gap between them, a sevoflurane feature from about 1 MAC; the bands look broader and merge more than with propofol. Telling the agents apart from the DSA alone is uncertain.',
 arousal:'After the incision the alpha band dipped, then faster activity (around 18 Hz) appeared and SEF95 rose at an unchanged hypnotic level. That sequence is consistent with an arousal response to noxious stimulation, but it is not specific: check the clinical signs, drug delivery and signal quality before treating. An opioid blunts the response.',
 emerge:'The anaesthetic has stopped: alpha weakens and slows, slow-delta fades, faster activity returns and SEF95 climbs over minutes as the effect wears off. The change is gradual and follows the drug, unlike the quicker change after the incision. The index lags the EEG.',
 dex:'Slow activity and spindle-like bursts grew and the alpha band became weaker and slower at a steady propofol target, with less fast activity: consistent with dexmedetomidine added to propofol. The index may fall a little; the pattern is a teaching approximation and real patients vary.',
 ket:'BIS and SEF95 rose although the propofol target did not change and nothing was stopped: ketamine adds fast beta-gamma activity and weakens alpha. A high index here need not mean light anaesthesia or emergence. Compare with emergence: there the slow-delta fades too; here it stays.',
 emg:'High-BIS EMG trap: propofol Ce is unchanged and classic alpha (8–12 Hz) and slow-delta (<4 Hz) bands remain intact on the DSA, but frontalis muscle activity (EMG > 48 dB) overlays high-frequency noise on the raw EEG and drives BIS spuriously high (Schuller et al. 2015). Inspect raw EEG, DSA and the EMG bar rather than bolusing propofol blindly.',
 diathermy:'Electrical diathermy interference adds clipping bursts on the raw EEG, broadband vertical stripes across the DSA and drives SQI down (< 50%). Do not act on a processed index when SQI is degraded; inspect the raw tracing, underlying DSA bands and clinical context once interference clears.',
 emergeClean:'True emergence after stopping propofol: unlike the earlier EMG artefact trap, slow-delta and alpha genuinely fade as Ce falls while physiological faster activity returns gradually. Always distinguish true emergence from high-frequency muscle contamination.',
 elderWeak:'Older-brain weak-alpha trap: ageing attenuates overall EEG amplitude, reduces alpha power (~9 dB lower) and slows the alpha peak (~1 Hz slower; Purdon et al. 2015). A dimmer DSA and a mid-50s index at Ce 3.5 µg/ml do not mean light anaesthesia; avoid chasing young-adult alpha brightness with higher targets.',
 elderBs:'Frail elderly burst suppression trap: at a standard adult propofol target (Ce 4.8 µg/ml), the older brain enters burst suppression (SR > 0% with flat intervals on raw EEG and dark vertical DSA gaps) even while BIS lags or reads in the 30s–40s (Purdon et al. 2015; Bruhn et al. 2000). Inspect SR and raw EEG and titrate hypnotic down unless suppression is intended.',
 bilatBase:'Symmetric bilateral baseline under propofol GA: Left and Right DSAs show matched alpha (8–12 Hz) and slow-delta (<4 Hz) bands, comparable SEF95 and ASYM inside the ±20% band. A clean bilateral baseline is essential before vascular cross-clamping.',
 bilatAsym:'Unilateral hemispheric asymmetry at an unchanged propofol target: Right-sided alpha loss and slowing with ASYM shifting above 20% toward Left signals possible ipsilateral cerebral hypoperfusion (such as carotid clamping). A unilateral Left sensor alone would have missed this. Alert the surgical team, check blood pressure, oxygenation and sensor impedance, and consider augmenting perfusion pressure or shunting.',
 bilatEmerge:'Symmetric bilateral emergence after perfusion recovery and stopping propofol: both hemispheres lighten together as Ce falls, with ASYM remaining inside the ±20% band.'};
const QP={ // debrief teaching pearls (full unshortened sevoflurane clinical pearl wording preserved)
 prop:'Strong alpha (8–12 Hz) and slow-delta with SEF95 near 15 Hz; dark above ~15 Hz. Propofol and sevoflurane look alike; treat DSA patterns as clues, not tests.',
 sevo:QN.sevo,
 arousal:'Alpha dropout then faster (~18 Hz) activity and rising SEF95 at steady hypnotic; not specific — check clinical signs, drug delivery and signal quality.',
 emerge:'Alpha fades and slows, slow-delta wanes, and SEF95 climbs gradually as drug clears; index lags EEG.',
 dex:'Slow waves and spindles grow while alpha weakens and slows at steady propofol; teaching approximation and real patients vary.',
 ket:'Fast beta-gamma rises and alpha weakens while slow-delta stays; high BIS here need not mean light anaesthesia or emergence.'};
// checkpoints: at (sim s after the case start), the correct answer(s) by question, the note and the debrief pearl
const QUIZ={
 tci:[{at:345,a:{phase:1,agent:0,arousal:0},note:QN.prop,pearl:QP.prop},{at:690,a:{phase:1,agent:0,arousal:1},note:QN.arousal,pearl:QP.arousal},{at:1500,a:{phase:3,agent:0,arousal:0},note:QN.emerge,pearl:QP.emerge}],
 sevo:[{at:345,a:{phase:1,agent:1,arousal:0},note:QN.sevo,pearl:QP.sevo},{at:640,a:{phase:1,agent:1,arousal:1},note:QN.arousal,pearl:QP.arousal},{at:1290,a:{phase:3,agent:1,arousal:0},note:QN.emerge+' Volatile washout is quick in this case.',pearl:QP.emerge+' Volatile washout is quick in this case.'}],
 propdex:[{at:345,a:{phase:1,agent:0,arousal:0},note:QN.prop,pearl:QP.prop},{at:1000,a:{phase:1,agent:3,arousal:0},note:QN.dex,pearl:QP.dex},{at:1650,a:{phase:3,agent:[0,3],arousal:0},note:QN.emerge+' Dexmedetomidine leaves slowly, so the slow activity can linger.',pearl:QP.emerge+' Dexmedetomidine leaves slowly, so the slow activity can linger.'}],
 propket:[{at:345,a:{phase:1,agent:0,arousal:0},note:QN.prop,pearl:QP.prop},{at:700,a:{phase:1,agent:2,arousal:0},note:QN.ket,pearl:QP.ket},{at:1650,a:{phase:3,agent:[0,2],arousal:0},note:QN.emerge+' The ketamine was stopped earlier, so the agent now is mainly propofol.',pearl:QP.emerge+' The ketamine was stopped earlier, so the agent now is mainly propofol.'}],
 emgtrap:[{at:510,a:{phase:1,pattern:1,action:1},note:QN.emg},{at:625,a:{phase:1,pattern:1,action:1},note:QN.diathermy},{at:1280,a:{phase:3,pattern:0,action:0},note:QN.emergeClean}],
 elderbs:[{at:360,a:{phase:1,pattern:2,action:[0,1]},note:QN.elderWeak},{at:540,a:{phase:2,pattern:2,action:2},note:QN.elderBs},{at:1280,a:{phase:3,pattern:0,action:0},note:QN.emerge}],
 bilatasym:[{at:350,a:{phase:1,pattern:0,action:0},note:QN.bilatBase},{at:580,a:{phase:1,pattern:3,action:3},note:QN.bilatAsym},{at:1320,a:{phase:3,pattern:0,action:0},note:QN.bilatEmerge}]};
const qz={on:false,case:null,done:new Set(),i:-1,score:0,max:0,log:[],snaps:{},open:false,ended:false,seed:0,letters:{},debrief:null};
let qzDebriefSync=null;
function qzFmt(sec){const s=Math.max(0,Math.round(sec)),m=Math.floor(s/60),r=s%60;return `${String(m).padStart(2,'0')}:${String(r).padStart(2,'0')}`;}
// ----- the strip: Quiz key and the optional workshop banners -----
const quizBtn=document.createElement('button');quizBtn.type='button';quizBtn.id='quizBtn';quizBtn.className='ws-quiz';quizBtn.textContent='Quiz';
quizBtn.setAttribute('aria-pressed','false');quizBtn.title='Quiz: blinded case with questions at checkpoints';wsStrip.append(quizBtn);
if(WS_PAGE||wsParams.get('workshop')==='1'){const b=document.createElement('div');b.className='ws-banner';b.id='wsBanner';
 b.innerHTML='<span class="ws-org"><abbr title="Ng Teng Fong General Hospital">NTFGH</abbr></span><span class="ws-org"><abbr title="National University Health System">NUHS</abbr></span>'+
  `<span class="ws-title"><b>EEG workshop</b> Blinded BIS DSA &amp; SEF95 interpretation · case simulator</span>`;
 wsStrip.prepend(b);workspace.dataset.workshop='on';}
// ----- the card -----
const qCard=document.createElement('section');qCard.id='quizCard';qCard.className='quiz-card';qCard.hidden=true;
qCard.setAttribute('role','dialog');qCard.setAttribute('aria-modal','false');qCard.setAttribute('aria-labelledby','quizTitle');
if(WS_PAGE)workspace.append(qCard);
else{
 const notes=$('observationNotes'),sim=notes.parentElement;
 notes.prepend(qCard);
 // Mobile presentation moves the notes into the teaching sheet. Keep the quiz in the simulator.
 new MutationObserver(()=>{
  const dock=notes.parentElement===sim?notes:sim;
  if(qCard.parentElement!==dock){
   if(dock===notes)notes.prepend(qCard);
   else sim.append(qCard);
   if(!qCard.hidden)qzShow();
  }
 }).observe(sim,{childList:true});
}
const qHide=document.createElement('p');qHide.className='quiz-hidden';qHide.id='quizHidden';qHide.textContent='Drug details are hidden during the quiz.';$('pumpCtl').after(qHide);
const qEsc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
// in the quiz the case menu shows neutral names (Case A, B...) so it gives no drug away; the real names come back after Check
// answers (until Continue) and when the case ends
// the letters are shuffled each time the quiz is turned on (QA pass, 25 Nov 2026: fixed letters gave the mapping away after one
// reveal); while neutral the menu lists the cases in letter order
function qzShuffle(seed){qz.seed=seed;let a=seed>>>0||1;const rnd=()=>{a=(a+0x6D2B79F5)>>>0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
 const ids=Object.keys(CASES);for(let i=ids.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]];}
 qz.letters={};ids.forEach((id,i)=>qz.letters[id]=String.fromCharCode(65+i));}
qzShuffle(1+Math.floor(Math.random()*9999));
const qzLetter=id=>`Case ${qz.letters[id]||'?'}`;
function qzNames(){const neutral=qz.on&&(qz.case?workspace.dataset.quiz==='on':!qz.ended),order=Object.keys(CASES);
 const opts=[...caseSel.options].filter(o=>CASES[o.value]);
 for(const o of opts){const t=neutral?qzLetter(o.value):CASES[o.value].label;if(o.textContent!==t)o.textContent=t;}
 const key=o=>neutral?qz.letters[o.value]:order.indexOf(o.value),sorted=opts.slice().sort((a,b)=>key(a)<key(b)?-1:1);
 if(sorted.some((o,i)=>o!==opts[i])){const v=caseSel.value;for(const o of sorted)caseSel.append(o);caseSel.value=v;}}
function qzUI(){quizBtn.setAttribute('aria-pressed',String(qz.on));workspace.dataset.quiz=qz.on&&qz.case?'on':'off';qzNames();
 // the address bar shows no case or quiz once a quiz case runs (QA pass: the case id gave the answer away on the presenter's screen);
 // deep links still work on load
 try{const u=new URL(location.href);if(qz.on&&qz.case){u.searchParams.delete('quiz');u.searchParams.delete('case');}else if(qz.on)u.searchParams.set('quiz','1');else u.searchParams.delete('quiz');
  history.replaceState(null,'',u);}catch(e){}
 qzLocks();}
function qzReset(id){qz.case=id;qz.ended=false;qz.done=new Set();qz.i=-1;qz.score=0;qz.max=0;qz.log=[];qz.snaps={};qz.debrief=null;qzClose();}
function qzClose(){const returnToMonitor=!WS_PAGE&&!qCard.hidden;qz.open=false;qz.debrief=null;qzDebriefSync=null;delete qCard.dataset.mode;qCard.hidden=true;qCard.innerHTML='';if(workspace.dataset.quiz==='reveal')workspace.dataset.quiz='on';qzNames();qzLocks();
 if(returnToMonitor)stage.scrollIntoView({block:'nearest'});}
const qzOk=(c,v)=>Array.isArray(c)?c.includes(v):c===v;
function qzNextTarget(fromT,toT,holdAtDue){if(!qz.case||qz.open||!story||story.case!==qz.case)return null;
 const cps=QUIZ[qz.case]||[];let best=null;
 for(let i=0;i<cps.length;i++){
  const cpT=story.t0+cps[i].at;
  if(holdAtDue&&!qz.done.has(i)&&cpT<=fromT+1e-9)return fromT;
  if(!qz.snaps[i]&&cpT>fromT+1e-9&&cpT<=toT+1e-9&&(best==null||cpT<best))best=cpT;
 }
 return best;}
function qzCaptureDue(){if(!qz.case||!story||story.case!==qz.case||typeof tlCaptureExact!=='function')return;
 const t=simT-story.t0,cps=QUIZ[qz.case]||[];
 for(let i=0;i<cps.length;i++){
  if(!qz.snaps[i]&&t>=cps[i].at-1e-6&&t<=cps[i].at+0.5)qz.snaps[i]=tlCaptureExact();
 }}
function qzAsk(i){const cp=QUIZ[qz.case][i];qz.i=i;qz.open=true;
 if(qz.snaps[i]&&Math.abs(simT-qz.snaps[i].t)>1e-6&&typeof tlRestoreExact==='function'){
  tlRestoreExact(qz.snaps[i],{pause:true,bypassLock:true,silent:true});
 }else{
  if(!paused)$('pause').click();
  if(!qz.snaps[i]&&typeof tlCaptureExact==='function')qz.snaps[i]=tlCaptureExact();
  if(typeof tlDraw==='function')tlDraw();
 }
 qzLocks();
 const n=QUIZ[qz.case].length;
 qCard.innerHTML=`<h2 id="quizTitle" tabindex="-1">Checkpoint ${i+1} of ${n}</h2><p class="quiz-lead">Read the DSA, SEF95 and raw EEG. The index is hidden.</p><form id="quizForm">`+
  Object.keys(cp.a).map(q=>`<fieldset><legend>${QZ_ASK[q]}</legend>${QZ_OPTS[q].map((o,j)=>`<label><input type="radio" name="q_${q}" value="${j}"> ${qEsc(o).replace('dexmedetomidine','dexmede\u00ADtomidine')}</label>`).join('')}</fieldset>`).join('')+
  `<div class="quiz-actions"><button type="submit" id="quizCheck">Check answers</button></div></form>`;
 const f=$('quizForm');f.addEventListener('submit',e=>{e.preventDefault();qzMark(cp,f);});
 qzShow();$('quizTitle').focus({preventScroll:true});} // the heading, not the first answer (it looked chosen)
function qzMark(cp,f){const res=[];let got=0;
 for(const [q,c] of Object.entries(cp.a)){const el=f.querySelector(`input[name=q_${q}]:checked`),v=el?+el.value:null,ok=v!=null&&qzOk(c,v);if(ok)got++;
  res.push({q,ok,your:v==null?'No answer':QZ_OPTS[q][v],right:(Array.isArray(c)?c:[c]).map(j=>QZ_OPTS[q][j]).join(' or ')});}
 workspace.dataset.quiz='reveal';qzNames(); // the answer shows the drug details (pump panel) and case names until the case continues
 const col=COLS[COLS.length-1]||{},bis=col.bis==null?'--':Math.round(col.bis),sef=col.sef==null?'--':Math.round(col.sef);
 let bisLine=`Hidden BIS <b id="quizBis">${bis}</b> · SEF95 ${sef} Hz`;
 if(typeof ADV!=='undefined'&&ADV.ch===4&&R.COLS.length){
  const cr=R.COLS[R.COLS.length-1],bisR=cr.bis==null?'--':Math.round(cr.bis),sefR=cr.sef==null?'--':Math.round(cr.sef);
  const t=a=>{const x=a.slice(-30);return x.reduce((m,q)=>m+q.tp,0)/Math.max(1,x.length);},pl=Math.pow(10,t(HIST)/10),pr=Math.pow(10,t(R.HIST)/10),as=Math.round(100*Math.abs(pl-pr)/(pl+pr+1e-9));
  bisLine=`Hidden BIS L <b id="quizBis">${bis}</b> · R <b>${bisR}</b> · SEF95 ${sef}/${sefR} Hz · ASYM ${as}%`;
 }else{
  if(col.bsr>=5)bisLine+=` · SR ${Math.round(col.bsr)}%`;
  if(col.emg>=48||col.sqi<50)bisLine+=` · EMG ${Math.round(col.emg)} dB · SQI ${col.sqi}%`;
 }
 qz.score+=got;qz.max+=res.length;qz.log.push({i:qz.i,at:cp.at,got,of:res.length,res,bis,sef,note:cp.note,pearl:cp.pearl||cp.note});
 qCard.innerHTML=`<h2 id="quizTitle">Checkpoint ${qz.i+1}: ${got} of ${res.length}</h2><ul class="quiz-res">`+
  res.map(r=>`<li class="${r.ok?'ok':'no'}"><b>${QZ_ASK[r.q]}</b> ${r.ok?'Correct':'Not quite'}: ${qEsc(r.right)}${r.ok?'':` <span>(you: ${qEsc(r.your)})</span>`}</li>`).join('')+
  `</ul><p class="quiz-bis">${bisLine}</p><p class="quiz-case" id="quizCase">${qzLetter(qz.case)} is ${qEsc(CASES[qz.case].label)}</p>`+
  qzEvents(qz.i)+`<p class="quiz-note">${qEsc(cp.note)}</p>`+
  `<div class="quiz-actions"><button type="button" id="quizNext">Continue the case</button></div>`;
 qzLocks();qzShow();$('quizNext').onclick=()=>{qzClose();if(paused)$('pause').click();};$('quizNext').focus({preventScroll:true});}
// the case's step captions are hidden during the quiz (they named the phase: "Relaxant given", "Surgery continues"); the answer
// lists the ones since the last checkpoint
function qzEvents(i){const cps=QUIZ[qz.case]||[],from=i>0?cps[i-1].at:-1,to=cps[i].at,steps=(story&&story.case===qz.case&&story.steps)||CASES[qz.case].steps;
 const caps=steps.filter(s=>s.at>from&&s.at<=to&&s.cap).map(s=>`<li>${qEsc(s.cap)}</li>`);
 return caps.length?`<div class="quiz-events"><b>What happened</b><ul id="quizEvents">${caps.join('')}</ul></div>`:'';}
// Bring the main-page checkpoint into view from its heading. The workshop dock prioritizes Check answers.
function qzShow(){qCard.hidden=false;
 if(!WS_PAGE){
  qCard.scrollIntoView({block:'nearest'});
  $('quizTitle').scrollIntoView({block:'nearest'});
  return;
 }
 qCard.scrollTop=0;const col=qCard.closest('.panel');if(col)col.scrollTop=0;if(innerWidth<=560)stage.scrollIntoView({block:'start'});
 requestAnimationFrame(()=>{const b=qCard.querySelector('#quizForm .quiz-actions');if(b&&b.getBoundingClientRect().bottom>innerHeight)b.scrollIntoView({block:'nearest'});});}
function qzDebriefValid(){
 if(!qz.debrief||qz.debrief.t0==null)return false;
 if(TL.t0!==qz.debrief.t0)return false;
 const first=TL.snaps[0];
 return !!(first&&first.t===qz.debrief.t0&&first.story?.case===qz.debrief.id);
}
function qzSummary(){const id=qz.case,cps=QUIZ[id]||[],n=cps.length,label=CASES[id]?.label||'',caseT0=TL.t0;qz.open=true;
 const line=qz.max?`You scored ${qz.score} of ${qz.max}.`:'No checkpoints answered.';
 const items=cps.map((cp,i)=>{
  const entry=qz.log.find(x=>x.i===i),tLabel=qzFmt(cp.at);
  const state=entry?(entry.got===entry.of?'ok':'partial'):'skipped';
  const badge=entry?`${entry.got}/${entry.of}`:'Skipped';
  const ansHtml=entry
   ?`<ul class="quiz-cp-ans">${entry.res.map(r=>{
     if(r.ok){
      const meta=r.your===r.right?'(correct)':`(expected: ${qEsc(r.right)})`;
      return `<li class="ok"><b>${QZ_SHORT[r.q]}:</b> ${qEsc(r.your)} <span class="quiz-ans-meta">${meta}</span></li>`;
     }
     return `<li class="no"><b>${QZ_SHORT[r.q]}:</b> You: ${qEsc(r.your)} · Expected: <b>${qEsc(r.right)}</b></li>`;
    }).join('')}</ul>`+(entry.bis!=='--'?`<p class="quiz-cp-metrics">At checkpoint: BIS ${qEsc(entry.bis)} · SEF95 ${qEsc(entry.sef)} Hz</p>`:'')
   :`<p class="quiz-cp-skip">Skipped during case</p><ul class="quiz-cp-ans">${Object.entries(cp.a).map(([q,c])=>
     `<li><b>${QZ_SHORT[q]}:</b> Expected: <b>${qEsc((Array.isArray(c)?c:[c]).map(j=>QZ_OPTS[q][j]).join(' or '))}</b></li>`).join('')}</ul>`;
  return `<li class="quiz-cp ${state}" data-cp="${i}">`+
   `<div class="quiz-cp-head"><div class="quiz-cp-meta"><strong>Checkpoint ${i+1}</strong><span class="quiz-cp-time">${tLabel}</span><span class="quiz-cp-badge ${state}">${badge}</span></div>`+
   `<button type="button" class="quiz-jump" data-cp="${i}" data-at="${cp.at}" aria-pressed="false" aria-label="Jump timeline to Checkpoint ${i+1} at ${tLabel}">Jump to ${tLabel}</button></div>`+
   ansHtml+`<p class="quiz-pearl">${qEsc(cp.pearl||cp.note)}</p></li>`;
 }).join('');
 qCard.dataset.mode='debrief';
 qCard.innerHTML=`<h2 id="quizTitle" tabindex="-1">Case complete</h2><p class="quiz-lead">${qz.letters[id]?qEsc(qzLetter(id))+': ':''}${qEsc(label)}</p><p class="quiz-score" id="quizScore">${line}</p>`+
  (qz.log.length<n?`<p class="quiz-note">${n-qz.log.length} checkpoint(s) were skipped (the timeline jumped past them).</p>`:'')+
  `<div class="quiz-jump-bar" id="quizJumpBar" hidden><span id="quizJumpText" role="status" aria-live="polite"></span><button type="button" class="quiz-replay" id="quizReplayBtn">Replay</button></div>`+
  (items?`<ol class="quiz-debrief" id="quizDebrief">${items}</ol>`:'')+
  `<p class="quiz-note">Synthetic teaching simulation only — not validated clinical device output or dosing advice. Real patients vary; tap Reveal to see the index again.</p>`+
  `<div class="quiz-actions"><button type="button" id="quizAgain">Play again</button><button type="button" id="quizDone">Close</button></div>`;
 qz.case=null;qz.ended=true;qz.debrief={id,t0:caseT0,activeCp:-1,cpKey:null,cpSnaps:Object.assign({},qz.snaps),snaps:TL.snaps.slice(),events:TL.events.slice(),max:TL.max,histL:HIST.slice(),histR:R.HIST.slice(),pumpHist:typeof PUMP!=='undefined'?PUMP.hist.slice():[]};
 const syncJumpBar=()=>{
  if(qz.debrief&&!qzDebriefValid()){qzClose();return;}
  const bar=$('quizJumpBar'),txt=$('quizJumpText'),btn=$('quizReplayBtn');
  if(!bar||!qz.debrief||qz.debrief.activeCp<0)return;
  const cpIdx=qz.debrief.activeCp,cp=cps[cpIdx];if(!cp)return;
  const tLabel=qzFmt(cp.at);bar.hidden=false;
  if(TL.busy){
   txt.textContent=`Jumping to Checkpoint ${cpIdx+1} (${tLabel})…`;
  }else{
   const now=Math.max(0,Math.round(simT-qz.debrief.t0)),nowLabel=qzFmt(now);
   const onCase=story&&story.case===qz.debrief.id;
   const matchIdx=onCase?cps.findIndex((c,k)=>Math.abs(now-c.at)<=1&&(k!==cpIdx||qz.debrief.cpKey==null||tlKey()===qz.debrief.cpKey)):-1;
   qCard.querySelectorAll('.quiz-cp').forEach((li,k)=>li.classList.toggle('active',k===matchIdx));
   qCard.querySelectorAll('.quiz-jump').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.cp===matchIdx)));
   if(paused)txt.textContent=matchIdx>=0?`Paused at Checkpoint ${matchIdx+1} (${qzFmt(cps[matchIdx].at)})`:`Paused at ${nowLabel}`;
   else txt.textContent=matchIdx>=0?`Playing from Checkpoint ${matchIdx+1} (${qzFmt(cps[matchIdx].at)})`:`Playing at ${nowLabel}`;
  }
  if(btn){btn.disabled=!!TL.busy;btn.textContent=paused?'Replay':'Pause';btn.setAttribute('aria-pressed',String(!paused));}
 };
 qzDebriefSync=syncJumpBar;
 qCard.querySelectorAll('.quiz-jump').forEach(btn=>btn.addEventListener('click',()=>{
  if(TL.busy||TL.lock)return;
  if(!qzDebriefValid()){qzClose();return;}
  const cpIdx=+btn.dataset.cp,at=+btn.dataset.at;
  qz.debrief.activeCp=cpIdx;qz.debrief.cpKey=null;
  qCard.querySelectorAll('.quiz-cp').forEach((li,k)=>li.classList.toggle('active',k===cpIdx));
  qCard.querySelectorAll('.quiz-jump').forEach(b=>{b.setAttribute('aria-pressed',String(+b.dataset.cp===cpIdx));b.disabled=true;});
  if(stage&&stage.getBoundingClientRect().top<0)stage.scrollIntoView({block:'start'});
  const snap=qz.debrief.cpSnaps&&qz.debrief.cpSnaps[cpIdx]||null;
  const started=tlJump(qz.debrief.t0+at,{pause:true,snap,restore:qz.debrief,onDone:()=>{
   if(qz.debrief)qz.debrief.cpKey=tlKey();
   qCard.querySelectorAll('.quiz-jump').forEach(b=>{b.disabled=false;});
   syncJumpBar();
  }});
  syncJumpBar();
  if(!started){qCard.querySelectorAll('.quiz-jump').forEach(b=>{b.disabled=false;});syncJumpBar();}
 }));
 $('quizReplayBtn').addEventListener('click',()=>{if(TL.busy)return;if(!qzDebriefValid()){qzClose();return;}const p=$('pause');if(p)p.click();syncJumpBar();});
 qzUI();qzShow();
 $('quizAgain').onclick=()=>{qzClose();startCase(id);};$('quizDone').onclick=()=>qzClose();$('quizTitle').focus({preventScroll:true});}
// start a case with the quiz: blinded, drug details hidden, checkpoints armed
const startCasePlain=startCase;
startCase=function(id){const ok=startCasePlain(id);if(ok&&qz.on){qzReset(id);setBlind(true);qzUI();$('storyCap').textContent='';}else if(ok){qzReset(null);qzUI();storyCapRefresh();}return ok;};
function setQuiz(on){if(on&&!qz.on)qzShuffle(1+Math.floor(Math.random()*9999));qz.on=!!on;qzUI();if(qz.on){if(story?.case)startCase(story.case);}else{qzReset(null);qzUI();storyCapRefresh();}}
// the case's step captions are hidden in a quiz case (QA pass, 25 Nov 2026: "Relaxant given", "Surgery continues" and the step
// count gave answers away); app.js runStory asks this
function capHidden(){return qz.on&&!!qz.case;}
quizBtn.addEventListener('click',()=>setQuiz(!qz.on));
// checkpoints: pause when the case reaches one. A checkpoint is never asked against later EEG (QA pass, 25 Nov 2026: a timeline
// jump asked an old question): the timeline is locked in a quiz case, a jump that passes one marks it skipped (TL.onJump), and
// one passed more than 20 sim s ago is skipped too
// checked every frame, so at 60x a checkpoint fires within about a sim second of its time
const qzTick=()=>{if(!qz.case||qz.open||TL.busy)return;
 if(!story||story.case!==qz.case){qzSummary();return;}
 const t=simT-story.t0,cps=QUIZ[qz.case]||[];let last=-1;
 cps.forEach((c,i)=>{if(c.at<=t&&!qz.done.has(i)){qz.done.add(i);if(t-c.at<=20)last=i;}});
 if(last>=0)qzAsk(last);};
(function qzLoop(){requestAnimationFrame(qzLoop);qzTick();})();
qCard.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();}});
TL.onJump=()=>{if(qz.case&&story&&story.case===qz.case){const t=simT-story.t0;(QUIZ[qz.case]||[]).forEach((c,i)=>{if(c.at<=t)qz.done.add(i);});}if(qzDebriefSync)qzDebriefSync();};
// a quiz deep link: the case started (cases.js) before the quiz was armed, so clear its first caption
if(wsParams.get('quiz')==='1'){qz.on=true;qzUI();if(story?.case){qzReset(story.case);setBlind(true);qzUI();$('storyCap').textContent='';}}
// ----- locks (QA pass, 25 Nov 2026) -----
// questions on screen: no Reveal or Blind key (they showed the hidden BIS); a checkpoint card open: the case waits for Continue
// (no play, speed, timeline or case change); a quiz case running: no Induce or Emerge (they ended the scripted case) and no
// timeline jumps
function qzAsking(){return qz.open&&!!qz.case&&workspace.dataset.quiz!=='reveal';}
function qzAtCp(){return qz.open&&!!qz.case;}
function qzRunning(){return qz.on&&!!qz.case;}
function qzLock(el,off,why,otherwiseDisabled=false){if(!el)return;
 if(!('t0' in el.dataset))el.dataset.t0=el.title||'';
 const disabled=off||otherwiseDisabled,title=off?why:el.dataset.t0;
 if(el.disabled!==disabled)el.disabled=disabled;
 if(el.title!==title)el.title=title;}
function qzLocks(){const ask=qzAsking(),cp=qzAtCp(),run=qzRunning();
 qzLock(revealBtn,ask,'Answer the checkpoint first');qzLock(blindBtn,ask,'Answer the checkpoint first');
 const wait='Continue the case from the quiz card';
 qzLock($('pause'),cp,wait);document.querySelectorAll('#speedSeg button').forEach(b=>qzLock(b,cp,wait));qzLock($('playSpeed'),cp,wait);
 qzLock(caseSel,cp,wait);qzLock(quizBtn,cp,wait);
 const scripted='The quiz case is scripted';
 qzLock($('induceBtn'),run,scripted);qzLock($('wakeBtn'),run,scripted);qzLock($('storyBtn'),run,scripted);
 const tl=run||cp;
 // Keep the readouts and the disclosure available on reveal, and preserve the model/patient lock after delivery.
 pumpBox.querySelectorAll('button, input, select').forEach(el=>qzLock(el,tl,scripted,PUMP.mg>0&&pumpSetupIds.includes(el.id)));
 document.querySelectorAll('#wsStates button, #clinicalStates button').forEach(el=>qzLock(el,tl,scripted));
 const exOpts=$('exampleOptions');if(exOpts)exOpts.querySelectorAll('input, button, select').forEach(el=>qzLock(el,tl,scripted,el.id==='stimBtn'&&TL.busy));
 qzLock($('examplePlay'),tl,scripted,TL.busy);
 const wsEv=$('wsEvents');
 if(wsEv){const wasLocked=wsEv.dataset.locked==='on';if(tl&&!wasLocked)wsEv.open=false;wsEv.dataset.locked=tl?'on':'off';
  wsEv.classList.toggle('locked',tl);wsEv.querySelectorAll('button, input, select').forEach(el=>qzLock(el,tl,scripted));}
 TL.lock=tl;qzLock($('timeScrub'),tl||TL.busy,'The timeline is locked during the quiz');document.querySelectorAll('#tBtns button').forEach(b=>qzLock(b,tl,'The timeline is locked during the quiz'));
 $('tLine')?.classList.toggle('locked',tl);
 if(typeof wsEventsSync==='function')wsEventsSync();
 if(qzDebriefSync)qzDebriefSync();}
$('pause')?.addEventListener('click',()=>{if(qzDebriefSync)qzDebriefSync();});
{const sb=setBlind,sr=setReveal;setBlind=function(on){if(qzAsking())return;return sb(on);};setReveal=function(on){if(qzAsking())return;return sr(on);};}
setInterval(qzLocks,250);qzLocks();
