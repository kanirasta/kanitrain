import { t, L, setLang, getLang, LANGS } from './i18n.js';
import { store, requestPersistence } from './store.js';
import {
  data, loadData, dayById, buildSteps, estimateMinutes, exerciseIdsOf, exerciseHistory,
  lastValuesFor, muscleLastTrained, recentRunFor, actTime, daysSince, freshness, topMuscles, rankedDays,
  suggestedDay, isLowerUnilateral, lastSessionFor, resolveItem, homeReport, equipmentNeeded, timerFor, sideMode, canAlternate,
  RUN_DAY, RUN_QUICK, isRunDay, effortBand, isRecovery, isBp, bpStatus, poolOf,
  recommend, weekStats, expectedMinutes,
} from './plan.js';
import { mountVideo } from './video.js';
import { buildReport, parseReport, setReportRPE, setReportSideFeel, SIDE_FEELS, splitReport, joinReport, fmtTime, pace, fmtDist, actSec } from './report.js';
import { sync } from './sync.js';
import { unlockAudio, sound, buzz, keepAwake, isStandalone, isIOS } from './device.js';
import { applyLayout } from './display.js';
import { COLORS, applyColor } from './theme.js';

export const BUILD = '2026-12-29ze';
const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet');

const ui = {
  screen: 'home',       // home | train (routine preview) | workout | summary | calendar | history | settings
  calMonth: null,       // 'YYYY-MM' shown in the calendar
  calDay: null,         // 'YYYY-MM-DD' selected in the calendar
  dayId: null,          // day shown on home
  why: null,            // reason shown when the routine was opened from the recommendation
  extras: false,        // leg-readiness extras switched on for the workout about to start
  sheet: null,          // {type:'ex', exId, item} | {type:'days'} | {type:'steps'} | {type:'menu'}
  summaryId: null,
  summaryEdit: null,    // copy of a past workout while you edit it, so Cancel can put it back
  draft: null,          // {key, reps, weight}
  toast: null,
};

// ---------- helpers ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const muscleName = m => L(data.tax.muscles[m] || data.tax.mobilityTargets[m]) || m;
const equipName = q => L(data.tax.equipment[q]) || q;
const fmtClock = sec => { sec = Math.max(0, Math.ceil(sec)); const m = Math.floor(sec / 60); const s = sec % 60; return `${m}:${String(s).padStart(2, '0')}`; };
const fmtDur = ms => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const fmtDate = iso => new Date(iso).toLocaleDateString(getLang() === 'es' ? 'es-UY' : 'en-US', { weekday: 'short', day: 'numeric', month: 'short' });
function rel(ts) {
  const d = daysSince(ts);
  if (d == null) return t('never');
  if (d === 0) return t('todayShort');
  if (d === 1) return t('yesterday');
  return t('daysAgo', { n: d });
}
const dayTitle = d => L(d.name);
const perLabel = p => ({ side: t('perSide'), leg: t('perLeg'), arm: t('perArm'), step: t('perStep') }[p] || '');
const fmtW = w => (w == null || w === '' ? '' : `${+w} ${t('kg')}`);

function presc(item, exId) {
  const per = item.per ? ` ${perLabel(item.per)}` : '';
  // Holds run on a timer even when the plan (or the exercise it replaces) gives reps.
  if (exId && data.ex[exId] && data.ex[exId].timed) {
    const tm = timerFor(exId, item);
    return `${item.sets} × ${tm.work} s${per}`;
  }
  if (item.sides) {
    const l = item.sides.left, r = item.sides.right;
    return `${l.sets}×${l.reps} ${t('left').charAt(0)} / ${r.sets}×${r.reps} ${t('right').charAt(0)}`;
  }
  if (item.durationSec) {
    const d = item.durationSec >= 120 ? `${Math.round(item.durationSec / 60)} ${t('min')}` : `${item.durationSec} s`;
    return item.sets > 1 ? `${item.sets} × ${d}${per}` : `${d}${per}`;
  }
  return `${item.sets} × ${item.reps}${per}`;
}


function showToast(msg) {
  ui.toast = msg;
  render();
  setTimeout(() => { if (ui.toast === msg) { ui.toast = null; render(); } }, 2600);
}

// ---------- render root ----------
function render() {
  const s = ui.screen;
  let html = '';
  if (s === 'home') html = renderHome();
  else if (s === 'train') html = renderTrain();
  else if (s === 'workout') html = renderWorkout();
  else if (s === 'summary') html = renderSummary();
  else if (s === 'history') html = renderHistory();
  else if (s === 'calendar') html = renderCalendar();
  else if (s === 'settings') html = renderSettings();
  if (['home', 'train', 'calendar', 'history', 'settings'].includes(s)) {
    if (ui.updateReady) html = `<button class="update-bar" data-a="reload">${t('updateReady')}</button>` + html;
    html += renderTabs();
  }
  if (ui.toast) html += `<div class="toast">${esc(ui.toast)}</div>`;
  $app.innerHTML = html;
  if ($app.dataset.screen !== s) window.scrollTo(0, 0);
  $app.dataset.screen = s;
  renderSheet();
}

function renderTabs() {
  const tab = (id, label, icon) => `<button class="tab ${ui.screen === id || (id === 'home' && ui.screen === 'train') ? 'on' : ''}" data-a="go" data-to="${id}">${icon}<span>${label}</span></button>`;
  return `<nav class="tabs">
    ${tab('home', t('home'), ICON.today)}
    ${tab('calendar', t('calendar'), ICON.calendar)}
    ${tab('history', t('history'), ICON.history)}
    ${tab('settings', t('settings'), ICON.settings)}
  </nav>`;
}

// ---------- home ----------
// Greeting, the week at a glance, one recommendation, and plain buttons for everything else.
const recTitle = r => (r.run ? t('goRun') : dayTitle(r.day));
function renderHome() {
  const h = new Date().getHours(), name = (store.settings().name || '').trim();
  const hello = t(h < 5 || h >= 20 ? 'helloNight' : h < 12 ? 'helloMorning' : 'helloAfternoon');
  const active = store.s.active;
  const rec = recommend();
  const best = active ? `<section class="best card resume">
      <h2>${esc(dayTitle(dayById(active.dayId)))}</h2>
      <div class="row"><button class="btn primary big" data-a="resume">${t('resume')}</button><button class="btn ghost" data-a="discard">${t('discard')}</button></div></section>`
    : `<section class="best" aria-label="${t('bestToday')}">
      <h2>${esc(recTitle(rec))}</h2>
      <div class="row"><button class="btn primary big" data-a="best-start">${t('start')}</button><button class="eye-btn" data-a="best-see" aria-label="${t('seeIt')}">${ICON.eye}</button></div></section>`;
  const pend = pendingRun();
  const opt = (attrs, label, cls = '') => `<button class="btn ghost ${cls}" ${attrs}>${label}</button>`;
  return `<main class="home">
    <h1 class="hello">${esc(name ? `${hello}, ${name}` : hello)}</h1>
    ${weekChart()}
    ${best}
    <nav class="options">
      ${opt('data-a="pool" data-v="full"', t('optFull'))}${opt('data-a="mode" data-v="recovery"', t('modeRecovery'))}
      ${opt('data-a="pool" data-v="30"', t('optMin', { n: 30 }))}${opt('data-a="mode" data-v="bp"', t('modeBp'))}
      ${opt('data-a="pool" data-v="15"', t('optMin', { n: 15 }))}${opt('data-a="mode" data-v="run"', t('modeRun'))}
      ${pend ? opt(`data-a="log-run" data-sess="${pend.id}"`, t('howWasRun'), 'wide run-pending') : opt('data-a="log-act"', t('logActivity'), 'wide')}
    </nav>
  </main>`;
}

// One ring per day this week, coloured by what you did. A second activity that day goes inside the first.
// A heart in the middle: blood pressure holds. Grey ring: nothing yet. Tap a day for its log.
const RINGS = ['strength', 'run', 'swim', 'recovery'];
const KINDS = [...RINGS, 'bp'];
const HEART = 'M12 21C5 15.5 2 12.4 2 8.4 2 5.4 4.3 3 7.2 3 9.1 3 10.9 4 12 5.6 13.1 4 14.9 3 16.8 3 19.7 3 22 5.4 22 8.4 22 12.4 19 15.5 12 21z';
function weekChart() {
  const w = weekStats();
  const label = { strength: t('kind_strength'), run: t('run'), swim: t('swim'), recovery: t('modeRecovery'), bp: t('modeBp') };
  const mon = new Date(); mon.setHours(12, 0, 0, 0); mon.setDate(mon.getDate() - w.today);
  const cols = w.days.map((d, i) => {
    const date = new Date(mon); date.setDate(mon.getDate() + i);
    const did = RINGS.filter(k => k in d);
    const heart = 'bp' in d;
    const [gap, width] = did.length > (heart ? 2 : 3) ? [4, 3] : [7, 5]; // thinner rings for a very full day
    const hole = 19 - Math.max(did.length - 1, 0) * gap - width / 2, size = Math.min(16, hole * 1.3);
    const rings = (did.length ? did : ['none']).map((k, n) => `<circle class="k-${k}" cx="22" cy="22" r="${19 - n * gap}" stroke-width="${width}"/>`).join('')
      + (heart ? `<path class="heart" d="${HEART}" transform="translate(${22 - size / 2} ${22.4 - size / 2}) scale(${size / 24})"/>` : '');
    const said = `${date.toLocaleDateString(locale(), { weekday: 'long' })}: ${KINDS.filter(k => k in d).map(k => label[k]).join(', ') || t('calNothing')}`;
    return `<button class="wk-col${i === w.today ? ' today' : ''}" data-a="cal-day" data-d="${isoOf(date)}" aria-label="${esc(said)}"><svg class="rings" viewBox="0 0 44 44" aria-hidden="true">${rings}</svg><span>${date.toLocaleDateString(locale(), { weekday: 'narrow' })}</span></button>`;
  }).join('');
  // Only what you did this week needs explaining.
  const legend = KINDS.filter(k => w.days.some(d => k in d)).map(k => `<span>${k === 'bp' ? `<svg viewBox="0 0 24 24"><path class="heart" d="${HEART}"/></svg>` : `<i class="k-${k}"></i>`}${label[k]}</span>`).join('');
  return `<section class="week"><div class="week-head"><h2>${t('thisWeek')}</h2><span>${w.kcal ? `<small>~${w.kcal.toLocaleString(locale())} kcal</small>` : ''}<b>${w.minutes} ${t('min')}</b></span></div>
    <div class="wk-chart">${cols}</div>${legend ? `<div class="rings-legend">${legend}</div>` : ''}</section>`;
}

