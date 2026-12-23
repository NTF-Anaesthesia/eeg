// Workshop case files (25 Nov 2026): scripted, synthetic cases run on the story mechanism (app.js runStory) with the TCI pump
// (pump.js) as the drug source. Each step: at (sim s from the case start), pump (pumpSet fields), stim (stimulus kind), act
// (a function: relaxant, reversal), cap (caption, the teaching line), ev (a neutral event line; since 25 Nov 2026 the caption
// is the teaching line outside the quiz and hidden in it, so ev is kept only as a short label). A case starts at 5x unless
// the user has picked a speed (window.speedPicked).
// Loaded after pump.js. Deep link: ?case=<id> (with ?blind=1 for blinded reading; quiz checkpoints live in quiz.js).
// Patterns follow the engine's rules (app.js): surgical stimulus = 100 s; 'alpha' dips the alpha band, 'beta' adds 18-Hz activity
// (García 2021, Hight 2019); remifentanil blunts it; ketamine adds fast activity and can raise BIS without lightening.
// Induction goes deep for laryngoscopy, then the target comes down at 170 s (owner, 25 Nov 2026). The "Opioid on board" box is
// off in the cases: they give their own remifentanil, and a background opioid would blunt the incision they teach.
// Synthetic teaching simulation only — not validated clinical device output or dosing advice; requires anaesthetist clinical sign-off.
// Literature informing the workshop trap cases (verified references only):
//  - Purdon PL et al., Br J Anaesth 2015;115(Suppl 1):i46-i57 (PMID 26174300): ageing brain EEG attenuation, weaker/slower alpha, burst suppression vulnerability
//  - Schuller PJ et al., Br J Anaesth 2015;115(Suppl 1):i95-i103 (PMID 26174308, DOI 10.1093/bja/aev072): EMG contamination & neuromuscular blockade effects on BIS
//  - Bruhn J et al., J Clin Monit Comput 2000;16:593-6 (DOI 10.1023/a:1012216600170): BIS behaviour during burst suppression (SR)
// relaxant: the page's 'on' mode holds a full block through surgery (no facial EMG); reversal returns to 'off'
const caseOwnedMods={elderly:false,emg:false,diathermy:false,asym:false,nmb:false};
let casePrevCh=null,caseChAuto=false,casePrevPt=null;
function ownCaseMod(k,on){if(k in caseOwnedMods)caseOwnedMods[k]=!!on;}
function clearCaseOwnedFlags(){for(const k in caseOwnedMods)caseOwnedMods[k]=false;}
const relax=()=>{caseOwnedMods.nmb=true;setNmb('on');},reverse=()=>{caseOwnedMods.nmb=false;setNmb('off');};
function setCaseMods(o){for(const [k,id] of SMODS)if(k in o){mods[k]=!!o[k];caseOwnedMods[k]=mods[k];if($(id))$(id).checked=mods[k];}if('elderly' in o){mods.elderly=!!o.elderly;caseOwnedMods.elderly=mods.elderly;if($('mElder'))$('mElder').checked=mods.elderly;}if(typeof wsEventsSync==='function')wsEventsSync();}
function setCaseAsym(a){caseOwnedMods.asym=!!a;if(typeof setAsym==='function')setAsym(a);else mods.asym=a;}
function restoreCaseView(){if(casePrevCh==null)return;const target=casePrevCh;casePrevCh=null;
 if(typeof ADV!=='undefined'&&ADV.ch!==target){const b=document.querySelector(`#channelChoice [data-ch="${target}"]`);
  if(mon.skin==='advance'&&b){caseChAuto=true;try{b.click();}finally{caseChAuto=false;}}
  else{ADV.ch=target;ADV.hc=null;ADV.chartKey=null;}}}
