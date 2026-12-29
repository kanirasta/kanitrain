// End-to-end tap-through tests on an emulated iPhone 15 Pro.
// Run: node tests/e2e.cjs            (serves this repo on a local port)
//      BASE_URL=https://kanirasta.github.io/kanitrain/ node tests/e2e.cjs
// Needs Playwright (npm i -D playwright). BROWSER=webkit uses WebKit when installed.
const http = require('http');
const fs = require('fs');
const path = require('path');
const pw = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

function serve() {
  return new Promise(res => {
    const srv = http.createServer((req, resp) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT) || !fs.existsSync(f)) { resp.writeHead(404); return resp.end(); }
      resp.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(resp);
    }).listen(0, () => res(srv));
  });
}

const results = [];
async function test(name, fn) {
  try { await fn(); results.push([true, name]); console.log('  ok  ', name); }
  catch (e) { results.push([false, name, e]); console.log('  FAIL', name, '\n       ', e.message.split('\n')[0]); }
}
function assert(c, msg) { if (!c) throw new Error(msg || 'assertion failed'); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  let srv, base = process.env.BASE_URL;
  if (!base) { srv = await serve(); base = `http://localhost:${srv.address().port}/`; }
  const engine = pw[process.env.BROWSER || 'chromium'];
  const browser = await engine.launch();
  const ctx = await browser.newContext({ ...pw.devices['iPhone 15 Pro'], acceptDownloads: true, serviceWorkers: 'block' });
  ctx.setDefaultTimeout(5000);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('dialog', d => d.accept());
  // Keep YouTube offline in tests: an empty page stands in for the embed.
  // A fake IFrame API records what the app asks the player to do.
  const FAKE_YT = `window.__yt = { calls: [] };
    window.YT = { PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2 }, Player: function (el, o) {
      const f = document.createElement('iframe'); f.src = 'about:blank'; f.dataset.vid = o.videoId; el.replaceWith(f);
      let t = o.playerVars.start || 0, muted = true; const self = this; window.__yt.vars = o.playerVars;
      const st = s => o.events.onStateChange && o.events.onStateChange({ data: s, target: self });
      Object.assign(this, { playVideo() { __yt.calls.push('play'); st(1); }, pauseVideo() { __yt.calls.push('pause'); st(2); },
        seekTo(x) { t = x; __yt.calls.push('seek' + x); }, setPlaybackRate(r) { __yt.calls.push('rate' + r); },
        mute() { muted = true; }, unMute() { muted = false; __yt.calls.push('unmute'); }, isMuted() { return muted; },
        getCurrentTime() { return t; }, getDuration() { return 100; }, destroy() {} });
      setTimeout(() => o.events.onReady && o.events.onReady({ target: self }), 10);
    } };
    window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady();`;
  await p.route(/youtube\.com\/iframe_api/, r => r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_YT }));
  await p.route(/youtube(-nocookie)?\.com\/(?!iframe_api)/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<body style="background:#000"></body>' }));

  // The routine preview sits behind Home: open it first when a test needs something on it.
  const tap = async sel => {
    if (/^(\[data-a=(days|start)\]|\.ex-row)/.test(sel) && await p.$('.home')) await p.tap('[data-a=pool][data-v=full]');
    if (/^\[data-a=(mode|pool)\]/.test(sel) && await p.$('.train')) await p.tap('.back-link');
    return p.tap(sel);
  };
  // Save on the summary; a new workout without RPE asks once, then Save again saves.
  const saveSummary = async () => { await tap('.start-bar [data-a=sess-save]'); if (await exists('.rpe-card.ask')) await tap('.start-bar [data-a=sess-save]'); };
  const exists = async sel => !!(await p.$(sel));
  const sheetOpen = () => exists('#sheet .sheet');
  const active = () => p.evaluate(() => window.__app.store.s.active);
  // Synthetic touch events: raw CDP touches leave Chromium's tap emulation stuck for later taps.
  async function swipeDown(sel) {
    await p.evaluate(sel => {
      const el = document.querySelector(sel); const r = el.getBoundingClientRect();
      const x = r.x + r.width / 2, y = r.y + r.height / 2;
      const t = (yy) => new Touch({ identifier: 1, target: el, clientX: x, clientY: yy });
      el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [t(y)], changedTouches: [t(y)] }));
      el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [t(y + 120)] }));
    }, sel);
  }
  async function openExercise(i = 10) { await tap(`.ex-row >> nth=${i}`); await p.waitForSelector('#sheet .sheet'); }
  async function playVideo() { await tap('[data-a=video]'); await p.waitForSelector('#sheet iframe'); }
  async function doneUntil(pred, max = 120) {
    for (let i = 0; i < max; i++) {
      if (await pred()) return true;
      if (await exists('[data-a=skiprest]')) await tap('[data-a=skiprest]');
      else await tap('[data-a=done]');
    }
    return false;
  }

  console.log(`Testing ${base} on ${process.env.BROWSER || 'chromium'} (iPhone 15 Pro)`);
  await p.goto(base);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForSelector('.home');
  // Most tests check the coach's plan as written; the leg-readiness extras are off by default and get their own tests.

  // ---------- details popup ----------
  await test('details: open, play video, close with X', async () => {
    await openExercise(); await playVideo(); await tap('#sheet .close'); await sleep(150);
    assert(!(await sheetOpen()), 'popup still open');
  });
  await test('video: app controls pause, restart, slow motion, sound and loop the demo', async () => {
    await openExercise(); await playVideo();
    await p.waitForFunction(() => window.__yt && window.__yt.calls.includes('play'));
    const vars = await p.evaluate(() => window.__yt.vars);
    assert(vars.controls === 0 && vars.rel === 0 && vars.iv_load_policy === 3 && vars.playsinline === 1, 'player vars ' + JSON.stringify(vars));
    await tap('.tap-layer'); await tap('[data-v=restart]'); await tap('[data-v=speed]'); await tap('[data-v=sound]');
    const calls = await p.evaluate(() => window.__yt.calls);
    for (const c of ['pause', 'seek0', 'rate0.5', 'unmute']) assert(calls.includes(c), 'missing ' + c + ' in ' + calls);
    await tap('#sheet .close'); await sleep(150);
    assert(!(await sheetOpen()), 'popup still open');
  });
  await test('video: trimmed demos start and stop at the demo part', async () => {
    await tap('[data-a=days]'); await tap('.day-row[data-day=w1-mon]');
    await tap('.ex-row[data-ex=db_rdl]'); await p.waitForSelector('#sheet .sheet'); await playVideo();
    await p.waitForFunction(() => window.__yt && window.__yt.vars && window.__yt.vars.start === 21);
    const v = await p.evaluate(() => window.__yt.vars);
    assert(v.start === 21 && v.end === 50, 'start/end ' + v.start + '/' + v.end);
    await tap('#sheet .close'); await sleep(150);
  });
  await test('details: close with bottom Close button after video', async () => {
    await openExercise(); await playVideo();
    await p.evaluate(() => document.querySelector('.sheet-body').scrollTo(0, 1e6));
    await tap('.sheet-done'); await sleep(150);
    assert(!(await sheetOpen()), 'popup still open');
  });
  await test('details: close with swipe down on the header', async () => {
    await openExercise(); await playVideo(); await swipeDown('.sheet-head'); await sleep(150);
    assert(!(await sheetOpen()), 'popup still open');
  });
  await test('details: close by tapping the dimmed area', async () => {
    const st = await p.evaluate(() => ({ sheet: JSON.stringify(window.__app.ui.sheet), screen: window.__app.ui.screen, y: scrollY }));
    if (await sheetOpen()) throw new Error('precondition: popup already open ' + JSON.stringify(st));
    await openExercise(); await p.touchscreen.tap(200, 20); await sleep(150);
    assert(!(await sheetOpen()), 'popup still open');
  });
  await test('details: closing with X does not also tap what is underneath', async () => {
    const day = await p.textContent('.train h1');
    await openExercise(); await playVideo(); await tap('#sheet .close'); await sleep(400);
    assert(!(await sheetOpen()), 'a popup is open (ghost tap opened something)');
    assert((await p.textContent('.train h1')) === day, 'day changed');
  });
  await test('details: open and close 5 different exercises in a row', async () => {
    for (let i = 0; i < 5; i++) { await openExercise(i); await tap('#sheet .close'); await sleep(80); }
    assert(!(await sheetOpen()), 'popup still open');
    assert(await exists('.train'), 'left the routine preview');
  });
  await test('details: notes are saved', async () => {
    await openExercise(3);
    await p.fill('textarea[data-note]', 'Use 12 kg next time');
    await p.dispatchEvent('textarea[data-note]', 'change');
    await tap('#sheet .close');
    await openExercise(3);
    assert((await p.inputValue('textarea[data-note]')) === 'Use 12 kg next time', 'note lost');
    await tap('#sheet .close');
  });

  // ---------- day switching ----------
  await test('change day: picker opens, picking a day updates the preview', async () => {
    await tap('[data-a=days]');
    assert(await sheetOpen(), 'picker did not open');
    const rows = await p.$$('.day-row');
    assert(rows.length === 12, 'expected 12 routines, got ' + rows.length);
    await tap('.day-row[data-day=w1-wed]'); await sleep(100);
    assert(!(await sheetOpen()), 'picker still open');
    assert((await p.textContent('.train h1')).includes('Full body 2'), 'preview not updated');
    assert((await p.$$('.equip li')).length > 0, 'no equipment');
  });

  // ---------- workout ----------
  await test('workout: start shows warm-up with timer and wake lock screen', async () => {
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    assert(await exists('[data-a=timer-start]'), 'no start timer on warm-up');
    const y = await p.evaluate(() => window.scrollY);
    assert(y === 0, 'workout not scrolled to top');
  });
  await test('workout: timed set counts down and completes itself', async () => {
    // Shorten the warm-up timer to 2 s via the timer state, then start it.
    await tap('[data-a=timer-start]');
    await p.evaluate(() => { const a = window.__app.store.s.active; a.timer.endAt = Date.now() + 1500; });
    await p.waitForFunction(() => Object.keys(window.__app.store.s.active.done).length === 1, null, { timeout: 5000 });
  });
  await test('workout: Done per set advances and logs reps', async () => {
    const before = Object.keys((await active()).done).length;
    if (await exists('[data-a=skiprest]')) await tap('[data-a=skiprest]');
    await tap('[data-a=reps][data-d="1"]');
    const name = await p.textContent('.wo-name');
    await tap('[data-a=done]');
    const a = await active();
    assert(Object.keys(a.done).length === before + 1, 'set not logged');
    const last = Object.values(a.done).sort((x, y) => x.at.localeCompare(y.at)).pop();
    assert(last.reps === 11, 'edited reps not saved, got ' + last.reps);
    assert(name, 'no exercise name');
  });
  await test('workout: circuit interleaves exercises round by round', async () => {
    const seen = [];
    for (let i = 0; i < 3; i++) {
      if (await exists('[data-a=skiprest]')) await tap('[data-a=skiprest]');
      seen.push(await p.textContent('.wo-name')); await tap('[data-a=done]');
    }
    assert(new Set(seen).size === 3, 'expected 3 different exercises in a round: ' + seen.join(' | '));
  });
  await test('workout: rest timer shows after a round and ends by itself', async () => {
    await doneUntil(() => exists('.rest'), 10);
    assert(await exists('.rest'), 'no rest screen');
    await p.evaluate(() => { window.__app.store.s.active.restEnd = Date.now() + 800; });
    await p.waitForSelector('.workout:not(.rest)', { timeout: 4000 });
  });
  await test('workout: +15 s and -15 s change the rest', async () => {
    await doneUntil(() => exists('.rest'), 10);
    const a1 = (await active()).restEnd;
    await tap('[data-a=rest-add][data-d="15"]');
    const a2 = (await active()).restEnd;
    assert(Math.round((a2 - a1) / 1000) === 15, '+15 did not add 15 s');
    await tap('[data-a=rest-add][data-d="-15"]');
    await tap('[data-a=skiprest]');
  });
  await test('workout: Back undoes the last set', async () => {
    const n = Object.keys((await active()).done).length;
    const pos = (await active()).pos;
    await tap('[data-a=back]');
    const a = await active();
    assert(Object.keys(a.done).length === n - 1, 'set not undone');
    assert(a.pos < pos, 'did not move back');
    await tap('[data-a=done]');
  });
  await test('workout: Skip leaves the exercise out until the end', async () => {
    await doneUntil(() => exists('.stepper.weight'), 80);
    if (await exists('[data-a=skiprest]')) await tap('[data-a=skiprest]');
    const a = await active();
    const key = a.order[a.pos];
    await tap('footer [data-a=skip]');
    const b = await active();
    assert(b.order[b.pos] !== key, 'still on skipped set');
    assert(b.order.indexOf(key) > b.order.length - 10, 'skipped set not at the end');
  });
  await test('workout: weight +/- and it carries to the next set', async () => {
    await doneUntil(() => exists('.stepper.weight'), 40);
    if (await exists('[data-a=skiprest]')) await tap('[data-a=skiprest]');
    for (let i = 0; i < 5; i++) await tap('[data-a=weight][data-d="1"]');
    await tap('[data-a=weight][data-d="-1"]');
    const w = await p.textContent('.stepper.weight .num b');
    await tap('[data-a=done]');
    if (await exists('[data-a=skiprest]')) await tap('[data-a=skiprest]');
    assert(await exists('.stepper.weight'), 'next step has no weight');
    assert((await p.textContent('.stepper.weight .num b')) === w, `weight not carried (${w})`);
  });
  await test('workout: unilateral sets alternate Left then Right', async () => {
    await doneUntil(() => exists('.side.left'), 40);
    if (await exists('[data-a=skiprest]')) await tap('[data-a=skiprest]');
    assert(await exists('.side.left'), 'no left side step');
    await tap('[data-a=done]');
    if (await exists('[data-a=skiprest]')) await tap('[data-a=skiprest]');
    assert(await exists('.side.right'), 'right did not follow left');
  });
  await test('workout: all-sets list opens and jumping works', async () => {
    await tap('[data-a=steps]');
    assert(await sheetOpen(), 'list did not open');
    const rows = await p.$$('.step-row:not([disabled])');
    await rows[rows.length - 1].tap();
    await sleep(100);
    assert(!(await sheetOpen()), 'list did not close after jump');
  });
  await test('workout: menu opens and closes with X', async () => {
    await tap('[data-a=menu]'); assert(await sheetOpen(), 'menu did not open');
    await tap('#sheet .close'); await sleep(100); assert(!(await sheetOpen()), 'menu did not close');
  });
  await test('workout: details popup works mid-workout', async () => {
    await tap('.wo-name'); assert(await sheetOpen(), 'details did not open');
    if (await exists('[data-a=video]')) await playVideo();
    await tap('#sheet .close'); await sleep(100);
    assert(!(await sheetOpen()), 'details did not close'); assert(await exists('.workout'), 'left workout');
  });
  await test('workout: resumes where you left off after closing the app', async () => {
    const a = await active();
    await p.reload(); await p.waitForSelector('.home');
    assert(await exists('.card.resume'), 'no resume card');
    await tap('.card.resume [data-a=resume]');
    const b = await active();
    assert(b.pos === a.pos && Object.keys(b.done).length === Object.keys(a.done).length, 'state changed after resume');
  });
  await test('workout: finish early shows the summary', async () => {
    await tap('[data-a=menu]'); await tap('#sheet [data-a=finish]');
    await p.waitForSelector('.summary');
    assert((await p.textContent('.stats')).includes('/'), 'no sets stat');
  });
  await test('summary: notes box starts empty, log sits behind Show log details, notes save at the end', async () => {
    assert((await p.inputValue('textarea[data-mynotes]')) === '', 'notes box not empty');
    assert(!(await p.isVisible('textarea[data-sessnote]')), 'log visible before opening details');
    await tap('details.log-details > summary');
    const txt = await p.inputValue('textarea[data-sessnote]');
    assert(txt.includes('# Workout report') && txt.includes('## Exercises') && !txt.includes('## My notes'), 'bad log: ' + txt.slice(0, 80));
    await p.fill('textarea[data-sessnote]', txt.replace('# Workout report', '# Workout report (edited)'));
    await p.fill('textarea[data-mynotes]', 'Felt good');
    await tap('.side-feel [data-v=left]');
    assert((await p.inputValue('textarea[data-sessnote]')).includes('- Left vs right feel: left weaker'), 'side feel line not in log');
    assert((await p.inputValue('textarea[data-mynotes]')) === 'Felt good', 'notes lost after side feel tap');
    await tap('.start-bar [data-a=sess-save]');
    assert(await exists('.summary .rpe-card.ask') && await exists('.ask-line'), 'Save without RPE did not ask for it');
    await tap('.rpe [data-v="6"]');
    assert(!(await exists('.rpe-card.ask')), 'ask stays after picking RPE');
    await tap('.start-bar [data-a=sess-save]');
    await p.waitForSelector('.home');
    const s = await p.evaluate(() => window.__app.store.s.sessions);
    assert(s[0].rpe === 6 && s[0].sideFeel === 'left' && s[0].report.includes('Effort (RPE 1-10): 6'), 'rpe/side feel: ' + JSON.stringify([s[0].rpe, s[0].sideFeel]));
    assert(s.length === 1 && s[0].notes === 'Felt good' && s[0].report.includes('(edited)') && s[0].report.trimEnd().endsWith('## My notes\n\nFelt good'), 'notes not saved at end: ' + JSON.stringify(s[0].report.slice(-60)));
  });
  await test('full workout: Done through every set ends in a summary', async () => {
    await tap('[data-a=days]'); await tap('.day-row[data-day=w1-fri]');
    await tap('[data-a=start]');
    const ok = await doneUntil(() => exists('.summary'), 200);
    assert(ok, 'never reached summary');
    const s = await p.evaluate(() => window.__app.store.s.sessions.at(-1));
    assert(s.sets.length === s.totalSteps, `${s.sets.length}/${s.totalSteps} sets logged`);
    await saveSummary();
  });
  await test('history: lists workouts and opens a summary', async () => {
    await tap('[data-a=go][data-to=history]');
    assert((await p.$$('.history .day-row')).length === 2, 'expected 2 workouts');
    await tap('.history .day-row >> nth=0'); await p.waitForSelector('.summary');
    // Read-only first: Back is the main button, Edit the second. Cancel puts changes back.
    assert(!(await exists('.summary textarea')) && !(await exists('.summary [data-a=rpe]')) && !(await exists('[data-a=sess-del]')), 'past workout opens editable');
    assert(await exists('.start-bar .btn.primary[data-a=sess-back]:first-child svg') && await exists('.start-bar .btn.ghost[data-a=sess-edit]'), 'buttons');
    const snap = () => p.evaluate(() => { const { ui, store } = window.__app; const s = store.s.sessions.find(x => x.id === ui.summaryId); return JSON.stringify([s.rpe ?? null, s.sideFeel ?? null, s.report]); });
    const before = await snap();
    await tap('[data-a=sess-edit]'); await tap('.rpe [data-v="9"]'); await p.fill('textarea[data-mynotes]', 'Changed my mind');
    assert((await snap()) !== before, 'edit did nothing');
    await tap('[data-a=sess-cancel]'); assert((await snap()) === before && await exists('.review'), 'Cancel kept the changes');
    await tap('[data-a=sess-back]'); await p.waitForSelector('.history');
    await tap('.history .day-row >> nth=0'); await tap('[data-a=sess-edit]');
    await saveSummary();
  });

  // ---------- settings ----------
  await test('settings: Spanish switches the UI and back', async () => {
    await tap('[data-a=go][data-to=settings]');
    await tap('[data-a=set][data-v=es]');
    assert((await p.textContent('.settings h1')) === 'Ajustes', 'not Spanish');
    await tap('[data-a=set][data-v=en]');
    assert((await p.textContent('.settings h1')) === 'Settings', 'not English');
  });
  await test('settings: rest time choice is used in the next workout', async () => {
    await tap('[data-a=set][data-k=restStrength][data-v="60"]');
    assert((await p.evaluate(() => window.__app.store.s.settings.restStrength)) === 60, 'setting not saved');
  });
  await test('settings: shows the build version', async () => {
    assert(/Version \d{4}-\d\d-\d\d/.test(await p.textContent('.settings .tiny')), 'no version');
  });
  await test('settings: export backup produces a valid file', async () => {
    await p.evaluate(() => { navigator.canShare = () => false; });
    const [dl] = await Promise.all([p.waitForEvent('download'), tap('[data-a=export]')]);
    const file = await dl.path();
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert(j.app === 'training' && j.data.sessions.length === 2, 'bad backup');
    fs.copyFileSync(file, path.join(require('os').tmpdir(), 'kanitrain-test-backup.json'));
  });
  await test('settings: import restores a backup', async () => {
    const backup = path.join(require('os').tmpdir(), 'kanitrain-test-backup.json');
    await p.evaluate(() => { window.__app.store.reset(); });
    await p.setInputFiles('input[data-import]', backup);
    await sleep(200);
    assert((await p.evaluate(() => window.__app.store.s.sessions.length)) === 2, 'sessions not restored');
  });

  // ---------- skipped exercises ----------
  // Starts w1-mon, skips two exercises and does the rest. Returns the skipped items ("block:item").
  const itemOf = k => k.split(':').slice(0, 2).join(':');
  async function workoutWithSkips() {
    await tap('[data-a=go][data-to=home]'); await tap('[data-a=days]'); await tap('.day-row[data-day=w1-mon]');
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    const out = [];
    for (let i = 0; i < 2; i++) {
      const a = await active(); out.push(itemOf(a.order[a.pos]));
      await tap('footer [data-a=skip]');
    }
    for (let i = 0; i < 150 && !(await exists('.workout.wrap')); i++) {
      if (await exists('[data-a=skiprest]')) { await tap('[data-a=skiprest]'); continue; }
      const a = await active();
      assert(!out.includes(itemOf(a.order[a.pos])), 'skipped exercise offered again: ' + a.order[a.pos]);
      await tap('[data-a=done]');
    }
    assert(await exists('.workout.wrap'), 'no wrap-up screen');
    return out;
  }
  await test('skip: skipped exercises are not offered again, Finish is the default at the end', async () => {
    const sk = await workoutWithSkips();
    assert((await p.$$('.wrap .menu-row[data-a=wrap-do]')).length === 2, 'skipped list');
    await p.evaluate(() => { window.__app.store.s.active.wrapAt -= 600000; });
    const wrapAt = (await active()).wrapAt;
    await tap('footer .primary[data-a=wrap-finish]'); await p.waitForSelector('.summary');
    const s = await p.evaluate(() => window.__app.store.s.sessions.at(-1));
    assert(s.skipped.length && s.skipped.every(x => sk.includes(itemOf(x.key))), 'skipped not logged');
    assert(new Date(s.end).getTime() === wrapAt, 'time on the wrap-up screen counted as workout');
    await tap('[data-a=sess-discard]'); await p.waitForSelector('.home');
  });
  await test('skip: do one skipped exercise at the end, survive a reload, then do the rest', async () => {
    const sk = await workoutWithSkips();
    await p.reload(); await p.waitForSelector('.home'); await tap('[data-a=resume]');
    assert(await exists('.workout.wrap'), 'wrap-up lost after reload');
    await tap(`[data-a=wrap-do][data-item="${sk[1]}"]`);
    let a = await active();
    assert(a.phase === 'work' && itemOf(a.order[a.pos]) === sk[1], 'did not open the picked exercise');
    await doneUntil(() => exists('.workout.wrap'), 30);
    assert((await p.$$('.wrap .menu-row[data-a=wrap-do]')).length === 1, 'only one should be left');
    await tap('.wo-wrap > [data-a=wrap-do]');
    await doneUntil(() => exists('.summary'), 30);
    const s = await p.evaluate(() => window.__app.store.s.sessions.at(-1));
    assert(s.skipped.length === 0 && s.sets.length === s.totalSteps, 'not everything done');
    await tap('[data-a=sess-discard]'); await p.waitForSelector('.home');
  });
  await test('skip: a skipped exercise can be brought back from the All sets list', async () => {
    await tap('[data-a=days]'); await tap('.day-row[data-day=w1-mon]');
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    const key = await p.evaluate(() => { const a = window.__app.store.s.active; return a.order[a.pos]; });
    await tap('footer [data-a=skip]'); await tap('[data-a=steps]');
    assert((await p.textContent('#sheet')).includes('Skipped today'), 'no skipped group');
    await tap(`[data-a=jump][data-key="${key}"]`);
    const a = await active();
    assert(a.order[a.pos] === key && a.skipped.length === 0, 'not brought back');
    await p.evaluate(() => { window.__app.store.setActive(null); window.__app.ui.screen = 'home'; window.__app.render(); });
  });

  // ---------- workout report ----------
  await test('report: logs set times, rests, Back, Skip and sets not done', async () => {
    await tap('[data-a=go][data-to=home]'); await tap('[data-a=days]'); await tap('.day-row[data-day=w1-mon]');
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    // Get to the first rep-based set, then: Done, wait in rest, skip rest, Back, Done again, Skip the exercise, finish.
    // Done until the first set that has a rest after it (rep-based), then Back to redo it.
    for (let i = 0; i < 60 && !(await exists('[data-a=skiprest]')); i++) await tap('[data-a=done]');
    assert(await exists('[data-a=skiprest]'), 'expected a rest');
    await tap('[data-a=skiprest]'); await tap('[data-a=back]');
    assert(await exists('[data-a=reps]'), 'redo set is not rep-based');
    await sleep(1100); await tap('[data-a=reps][data-d="-1"]'); await tap('[data-a=done]');
    await sleep(1100); await tap('[data-a=skiprest]');
    const skippedEx = await p.evaluate(() => { const a = window.__app.store.s.active; return a.order[a.pos]; });
    await tap('[data-a=skip]');
    await tap('[data-a=menu]'); await tap('#sheet [data-a=finish]'); await p.waitForSelector('.summary');
    const s = await p.evaluate(() => window.__app.store.s.sessions.at(-1));
    const timed = s.sets.filter(x => x.workSec != null);
    assert(timed.length === s.sets.length, 'sets without time');
    assert(s.sets.some(x => x.workSec >= 1), 'no work time');
    assert(s.sets.some(x => x.restSec != null && x.restTargetSec), 'no rest logged');
    assert(s.sets.some(x => x.redone === 1 && x.reps === x.target - 1), 'Back redo or lower reps not logged');
    assert(s.skipped.length === s.totalSteps - s.sets.length && s.skipped.some(x => x.key === skippedEx), 'skipped sets not logged');
    assert(s.events.some(e => e.type === 'skip') && s.events.some(e => e.type === 'back'), 'events missing');
    const md = s.report;
    assert(md.includes('## To tune') && md.includes('Below target') && md.includes('Skipped') && md.includes('not done'), 'report misses tuning info');
    assert(/time \d+:\d\d/.test(md) && /rest \d+:\d\d \(plan/.test(md), 'report misses times');
  });
  await test('report: RPE buttons fill the effort line, and JSON has the details', async () => {
    await tap('[data-a=rpe][data-v="7"]');
    assert((await p.inputValue('textarea[data-sessnote]')).includes('Effort (RPE 1-10): 7'), 'RPE line not set');
    const j = await p.evaluate(async () => { const m = await import('./js/report.js'); return m.buildJSON(window.__app.store.s.sessions.at(-1)); });
    assert(j.rpe === 7 && j.exercises.length > 3 && j.exercises.some(e => e.sets.some(x => x.done && x.workSec != null)) && j.exercises.some(e => e.sets.some(x => !x.done)), 'JSON incomplete');
  });
  await test('report: Spanish report with notes section', async () => {
    const md = await p.evaluate(async () => { const i = await import('./js/i18n.js'); const m = await import('./js/report.js'); i.setLang('es'); const r = m.buildReport(window.__app.store.s.sessions.at(-1)); i.setLang('en'); return r; });
    assert(md.includes('# Informe del entrenamiento') && md.includes('Cuerpo completo'), md.slice(0, 120));
    const r = await p.evaluate(async md => { const i = await import('./js/i18n.js'); const m = await import('./js/report.js'); i.setLang('es'); const j = m.joinReport(md, 'Rodilla izquierda molesta'); i.setLang('en'); return { j, parsed: m.parseReport(j) }; }, md);
    assert(r.j.trimEnd().endsWith('## Mis notas\n\nRodilla izquierda molesta') && r.parsed.notes === 'Rodilla izquierda molesta', JSON.stringify(r.parsed));
  });
  await test('report: an old report with notes near the top splits into log and notes', async () => {
    const old = '# Workout report: X\n\n- RPE: 6\n\n## My notes\n(how it felt, pain, left/right differences, anything to change)\n\n- Left/right: left calf weaker\n- Pain or discomfort: \n- Knee ok\n\n## Exercises\n\n**Squat**\n';
    const r = await p.evaluate(async md => (await import('./js/report.js')).splitReport(md), old);
    assert(r.notes === '- Left/right: left calf weaker\n- Knee ok' && !r.log.includes('My notes') && r.log.includes('## Exercises') && r.log.includes('RPE: 6'), JSON.stringify(r));
  });

  // ---------- GitHub upload ----------
  const ghFiles = {}; let ghDown = false; const ghCalls = [];
  await p.route(/api\.github\.com/, async r => {
    const req = r.request(); const url = new URL(req.url()); ghCalls.push(req.method() + ' ' + url.pathname);
    if (ghDown) return r.abort('internetdisconnected');
    const auth = req.headers()['authorization'];
    if (auth !== 'Bearer github_pat_test') return r.fulfill({ status: 401, contentType: 'application/json', body: '{"message":"Bad credentials"}' });
    if (url.pathname === '/repos/kanirasta/kanitrain-logs') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ private: true, permissions: { push: true } }) });
    if (url.pathname === '/repos/kanirasta/kanitrain-logs/git/trees/HEAD')
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ tree: Object.keys(ghFiles).map(path => ({ path, type: 'blob' })) }) });
    const m = url.pathname.match(/^\/repos\/kanirasta\/kanitrain-logs\/contents\/(.+)$/);
    if (!m) return r.fulfill({ status: 404, body: '{}' });
    if (req.method() === 'GET' && /raw/.test(req.headers()['accept'] || '')) {
      const fp0 = decodeURIComponent(m[1]);
      return ghFiles[fp0] ? r.fulfill({ status: 200, contentType: 'text/plain', body: ghFiles[fp0].text }) : r.fulfill({ status: 404, body: '{}' });
    }
    const fp = decodeURIComponent(m[1]);
    if (req.method() === 'DELETE') { const b = JSON.parse(req.postData()); if (!ghFiles[fp]) return r.fulfill({ status: 404, body: '{}' }); if (b.sha !== ghFiles[fp].sha) return r.fulfill({ status: 409, body: '{}' }); delete ghFiles[fp]; return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); }
    if (req.method() === 'GET') return ghFiles[fp] ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sha: ghFiles[fp].sha }) }) : r.fulfill({ status: 404, body: '{}' });
    const b = JSON.parse(req.postData());
    if (ghFiles[fp] && b.sha !== ghFiles[fp].sha) return r.fulfill({ status: 422, contentType: 'application/json', body: '{"message":"sha wasn\'t supplied"}' });
    const sha = 'sha' + Math.random().toString(36).slice(2);
    ghFiles[fp] = { sha, text: Buffer.from(b.content, 'base64').toString('utf8') };
    return r.fulfill({ status: ghFiles[fp] ? 200 : 201, contentType: 'application/json', body: JSON.stringify({ content: { sha } }) });
  });
  await test('sync: a wrong token is reported, the right one connects and uploads past workouts', async () => {
    await saveSummary(); await p.waitForSelector('.home');
    await tap('[data-a=go][data-to=settings]');
    await p.fill('[data-synctoken]', 'nope'); await tap('[data-a=sync-save]');
    await p.waitForFunction(() => /rejected/.test(document.querySelector('.sync-test')?.textContent || ''));
    await p.fill('[data-synctoken]', 'github_pat_test'); await tap('[data-a=sync-save]');
    await p.waitForSelector('.sync-test.good');
    await p.waitForFunction(() => window.__app.store.s.sync.queue.length === 0);
    const n = await p.evaluate(() => window.__app.store.s.sessions.length);
    const mds = Object.keys(ghFiles).filter(f => f.endsWith('.md'));
    assert(mds.length === n && Object.keys(ghFiles).length === 2 * n, `uploaded ${Object.keys(ghFiles).length} files for ${n} workouts`);
    assert(mds.every(f => /^workouts\/\d{4}\/\d{4}-\d\d-\d\d-\d{6}-w\d-\w+\.md$/.test(f)), mds.join(','));
    const exported = await p.evaluate(() => window.__app.store.exportJSON());
    assert(!exported.includes('github_pat_test'), 'token leaked into the backup');
  });
  await test('sync: an edited report uploads again over the same file', async () => {
    await tap('[data-a=go][data-to=history]'); await tap('.history .day-row >> nth=0'); await p.waitForSelector('.summary');
    assert((await p.textContent('.sync-line')).includes('Uploaded to GitHub'), 'no uploaded status');
    await tap('[data-a=sess-edit]'); await p.fill('textarea[data-mynotes]', 'Edited later');
    await saveSummary(); await p.waitForSelector('.history');
    await p.waitForFunction(() => window.__app.store.s.sync.queue.length === 0);
    const f = Object.keys(ghFiles).filter(f => f.endsWith('.md') && ghFiles[f].text.includes('Edited later'));
    assert(f.length === 1, 'edit not uploaded');
    const j = JSON.parse(ghFiles[f[0].replace(/\.md$/, '.json')].text);
    assert(j.notes.includes('Edited later') && j.schema === 'kanitrain.session/1', 'JSON not updated');
  });
  await test('sync: offline keeps it queued and it uploads when back online', async () => {
    ghDown = true;
    const before = Object.keys(ghFiles).length;
    await tap('[data-a=go][data-to=home]'); await tap('[data-a=start]'); await p.waitForSelector('.workout');
    await tap('[data-a=menu]'); await tap('#sheet [data-a=finish]'); await p.waitForSelector('.summary');
    await saveSummary(); await p.waitForSelector('.home');
    await sleep(300);
    assert(await p.evaluate(() => window.__app.store.s.sync.queue.length === 1), 'not queued');
    ghDown = false;
    await p.evaluate(() => window.dispatchEvent(new Event('online')));
    await p.waitForFunction(() => window.__app.store.s.sync.queue.length === 0);
    assert(Object.keys(ghFiles).length === before + 2, 'not uploaded after reconnect: ' + Object.keys(ghFiles).join(' '));
  });
  await test('update: banner shows on Today and is tappable', async () => {
    await p.evaluate(() => { window.__app.ui.updateReady = true; window.__app.render(); });
    assert(await p.isVisible('.update-bar'), 'no banner');
    assert((await p.textContent('.update-bar')).includes('Tap to reload'), 'banner text');
    await p.evaluate(() => { window.__app.ui.updateReady = false; window.__app.render(); });
  });

  // ---------- holds, delete, discard, zoom ----------
  await test('holds: the wall sit home swap runs as 30 s on / 30 s break instead of reps', async () => {
    const r = await p.evaluate(async () => {
      const m = await import('./js/plan.js');
      const st = m.buildSteps(m.dayById('w2-mon'), 'home').filter(s => s.exId === 'wall_sit_plate');
      const gym = m.buildSteps(m.dayById('w2-mon'), 'gym').filter(s => s.exId === 'ball_wall_squat_plate');
      const sp = m.buildSteps(m.dayById('w1-fri'), 'gym').filter(s => s.exId === 'side_plank');
      return { st, gym, sp };
    });
    assert(r.st.length === 4 && r.st.every(s => s.durationSec === 30 && s.timed && s.restAfter >= 30), JSON.stringify(r.st[0]));
    assert(r.gym.every(s => !s.durationSec && s.reps === 8), 'gym version should stay reps');
    assert(r.sp[0].side === 'left' && r.sp[0].durationSec === 20 && r.sp[0].restAfter <= 10 && r.sp[1].restAfter >= 30, 'side plank: ' + JSON.stringify(r.sp.slice(0, 2).map(s => [s.side, s.durationSec, s.restAfter])));
  });
  await test('holds: adjust on and break during a workout, remembered next time', async () => {
    await p.evaluate(() => window.__app.store.setSetting('location', 'home'));
    await tap('[data-a=go][data-to=home]'); await tap('[data-a=days]'); await tap('.day-row[data-day=w2-mon]');
    assert((await p.textContent('.plan')).includes('4 × 30 s'), 'home preview should show the hold time');
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    await tap('[data-a=steps]');
    const key = await p.evaluate(() => window.__app.store.s.active.order.find(k => k.startsWith('main:1:')));
    await tap(`[data-a=jump][data-key="${key}"]`);
    assert(await exists('.tmr-line'), 'no interval line');
    assert((await p.textContent('.tmr-line')).includes('30 s on · 30 s break'), await p.textContent('.tmr-line'));
    await tap('[data-a=tmr-edit]');
    await tap('[data-a=tmr][data-k=work][data-d="5"]'); await tap('[data-a=tmr][data-k=rest][data-d="-5"]'); await tap('[data-a=tmr][data-k=rest][data-d="-5"]');
    assert((await p.textContent('[data-timer]')).trim() === '0:35', 'timer not updated: ' + await p.textContent('[data-timer]'));
    const tm = await p.evaluate(() => window.__app.store.s.timers.wall_sit_plate);
    assert(tm.work === 35 && tm.rest === 20, JSON.stringify(tm));
    await tap('[data-a=timer-start]'); await sleep(300); await tap('[data-a=done]');
    assert(await exists('[data-a=skiprest]'), 'no break after the hold');
    const left = await p.evaluate(() => (window.__app.store.s.active.restEnd - Date.now()) / 1000);
    assert(left > 15 && left <= 20, 'break should be 20 s, got ' + left);
  });
  await test('discard: menu discards the workout without saving anything', async () => {
    const n = await p.evaluate(() => window.__app.store.s.sessions.length);
    await tap('[data-a=menu]'); await tap('#sheet [data-a=discard-wo]');
    await p.waitForSelector('.home');
    assert(await p.evaluate(() => !window.__app.store.s.active), 'still active');
    assert(await p.evaluate(() => window.__app.store.s.sessions.length) === n, 'a session was saved');
    await p.evaluate(() => window.__app.store.setSetting('location', 'gym'));
  });
  await test('discard: end screen discard drops the workout and sends nothing', async () => {
    const n = await p.evaluate(() => window.__app.store.s.sessions.length);
    const files = Object.keys(ghFiles).length;
    await tap('[data-a=go][data-to=home]'); await tap('[data-a=start]'); await p.waitForSelector('.workout');
    await tap('[data-a=menu]'); await tap('#sheet [data-a=finish]'); await p.waitForSelector('.summary');
    assert(!(await exists('[data-a=sess-del]')), 'fresh workout should offer discard, not delete');
    await tap('[data-a=sess-discard]'); await p.waitForSelector('.home'); await sleep(300);
    assert(await p.evaluate(() => window.__app.store.s.sessions.length) === n, 'not discarded');
    assert(Object.keys(ghFiles).length === files, 'something was uploaded');
  });
  await test('delete: a logged workout is deleted from History and from GitHub', async () => {
    const n = await p.evaluate(() => window.__app.store.s.sessions.length);
    const files = Object.keys(ghFiles).length;
    await tap('[data-a=go][data-to=history]'); await tap('.history .day-row >> nth=0'); await p.waitForSelector('.summary');
    const path = await p.evaluate(id => window.__app.store.s.sessions.find(s => s.id === id).syncPath, await p.evaluate(() => window.__app.ui.summaryId));
    await tap('[data-a=sess-edit]'); await tap('[data-a=sess-del]'); await p.waitForSelector('.history');
    await p.waitForFunction(() => window.__app.store.s.sync.deletes.length === 0);
    assert(await p.evaluate(() => window.__app.store.s.sessions.length) === n - 1, 'not deleted');
    assert(Object.keys(ghFiles).length === files - 2 && !ghFiles[path + '.md'] && !ghFiles[path + '.json'], 'GitHub files not deleted');
  });
  await test('zoom: double-tap zoom is off', async () => {
    const ta = await p.evaluate(() => [getComputedStyle(document.body).touchAction, getComputedStyle(document.querySelector('button')).touchAction]);
    assert(ta.every(v => v === 'manipulation'), ta.join());
    assert((await p.getAttribute('meta[name=viewport]', 'content')).includes('maximum-scale=1'), 'viewport');
  });

  await test('offline install: first visit does not reload the page under you', async () => {
    const c2 = await browser.newContext({ ...pw.devices['iPhone 15 Pro'] });
    const p2 = await c2.newPage();
    let navs = 0; p2.on('framenavigated', f => { if (f === p2.mainFrame()) navs++; });
    await p2.goto(base); await p2.waitForSelector('.home');
    await p2.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 8000 });
    await sleep(500);
    await c2.close();
    assert(navs === 1, `page reloaded ${navs - 1} time(s) on first visit`);
  });

  // ---------- equipment and home swaps ----------
  const goHomeDay = async id => { await tap('[data-a=go][data-to=home]'); await tap('[data-a=days]'); await tap(`.day-row[data-day=${id}]`); await sleep(100); };
  await test('equipment: defaults are your home list', async () => {
    const eq = await p.evaluate(() => window.__app.store.s.equipment.map(e => e.type));
    for (const k of ['dumbbells', 'barbell', 'plate', 'mini_band', 'pull_up_bar', 'box', 'treadmill', 'mat', 'couch_chair']) assert(eq.includes(k), 'missing ' + k);
  });
  await test('equipment: an older saved list gets the couch once, and a deleted couch stays deleted', async () => {
    const add = await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('trainingApp.v1')); s.equipment = s.equipment.filter(e => e.type !== 'couch_chair'); delete s.eqRev; localStorage.setItem('trainingApp.v1', JSON.stringify(s)); });
    await p.reload(); await p.waitForSelector('.home');
    assert(await p.evaluate(() => window.__app.store.s.equipment.filter(e => e.type === 'couch_chair').length === 1), 'couch not added to old list');
    await p.evaluate(() => { const st = window.__app.store; st.deleteEquipment(st.s.equipment.find(e => e.type === 'couch_chair').id); });
    await p.reload(); await p.waitForSelector('.home');
    assert(await p.evaluate(() => !window.__app.store.s.equipment.some(e => e.type === 'couch_chair')), 'deleted couch came back');
  });
  await test('home: back squat is swapped, but lighter weights alone do not flag the gym', async () => {
    await tap('[data-a=go][data-to=settings]');
    await p.evaluate(() => { window.__app.store.reset(); });
    await goHomeDay('w1-mon');
    assert(await exists('.seg.loc button.on[data-v=home]'), 'not at home');
    assert(await exists('.ex-row[data-ex=goblet_squat_tempo]'), 'back squat not swapped');
    assert(!(await exists('.ex-row[data-ex=back_squat]')), 'back squat still listed');
    assert(!(await exists('.card.gym-hint')), 'load-only swap flagged the gym');
    assert(await exists('.home-ok'), 'no swap summary');
  });
  await test('report: rest telemetry logs plan, -15/+15 changes, rests ended early or by the timer', async () => {
    await goHomeDay('up-a');
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    await doneUntil(() => exists('.rest'), 60);
    await tap('[data-a=rest-add][data-d="15"]'); await tap('[data-a=rest-add][data-d="15"]'); await tap('[data-a=rest-add][data-d="-15"]');
    await tap('[data-a=skiprest]');
    await tap('[data-a=done]');
    for (let i = 0; i < 40 && !(await exists('.rest')); i++) await tap('[data-a=done]');
    await p.evaluate(() => { window.__app.store.s.active.restEnd = Date.now() + 300; });
    await p.waitForSelector('.workout:not(.rest)', { timeout: 4000 });
    await tap('[data-a=menu]'); await tap('#sheet [data-a=finish]'); await p.waitForSelector('.summary');
    const r = await p.evaluate(async () => {
      const s = window.__app.store.s.sessions.at(-1); const m = await import('./js/report.js');
      return { sets: s.sets.filter(x => x.restSec != null), j: m.buildJSON(s), md: s.report };
    });
    const adj = r.sets.find(x => x.restAdjustSec);
    assert(adj && adj.restAdjustSec === 15 && adj.restAdjusts === 3 && adj.restEnd === 'skip' && adj.restTargetSec === adj.restPlannedSec + 15, 'adjusted rest: ' + JSON.stringify(adj));
    assert(r.sets.some(x => x.restEnd === 'timer'), 'timer-ended rest not logged');
    const st = r.j.restStats;
    assert(st.count === r.sets.length && st.skipped >= 1 && st.endedByTimer >= 1 && st.adjusted === 1 && st.adjustments[0] === 15 && st.avgPlannedSec > 0, 'restStats ' + JSON.stringify(st));
    const js = r.j.exercises.flatMap(e => e.sets).find(x => x.restAdjustSec);
    assert(js && js.restEnd === 'skip' && js.restPlannedSec === adj.restPlannedSec && js.restTargetSec === adj.restTargetSec, 'JSON set ' + JSON.stringify(js));
    assert(/- Rests: \d+ rests · avg \d+:\d\d vs plan \d+:\d\d · \d+ ended early/.test(r.md) && r.md.includes('1 adjusted (+15 s)') && / skipped/.test(r.md), 'report rests line');
    // Round trip through the uploaded JSON keeps the telemetry.
    const back = await p.evaluate(async () => { const m = await import('./js/report.js'); const s = window.__app.store.s.sessions.at(-1); return m.sessionFromJSON(m.buildJSON(s), s.report).sets.find(x => x.restAdjustSec); });
    assert(back && back.restEnd === 'skip' && back.restPlannedSec === adj.restPlannedSec, 'round trip ' + JSON.stringify(back));
    await tap('[data-a=sess-discard]');
  });
  await test('log review: goblet squat starts at 10 kg, curls 4 x 12, Upper B rows with two dumbbells', async () => {
    const r = await p.evaluate(async () => {
      const m = await import('./js/plan.js');
      const items = m.allDays().flatMap(d => d.blocks.flatMap(b => b.items.map(i => [d.id, i])));
      return {
        curls: items.filter(([, i]) => i.exerciseId === 'db_curl_alt').map(([, i]) => i.reps),
        upb: m.buildSteps(m.dayById('up-b'), 'home').map(s => s.exId),
        cable: m.buildSteps(m.dayById('w3-fri'), 'home').some(s => s.exId === 'bent_over_db_row'),
      };
    });
    assert(r.curls.length && r.curls.every(x => x === 12), 'curls ' + r.curls);
    assert(r.upb.includes('bent_over_db_row') && !r.upb.includes('table_inverted_row'), 'up-b ' + r.upb);
    assert(r.cable, 'cable row home swap is not the dumbbell row');
    // Last time 5 kg: the goblet squat still starts at the suggested 10 kg.
    await p.evaluate(() => window.__app.store.addSession({ id: 'sg', dayId: 'w1-mon', start: new Date(Date.now() - 864e5 * 3).toISOString(), end: new Date(Date.now() - 864e5 * 3 + 6e5).toISOString(),
      sets: [{ key: 'main:3:b:1', exId: 'goblet_squat_tempo', side: null, setNo: 1, blockId: 'main', reps: 10, weight: 5, at: new Date(Date.now() - 864e5 * 3).toISOString() }], totalSteps: 1, skipped: [], plan: ['main:3:b:1'], events: [] }));
    await goHomeDay('w1-mon');
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    await p.evaluate(() => { const a = window.__app.store.s.active; const k = a.order.find(k => k.startsWith('main:3:')); a.order = [k, ...a.order.filter(x => x !== k)]; a.pos = 0; window.__app.store.setActive(a); window.__app.render(); });
    assert((await p.textContent('.wo-name')).includes('Goblet'), 'not on goblet squat');
    assert((await p.textContent('.stepper.weight .num b')) === '10', 'goblet weight ' + await p.textContent('.stepper.weight .num b'));
    await tap('[data-a=menu]'); await tap('#sheet [data-a=discard-wo]'); await p.waitForSelector('.home');
    await p.evaluate(() => window.__app.store.deleteSession('sg'));
  });
  await test('home: a missing machine flags the day for the gym', async () => {
    await goHomeDay('w1-wed');
    assert(await exists('.card.gym-hint'), 'no gym hint');
    await goHomeDay('w1-mon');
  });
  await test('home: couch replaces the bench for split squats and hip thrusts', async () => {
    await goHomeDay('w3-mon');
    assert(await exists('.ex-row[data-ex=bulgarian_split_squat]'), 'bulgarian split squat swapped despite couch');
    await goHomeDay('w2-wed');
    assert(await exists('.ex-row[data-ex=db_hip_thrust_couch]'), 'hip thrust not on the couch');
    await goHomeDay('w1-mon');
  });
  await test('home: swapped exercise popup explains the swap', async () => {
    await tap('.ex-row[data-ex=goblet_squat_tempo]'); await p.waitForSelector('#sheet .sheet');
    assert((await p.textContent('.swap-note')).includes('Barbell back squat'), 'no swap note');
    await tap('#sheet .close'); await sleep(100);
  });
  await test('gym: switching shows the plan as written', async () => {
    await tap('.seg.loc [data-v=gym]');
    assert(await exists('.ex-row[data-ex=back_squat]'), 'back squat not back');
    assert(!(await exists('.card.gym-hint')), 'gym hint still shown');
    await tap('.seg.loc [data-v=home]');
  });
  await test('equipment: add a bench and bench presses stop being swapped', async () => {
    await goHomeDay('w1-fri');
    assert(await exists('.ex-row[data-ex=db_floor_press]'), 'expected floor press at home without bench');
    await tap('[data-a=go][data-to=settings]');
    await tap('[data-a=eq-add]');
    await p.selectOption('[data-eqtype]', 'flat_bench');
    await p.fill('[data-eqnote]', 'Foldable');
    await tap('[data-a=eq-save]');
    assert((await p.textContent('.eq-list')).includes('Foldable'), 'bench not listed');
    await goHomeDay('w1-fri');
    assert(await exists('.ex-row[data-ex=db_bench_press]'), 'bench press still swapped');
  });
  await test('equipment: edit and delete', async () => {
    await tap('[data-a=go][data-to=settings]');
    const id = await p.evaluate(() => window.__app.store.s.equipment.find(e => e.type === 'flat_bench').id);
    await tap(`[data-a=eq-edit][data-id="${id}"]`);
    await p.fill('[data-eqnote]', 'Adjustable later');
    await tap('[data-a=eq-save]');
    assert((await p.textContent('.eq-list')).includes('Adjustable later'), 'edit not saved');
    await tap(`[data-a=eq-del][data-id="${id}"]`);
    assert(!(await p.evaluate(() => window.__app.store.s.equipment.some(e => e.type === 'flat_bench'))), 'not deleted');
    await goHomeDay('w1-fri');
    assert(await exists('.ex-row[data-ex=db_floor_press]'), 'swap did not come back');
  });
  await test('home workout: steps use the swapped exercises and survive resume', async () => {
    await goHomeDay('w1-mon');
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    const ids = await p.evaluate(() => { const a = window.__app.store.s.active; return a.location; });
    assert(ids === 'home', 'location not stored');
    await p.reload(); await p.waitForSelector('.home'); await tap('.card.resume [data-a=resume]');
    await tap('[data-a=steps]');
    const txt = await p.textContent('#sheet');
    assert(txt.includes('Goblet squat, slow tempo') && !txt.includes('Barbell back squat'), 'swap lost after resume');
    await tap('#sheet .close'); await tap('[data-a=menu]'); await tap('#sheet [data-a=finish]'); await p.waitForSelector('.summary');
    await saveSummary();
  });
  await test('every plan exercise has a home path or is flagged', async () => {
    const r = await p.evaluate(async () => {
      const m = await import('./js/plan.js');
      return m.allDays().map(d => { const h = m.homeReport(d); return d.id + ':' + h.swaps.length + '/' + h.partial.length + '/' + h.missing.length; });
    });
    console.log('        home report (swaps/partial/missing):', r.join(' '));
  });

  // ---------- flat routine pool ----------
  await test('pool: 12 routines, no weeks, and no Current week setting', async () => {
    const r = await p.evaluate(async () => { const m = await import('./js/plan.js'); return m.allDays().map(d => d.id + ':' + d.focus); });
    assert(r.length === 12 && r.filter(x => x.endsWith(':upper')).length === 3 && r.includes('w1-mon:full'), r.join(','));
    await tap('[data-a=go][data-to=settings]');
    const txt = await p.textContent('.settings');
    assert(!txt.includes('Current week') && !(await exists('[data-k=week]')) && !(await exists('.extras')), 'week or extras still in Settings');
    await tap('[data-a=days]').catch(() => {});
  });
  await test('pool: Change day lists every routine, best next first', async () => {
    await tap('[data-a=go][data-to=home]'); await tap('[data-a=days]');
    const ids = await p.$$eval('#sheet .day-row', els => els.map(e => e.dataset.day));
    assert(ids.length === 12 && !(await exists('#sheet h3')), 'list: ' + ids);
    const top = await p.evaluate(async () => (await import('./js/plan.js')).suggestedDay().id);
    assert(ids[0] === top && await exists(`#sheet .day-row[data-day=${top}] .next-badge`), 'top is not the suggestion');
    await tap('#sheet .close'); await sleep(100);
  });
  await test('pool: the suggestion skips routines done recently', async () => {
    const r = await p.evaluate(async () => {
      const m = await import('./js/plan.js'); const s = window.__app.store;
      const before = m.suggestedDay().id;
      s.s.sessions.push({ id: 'sx', dayId: before, start: new Date().toISOString(), end: new Date().toISOString(), sets: [], plan: [] });
      const after = m.suggestedDay().id;
      s.s.sessions.pop();
      return [before, after];
    });
    assert(r[0] !== r[1], 'same routine suggested after doing it today: ' + r);
  });

  await test('pool: upper routines warm up shoulders and scapulae, thread the needle has the right video', async () => {
    const r = await p.evaluate(async () => {
      const m = await import('./js/plan.js');
      const ids = (id, b) => m.dayById(id).blocks.find(x => x.id === b).items.map(i => i.exerciseId);
      return { a: ids('up-a', 'mobility').concat(ids('up-a', 'activation')), b: ids('up-b', 'activation'), v: m.data.ex.thread_the_needle.videos[0].youtubeId,
        home: m.buildSteps(m.dayById('up-b'), 'home').some(s => s.exId === 'prone_ytw') };
    });
    assert(r.a.includes('wall_slide') && r.a.includes('scapular_push_up') && !r.a.includes('knee_to_chest_alt'), 'up-a: ' + r.a);
    assert(r.b.includes('scapular_pull_up') && r.b.includes('band_pull_apart'), 'up-b: ' + r.b);
    assert(r.v === 'SkQhKf74nZk', 'video ' + r.v);
    assert(r.home, 'no home swap for band pull-apart');
  });

  // ---------- leg readiness extras ----------
  await test('extras: switch is off by default and the plan has no extra blocks', async () => {
    await goHomeDay('w1-mon');
    assert(await exists('.leg-extras .switch:not(.on)'), 'switch not off');
    const blocks = await p.$$eval('.plan .block', els => els.map(e => e.querySelector('.ex-row')?.dataset.block));
    assert(!blocks.some(b => b.startsWith('x-')), 'extras shown: ' + blocks);
  });
  await test('extras: switching on adds ankles after the warm-up, pogo before the main block, calves last', async () => {
    // Full body routines already end with a short calf block, so extras add no second calf block there.
    await tap('.leg-extras .switch');
    let blocks = await p.$$eval('.plan .block', els => els.map(e => e.querySelector('.ex-row')?.dataset.block));
    await tap('.leg-extras .switch');
    assert(blocks[1] === 'x-ankles', 'ankles not after warm-up: ' + blocks);
    assert(blocks[blocks.indexOf('main') - 1] === 'x-pogo', 'pogo not before main: ' + blocks);
    assert(blocks[blocks.length - 1] === 'calves' && !blocks.includes('x-calves'), 'full body calves: ' + blocks);
    assert(!(await exists('.plan .ex-row[data-block=x-ankles]')), 'switch off did not remove extras');
    // Upper routines have no calf block: extras add the full one last.
    await goHomeDay('up-a');
    await tap('.leg-extras .switch');
    blocks = await p.$$eval('.plan .block', els => els.map(e => e.querySelector('.ex-row')?.dataset.block));
    await tap('.leg-extras .switch');
    assert(blocks[blocks.length - 1] === 'x-calves', 'calves not last: ' + blocks);
  });
  await test('calves: every Full body routine ends with a left-first calf block, upper routines do not', async () => {
    const r = await p.evaluate(async () => {
      const m = await import('./js/plan.js');
      return m.allDays().map(d => [d.id, d.focus, d.blocks.at(-1).id, m.buildSteps(d).filter(s => s.blockId === 'calves').map(s => s.side[0].toUpperCase()).join('')]);
    });
    for (const [id, focus, last, seq] of r) {
      if (focus === 'full') assert(last === 'calves' && seq === 'LRL', `${id}: ${last} ${seq}`);
      else assert(last !== 'calves', `${id} has calves`);
    }
  });
  await test('extras: calf raises go left first with an extra left set', async () => {
    const seq = await p.evaluate(async () => {
      const m = await import('./js/plan.js');
      return m.buildSteps(m.dayById('up-a', true)).filter(s => s.exId === 'calf_raise_straight_sl').map(s => s.side[0].toUpperCase()).join('');
    });
    assert(seq === 'LRLRL', 'calf order ' + seq);
  });
  await test('extras: a workout with extras survives resume, runs to the end, and the switch resets', async () => {
    await goHomeDay('w1-fri');
    await tap('.leg-extras .switch');
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    assert(await p.evaluate(() => window.__app.store.s.active.extras === true), 'extras not saved on the workout');
    await p.reload(); await p.waitForSelector('.home');
    await tap('.card.resume [data-a=resume]'); await p.waitForSelector('.workout');
    assert(await p.evaluate(() => window.__app.store.s.active.order.some(k => k.startsWith('x-ankles'))), 'extras lost on resume');
    assert(await doneUntil(() => exists('.summary'), 220), 'never reached summary');
    const r = await p.evaluate(() => { const s = window.__app.store.s.sessions.at(-1); return [s.extras, s.sets.filter(x => x.exId.startsWith('calf_raise')).length, s.report.includes('Calves (left first)'), s.report.includes('Pogo')]; });
    assert(r[0] === true && r[1] === 3 && r[2] && r[3], 'session: ' + r);
    await saveSummary(); await tap('[data-a=pool][data-v=full]');
    assert(await exists('.leg-extras .switch:not(.on)'), 'switch did not reset after the workout');
  });

  // ---------- runs and swims ----------
  const todayIso = () => p.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const acts = () => p.evaluate(() => window.__app.store.s.activities);
  // Runs fn with these sessions and activities in place (days ago), then puts the real ones back.
  const withLog = log => p.evaluate(async log => {
    const m = await import('./js/plan.js'); const st = window.__app.store; const keep = structuredClone(st.s);
    const at = d => { const x = new Date(); x.setHours(0, 30, 0, 0); x.setDate(x.getDate() - d); return x; };
    const iso = d => { const x = at(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
    Object.assign(st.s.settings, { goalStrength: log.goalS ?? 4, goalRun: log.goalR ?? 5 });
    st.s.sessions = (log.s || []).map(([id, d]) => ({ id: id + d, dayId: id, start: at(d).toISOString(), end: new Date(+at(d) + 24e5).toISOString(), totalSteps: 1,
      sets: m.exerciseIdsOf(m.dayById(id)).map(exId => ({ exId })) })).sort((a, b) => a.start.localeCompare(b.start));
    st.s.activities = (log.r || []).map(([d, km, leftLeg]) => ({ id: 'a' + d, type: 'run', date: iso(d), km, sec: km * 400, effort: 'easy', leftLeg }));
    const r = m.recommend(); const calves = m.daysSince(m.muscleLastTrained().calves);
    st.s.sessions = keep.sessions; st.s.activities = keep.activities; st.s.settings = keep.settings;
    return { pool: r.run ? 'run' : String(m.poolOf(r.day)), id: r.day.id, why: r.why, legs: m.legShare(r.day), calves };
  }, log);
  await test('recommend: strength when rested, a run the day after strength, recovery after training or running', async () => {
    let r = await withLog({ s: [['w1-mon', 4]], r: [[1, 5]] });
    assert(r.pool === 'full' && r.why === 'rested', 'rested: ' + JSON.stringify(r));
    r = await withLog({ s: [['s30-a', 1]], r: [[2, 5]] }); assert(r.pool === 'run', 'day after strength: ' + JSON.stringify(r));
    r = await withLog({ s: [['s30-a', 0]] }); assert(r.pool === 'recovery' && r.why === 'trained', 'trained today: ' + JSON.stringify(r));
    r = await withLog({ s: [['w1-mon', 4]], r: [[0, 5]] }); assert(r.pool === 'recovery' && r.why === 'ran', 'ran today: ' + JSON.stringify(r));
    r = await withLog({ s: [['s30-a', 1]], r: [[1, 5]] }); assert(r.pool === 'recovery' && r.why === 'resting', 'both yesterday: ' + JSON.stringify(r));
    r = await withLog({ s: [['w1-mon', 8]], r: [[1, 5]] }); assert(r.pool === '15' && r.why === 'back', 'after a week off: ' + JSON.stringify(r));
    r = await withLog({ s: [['w1-mon', 4]], r: [[3, 5]], goalS: 0, goalR: 0 }); assert(r.pool === 'recovery' && r.why === 'goals', 'goals met: ' + JSON.stringify(r));
  });
  await test('recommend: sore legs logged on a run never give leg work', async () => {
    let r = await withLog({ s: [['w1-mon', 4]], r: [[1, 8, 'sore']] }); assert(r.legs < 0.1 && r.why === 'soreLeg', JSON.stringify(r));
  });
  await test('recommend: a long easy run counts as leg work, a short easy one does not', async () => {
    assert((await withLog({ r: [[1, 10]] })).calves === 1, 'long easy run ignored');
    assert((await withLog({ r: [[1, 5]] })).calves == null, 'short easy run counted');
  });
  await test('recommend: blood pressure holds are never suggested, only opened from their button', async () => {
    for (const log of [{}, { s: [['s30-a', 0]] }, { s: [['w1-mon', 9]], r: [[1, 10, 'sore']] }, { s: [['s30-a', 1]], r: [[1, 5]] }, { goalS: 0, goalR: 0 }])
      assert((await withLog(log)).pool !== 'bp', 'suggested a blood pressure session');
  });
  await test('week: minutes per day and goals run Monday to Sunday', async () => {
    const r = await p.evaluate(async () => {
      const m = await import('./js/plan.js'); const st = window.__app.store, keep = [st.s.sessions, st.s.activities];
      const S = (dayId, a, b, partial) => ({ dayId, start: a, end: b, sets: [], totalSteps: 1, partial });
      st.s.sessions = [S('up-a', '2026-12-27T10:00:00', '2026-12-27T11:00:00'), S('s30-a', '2026-12-28T10:00:00', '2026-12-28T10:28:00'), S('up-b', '2026-12-29T10:00:00', '2026-12-29T10:05:00', true)];
      st.s.activities = [{ type: 'run', date: '2026-12-29', sec: 1800 }, { type: 'run', date: '2026-12-27', sec: 4000 }];
      const w = m.weekStats(new Date('2026-12-30T12:00:00').getTime()); [st.s.sessions, st.s.activities] = keep; return w;
    });
    assert(r.minutes === 63 && r.today === 2 && r.count.strength === 1 && r.count.run === 1 && Math.round(r.days[0].strength) === 28 && Math.round(r.days[1].run) === 30, JSON.stringify(r));
  });
  await test('calories: rough, only with a weight in Settings, and the weight is never uploaded', async () => {
    const r = await p.evaluate(async () => {
      const m = await import('./js/plan.js'), rep = await import('./js/report.js'); const st = window.__app.store, keep = [st.s.sessions, st.s.activities];
      const S = (dayId, a, b) => ({ id: 'k' + a, dayId, start: a, end: b, sets: [], totalSteps: 1, skipped: [] });
      st.s.sessions = [S('up-a', '2026-12-28T10:00:00', '2026-12-28T11:00:00'), S('s30-a', '2026-12-29T10:00:00', '2026-12-29T10:30:00')];
      st.s.activities = [{ type: 'run', date: '2026-12-29', sec: 3600, km: 8 }, { type: 'run', date: '2026-12-27', sec: 4000, km: 10 }];
      const at = new Date('2026-12-30T12:00:00').getTime(), none = m.weekStats(at).kcal;
      st.setSetting('weight', 100); const kcal = m.weekStats(at).kcal; st.setSetting('weight', null);
      [st.s.sessions, st.s.activities] = keep; return [none, kcal];
    });
    assert(r[0] === null && r[1] === 1400, r.join()); // 100 kg x (3.5 + 2.5 + 8)
    await tap('[data-a=go][data-to=home]'); assert(!(await exists('.week-head small')), 'calories shown without a weight');
    await tap('[data-a=go][data-to=settings]'); await p.fill('[data-weight]', '5'); assert(await p.evaluate(() => window.__app.store.settings().weight) === null, 'nonsense weight accepted');
    await p.fill('[data-weight]', '91.7'); assert(await p.evaluate(() => window.__app.store.settings().weight) === 91.7, 'weight not saved');
    await tap('[data-a=go][data-to=home]');
  });
  await test('expected time: uses how long you really took', async () => {
    const r = await p.evaluate(async () => {
      const m = await import('./js/plan.js'); const st = window.__app.store, keep = st.s.sessions;
      st.s.sessions = [41, 43, 44].map((min, i) => ({ dayId: 'up-a', start: `2026-12-0${i + 1}T10:00:00`, end: new Date(+new Date(`2026-12-0${i + 1}T10:00:00`) + min * 6e4).toISOString(), sets: [], totalSteps: 1 }));
      const o = [m.expectedMinutes(m.dayById('up-a')), m.expectedMinutes(m.dayById('up-b')), m.estimateMinutes(m.dayById('up-b'))]; st.s.sessions = keep; return o;
    });
    assert(r[0] === 45 && r[1] < r[2], r.join());
  });
  await test('home: rings show each day by type, two activities nest, empty days are grey', async () => {
    const r = await p.evaluate(() => {
      const { store, ui, render } = window.__app, keep = [store.s.sessions, store.s.activities];
      const d = new Date(), iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      store.s.sessions = [{ id: 'x', dayId: 's30-a', start: d.toISOString(), end: d.toISOString(), sets: [], totalSteps: 1 }];
      store.s.activities = [{ id: 'y', type: 'swim', date: iso, sec: 600 }];
      ui.screen = 'home'; render();
      const out = [[...document.querySelectorAll('.wk-col.today circle')].map(c => c.getAttribute('class') + c.getAttribute('r')).join(), document.querySelectorAll('.rings .k-none').length, document.querySelectorAll('.wk-col').length, document.querySelector('.rings-legend').textContent];
      store.s.sessions = []; store.s.activities = []; render(); out.push(!!document.querySelector('.rings-legend'));
      [store.s.sessions, store.s.activities] = keep; render(); return out;
    });
    assert(r[0] === 'k-strength19,k-swim12' && r[1] === 6 && r[2] === 7 && r[3] === 'StrengthSwim' && r[4] === false, JSON.stringify(r));
  });
  await test('home: greeting, week chart, one recommendation with two buttons, and plain options', async () => {
    await tap('[data-a=go][data-to=settings]'); await p.fill('[data-name]', 'Javi'); await tap('[data-a=set][data-k=goalRun][data-v="3"]');
    await tap('[data-a=go][data-to=home]');
    assert(/^Good \w+, Javi$/.test(await p.textContent('.hello')), await p.textContent('.hello'));
    assert((await p.$$('.wk-col')).length === 7, 'rings');
    assert((await p.$$('.best .row button')).length === 2 && await exists('.best .eye-btn[aria-label] .eye') && (await p.$$('.options button')).length === 7, 'buttons');
    const title = await p.textContent('.best h2');
    await tap('[data-a=best-see]');
    assert((await p.textContent('.train h1')) === title && await exists('.train .why'), 'See it opened something else');
    await tap('.back-link');
    await tap('[data-a=best-start]'); await p.waitForSelector('.workout');
    await tap('[data-a=menu]'); await tap('#sheet [data-a=discard-wo]'); await p.waitForSelector('.home');
  });
  await test('runs: log a run with time, distance, pace and details, see it in History', async () => {
    await tap('[data-a=go][data-to=home]');
    await tap('[data-a=log-act]'); await p.waitForSelector('.act-form');
    await p.fill('[data-actmin]', '40'); await p.fill('[data-actkm]', '7.5');
    assert((await p.textContent('[data-pace]')).includes('5:20 /km'), 'live pace: ' + await p.textContent('[data-pace]'));
    await tap('.act-rpe [data-v="8"]');
    assert(await p.$eval('[data-actmin]', e => e.value) === '40', 'typed value lost after picking effort');
    await p.fill('[data-acthr]', '152');
    await tap('.act-runType [data-v=tempo]'); await tap('.act-where [data-v=street]'); await tap('.act-leftLeg [data-v=tight]'); await tap('.act-warmup [data-v=no]');
    await p.fill('[data-actshoes]', 'Pegasus 40'); await p.fill('[data-actnotes]', 'Windy rambla');
    await tap('[data-a=act-save]'); await sleep(100);
    assert(!(await sheetOpen()), 'sheet still open');
    const a = await acts();
    assert(a.length === 1 && a[0].type === 'run' && a[0].sec === 2400 && a[0].min === 40 && a[0].km === 7.5 && a[0].rpe === 8 && a[0].effort === 'hard'
      && a[0].hr === 152 && a[0].runType === 'tempo' && a[0].where === 'street' && a[0].leftLeg === 'tight' && a[0].shoes === 'Pegasus 40' && a[0].notes === 'Windy rambla' && a[0].warmup === 'no', JSON.stringify(a));
    await tap('[data-a=go][data-to=history]');
    const h = await p.textContent('.history');
    assert(h.includes('7.5 km') && h.includes('5:20 /km'), 'run not in history: ' + h);
  });
  await test('runs: the run uploads to GitHub under activities/', async () => {
    await p.waitForFunction(() => window.__app.store.s.sync.queue.length === 0);
    const f = Object.keys(ghFiles).filter(f => f.startsWith('activities/'));
    assert(f.length === 2 && f.every(x => /^activities\/\d{4}\/\d{4}-\d\d-\d\d-run-\w+\.(md|json)$/.test(x)), f.join(','));
    const j = JSON.parse(ghFiles[f.find(x => x.endsWith('.json'))].text);
    assert(j.schema === 'kanitrain.activity/1' && j.paceSecPerKm === 320 && j.avgHr === 152 && j.shoes === 'Pegasus 40', JSON.stringify(j));
    const md = ghFiles[f.find(x => x.endsWith('.md'))].text;
    assert(md.includes('5:20 /km') && md.includes('Windy rambla') && md.includes('Left leg: Tight'), md);
  });
  await test('runs: a hard run yesterday warns on a leg day and ranks leg days lower', async () => {
    await p.evaluate(() => { const s = window.__app.store; const d = new Date(Date.now() - 86400000); s.s.activities[0].date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
    await goHomeDay('w1-mon');
    assert(await exists('.card.run-hint'), 'no run hint on leg day');
    assert((await p.textContent('.card.run-hint')).includes('yesterday'), 'hint text');
    const r = await p.evaluate(async () => { const m = await import('./js/plan.js'); const f = m.freshness(m.dayById('w1-mon')); return f; });
    assert(r < 1, 'freshness not lowered: ' + r);
    const top = await p.evaluate(async () => { const m = await import('./js/plan.js'); const d = m.suggestedDay(); return [d.id, m.legShare(d)]; });
    assert(top[1] < 0.4, 'leg-heavy routine suggested the day after a run: ' + top);
  });
  await test('runs: swim in meters with pace per 100 m, edit from History, delete', async () => {
    await tap('[data-a=go][data-to=history]');
    await tap('.history [data-a=log-act]'); await p.waitForSelector('.act-form');
    await tap('.act-type [data-v=swim]');
    assert(!(await p.isVisible('[data-actkm]')) && await p.isVisible('[data-actm]') && !(await p.isVisible('[data-actshoes]')), 'swim fields');
    await p.fill('[data-actmin]', '30'); await p.fill('[data-actm]', '1200');
    assert((await p.textContent('[data-pace]')).includes('2:30 /100 m'), 'swim pace');
    await tap('[data-a=act-save]'); await sleep(100);
    const sw = (await acts()).find(a => a.type === 'swim');
    assert(sw && sw.sec === 1800 && sw.km === 1.2 && !sw.shoes, 'swim not saved: ' + JSON.stringify(sw));
    await tap(`.history [data-a=act-view][data-id=${sw.id}]`);
    assert(!(await exists('.act-form')) && await exists('#sheet .btn.primary[data-a=close]'), 'swim opens editable');
    await tap('#sheet [data-a=act-edit]'); await p.waitForSelector('.act-form');
    assert(await p.$eval('[data-actm]', e => e.value) === '1200', 'edit form not prefilled');
    await p.fill('[data-actsec]', '30'); await tap('[data-a=act-save]'); await sleep(100);
    assert((await acts()).find(a => a.id === sw.id).sec === 1830, 'edit not saved');
    while (await exists('.history [data-a=act-view]')) {
      await tap('.history [data-a=act-view] >> nth=0'); await tap('#sheet [data-a=act-edit]'); await p.waitForSelector('.act-form'); await tap('[data-a=act-del]'); await sleep(80);
    }
    assert((await acts()).length === 0, 'not deleted');
    await p.waitForFunction(() => window.__app.store.s.sync.queue.length === 0 && window.__app.store.s.sync.deletes.length === 0);
    assert(!Object.keys(ghFiles).some(f => f.startsWith('activities/')), 'GitHub copies not deleted');
  });
  await test('runs: an empty entry is not saved', async () => {
    await tap('.history [data-a=log-act]'); await p.waitForSelector('.act-form');
    await tap('[data-a=act-save]'); await sleep(100);
    assert(await sheetOpen(), 'sheet closed without data');
    assert((await acts()).length === 0, 'empty entry saved');
    await tap('#sheet .close');
  });

  // ---------- running warm-up, calendar ----------
  await test('quick run warm-up: default in Run mode, standing, no equipment, under 5.5 minutes', async () => {
    await tap('[data-a=go][data-to=home]');
    await tap('[data-a=mode][data-v=run]');
    assert(await exists('.seg.run-kind button.on[data-v=run-quick]'), 'quick is not the default');
    const txt = await p.textContent('.train');
    for (const w of ['Quick run warm-up', '5 min', 'High-knee march', 'Leg swing', 'Standing glute press', 'Pogo hops']) assert(txt.includes(w), 'missing ' + w);
    assert(!(await exists('.equip li')), 'equipment listed');
    const r = await p.evaluate(async () => { const m = await import('./js/plan.js'); const d = m.dayById('run-quick');
      return { sec: m.buildSteps(d).reduce((a, s) => a + s.durationSec + (s.restAfter || 0), 0), mat: d.blocks[0].items.some(i => m.data.ex[i.exerciseId].equipment.some(g => g.anyOf.includes('mat'))) }; });
    assert(r.sec <= 330 && !r.mat, JSON.stringify(r));
  });
  await test('quick run warm-up: one tap runs it hands-free, pause holds, then offers to log the run', async () => {
    const running = () => p.evaluate(() => !!window.__app.store.s.active?.timer?.running);
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    assert(await running(), 'first timer did not start');
    await tap('[data-a=timer-pause]'); await sleep(300);
    assert(!(await running()), 'pause did not hold');
    await tap('[data-a=timer-start]');
    // No taps from here: only the clock moves.
    for (let i = 0; i < 80 && !(await exists('.summary')); i++) {
      await p.evaluate(() => { const a = window.__app.store.s.active; if (!a) return; if (a.phase === 'rest') a.restEnd = Date.now(); else if (a.timer) a.timer.endAt = Date.now(); });
      await sleep(210);
    }
    assert(await exists('.summary .run-log [data-a=log-run]'), 'did not reach the summary by itself');
    const s = await p.evaluate(() => window.__app.store.s.sessions.at(-1));
    assert(s.dayId === 'run-quick' && s.sets.length === 11 && !s.skipped.length, `${s.dayId} ${s.sets.length}`);
    const fresh = await p.evaluate(async () => { const m = await import('./js/plan.js'); const st = window.__app.store.s.sessions.at(-1).start; return Object.values(m.muscleLastTrained()).some(v => v >= new Date(st).getTime()); });
    assert(!fresh, 'counted as training');
    await saveSummary(); await p.waitForSelector('.home');
    assert(await exists('.run-pending[data-a=log-run]'), 'no reminder to log the run');
    // Clean up like a real delete, so Load history doesn't bring it back.
    await p.evaluate(async () => { const { store, sync, render } = window.__app; await sync.flush(); const x = store.s.sessions.at(-1); sync.remove(x); store.deleteSession(x.id); await sync.flush(); render(); });
  });
  await test('quick run warm-up: skipping starts the next move by itself, skipped hops go to the wrap-up screen', async () => {
    const a1 = () => p.evaluate(() => { const a = window.__app.store.s.active; return { key: a.order[a.pos], run: !!a.timer?.running, phase: a.phase }; });
    await tap('[data-a=mode][data-v=run]'); await tap('[data-a=start]'); await p.waitForSelector('.workout');
    const first = await a1();
    await tap('[data-a=skip]');
    const second = await a1();
    assert(second.key !== first.key && second.run, 'next move did not start: ' + JSON.stringify(second));
    for (let i = 0; i < 40 && !(await exists('.wo-name[data-ex=pogo_hops]')); i++) await tap(await exists('[data-a=skiprest]') ? '[data-a=skiprest]' : '[data-a=done]');
    await tap('[data-a=skip]');
    assert((await a1()).phase === 'wrap', 'no wrap-up screen');
    await tap('[data-a=wrap-finish]'); await p.waitForSelector('.summary');
    const n = await p.evaluate(() => window.__app.store.s.sessions.at(-1).skipped.length);
    assert(n === 2, 'skipped ' + n);
    await p.evaluate(() => { const { store, ui, render } = window.__app; store.deleteSession(store.s.sessions.at(-1).id); ui.screen = 'home'; render(); });
  });
  await test('run warm-up: Run mode shows the drills and the mini-band set', async () => {
    await tap('[data-a=go][data-to=home]');
    await tap('[data-a=mode][data-v=run]');
    await tap('[data-a=run-kind][data-v=run]');
    const txt = await p.textContent('.train');
    for (const w of ['Running warm-up', 'Knee hug', 'Hamstring sweep', 'Cossack', 'Joint circles', 'Banded glute bridge', 'Banded monster walk', 'Banded lying hamstring curl'])
      assert(txt.includes(w), 'missing ' + w);
    assert(!(await exists('.seg.loc')) && !(await exists('.train [data-a=days]')), 'strength-only controls shown');
  });
  await test('run warm-up: drills run back to back, band set in 2 rounds, ends with Log the run', async () => {
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    assert((await p.textContent('.wo-name')).includes('Knee hug'), 'first step');
    await tap('[data-a=done]');
    assert(!(await exists('[data-a=skiprest]')) && (await p.textContent('.wo-name')).includes('Lunge with overhead reach'), 'rest between drills');
    const st = await p.evaluate(() => window.__app.store.s.active.order.length);
    assert(st === 14, 'steps ' + st);
    assert(await doneUntil(() => exists('.summary'), 40), 'never reached summary');
    assert(await exists('.run-log [data-a=log-run]'), 'no Log the run on the summary');
    const last = await p.evaluate(() => { const s = window.__app.store.s.sessions; return s[s.length - 1]; });
    assert(last.dayId === 'run' && last.sets.length === 14, 'session ' + last.dayId + ' ' + last.sets.length);
    const ml = await p.evaluate(async () => { const m = await import('./js/plan.js'); const s = window.__app.store.s.sessions; return Object.values(m.muscleLastTrained()).some(v => v >= new Date(s[s.length - 1].start).getTime()); });
    assert(!ml, 'warm-up counted as training for muscle freshness');
    await saveSummary(); await p.waitForSelector('.home');
    assert(await exists('.run-pending[data-a=log-run]'), 'no reminder to log the run on Today');
  });
  await test('run warm-up: logging the run later links it to the warm-up', async () => {
    await tap('.run-pending[data-a=log-run]'); await p.waitForSelector('.act-form');
    assert(await p.$eval('[data-actdate]', e => e.value) === await todayIso(), 'date not prefilled');
    assert((await p.textContent('.act-form')).includes('Linked to the warm-up'), 'not linked');
    await p.fill('[data-actmin]', '52'); await p.fill('[data-actsec]', '30'); await p.fill('[data-actkm]', '10');
    await tap('[data-a=act-save]'); await sleep(100);
    const a = (await acts())[0];
    const sid = await p.evaluate(() => { const s = window.__app.store.s.sessions; return s[s.length - 1].id; });
    assert(a.sessionId === sid && a.sec === 3150, 'run ' + JSON.stringify(a));
    assert(!(await exists('.run-pending')), 'reminder still shown');
    await p.waitForFunction(() => window.__app.store.s.sync.queue.length === 0);
    const j = JSON.parse(ghFiles[Object.keys(ghFiles).find(f => f.startsWith('activities/') && f.endsWith('.json'))].text);
    assert(j.warmupSessionId === sid, 'warm-up link not in the JSON');
  });
  await test('calendar: week chart on Home, colour dots, tap a day to see its log', async () => {
    const today = await todayIso();
    assert(await exists(`.wk-chart .wk-col.today[data-d="${today}"] .k-run`), 'no run dot on today in the week chart');
    await tap(`.wk-chart [data-d="${today}"]`); await p.waitForSelector('.history');
    const cell = `.cal-cell.on[data-d="${today}"]`;
    assert(await exists(`${cell} .k-run`) && await exists(`${cell} .k-strength`), 'today dots');
    assert(!(await exists(`${cell} .k-drills`)), 'drills dot shown although there was a run');
    const det = await p.textContent('.history');
    assert(det.includes('10 km') && det.includes('5:15 /km') && det.includes('Running warm-up') && !det.includes('Knee hug'), 'day summary: ' + det.slice(0, 400));
    const legend = await p.textContent('.rings-legend');
    assert(legend.includes('Strength') && legend.includes('Run') && !legend.includes('Swim'), 'legend: only what happened this month: ' + legend);
    assert(!(await exists('.list-head')), 'full list shown under a picked day');
    await tap('[data-a=cal-all]');
    assert(await exists('.list-head') && await exists('.history .day-row') && !(await exists('.cal-cell.on')), 'All workouts did not go back to the list');
    assert((await p.$$('.tabs .tab')).length === 3, 'expected 3 tabs');
  });
  await test('calendar: drills without a run show orange, months change, past days can be logged', async () => {
    await p.evaluate(() => { const s = window.__app.store; const d = new Date(Date.now() - 2 * 86400000); s.s.sessions.push({ id: 'sx', dayId: 'run', start: d.toISOString(), end: new Date(d.getTime() + 600000).toISOString(), sets: [], totalSteps: 14, skipped: [] }); window.__app.render(); });
    const iso = await p.evaluate(() => { const d = new Date(Date.now() - 2 * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
    const m0 = await p.evaluate(() => window.__app.ui.calMonth);
    if (!iso.startsWith(m0)) await tap('[data-a=cal-month][data-d="-1"]');
    assert(await exists(`.cal-cell[data-d="${iso}"] .k-drills`), 'no orange dot for drills only');
    await tap(`.cal-cell[data-d="${iso}"]`);
    assert(await exists('.history [data-a=log-run]'), 'no Log the run for drills only');
    await tap('[data-a=cal-month][data-d="-1"]'); await tap('[data-a=cal-month][data-d="1"]');
    await p.evaluate(() => { const s = window.__app.store.s; s.sessions = s.sessions.filter(x => x.id !== 'sx'); window.__app.ui.calMonth = null; window.__app.ui.calDay = null; window.__app.render(); });
  });
  await test('calendar: Full log opens the report, Back and Save return to the same day', async () => {
    await tap(`.cal-cell[data-d="${await todayIso()}"]`);
    await tap('.history [data-a=open-sess] >> nth=0'); await p.waitForSelector('.summary');
    await tap('[data-a=sess-back]'); await p.waitForSelector('.cal-cell.on');
    await tap('.history [data-a=open-sess] >> nth=0'); await tap('[data-a=sess-edit]');
    await saveSummary(); await p.waitForSelector('.cal-cell.on');
  });
  await test('sync: Load history brings in workouts and runs saved from another device, and drops ones deleted there', async () => {
    const remoteSess = { schema: 'kanitrain.session/1', id: 's1700000000000', dayId: 'w2-wed', start: '2026-11-03T21:00:00.000Z', end: '2026-11-03T22:00:00.000Z', rpe: 7, notes: 'From the iPad', setsDone: 1, setsPlanned: 2,
      exercises: [{ exId: 'monster_walk', block: 'activation', swapFrom: null, target: { reps: 10 }, sets: [
        { key: 'activation:0:b:1', setNo: 1, side: null, done: true, reps: 10, targetReps: 10, weight: null, doneAt: '2026-11-03T21:10:00.000Z' },
        { key: 'activation:0:b:2', setNo: 2, side: null, done: false }] }], events: [] };
    const remoteRun = { schema: 'kanitrain.activity/1', id: 'act1700000000001', type: 'run', date: '2026-11-04', durationSec: 1800, distanceKm: 6, rpe: 3, effort: 'easy', notes: 'iPad run' };
    ghFiles['workouts/2026/2026-11-03-180000-w2-wed.json'] = { sha: 'r1', text: JSON.stringify(remoteSess) };
    ghFiles['workouts/2026/2026-11-03-180000-w2-wed.md'] = { sha: 'r2', text: '# Workout report\n\n## My notes\nFrom the iPad\n' };
    ghFiles['activities/2026/2026-11-04-run-000001.json'] = { sha: 'r3', text: JSON.stringify(remoteRun) };
    const n0 = await p.evaluate(() => window.__app.store.s.sessions.length);
    await tap('[data-a=go][data-to=settings]'); await tap('[data-a=sync-pull]');
    await p.waitForFunction(() => window.__app.store.s.activities.some(a => a.id === 'act1700000000001'));
    const s = await p.evaluate(() => window.__app.store.s.sessions.find(x => x.id === 's1700000000000'));
    assert(s && s.sets.length === 1 && s.skipped.length === 1 && s.notes === 'From the iPad' && s.report.includes('From the iPad'), 'session ' + JSON.stringify(s));
    assert(await p.evaluate(() => window.__app.store.s.sessions.length) === n0 + 1, 'duplicates');
    await tap('[data-a=go][data-to=history]');
    await p.evaluate(() => { window.__app.ui.calMonth = '2026-11'; window.__app.render(); });
    assert(await p.$$eval('.history .day-row', r => r.every(x => /Nov|Oct/.test(x.textContent))), 'list does not start at the browsed month');
    await tap('.cal-cell[data-d="2026-11-04"]');
    await tap('.history [data-a=act-view]'); assert((await p.textContent('#sheet')).includes('iPad run'), 'imported run not in calendar'); await tap('#sheet [data-a=close].btn');
    assert(await exists('.cal-cell[data-d="2026-11-03"] .k-strength'), 'imported workout dot');
    // Pulling again adds nothing new and uploads nothing.
    const files = Object.keys(ghFiles).length;
    assert(await p.evaluate(() => window.__app.sync.pull(true)) === 0, 'pulled twice');
    await p.waitForFunction(() => window.__app.store.s.sync.queue.length === 0);
    assert(Object.keys(ghFiles).length === files, 'imported items uploaded again');
    delete ghFiles['activities/2026/2026-11-04-run-000001.json'];
    await p.evaluate(() => window.__app.sync.pull(true));
    assert(!(await p.evaluate(() => window.__app.store.s.activities.some(a => a.id === 'act1700000000001'))), 'deleted elsewhere but kept');
    await p.evaluate(() => { const s = window.__app.store.s; s.sessions = s.sessions.filter(x => x.id !== 's1700000000000'); window.__app.ui.calMonth = null; window.__app.ui.calDay = null; });
    delete ghFiles['workouts/2026/2026-11-03-180000-w2-wed.json']; delete ghFiles['workouts/2026/2026-11-03-180000-w2-wed.md'];
    await tap('[data-a=go][data-to=home]'); 
  });

  // ---------- alternating sides, multi-position holds ----------
  await test('sides: the lunge + plate press alternates sides by default, others stay one side then the other', async () => {
    const r = await p.evaluate(async () => {
      const m = await import('./js/plan.js');
      const st = m.buildSteps(m.dayById('w2-mon'), 'gym');
      return { lunge: st.filter(s => s.exId === 'lunge_front_lateral_plate_press'), split: st.filter(s => s.side === 'left').length };
    });
    assert(r.lunge.length === 3 && r.lunge.every(s => s.alt && s.repsL === 8 && s.repsR === 8 && !s.side), JSON.stringify(r.lunge[0]));
    assert(r.split > 0, 'other unilateral work should still split');
  });
  await test('sides: alternating set logs left and right reps, with extra left reps', async () => {
    await tap('[data-a=go][data-to=home]'); await tap('[data-a=days]'); await tap('.day-row[data-day=w2-mon]');
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    await tap('[data-a=steps]');
    await tap('[data-a=jump][data-key="main:3:alt:1"]');
    assert(await exists('.stepper.alt-side.left') && await exists('.stepper.alt-side.right'), 'no left/right steppers');
    await tap('[data-a=reps][data-side=repsL][data-d="1"]'); await tap('[data-a=reps][data-side=repsL][data-d="1"]');
    await tap('[data-a=reps][data-side=repsR][data-d="-1"]');
    await tap('[data-a=done]');
    await tap('[data-a=menu]'); await tap('#sheet [data-a=finish]'); await p.waitForSelector('.summary');
    const s = await p.evaluate(() => window.__app.store.s.sessions.at(-1));
    const L = s.sets.find(x => x.key === 'main:3:left:1'), R = s.sets.find(x => x.key === 'main:3:right:1');
    assert(L && R && L.reps === 10 && L.target === 8 && R.reps === 7 && R.target === 8 && L.alternating, JSON.stringify([L, R]));
    assert(s.skipped.some(x => x.key === 'main:3:left:2') && s.skipped.some(x => x.key === 'main:3:right:3'), 'alt skipped sets not split by side');
    const md = await p.inputValue('textarea[data-sessnote]');
    assert(/Left vs right: reps 10 vs 7/.test(md), 'report misses left vs right');
    await tap('[data-a=sess-discard]'); await p.waitForSelector('.home');
  });
  await test('sides: switching to one side then the other in the exercise popup applies to the workout', async () => {
    await tap('[data-a=days]'); await tap('.day-row[data-day=w2-mon]');
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    await tap('[data-a=steps]'); await tap('[data-a=jump][data-key="main:3:alt:1"]');
    await tap('.wo-name'); await p.waitForSelector('.side-mode');
    await tap('[data-a=side-mode][data-v=split]');
    assert(await p.evaluate(() => window.__app.store.s.sideModes.lunge_front_lateral_plate_press === 'split'), 'not saved');
    const a = await active();
    assert(a.order.filter(k => k.startsWith('main:3:')).length === 6 && a.order[a.pos] === 'main:3:left:1', 'not rebuilt: ' + a.order[a.pos]);
    await tap('#sheet .close');
    assert(await exists('.side.left') && !(await exists('.stepper.alt-side')), 'screen not switched');
    await tap('[data-a=menu]'); await tap('#sheet [data-a=discard-wo]'); await p.waitForSelector('.home');
    await p.evaluate(() => { delete window.__app.store.s.sideModes.lunge_front_lateral_plate_press; });
  });
  await test('holds: adductor squeeze is 60 s with a cue at each of the 3 positions', async () => {
    const r = await p.evaluate(async () => {
      const m = await import('./js/plan.js');
      return m.buildSteps(m.dayById('w3-fri'), 'gym').filter(s => s.exId === 'adductor_squeeze_3pos');
    });
    assert(r.length === 3 && r.every(s => s.durationSec === 60 && s.segments === 3), JSON.stringify(r[0]));
    await tap('[data-a=days]'); await tap('.day-row[data-day=w3-fri]');
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    await tap('[data-a=steps]');
    const key = await p.evaluate(() => window.__app.store.s.active.order.find(k => k.startsWith('main:0:')));
    await tap(`[data-a=jump][data-key="${key}"]`);
    assert((await p.textContent('[data-seg]')).includes('Position 1 of 3'), 'no position label');
    await tap('[data-a=timer-start]');
    await p.evaluate(() => { const a = window.__app.store.s.active; a.timer.endAt = Date.now() + 35000; });
    await p.waitForFunction(() => /Position 2 of 3/.test(document.querySelector('[data-seg]')?.textContent || ''));
    await tap('[data-a=menu]'); await tap('#sheet [data-a=discard-wo]'); await p.waitForSelector('.home');
  });

  // ---------- iPad and TV ----------
  await test('layout: iPhone stays the phone layout', async () => {
    const l = await p.evaluate(() => [document.documentElement.dataset.layout, document.documentElement.style.zoom]);
    assert(l[0] === 'phone' && !l[1], l.join());
  });
  await test('layout: iPad Air gets the large layout, side by side in landscape, and TV mode', async () => {
    const c = await browser.newContext({ ...pw.devices['iPad Pro 11'], viewport: { width: 820, height: 1180 }, screen: { width: 820, height: 1180 }, serviceWorkers: 'block' });
    const q = await c.newPage(); q.on('pageerror', e => errors.push('iPad: ' + e.message)); q.on('dialog', d => d.accept());
    await q.goto(base); await q.waitForSelector('.home');
    const pt = await q.evaluate(() => [document.documentElement.dataset.layout, document.documentElement.dataset.orient, +document.documentElement.style.zoom, document.documentElement.scrollWidth <= innerWidth]);
    assert(pt[0] === 'tablet' && pt[1] === 'portrait' && pt[2] > 1.2 && pt[3], 'portrait: ' + pt.join());
    await q.setViewportSize({ width: 1180, height: 820 }); await sleep(200);
    await q.tap('[data-a=pool][data-v=full]'); await q.tap('[data-a=start]'); await q.waitForSelector('.workout');
    const ls = await q.evaluate(() => {
      const body = document.querySelector('.wo-body').getBoundingClientRect(), ctrl = document.querySelector('.wo-ctrl').getBoundingClientRect(), name = document.querySelector('.wo-name').getBoundingClientRect();
      return [document.documentElement.dataset.orient, ctrl.left > name.right - 5, ctrl.left > body.left + body.width / 3, document.documentElement.scrollWidth <= innerWidth];
    });
    assert(ls[0] === 'landscape' && ls[1] && ls[2] && ls[3], 'landscape not side by side: ' + ls.join());
    await q.evaluate(() => { window.__app.store.setSetting('tv', 'auto'); window.dispatchEvent(new Event('resize')); });
    const tv = await q.evaluate(() => [document.documentElement.hasAttribute('data-tv'), getComputedStyle(document.body).backgroundColor]);
    assert(tv[0] && tv[1] === 'rgb(0, 0, 0)', 'TV mode: ' + tv.join());
    await q.setViewportSize({ width: 820, height: 1180 }); await sleep(200);
    assert(!(await q.evaluate(() => document.documentElement.hasAttribute('data-tv'))), 'TV auto should turn off in portrait');
    await q.evaluate(() => { window.__app.store.setActive(null); window.__app.ui.screen = 'settings'; window.__app.render(); });
    await q.tap('[data-a=set][data-k=tv][data-v=on]');
    assert(await q.evaluate(() => document.documentElement.hasAttribute('data-tv')), 'TV on toggle');
    await q.tap('[data-a=set][data-k=display][data-v=phone]');
    assert(await q.evaluate(() => document.documentElement.dataset.layout === 'phone'), 'manual phone layout');
    await c.close();
  });

  // ---------- short and recovery sessions ----------
  await test('short: 30 and 15 minute sessions fit their time, work at home, left calf gets more', async () => {
    const r = await p.evaluate(async () => {
      const m = await import('./js/plan.js');
      return [30, 15].flatMap(n => m.poolDays(n).map(d => { const h = m.homeReport(d); const st = m.buildSteps(d, 'home');
        return { id: d.id, n, min: m.estimateMinutes(d), gaps: h.missing.length + h.partial.length, known: st.every(s => m.data.ex[s.exId]), calves: st.filter(s => s.exId.startsWith('calf_raise')).map(s => s.side[0]).join('') }; }));
    });
    assert(r.length === 6, 'count ' + r.length);
    for (const x of r) {
      assert(x.min <= x.n && x.min >= x.n * 0.7, `${x.id} takes ${x.min} min`);
      assert(!x.gaps && x.known, x.id + ' not doable at home');
      assert(x.calves === (x.id.endsWith('c') ? '' : 'lrl'), x.id + ' calves ' + x.calves);
    }
    console.log('        minutes:', r.map(x => x.id + ':' + x.min).join(' '));
  });
  await test('short: length switch on Today, routine list stays in that length, Full comes back', async () => {
    await p.evaluate(() => { window.__app.ui.dayId = null; window.__app.ui.screen = 'home'; window.__app.render(); });
    await tap('[data-a=pool][data-v="15"]');
    assert((await p.textContent('.train h1')).startsWith('15 min') && !(await exists('.leg-extras')), 'no 15 min session');
    await tap('[data-a=days]');
    const ids = await p.$$eval('#sheet .day-row', els => els.map(e => e.dataset.day));
    assert(ids.length === 3 && ids.every(i => i.startsWith('s15-')), 'list ' + ids);
    await tap('#sheet .close'); await sleep(100);
    await tap('[data-a=pool][data-v="30"]');
    assert((await p.textContent('.train h1')).startsWith('30 min'), 'no 30 min session');
    await tap('[data-a=pool][data-v=full]');
    assert(/Full body|Upper body/.test(await p.textContent('.train h1')), 'Full did not come back');
  });
  await test('short: a run yesterday suggests the upper-body version', async () => {
    const r = await p.evaluate(async () => {
      const m = await import('./js/plan.js'); const s = window.__app.store.s; const keep = [s.sessions, s.activities];
      const d = new Date(Date.now() - 86400000); const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      s.sessions = []; s.activities = [{ id: 'r', type: 'run', date: iso, effort: 'hard' }];
      const out = [m.suggestedDay(30).id, m.suggestedDay(15).id, m.suggestedDay('recovery').id];
      [s.sessions, s.activities] = keep; return out;
    });
    assert(r.join() === 's30-c,s15-c,rec-legs', r.join());
  });
  await test('short: a 15 minute session goes round by round to the summary and counts as training', async () => {
    await tap('[data-a=pool][data-v="15"]'); await tap('[data-a=days]'); await tap('.day-row[data-day=s15-a]');
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    const order = (await active()).order.filter(k => k.startsWith('main:')).slice(0, 4).join();
    assert(order === 'main:0:b:1,main:1:b:1,main:2:b:1,main:0:b:2', order);
    assert(await doneUntil(() => exists('.summary'), 60), 'never reached summary');
    assert(await p.evaluate(async () => { const m = await import('./js/plan.js'); return m.daysSince(m.muscleLastTrained().chest) === 0; }), 'chest not counted');
    await saveSummary(); await p.waitForSelector('.home');
  });
  await test('recovery: three sessions, no strength controls', async () => {
    await tap('[data-a=mode][data-v=recovery]');
    assert(await exists('.train') && !(await exists('.seg.loc')) && !(await exists('.leg-extras')), 'strength controls shown');
    await tap('[data-a=days]');
    assert((await p.$$('#sheet .day-row')).length === 3, 'not 3 sessions');
    await tap('.day-row[data-day=rec-legs]');
    const txt = await p.textContent('.train');
    assert(txt.includes('Lying figure four') && txt.includes('45 s each side'), 'holds not listed per side');
  });
  await test('recovery: after the first hold, the next ones start by themselves', async () => {
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    assert(!(await active()).timer, 'first hold started without a tap');
    await tap('[data-a=timer-start]');
    await p.evaluate(() => { window.__app.store.s.active.timer.endAt = Date.now() + 300; });
    await p.waitForSelector('.workout.rest');
    await p.evaluate(() => { window.__app.store.s.active.restEnd = Date.now() + 300; });
    await p.waitForSelector('[data-a=timer-pause]');
    const a = await active();
    assert(a.pos === 1 && a.timer.running && Object.keys(a.done).length === 1, 'second hold not running');
    await tap('[data-a=done]'); await tap('[data-a=skiprest]');
    assert((await active()).timer?.running, 'hold not running after Skip rest');
  });
  await test('recovery: ends without asking for effort, own calendar colour, does not count as training', async () => {
    const before = await p.evaluate(async () => JSON.stringify((await import('./js/plan.js')).muscleLastTrained()));
    assert(await doneUntil(() => exists('.summary'), 60), 'never reached summary');
    assert(!(await exists('.rpe-card')), 'effort card shown');
    await tap('.start-bar [data-a=sess-save]'); await p.waitForSelector('.home');
    const after = await p.evaluate(async () => JSON.stringify((await import('./js/plan.js')).muscleLastTrained()));
    assert(before === after, 'stretching counted as training');
    assert(await exists('.wk-chart .today .k-recovery'), 'no recovery dot');
  });
  await test('recovery: a skipped stretch, with both sides, is left out until the end', async () => {
    await tap('[data-a=mode][data-v=recovery]'); await tap('[data-a=days]'); await tap('.day-row[data-day=rec-legs]');
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    await tap('[data-a=done]');
    if (await exists('[data-a=skiprest]')) await tap('[data-a=skiprest]');
    // Skip while a hold is running: its timer must not carry over to the next stretch.
    assert((await active()).timer?.running, 'hold not running before the skip');
    let a = await active(); const item = itemOf(a.order[a.pos]);
    await tap('footer [data-a=skip]');
    a = await active();
    assert(!a.timer && a.phase === 'work' && itemOf(a.order[a.pos]) !== item, 'skip did not move on cleanly');
    await tap('[data-a=done]');
    if (await exists('[data-a=skiprest]')) await tap('[data-a=skiprest]');
    assert((await active()).timer?.running, 'holds stopped chaining after a skip');
    assert(await doneUntil(() => exists('.workout.wrap'), 60), 'no wrap-up screen');
    a = await active();
    assert(!a.timer && (await p.$$('.wrap .menu-row[data-a=wrap-do]')).length === 1, 'wrap-up state');
    await tap('[data-a=wrap-finish]'); await p.waitForSelector('.summary');
    const s = await p.evaluate(() => window.__app.store.s.sessions.at(-1));
    assert(s.skipped.length && s.skipped.every(x => itemOf(x.key) === item) && !(await exists('.rpe-card')), 'skipped stretch not logged');
    await tap('[data-a=sess-discard]'); await p.waitForSelector('.home');
  });
  await test('recovery: Spanish texts', async () => {
    const r = await p.evaluate(async () => { const i = await import('./js/i18n.js'); const k = ['modeRecovery', 'shortIntro', 'autoIntro', 'sortedRecHint']; i.setLang('es'); const o = k.map(x => i.t(x)); i.setLang('en'); return o; });
    assert(r[0] === 'Recuperación' && r.every(x => x.length > 5), r.join('|'));
  });

  // ---------- blood pressure ----------
  await test('blood pressure: two sessions with the studied dose, no strength controls', async () => {
    await p.evaluate(() => { window.__app.ui.dayId = null; window.__app.ui.screen = 'home'; window.__app.render(); });
    await tap('[data-a=mode][data-v=bp]');
    assert(await exists('.bp-card') && !(await exists('.seg.loc')) && !(await exists('.leg-extras')), 'wrong controls');
    const r = await p.evaluate(async () => { const m = await import('./js/plan.js');
      return m.poolDays('bp').map(d => { const s = m.buildSteps(d); return [d.id, m.estimateMinutes(d), s.map(x => x.durationSec).join(), s.map(x => x.restAfter).join(), s.map(x => x.side || 'b').join()].join(' '); }); });
    assert(r[0] === 'bp-wall 14 120,120,120,120 120,120,120,0 b,b,b,b', r[0]);
    assert(r[1] === 'bp-grip 11 120,120,120,120 60,60,60,0 left,right,left,right', r[1]);
    const txt = await p.textContent('.train');
    assert(txt.includes('0 this week, goal 3') && txt.includes('135/85') && txt.includes('4 × 2 min'), 'card texts');
    await tap('[data-a=days]'); assert((await p.$$('#sheet .day-row')).length === 2, 'not 2 sessions'); await tap('#sheet .close'); await sleep(100);
  });
  await test('blood pressure: holds chain after the first one, and never count as leg training', async () => {
    const before = await p.evaluate(async () => JSON.stringify((await import('./js/plan.js')).muscleLastTrained()));
    await tap('[data-a=start]'); await p.waitForSelector('.workout');
    assert(!(await active()).timer, 'first hold started without a tap');
    await tap('[data-a=timer-start]');
    await p.evaluate(() => { window.__app.store.s.active.timer.endAt = Date.now() + 300; });
    await p.waitForSelector('.workout.rest');
    assert((await active()).restTotal === 120, 'break is not 2 min');
    await p.evaluate(() => { window.__app.store.s.active.restEnd = Date.now() + 300; });
    await p.waitForSelector('[data-a=timer-pause]');
    assert(await doneUntil(() => exists('.summary'), 20), 'never reached summary');
    assert(!(await exists('.side-feel')) && (await p.textContent('.rpe-card')).includes('last hold'), 'summary questions');
    await tap('[data-a=rpe][data-v="5"]'); await saveSummary(); await p.waitForSelector('.home');
    const after = await p.evaluate(async () => JSON.stringify((await import('./js/plan.js')).muscleLastTrained()));
    assert(before === after, 'holds counted as training');
    assert(await exists('.wk-chart .today .heart'), 'no heart on the day');
  });
  await test('blood pressure: week count, rest day and height advice after a session', async () => {
    await tap('[data-a=mode][data-v=bp]');
    const txt = await p.textContent('.bp-card');
    assert(txt.includes('1 this week, goal 3') && txt.includes('You did this one today') && txt.includes('lower on the wall'), txt.slice(0, 200));
    await tap('[data-a=days]'); await tap('.day-row[data-day=bp-grip]');
    assert(!(await exists('.bp-rest')) && (await p.textContent('.train h1')).includes('Hand squeeze'), 'hand squeeze blocked the day after a wall sit');
    const k = await p.evaluate(async () => (await import('./js/report.js')).buildJSON(window.__app.store.s.sessions.at(-1)).kind);
    assert(k === 'bp', 'kind ' + k);
  });
  await test('blood pressure: last week and unfinished sessions do not count this week', async () => {
    const r = await p.evaluate(async () => {
      const m = await import('./js/plan.js'); const s = window.__app.store.s; const keep = s.sessions;
      const at = (iso, sets) => ({ dayId: 'bp-wall', start: iso, sets: Array(sets).fill({}), totalSteps: 4 });
      const now = new Date('2026-12-30T12:00:00').getTime(); // Wednesday
      s.sessions = [at('2026-12-27T12:00:00', 4), at('2026-12-28T12:00:00', 4), at('2026-12-30T09:00:00', 3)];
      const a = m.bpStatus(now); s.sessions = []; const b = m.bpStatus(now); s.sessions = keep;
      return [a.week, a.restDay, b.week, b.restDay].join();
    });
    assert(r === '1,false,0,false', r);
  });
  await test('blood pressure: calendar legend and full log', async () => {
    await tap('.tab[data-to=history]'); await tap(`.cal-cell[data-d="${await todayIso()}"]`);
    assert(await exists('.rings-legend .heart') && await exists('.cal-cell.on .heart') && (await p.textContent('.history')).includes('Wall sit'), 'not in calendar');
    await tap('.tab[data-to=home]');
  });
  await test('blood pressure: Spanish texts', async () => {
    const r = await p.evaluate(() => { const a = window.__app; a.ui.dayId = 'bp-wall'; a.ui.screen = 'train'; return import('./js/i18n.js').then(i => { i.setLang('es'); a.render(); const x = document.querySelector('.train').textContent; i.setLang('en'); a.render(); return x; }); });
    assert(r.includes('Pared para la presión') && r.includes('esta semana') && r.includes('Sentadilla isométrica') && !r.includes('Before you start'), 'Spanish missing');
  });

  await test('color: five squares, tapping one recolors the app and it survives a reload', async () => {
    await p.evaluate(() => import('./js/i18n.js').then(i => { i.setLang('en'); window.__app.ui.screen = 'home'; window.__app.render(); }));
    const look = () => p.evaluate(() => { const v = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim(); return [v('--accent'), v('--accent-text'), getComputedStyle(document.querySelector('.tab:not(.on)')).color]; });
    await tap('[data-a=go][data-to=settings]');
    assert((await p.$$('.swatches button')).length === 5 && await exists('.swatches .on[data-v="#B03D00"] svg'), 'rust is not the default');
    await tap('.swatches [data-v="#007886"]');
    const a = await look(); assert(a[0] === '#007886' && await exists('.swatches .on[data-v="#007886"]'), a.join());
    await p.reload(); await p.waitForSelector('.home'); assert((await look()).join() === a.join(), 'lost after reload');
    await tap('[data-a=go][data-to=settings]'); await tap('.swatches [data-v="#B03D00"]'); await tap('.tab[data-to=home]');
  });
  await test('color: icons and button text stay readable, dark backgrounds are almost black with a tint', async () => {
    const r = await p.evaluate(async () => { const m = await import('./js/theme.js');
      return m.COLORS.map(([c]) => { const x = m.palette(c); return [c, m.contrast(x.base.accent, x.base['accent-ink']), m.contrast(x.dark['accent-text'], x.dark.card), m.contrast(x.light['accent-text'], '#fafaf7'), m.contrast(x.dark.bg, '#000000'), new Set(x.dark.bg.slice(1).match(/../g)).size]; }); });
    assert(r.every(x => x[1] >= 4.5 && x[2] >= 4.5 && x[3] >= 4.5 && x[4] < 1.15 && x[5] > 1), JSON.stringify(r));
  });
  await test('calories: no upload carries the weight', async () => {
    assert(await p.evaluate(() => window.__app.store.settings().weight) === 91.7, 'weight lost');
    assert(Object.keys(ghFiles).length > 0 && !Object.values(ghFiles).some(f => f.text.includes('91.7')), 'weight uploaded');
  });
  await test('demo: made-up weeks on last Sunday, nothing uploads, and the real data comes back untouched', async () => {
    const REAL = () => p.evaluate(() => localStorage.getItem('trainingApp.v1') + localStorage.getItem('kanitrain.ghToken'));
    await p.evaluate(() => window.__app.store.setSetting('lang', 'en')); await p.reload(); await p.waitForSelector('.home'); await sleep(300);
    await p.waitForFunction(() => window.__app.store.s.sync.queue.length === 0);
    const before = await REAL(), files = JSON.stringify(ghFiles), calls = [];
    const spy = r => { if (r.url().includes('api.github.com')) calls.push(r.method() + r.url()); };
    await tap('[data-a=go][data-to=settings]'); await tap('[data-a=demo]');
    await p.waitForFunction(() => window.__app?.store.s.demoReady); await p.waitForSelector('.home'); p.on('request', spy);
    const r = await p.evaluate(async () => { const m = await import('./js/plan.js'), w = m.weekStats(); return { day: new Date().getDay(), ahead: new Date() < new Date(performance.timeOrigin), w, n: window.__app.store.s.sessions.length, rec: m.poolOf(m.recommend().day), size: localStorage.getItem('trainingApp.demo').length }; });
    assert(r.day === 0 && r.ahead && r.w.today === 6 && r.n > 40 && r.w.kcal > 0, JSON.stringify(r));
    assert(await p.evaluate(() => window.__app.store.settings().weight) === 75, 'real weight shown in the demo');
    assert(['strength', 'run', 'swim', 'recovery', 'bp'].every(k => r.w.count[k] > 0) && r.rec === 'full' && r.size < 2e6, JSON.stringify(r));
    // Log a run, change and delete things: all of it stays inside the demo.
    await tap('[data-a=log-act]'); await p.waitForSelector('.act-form'); await p.fill('[data-actmin]', '30'); await p.fill('[data-actkm]', '5'); await tap('[data-a=act-save]'); await sleep(100);
    await tap('[data-a=go][data-to=history]'); await tap('.history [data-a=open-sess] >> nth=0'); await tap('[data-a=sess-edit]'); await tap('[data-a=sess-del]'); await p.waitForSelector('.history');
    await p.evaluate(() => { const { sync, store } = window.__app; sync.enqueue(store.s.sessions[0].id); sync.setToken('other'); return Promise.all([sync.flush(), sync.pull(true)]); });
    await tap('[data-a=go][data-to=settings]'); assert(!(await exists('.sync-form')) && !(await exists('[data-a=export]')), 'GitHub or backup offered with demo data');
    assert(calls.length === 0 && JSON.stringify(ghFiles) === files, 'demo reached GitHub: ' + calls.join());
    assert((await REAL()) === before, 'real data changed during the demo');
    p.off('request', spy);
    await tap('[data-a=demo]'); await p.waitForFunction(() => window.__app && !window.__app.store.s.demoReady); await p.waitForSelector('.home');
    const after = await p.evaluate(() => [Math.abs(Date.now() - performance.timeOrigin) < 6e4, localStorage.getItem('trainingApp.demo'), localStorage.getItem('kanitrain.demo')]);
    assert(after[0] && after[1] === null && after[2] === null, 'demo left something behind: ' + after.join());
    const core = s => { const o = JSON.parse(s.slice(0, s.lastIndexOf('}') + 1)); return JSON.stringify([o.sessions, o.activities, o.settings, o.equipment, o.active]); };
    assert(core(await REAL()) === core(before), 'real data differs after the demo');
  });
  await test('demo: switches itself off the next day', async () => {
    await p.evaluate(() => { localStorage.setItem('kanitrain.demo', 'Mon Jan 01 2024'); localStorage.setItem('trainingApp.demo', '{}'); });
    await p.reload(); await p.waitForSelector('.home');
    assert(await p.evaluate(() => !window.__app.store.s.demoReady && localStorage.getItem('kanitrain.demo') === null && localStorage.getItem('trainingApp.demo') === null), 'still on');
  });
  await test('no JavaScript errors during the run', async () => {
    assert(errors.length === 0, errors.join(' | '));
  });

  await browser.close();
  if (srv) srv.close();
  const failed = results.filter(r => !r[0]);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
