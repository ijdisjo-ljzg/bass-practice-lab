const fs = require('fs');
const vm = require('vm');
const path = require('path');

const dir = __dirname;

// 1. Syntax check all JS files
for (const f of ['js/audio.js', 'js/fretboard.js', 'js/checkin.js', 'js/app.js']) {
  const code = fs.readFileSync(path.join(dir, f), 'utf8');
  new vm.Script(code, { filename: f });
  console.log('Syntax OK:', f);
}

// 2. Unit-test fretboard.js, audio.js, and checkin.js in a sandbox
const sandbox = { window: {}, console };
sandbox.window = sandbox;
vm.runInNewContext(fs.readFileSync(path.join(dir, 'js/fretboard.js'), 'utf8'), sandbox);
vm.runInNewContext(fs.readFileSync(path.join(dir, 'js/audio.js'), 'utf8'), sandbox);
vm.runInNewContext(fs.readFileSync(path.join(dir, 'js/checkin.js'), 'utf8'), sandbox);

const fb = sandbox.FretboardEngine;
const au = sandbox.BassAudio;
const ck = sandbox.CheckinEngine;

const approx = (a, b, eps = 0.05) => Math.abs(a - b) < eps;
if (!approx(au.midiToFreq(28), 41.20)) throw new Error('E1 freq wrong');
if (!approx(au.midiToFreq(33), 55.00)) throw new Error('A1 freq wrong');
if (!approx(au.midiToFreq(38), 73.42)) throw new Error('D2 freq wrong');
if (!approx(au.midiToFreq(43), 98.00)) throw new Error('G2 freq wrong');
console.log('Bass open string frequencies OK (E1/A1/D2/G2)');

// Default 0-12 bounds
for (let i = 0; i < 100; i++) {
  const q = fb.generateQuestion({
    fullFret: false, highFret: false, maxFrets: 20,
    notePool: 'chromatic', stringFilter: 'any', showOctave: true
  }, null);
  if (q.bounds.minFret !== 0 || q.bounds.maxFret !== 12) throw new Error('Default bounds wrong');
  for (const m of q.matches) {
    if (m.fret < 0 || m.fret > 12) throw new Error('Match outside 0-12: ' + m.fret);
    if (m.midi < 28 || m.midi > 55) throw new Error('MIDI outside 0-12 bass range: ' + m.midi);
  }
}
console.log('Default 0-12 range test (100 samples) OK');

// High fret 12-20 on single E string
for (let i = 0; i < 100; i++) {
  const q = fb.generateQuestion({
    fullFret: false, highFret: true, maxFrets: 20,
    notePool: 'chromatic', stringFilter: 'E', showOctave: false
  }, null);
  if (q.bounds.minFret !== 12 || q.bounds.maxFret !== 20) throw new Error('High bounds wrong');
  if (q.matches.length === 0) throw new Error('No matches found');
  for (const m of q.matches) {
    if (m.stringId !== 'E' || m.fret < 12 || m.fret > 20) {
      throw new Error('Invalid E high match: ' + JSON.stringify(m));
    }
  }
}
console.log('High fret 12-20 single-string test (100 samples) OK');

// Full fret 0-24 + natural pool + non-repeat
let prev = null;
for (let i = 0; i < 100; i++) {
  const q = fb.generateQuestion({
    fullFret: true, highFret: false, maxFrets: 24,
    notePool: 'natural', stringFilter: 'any', showOctave: false
  }, prev);
  if (q.key === prev) throw new Error('Repeated note back-to-back: ' + prev);
  if (![0, 2, 4, 5, 7, 9, 11].includes(q.pitchClass)) throw new Error('Non-natural note');
  for (const m of q.matches) {
    if (m.fret < 0 || m.fret > 24) throw new Error('Match outside 0-24');
  }
  prev = q.key;
}
console.log('Full fret 0-24 + natural pool + no-repeat test (100 samples) OK');

// New timbres & fret-to-note + octave display tests
for (const t of ['clave', 'cowbell', 'bell', 'woodblock', 'click', 'rimshot', 'hihat', 'sub']) {
  if (!au.TIMBRE_LABELS[t]) throw new Error('Missing timbre label: ' + t);
}
console.log('All 8 metronome timbres (including clave/cowbell/bell) OK');