function pumpHasDrug(){return typeof PUMP!=='undefined'&&PUMP.on&&(PUMP.mg>0||PUMP.k.tot>0||PUMP.x.tot>0||PUMP.sevoEt>0||PUMP.remi>0);}
function clearCaseMods(opts){let ch=false;
 if(caseOwnedMods.elderly){caseOwnedMods.elderly=false;if(mods.elderly){mods.elderly=false;if($('mElder'))$('mElder').checked=false;ch=true;}}
 for(const [k,id] of SMODS)if(caseOwnedMods[k]){caseOwnedMods[k]=false;if(mods[k]){mods[k]=false;if($(id))$(id).checked=false;ch=true;}}
 if(caseOwnedMods.asym){caseOwnedMods.asym=false;if(mods.asym){if(typeof setAsym==='function')setAsym('');else mods.asym='';ch=true;}}
 if(caseOwnedMods.nmb){caseOwnedMods.nmb=false;if(mods.nmbMode==='on'){nmReset();mods.nmbK=0;mods.nmb=false;if(typeof setNmb==='function')setNmb('off');else mods.nmbMode='off';ch=true;}}
 if(casePrevPt&&typeof PUMP!=='undefined'&&!pumpHasDrug()){PUMP.pt=Object.assign({},casePrevPt);casePrevPt=null;if(typeof pumpModes==='function')pumpModes();if(typeof pumpApply==='function')pumpApply();if(typeof pumpUI==='function')pumpUI();ch=true;}
 if(!opts?.keepView)restoreCaseView();
 if(ch){applyTarget();dirty=true;if(typeof wsEventsSync==='function')wsEventsSync();if(typeof syncLearning==='function')syncLearning();}}
