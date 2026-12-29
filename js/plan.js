// Plan data, workout step building, muscle recency and history helpers.
import { store } from './store.js';

export const data = { plan: null, ex: {}, tax: null };

export async function loadData() {
  const [plan, exs, tax] = await Promise.all(
    ['plan', 'exercises', 'taxonomy'].map(n => fetch(`data/${n}.json`).then(r => r.json()))
  );
  data.plan = plan;
  data.tax = tax;
  for (const e of exs.exercises) data.ex[e.id] = e;
}

const WEIGHTED = new Set(['dumbbells', 'barbell', 'kettlebell', 'plate', 'cable_machine', 'leg_extension_machine',
  'leg_curl_machine', 'leg_press_machine', 'smith_machine']);
const LOWER = new Set(['lower_quad', 'lower_hinge']);

// Optional leg-readiness extras on top of the coach's plan, switched on per workout.
const SIDES = (l, r, reps) => ({ left: { sets: l, reps }, right: { sets: r, reps } });
const EXTRA = {
  ankles: { id: 'x-ankles', type: 'circuit', extra: true, name: { en: 'Ankle mobility (extra)', es: 'Movilidad de tobillo (extra)' }, items: [
    { exerciseId: 'ankle_knee_to_wall', sets: 2, reps: 10, per: 'side' },
    { exerciseId: 'tibialis_wall_raise', sets: 2, reps: 15 },
  ] },
  pogo: { id: 'x-pogo', type: 'straight_sets', extra: true, name: { en: 'Pogo hops (extra)', es: 'Saltitos pogo (extra)' }, items: [
    { exerciseId: 'pogo_hops', sets: 3, reps: 20 },
  ] },
  calves: { id: 'x-calves', type: 'straight_sets', extra: true, name: { en: 'Calves (extra, left first)', es: 'Pantorrillas (extra, izquierda primero)' }, items: [
    { exerciseId: 'calf_raise_straight_sl', sets: 3, reps: 12, per: 'leg', sides: SIDES(3, 2, 12) },
    { exerciseId: 'calf_raise_bent_sl', sets: 3, reps: 12, per: 'leg', sides: SIDES(3, 2, 12) },
  ] },
};
function withExtras(day) {
  const blocks = [...day.blocks], load = { ...(day.muscleLoad || {}) };
  blocks.splice(blocks.findIndex(b => b.type === 'warmup') + 1, 0, EXTRA.ankles);
  const i = blocks.findIndex(b => b.id === 'main');
  blocks.splice(i < 0 ? blocks.length : i, 0, EXTRA.pogo);
  // Full body routines already end with a short calf block; extras add the full calf block only where there is none.
  if (!blocks.some(b => b.id === 'calves')) { blocks.push(EXTRA.calves); load.calves = (load.calves || 0) + 7; }
  else load.calves = (load.calves || 0) + 1;
  return { ...day, blocks, muscleLoad: load, extras: true };
}
// The coach's routines: one flat pool, no weeks. Old session ids (w1-mon...) still match.
export function allDays() { return data.plan.routines; }
// Shorter strength sessions (length 30 or 15 minutes) and stretching or yoga (kind 'recovery') are pools of their own.
const shortDays = len => (data.plan.shortRoutines || []).filter(d => d.length === len);
const recoveryDays = () => data.plan.recovery || [];
// Isometric holds to lower blood pressure (kind 'bp'): the wall sit first, the hand squeeze as the easy-on-the-legs option.
const bpDays = () => data.plan.bp || [];
export const lengthOf = d => (d && d.length) || 'full';
export const isRecovery = d => !!d && recoveryDays().some(x => x.id === (d.id || d));
export const isBp = d => !!d && bpDays().some(x => x.id === (d.id || d));
// Pools: 'full', 30, 15, 'recovery' or 'bp'.
export function poolDays(pool = 'full') { return pool === 'bp' ? bpDays() : pool === 'recovery' ? recoveryDays() : pool === 'full' ? allDays() : shortDays(+pool); }
export const poolOf = d => (isRecovery(d) ? 'recovery' : isBp(d) ? 'bp' : lengthOf(d));
// Running warm-ups live outside the routine pool: the full one (drills + mini-band) and the quick standing one.
export const RUN_DAY = 'run';
export const RUN_QUICK = 'run-quick';
export const isRunDay = d => { const id = d && (d.id || d); return id === RUN_DAY || id === RUN_QUICK; };
const runDay = id => { const d = id === RUN_QUICK ? data.plan.runQuick : data.plan.runWarmup; return d ? { ...d } : null; };
// extras: add the leg-readiness extras (not for the running warm-up).
export function dayById(id, extras = false) {
  const d = isRunDay(id) ? runDay(id) : [...allDays(), ...(data.plan.shortRoutines || []), ...recoveryDays(), ...bpDays()].find(x => x.id === id);
  return d && extras && !isRunDay(id) && poolOf(d) === 'full' ? withExtras(d) : d;
}

