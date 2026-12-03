# Changes from the first log review (2026-12-03), approved by Javier:
# 1) Short left-first calf block in every Full body routine (alternating straight / bent knee).
# 2) Goblet squat default weight 10 kg (suggestedWeightKg).
# 3) Alternating curls 4 x 12 (was 4 x 8).
# 4) Two-arm bent-over dumbbell row replaces the under-table row in Upper B and is the first home swap for the cable row.
# Idempotent: run `python3 tools/log_review_tuning.py data` from the repo root.
import json, sys
D = sys.argv[1]
P = json.load(open(f'{D}/plan.json')); EX = json.load(open(f'{D}/exercises.json'))
ex = {e['id']: e for e in EX['exercises']}
TODAY = '2026-12-03'

# 4) New exercise
if 'bent_over_db_row' not in ex:
    new = {
        "id": "bent_over_db_row", "sourceName": "(log review swap) Remo inclinado con dos mancuernas",
        "name": {"en": "Bent-over dumbbell row (both arms)", "es": "Remo inclinado con dos mancuernas"},
        "category": "strength", "region": "upper_pull",
        "muscles": {"primary": ["lats", "upper_back"], "secondary": ["biceps", "rear_delts", "lower_back"]},
        "mobilityTargets": [],
        "equipment": [{"anyOf": ["dumbbells"], "optional": False}],
        "laterality": "bilateral",
        "instructions": {
            "en": ["Hold a dumbbell in each hand, soft knees, hinge at the hips until your torso is about 45 degrees.",
                   "Keep your back flat and let the arms hang.",
                   "Pull both dumbbells toward your hips, elbows close to the body, and squeeze the shoulder blades.",
                   "Lower slowly without standing up between reps."],
            "es": ["Una mancuerna en cada mano, rodillas apenas flexionadas, inclinate desde la cadera hasta unos 45 grados.",
                   "Espalda recta y brazos colgando.",
                   "Tirá las dos mancuernas hacia la cadera, codos pegados, y apretá los omóplatos.",
                   "Bajá lento sin enderezarte entre repeticiones."]},
        "cues": {"en": ["Flat back, no rounding", "Elbows toward the hips"],
                 "es": ["Espalda recta, sin redondear", "Codos hacia la cadera"]},
        "videos": [{"youtubeId": "qBWf3IMnkps", "startSec": 0, "source": "found",
                    "url": "https://www.youtube.com/watch?v=qBWf3IMnkps", "title": "Bent-Over 2-Arm Dumbbell Row",
                    "channel": "", "verified": TODAY}],
        "review": {"confidence": "high", "flags": [f"{TODAY}: video not visually vetted"],
                   "authored": "Swap for the under-table row, which Javier could not do (log 2026-12-02). Written by Claude."},
    }
    i = next(i for i, e in enumerate(EX['exercises']) if e['id'] == 'single_arm_db_row')
    EX['exercises'].insert(i + 1, new)
    ex['bent_over_db_row'] = new

alts = ex['seated_cable_row'].setdefault('alternatives', [])
if not any(a['exerciseId'] == 'bent_over_db_row' for a in alts):
    alts.insert(0, {"exerciseId": "bent_over_db_row", "fit": "good",
                    "note": {"en": "No cable. A bent-over row with both dumbbells trains the same back muscles.",
                             "es": "Sin polea. El remo inclinado con dos mancuernas trabaja los mismos músculos."}})

# 2) Default weight for the goblet squat
ex['goblet_squat_tempo']['suggestedWeightKg'] = 10

routines = {r['id']: r for r in P['routines']}
for r in P['routines']:
    for b in r['blocks']:
        for it in b['items']:
            if it['exerciseId'] == 'table_inverted_row' and r['id'] == 'up-b':
                it['exerciseId'] = 'bent_over_db_row'
                it['note'] = "Replaces the under-table row (log review 2026-12-03)"
            # 3) Curls
            if it['exerciseId'] == 'db_curl_alt' and it.get('reps') == 8:
                it['reps'] = 12
                if 'sourceText' in it:
                    it['note'] = "12 reps per arm (log review 2026-12-03; plan says 8)"

# 1) Calf block in every Full body routine
full = [r for r in P['routines'] if r.get('focus') == 'full']
for n, r in enumerate(full):
    if any(b['id'] == 'calves' for b in r['blocks']):
        continue
    exid = 'calf_raise_straight_sl' if n % 2 == 0 else 'calf_raise_bent_sl'
    r['blocks'].append({
        "id": "calves", "type": "straight_sets",
        "name": {"en": "Calves (left first)", "es": "Pantorrillas (izquierda primero)"},
        "items": [{"exerciseId": exid, "sets": 2, "reps": 12, "per": "leg",
                   "sides": {"left": {"sets": 2, "reps": 12}, "right": {"sets": 1, "reps": 12}},
                   "note": "Extra set on the weaker left calf"}],
        "note": "Added after the log review 2026-12-03: left calf work had stopped since the extras switch was off."})
    ml = r.setdefault('muscleLoad', {})
    ml['calves'] = round(ml.get('calves', 0) + 2, 1)

json.dump(P, open(f'{D}/plan.json', 'w'), ensure_ascii=False, indent=2)
json.dump(EX, open(f'{D}/exercises.json', 'w'), ensure_ascii=False, indent=1)