document.querySelectorAll('#channelChoice button').forEach(b=>b.addEventListener('click',()=>{if(!caseChAuto)casePrevCh=null;}));
if(typeof pumpPatientIds!=='undefined')for(const id of pumpPatientIds)if($(id))$(id).addEventListener('change',()=>{casePrevPt=null;});
const CASES={
 tci:{label:'Propofol TCI: induction to emergence',pt:{sex:'M',age:45,height:172,weight:72},model:'schnider',steps:[
  {at:0,pump:{target:0},cap:'Awake baseline before induction. Note the raw EEG, the DSA and SEF95.',ev:'Awake baseline.'},
  {at:40,pump:{target:6},cap:'Induction: propofol TCI, Schnider effect-site target 6 µg/ml, deep for laryngoscopy. The pump runs fast, then the effect site catches up; slow-delta and alpha power build.',ev:'Induction.'},
  {at:110,act:relax,cap:'Relaxant given after loss of consciousness.',ev:'Relaxant given.'},
  {at:170,pump:{target:4},cap:'Intubated: target down to 4 µg/ml.',ev:'Target lowered.'},
  {at:360,pump:{target:3.5},cap:'Maintenance at 3.5 µg/ml: the alpha and slow-delta bands are steady, SEF95 is low.',ev:'Maintenance.'},
  {at:600,stim:'alpha',cap:'Skin incision. Watch the alpha band: it weakens while the hypnotic target is unchanged (alpha dropout).',ev:'Skin incision.'},
  {at:650,stim:'beta',cap:'The stimulation continues: faster activity grows and SEF95 rises. Consistent with nociceptive arousal; check the clinical signs too.',ev:'Surgery continues.'},
  {at:700,pump:{target:4,remi:3},cap:'Treated: remifentanil 3 ng/ml and propofol back to 4 µg/ml. The response is blunted and the alpha band returns.',ev:'Treatment given.'},
  {at:960,pump:{target:3.5},cap:'Steady maintenance again.',ev:'Maintenance continues.'},
  {at:1080,pump:{target:0,remi:0},act:reverse,cap:'Emergence: pump stopped, relaxant reversed. The alpha band fades and slows, faster activity returns and SEF95 climbs as the effect site falls.',ev:'Anaesthetic stopped; relaxant reversed.'},
  {at:1800,end:true,cap:'Case complete. Drag the timeline back to compare induction, incision and emergence.',ev:'Case complete.'}]},
 sevo:{label:'Sevoflurane: induction to emergence',pt:{sex:'F',age:45,height:162,weight:60},model:'schnider',steps:[
  {at:0,pump:{target:0},cap:'Awake baseline before induction.',ev:'Awake baseline.'},
  {at:40,pump:{sevoEt:2.4},cap:'Induction with sevoflurane (end-tidal 2.4%, about 1.4 MAC at 45 years). Alpha and slow-delta power build; sevoflurane also adds theta around 5 Hz.',ev:'Induction.'},
  {at:120,act:relax,cap:'Relaxant given after loss of consciousness.',ev:'Relaxant given.'},
  {at:300,pump:{sevoEt:1.8},cap:'Maintenance at end-tidal 1.8% (about 1 MAC): broad alpha and slow-delta with theta between them.',ev:'Maintenance.'},
  {at:560,stim:'alpha',cap:'Skin incision. The alpha band weakens at an unchanged end-tidal concentration.',ev:'Skin incision.'},
  {at:610,stim:'beta',cap:'Stimulation continues: faster activity grows and SEF95 rises.',ev:'Surgery continues.'},
  {at:660,pump:{sevoEt:2.2,remi:3},cap:'Treated: remifentanil 3 ng/ml and end-tidal sevoflurane up to 2.2%.',ev:'Treatment given.'},
  {at:900,pump:{sevoEt:1.8},cap:'Steady maintenance again.',ev:'Maintenance continues.'},
  {at:1020,pump:{sevoEt:0,remi:0},act:reverse,cap:'Emergence: vaporiser off, relaxant reversed. Theta and alpha fade, faster activity returns and SEF95 climbs.',ev:'Anaesthetic stopped; relaxant reversed.'},
  {at:1800,end:true,cap:'Case complete. Drag the timeline back to compare the phases.',ev:'Case complete.'}]},
 propket:{label:'Propofol + ketamine: a high BIS that is not emergence',pt:{sex:'M',age:50,height:175,weight:80},model:'schnider',steps:[
  {at:0,pump:{target:0},cap:'Awake baseline before induction.',ev:'Awake baseline.'},
  {at:40,pump:{target:6},cap:'Induction: propofol TCI, effect-site target 6 µg/ml, deep for laryngoscopy.',ev:'Induction.'},
  {at:110,act:relax,cap:'Relaxant given after loss of consciousness.',ev:'Relaxant given.'},
  {at:170,pump:{target:4},cap:'Intubated: target down to 4 µg/ml.',ev:'Target lowered.'},
  {at:360,pump:{target:3.5},cap:'Maintenance at 3.5 µg/ml: alpha and slow-delta bands, BIS in the usual range.',ev:'Maintenance.'},
  {at:480,pump:{ketBolus:0.5,ketInf:0.5},cap:'Ketamine added: 0.5 mg/kg bolus, then 0.5 mg/kg/h (Domino model Ce on the pump). Fast beta-gamma activity appears, alpha weakens, SEF95 and BIS rise, at the same propofol target.',ev:'Drug given.'},
  {at:780,pump:{ketInf:0},cap:'Ketamine infusion stopped: its effect wears off over several minutes and the propofol pattern returns.',ev:'Drug stopped.'},
  {at:1200,pump:{target:0},act:reverse,cap:'Emergence: pump stopped, relaxant reversed.',ev:'Anaesthetic stopped; relaxant reversed.'},
  {at:1800,end:true,cap:'Case complete. Compare the ketamine period with emergence: both raise BIS and SEF95, but the DSA differs.',ev:'Case complete.'}]},
 propdex:{label:'Propofol + dexmedetomidine',pt:{sex:'F',age:60,height:160,weight:65},model:'schnider',steps:[
  {at:0,pump:{target:0},cap:'Awake baseline before induction.',ev:'Awake baseline.'},
  {at:40,pump:{target:5},cap:'Induction: propofol TCI, effect-site target 5 µg/ml for laryngoscopy (an older patient).',ev:'Induction.'},
  {at:110,act:relax,cap:'Relaxant given after loss of consciousness.',ev:'Relaxant given.'},
  {at:170,pump:{target:3.5},cap:'Intubated: target down to 3.5 µg/ml.',ev:'Target lowered.'},
  {at:360,cap:'Maintenance at 3.5 µg/ml: alpha and slow-delta bands.',ev:'Maintenance.'},
  {at:420,pump:{dexLoad:1,dexInf:0.5},cap:'Dexmedetomidine added: 1 µg/kg over 10 min, then 0.5 µg/kg/h (Hannivoort model Ce on the pump). Its effect builds slowly: more slow activity and spindle-like bursts, a weaker, slower alpha band, faster activity falls.',ev:'Drug given.'},
  {at:1080,pump:{target:2.5},cap:'Propofol target lowered to 2.5 µg/ml with the dexmedetomidine running. Assess the whole picture (DSA, raw EEG, suppression, clinical signs), not one number.',ev:'Maintenance adjusted.'},
  {at:1200,pump:{target:0,dexInf:0},act:reverse,cap:'Emergence: both stopped, relaxant reversed. Dexmedetomidine leaves slowly, so slow activity can linger.',ev:'Anaesthetic stopped; relaxant reversed.'},
  {at:1800,end:true,cap:'Case complete. Drag the timeline back to compare propofol alone with propofol and dexmedetomidine.',ev:'Case complete.'}]},
 emgtrap:{label:'EMG / diathermy trap: high BIS despite adequate GA',pt:{sex:'M',age:48,height:174,weight:76},model:'schnider',steps:[
  {at:0,pump:{target:0},cap:'Awake baseline before induction. Note the raw EEG, DSA, SEF95 and baseline facial EMG.',ev:'Awake baseline.'},
  {at:40,pump:{target:6},cap:'Induction: propofol TCI, Schnider effect-site target 6 µg/ml for laryngoscopy. Slow-delta and alpha power build.',ev:'Induction.'},
  {at:110,act:relax,cap:'Relaxant given after loss of consciousness; facial EMG settles near baseline.',ev:'Relaxant given.'},
  {at:170,pump:{target:4},cap:'Intubated: propofol target lowered to 4 µg/ml.',ev:'Target lowered.'},
  {at:300,pump:{target:3.5},cap:'Steady maintenance at 3.5 µg/ml: classic alpha (8–12 Hz) and slow-delta (<4 Hz) bands, SEF95 near 15 Hz, low EMG.',ev:'Maintenance.'},
  {at:380,act:()=>{reverse();setCaseMods({emg:true});},cap:'Relaxant wears off and frontalis EMG rises while propofol stays at 3.5 µg/ml. EMG climbs above 50 dB and broadband fast power pushes BIS and SEF95 spuriously high — yet the slow-delta and alpha bands remain intact on the DSA.',ev:'Signal change.'},
  {at:560,act:()=>setCaseMods({emg:true,diathermy:true}),cap:'Brief monopolar diathermy interference over elevated EMG: clipping bursts on the raw EEG, broadband vertical stripes on the DSA and falling SQI.',ev:'Interference.'},
  {at:650,act:()=>{setCaseMods({emg:false,diathermy:false});relax();},cap:'Diathermy stops and muscle relaxant is redosed without increasing propofol. EMG and SQI recover and the underlying alpha/slow-delta GA pattern returns cleanly.',ev:'Artefact cleared.'},
  {at:1020,pump:{target:0},act:reverse,cap:'Emergence: propofol stopped, relaxant reversed. Unlike the EMG trap, slow-delta and alpha genuinely fade as Ce falls.',ev:'Anaesthetic stopped; relaxant reversed.'},
  {at:1800,end:true,cap:'Case complete. Compare the EMG/diathermy periods with emergence: during artefact the underlying slow-delta and alpha persist and EMG/SQI warn of contamination.',ev:'Case complete.'}]},
 elderbs:{label:'Frail elderly (>75 y): weak alpha & burst suppression trap',pt:{sex:'F',age:82,height:156,weight:52},model:'schnider',elderly:true,steps:[
  {at:0,pump:{target:0},cap:'Awake baseline in a frail 82-year-old patient: overall EEG amplitude and spectral power are lower than in younger adults.',ev:'Awake baseline.'},
  {at:40,pump:{target:4.5},cap:'Induction: propofol TCI, Schnider effect-site target 4.5 µg/ml for laryngoscopy.',ev:'Induction.'},
  {at:110,act:relax,cap:'Relaxant given after loss of consciousness.',ev:'Relaxant given.'},
  {at:170,pump:{target:3.5},cap:'Maintenance at 3.5 µg/ml: older-brain phenotype with attenuated, slower alpha (~9 Hz) and a dimmer DSA (Purdon et al. 2015). Weak alpha alone is not light anaesthesia.',ev:'Maintenance.'},
  {at:420,pump:{target:4.8},cap:'Trap: chasing the dim DSA with a standard adult target of 4.8 µg/ml pushes this older brain rapidly into burst suppression. Watch SR rise above 0% and flat epochs appear on the raw EEG even while BIS lags or reads in the 30s–40s.',ev:'Target raised.'},
  {at:640,pump:{target:3.4},cap:'Propofol target reduced to 3.4 µg/ml: flat intervals clear, SR returns to 0% and continuous slow-delta with weak older-brain alpha returns.',ev:'Target lowered.'},
  {at:1080,pump:{target:0},act:reverse,cap:'Emergence: propofol stopped, relaxant reversed. Slow-delta fades and physiological faster activity returns.',ev:'Anaesthetic stopped; relaxant reversed.'},
  {at:1800,end:true,cap:'Case complete. Compare weak older-brain alpha at Ce 3.5 with burst suppression at Ce 4.8: always inspect SR and the raw EEG rather than trusting BIS alone.',ev:'Case complete.'}]},
 bilatasym:{label:'Bilateral asymmetry: unilateral carotid hypoperfusion',pt:{sex:'M',age:68,height:170,weight:74},model:'schnider',bi:true,steps:[
  {at:0,pump:{target:0},cap:'Awake baseline on a 4-channel bilateral sensor. Both hemispheres are symmetric and ASYM stays within ±20%.',ev:'Awake baseline.'},
  {at:40,pump:{target:5.5},cap:'Induction: propofol TCI, Schnider effect-site target 5.5 µg/ml. Both hemispheres build symmetric slow-delta and alpha bands.',ev:'Induction.'},
  {at:110,act:relax,cap:'Relaxant given after loss of consciousness.',ev:'Relaxant given.'},
  {at:170,pump:{target:3.5},cap:'Symmetric bilateral maintenance at 3.5 µg/ml: matched Left and Right DSAs, comparable SEF95 and ASYM inside the ±20% band.',ev:'Maintenance.'},
  {at:420,act:()=>setCaseAsym('R'),cap:'Right carotid cross-clamp at unchanged Ce 3.5 µg/ml: Right-sided alpha loss and slowing develop and ASYM shifts prominently toward Left, while the Left hemisphere remains reassuring.',ev:'Hemispheric change.'},
  {at:660,act:()=>setCaseAsym(''),cap:'Perfusion pressure augmented and shunt placed / clamp released: Right alpha recovers, both DSAs match again and ASYM returns inside ±20%.',ev:'Symmetry restored.'},
  {at:1080,pump:{target:0},act:reverse,cap:'Emergence: propofol stopped, relaxant reversed. Both hemispheres lighten symmetrically.',ev:'Anaesthetic stopped; relaxant reversed.'},
  {at:1800,end:true,cap:'Case complete. Compare the clamp period on Left vs Right DSA and ASYM: a unilateral Left sensor would have missed right-hemispheric hypoperfusion.',ev:'Case complete.'}]}
};
// the BIS Advance trend and DSA start empty at the case's 0 min and fill from the left (owner, 25 Nov 2026: "at the start, like
// 0 minutes, there should be nothing on the DSA"); the awake pre-roll still runs so the index and the raw EEG are settled
function wsTrendStart(){ADV.pre=null;ADV.review=null;ADV.win=5;ADV.t0=ADV.cut=Math.floor(simT);ADV.hc=null;if(typeof advInval==='function')advInval();}
// start a case: awake pre-roll so the index and raw EEG are settled (the trend starts empty), a fresh timeline, the pump set for this patient, then the steps
function startCase(id){const c=CASES[id];if(!c||TL.busy)return false;stopStory();learningFocus=null;clearCaseOwnedFlags();
 nmReset();setNmb('off');if(typeof setAsym==='function')setAsym('');else mods.asym='';
 mods.elderly=!!c.elderly;caseOwnedMods.elderly=mods.elderly;mods.emg=mods.diathermy=mods.blink=mods.warmer=mods.n2oTrans=mods.ecg=false;if(typeof syncClinicalStates==='function')syncClinicalStates();for(const [k,el] of SMODS)if($(el))$(el).checked=false;if($('mElder'))$('mElder').checked=mods.elderly;
 if(c.bi){if(mon.skin==='advance'&&typeof ADV!=='undefined'&&ADV.ch!==4){const urlBi=new URLSearchParams(location.search).get('bi')==='1';if(!urlBi&&casePrevCh==null)casePrevCh=ADV.ch;const b=document.querySelector('#channelChoice [data-ch="4"]');if(b){caseChAuto=true;try{b.click();}finally{caseChAuto=false;}}}}
 else restoreCaseView();
 if(typeof wsEventsSync==='function')wsEventsSync();
 eng.stT=R.eng.stT=0;eng.stSrc=R.eng.stSrc='';if(casePrevPt==null&&typeof PUMP!=='undefined')casePrevPt=Object.assign({},PUMP.pt);pumpStart();PUMP.opioid=false;PUMP.model=c.model;PUMP.pt=Object.assign({},c.pt);pumpModes();pumpApply();pumpUI();snapAll();
 step(300*FS);stepR(300*FS);simT+=300;wsTrendStart();
 TL.snaps=[];TL.events=[];TL.key='';TL.t0=simT;TL.max=simT;tim.sup=tim.low=R.tim.sup=R.tim.low=0;PUMP.hist=[];
 story={t0:simT,i:-1,case:id,steps:c.steps};runStory();tlSnap();tlAfter();if(!window.speedPicked)setSpeed(5);if(paused)$('pause').click();
 caseSel.value=id;syncDemoControls();caseUrl(id);return true;}
