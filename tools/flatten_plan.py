import json, copy, sys
from collections import defaultdict
D = sys.argv[1]
P = json.load(open(f'{D}/plan.json')); EX = json.load(open(f'{D}/exercises.json'))
ex = {e['id']: e for e in EX['exercises']}

def vid(yid, title, ch):
    return [{"youtubeId": yid, "startSec": 0, "source": "found", "url": f"https://www.youtube.com/watch?v={yid}",
             "title": title, "channel": ch, "verified": "2026-12-02"}]
AUTH = "Upper-body routine exercise written by Claude, pending review"
NEW = [
 {"id": "incline_push_up", "sourceName": "(upper-body routine) Flexiones inclinadas en la mesa",
  "name": {"en": "Incline push-up on a table", "es": "Flexiones inclinadas en la mesa"},
  "category": "strength", "region": "upper_push",
  "muscles": {"primary": ["chest", "triceps"], "secondary": ["front_delts", "abs"]}, "mobilityTargets": [],
  "equipment": [{"anyOf": ["box"], "optional": False}], "laterality": "bilateral",
  "instructions": {"en": ["Put your hands on the edge of a sturdy table, a bit wider than your shoulders.",
     "Walk your feet back until your body is straight from head to heels.",
     "Lower your chest to the edge, elbows at about 45 degrees from your body.",
     "Push back up until your arms are straight."],
   "es": ["Apoyá las manos en el borde de una mesa firme, un poco más abiertas que los hombros.",
     "Llevá los pies hacia atrás hasta que el cuerpo quede recto de la cabeza a los talones.",
     "Bajá el pecho hasta el borde, con los codos a unos 45 grados del cuerpo.",
     "Empujá hasta estirar los brazos."]},
  "cues": {"en": ["Body in one straight line", "Squeeze glutes and abs", "Check the table does not slide"],
           "es": ["Cuerpo en una sola línea", "Apretá glúteos y abdomen", "Verificá que la mesa no se mueva"]},
  "videos": vid("0JUrOH--Kdk", "How to do an Incline Push-Up | Proper Form & Technique", "National Academy of Sports Medicine (NASM)"),
  "review": {"confidence": "high", "flags": [], "authored": AUTH}},
 {"id": "db_pullover_floor", "sourceName": "(upper-body routine) Pullover con mancuerna en el piso",
  "name": {"en": "Dumbbell pullover on the floor", "es": "Pullover con mancuerna en el piso"},
  "category": "strength", "region": "upper_pull",
  "muscles": {"primary": ["lats", "chest"], "secondary": ["triceps", "abs"]}, "mobilityTargets": [],
  "equipment": [{"anyOf": ["dumbbells"], "optional": False}, {"anyOf": ["mat"], "optional": False}], "laterality": "bilateral",
  "instructions": {"en": ["Lie on your back, knees bent, feet flat.",
     "Hold one dumbbell with both hands above your chest, arms almost straight.",
     "Lower it slowly behind your head until it nearly touches the floor.",
     "Pull it back over your chest using your back and chest."],
   "es": ["Acostate boca arriba, rodillas flexionadas y pies apoyados.",
     "Sostené una mancuerna con las dos manos sobre el pecho, brazos casi estirados.",
     "Bajala lento por detrás de la cabeza hasta casi tocar el piso.",
     "Volvé a llevarla sobre el pecho usando la espalda y el pecho."]},
  "cues": {"en": ["Keep the lower back on the floor", "Elbows slightly bent and fixed", "Start light: 5 kg"],
           "es": ["Zona lumbar apoyada en el piso", "Codos apenas flexionados y fijos", "Empezá liviano: 5 kg"]},
  "videos": vid("qALakTR1nRI", "Dumbbell Pullover on Floor", "Onnit Academy"),
  "review": {"confidence": "high", "flags": [], "authored": AUTH}},
 {"id": "hammer_curl", "sourceName": "(upper-body routine) Curl martillo",
  "name": {"en": "Hammer curl", "es": "Curl martillo"},
  "category": "strength", "region": "upper_pull",
  "muscles": {"primary": ["biceps", "forearms"], "secondary": []}, "mobilityTargets": [],
  "equipment": [{"anyOf": ["dumbbells"], "optional": False}], "laterality": "bilateral",
  "instructions": {"en": ["Stand with a dumbbell in each hand, palms facing each other.",
     "Curl both dumbbells up, keeping the palms facing in the whole time.",
     "Lower slowly to straight arms."],
   "es": ["De pie con una mancuerna en cada mano, palmas enfrentadas.",
     "Subí las dos mancuernas manteniendo las palmas enfrentadas todo el tiempo.",
     "Bajá lento hasta estirar los brazos."]},
  "cues": {"en": ["Elbows pinned to the sides", "No swinging"], "es": ["Codos pegados al cuerpo", "Sin balanceo"]},
  "videos": vid("CFBZ4jN1CMI", "How to do a Dumbbell Hammer Curl", "National Academy of Sports Medicine (NASM)"),
  "review": {"confidence": "high", "flags": [], "authored": AUTH}},
]
for n in NEW:
    if n['id'] not in ex: EX['exercises'].append(n); ex[n['id']] = n