export function isWeighted(ex) {
  return ex.category === 'strength' && ex.equipment.some(g => g.anyOf.some(q => WEIGHTED.has(q)));
}
export function isLowerUnilateral(ex) {
  return ex.laterality !== 'bilateral' && (LOWER.has(ex.region) ||
    ex.muscles.primary.some(m => ['calves', 'hamstrings', 'glutes', 'quads'].includes(m)));
}

// ---------- Equipment and home swaps ----------
export function ownedTypes() { return new Set(['none', ...(store.s.equipment || []).map(e => e.type)]); }
export function missingFor(ex, owned = ownedTypes()) {
  return ex.equipment.filter(g => !g.optional && !g.anyOf.some(q => owned.has(q))).map(g => g.anyOf);
}
// Which exercise to do for a plan item at this location.
export function resolveItem(item, location = store.settings().location, owned = ownedTypes()) {
  const ex = data.ex[item.exerciseId];
  if (location === 'gym' || !missingFor(ex, owned).length) return { exId: ex.id, swap: null, missing: [] };
  for (const alt of ex.alternatives || []) {
    const a = data.ex[alt.exerciseId];
    if (a && !missingFor(a, owned).length) return { exId: a.id, swap: { from: ex.id, fit: alt.fit, reason: alt.reason || null, note: alt.note }, missing: [] };
  }
  return { exId: ex.id, swap: null, missing: missingFor(ex, owned) };
}
// Summary of a day at home: swaps, things you can't do, and whether the gym is the better choice.
export function homeReport(day, owned = ownedTypes()) {
  const swaps = [], missing = [];
  for (const b of day.blocks) for (const item of b.items) {
    const r = resolveItem(item, 'home', owned);
    if (r.swap) swaps.push({ ...r.swap, to: r.exId, block: b.id });
    if (r.missing.length) missing.push({ exId: r.exId, needs: r.missing, block: b.id });
  }
  // Load-only gaps (lighter weights than the plan) don't send you to the gym: fine while building up.
  const partial = swaps.filter(s => s.fit === 'partial' && s.reason !== 'load');
  const lighter = swaps.filter(s => s.fit === 'partial' && s.reason === 'load');
  return { swaps, missing, partial, lighter, gymBetter: missing.length > 0 || partial.length > 0 };
}
// Equipment needed for a day: [{label groups, owned}] for the exercises actually done there.
export function equipmentNeeded(day, location = store.settings().location, owned = ownedTypes()) {
  const seen = new Map();
  for (const b of day.blocks) for (const item of b.items) {
    const ex = data.ex[resolveItem(item, location, owned).exId];
    for (const g of ex.equipment) {
      const types = g.anyOf.filter(q => q !== 'none');
      if (!types.length) continue;
      const key = types.join('/');
      if (!seen.has(key)) seen.set(key, { types, owned: types.some(q => owned.has(q)), optional: g.optional });
    }
  }
  // Drop a group when a narrower group already covers it (for example "box or bench" when "box" is listed).
  const list = [...seen.values()];
  return list.filter(g => !list.some(o => o !== g && o.types.length < g.types.length && o.types.every(q => g.types.includes(q))));
}