// ---------- routine preview ----------
function renderTrain() {
  if (!dayById(ui.dayId)) { ui.dayId = suggestedDay().id; ui.extras = false; ui.why = null; }
  const isRun = isRunDay(ui.dayId);
  const day = dayById(ui.dayId, ui.extras && !isRun);
  const pool = isRun ? 'run' : poolOf(day);
  const isRec = pool === 'recovery';
  const isBpDay = pool === 'bp';
  const isShort = pool === 30 || pool === 15;
  const active = store.s.active;
  const last = lastSessionFor(day.id);
  const muscles = topMuscles(day, 5).map(m => esc(muscleName(m))).join(', ');
  const loc = store.settings().location;
  const orWord = ` ${getLang() === 'es' ? 'o' : 'or'} `;
  const equip = equipmentNeeded(day).map(g => `<li class="${loc === 'home' ? (g.owned ? 'have' : 'need') : ''}">${esc(g.types.map(equipName).join(orWord))}${g.optional ? ` <small>(${t('optional')})</small>` : ''}</li>`).join('');
  const report = loc === 'home' && !isRun && !isRec && !isBpDay ? homeReport(day) : null;
  const locSeg = isRun || isRec || isBpDay ? '' : `<div class="seg loc">${[['home', t('atHome')], ['gym', t('atGym')]].map(([v, l]) => `<button class="${loc === v ? 'on' : ''}" data-a="set" data-k="location" data-v="${v}">${l}</button>`).join('')}</div>`;
  const gymCard = report && report.gymBetter ? `<div class="card gym-hint"><b>${t('betterAtGym')}</b>
      <ul class="plain">${report.missing.map(m => `<li>${esc(L(data.ex[m.exId].name))}: ${t('needs')} ${esc(m.needs.map(g => g.map(equipName).join(orWord)).join(', '))}</li>`).join('')}
      ${report.partial.map(sw => `<li>${esc(L(data.ex[sw.from].name))} → ${esc(L(data.ex[sw.to].name))}: ${esc(L(sw.note))}</li>`).join('')}</ul>
      <button class="btn ghost small" data-a="set" data-k="location" data-v="gym">${t('switchToGym')}</button></div>` : '';
  const swapLine = report && report.swaps.length && !report.gymBetter ? `<p class="muted small home-ok">${t('homeSwaps', { n: report.swaps.length })}</p>` : '';
  const run = isRun || isRec || isBpDay ? null : recentRunFor(day);
  const runCard = run ? `<div class="card run-hint"><p>${t('ranHint', { when: rel(actTime(run)).toLowerCase(), effort: t('effort_' + run.effort).toLowerCase() })}</p>
      <button class="btn ghost small" data-a="days">${t('changeDay')}</button></div>` : '';

  const blocks = day.blocks.map(b => {
    const title = b.type === 'warmup' ? t('block_warmup') : L(b.name);
    const rows = b.items.map((item, ii) => {
      const r = resolveItem(item);
      const ex = data.ex[r.exId];
      const sub = r.swap ? `<small class="swap ${r.swap.reason === 'load' ? 'good' : r.swap.fit}">${t('insteadOf', { name: L(data.ex[r.swap.from].name) })}</small>`
        : r.missing.length ? `<small class="swap missing">${t('needs')} ${esc(r.missing.map(g => g.map(equipName).join(orWord)).join(', '))}</small>` : '';
      return `<button class="ex-row" data-a="ex" data-ex="${ex.id}" data-block="${b.id}" data-item="${ii}">
        <span class="ex-name">${esc(L(ex.name))}${ICON.eye}${sub}</span>
        <span class="ex-presc">${esc(presc(item, r.exId))}</span>
      </button>`;
    }).join('');
    return `<section class="block${b.extra ? ' extra' : ''}"><h3>${esc(title)}</h3>${rows}</section>`;
  }).join('');

  const runSeg = isRun ? `<div class="seg run-kind">${[[RUN_QUICK, t('runQuick')], [RUN_DAY, t('runFull')]].map(([v, l]) =>
    `<button class="${day.id === v ? 'on' : ''}" data-a="run-kind" data-v="${v}">${l}</button>`).join('')}</div>` : '';
  const strength = !isRun && !isRec && !isBpDay;
  const info = [equip ? `<div class="info-line"><span>${t('equipment')}</span><ul class="equip">${equip}</ul></div>` : '',
    strength ? `<div class="info-line"><span>${t('muscles')}</span><p>${muscles}</p></div>` : ''].join('');
  return `<main class="train">
    <button class="back-link" data-a="go" data-to="home">${ICON.left}${t('home')}</button>
    <header class="top">
      <div>
        <h1>${esc(dayTitle(day))}</h1>
        <p class="muted">${t('estTime', { min: expectedMinutes(day) })}${last ? ` · ${t('doneOn', { when: rel(last.start) })}` : ''}</p>
        ${ui.why ? `<p class="why">${t('why_' + ui.why)}</p>` : ''}
      </div>
      ${isRun ? '' : `<button class="btn ghost small" data-a="days">${t('changeDay')}</button>`}
    </header>
    ${runSeg}${isShort || day.id === RUN_QUICK ? `<p class="muted small run-intro">${t(isShort ? 'shortIntro' : 'runQuickIntro')}</p>` : ''}${isBpDay ? bpCard(day) : ''}
    ${runCard}${locSeg}${gymCard}${swapLine}
    ${strength && !isShort ? `<div class="leg-extras switch-row"><span>${t('legExtras')}</span>
      <button class="switch ${ui.extras ? 'on' : ''}" role="switch" aria-checked="${ui.extras}" data-a="extras" aria-label="${t('legExtras')}"><span></span></button></div>` : ''}
    ${info}
    <section class="plan">${blocks}</section>
    <div class="start-bar"><button class="btn primary big" data-a="start" ${active ? 'disabled' : ''}>${t('start')}</button></div>
  </main>`;
}

// Blood pressure sessions: this week's count, how to adjust from last time, and who should ask a doctor first.
function bpCard(day) {
  const b = bpStatus();
  const last = lastSessionFor(day.id);
  const adj = last && last.rpe != null && day.id === 'bp-wall' ? (last.rpe <= 6 ? t('bpLower') : last.rpe >= 10 ? t('bpHigher') : t('bpKeep')) : '';
  // The safety notes stay open until you have done one session.
  return `<section class="bp-card"><h2>${t('bpWeek', { n: b.week, total: b.target })}</h2>
      <div class="bp-dots">${Array.from({ length: b.target }, (_, i) => `<i class="${i < b.week ? 'd' : ''}"></i>`).join('')}</div>
      ${last && last.sets.length >= last.totalSteps && daysSince(last.start) <= 1 ? `<p class="bp-rest">${t('bpRest', { when: rel(last.start).toLowerCase() })}</p>` : ''}
      ${adj ? `<p class="bp-adj">${t('bpLast', { n: last.rpe })} ${adj}</p>` : ''}
      <details class="bp-safe"${b.last ? '' : ' open'}><summary>${t('bpSafeTitle')}</summary><ul class="cues">${['bpSafe1', 'bpSafe2', 'bpSafe3'].map(k => `<li>${t(k)}</li>`).join('')}</ul></details></section>`;
}

// ---------- sheets ----------
function renderSheet() {
  const sh = ui.sheet;
  if (!sh) {
    $sheet.innerHTML = ''; $sheet.className = ''; delete $sheet.dataset.key; document.body.classList.remove('locked');
    return;
  }
  let body = '';
  if (sh.type === 'ex') body = renderExSheet(sh);
  else if (sh.type === 'days') body = renderDaysSheet();
  else if (sh.type === 'steps') body = renderStepsSheet();
  else if (sh.type === 'menu') body = renderMenuSheet();
  else if (sh.type === 'activity') body = renderActivitySheet(sh);
  else if (sh.type === 'act-view') body = renderActivityView(sh);
  // Keep an open video iframe alive across re-renders.
  const keepScroll = $sheet.querySelector('.sheet-body')?.scrollTop || 0;
  if ($sheet.dataset.key === JSON.stringify(sh) && $sheet.innerHTML) return;
  $sheet.dataset.key = JSON.stringify(sh);
  $sheet.className = 'open';
  document.body.classList.add('locked');
  $sheet.innerHTML = `<div class="scrim" data-a="close"></div>
    <div class="sheet" role="dialog">
      <div class="sheet-head" data-drag><div class="grab"></div>
        <button class="close" data-a="close" aria-label="${t('close')}">${ICON.x}</button></div>
      <div class="sheet-body">${body}
        ${sh.type === 'act-view' ? '' : `<button class="btn ghost sheet-done" data-a="close">${t('close')}</button>`}</div></div>`;
  $sheet.querySelector('.sheet-body').scrollTop = keepScroll;
}

// A block of a routine, including the leg-readiness extras (their ids start with x-).
function blockOf(dayId, blockId) {
  const day = dayById(dayId, String(blockId).startsWith('x-'));
  return day ? day.blocks.find(b => b.id === blockId) : null;
}

function renderExSheet({ exId, blockId, itemIdx, dayId }) {
  const ex = data.ex[exId];
  const item = blockId != null ? blockOf(dayId, blockId)?.items[itemIdx] : null;
  const v = ex.videos[0];
  const lastMap = muscleLastTrained();
  const prim = ex.muscles.primary.map(m => `<span class="chip strong">${esc(muscleName(m))}</span>`).join('');
  const sec = ex.muscles.secondary.map(m => `<span class="chip">${esc(muscleName(m))}</span>`).join('');
  const mob = (ex.mobilityTargets || []).map(m => `<span class="chip">${esc(muscleName(m))}</span>`).join('');
  const equip = ex.equipment.map(g => g.anyOf.filter(q => q !== 'none').map(equipName).join(` ${getLang() === 'es' ? 'o' : 'or'} `)).filter(Boolean).join(', ');
  const steps = (L(ex.instructions) || []).map(s => `<li>${esc(s)}</li>`).join('');
  const cues = (L(ex.cues) || []).map(s => `<li>${esc(s)}</li>`).join('');
  const hist = exerciseHistory(exId, 4).map(h => `<li><span class="muted">${fmtDate(h.date)}</span> ${h.sets.map(s =>
    `${s.side ? (s.side === 'left' ? 'L ' : 'R ') : ''}${s.weight ? `${+s.weight}×` : ''}${s.reps ?? (s.durationSec ? s.durationSec + 's' : '')}`).join(', ')}</li>`).join('');
  const video = v ? `<div class="video" id="video" data-yt="${esc(v.youtubeId)}" data-start="${v.startSec || 0}" data-end="${v.endSec || ''}">
      <button class="btn primary" data-a="video">${ICON.play} ${t('watchVideo')}</button>
      <p class="muted small">${esc(v.title || '')}${v.channel ? ' · ' + esc(v.channel) : ''}</p>
      <a class="link" href="https://www.youtube.com/watch?v=${esc(v.youtubeId)}${v.startSec ? '&t=' + v.startSec + 's' : ''}" target="_blank" rel="noopener">${t('openYoutube')}</a>
    </div>` : `<p class="muted">${t('noVideo')}</p>`;
  const leftFirst = isLowerUnilateral(ex) ? `<p class="badge-left">${t('leftFirst')}</p>` : '';
  const res = item ? resolveItem(item) : null;
  const swapNote = res && res.swap ? `<p class="swap-note"><b>${t('homeSwap')}</b> ${t('insteadOf', { name: L(data.ex[res.swap.from].name) })}. ${esc(L(res.swap.note))}</p>` : '';
  return `<h2 class="sheet-title">${esc(L(ex.name))}</h2>
    ${item ? `<p class="presc-line">${t('prescription')}: <b>${esc(presc(item))}</b>${item.note ? ` · ${esc(item.note)}` : ''}</p>` : ''}
    ${swapNote}${leftFirst}${sideModeSeg(ex, item, dayId, blockId)}
    ${video}
    <div class="chips">${prim}${sec}${mob}</div>
    ${equip ? `<p class="muted">${t('equipment')}: ${esc(equip)}</p>` : ''}
    <h3>${t('howTo')}</h3><ol class="steps">${steps}</ol>
    ${cues ? `<h3>${t('cues')}</h3><ul class="cues">${cues}</ul>` : ''}
    <h3>${t('history')}</h3>${hist ? `<ul class="hist">${hist}</ul>` : `<p class="muted">${t('noHistory')}</p>`}
    <h3>${t('notes')}</h3>
    <textarea class="notes" data-note="${ex.id}" placeholder="${t('notesPh')}">${esc(store.s.notes[ex.id] || '')}</textarea>
    <p class="muted tiny">${t('reviewFlag')} · ${esc(ex.sourceName)}</p>`;
}

function sideModeSeg(ex, item, dayId, blockId) {
  if (!item) return '';
  const block = blockOf(dayId, blockId);
  if (!block || !canAlternate(item, ex.id, block.type)) return '';
  const m = sideMode(ex.id);
  return `<div class="side-mode"><h3>${t('sidesTitle')}</h3><div class="seg">
    <button class="${m === 'alt' ? 'on' : ''}" data-a="side-mode" data-ex="${ex.id}" data-v="alt">${t('sidesAlt')}</button>
    <button class="${m === 'split' ? 'on' : ''}" data-a="side-mode" data-ex="${ex.id}" data-v="split">${t('sidesSplit')}</button></div>
    <p class="muted small">${m === 'alt' ? t('sidesAltHint') : t('sidesSplitHint')}</p></div>`;
}

// Change how a single-leg/arm exercise is done. Mid-workout it applies right away if you have not started it yet.
function setSideMode(exId, mode) {
  (store.s.sideModes ||= {})[exId] = mode;
  store.setActive(store.s.active);
  const a = store.s.active;
  if (!a || ui.screen !== 'workout') return;
  const oldSteps = steps;
  const items = new Set(oldSteps.filter(s => s.exId === exId).map(s => `${s.blockId}:${s.itemIdx}`));
  const started = [...items].filter(it => Object.keys(a.done).some(k => k.startsWith(it + ':')));
  if (started.length) { store.setActive(a); showToast(t('sidesNextTime')); return; }
  (a.modes ||= {})[exId] = mode;
  loadSteps(a.dayId, a.location || 'gym', a.modes, !!a.extras);
  const remap = list => {
    const out = []; const added = new Set();
    for (const k of list) {
      const it = k.split(':').slice(0, 2).join(':');
      if (!items.has(it)) { if (stepMap[k]) out.push(k); continue; }
      if (added.has(it)) continue;
      added.add(it);
      out.push(...steps.filter(s => `${s.blockId}:${s.itemIdx}` === it).map(s => s.key));
    }
    return out;
  };
  const curKey = a.order[a.pos];
  a.order = remap(a.order); a.plan = remap(a.plan || a.order);
  const ci = a.order.indexOf(curKey);
  if (ci >= 0) a.pos = ci; else { let p = 0; while (p < a.order.length && a.done[a.order[p]]) p++; a.pos = Math.min(p, a.order.length - 1); }
  ui.draft = null; a.draft = null;
  store.setActive(a);
}