let prevPos = null;
for (let i = 0; i < 100; i++) {
  const q = fb.generateQuestion({
    quizMode: 'fret-to-note',
    fullFret: false, highFret: false, maxFrets: 20,
    notePool: 'chromatic', stringFilter: 'any', showOctave: true, accidentalMode: 'sharp'
  }, prevPos);
  if (q.quizMode !== 'fret-to-note') throw new Error('Wrong quizMode');
  if (q.key === prevPos) throw new Error('Repeated fret-to-note position: ' + prevPos);
  if (!/\d弦 \d+品/.test(q.displayMain)) throw new Error('Bad fret-to-note prompt: ' + q.displayMain);
  if (!/[A-G]#?\d/.test(q.answerMain)) throw new Error('Expected octave in answerMain, got: ' + q.answerMain);
  if (q.matches.length !== 1 || !/[A-G]#?\d/.test(q.matches[0].noteLabel)) {
    throw new Error('Expected single match with octave noteLabel');
  }
  prevPos = q.key;
}
// Verify E1 (4th string open = MIDI 28), E2 (2nd string 2nd fret = MIDI 40), E3 (1st string 9th fret = MIDI 52)
if (fb.formatCompactNoteWithOctave(fb.getPitchClass(28), fb.getOctave(28), 'sharp') !== 'E1') throw new Error('E1 mismatch');
if (fb.formatCompactNoteWithOctave(fb.getPitchClass(40), fb.getOctave(40), 'sharp') !== 'E2') throw new Error('E2 mismatch');
if (fb.formatCompactNoteWithOctave(fb.getPitchClass(52), fb.getOctave(52), 'sharp') !== 'E3') throw new Error('E3 mismatch');
console.log('Fret-to-note quiz mode & E1/E2/E3 octave tests (100 samples) OK');

// 3. Unit-test CheckinEngine streak calculations (checked, at-risk, broken, legend, calendar)
const store = ck.createEmptyStore();
ck.recordCheckin(store, '2026-12-10', { seconds: 600, notes: 20, memo: 'Day 1' });
ck.recordCheckin(store, '2026-12-11', { seconds: 900, notes: 30, memo: 'Day 2' });
ck.recordCheckin(store, '2026-12-12', { seconds: 1200, notes: 40, memo: 'Day 3' });

// At-risk on 2026-12-13 (yesterday checked, today not yet)
let st = ck.computeStreakStats(store, '2026-12-13');
if (st.currentStreak !== 3 || !st.atRisk || st.checkedToday || st.mood !== 'at-risk') {
  throw new Error('Expected at-risk 3-day streak: ' + JSON.stringify(st));
}
// Broken on 2026-12-14 (missed yesterday)
st = ck.computeStreakStats(store, '2026-12-14');
if (st.currentStreak !== 0 || st.atRisk || st.longestStreak !== 3 || st.mood !== 'idle') {
  throw new Error('Expected broken streak with longest=3: ' + JSON.stringify(st));
}
// Checked on 2026-12-13 -> streak becomes 4
ck.recordCheckin(store, '2026-12-13', { seconds: 300, notes: 10, memo: 'Day 4' });
st = ck.computeStreakStats(store, '2026-12-13');
if (st.currentStreak !== 4 || !st.checkedToday || st.longestStreak !== 4 || st.mood !== 'checked') {
  throw new Error('Expected checked 4-day streak: ' + JSON.stringify(st));
}
// Multiple check-ins on same day accumulate cleanly
ck.recordCheckin(store, '2026-12-13', { seconds: 180, notes: 5, memo: 'Evening' });
if (store.days['2026-12-13'].seconds !== 480 || store.days['2026-12-13'].notes !== 15) {
  throw new Error('Same-day accumulation wrong');
}
// Legend mood at >= 7 days
for (const d of ['2026-12-14', '2026-12-15', '2026-12-16']) {
  ck.recordCheckin(store, d, { seconds: 600, notes: 10 });
}
st = ck.computeStreakStats(store, '2026-12-16');
if (st.currentStreak !== 7 || st.mood !== 'legend') {
  throw new Error('Expected 7-day legend streak: ' + JSON.stringify(st));
}
const cal = ck.buildMonthCalendar(2026, 11, store, '2026-12-16');
if (cal.cells.filter(c => !c.empty).length !== 31) {
  throw new Error('December should have 31 days');
}
console.log('CheckinEngine streak & calendar tests OK');

// 4. Bundle single-file standalone HTML for easy offline/mobile use
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(dir, 'styles.css'), 'utf8');
const fbJs = fs.readFileSync(path.join(dir, 'js/fretboard.js'), 'utf8');
const auJs = fs.readFileSync(path.join(dir, 'js/audio.js'), 'utf8');
const ckJs = fs.readFileSync(path.join(dir, 'js/checkin.js'), 'utf8');
const appJs = fs.readFileSync(path.join(dir, 'js/app.js'), 'utf8');

const standalone = html
  .replace(/  <link rel="manifest" href="manifest\.json">\r?\n/, '')
  .replace(/  <link rel="icon" type="image\/svg\+xml" href="icon\.svg">\r?\n/, '')
  .replace(/  <link rel="apple-touch-icon" href="icon(?:-192)?\.(?:svg|png)">\r?\n/, '')
  .replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${css}\n  </style>`)
  .replace('<script src="js/fretboard.js"></script>', () => `<script>\n${fbJs}\n  </script>`)
  .replace('<script src="js/audio.js"></script>', () => `<script>\n${auJs}\n  </script>`)
  .replace('<script src="js/checkin.js"></script>', () => `<script>\n${ckJs}\n  </script>`)
  .replace('<script src="js/app.js"></script>', () => `<script>\n${appJs}\n  </script>`);

if (standalone.includes('src="js/') || standalone.includes('href="styles.css"')) {
  throw new Error('Standalone bundle failed to inline all assets');
}

const outPath = path.join(dir, 'bass-lab-standalone.html');
fs.writeFileSync(outPath, standalone, 'utf8');
console.log(`Built ${outPath} (${standalone.length} bytes)`);