// ---------- Timers ----------
// Time-based exercises (holds) run as work/rest intervals. Your changes are remembered per exercise.
export const TIMER_DEFAULT = { work: 30, rest: 30 };
export function timerFor(exId, item) {
  const t = (store.s.timers || {})[exId] || {};
  // Multi-position holds (e.g. 20 s in each of 3 positions) run as one interval covering all positions.
  const segs = (data.ex[exId] && data.ex[exId].segments) || 1;
  const planWork = item && item.durationSec ? item.durationSec * segs : null;
  return { work: t.work ?? planWork ?? TIMER_DEFAULT.work, rest: t.rest ?? TIMER_DEFAULT.rest };
}

// Single-leg or single-arm work: 'alt' = both sides inside each set (left then right), 'split' = all left reps, then all right.
export function sideMode(exId, overrides) {
  if (overrides && overrides[exId]) return overrides[exId];
  return (store.s.sideModes || {})[exId] ?? (data.ex[exId] && data.ex[exId].sideMode) ?? 'split';
}
export function canAlternate(item, exId, blockType) {
  const ex = data.ex[exId];
  return !!ex && !item.durationSec && !ex.timed && shouldSplit(item, ex, blockType);
}

// ---------- Steps ----------
// A step is one tap of "Done": one set, or one side of a set for unilateral strength work.
function shouldSplit(item, ex, blockType) {
  if (item.sides) return true;
  if (item.durationSec && item.per === 'side') return true;
  return blockType !== 'circuit' && ex.laterality === 'unilateral' && ['side', 'leg', 'arm'].includes(item.per);
}

function sideSeq(item) {
  // Returns [{side, n, total}] in the order to perform them. Left always first.
  let L, R;
  if (item.sides) { L = item.sides.left.sets; R = item.sides.right.sets; }
  else { L = R = item.sets; }
  const out = [];
  let l = 0, r = 0;
  while (l < L || r < R) {
    if (l < L) { l++; out.push({ side: 'left', n: l, total: L }); }
    if (r < R) { r++; out.push({ side: 'right', n: r, total: R }); }
  }
  return out;
}

