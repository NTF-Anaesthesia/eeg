# BIS to DSA status

Short and current. Lasting rules go in `NOTES.md`. Update with `/save-state`.

Last updated: 2026-12-22. Live at eeg.anantf.com (anantf.com/eeg/ and /bis/ forward here). Nothing in flight.

## Now

Each session keeps its own line in `status/<session>.md`. Read them before starting; edit only yours.

## Waiting on the owner

Clinical read-through of the wording and BIS ranges, and a check of each skin against a real unit: ask the owner. Known
gaps per skin are in `docs/skin-medtronic.md`, "The three monitor skins at a glance".

## Next (ideas, not agreed)

1. More states: nitrous oxide, opioid-heavy, hypothermia.
2. DSATrainer-inspired additions, built our own (CSA and power-spectrum panels, ECG R-wave bleed-through case, multitaper
   option, burst-suppression parameters).
3. IntelliVue: alarm sounds, SQI triangle / EMG bar (Release L+).

## Recently done

- Age-coupled TCI phenotype, N₂O/hypothermia/ECG states, and Name that DSA raw-EEG preview (22 Dec 2026;
  `docs/engine-and-wording.md`): TCI patient age now couples smoothly above age 45 to the EEG phenotype (attenuated,
  slower alpha and greater hypnotic/suppression sensitivity, keeping baseline age 40–45 unchanged); three selectable
  clinical states/artefacts added (N₂O transition, hypothermia, ECG bleed-through) in a collapsible panel and Pattern
  Library; 'Name that DSA' now includes a synchronized, interactive 8-second raw-EEG preview alongside each DSA strip.
  New suite `age-states-quiz.e2e.mjs`.
- Workshop flow (25 Nov 2026; `docs/workshop.md`): Induce Ce 6 then 3.5 (BIS into the 20s for laryngoscopy), "Opioid on
  board" box (default on), empty trend and DSA at the start, auto-pause after Emerge at index 90, whole raw trace redrawn
  above 1x when the state moves. New suite `workshop-flow.e2e.mjs`.
- Pump default Schnider (25 Nov 2026; `docs/workshop.md`): Eleveld made emergence about 11 min to BIS 80 and induction
  about 2.4 min to BIS < 60; Schnider about 4 min and 75 s. All four cases switched; Eleveld and Marsh still selectable.
- Workshop quiz hardening (25 Nov 2026, after an independent QA pass; `docs/workshop.md`): no captions or step count in a
  quiz case, Reveal / Blind / Induce / Emerge / playback / timeline / case menu locked at checkpoints, quiz card beside or
  under the monitor, address cleared, letters shuffled, speed kept, dex load stoppable, ketamine dose clamped; depth now
  lightens soon after all agents stop (soft cap on the summed hypnotic). Test: `test/workshop-qa.e2e.mjs`.
- More realistic EEG (25 Nov 2026; `docs/engine-and-wording.md` "Signal realism"): shaped random-phase noise in
  place of the oscillator bank, slow band drift, skewed slow waves with alpha riding them, burst onset waves and
  flatter suppression, awake EMG and movement artefacts, stronger alpha dropout. Index ranges unchanged; cheaper CPU.
- Workshop speed keys 1x to 60x (25 Nov 2026; `docs/workshop.md`): the slider popover was clipped by the dock in landscape;
  six keys now drive the sim clock, the raw EEG stays real time, 60x holds on a throttled CPU.
- Workshop page for iPads (25 Nov 2026; `docs/workshop.md`): controls in a side column in landscape (iPad and phone),
  stacked in portrait, 44 px touch targets, an Alpha dropout key (off during quiz checkpoints), teaching text removed, and
  its own home-screen app "EEG Workshop" that works offline; WebKit iPad test in CI.
- Playback speed scales every induction (25 Nov 2026; `docs/engine-and-wording.md`, `docs/workshop.md`): the owner's "9x
  doesn't speed up the induction". Induce without the pump was only about 3.4x faster at 9x (a 30 Oct 2026 rule slowed the
  engine's rise above 1x); now all lags are in sim time. The pump already scaled; its slow onset is Eleveld's ke0, as in the
  anantf-site emulator. A manual pump change clears an old Induce or Emerge caption. Engine sensitivity (heavy suppression by
  Ce 6.3 µg/ml at any age): ask the owner.
- Workshop page uses the BIS Advance, NUHS page style, bigger header and font, neutral quiz names (25 Nov 2026;
  `docs/workshop.md`): the owner's change the same day; the generic monitor is gone. Quiz case menu shows Case A-D until the
  reveal; added-drug event lines say "Drug given.".
- Unbranded workshop page at eeg.anantf.com/workshop/ and ketamine and dexmedetomidine lines on the TCI pump (25 Nov 2026;
  `docs/workshop.md`): a generic monitor (DSA with SEF95, real-time EEG, SQI/EMG/SR, masked index, unilateral or bilateral),
  cases, quiz and pump with no device branding; ketamine (Domino) and dex (Hannivoort) bolus/load and infusions with Ce; new
  `propdex` case. Clinical read-through of the doses, assumed ke0 values and the Ce-to-effect mapping: ask the owner.
- Raw EEG strip at real time at any sim speed (25 Nov 2026; `docs/workshop.md`): cases at 5x no longer race the trace; the DSA,
  trends and index still run at 5x.
- Workshop tools for a blinded DSA and SEF95 reading session (25 Nov 2026; `docs/workshop.md`; #4-#7): blinded mode
  (`?blind=1`, Reveal), a built-in propofol TCI pump ported from the anantf-site TCI emulator (Eleveld, Schnider, Marsh; with
  sevoflurane, ketamine and remifentanil), three scripted cases (`?case=tci|sevo|propket`), a checkpoint quiz with a score
  (`&quiz=1`) and text NTFGH / NUHS banners (`?workshop=1`). Clinical read-through of the case and quiz notes: ask the owner.

- Awake DSA no longer all blue (eye-movement delta, frontal theta, beta band); SedLine control dock no longer
  overlaps on laptops (19 Oct 2026; `docs/processed-eeg-redesign.md`).

- Philips IntelliVue screen, case timeline (jump 1, 5, 15 min; tap the bar), Medtronic and Advance DSA colours, SedLine
  EEG flicker fix, device cases around each monitor (#585, #588, #591, #595; 15 Oct 2026).
- Medtronic BIS Advance and Masimo SedLine screens rebuilt as near-clones; fidelity pass on the Medtronic screen; final
  integration with all checks green (14 Oct 2026). What is cloned, inferred or unknown per skin: `docs/skin-medtronic.md`.
- Two-sided screens with a right-hemisphere engine, effect-site lag, relaxant and remifentanil rules, new scenarios, a
  "What the trials say" table, graphs-blank-on-phones fix (#495), first version (12-14 Oct 2026).