function renderDaysSheet() {
  const lastMap = muscleLastTrained();
  const pool = isRunDay(ui.dayId) ? 'full' : poolOf(dayById(ui.dayId));
  const isRec = pool === 'recovery' || pool === 'bp';
  const top = suggestedDay(pool).id;
  const row = d => {
    const f = Math.round(freshness(d, lastMap) * 100);
    const last = lastSessionFor(d.id);
    return `<button class="day-row ${d.id === ui.dayId ? 'on' : ''}" data-a="pickday" data-day="${d.id}">
      <div class="day-head"><b>${esc(dayTitle(d))}</b>${d.id === top ? `<span class="next-badge">${t('upNext')}</span>` : ''}${store.settings().location === 'home' && homeReport(d).gymBetter ? `<span class="gym-badge">${t('gymBadge')}</span>` : ''}${isRec ? '' : `<span class="fresh">${t('freshness', { pct: f })}</span>`}</div>
      <p class="muted small day-last">${pool === 'full' ? '' : `${t('estTime', { min: estimateMinutes(d) })} · `}${last ? t('doneOn', { when: rel(last.start) }) : t('notDone')}${recentRunFor(d) ? ` · ${t('afterRun')}` : ''}</p></button>`;
  };
  return `<h2 class="sheet-title">${t('pickDay')}</h2>${pool === 'bp' ? `<p class="muted">${t('sortedBpHint')}</p>` : ''}${rankedDays(lastMap, pool).map(row).join('')}`;
}

// ---------- workout engine ----------
let steps = [], stepMap = {};
function loadSteps(dayId, location, modes, extras) { steps = buildSteps(dayById(dayId, extras), location, modes); stepMap = Object.fromEntries(steps.map(s => [s.key, s])); }

function startWorkout() {
  unlockAudio();
  const day = dayById(ui.dayId);
  const location = store.settings().location;
  const extras = !!ui.extras && !isRunDay(day) && poolOf(day) === 'full';
  loadSteps(day.id, location, {}, extras);
  const modes = Object.fromEntries([...new Set(steps.map(s => s.exId))].map(id => [id, sideMode(id)]));
  store.setActive({
    id: 's' + Date.now(), dayId: day.id, start: new Date().toISOString(),
    location, order: steps.map(s => s.key), plan: steps.map(s => s.key), pos: 0, done: {}, phase: 'work', restEnd: null, restTotal: 0,
    timer: null, workAt: Date.now(), rest: null, redos: {}, events: [], modes, extras,
  });
  ui.draft = null;
  ui.screen = 'workout';
  keepAwake(true);
  requestPersistence();
  render();
}

function resumeWorkout() {
  unlockAudio();
  const a = store.s.active;
  loadSteps(a.dayId, a.location || 'gym', a.modes || {}, !!a.extras);
  a.order = a.order.filter(k => stepMap[k]);
  logEvent('resume');
  store.setActive(a);
  ui.screen = 'workout';
  keepAwake(true);
  render();
}

const A = () => store.s.active;
// Timing for the report: when the current set started, and the rest after each set.
function logEvent(type, extra = {}) { const a = A(); (a.events ||= []).push({ type, at: new Date().toISOString(), ...extra }); }
// how: 'timer' (ran out), 'skip' (Skip rest or Skip), 'jump' (picked another step), 'finish'.
function endRest(at = Date.now(), how = 'skip') {
  const a = A();
  if (a.rest && a.done[a.rest.key]) {
    const d = a.done[a.rest.key];
    d.restSec = Math.max(0, Math.round((at - a.rest.start) / 1000));
    d.restTargetSec = a.restTotal;
    d.restPlannedSec = a.rest.planned ?? a.restTotal;
    d.restEnd = how;
    if (a.rest.adj) { d.restAdjustSec = a.rest.adj; d.restAdjusts = a.rest.adjN || 0; }
  }
  a.rest = null; a.phase = 'work'; a.restEnd = null; a.workAt = at;
}
const cur = () => stepMap[A().order[A().pos]];
// Skipped exercises (a.skipped holds "block:item") wait at the end of the order and are only offered on the wrap-up screen.
const itemOf = key => key.split(':').slice(0, 2).join(':');
const isSkipped = key => !A().done[key] && (A().skipped || []).includes(itemOf(key));
const skippedItems = () => [...new Set(A().order.filter(isSkipped).map(itemOf))];
// Move to the next set to do. Returns 'work', 'wrap' (only skipped exercises left) or 'end' (all done).
function advance() {
  const a = A();
  let p = a.order.findIndex((k, i) => i >= a.pos && !a.done[k] && !isSkipped(k));
  if (p >= 0) { a.pos = p; return 'work'; }
  p = a.order.findIndex(isSkipped);
  if (p < 0) { a.pos = a.order.length; return 'end'; }
  a.pos = p; a.phase = 'wrap'; a.wrapAt = Date.now(); a.restEnd = null; a.rest = null;
  return 'wrap';
}
// Put skipped exercises back in the workout, right at the current position.
function unskip(items) {
  const a = A();
  const back = a.order.filter(k => isSkipped(k) && items.includes(itemOf(k)));
  const head = a.order.slice(0, a.pos).filter(k => !back.includes(k));
  a.order = [...head, ...back, ...a.order.slice(a.pos).filter(k => !back.includes(k))];
  a.pos = head.length;
  a.skipped = a.skipped.filter(it => !items.includes(it));
  logEvent('unskip', { exIds: [...new Set(back.map(k => stepMap[k].exId))] });
  a.phase = 'work'; a.timer = null; ui.draft = null; a.workAt = Date.now();
  store.setActive(a);
  ui.sheet = null;
  render();
}
// Blocks with auto run their timers hands-free. Stretching and yoga: once you start the first hold, the next ones
// follow by themselves, but after a skip you start the next one. auto 'first' (quick run warm-up): every move starts
// as soon as it is on screen, the first one and the one after a skip included.
function autoStart() {
  const a = A(), step = cur();
  if (!step?.auto || a.phase !== 'work' || a.timer || !(step.autoFirst || Object.keys(a.done).length)) return;
  startTimer(step);
}

function draftFor(step) {
  if (ui.draft && ui.draft.key === step.key) return ui.draft;
  const a = A();
  if (a.draft && a.draft.key === step.key) return (ui.draft = a.draft);
  const prev = a.done[step.key];
  // Weight: this set if redone, else the latest set of this exercise today (same side first), else last session.
  const today = Object.entries(a.done).filter(([k]) => stepMap[k]?.exId === step.exId && a.done[k].weight != null)
    .sort((x, y) => x[1].at.localeCompare(y[1].at));
  const todaySame = today.filter(([k]) => stepMap[k].side === step.side);
  const pick = arr => arr.length ? arr[arr.length - 1][1].weight : null;
  const last = lastValuesFor(step);
  if (step.alt) {
    const lastL = lastValuesFor({ ...step, side: 'left' });
    ui.draft = { key: step.key, repsL: prev?.repsL ?? step.repsL, repsR: prev?.repsR ?? step.repsR,
      weight: prev?.weight ?? pick(today) ?? lastL?.weight ?? null };
    return ui.draft;
  }
  // Exercises can carry a suggested starting weight (exercises.json suggestedWeightKg): used when last time was lighter.
  const sug = data.ex[step.exId]?.suggestedWeightKg ?? null;
  const fromLast = last?.weight != null && sug != null ? Math.max(+last.weight, sug) : (last?.weight ?? sug);
  ui.draft = {
    key: step.key,
    reps: prev?.reps ?? step.reps ?? null,
    weight: prev?.weight ?? pick(todaySame) ?? pick(today) ?? (step.weighted ? fromLast : null) ?? null,
  };
  return ui.draft;
}

function startTimer(step) {
  const a = A(), tm = a.timer;
  const remaining = tm ? tm.remaining : step.durationSec;
  a.timer = { running: true, endAt: Date.now() + remaining * 1000, remaining, lastBeep: null, pauses: tm ? tm.pauses || 0 : 0 };
}

function completeStep(extra = {}) {
  const a = A();
  const step = cur();
  if (!step) return;
  const d = draftFor(step);
  const now = Date.now();
  const tm = a.timer;
  let timerSec = null;
  if (step.durationSec && tm) timerSec = Math.round(step.durationSec - Math.max(0, tm.running ? (tm.endAt - now) / 1000 : tm.remaining));
  a.done[step.key] = {
    reps: step.durationSec ? null : d.reps, weight: step.weighted ? d.weight : null,
    ...(step.alt ? { alt: true, reps: null, repsL: d.repsL, repsR: d.repsR, targetL: step.repsL, targetR: step.repsR } : {}),
    durationSec: step.durationSec || null, at: new Date(now).toISOString(),
    target: step.durationSec ? null : (step.reps ?? null), swapFrom: step.swapFrom || null,
    workSec: a.workAt ? Math.round((now - a.workAt) / 1000) : null,
    ...(step.durationSec ? { timerSec, pauses: (tm && tm.pauses) || 0 } : {}),
    ...(a.redos && a.redos[step.key] ? { redone: a.redos[step.key] } : {}),
    ...extra,
  };
  a.timer = null;
  ui.draft = null; a.draft = null;
  const next = advance();
  if (next === 'end') { store.setActive(a); finishWorkout(); return; }
  if (next === 'wrap') { store.setActive(a); sound.tap(); render(); return; }
  const rest = step.restAfter || 0;
  if (rest > 0) { a.phase = 'rest'; a.restTotal = rest; a.restEnd = now + rest * 1000; a.rest = { key: step.key, start: now, planned: rest, adj: 0, adjN: 0 }; }
  else { a.phase = 'work'; a.workAt = now; autoStart(); }
  store.setActive(a);
  sound.tap();
  render();
}

function goBack() {
  const a = A();
  a.phase = 'work'; a.restEnd = null; a.rest = null;
  a.workAt = Date.now();
  // previous step in order that is done
  let p = a.pos - 1;
  while (p >= 0 && !a.done[a.order[p]]) p--;
  if (p < 0) { store.setActive(a); render(); return; }
  const key = a.order[p];
  const prev = a.done[key];
  delete a.done[key];
  (a.redos ||= {})[key] = (a.redos[key] || 0) + 1;
  logEvent('back', { key, exId: stepMap[key].exId });
  a.pos = p;
  a.timer = null;
  ui.draft = a.draft = prev.alt ? { key, repsL: prev.repsL, repsR: prev.repsR, weight: prev.weight } : { key, reps: prev.reps ?? stepMap[key].reps, weight: prev.weight };
  store.setActive(a);
  render();
}

function skipExercise() {
  // Leave out this exercise's remaining sets (same block + item). They wait at the end for the wrap-up screen.
  const a = A();
  const step = cur();
  const item = itemOf(step.key);
  const before = a.order.slice(0, a.pos);
  const rest = a.order.slice(a.pos);
  const moved = rest.filter(k => itemOf(k) === item && !a.done[k]);
  const keep = rest.filter(k => !moved.includes(k));
  a.order = [...before, ...keep, ...moved];
  a.skipped = [...(a.skipped || []).filter(it => it !== item), item];
  logEvent('skip', { key: step.key, exId: step.exId, sets: moved.length });
  a.phase = 'work'; advance();
  a.timer = null; ui.draft = null; a.workAt = Date.now();
  store.setActive(a);
  ui.sheet = null;
  render();
}

function jumpTo(key) {
  const a = A();
  if (a.done[key]) return;
  if (isSkipped(key)) { if (a.phase === 'rest') endRest(Date.now(), 'jump'); unskip([itemOf(key)]); return; }
  a.order = a.order.filter(k => k !== key);
  a.order.splice(a.pos, 0, key);
  if (a.phase === 'rest') endRest(Date.now(), 'jump');
  logEvent('jump', { key, exId: stepMap[key].exId });
  a.phase = 'work'; a.timer = null; ui.draft = null; a.workAt = Date.now();
  store.setActive(a);
  ui.sheet = null;
  render();
}

function finishWorkout() {
  const a = A();
  if (a.phase === 'rest') endRest(Date.now(), 'finish');
  // On the wrap-up screen the workout ended when the last set did, not when Finish was tapped.
  const end = new Date(a.phase === 'wrap' && a.wrapAt ? a.wrapAt : Date.now()).toISOString();
  logEvent('finish');
  // Alternating sets are logged as a left set and a right set, same as one-side-then-the-other.
  const sideKey = (k, side) => k.replace(':alt:', `:${side}:`);
  const sets = a.order.filter(k => a.done[k]).flatMap(k => {
    const s = stepMap[k]; const d = a.done[k];
    if (!d.alt) return [{ key: k, exId: s.exId, side: s.side, setNo: s.setNo, blockId: s.blockId, ...d }];
    const { repsL, repsR, targetL, targetR, alt, ...rest } = d;
    const out = [{ ...rest, key: sideKey(k, 'left'), exId: s.exId, side: 'left', setNo: s.setNo, blockId: s.blockId, reps: repsL, target: targetL, alternating: true }];
    if (repsR || targetR) out.push({ ...rest, key: sideKey(k, 'right'), exId: s.exId, side: 'right', setNo: s.setNo, blockId: s.blockId, reps: repsR, target: targetR, alternating: true });
    return out;
  }).sort((x, y) => x.at.localeCompare(y.at));
  const skipped = (a.plan || a.order).filter(k => !a.done[k] && stepMap[k]).flatMap(k => {
    const s = stepMap[k];
    const base = { exId: s.exId, setNo: s.setNo, blockId: s.blockId, durationSec: s.durationSec || null, swapFrom: s.swapFrom || null };
    if (!s.alt) return [{ ...base, key: k, side: s.side, target: s.reps ?? null }];
    return [{ ...base, key: sideKey(k, 'left'), side: 'left', target: s.repsL }, ...(s.repsR ? [{ ...base, key: sideKey(k, 'right'), side: 'right', target: s.repsR }] : [])];
  });
  const total = sets.length + skipped.length;
  const st = store.settings();
  const sess = {
    id: a.id, dayId: a.dayId, start: a.start, end,
    sets, totalSteps: total, partial: sets.length < total / 2, notes: '',
    location: a.location || 'gym', plan: [...sets.map(x => x.key), ...skipped.map(x => x.key)], skipped, events: a.events || [], rpe: null,
    extras: !!a.extras,
    settings: { restStrength: st.restStrength, restCircuit: st.restCircuit, restSides: st.restSides },
    // Hold timers (work/rest seconds) as set for this workout.
    timers: Object.fromEntries([...new Set(sets.filter(x => data.ex[x.exId]?.timed).map(x => x.exId))].map(id => [id, timerFor(id)])),
  };
  sess.report = buildReport(sess);
  store.addSession(sess);
  store.setActive(null);
  keepAwake(false);
  sound.end();
  ui.summaryId = sess.id;
  ui.summaryFrom = 'home';
  ui.screen = 'summary';
  ui.dayId = null; ui.extras = false;
  render();
}