// modes: per-workout side modes, so a workout keeps the mode it started with.
export function buildSteps(day, location = store.settings().location, modes = null) {
  const st = store.settings();
  const owned = ownedTypes();
  const steps = [];
  for (const block of day.blocks) {
    const bt = block.type;
    const isCircuit = bt === 'circuit';
    const perItem = block.items.map((item, ii) => {
      const res = resolveItem(item, location, owned);
      const ex = data.ex[res.exId];
      const split = shouldSplit(item, ex, bt);
      const tmr = ex.timed ? timerFor(res.exId, item) : null;
      const list = [];
      const alt = split && canAlternate(item, res.exId, bt) && sideMode(res.exId, modes) === 'alt';
      if (alt) {
        // One step per set; you log left and right reps on the same screen.
        const Ls = item.sides ? item.sides.left : { sets: item.sets, reps: item.reps };
        const Rs = item.sides ? item.sides.right : { sets: item.sets, reps: item.reps };
        const n = Math.max(Ls.sets, Rs.sets);
        for (let i = 1; i <= n; i++) {
          const repsL = i <= Ls.sets ? Ls.reps : 0, repsR = i <= Rs.sets ? Rs.reps : 0;
          list.push({ side: null, alt: true, setNo: i, totalSets: n, reps: repsL, repsL, repsR });
        }
      } else if (split) {
        for (const s of sideSeq(item)) {
          const reps = item.sides ? item.sides[s.side].reps : item.reps;
          list.push({ side: s.side, setNo: s.n, totalSets: s.total, reps });
        }
      } else {
        for (let n = 1; n <= item.sets; n++) list.push({ side: null, setNo: n, totalSets: item.sets, reps: item.reps });
      }
      return list.map(x => ({
        ...x,
        key: `${block.id}:${ii}:${x.alt ? 'alt' : x.side || 'b'}:${x.setNo}`,
        blockId: block.id, blockType: bt, blockName: block.name, itemIdx: ii,
        exId: res.exId, swapFrom: res.swap ? res.swap.from : null, durationSec: tmr ? tmr.work : item.durationSec || null, per: item.per || null,
        timed: !!tmr, timedRest: tmr ? tmr.rest : null, segments: tmr ? ex.segments || 1 : 1,
        note: item.note || null, weighted: isWeighted(ex), auto: !!block.auto && !!item.durationSec, autoFirst: block.auto === 'first',
      }));
    });

    if (isCircuit) {
      // Interleave: round 1 of each exercise, then round 2... Split steps (timed per side) stay together.
      const rounds = Math.max(...block.items.map(i => i.sets));
      for (let r = 1; r <= rounds; r++) {
        perItem.forEach((list, ii) => {
          for (const s of list.filter(s => s.setNo === r)) {
            steps.push({ ...s, round: r, rounds });
          }
        });
        if (steps.length) {
          const last = steps[steps.length - 1];
          last.restAfter = r < rounds ? (block.restRound ?? st.restCircuit) : (block.restEnd ?? st.restStrength);
        }
      }
      // Within a round: brief side switch only.
      for (const s of steps) if (s.blockId === block.id && s.restAfter == null) s.restAfter = s.side === 'left' ? st.restSides : 0;
    } else {
      for (const list of perItem) {
        list.forEach((s, i) => {
          const nextS = list[i + 1];
          let rest = st.restStrength;
          if (s.side === 'left' && nextS && nextS.side === 'right') rest = st.restSides;
          if (bt === 'warmup') rest = 0;
          if (block.rest != null) rest = block.rest;
          steps.push({ ...s, restAfter: rest });
        });
      }
    }
  }
  // Holds get their own break after each interval (except the quick switch from left to right).
  steps.forEach((s, i) => {
    if (!s.timed) return;
    const n = steps[i + 1];
    if (s.side === 'left' && n && n.blockId === s.blockId && n.itemIdx === s.itemIdx && n.side === 'right') return;
    // Between sets of the same hold your break wins. Before moving on (or at a circuit round's end) keep the longer rest.
    const sameNext = n && n.blockId === s.blockId && n.itemIdx === s.itemIdx && s.blockType !== 'circuit';
    s.restAfter = sameNext ? s.timedRest : Math.max(s.restAfter || 0, s.timedRest);
  });
  if (steps.length) steps[steps.length - 1].restAfter = 0;
  return steps;
}

export function estimateMinutes(day) {
  let sec = 0;
  const exact = poolOf(day) !== 'full';
  for (const s of buildSteps(day)) {
    // Short sessions have to fit their time, so count both sides when one step covers left and right.
    if (exact && !s.side && !s.durationSec && ['side', 'leg', 'arm'].includes(s.per)) sec += s.reps * 4;
    sec += s.durationSec ? s.durationSec : (s.reps || 10) * 4 + 10;
    sec += s.restAfter || 0;
  }
  if (exact) return Math.round(sec / 60) || 1;
  return Math.round(sec / 60 / 5) * 5 || 5;
}

// Minutes to show for a routine: how long it really took you (middle of the last 3), or the estimate
// scaled by how your other full routines compare with theirs.
const tookMin = s => (new Date(s.end) - new Date(s.start)) / 60000;
const median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
export function expectedMinutes(day) {
  const est = estimateMinutes(day);
  if (poolOf(day) !== 'full' || isRunDay(day)) return est;
  const real = store.s.sessions.filter(s => s.end && !s.partial && tookMin(s) >= 15 && tookMin(s) <= 180 && allDays().some(d => d.id === s.dayId));
  const own = real.filter(s => s.dayId === day.id).slice(-3);
  const r5 = m => Math.max(5, Math.round(m / 5) * 5);
  if (own.length) return r5(median(own.map(tookMin)));
  if (real.length < 3) return est;
  const ratio = median(real.slice(-9).map(s => tookMin(s) / estimateMinutes(dayById(s.dayId))));
  return r5(est * Math.min(1.2, Math.max(0.6, ratio)));
}