days = {d['id']: d for w in P['weeks'] for d in w['days']}
def block(day, bid): return copy.deepcopy(next(b for b in days[day]['blocks'] if b['id'] == bid))
MAIN = {"id": "main", "type": "straight_sets", "name": {"en": "Main block", "es": "Bloque principal"}}
def it(e, s, r=None, per=None, dur=None):
    x = {"exerciseId": e, "sets": s}
    if r: x["reps"] = r
    if dur: x["durationSec"] = dur
    if per: x["per"] = per
    return x
uc_act = block('w1-fri', 'activation')
uc_act['items'][0] = it('plank_shoulder_taps', 3, 8, 'side')
uc_act['name'] = {"en": "Activation (circuit)", "es": "Activación (intercalados)"}
UP = [
 ("up-a", {"en": "Upper body A: push", "es": "Tren superior A: empuje"}, 'w1-mon', 'w1-mon', None,
  [it('db_floor_press', 3, 10), it('db_overhead_press', 3, 10), it('incline_push_up', 3, 8), it('db_lateral_raise', 3, 12), it('plate_overhead_triceps', 3, 10)]),
 ("up-b", {"en": "Upper body B: pull", "es": "Tren superior B: tracción"}, 'w1-wed', 'w1-wed', None,
  [it('pull_up_negative', 3, 4), it('table_inverted_row', 3, 8), it('single_arm_db_row', 3, 8, 'side'), it('bent_over_db_reverse_fly_single', 3, 10, 'side'), it('db_curl_alt', 4, 8, 'arm')]),
 ("up-c", {"en": "Upper body C: mixed and core", "es": "Tren superior C: mixto y core"}, 'w1-fri', None, uc_act,
  [it('arnold_press', 3, 8), it('single_arm_db_floor_press', 3, 8, 'arm'), it('db_pullover_floor', 3, 10), it('half_kneeling_db_chop', 3, 10, 'side'), it('hammer_curl', 3, 10)]),
]
for e in [i['exerciseId'] for u in UP for i in u[5]]: assert e in ex, e

def load(r):
    L = defaultdict(float)
    for b in r['blocks']:
        if b['id'] != 'main': continue
        for i in b['items']:
            e = ex[i['exerciseId']]
            s = i['sets'] if not i.get('sides') else (i['sides']['left']['sets'] + i['sides']['right']['sets']) / 2
            for m in e['muscles']['primary']: L[m] += s
            for m in e['muscles']['secondary']: L[m] += s / 2
    return dict(sorted(L.items(), key=lambda x: -x[1]))
def equip(r):
    out = set()
    for b in r['blocks']:
        for i in b['items']:
            for g in ex[i['exerciseId']]['equipment']:
                if not g['optional'] and g['anyOf'] != ['none']: out.add('/'.join(g['anyOf']))
    return sorted(out)

R = []
n = 0
for w in P['weeks']:
    for d in w['days']:
        n += 1
        r = {"id": d['id'], "focus": "full", "name": {"en": f"Full body {n}", "es": f"Cuerpo completo {n}"},
             "source": {"week": w['week'], "weekday": d['weekday']}}
        blocks = copy.deepcopy(d['blocks'])
        if not any(b['id'] == 'mobility' for b in blocks):
            # Week 3 in the PDF had no mobility circuit; use the same weekday's circuit from week 1.
            mob = block(f"w1-{d['weekday']}", 'mobility'); mob['note'] = 'Added: the PDF left mobility out of week 3, likely by mistake.'
            blocks.insert(1, mob)
        r['blocks'] = blocks
        r['muscleLoad'] = d['muscleLoad']
        r['equipment'] = equip(r)
        R.append(r)
for rid, name, mobDay, actDay, actBlock, items in UP:
    blocks = [block(mobDay, 'warmup'), block(mobDay, 'mobility'), actBlock or block(actDay, 'activation'), {**MAIN, "items": items}]
    r = {"id": rid, "focus": "upper", "name": name, "blocks": blocks}
    r['muscleLoad'] = load(r); r['equipment'] = equip(r)
    R.append(r)

for a, b in zip(R, [d for w in P['weeks'] for d in w['days']]):
    if a['muscleLoad'] != b['muscleLoad']:
        print('load diff', a['id'], {k: (a['muscleLoad'].get(k), b['muscleLoad'].get(k)) for k in set(a['muscleLoad']) | set(b['muscleLoad']) if a['muscleLoad'].get(k) != b['muscleLoad'].get(k)})
out = {k: v for k, v in P.items() if k != 'weeks'}
out['schemaVersion'] = 2
out['conventions']['routines'] = "flat pool, no weeks; 'source' keeps the PDF week/weekday; 'focus' full or upper"
keys = list(out.keys()); i = keys.index('runWarmup')
out = {**{k: out[k] for k in keys[:i]}, 'routines': R, **{k: out[k] for k in keys[i:]}}
json.dump(out, open(f'{D}/plan.json', 'w'), ensure_ascii=False, indent=2)
json.dump(EX, open(f'{D}/exercises.json', 'w'), ensure_ascii=False, indent=1)
for r in R: print(r['id'], r['name']['en'], sum(i['sets'] for b in r['blocks'] if b['id']=='main' for i in b['items']), list(r['muscleLoad'].items())[:4])