// ---------- workout view ----------
function renderWorkout() {
  const a = A();
  if (!a) { ui.screen = 'home'; return renderHome(); }
  const day = dayById(a.dayId);
  const doneCount = Object.keys(a.done).length;
  const total = a.order.filter(k => !isSkipped(k)).length;
  const pct = total ? Math.round(doneCount / total * 100) : 0;
  const step = cur();
  const ex = data.ex[step.exId];
  const top = `<header class="wo-top">
      <button class="icon-btn" data-a="menu" aria-label="menu">${ICON.dots}</button>
      <div class="wo-progress"><div class="bar"><i style="width:${pct}%"></i></div>
        <span class="muted small">${doneCount}/${total} · <span data-elapsed>${fmtClock(((a.phase === 'wrap' ? a.wrapAt : Date.now()) - new Date(a.start)) / 1000)}</span></span></div>
      <button class="icon-btn" data-a="steps" aria-label="${t('allSteps')}">${ICON.list}</button>
    </header>`;

  if (a.phase === 'wrap') {
    const rows = skippedItems().map(it => {
      const left = a.order.filter(k => isSkipped(k) && itemOf(k) === it);
      const n = left.length;
      return `<button class="menu-row" data-a="wrap-do" data-item="${it}">${esc(L(data.ex[stepMap[left[0]].exId].name))}<small>${t(n === 1 ? 'wrapSet' : 'wrapSets', { n })}</small></button>`;
    }).join('');
    return `<main class="workout wrap">${top}
      <div class="wo-wrap"><h1>${t('wrapTitle')}</h1>
        <p class="muted">${t('wrapHint')}</p>
        <div class="card">${rows}</div>
        <button class="btn ghost" data-a="wrap-do">${t('wrapDoAll')}</button></div>
      <footer class="wo-actions"><button class="btn ghost" data-a="back" ${doneCount ? '' : 'disabled'}>${t('back')}</button>
        <button class="btn primary big" data-a="wrap-finish">${t('finishEarly')}</button></footer>
    </main>`;
  }

  if (a.phase === 'rest') {
    const left = (a.restEnd - Date.now()) / 1000;
    const nx = step;
    const nex = data.ex[nx.exId];
    return `<main class="workout rest">${top}
      <div class="rest-wrap">
        <div class="rest-main"><p class="eyebrow">${t('rest')}</p>
        <div class="ring" style="--p:${Math.max(0, left / a.restTotal)}"><span data-rest>${fmtClock(left)}</span></div>
        <div class="row center"><button class="btn ghost" data-a="rest-add" data-d="-15">−15 s</button><button class="btn ghost" data-a="rest-add" data-d="15">+15 s</button></div></div>
        <div class="card next-card" data-a="ex" data-ex="${nex.id}" data-block="${nx.blockId}" data-item="${nx.itemIdx}">
          <p class="eyebrow">${t('nextUp')}</p>
          <b>${esc(L(nex.name))} ${ICON.eye}</b>
          <p class="muted">${esc(stepLabel(nx))}${nx.side ? ` · ${t(nx.side)}` : ''} · ${esc(targetText(nx))}</p>
        </div>
      </div>
      <footer class="wo-actions"><button class="btn ghost" data-a="back">${t('back')}</button>
        <button class="btn primary big" data-a="skiprest">${t('skipRest')}</button></footer>
    </main>`;
  }

  if (step.autoFirst && !a.timer) { autoStart(); store.setActive(a); }
  const d = draftFor(step);
  const last = step.alt ? lastValuesFor({ ...step, side: 'left' }) : lastValuesFor(step);
  const lastTxt = last && !step.durationSec ? t('lastTime', { v: `${last.weight ? fmtW(last.weight) + ' × ' : ''}${last.reps ?? (last.durationSec ? last.durationSec + ' s' : '')}` }) : '';
  const blockTitle = step.blockType === 'warmup' ? t('block_warmup') : L(step.blockName);
  const showLeftFirst = isLowerUnilateral(ex) && (step.side === 'left' && step.setNo === 1 || (!step.side && step.per === 'side'));
  const sideBadge = step.side ? `<span class="side ${step.side}">${t(step.side)}</span>` : '';

  let center;
  if (step.durationSec) {
    const tm = a.timer;
    const remaining = tm ? (tm.running ? (tm.endAt - Date.now()) / 1000 : tm.remaining) : step.durationSec;
    const btn = !tm ? `<button class="btn primary" data-a="timer-start">${ICON.play} ${t('startTimer')}</button>`
      : tm.running ? `<button class="btn ghost" data-a="timer-pause">${t('pause')}</button>`
        : `<button class="btn primary" data-a="timer-start">${t('resumeTimer')}</button>`;
    const iv = step.timed ? (() => {
      const tmr = timerFor(step.exId);
      const edit = ui.tmrEdit === step.exId ? `<div class="tmr-edit">
          <div class="stepper small"><button class="step-btn" data-a="tmr" data-k="work" data-d="-5">−</button><div class="num"><b>${tmr.work} s</b><span>${t('tmrWork')}</span></div><button class="step-btn" data-a="tmr" data-k="work" data-d="5">+</button></div>
          <div class="stepper small"><button class="step-btn" data-a="tmr" data-k="rest" data-d="-5">−</button><div class="num"><b>${tmr.rest} s</b><span>${t('tmrRest')}</span></div><button class="step-btn" data-a="tmr" data-k="rest" data-d="5">+</button></div>
          <p class="muted small">${t('tmrRemembered')}</p></div>` : '';
      return `<button class="tmr-line" data-a="tmr-edit">${t('tmrLine', { work: tmr.work, rest: tmr.rest })} · <u>${ui.tmrEdit === step.exId ? t('tmrDone') : t('tmrAdjust')}</u></button>${edit}`;
    })() : '';
    const segLine = step.segments > 1 ? `<p class="seg-label" data-seg>${t('position', { n: Math.min(step.segments, Math.floor((step.durationSec - remaining) / (step.durationSec / step.segments)) + 1), total: step.segments })}</p>` : '';
    center = `${segLine}<div class="ring big" style="--p:${Math.max(0, remaining / step.durationSec)}"><span data-timer>${fmtClock(remaining)}</span></div>
      <div class="row center">${btn}</div>${iv}`;
  } else if (step.alt) {
    const sideStep = (k, label, cls) => `<div class="stepper alt-side ${cls}">
        <button class="step-btn" data-a="reps" data-side="${k}" data-d="-1">−</button>
        <div class="num"><b>${d[k] ?? '-'}</b><span><span class="side ${cls}">${label}</span> ${t('reps')}</span></div>
        <button class="step-btn" data-a="reps" data-side="${k}" data-d="1">+</button></div>`;
    center = `<div class="target alt">${sideStep('repsL', t('left'), 'left')}${step.repsR || d.repsR ? sideStep('repsR', t('right'), 'right') : ''}
      ${step.weighted ? `<div class="stepper weight">
        <button class="step-btn" data-a="weight" data-d="-1">−</button>
        <button class="num" data-a="weight-edit"><b>${d.weight ?? '-'}</b><span>${t('kg')}</span></button>
        <button class="step-btn" data-a="weight" data-d="1">+</button></div>` : ''}
    </div>`;
  } else {
    const per = step.per && !step.side ? ` <small>${perLabel(step.per)}</small>` : '';
    center = `<div class="target"><div class="stepper">
        <button class="step-btn" data-a="reps" data-d="-1">−</button>
        <div class="num"><b>${d.reps ?? '-'}</b><span>${t('reps')}${per}</span></div>
        <button class="step-btn" data-a="reps" data-d="1">+</button></div>
      ${step.weighted ? `<div class="stepper weight">
        <button class="step-btn" data-a="weight" data-d="-1">−</button>
        <button class="num" data-a="weight-edit"><b>${d.weight ?? '-'}</b><span>${t('kg')}</span></button>
        <button class="step-btn" data-a="weight" data-d="1">+</button></div>` : ''}
    </div>`;
  }

  const dots = Array.from({ length: step.totalSets }, (_, i) => {
    const k = steps.find(s => s.blockId === step.blockId && s.itemIdx === step.itemIdx && s.side === step.side && s.setNo === i + 1)?.key;
    return `<i class="${k && a.done[k] ? 'd' : ''} ${i + 1 === step.setNo ? 'c' : ''}"></i>`;
  }).join('');

  return `<main class="workout">${top}
    <div class="wo-body">
      <p class="eyebrow">${esc(blockTitle)}${step.round ? ` · ${t('roundOf', { n: step.round, total: step.rounds })}` : ''}${step.swapFrom ? ` · ${t('homeSwap')}` : ''}</p>
      <button class="wo-name" data-a="ex" data-ex="${ex.id}" data-block="${step.blockId}" data-item="${step.itemIdx}">
        ${esc(L(ex.name))} ${ICON.eye}</button>
      <div class="set-line">${sideBadge}<span>${t('setOf', { n: step.setNo, total: step.totalSets })}</span><span class="dots">${dots}</span></div>
      ${showLeftFirst ? `<p class="badge-left">${t('leftFirst')}</p>` : ''}
      <div class="wo-ctrl">${center}
      ${lastTxt ? `<p class="muted center">${esc(lastTxt)}</p>` : ''}</div>
      ${step.note ? `<p class="note">${esc(step.note)}</p>` : ''}
      ${!last && (L(ex.cues) || []).length ? `<ul class="cues compact">${L(ex.cues).slice(0, 3).map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
    </div>
    <footer class="wo-actions">
      <button class="btn ghost" data-a="back" ${Object.keys(a.done).length ? '' : 'disabled'}>${t('back')}</button>
      <button class="btn primary big" data-a="done">${t('done')}</button>
      <button class="btn ghost" data-a="skip">${t('skip')}</button>
    </footer>
  </main>`;
}

function stepLabel(s) { return s.round ? t('roundOf', { n: s.round, total: s.rounds }) : t('setOf', { n: s.setNo, total: s.totalSets }); }
function targetText(s) {
  if (s.alt) return `${t('left').charAt(0)} ${s.repsL} / ${t('right').charAt(0)} ${s.repsR} ${t('reps')}`;
  if (s.durationSec) return `${s.durationSec >= 120 ? Math.round(s.durationSec / 60) + ' ' + t('min') : s.durationSec + ' s'}`;
  return `${s.reps} ${t('reps')}${s.per && !s.side ? ' ' + perLabel(s.per) : ''}`;
}

function renderStepsSheet() {
  const a = A();
  let lastBlock = null;
  const rows = a.order.map((k, i) => {
    const s = stepMap[k]; const ex = data.ex[s.exId];
    const sk = isSkipped(k);
    const group = sk ? 'skipped' : s.blockId;
    const hdr = group !== lastBlock ? `<h3>${esc(sk ? t('skippedToday') : s.blockType === 'warmup' ? t('block_warmup') : L(s.blockName))}</h3>` : '';
    lastBlock = group;
    const st = a.done[k] ? 'done' : i === a.pos && a.phase !== 'wrap' ? 'cur' : '';
    const dn = a.done[k];
    const val = dn ? `${dn.weight ? fmtW(dn.weight) + ' × ' : ''}${dn.alt ? `${t('left').charAt(0)} ${dn.repsL} / ${t('right').charAt(0)} ${dn.repsR}` : dn.reps ?? ''}` : targetText(s);
    return `${hdr}<button class="step-row ${st}" data-a="jump" data-key="${k}" ${a.done[k] ? 'disabled' : ''}>
      <span>${a.done[k] ? ICON.check : ''}</span><span class="grow">${esc(L(ex.name))}<small>${esc(stepLabel(s))}${s.side ? ' · ' + t(s.side) : ''}</small></span><span class="muted">${esc(val)}</span></button>`;
  }).join('');
  return `<h2 class="sheet-title">${t('allSteps')}</h2>${rows}`;
}

function renderMenuSheet() {
  return `<h2 class="sheet-title">${esc(dayTitle(dayById(A().dayId)))}</h2>
    ${A().phase === 'wrap' ? '' : `<button class="menu-row" data-a="skip">${t('skipEx')}<small>${t('skipHint')}</small></button>`}
    <button class="menu-row" data-a="steps">${t('allSteps')}</button>
    <button class="menu-row" data-a="finish">${t('finishEarly')}<small>${t('finishEarlyHint')}</small></button>
    <button class="menu-row danger" data-a="discard-wo">${t('discardWo')}<small>${t('discardWoHint')}</small></button>`;
}

// ---------- summary ----------
function renderSummary() {
  const sess = store.s.sessions.find(s => s.id === ui.summaryId);
  if (!sess) { ui.screen = 'home'; return renderHome(); }
  const day = dayById(sess.dayId);
  const dur = new Date(sess.end) - new Date(sess.start);
  const vol = sess.sets.reduce((a, s) => a + (s.weight && s.reps ? s.weight * s.reps : 0), 0);
  // weight increases vs previous session with that exercise
  const idx = store.s.sessions.indexOf(sess);
  const incs = [];
  const exIds = [...new Set(sess.sets.map(s => s.exId))];
  for (const id of exIds) {
    const maxNow = Math.max(0, ...sess.sets.filter(s => s.exId === id).map(s => +s.weight || 0));
    if (!maxNow) continue;
    for (let i = idx - 1; i >= 0; i--) {
      const prev = store.s.sessions[i].sets.filter(s => s.exId === id);
      if (!prev.length) continue;
      const maxPrev = Math.max(0, ...prev.map(s => +s.weight || 0));
      if (maxNow > maxPrev) incs.push(`${L(data.ex[id].name)}: ${fmtW(maxPrev)} → ${fmtW(maxNow)}`);
      break;
    }
  }
  const skipped = sess.totalSteps - sess.sets.length;
  const past = PAST.includes(ui.summaryFrom);
  if (sess.report == null) store.updateSession(sess.id, { report: buildReport(sess) });
  const stats = `<div class="stats">
      <div class="stat"><b>${fmtDur(dur)}</b><span>${t('duration')}</span></div>
      <div class="stat"><b>${sess.sets.length}/${sess.totalSteps}</b><span>${t('setsDone')}</span></div>
      <div class="stat"><b>${Math.round(vol).toLocaleString()} ${t('kg')}</b><span>${t('volume')}</span></div>
    </div>
    ${incs.length ? `<section class="card"><h2>${t('increases')}</h2><ul class="plain">${incs.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>` : ''}`;
  if (past && ui.summaryEdit?.id !== sess.id) return renderReview(sess, day, stats);
  const rpe = Array.from({ length: 10 }, (_, i) => i + 1).map(n => `<button class="${sess.rpe === n ? 'on' : ''}" data-a="rpe" data-id="${sess.id}" data-v="${n}">${n}</button>`).join('');
  return `<main class="summary">
    <header class="top"><div><p class="eyebrow">${fmtDate(sess.start)}</p><h1>${t('summary')}</h1><p class="muted">${esc(dayTitle(day))}</p></div></header>
    ${stats}
    ${skipped > 0 ? `<p class="muted">${t('skipped')}: ${skipped}</p>` : ''}
    ${isRunDay(sess.dayId) ? runLogCard(sess) : ''}
    ${isRecovery(sess.dayId) ? '' : `<section class="card rpe-card${ui.rpeAsk === sess.id && sess.rpe == null ? ' ask' : ''}"><h2>${t(isBp(sess.dayId) ? 'bpRpeTitle' : 'rpeTitle')}</h2><p class="muted small">${t(sess.dayId === 'bp-wall' ? 'bpRpeHint' : isBp(sess.dayId) ? 'bpRpeHintGrip' : 'rpeHint')}</p><div class="seg rpe">${rpe}</div>
      ${ui.rpeAsk === sess.id && sess.rpe == null ? `<p class="ask-line small">${t('rpeAsk')}</p>` : ''}
      ${isRunDay(sess.dayId) || isBp(sess.dayId) ? '' : `<h2 class="side-feel-title">${t('sideFeelTitle')}</h2><div class="seg side-feel">${SIDE_FEELS.map(v => `<button class="${sess.sideFeel === v ? 'on' : ''}" data-a="side-feel" data-id="${sess.id}" data-v="${v}">${t('sf_' + v)}</button>`).join('')}</div>`}</section>`}
    ${(() => { const parts = splitReport(store.s.sessions.find(s => s.id === sess.id).report || ''); return `<section class="card report"><h2>${t('myNotes')}</h2>
      <textarea class="notes my-notes" data-mynotes="${sess.id}" placeholder="${t('myNotesPh')}">${esc(parts.notes)}</textarea>
      <details class="log-details"${ui.logOpen ? ' open' : ''}><summary>${t('showLog')}</summary><p class="muted small">${t('reportHint')}</p>
        <textarea class="notes report-text" data-sessnote="${sess.id}" spellcheck="false">${esc(parts.log)}</textarea></details>`; })()}
      <div class="row"><button class="btn ghost small" data-a="sess-share" data-id="${sess.id}">${t('share')}</button>
        <button class="btn ghost small" data-a="sess-regen" data-id="${sess.id}">${t('regen')}</button></div>
      <p class="muted small sync-line">${esc(syncLine(sess))}</p></section>
    <section class="danger-zone">${sess.savedAt || past
      ? `<button class="btn danger small" data-a="sess-del" data-id="${sess.id}">${t('deleteWo')}</button>`
      : `<button class="btn danger small" data-a="sess-discard" data-id="${sess.id}">${t('discardSess')}</button>`}</section>
    <div class="start-bar">${past ? `<button class="btn ghost" data-a="sess-cancel">${t('cancel')}</button>` : ''}<button class="btn primary big" data-a="sess-save" data-id="${sess.id}">${t('save')}</button></div>
  </main>`;
}

// A past workout, read-only. Going back is the main action, editing the second one.
const PAST = ['history', 'calendar'];
function renderReview(sess, day, stats) {
  const notes = splitReport(sess.report || '').notes;
  const run = store.activities().find(x => x.sessionId === sess.id);
  const line = (label, value) => (value ? `<div class="info-line"><span>${label}</span><p>${value}</p></div>` : '');
  return `<main class="summary review">
    <header class="top"><div><p class="eyebrow">${fmtDate(sess.start)}</p><h1>${esc(day ? dayTitle(day) : sess.dayId)}</h1></div></header>
    ${stats}
    <div class="plan">${line(t('effort'), sess.rpe && `${sess.rpe}/10`)}${line(t('sideFeelTitle'), sess.sideFeel && t('sf_' + sess.sideFeel))}${line(t('yourRun'), run && esc(actLine(run)))}${line(t('myNotes'), notes && `<span class="note-text">${esc(notes)}</span>`)}</div>
    <ul class="cal-sets">${setsText(sess)}</ul>
    <button class="btn ghost small" data-a="sess-share" data-id="${sess.id}">${t('share')}</button>
    <p class="muted small sync-line">${esc(syncLine(sess))}</p>
    <div class="start-bar"><button class="btn ghost" data-a="sess-edit" data-id="${sess.id}">${t('edit')}</button><button class="btn primary big" data-a="sess-back">${t('back')}</button></div>
  </main>`;
}

function syncLine(sess) {
  if (!sync.enabled()) return t('syncOffLine');
  const st = sync.state();
  if (sess && sess.syncedAt && !st.queue.includes(sess.id)) return t('syncedAt', { when: new Date(sess.syncedAt).toLocaleString(getLang() === 'es' ? 'es-UY' : 'en-US', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }) });
  if (st.error) return t('syncErr_' + st.error);
  return st.queue.length ? t('syncPending', { n: st.queue.length }) : '';
}

function deleteSession(id) {
  const sess = store.s.sessions.find(x => x.id === id);
  if (!sess) return;
  sync.remove(sess);
  store.deleteSession(id);
  sync.flush();
  ui.dayId = null;
}

// The full report from the two boxes on the summary: the log, then your notes.
function boxesReport(sess) {
  const log = document.querySelector('textarea[data-sessnote]');
  const mine = document.querySelector('textarea[data-mynotes]');
  if (!log && !mine) return sess.report || '';
  const parts = splitReport(sess.report || '');
  return joinReport(log ? log.value : parts.log, mine ? mine.value : parts.notes);
}

function saveSession(id) {
  const sess = store.s.sessions.find(x => x.id === id);
  const md = boxesReport(sess);
  const parsed = parseReport(md);
  store.updateSession(id, { savedAt: new Date().toISOString(), report: md, notes: parsed.notes, sideNote: parsed.sideNote || sess.sideNote || '', painNote: parsed.painNote || sess.painNote || '', rpe: parsed.rpe ?? sess.rpe ?? null });
  ui.rpeAsk = null; ui.summaryEdit = null;
  if (sync.enabled()) { sync.enqueue(id); sync.flush(); }
  ui.screen = PAST.includes(ui.summaryFrom) ? ui.summaryFrom : 'home';
  window.scrollTo(0, 0);
  render();
  showToast(sync.enabled() ? (navigator.onLine === false ? t('savedOffline') : t('savedSyncing')) : t('saved'));
}

async function shareReport(id) {
  const sess = store.s.sessions.find(x => x.id === id);
  const text = boxesReport(sess);
  if (navigator.share) {
    try { await navigator.share({ text, title: t('sessionNotes') }); return; } catch (err) { if (err.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(text); showToast(t('copied')); } catch { showToast(t('copyFailed')); }
}

// ---------- runs and swims ----------
const isoOf = d => { d = new Date(d); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const todayISO = () => isoOf(new Date());
const RUN_TYPES = ['easy', 'tempo', 'long', 'intervals'];
const WHERE = ['street', 'treadmill', 'track'];
const LEG = ['fine', 'tight', 'sore', 'pain'];
// Shoes you used before, most recent first, so you can pick instead of typing.
const knownShoes = () => [...new Set(store.activities().filter(a => a.shoes).sort((a, b) => actTime(b) - actTime(a)).map(a => a.shoes))].slice(0, 5);

function renderActivitySheet(sh) {
  const a = sh.id ? store.activities().find(x => x.id === sh.id) : null;
  const v = a || { type: sh.actType || 'run', date: sh.date || todayISO(), sessionId: sh.sessionId || null };
  const sec = actSec(v);
  const pick = (f, opts, on, optional = true) => `<div class="seg act-${f}">${opts.map(([val, l]) =>
    `<button class="${String(val) === String(on) ? 'on' : ''}" data-a="act-pick" data-f="${f}" data-v="${val}"${optional ? ' data-opt' : ''}>${l}</button>`).join('')}</div>`;
  const shoes = knownShoes().map(x => `<button class="chip" data-a="act-shoe" data-v="${esc(x)}">${esc(x)}</button>`).join('');
  const linked = v.sessionId && store.s.sessions.find(x => x.id === v.sessionId);
  return `<h2 class="sheet-title">${a ? t('editActivity') : t('logActivity')}</h2>
    <div class="act-form ${v.type === 'swim' ? 'swim' : 'run'}" data-id="${a ? a.id : ''}" data-sess="${esc(v.sessionId || '')}">
      ${pick('type', [['run', t('run')], ['swim', t('swim')]], v.type, false)}
      ${linked ? `<p class="muted small">${t('linkedWarmup', { when: fmtDate(linked.start) })}</p>` : ''}
      <label>${t('date')}<input type="date" data-actdate value="${esc(v.date)}" max="${todayISO()}"></label>
      <div class="row tight"><label>${t('timeMin')}<input type="number" inputmode="numeric" min="0" data-actmin value="${sec ? Math.floor(sec / 60) : ''}"></label>
        <label>${t('timeSec')}<input type="number" inputmode="numeric" min="0" max="59" data-actsec value="${sec && sec % 60 ? sec % 60 : ''}"></label></div>
      <label class="run-only">${t('distanceKm')}<input type="number" inputmode="decimal" min="0" step="0.01" data-actkm value="${v.type !== 'swim' && v.km ? +v.km : ''}"></label>
      <label class="swim-only">${t('distanceM')}<input type="number" inputmode="numeric" min="0" step="25" data-actm value="${v.type === 'swim' && v.km ? Math.round(v.km * 1000) : ''}"></label>
      <p class="pace-line" data-pace>${esc(pace(v))}</p>
      <h3>${t('effort10')}</h3>
      ${pick('rpe', Array.from({ length: 10 }, (_, i) => [i + 1, String(i + 1)]), v.rpe)}
      <p class="muted small">${t('effort10Hint')}</p>
      <label>${t('avgHr')}<input type="number" inputmode="numeric" min="30" max="230" data-acthr value="${v.hr || ''}"></label>
      <div class="run-only">
        <h3>${t('runType')}</h3>${pick('runType', RUN_TYPES.map(k => [k, t('rt_' + k)]), v.runType)}
        <h3>${t('where')}</h3>${pick('where', WHERE.map(k => [k, t('wh_' + k)]), v.where)}
        <label>${t('shoes')}<input type="text" data-actshoes autocomplete="off" value="${esc(v.shoes || '')}" placeholder="${t('shoesPh')}"></label>
        ${shoes ? `<div class="chips shoes">${shoes}</div>` : ''}
        <h3>${t('leftLeg')}</h3>${pick('leftLeg', LEG.map(k => [k, t('leg_' + k)]), v.leftLeg)}
        <h3>${t('warmedUp')}</h3>${pick('warmup', [['yes', t('wu_yes')], ['no', t('wu_no')]], v.warmup ?? (linked ? 'yes' : null))}
      </div>
      <label>${t('notes')}<textarea class="notes" data-actnotes placeholder="${t('actNotesPh')}">${esc(v.notes || '')}</textarea></label>
      <button class="btn primary big" data-a="act-save">${t('saveShort')}</button>
      ${a ? `<button class="btn danger small act-delete" data-a="act-del" data-id="${a.id}">${t('delete')}</button>` : ''}
    </div>`;
}
// A logged run or swim, read-only.
function renderActivityView(sh) {
  const a = store.activities().find(x => x.id === sh.id);
  return `<p class="eyebrow">${fmtDate(actTime(a))}</p><h2 class="sheet-title">${t(a.type)}</h2>
    <p><b>${esc(actLine(a))}</b></p>${actExtra(a) ? `<p class="muted">${esc(actExtra(a))}</p>` : ''}
    ${a.notes ? `<p class="note-text">${esc(a.notes)}</p>` : ''}
    <div class="row view-actions"><button class="btn ghost" data-a="act-edit" data-id="${a.id}">${t('edit')}</button><button class="btn primary big" data-a="close">${t('back')}</button></div>`;
}
// Read the form into an activity. Returns null when there is nothing to save.
function readActivityForm(f) {
  const on = k => f.querySelector(`.act-${k} .on`)?.dataset.v ?? null;
  const num = sel => { const x = String(f.querySelector(sel)?.value ?? '').replace(',', '.').trim(); return x === '' || isNaN(+x) ? null : +x; };
  const type = on('type') || 'run';
  const sec = Math.round((num('[data-actmin]') || 0) * 60 + (num('[data-actsec]') || 0)) || null;
  const km = type === 'swim' ? (num('[data-actm]') ? num('[data-actm]') / 1000 : null) : num('[data-actkm]');
  const rpe = on('rpe') != null ? +on('rpe') : null;
  const run = type === 'run';
  return {
    type, date: f.querySelector('[data-actdate]').value || todayISO(), sec, min: sec ? Math.round(sec / 60) : null, km: km || null,
    rpe, effort: effortBand(rpe) || 'moderate', hr: num('[data-acthr]') || null,
    runType: run ? on('runType') : null, where: run ? on('where') : null, leftLeg: run ? on('leftLeg') : null, warmup: run ? on('warmup') : null,
    shoes: run ? (f.querySelector('[data-actshoes]').value.trim() || null) : null,
    notes: f.querySelector('[data-actnotes]').value.trim(), sessionId: f.dataset.sess || null,
  };
}
function saveActivity(f) {
  const v = readActivityForm(f);
  if (!v.sec && !v.km) { showToast(t('actNeedOne')); return false; }
  const item = f.dataset.id ? store.updateActivity(f.dataset.id, v) : store.addActivity(v);
  if (sync.enabled()) { sync.enqueue(item.id); sync.flush(); }
  return true;
}
const effortTxt = a => (a.rpe ? `${t('effort')} ${a.rpe}/10` : a.effort ? t('effort_' + a.effort) : '');
const actLine = a => [fmtDist(a), fmtTime(actSec(a)), pace(a), effortTxt(a)].filter(Boolean).join(' · ');
const actExtra = a => [a.runType && t('rt_' + a.runType), a.where && t('wh_' + a.where), a.hr && `${a.hr} bpm`, a.shoes,
  a.leftLeg && `${t('leftLeg')}: ${t('leg_' + a.leftLeg).toLowerCase()}`].filter(Boolean).join(' · ');

// Warm-up done today or yesterday without a run logged yet: the log button on Home asks about it.
function pendingRun() {
  const s = [...store.s.sessions].reverse().find(x => isRunDay(x.dayId) && daysSince(x.start) <= 1);
  return !s || store.activities().some(a => a.sessionId === s.id || (a.type === 'run' && a.date === isoOf(s.start))) ? null : s;
}
function runLogCard(sess) {
  const a = store.activities().find(x => x.sessionId === sess.id);
  return `<section class="card run-log"><h2>${t('yourRun')}</h2>${a
    ? `<p><b>${esc(actLine(a))}</b></p>${actExtra(a) ? `<p class="muted small">${esc(actExtra(a))}</p>` : ''}<button class="btn ghost small" data-a="act-edit" data-id="${a.id}">${t('edit')}</button>`
    : `<p class="muted small">${t('logRunLater')}</p><button class="btn primary" data-a="log-run" data-sess="${sess.id}">${t('logRunNow')}</button>`}</section>`;
}

// ---------- calendar ----------
// What happened each day: workouts and runs/swims, keyed by local date.
function dayIndex() {
  const idx = new Map();
  const get = k => idx.get(k) || (idx.set(k, { sessions: [], acts: [] }), idx.get(k));
  for (const s of store.s.sessions) get(isoOf(s.start)).sessions.push(s);
  for (const a of store.activities()) get(a.date).acts.push(a);
  return idx;
}
// Colour codes for a day: strength, drills (warm-up without a run that day), run, swim.
const sessKind = s => (isRunDay(s.dayId) ? 'drills' : isRecovery(s.dayId) ? 'recovery' : isBp(s.dayId) ? 'bp' : 'strength');
function kindsOf(e) {
  if (!e) return [];
  const k = new Set();
  for (const s of e.sessions) k.add(sessKind(s));
  for (const a of e.acts) k.add(a.type);
  if (k.has('run')) k.delete('drills');
  return ['strength', 'recovery', 'bp', 'drills', 'run', 'swim'].filter(x => k.has(x));
}
const dots = kinds => `<span class="dots">${kinds.map(k => `<i class="k-${k}"></i>`).join('')}</span>`;
const locale = () => (getLang() === 'es' ? 'es-UY' : 'en-US');

function renderCalendar() {
  const idx = dayIndex();
  const today = todayISO();
  const [y, m] = (ui.calMonth || today.slice(0, 7)).split('-').map(Number);
  ui.calMonth = `${y}-${String(m).padStart(2, '0')}`;
  const first = new Date(y, m - 1, 1, 12);
  const n = new Date(y, m, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const heads = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'narrow' })).map(x => `<span>${x}</span>`).join('');
  const sel = ui.calDay && ui.calDay.startsWith(ui.calMonth) ? ui.calDay : (today.startsWith(ui.calMonth) ? today : null);
  let cells = '<span></span>'.repeat(lead);
  const tot = { strength: 0, recovery: 0, bp: 0, drills: 0, run: 0, swim: 0, km: 0 };
  for (let d = 1; d <= n; d++) {
    const iso = `${ui.calMonth}-${String(d).padStart(2, '0')}`;
    const e = idx.get(iso);
    if (e) {
      for (const s of e.sessions) tot[sessKind(s)]++;
      for (const a of e.acts) { tot[a.type]++; if (a.type === 'run') tot.km += +a.km || 0; }
    }
    cells += `<button class="cal-cell${iso === sel ? ' on' : ''}${iso === today ? ' today' : ''}${iso > today ? ' future' : ''}" data-a="cal-day" data-d="${iso}">
      <b>${d}</b>${dots(kindsOf(e))}</button>`;
  }
  const sum = [tot.strength && t('calStrength', { n: tot.strength }), tot.recovery && t('calRecovery', { n: tot.recovery }), tot.bp && t('calBp', { n: tot.bp }), tot.run && t(tot.run === 1 ? 'calRuns1' : 'calRuns', { n: tot.run, km: +tot.km.toFixed(1) }),
    tot.swim && t(tot.swim === 1 ? 'calSwims1' : 'calSwims', { n: tot.swim })].filter(Boolean).join(' · ');
  const legend = ['strength', 'recovery', 'bp', 'run', 'drills', 'swim'].map(k => `<span><i class="k-${k}"></i>${t('kind_' + k)}</span>`).join('');
  return `<main class="calendar"><header class="top cal-top">
      <button class="icon-btn" data-a="cal-month" data-d="-1" aria-label="${t('prevMonth')}">${ICON.left}</button>
      <h1>${first.toLocaleDateString(locale(), { month: 'long', year: 'numeric' })}</h1>
      <button class="icon-btn" data-a="cal-month" data-d="1" aria-label="${t('nextMonth')}">${ICON.right}</button></header>
    <section class="card cal"><div class="cal-grid heads">${heads}</div><div class="cal-grid">${cells}</div>
      <div class="legend">${legend}</div></section>
    ${sum ? `<p class="muted small center">${sum}</p>` : ''}
    ${sel ? renderDayDetail(sel, idx.get(sel)) : `<p class="muted center">${t('calPick')}</p>`}
  </main>`;
}

function setsText(sess) {
  const by = new Map();
  for (const x of sess.sets) { if (!by.has(x.exId)) by.set(x.exId, []); by.get(x.exId).push(x); }
  return [...by].map(([id, sets]) => `<li><span>${esc(L(data.ex[id]?.name) || id)}</span> <span class="muted">${esc(sets.map(x =>
    `${x.side ? (x.side === 'left' ? t('left') : t('right')).charAt(0) + ' ' : ''}${x.weight ? `${+x.weight}×` : ''}${x.reps ?? (x.durationSec ? x.durationSec + ' s' : '')}`).join(', '))}</span></li>`).join('');
}
function renderDayDetail(iso, e) {
  e = e || { sessions: [], acts: [] };
  const hm = d => new Date(d).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const sess = e.sessions.map(s => {
    const d = dayById(s.dayId); const isRun = isRunDay(s.dayId);
    const linked = isRun && e.acts.some(a => a.sessionId === s.id || a.type === 'run');
    return `<section class="card cal-item k-${sessKind(s)}">
      <div class="day-head"><b>${esc(d ? dayTitle(d) : s.dayId)}</b><span class="muted">${hm(s.start)}</span></div>
      <p class="muted small">${fmtDur(new Date(s.end) - new Date(s.start))} · ${s.sets.length}/${s.totalSteps} ${t('setsDone').toLowerCase()}${s.rpe ? ` · RPE ${s.rpe}` : ''}</p>
      <ul class="cal-sets">${setsText(s)}</ul>
      ${s.notes ? `<p class="note">${esc(s.notes)}</p>` : ''}
      <div class="row">${isRun && !linked ? `<button class="btn primary small" data-a="log-run" data-sess="${s.id}">${t('logRunNow')}</button>` : ''}
        <button class="btn ghost small" data-a="open-sess" data-from="calendar" data-id="${s.id}">${t('fullLog')}</button></div></section>`;
  }).join('');
  const acts = e.acts.map(a => `<section class="card cal-item k-${a.type}">
      <div class="day-head"><b>${t(a.type)}</b><span class="muted">${esc(fmtDist(a))}</span></div>
      <p><b>${esc(actLine(a))}</b></p>${actExtra(a) ? `<p class="muted small">${esc(actExtra(a))}</p>` : ''}
      ${a.notes ? `<p class="note">${esc(a.notes)}</p>` : ''}
      <div class="row"><button class="btn ghost small" data-a="act-edit" data-id="${a.id}">${t('edit')}</button></div></section>`).join('');
  return `<h2 class="cal-day-title">${fmtDate(iso + 'T12:00:00')}</h2>${sess}${acts}
    ${!sess && !acts ? `<p class="muted">${t('calNothing')}</p>` : ''}
    ${iso <= todayISO() ? `<button class="btn ghost small" data-a="log-act" data-d="${iso}">+ ${t('logActivity')}</button>` : ''}`;
}

// ---------- history ----------
function renderHistory() {
  const rows = [
    ...store.s.sessions.map(s => ({ ts: new Date(s.start).getTime(), html: (() => {
      const d = dayById(s.dayId);
      return `<button class="day-row" data-a="open-sess" data-id="${s.id}">
      <div class="day-head"><b>${esc(d ? dayTitle(d) : s.dayId)}</b><span class="muted">${fmtDate(s.start)}</span></div>
      <p class="muted small">${fmtDur(new Date(s.end) - new Date(s.start))} · ${s.sets.length}/${s.totalSteps} ${t('setsDone').toLowerCase()}</p></button>`;
    })() })),
    ...store.activities().map(a => ({ ts: actTime(a), html: `<button class="day-row act-row" data-a="act-view" data-id="${a.id}">
      <div class="day-head"><b>${t(a.type)}</b><span class="muted">${fmtDate(actTime(a))}</span></div>
      <p class="muted small">${esc(actLine(a))}</p></button>` })),
  ].sort((a, b) => b.ts - a.ts).map(r => r.html).join('');
  return `<main class="history"><header class="top"><h1>${t('sessions')}</h1>
    <button class="btn ghost small" data-a="log-act">+ ${t('logActivityShort')}</button></header>${rows || `<p class="muted">${t('noSessions')}</p>`}</main>`;
}

// ---------- settings ----------
function renderSettings() {
  const st = store.settings();
  const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button class="${String(st[key]) === String(v) ? 'on' : ''}" data-a="set" data-k="${key}" data-v="${v}">${esc(l)}</button>`).join('')}</div>`;
  const secOpts = arr => arr.map(n => [n, t('seconds', { n })]);
  return `<main class="settings"><header class="top"><h1>${t('settings')}</h1></header>
    ${isIOS() && !isStandalone() ? `<section class="card hint"><b>${t('installTitle')}</b><p>${t('installBody')}</p></section>` : ''}
    <section class="card"><h2>${t('yourName')}</h2><input class="text-in" data-name type="text" autocomplete="given-name" value="${esc(st.name || '')}" placeholder="${t('yourNamePh')}">
      <h2>${t('yourWeight')}</h2><input class="text-in" data-weight type="number" inputmode="decimal" min="30" max="250" step="0.1" value="${st.weight || ''}" placeholder="${t('yourWeightPh')}">
      <h2>${t('goalStrength')}</h2>${seg('goalStrength', [1, 2, 3, 4].map(n => [n, n]))}
      <h2>${t('goalRun')}</h2>${seg('goalRun', [0, 1, 2, 3, 4, 5].map(n => [n, n]))}</section>
    <section class="card"><h2>${t('colorTitle')}</h2><div class="swatches">${COLORS.map(([hex, name]) => `<button class="${st.color === hex ? 'on' : ''}" style="--c:${hex}" data-a="set" data-k="color" data-v="${hex}" aria-label="${t('color_' + name)}" aria-pressed="${st.color === hex}">${st.color === hex ? ICON.check : ''}</button>`).join('')}</div></section>
    <section class="card"><h2>${t('language')}</h2>${seg('lang', LANGS)}</section>
    <section class="card"><h2>${t('displayTitle')}</h2>${seg('display', [['auto', t('dispAuto')], ['phone', t('dispPhone')], ['tablet', t('dispTablet')]])}
      <h2>${t('tvTitle')}</h2>${seg('tv', [['off', t('off')], ['on', t('on')], ['auto', t('tvAuto')]])}<p class="muted small">${t('tvHint')}</p></section>
    <section class="card"><h2>${t('restStrength')}</h2>${seg('restStrength', secOpts([60, 90, 120, 180]))}
      <h2>${t('restCircuit')}</h2>${seg('restCircuit', secOpts([0, 30, 45, 60]))}
      <h2>${t('restSides')}</h2>${seg('restSides', secOpts([0, 5, 10, 20]))}</section>
    <section class="card"><h2>${t('weightStep')}</h2>${seg('weightStep', [[0.5, '0.5 kg'], [1, '1 kg'], [2, '2 kg'], [2.5, '2.5 kg']])}</section>
    <section class="card"><h2>${t('sound')}</h2>${seg('sound', [[true, t('on')], [false, t('off')]])}
      <button class="btn ghost small" data-a="test-sound">${t('soundTest')}</button></section>
    ${renderEquipmentCard()}
    ${renderSyncCard()}
    <section class="card"><h2>${t('data')}</h2>
      <p class="muted small">${store.s.lastBackupAt ? t('lastBackup', { when: rel(store.s.lastBackupAt) }) : t('noBackup')}</p>
      <div class="row"><button class="btn primary" data-a="export">${t('exportData')}</button>
      <label class="btn ghost">${t('importData')}<input type="file" accept="application/json,.json" data-import hidden></label></div>
      <button class="btn danger small" data-a="reset">${t('reset')}</button></section>
    <p class="muted tiny center">${t('version')} ${BUILD}</p>
  </main>`;
}

function renderSyncCard() {
  const on = sync.enabled();
  const st = sync.state();
  const test = ui.syncTest ? `<p class="small sync-test ${ui.syncTest === 'ok' ? 'good' : ''}">${t('syncTest_' + ui.syncTest)}</p>` : '';
  return `<section class="card sync-form"><h2>${t('syncTitle')}</h2><p class="muted small">${t('syncHint')}</p>
    <label class="field">${t('syncRepo')}<input data-syncrepo type="text" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(sync.repo())}"></label>
    <label class="field">${t('syncToken')}<input data-synctoken type="password" autocomplete="off" placeholder="${on ? t('syncTokenSaved') : 'github_pat_...'}"></label>
    <div class="row"><button class="btn primary small" data-a="sync-save">${t('syncConnect')}</button>
      ${on ? `<button class="btn ghost small" data-a="sync-now">${t('syncNow')}</button><button class="btn ghost small" data-a="sync-pull">${t('syncPull')}</button><button class="btn ghost small" data-a="sync-off">${t('syncDisconnect')}</button>` : ''}</div>
    ${test}<p class="muted small">${esc(on ? syncLine(null) || (st.lastOkAt ? t('syncLastOk', { when: rel(st.lastOkAt) }) : '') : t('syncOffLine'))}</p></section>`;
}

function renderEquipmentCard() {
  const list = store.equipment();
  const ed = ui.eqEdit;
  const types = Object.keys(data.tax.equipment).filter(k => k !== 'none' && !k.includes('/'));
  const form = item => `<div class="eq-form">
      <select data-eqtype>${types.map(k => `<option value="${k}" ${item.type === k ? 'selected' : ''}>${esc(equipName(k))}</option>`).join('')}</select>
      <input data-eqnote type="text" placeholder="${t('eqNotePh')}" value="${esc(item.note || '')}">
      <div class="row"><button class="btn ghost small" data-a="eq-cancel">${t('cancel')}</button><button class="btn primary small" data-a="eq-save" data-id="${item.id || ''}">${t('saveShort')}</button></div>
    </div>`;
  const rows = list.map(e => ed && ed.id === e.id ? form(e) : `<div class="eq-row"><div><b>${esc(equipName(e.type))}</b>${e.note ? `<small>${esc(e.note)}</small>` : ''}</div>
      <button class="btn ghost small" data-a="eq-edit" data-id="${e.id}">${t('edit')}</button>
      <button class="btn ghost small" data-a="eq-del" data-id="${e.id}" aria-label="${t('delete')}">${ICON.x}</button></div>`).join('');
  return `<section class="card"><h2>${t('myEquipment')}</h2>
    <div class="eq-list">${rows || `<p class="muted">${t('noEquipment')}</p>`}</div>
    ${ed && !ed.id ? form({ type: types[0], note: '' }) : `<button class="btn ghost small" data-a="eq-add">+ ${t('addEquipment')}</button>`}</section>`;
}

// ---------- actions ----------
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  const a = el.dataset.a;
  const act = store.s.active;
  switch (a) {
    case 'go': ui.screen = el.dataset.to; ui.why = null; ui.sheet = null; window.scrollTo(0, 0); if (ui.screen === 'calendar') sync.pull(); break;
    case 'days': ui.sheet = { type: 'days' }; break;
    case 'pickday': ui.dayId = el.dataset.day; ui.why = null; ui.sheet = null; window.scrollTo(0, 0); break;
    case 'ex': ui.sheet = { type: 'ex', exId: el.dataset.ex, blockId: el.dataset.block, itemIdx: +el.dataset.item, dayId: act && ui.screen === 'workout' ? act.dayId : ui.dayId }; break;
    case 'close': ui.sheet = null; break;
    case 'video': {
      const box = el.closest('.video');
      const id = box.dataset.yt, start = box.dataset.start;
      if (!navigator.onLine) { showToast(t('videoOffline')); return; }
      mountVideo(box, { id, start: +start || 0, end: +box.dataset.end || null });
      return;
    }
    case 'extras': ui.extras = !ui.extras; break;
    case 'start': startWorkout(); return;
    case 'best-start': case 'best-see': {
      const r = recommend();
      ui.dayId = r.day.id; ui.extras = false;
      if (a === 'best-start') { startWorkout(); return; }
      ui.why = r.why; ui.screen = 'train'; break;
    }
    case 'resume': resumeWorkout(); return;
    case 'discard': if (confirm(t('discard') + '?')) { store.setActive(null); } break;
    case 'done': unlockAudio(); completeStep(); return;
    case 'back': goBack(); return;
    case 'skip': if (A().phase !== 'work') endRest(); skipExercise(); return;
    case 'wrap-do': unlockAudio(); unskip(el.dataset.item ? [el.dataset.item] : skippedItems()); return;
    case 'wrap-finish': finishWorkout(); return;
    case 'skiprest': endRest(); autoStart(); store.setActive(A()); break;
    case 'rest-add': {
      const a = A(); const dd = +el.dataset.d;
      a.restEnd += dd * 1000; a.restTotal = Math.max(a.restTotal + dd, 1);
      if (a.rest) { a.rest.adj = (a.rest.adj || 0) + dd; a.rest.adjN = (a.rest.adjN || 0) + 1; }
      store.setActive(a); break;
    }
    case 'reps': { const d = draftFor(cur()); const f = el.dataset.side || 'reps'; d[f] = Math.max(0, (d[f] || 0) + (+el.dataset.d)); A().draft = d; store.setActive(A()); break; }
    case 'side-mode': setSideMode(el.dataset.ex, el.dataset.v); delete $sheet.dataset.key; break;
    case 'weight': { const d = draftFor(cur()); const stp = store.settings().weightStep; d.weight = Math.max(0, Math.round(((+d.weight || 0) + (+el.dataset.d) * stp) * 100) / 100); A().draft = d; store.setActive(A()); break; }
    case 'weight-edit': {
      const d = draftFor(cur());
      const v = prompt(t('weight') + ' (' + t('kg') + ')', d.weight ?? '');
      if (v !== null && v.trim() !== '' && !isNaN(+v.replace(',', '.'))) { d.weight = +v.replace(',', '.'); A().draft = d; store.setActive(A()); }
      break;
    }
    case 'timer-start': {
      unlockAudio();
      startTimer(cur());
      store.setActive(A());
      break;
    }
    case 'timer-pause': { const tm = A().timer; tm.remaining = Math.max(0, (tm.endAt - Date.now()) / 1000); tm.running = false; tm.pauses = (tm.pauses || 0) + 1; store.setActive(A()); break; }
    case 'menu': ui.sheet = { type: 'menu' }; break;
    case 'steps': ui.sheet = { type: 'steps' }; break;
    case 'jump': jumpTo(el.dataset.key); return;
    case 'finish': if (confirm(t('finishConfirm'))) { ui.sheet = null; finishWorkout(); } return;
    case 'open-sess': ui.summaryId = el.dataset.id; ui.summaryFrom = el.dataset.from || 'history'; ui.screen = 'summary'; ui.summaryEdit = null; ui.sheet = null; window.scrollTo(0, 0); break;
    case 'sess-back': ui.screen = ui.summaryFrom; break;
    case 'sess-edit': ui.summaryEdit = structuredClone(store.s.sessions.find(x => x.id === el.dataset.id)); window.scrollTo(0, 0); break;
    case 'sess-cancel': {
      const { id, rpe = null, sideFeel = null, report, notes } = ui.summaryEdit;
      store.updateSession(id, { rpe, sideFeel, report, notes }); ui.summaryEdit = null; window.scrollTo(0, 0); break;
    }
    case 'rpe': {
      const sess = store.s.sessions.find(x => x.id === el.dataset.id);
      const v = +el.dataset.v === sess.rpe ? null : +el.dataset.v;
      const md = setReportRPE(boxesReport(sess), v);
      store.updateSession(sess.id, { rpe: v, report: md });
      break;
    }
    case 'side-feel': {
      const sess = store.s.sessions.find(x => x.id === el.dataset.id);
      const v = el.dataset.v === sess.sideFeel ? null : el.dataset.v;
      store.updateSession(sess.id, { sideFeel: v, report: setReportSideFeel(boxesReport(sess), v) });
      break;
    }
    case 'sess-save': {
      // A new workout without effort: ask once, Save again saves anyway.
      const sess = store.s.sessions.find(x => x.id === el.dataset.id);
      if (sess && !isRecovery(sess.dayId) && !sess.savedAt && sess.rpe == null && ui.rpeAsk !== sess.id) {
        store.updateSession(sess.id, { report: boxesReport(sess) });
        ui.rpeAsk = sess.id; render();
        document.querySelector('.rpe-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      saveSession(el.dataset.id); return;
    }
    case 'sess-discard':
      if (!confirm(t('discardSessConfirm'))) return;
      deleteSession(el.dataset.id); ui.screen = 'home'; window.scrollTo(0, 0); render(); showToast(t('discarded')); return;
    case 'sess-del': {
      const sess = store.s.sessions.find(x => x.id === el.dataset.id);
      if (!confirm(sess && sess.syncedAt ? t('deleteWoConfirmGh') : t('deleteWoConfirm'))) return;
      deleteSession(el.dataset.id); ui.screen = ui.summaryFrom === 'calendar' ? 'calendar' : 'history'; window.scrollTo(0, 0); render(); showToast(t('deleted')); return;
    }
    case 'discard-wo':
      if (!confirm(t('discardWoConfirm'))) return;
      store.setActive(null); keepAwake(false); ui.sheet = null; ui.screen = 'home'; ui.draft = null; window.scrollTo(0, 0); render(); showToast(t('discarded')); return;
    case 'tmr-edit': ui.tmrEdit = ui.tmrEdit === cur().exId ? null : cur().exId; break;
    case 'tmr': {
      const step = cur(); const k = el.dataset.k; const d = +el.dataset.d;
      const now = timerFor(step.exId);
      const next = { ...now, [k]: Math.max(k === 'work' ? 5 : 0, Math.min(600, now[k] + d)) };
      store.setTimer(step.exId, next);
      const tm = A().timer; const delta = next.work - now.work;
      if (tm && k === 'work') { if (tm.running) tm.endAt += delta * 1000; else tm.remaining = Math.max(1, tm.remaining + delta); }
      loadSteps(A().dayId, A().location || 'gym', A().modes || {}, !!A().extras);
      store.setActive(A());
      break;
    }
    case 'sess-share': await shareReport(el.dataset.id); return;
    case 'sess-regen': {
      const sess = store.s.sessions.find(x => x.id === el.dataset.id);
      if (!confirm(t('regenConfirm'))) return;
      const notes = splitReport(boxesReport(sess)).notes;
      store.updateSession(sess.id, { notes, report: joinReport(splitReport(buildReport(sess)).log, notes) });
      break;
    }
    case 'sync-save': {
      const f = el.closest('.sync-form');
      sync.setRepo(f.querySelector('[data-syncrepo]').value);
      const tok = f.querySelector('[data-synctoken]').value.trim();
      if (tok) sync.setToken(tok);
      ui.syncTest = 'testing'; render();
      ui.syncTest = await sync.test();
      if (ui.syncTest === 'ok' || ui.syncTest === 'public') { sync.enqueueAll(); sync.flush(); }
      break;
    }
    case 'sync-off': if (confirm(t('syncOffConfirm'))) { sync.setToken(''); ui.syncTest = null; } break;
    case 'sync-now': sync.enqueueAll(); sync.flush(); showToast(t('syncing')); return;
    case 'reload': location.reload(); return;
    case 'eq-add': ui.eqEdit = { id: null }; break;
    case 'eq-edit': ui.eqEdit = { id: el.dataset.id }; break;
    case 'eq-cancel': ui.eqEdit = null; break;
    case 'eq-save': {
      const box = el.closest('.eq-form');
      const item = { type: box.querySelector('[data-eqtype]').value, note: box.querySelector('[data-eqnote]').value.trim() };
      if (el.dataset.id) item.id = el.dataset.id;
      store.saveEquipment(item); ui.eqEdit = null; break;
    }
    case 'eq-del': {
      const e = store.equipment().find(x => x.id === el.dataset.id);
      if (e && confirm(t('deleteConfirm', { name: equipName(e.type) }))) store.deleteEquipment(e.id);
      break;
    }
    case 'set': {
      const k = el.dataset.k; let v = el.dataset.v;
      if (['restStrength', 'restCircuit', 'restSides', 'weightStep', 'goalStrength', 'goalRun'].includes(k)) v = +v;
      if (k === 'sound') v = v === 'true';
      store.setSetting(k, v);
      if (k === 'lang') setLang(v);
      if (k === 'color') applyColor(v);
      if (k === 'display' || k === 'tv') applyLayout(store.settings());
      break;
    }
    case 'log-act': ui.sheet = { type: 'activity', date: el.dataset.d || undefined }; break;
    case 'log-run': { const ss = store.s.sessions.find(x => x.id === el.dataset.sess); ui.sheet = { type: 'activity', actType: 'run', sessionId: el.dataset.sess, date: ss ? isoOf(ss.start) : undefined }; break; }
    case 'act-view': ui.sheet = { type: 'act-view', id: el.dataset.id }; break;
    case 'act-edit': ui.sheet = { type: 'activity', id: el.dataset.id }; break;
    case 'act-pick': {
      // Toggle in place so typed values survive. Optional choices turn off with a second tap.
      const was = el.classList.contains('on');
      el.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el && !(was && el.hasAttribute('data-opt'))));
      const f = el.closest('.act-form');
      if (el.dataset.f === 'type') { f.classList.toggle('swim', el.dataset.v === 'swim'); f.classList.toggle('run', el.dataset.v !== 'swim'); updatePace(f); }
      return;
    }
    case 'act-shoe': { const f = el.closest('.act-form'); f.querySelector('[data-actshoes]').value = el.dataset.v; return; }
    case 'act-save': {
      if (!saveActivity(el.closest('.act-form'))) return;
      ui.sheet = null; render(); showToast(t('actSaved')); return;
    }
    case 'act-del': {
      const it = store.activities().find(x => x.id === el.dataset.id);
      if (!it || !confirm(it.syncedAt ? t('deleteActConfirmGh') : t('deleteActConfirm'))) return;
      sync.remove(it); store.deleteActivity(it.id); sync.flush();
      ui.sheet = null; render(); showToast(t('deleted')); return;
    }
    case 'run-kind': ui.dayId = el.dataset.v; break;
    case 'mode': ui.dayId = el.dataset.v === 'run' ? RUN_QUICK : el.dataset.v === 'recovery' || el.dataset.v === 'bp' ? suggestedDay(el.dataset.v).id : null; ui.why = null; ui.screen = 'train'; break;
    case 'pool': ui.dayId = suggestedDay(el.dataset.v === 'full' ? 'full' : +el.dataset.v).id; ui.extras = false; ui.why = null; ui.screen = 'train'; break;
    case 'cal-day': ui.calDay = el.dataset.d; ui.calMonth = el.dataset.d.slice(0, 7); ui.screen = 'calendar'; ui.sheet = null; sync.pull(); break;
    case 'cal-month': {
      const [y, m] = ui.calMonth.split('-').map(Number); const d = new Date(y, m - 1 + (+el.dataset.d), 1);
      ui.calMonth = isoOf(d).slice(0, 7); ui.calDay = null; break;
    }
    case 'sync-pull': {
      ui.syncTest = null; showToast(t('pulling'));
      const n = await sync.pull(true);
      showToast(sync.state().pullError ? t('syncErr_' + sync.state().pullError) : t('pulled', { n })); return;
    }
    case 'test-sound': unlockAudio(); setTimeout(() => sound.end(), 50); return;
    case 'export': await exportData(); break;
    case 'reset': if (confirm(t('resetConfirm'))) { store.reset(); setLang('en'); ui.dayId = null; } break;
  }
  render();
});

// Keep report edits even if the app is closed before Save.
function updatePace(f) {
  const v = readActivityForm(f);
  const box = f.querySelector('[data-pace]'); if (box) box.textContent = pace(v);
}
document.addEventListener('input', e => {
  if (e.target.matches('[data-name]')) { store.setSetting('name', e.target.value.slice(0, 40)); return; }
  if (e.target.matches('[data-weight]')) { const kg = +e.target.value; store.setSetting('weight', kg >= 30 && kg <= 250 ? kg : null); return; }
  const el = e.target;
  const af = el.closest && el.closest('.act-form'); if (af) updatePace(af);
  const sid = el.dataset && (el.dataset.sessnote || el.dataset.mynotes);
  if (sid) { const sess = store.s.sessions.find(x => x.id === sid); if (sess) store.updateSession(sid, { report: boxesReport(sess) }); }
});
// Keep the log details open or closed across re-renders.
document.addEventListener('toggle', e => { if (e.target.matches && e.target.matches('details.log-details')) ui.logOpen = e.target.open; }, true);

document.addEventListener('change', async e => {
  const el = e.target;
  if (el.dataset.note) store.setNote(el.dataset.note, el.value.trim());
  const sid = el.dataset.sessnote || el.dataset.mynotes;
  if (sid) { const sess = store.s.sessions.find(x => x.id === sid); if (sess) store.updateSession(sid, { report: boxesReport(sess) }); }
  if (el.hasAttribute('data-import') && el.files[0]) {
    try { store.importJSON(await el.files[0].text()); setLang(store.settings().lang); applyColor(store.settings().color); showToast(t('importOk')); }
    catch { showToast(t('importBad')); }
  }
});

async function exportData() {
  const json = store.exportJSON();
  const name = `kanitrain-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([json], name, { type: 'application/json' });
  // iOS: the share sheet lets you save to Files or send to yourself.
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (err) { if (err.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  const aEl = document.createElement('a');
  aEl.href = url; aEl.download = name; document.body.appendChild(aEl); aEl.click(); aEl.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ---------- ticking ----------
setInterval(() => {
  if (ui.screen !== 'workout') return;
  const a = A(); if (!a) return;
  const el = document.querySelector('[data-elapsed]');
  if (el && a.phase !== 'wrap') el.textContent = fmtClock((Date.now() - new Date(a.start)) / 1000);
  if (a.phase === 'rest') {
    const left = (a.restEnd - Date.now()) / 1000;
    const r = document.querySelector('[data-rest]');
    if (r) { r.textContent = fmtClock(left); r.parentElement.style.setProperty('--p', Math.max(0, left / a.restTotal)); }
    beepCountdown(a, left, 'rest');
    if (left <= 0) { endRest(Math.min(a.restEnd, Date.now()), 'timer'); autoStart(); store.setActive(a); sound.end(); buzz([200, 100, 200]); render(); }
  } else if (a.timer && a.timer.running) {
    const step = cur();
    const left = (a.timer.endAt - Date.now()) / 1000;
    const r = document.querySelector('[data-timer]');
    if (r) { r.textContent = fmtClock(left); r.parentElement.style.setProperty('--p', Math.max(0, left / step.durationSec)); }
    beepCountdown(a, left, 'timer');
    if (step.segments > 1) {
      const seg = Math.min(step.segments, Math.floor((step.durationSec - left) / (step.durationSec / step.segments)) + 1);
      if (a._seg !== step.key + seg) {
        if (a._seg && a._seg.startsWith(step.key)) { sound.end(); buzz([200]); }
        a._seg = step.key + seg;
        const sl = document.querySelector('[data-seg]'); if (sl) sl.textContent = t('position', { n: seg, total: step.segments });
      }
    }
    if (left <= 0) { sound.end(); buzz([300]); completeStep(); }
  }
}, 200);

function beepCountdown(a, left, tag) {
  const s = Math.ceil(left);
  if (s >= 1 && s <= 3 && a._beep !== tag + s) { a._beep = tag + s; sound.tick(); }
}

// iOS can swallow the first click after you touch a YouTube iframe, so close buttons also react to touchend.
// preventDefault stops the follow-up click from landing on whatever is under the button once the sheet is gone.
document.addEventListener('touchend', e => {
  if (ui.sheet && e.target.closest('#sheet [data-a=close]')) { e.preventDefault(); ui.sheet = null; render(); }
}, { passive: false });
// Close a sheet by dragging its header down (also a fallback if iOS shifts the view after fullscreen video).
let dragY = null;
document.addEventListener('touchstart', e => { if (e.target.closest('[data-drag]')) dragY = e.touches[0].clientY; }, { passive: true });
document.addEventListener('touchend', e => {
  if (dragY != null && e.changedTouches[0].clientY - dragY > 60 && ui.sheet) { ui.sheet = null; render(); }
  dragY = null;
}, { passive: true });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && ui.sheet) { ui.sheet = null; render(); } });
// iOS can leave the page scrolled or zoomed after exiting a fullscreen YouTube video. Snap it back.
const resetViewport = () => { if (ui.sheet) setTimeout(() => window.scrollTo(0, window.scrollY), 50); };
window.addEventListener('resize', resetViewport);
document.addEventListener('webkitfullscreenchange', resetViewport);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (ui.screen === 'workout') { keepAwake(true); render(); }
  sync.flush().then(() => sync.pull());
  if (swReg) swReg.update().catch(() => {});
});
window.addEventListener('online', () => sync.flush());
let swReg = null;