export function exerciseIdsOf(day) {
  const ids = [];
  for (const b of day.blocks) for (const i of b.items) { const id = resolveItem(i).exId; if (!ids.includes(id)) ids.push(id); }
  return ids;
}

// ---------- History ----------
export function lastSessionFor(dayId) {
  const s = store.s.sessions.filter(x => x.dayId === dayId);
  return s.length ? s[s.length - 1] : null;
}

// Most recent logged sets for an exercise, grouped by session (newest first).
export function exerciseHistory(exId, limit = 5) {
  const out = [];
  const sessions = store.s.sessions;
  for (let i = sessions.length - 1; i >= 0 && out.length < limit; i--) {
    const sets = sessions[i].sets.filter(x => x.exId === exId);
    if (sets.length) out.push({ date: sessions[i].start, sets });
  }
  return out;
}

// Prefill for a step: same exercise, side and set number from the last session, else that session's last set.
export function lastValuesFor(step) {
  const sessions = store.s.sessions;
  for (let i = sessions.length - 1; i >= 0; i--) {
    const sets = sessions[i].sets.filter(x => x.exId === step.exId && (x.side || null) === (step.side || null));
    if (!sets.length) continue;
    const same = sets.find(x => x.setNo === step.setNo) || sets[sets.length - 1];
    return same;
  }
  return null;
}

// ---------- Runs and swims ----------
// Muscles a run or swim tires, by effort. Easy sessions don't count as training.
const ACT_MUSCLES = {
  run: { hard: ['calves', 'quads', 'hamstrings', 'glutes'], moderate: ['calves', 'quads'] },
  swim: { hard: ['lats', 'upper_back', 'front_delts', 'side_delts', 'rear_delts', 'triceps'] },
};
export const actTime = a => new Date(a.date + 'T12:00:00').getTime();
// Effort 1-10 maps onto the easy / moderate / hard bands used for muscle recency.
export const effortBand = rpe => (rpe == null ? null : rpe <= 4 ? 'easy' : rpe <= 7 ? 'moderate' : 'hard');
// A long run tires the legs even when it feels easy, so distance and time can raise the band by one.
export function loadBand(a) {
  const min = (a.sec || (a.min || 0) * 60) / 60, km = +a.km || 0, band = a.effort || 'easy';
  if (a.type !== 'run') return band;
  if (band === 'easy' && (km >= 8 || min >= 50)) return 'moderate';
  if (band === 'moderate' && (km >= 15 || min >= 90)) return 'hard';
  return band;
}
const LEGS = ['calves', 'quads', 'hamstrings', 'glutes', 'glute_med', 'adductors'];
export function legShare(day) {
  const e = Object.entries(day.muscleLoad || {});
  const tot = e.reduce((a, [, v]) => a + v, 0);
  return tot ? e.filter(([m]) => LEGS.includes(m)).reduce((a, [, v]) => a + v, 0) / tot : 0;
}
// The most recent run today or yesterday, if this day leans on the legs.
export function recentRunFor(day) {
  if (legShare(day) < 0.4) return null;
  const runs = (store.s.activities || []).filter(a => a.type === 'run' && daysSince(actTime(a)) <= 1 && daysSince(actTime(a)) >= 0);
  return runs.sort((a, b) => actTime(b) - actTime(a))[0] || null;
}

// ---------- Muscle recency ----------
// Days since each muscle was last trained (primary counts fully, secondary counts too), runs and swims included.
export function muscleLastTrained() {
  const last = {};
  for (const a of store.s.activities || []) {
    const when = actTime(a);
    for (const m of (ACT_MUSCLES[a.type] || {})[loadBand(a)] || []) if (!last[m] || last[m] < when) last[m] = when;
  }
  for (const sess of store.s.sessions) {
    if (isRunDay(sess.dayId) || isRecovery(sess.dayId) || isBp(sess.dayId)) continue; // drills before a run, stretching and blood pressure holds don't count as training
    const when = new Date(sess.start).getTime();
    for (const set of sess.sets) {
      const ex = data.ex[set.exId];
      if (!ex) continue;
      for (const m of [...ex.muscles.primary, ...ex.muscles.secondary]) {
        if (!last[m] || last[m] < when) last[m] = when;
      }
    }
  }
  return last;
}

