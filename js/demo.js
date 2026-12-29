// Demo dataset switch. While it is on, the app runs on its own made-up data (a separate storage key),
// believes today is last Sunday, and never talks to GitHub. The real data is not read, changed or uploaded.
// Import this before anything that reads the clock or the storage.
const FLAG = 'kanitrain.demo';
export const DEMO_KEY = 'trainingApp.demo';

const RealDate = Date;
const realDay = () => new RealDate().toDateString();
const flag = () => { try { return localStorage.getItem(FLAG); } catch { return null; } };

// It only lasts for the day it was switched on, so a real workout never ends up in the demo by accident.
if (flag() && flag() !== realDay()) clear();
export const DEMO = !!flag();

function clear() { try { localStorage.removeItem(FLAG); localStorage.removeItem(DEMO_KEY); } catch {} }
export function setDemo(on) {
  clear(); // every start is a fresh copy
  if (on) localStorage.setItem(FLAG, realDay());
  location.reload();
}

if (DEMO) {
  const sunday = new RealDate();
  sunday.setDate(sunday.getDate() - (sunday.getDay() || 7));
  const shift = sunday.getTime() - RealDate.now();
  const now = () => RealDate.now() + shift;
  // Same clock, other day: timers keep running normally.
  globalThis.Date = new Proxy(RealDate, {
    construct: (T, args) => (args.length ? new T(...args) : new T(now())),
    apply: T => new T(now()).toString(),
    get: (T, k) => (k === 'now' ? now : T[k]),
  });
  // Left open overnight: go back to the real data.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && flag() !== realDay()) setDemo(false); });
}