function caseUrl(id){try{const u=new URL(location.href);if(id)u.searchParams.set('case',id);else u.searchParams.delete('case');history.replaceState(null,'',u);}catch(e){}}
// the menu: a strip above the monitor (the workshop banners join it later)
const wsStrip=document.createElement('div');wsStrip.className='ws-strip';wsStrip.id='wsStrip';
wsStrip.innerHTML=`<label class="ws-case"><span>Case</span><select id="caseChoice"><option value="">Choose a workshop case…</option>${Object.entries(CASES).map(([k,c])=>`<option value="${k}">${c.label}</option>`).join('')}</select></label>`;
workspace.querySelector('.monhead').after(wsStrip);
const caseSel=$('caseChoice');
caseSel.addEventListener('change',e=>{
 if(e.target.value){startCase(e.target.value);return;}
 stopStory();
 clearCaseMods();
 if(typeof qz!=='undefined'&&qz.on){qzReset(null);qzUI();}
 caseUrl(null);$('storyCap').textContent='';
});
// the menu follows the story: blank once the case ends or is stopped
setInterval(()=>{const id=story?.case||'';if(caseSel.value!==id&&document.activeElement!==caseSel)caseSel.value=id;},500);
{const id=new URLSearchParams(location.search).get('case');if(id&&CASES[id])startCase(id);}