export function daysSince(ts, now = Date.now()) {
  if (!ts) return null;
  const a = new Date(ts); a.setHours(0, 0, 0, 0);
  const b = new Date(now); b.setHours(0, 0, 0, 0);
  return Math.round((b - a) / 86400000);
}

// Freshness 0..1: load-weighted share of the day's muscles that have had 3+ days of rest.
const FULL_REST_DAYS = 3;
export function freshness(day, lastMap = muscleLastTrained()) {
  let tot = 0, acc = 0;
  for (const [m, load] of Object.entries(day.muscleLoad || {})) {
    const d = daysSince(lastMap[m]);
    const f = d == null ? 1 : Math.min(d, FULL_REST_DAYS) / FULL_REST_DAYS;
    tot += load; acc += load * f;
  }
  return tot ? acc / tot : 1;
}

export function topMuscles(day, n = 5) {
  return Object.entries(day.muscleLoad || {}).sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]);
}

// ---------- Blood pressure ----------
// Dose from the trials: 3 sessions a week with a day in between. Only sessions with all four holds count.
export const BP_PER_WEEK = 3;
export function bpStatus(now = Date.now()) {
  const done = store.s.sessions.filter(s => isBp(s.dayId) && s.sets.length >= s.totalSteps);
  const last = done[done.length - 1] || null;
  const monday = (new Date(now).getDay() + 6) % 7; // days since Monday
  const week = done.filter(s => { const d = daysSince(s.start, now); return d >= 0 && d <= monday; }).length;
  return { week, target: BP_PER_WEEK, last, restDay: !!last && daysSince(last.start, now) <= 1 };
}

