// Workshop quiz and banners (25 Nov 2026): ?case=<id>&quiz=1 runs the case blinded, pauses at checkpoints with three questions,
// marks them with a teaching note and the hidden BIS, and scores the case; ?workshop=1 shows the text name banners.
// Run with a static server in the repo root: PORT=8080 node eeg/test/workshop-quiz.e2e.mjs
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_PATH||'/opt/node22/lib/node_modules/playwright/index.mjs');
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
const page=await browser.newPage({viewport:{width:1280,height:860}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
const BASE=`http://localhost:${process.env.PORT||8080}/eeg/`;
const ready=()=>page.waitForFunction(()=>typeof TL!=='undefined'&&TL.t0!==null&&COLS.length>10&&typeof qz!=='undefined');
const runTo=t=>page.evaluate(t=>{if(story)tlRun(Math.max(0,story.t0+t-simT));},t);
const card=()=>page.waitForSelector('#quizCard:not([hidden]) #quizTitle');
const answer=async a=>{for(const [q,v] of Object.entries(a))await page.check(`#quizForm input[name=q_${q}][value="${v}"]`);await page.click('#quizCheck');};
try{
 // Cancelling from the workshop case picker keeps quiz mode on and the case anonymous.
 await page.goto(BASE+'workshop/?case=tci&quiz=1');await ready();
 const caseOption=page.locator('#caseChoice option[value=tci]');
 const neutralName=await caseOption.textContent();
 assert.match(neutralName,/^Case [A-G]$/);
 assert.equal(await page.evaluate(()=>qz.case),'tci');
 await page.selectOption('#caseChoice','');
 await page.waitForTimeout(300);
 assert.ok(await page.locator('#quizCard').isHidden(),'cancelled case does not open a summary');
 assert.deepEqual(await page.evaluate(()=>({quiz:qz.on,case:qz.case,story})),{quiz:true,case:null,story:null});
 assert.equal(await caseOption.textContent(),neutralName,'cancelled case name stays hidden');
 await page.goto(BASE+'?workshop=1&case=tci&quiz=1');await ready();
 // banners: text only, both names, no images
 const ban=await page.locator('#wsBanner');assert.ok(await ban.isVisible(),'workshop strip shows with ?workshop=1');
 assert.match(await ban.textContent(),/NTFGH.*NUHS.*Blinded BIS DSA & SEF95 interpretation/s);assert.equal(await ban.locator('img,svg').count(),0,'no logo images');
 // quiz state: blinded, drug details hidden, neutral captions
 let s=await page.evaluate(()=>({blind:masked(),q:workspace.dataset.quiz,case:qz.case,pressed:$('quizBtn').getAttribute('aria-pressed')}));
 assert.deepEqual(s,{blind:true,q:'on',case:'tci',pressed:'true'});
 assert.ok(await page.locator('#pumpCtl').isHidden()&&await page.locator('#agentChoice').isHidden(),'pump and agent hidden');assert.ok(await page.locator('#quizHidden').isVisible());
 await runTo(60);assert.equal(await page.textContent('#storyCap'),'','no step caption in a quiz case (it named the phase)');
 const snapFp=()=>page.evaluate(()=>{
  const tailCols=COLS.slice(-5).map(c=>({n:c.n,bis:c.bis,sef:c.sef,mf:c.mf,db:Array.from(c.db.slice(0,12))}));
  return {
   relT:simT-TL.t0,
   tNow:$('tNow').textContent,
   paused,
   bis:COLS.at(-1)?.bis??null,
   sef:COLS.at(-1)?.sef??null,
   lastSef,
   lastMf,
   dProduced,
   dsigTail:DSIG.slice(-64),
   sigTail:SIG.slice(-64),
   tailCols
  };
 });
 // checkpoint 1 (maintenance): pauses at exact 05:45, all correct
 await runTo(350);await card();assert.equal(await page.evaluate(()=>paused),true,'the case pauses at a checkpoint');
 const cp1Snap=await snapFp();
 assert.ok(Math.abs(cp1Snap.relT-345)<1e-6,'CP1 triggers at exact 345 s (05:45): '+cp1Snap.relT);
 assert.match(await page.textContent('#quizTitle'),/Checkpoint 1 of 3/);assert.equal(await page.locator('#quizForm fieldset').count(),3,'phase, agent, arousal');
 await answer({phase:1,agent:0,arousal:0});
 assert.match(await page.textContent('#quizTitle'),/3 of 3/);
 const hb=await page.evaluate(()=>({shown:$('quizBis').textContent,bis:Math.round(COLS.at(-1).bis)}));assert.equal(hb.shown,String(hb.bis),'answer shows the hidden BIS');
 // one 15-s reading at Ce 4 (mean 42.7, sd 2.45 over 30 runs): 38 failed about 1 run in 10; 30 is about 4.4 sd (test/margins.probe.mjs)
 assert.ok(+hb.shown>=30&&+hb.shown<=60,'maintenance BIS in range: '+hb.shown);assert.match(await page.textContent('.quiz-note'),/propofol pattern/);
 assert.equal(await page.evaluate(()=>masked()),true,'still masked on the monitor');
 await page.click('#quizNext');assert.equal(await page.evaluate(()=>paused),false,'Continue resumes the case');assert.ok(await page.locator('#quizCard').isHidden());
 // let live frames introduce fractional simT before CP2 to confirm exact 690.000 s (no 689.667 s drift)
 await page.waitForTimeout(180);
 // checkpoint 2 (incision arousal): one wrong
 await runTo(695);await card();
 const cp2Snap=await snapFp();
 assert.ok(Math.abs(cp2Snap.relT-690)<1e-6,'CP2 triggers at exact 690 s (11:30), no fractional drift: '+cp2Snap.relT);
 await answer({phase:1,agent:1,arousal:1});
 assert.match(await page.textContent('#quizTitle'),/2 of 3/);assert.equal(await page.locator('.quiz-res li.no').count(),1);assert.match(await page.textContent('.quiz-note'),/arousal response/);
 const hb2=+(await page.textContent('#quizBis'));assert.ok(hb2>hb.bis+8,`hidden BIS higher during arousal (${hb.bis} -> ${hb2})`);
 await page.click('#quizNext');
 // checkpoint 3 (emergence) then the score and per-checkpoint debrief at the end
 await runTo(1505);await card();
 const cp3Snap=await snapFp();
 assert.ok(Math.abs(cp3Snap.relT-1500)<1e-6,'CP3 triggers at exact 1500 s (25:00): '+cp3Snap.relT);
 await answer({phase:3,agent:0,arousal:0});await page.click('#quizNext');
 await runTo(1810);await page.waitForSelector('#quizScore');assert.equal((await page.textContent('#quizScore')).trim(),'You scored 8 of 9.');
 // debrief breakdown: 3 checkpoints with numbers, MM:SS timestamps, learner vs expected answers, pearls and jump buttons
 assert.equal(await page.locator('#quizDebrief .quiz-cp').count(),3,'debrief lists all 3 checkpoints');
 const cp1Text=await page.locator('#quizDebrief .quiz-cp[data-cp="0"]').innerText();
 assert.match(cp1Text,/Checkpoint 1.*05:45.*3\/3/s,'CP1 header, time and score badge');
 assert.match(cp1Text,/General anaesthesia/,'CP1 answer shown');
 assert.match(cp1Text,/Strong alpha.*SEF95 near 15 Hz/s,'CP1 teaching pearl');
 const cp2Text=await page.locator('#quizDebrief .quiz-cp[data-cp="1"]').innerText();
 assert.match(cp2Text,/Checkpoint 2.*11:30.*2\/3/s,'CP2 header, time and partial score badge');
 assert.match(cp2Text,/You:\s*Sevoflurane.*Expected:\s*Propofol/s,'CP2 shows learner vs expected answer on miss');
 assert.match(cp2Text,/Alpha dropout.*SEF95/s,'CP2 teaching pearl');
 const cp3Text=await page.locator('#quizDebrief .quiz-cp[data-cp="2"]').innerText();
 assert.match(cp3Text,/Checkpoint 3.*25:00.*3\/3/s,'CP3 header, time and score badge');
 assert.match(cp3Text,/Alpha fades and slows/,'CP3 teaching pearl');
 assert.deepEqual(
  await page.locator('#quizDebrief .quiz-jump').allTextContents(),
  ['Jump to 05:45','Jump to 11:30','Jump to 25:00'],
  'one-tap Jump to MM:SS buttons for every checkpoint'
 );
 // one-tap timeline jump to Checkpoint 1 (05:45): restores exact CP1 snapshot deterministically and pauses
 await page.click('#quizDebrief .quiz-jump[data-cp="0"]');
 await page.waitForFunction(()=>!TL.busy&&Math.abs((simT-TL.t0)-345)<1e-6);
 const j1Fp=await snapFp();
 assert.deepEqual(j1Fp,cp1Snap,'Jump to 05:45 restores exact CP1 timestamp, DSA, EEG buffers, BIS and SEF95 deterministically');
 const j1=await page.evaluate(()=>({
  t:simT-TL.t0,
  paused,
  pausePressed:$('pause').getAttribute('aria-pressed'),
  bis:Math.round(COLS.at(-1).bis),
  sef:Math.round(COLS.at(-1).sef),
  tNow:$('tNow').textContent,
  propCe:pumpCe(),
  modelLocked:$('pModel').disabled,
  tgtEnabled:!$('pTgt').disabled,
  resetEnabled:!$('pReset').disabled
 }));
 assert.ok(Math.abs(j1.t-345)<1e-6,'jumped to exact CP1 epoch (345.000 s): '+j1.t);
 assert.equal(j1.paused,true,'timeline jump pauses cleanly for inspection');
 assert.equal(j1.pausePressed,'true','pause button synced');
 assert.equal(j1.tNow,'5:45','timeline readout reflects jumped epoch');
 assert.ok(j1.bis>=30&&j1.bis<=60,'CP1 maintenance BIS restored: '+j1.bis);
 assert.ok(j1.propCe>2.5,'pump propofol Ce restored at CP1: '+j1.propCe.toFixed(2));
 assert.equal(j1.modelLocked,true,'pump model stays locked after delivery');
 assert.equal(j1.tgtEnabled,true,'pump target unlocked in debrief');
 assert.equal(j1.resetEnabled,true,'pump reset unlocked in debrief');
 assert.equal(await page.locator('#quizDebrief .quiz-jump[data-cp="0"]').getAttribute('aria-pressed'),'true');
 assert.match(await page.textContent('#quizJumpText'),/Paused at Checkpoint 1 \(05:45\)/);
 // replay from CP1 (05:45) and pause around 05:50: status reports the actual paused position, not CP1 (05:45)
 await page.click('#quizReplayBtn');
 assert.equal(await page.evaluate(()=>paused),false,'Replay from CP1 resumes simulation');
 await page.waitForFunction(()=>Math.round(simT-TL.t0)>=350);
 await page.click('#quizReplayBtn');
 const afterReplay=await page.evaluate(()=>({
  t:Math.round(simT-TL.t0),
  paused,
  status:$('quizJumpText').textContent,
  cp1Pressed:document.querySelector('#quizDebrief .quiz-jump[data-cp="0"]').getAttribute('aria-pressed'),
  cp1Active:document.querySelector('#quizDebrief .quiz-cp[data-cp="0"]').classList.contains('active')
 }));
 assert.equal(afterReplay.paused,true,'Pause after replay pauses simulation');
 assert.ok(afterReplay.t>=350,'simulation advanced past 05:45 to ~05:50: '+afterReplay.t);
 assert.equal(afterReplay.status,`Paused at ${String(Math.floor(afterReplay.t/60)).padStart(2,'0')}:${String(afterReplay.t%60).padStart(2,'0')}`,'pause status reports actual paused position');
 assert.doesNotMatch(afterReplay.status,/Checkpoint 1 \(05:45\)/,'pause status does not falsely report CP1 after replay');
 assert.equal(afterReplay.cp1Pressed,'false','CP1 jump button no longer pressed after moving away');
 assert.equal(afterReplay.cp1Active,false,'CP1 card no longer highlighted after moving away');
 // jump forward to Checkpoint 2 (11:30): restores exact CP2 snapshot deterministically (no 689.667 s drift or regeneration)
 await page.click('#quizDebrief .quiz-jump[data-cp="1"]');
 await page.waitForFunction(()=>!TL.busy&&Math.abs((simT-TL.t0)-690)<1e-6);
 const j2Fp=await snapFp();
 assert.deepEqual(j2Fp,cp2Snap,'Jump to 11:30 restores exact CP2 timestamp, DSA, EEG buffers, BIS and SEF95 deterministically');
 const j2=await page.evaluate(()=>({t:simT-TL.t0,paused,bis:Math.round(COLS.at(-1).bis),sef:Math.round(COLS.at(-1).sef)}));
 assert.ok(Math.abs(j2.t-690)<1e-6,'jumped to exact CP2 epoch (690.000 s): '+j2.t);
 assert.equal(j2.paused,true,'paused at CP2 epoch');
 assert.ok(j2.bis>j1.bis+5||j2.sef>j1.sef+2,`CP2 arousal higher than CP1 (BIS ${j1.bis}->${j2.bis}, SEF ${j1.sef}->${j2.sef})`);
 assert.match(await page.textContent('#quizJumpText'),/Paused at Checkpoint 2 \(11:30\)/);
 // replay toggle resumes and pauses cleanly without re-opening quiz checkpoints
 await page.click('#quizReplayBtn');
 assert.equal(await page.evaluate(()=>paused),false,'Replay button resumes simulation');
 assert.match(await page.textContent('#quizJumpText'),/Playing from Checkpoint 2 \(11:30\)/);
 await page.waitForTimeout(250);
 assert.equal(await page.evaluate(()=>qz.case),null,'replay from debrief does not re-arm quiz checkpoints');
 await page.click('#quizReplayBtn');
 assert.equal(await page.evaluate(()=>paused),true,'Pause button pauses again');
 // jump to Checkpoint 3 (25:00): restores exact CP3 emergence snapshot deterministically
 await page.click('#quizDebrief .quiz-jump[data-cp="2"]');
 await page.waitForFunction(()=>!TL.busy&&Math.abs((simT-TL.t0)-1500)<1e-6);
 const j3Fp=await snapFp();
 assert.deepEqual(j3Fp,cp3Snap,'Jump to 25:00 restores exact CP3 timestamp, DSA, EEG buffers, BIS and SEF95 deterministically');
 const j3=await page.evaluate(()=>({t:simT-TL.t0,paused,bis:Math.round(COLS.at(-1).bis)}));
 assert.ok(Math.abs(j3.t-1500)<1e-6,'jumped to exact CP3 epoch (1500.000 s): '+j3.t);
 assert.equal(j3.paused,true,'paused at CP3 epoch');
 assert.ok(j3.bis>60,'CP3 emergence BIS elevated: '+j3.bis);
 // play again restarts the case with a fresh score
 await page.click('#quizAgain');s=await page.evaluate(()=>({case:story?.case,score:qz.score,max:qz.max,blind:masked(),debrief:qz.debrief}));assert.deepEqual(s,{case:'tci',score:0,max:0,blind:true,debrief:null});
 // starting an EEG teaching example on the main page closes the previous quiz debrief instead of seeking a new timeline
 await runTo(350);await card();await answer({phase:1,agent:0,arousal:0});await page.click('#quizNext');
 await page.evaluate(()=>{tlRun(story.t0+1810-simT);TL.onJump(simT);});
 await page.waitForSelector('#quizDebrief');
 await page.click('#examplePlay');
 await page.waitForFunction(()=>story?.lesson==='alpha');
 const exState=await page.evaluate(()=>({hidden:$('quizCard').hidden,debrief:qz.debrief,lesson:story?.lesson,paused}));
 assert.equal(exState.hidden,true,'starting a teaching example closes the previous quiz debrief');
 assert.equal(exState.debrief,null,'previous debrief state cleared when teaching example starts');
 assert.equal(exState.lesson,'alpha','teaching example is active');
 assert.equal(exState.paused,false,'teaching example runs cleanly without stale debrief pause');
 // timeline-ownership guard: if a debrief somehow outlives a timeline reset, clicking Jump refuses to seek and closes it
 await page.selectOption('#caseChoice','tci');
 await runTo(350);await card();await answer({phase:1,agent:0,arousal:0});await page.click('#quizNext');
 await page.evaluate(()=>{tlRun(story.t0+1810-simT);TL.onJump(simT);});
 await page.waitForSelector('#quizDebrief');
 const staleGuard=await page.evaluate(()=>{
  TL.t0=simT+10;TL.snaps=[{t:TL.t0,story:{t0:TL.t0,lesson:'alpha'}}];
  if(paused)$('pause').click();
  document.querySelector('#quizDebrief .quiz-jump[data-cp="0"]').click();
  return {hidden:$('quizCard').hidden,debrief:qz.debrief,paused};
 });
 assert.equal(staleGuard.hidden,true,'stale debrief closes when Jump detects a foreign timeline');
 assert.equal(staleGuard.debrief,null,'stale debrief cleared on timeline mismatch');
 assert.equal(staleGuard.paused,false,'stale debrief Jump does not pause the new timeline');
 // workshop page: pump Reset after jumping to CP1 must not corrupt a subsequent jump to CP2
 await page.goto(BASE+'workshop/?case=tci&quiz=1');await ready();
 // let live playback cross CP1 naturally at 10x to verify exact 345.000 s stop (no overshoot)
 await page.click('#speedSeg [data-speed="10"]');
 await runTo(342);
 await card();
 const wsCp1Snap=await snapFp();
 assert.ok(Math.abs(wsCp1Snap.relT-345)<1e-6,'live 10x playback pauses at exact 345.000 s for CP1: '+wsCp1Snap.relT);
 await answer({phase:1,agent:0,arousal:0});await page.click('#quizNext');
 await runTo(695);await card();const wsCp2Snap=await snapFp();await answer({phase:1,agent:0,arousal:1});await page.click('#quizNext');
 await runTo(1505);await card();await answer({phase:3,agent:0,arousal:0});await page.click('#quizNext');
 await runTo(1810);await page.waitForSelector('#quizDebrief');
 await page.click('#quizDebrief .quiz-jump[data-cp="0"]');
 await page.waitForFunction(()=>!TL.busy&&Math.abs((simT-TL.t0)-345)<1e-6);
 assert.deepEqual(await snapFp(),wsCp1Snap,'workshop CP1 jump matches live-captured CP1 snapshot deterministically');
 const wsJ1=await page.evaluate(()=>({bis:Math.round(COLS.at(-1).bis),sef:Math.round(COLS.at(-1).sef),ce:pumpCe()}));
 assert.ok(wsJ1.ce>2.5,'workshop CP1 propofol Ce restored before Reset: '+wsJ1.ce.toFixed(2));
 await page.click('#pReset');
 const afterReset=await page.evaluate(()=>({story,ce:pumpCe(),mg:PUMP.mg}));
 assert.equal(afterReset.story,null,'pump Reset clears active case story');
 assert.equal(afterReset.ce,0,'pump Reset zeroes propofol Ce');
 await page.click('#quizDebrief .quiz-jump[data-cp="1"]');
 await page.waitForFunction(()=>!TL.busy&&Math.abs((simT-TL.t0)-690)<1e-6);
 assert.deepEqual(await snapFp(),wsCp2Snap,'workshop CP2 jump after pump Reset restores exact CP2 snapshot deterministically');
 const wsJ2=await page.evaluate(()=>({
  t:simT-TL.t0,
  tNow:$('tNow').textContent,
  paused,
  caseId:story?.case||null,
  ce:pumpCe(),
  bis:Math.round(COLS.at(-1).bis),
  sef:Math.round(COLS.at(-1).sef),
  status:$('quizJumpText').textContent
 }));
 assert.ok(Math.abs(wsJ2.t-690)<1e-6,'workshop jump after Reset reaches exact CP2 (690.000 s): '+wsJ2.t);
 assert.equal(wsJ2.tNow,'11:30','workshop readout shows 11:30 after Reset -> CP2 jump');
 assert.equal(wsJ2.paused,true,'workshop CP2 jump pauses cleanly');
 assert.equal(wsJ2.caseId,'tci','workshop CP2 jump restores active TCI case after pump Reset');
 assert.ok(wsJ2.ce>2.5&&wsJ2.ce<4.5,'workshop CP2 jump restores propofol Ce (~3.5) after pump Reset: '+wsJ2.ce.toFixed(2));
 assert.ok(wsJ2.bis>wsJ1.bis+5||wsJ2.sef>wsJ1.sef+2,`workshop CP2 arousal restored after Reset (BIS ${wsJ1.bis}->${wsJ2.bis}, SEF ${wsJ1.sef}->${wsJ2.sef})`);
 assert.equal(wsJ2.status,'Paused at Checkpoint 2 (11:30)','workshop debrief status matches CP2');
 await page.goto(BASE+'?workshop=1&case=tci&quiz=1');await ready();
 // cancelling mid-case after answering CP1 keeps quiz anonymous and opens no debrief
 await runTo(350);await card();await answer({phase:1,agent:0,arousal:0});await page.click('#quizNext');
 const midNeutral=await page.locator('#caseChoice option[value=tci]').textContent();
 assert.match(midNeutral,/^Case [A-G]$/,'neutral name kept mid-quiz');
 await page.selectOption('#caseChoice','');
 await page.waitForTimeout(250);
 assert.ok(await page.locator('#quizCard').isHidden(),'mid-quiz cancel opens no debrief');
 assert.equal(await page.locator('#caseChoice option[value=tci]').textContent(),midNeutral,'mid-quiz cancel keeps case anonymous');
 // skipped checkpoint still appears in debrief with expected answers and working jump button
 await page.selectOption('#caseChoice','tci');
 await runTo(350);await card();await answer({phase:1,agent:0,arousal:0});await page.click('#quizNext');
 await page.evaluate(()=>{tlRun(story.t0+1810-simT);TL.onJump(simT);});
 await page.waitForSelector('#quizDebrief');
 assert.equal(await page.locator('#quizDebrief .quiz-cp.skipped').count(),2,'skipped checkpoints marked in debrief');
 await page.click('#quizDebrief .quiz-jump[data-cp="1"]');
 await page.waitForFunction(()=>!TL.busy&&Math.abs((simT-TL.t0)-690)<=2);
 assert.equal(await page.evaluate(()=>paused),true,'can jump to a skipped checkpoint epoch too');
 await page.click('#quizDone');
 assert.ok(await page.locator('#quizCard').isHidden(),'Close hides debrief');
 // the ketamine case: a high hidden BIS that is not emergence
 await page.selectOption('#caseChoice','propket');await runTo(350);await card();await answer({phase:1,agent:0,arousal:0});await page.click('#quizNext');
 await runTo(705);await card();await answer({phase:1,agent:2,arousal:0});assert.match(await page.textContent('#quizTitle'),/3 of 3/);
 assert.match(await page.textContent('.quiz-note'),/need not mean light anaesthesia or emergence/);await page.click('#quizNext');
 // sevoflurane debrief preserves the full unshortened clinical pearl wording
 await page.goto(BASE+'?case=sevo&quiz=1');await ready();
 await runTo(350);await card();await answer({phase:1,agent:1,arousal:0});await page.click('#quizNext');
 await runTo(645);await card();await answer({phase:1,agent:1,arousal:1});await page.click('#quizNext');
 await runTo(1295);await card();await answer({phase:3,agent:1,arousal:0});await page.click('#quizNext');
 await runTo(1810);await page.waitForSelector('#quizDebrief');
 const sevoCp1Pearl=(await page.locator('#quizDebrief .quiz-cp[data-cp="0"] .quiz-pearl').textContent()).trim();
 assert.equal(
  sevoCp1Pearl,
  'Alpha and slow-delta with theta (around 5 Hz) filling the gap between them, a sevoflurane feature from about 1 MAC; the bands look broader and merge more than with propofol. Telling the agents apart from the DSA alone is uncertain.',
  'sevoflurane CP1 debrief preserves full unshortened clinical pearl wording'
 );
 const sevoCp3Pearl=(await page.locator('#quizDebrief .quiz-cp[data-cp="2"] .quiz-pearl').textContent()).trim();
 assert.match(sevoCp3Pearl,/Volatile washout is quick in this case\./,'sevoflurane CP3 debrief preserves full washout caveat');
 // quiz off: card gone, address drops quiz, drug details back
 await page.click('#quizBtn');assert.ok(!page.url().includes('quiz='));assert.ok(await page.locator('#pumpCtl').isVisible(),'pump panel back');
 // phone: the card fits and its buttons are full touch targets
 await page.setViewportSize({width:390,height:844});await page.goto(BASE+'?case=sevo&quiz=1');await ready();await runTo(350);await card();
 const bb=await page.locator('#quizCard').boundingBox();assert.ok(bb.x>=0&&bb.x+bb.width<=390&&bb.y+bb.height<=844,'card fits a phone');
 const cb=await page.locator('#quizCheck').boundingBox();assert.ok(cb.height>=44);
 assert.ok(await page.locator('#wsBanner').count()===0,'no banners without ?workshop=1');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal overflow');
 // Main-page checkpoints must stay clear of the monitor, including in presentation mode.
 for(const [width,height] of [[820,1180],[844,390],[1180,820],[375,812]]){
  await page.setViewportSize({width,height});
  for(const presenting of [false,true]){
   const label=`${width}×${height}${presenting?' presenting':''}`;
   await page.goto(BASE+'?case=tci&quiz=1');await ready();
   if(presenting){
    await page.click('#fullScreen');
    await page.waitForFunction(()=>workspace.classList.contains('presenting'));
   }
   await page.evaluate(()=>qzAsk(0));await card();
   const {overlap,headingVisible}=await page.evaluate(()=>{
    const monitor=$('advS').getBoundingClientRect(),quiz=$('quizCard').getBoundingClientRect();
    const width=Math.max(0,Math.min(monitor.right,quiz.right)-Math.max(monitor.left,quiz.left));
    const height=Math.max(0,Math.min(monitor.bottom,quiz.bottom)-Math.max(monitor.top,quiz.top));
    const heading=$('quizTitle').getBoundingClientRect();
    return {overlap:width*height,headingVisible:heading.top>=0&&heading.bottom<=innerHeight};
   });
   assert.equal(overlap,0,`${label}: quiz card does not cover the BIS Advance`);
   assert.ok(headingVisible,`${label}: opening the quiz scrolls its heading into view`);
   await page.click('#quizCheck');await page.click('#quizNext');
   assert.ok(await page.locator('#quizCard').isHidden(),`${label}: Continue closes the quiz`);
   if(presenting){
    await page.click('#fullScreen');
    await page.waitForFunction(()=>!workspace.classList.contains('presenting')&&!document.fullscreenElement);
   }
  }
 }
 assert.deepEqual(errors,[]);
 console.log('PASS workshop quiz: blinded case pauses at checkpoints, marks answers with notes and the hidden BIS, scores; NTFGH/NUHS text banners');
}finally{await browser.close();}