// ---------- icons ----------
const ICON = {
  today: '<svg viewBox="0 0 24 24"><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/></svg>',
  history: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  play: '<svg class="i" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  dots: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="19" cy="12" r="1.5" fill="currentColor"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  // The eye always means "opens a preview".
  eye: '<svg class="i eye" viewBox="0 0 24 24"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  check: '<svg class="i" viewBox="0 0 24 24"><path d="M5 12l5 5L20 7"/></svg>',
  calendar: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  left: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
};

// ---------- boot ----------
(async function boot() {
  setLang(store.settings().lang);
  applyColor(store.settings().color);
  applyLayout(store.settings());
  const relayout = () => { applyLayout(store.settings()); };
  window.addEventListener('resize', relayout);
  window.addEventListener('orientationchange', () => setTimeout(relayout, 200));
  try { await loadData(); }
  catch (err) { $app.innerHTML = `<p class="pad">Could not load plan data. ${esc(err.message)}</p>`; return; }
  if (store.s.active && !dayById(store.s.active.dayId)) store.setActive(null);
  render();
  sync.onChange(() => { if (['home', 'train', 'settings', 'summary', 'history', 'calendar'].includes(ui.screen) && !ui.sheet && !document.activeElement?.matches('textarea, input')) render(); });
  sync.flush().then(() => sync.pull());
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').then(reg => { swReg = reg; return reg.update(); }).catch(() => {});
    // A new version took over. Right after opening the app on Today, just reload.
    // Later (or mid-workout, or with a popup open) show a banner and let you tap to reload.
    // The very first install must not reload or show anything.
    const hadController = !!navigator.serviceWorker.controller;
    const bootAt = Date.now();
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || ui.updateReady) return;
      if (Date.now() - bootAt < 15000 && ui.screen === 'home' && !ui.sheet && !store.s.active) { location.reload(); return; }
      ui.updateReady = true;
      if (ui.screen !== 'workout' && !document.activeElement?.matches('textarea, input')) render();
    });
  }
})();

// Exposed for tests.
window.__app = { ui, store, render, data, sync };
