// Ten made-up weeks of training for the demo dataset. Always the same story, ending on "today" (a Sunday).
import { store, save } from './store.js';
import { data, dayById, buildSteps } from './plan.js';
import { buildReport, joinReport, splitReport } from './report.js';

const WEEKS = 10;
const ROUTINES = ['w1-mon', 'up-a', 's30-a', 'w1-wed', 'up-c', 's30-b', 'w1-fri', 'up-b', 'w2-mon', 's30-c', 'w3-mon', 'up-a', 'w2-fri', 's15-a', 'w3-wed', 'up-c', 's30-a', 'w3-fri', 'w2-wed', 'up-b'];
const NOTES = [
  { en: 'Felt strong today. Last set of squats was the hardest.', es: 'Me sentí fuerte. La última serie de sentadillas fue la más dura.' },
  { en: 'Good pace, short rests.', es: 'Buen ritmo, descansos cortos.' },
  { en: 'Left calf a bit tight at the end.', es: 'Gemelo izquierdo un poco cargado al final.' },
  { en: 'More weight on the row next time.', es: 'Más peso en el remo la próxima.' },
];
const RUN_NOTES = [
  { en: 'Easy along the coast.', es: 'Tranquilo por la rambla.' },
  { en: 'Windy, but the legs felt light.', es: 'Con viento, pero las piernas livianas.' },
];

export function fillDemo() {
  const lang = store.settings().lang, today = new Date();
  // Day of a week: 0 Monday to 6 Sunday, some weeks back.
  const at = (back, wd, h, m) => { const d = new Date(today); d.setHours(h, m, 0, 0); d.setDate(d.getDate() - 6 + wd - back * 7); return d; };
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const sessions = [], activities = [];
  let n = 0;

  const HEAVY = /squat|deadlift|rdl|row|press|thrust/;
  const kg = (exId, back) => (HEAVY.test(exId) ? (back >= 7 ? 5 : back >= 3 ? 7.5 : 10) : back >= 5 ? 3 : 5);

  const session = (dayId, back, wd, h, min, extra = {}) => {
    const i = n++, start = at(back, wd, h, (i * 7) % 40), end = new Date(+start + min * 60000);
    const steps = buildSteps(dayById(dayId), 'home'), slot = (end - start) / steps.length;
    const sets = steps.flatMap((s, k) => {
      const workSec = Math.round(Math.min(s.durationSec || 40, slot / 1000 * 0.6));
      const base = { key: s.key, exId: s.exId, side: s.side, setNo: s.setNo, blockId: s.blockId, reps: s.durationSec ? null : s.reps, target: s.durationSec ? null : s.reps ?? null,
        weight: s.weighted ? kg(s.exId, back) : null, durationSec: s.durationSec || null, swapFrom: s.swapFrom || null, workSec, restSec: Math.round(slot / 1000) - workSec, restTargetSec: s.restAfter || null,
        at: new Date(+start + slot * (k + 1)).toISOString() };
      if (!s.alt) return [base];
      return ['left', 'right'].filter(side => (side === 'left' ? s.repsL : s.repsR)).map(side => {
        const reps = side === 'left' ? s.repsL : s.repsR;
        return { ...base, key: s.key.replace(':alt:', `:${side}:`), side, reps, target: reps, alternating: true };
      });
    });
    const sess = { id: 'demo-s' + i, dayId, start: start.toISOString(), end: end.toISOString(), sets, totalSteps: sets.length, partial: false, notes: '', location: 'home',
      plan: sets.map(x => x.key), skipped: [], events: [], rpe: null, extras: false, timers: {}, savedAt: end.toISOString(), ...extra };
    sessions.push(sess);
    return sess;
  };
  const activity = (type, back, wd, h, km, min, extra = {}) => {
    const i = n++;
    activities.push({ id: 'demo-a' + i, type, date: iso(at(back, wd, h, 0)), sec: Math.round(min * 60) + (i * 13) % 50, min: Math.round(min), km, rpe: 4, effort: 'easy', hr: null, runType: null, where: null, shoes: null, leftLeg: null, warmup: null, notes: '', sessionId: null, ...extra });
  };
  let r = 0, notes = 0;
  const strength = (back, wd) => {
    const id = ROUTINES[r++ % ROUTINES.length], min = id.startsWith('s30') ? 29 : id.startsWith('s15') ? 16 : 43 + (r % 4) * 3;
    session(id, back, wd, 18, min, { rpe: 5 + (r % 3), sideFeel: r % 4 ? 'same' : 'left', notes: r % 3 ? '' : NOTES[notes++ % NOTES.length][lang] });
  };
  const bp = (back, wd) => session(wd === 2 ? 'bp-grip' : 'bp-wall', back, wd, 8, wd === 2 ? 11 : 14, { rpe: 6 + (back % 2) });
  // Pace gets a little faster over the weeks.
  const run = (back, wd, km, kind, warm) => {
    const pace = 6.3 + back * 0.05 - (kind === 'tempo' ? 0.7 : 0);
    const w = warm ? session('run-quick', back, wd, 9, 5) : null;
    activity('run', back, wd, 9, km, km * pace, { rpe: kind === 'tempo' ? 7 : 4, effort: kind === 'tempo' ? 'moderate' : 'easy', hr: kind === 'tempo' ? 158 : 141 + (back % 5), runType: kind, where: 'street',
      leftLeg: 'fine', warmup: w ? 'yes' : 'no', sessionId: w ? w.id : null, notes: kind === 'long' ? RUN_NOTES[back % 2][lang] : '' });
  };
  const swim = (back, wd) => activity('swim', back, wd, 13, 1 + (back % 3) * 0.2, 28 + (back % 3) * 5);
  const recovery = (back, wd) => session(['rec-legs', 'rec-yoga', 'rec-easy'][back % 3], back, wd, 20, 12);

  for (let back = WEEKS - 1; back > 0; back--) {
    run(back, 0, 5, 'easy', back % 2);
    strength(back, 1);
    if (back % 2) swim(back, 2);
    run(back, 3, 6, 'tempo', true);
    strength(back, 4);
    run(back, 5, 8 + (back % 4), 'long', back % 3 === 0);
    if (back % 3) recovery(back, 6);
    if (back <= 5) for (const wd of [0, 2, 4]) bp(back, wd);
  }
  // This week: a bit of everything, and a free Sunday with one strength session to go.
  strength(0, 0); bp(0, 0);
  run(0, 1, 5, 'easy', true);
  swim(0, 2); bp(0, 2);
  strength(0, 3); recovery(0, 3);
  run(0, 4, 6, 'tempo', false); bp(0, 4);
  run(0, 5, 7, 'easy', true); swim(0, 5);

  sessions.sort((a, b) => a.start.localeCompare(b.start));
  const s = store.s;
  s.sessions = sessions; s.activities = activities;
  for (const x of sessions) if (x.notes) x.report = joinReport(splitReport(buildReport(x)).log, x.notes);
  s.settings = { ...s.settings, goalStrength: 3, goalRun: 3, weight: 75 }; // never your real weight: this is for showing
  s.demoReady = true;
  save();
}