// ---------- Today ----------
// Score for "what to do next": muscles rested, how long since this routine was done,
// and no leg-heavy routine the day of or after a run.
export function dayScore(day, lastMap = muscleLastTrained()) {
  const last = lastSessionFor(day.id);
  const since = last ? daysSince(last.start) : null;
  const gap = since == null ? 1 : Math.min(since, 14) / 14;
  return freshness(day, lastMap) + 0.6 * gap - (recentRunFor(day) ? 0.5 : 0);
}
export function rankedDays(lastMap = muscleLastTrained(), pool = 'full') {
  if (pool === 'recovery') return rankedRecovery();
  if (pool === 'bp') return bpDays();
  return poolDays(pool).map((d, i) => [d, dayScore(d, lastMap), i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map(x => x[0]);
}
// Recovery: the leg stretch first the day of or after a run, otherwise the one you did longest ago.
function rankedRecovery() {
  const ran = (store.s.activities || []).some(a => a.type === 'run' && daysSince(actTime(a)) >= 0 && daysSince(actTime(a)) <= 1);
  const at = d => { const l = lastSessionFor(d.id); return l ? new Date(l.start).getTime() : 0; };
  const legs = d => (ran && d.id === 'rec-legs' ? 0 : 1);
  return [...recoveryDays()].sort((a, b) => legs(a) - legs(b) || at(a) - at(b));
}
export function suggestedDay(pool = 'full') { return rankedDays(undefined, pool)[0]; }

// ---------- This week ----------
const isStrength = s => !isRunDay(s.dayId) && !isRecovery(s.dayId) && !isBp(s.dayId);
export const weekTargets = () => ({ strength: store.settings().goalStrength, run: store.settings().goalRun });
// Rough energy use, as METs (kcal per kg of body weight per hour) from the 2024 Compendium of Physical Activities.
// Low end on purpose: session time includes the rests.
const METS = { strength: 3.5, short: 5, recovery: 2.3, bp: 2.8, drills: 3.5, run: 8.5, swim: 5.8, swimHard: 8 };
// kcal per kg. A run with a distance uses about 1 kcal per kg per km at any normal pace.
const actEnergy = (a, min) => (a.type === 'run' && +a.km ? +a.km : METS[a.type === 'swim' && a.effort === 'hard' ? 'swimHard' : a.type] * min / 60);
// Monday to Sunday: minutes per day split by kind, how many sessions of each kind, and rough calories (null without a weight).
export function weekStats(now = Date.now()) {
  const monday = (new Date(now).getDay() + 6) % 7;
  const days = Array.from({ length: 7 }, () => ({}));
  const count = { strength: 0, run: 0, swim: 0, recovery: 0, bp: 0 };
  let energy = 0;
  const add = (ts, kind, min, counts, perKg) => {
    const ago = daysSince(ts, now), i = monday - ago;
    if (ago < 0 || i < 0) return;
    days[i][kind] = (days[i][kind] || 0) + (min || 0);
    if (counts && kind in count) count[kind]++;
    energy += perKg || 0;
  };
  for (const s of store.s.sessions) {
    const kind = isRunDay(s.dayId) ? 'drills' : isRecovery(s.dayId) ? 'recovery' : isBp(s.dayId) ? 'bp' : 'strength';
    const min = s.end ? tookMin(s) : 0;
    add(s.start, kind, min, !s.partial, METS[/^s\d/.test(s.dayId) ? 'short' : kind] * min / 60);
  }
  for (const a of store.s.activities || []) {
    const min = a.sec ? a.sec / 60 : a.min || 0;
    add(actTime(a), a.type, min, true, actEnergy(a, min));
  }
  const minutes = Math.round(days.reduce((t, d) => t + Object.values(d).reduce((x, y) => x + y, 0), 0));
  // To the nearest 50: anything finer would pretend to know more than it does.
  const kcal = store.settings().weight ? Math.round(energy * store.settings().weight / 50) * 50 : null;
  return { days, count, minutes, kcal, today: monday };
}

// ---------- Best for today ----------
// Returns the session to do and a short reason key.
const RESTED = 0.6;      // share of a routine's muscles that must be rested
const LONG_BREAK = 7;    // days without strength after which a short session is the easier way back
export function recommend(now = Date.now()) {
  const acts = store.s.activities || [];
  const ago = ts => daysSince(ts, now);
  const minAgo = list => { const d = list.map(ago).filter(x => x >= 0); return d.length ? Math.min(...d) : null; };
  const sinceStrength = minAgo(store.s.sessions.filter(s => isStrength(s) && !s.partial).map(s => s.start));
  const sinceRun = minAgo(acts.filter(a => a.type === 'run').map(actTime));
  const soreLeg = acts.some(a => a.type === 'run' && ['sore', 'pain'].includes(a.leftLeg) && ago(actTime(a)) >= 0 && ago(actTime(a)) <= 2);
  const lastMap = muscleLastTrained();
  const rested = d => freshness(d, lastMap) >= RESTED;
  const recovery = why => ({ day: suggestedDay('recovery'), why });

  if (sinceStrength === 0) return recovery('trained');
  if (soreLeg) {
    const upper = rankedDays(lastMap).find(d => legShare(d) < 0.1);
    return upper && rested(upper) ? { day: upper, why: 'soreLeg' } : recovery('soreLeg');
  }
  if (sinceRun === 0) return recovery('ran');

  const goal = weekTargets(), { count } = weekStats(now);
  const routine = rankedDays(lastMap)[0];
  const lift = count.strength < goal.strength && rested(routine);
  const run = count.run < goal.run && sinceRun !== 1;
  // Both are open: take the one that is further behind its usual spacing. Strength wins a tie.
  const late = (since, perWeek) => (since == null ? 99 : since) * perWeek / 7;
  if (lift && (!run || late(sinceStrength, goal.strength) >= late(sinceRun, goal.run))) {
    if (sinceStrength != null && sinceStrength >= LONG_BREAK) return { day: suggestedDay(15), why: 'back' };
    return { day: routine, why: 'rested' };
  }
  if (run) return { day: dayById(RUN_QUICK), run: true, why: 'run' };
  return recovery(count.strength >= goal.strength && count.run >= goal.run ? 'goals' : 'resting');
}
