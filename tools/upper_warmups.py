# Shoulder and scapula warm-ups for the upper-body routines, plus the thread the needle video fix.
# Idempotent: run `python3 tools/upper_warmups.py data` from the repo root.
import json, sys
D = sys.argv[1]
P = json.load(open(f'{D}/plan.json')); EX = json.load(open(f'{D}/exercises.json'))
ex = {e['id']: e for e in EX['exercises']}
TODAY = '2026-12-02'

def vid(yid, title, ch):
    return [{"youtubeId": yid, "startSec": 0, "source": "found", "url": f"https://www.youtube.com/watch?v={yid}",
             "title": title, "channel": ch, "verified": TODAY}]
AUTH = "Upper-body warm-up exercise written by Claude, pending review"

# 1) Thread the needle: the old video showed a hand-behind-head rotation, not thread the needle.
ex['thread_the_needle']['videos'] = vid("SkQhKf74nZk", "How to Do a Thread the Needle Stretch: A Guide from Physical Therapists", "Hinge Health")
ex['thread_the_needle']['review']['flags'] = [f for f in ex['thread_the_needle']['review']['flags'] if 'video' not in f.lower()] + [
    f"{TODAY}: video replaced, the previous one showed a different thoracic rotation drill"]

NEW = [
 {"id": "wall_slide", "sourceName": "(upper-body warm-up) Deslizamiento en la pared",
  "name": {"en": "Wall slide", "es": "Deslizamiento de brazos en la pared"},
  "category": "mobility", "region": "mobility",
  "muscles": {"primary": [], "secondary": ["upper_back", "traps"]}, "mobilityTargets": ["shoulders", "thoracic_spine"],
  "equipment": [{"anyOf": ["none"], "optional": False}], "laterality": "bilateral",
  "instructions": {"en": ["Stand facing a wall, forearms on the wall, elbows at shoulder height.",
     "Slide your arms up the wall into a Y as high as you can without arching your lower back.",
     "Lift the forearms slightly off the wall at the top, then slide back down."],
   "es": ["Parate frente a una pared con los antebrazos apoyados y los codos a la altura de los hombros.",
     "Deslizá los brazos hacia arriba en forma de Y, lo más alto que puedas sin arquear la zona lumbar.",
     "Arriba despegá un poco los antebrazos de la pared y volvé a bajar."]},
  "cues": {"en": ["Shoulder blades move up and around the ribs", "Ribs down, no low-back arch"],
           "es": ["Los omóplatos suben y rodean las costillas", "Costillas abajo, sin arquear la lumbar"]},
  "videos": vid("Eaj_NG5_hIo", "Exercises for Shoulder Pain: Wall Slides", "BESS - British Elbow & Shoulder Society"),
  "review": {"confidence": "high", "flags": [], "authored": AUTH}},
 {"id": "child_pose_side_reach", "sourceName": "(upper-body warm-up) Postura del niño con alcance lateral",
  "name": {"en": "Child's pose side reach (lats)", "es": "Postura del niño con alcance lateral (dorsales)"},
  "category": "mobility", "region": "mobility",
  "muscles": {"primary": [], "secondary": ["lats"]}, "mobilityTargets": ["shoulders", "thoracic_spine"],
  "equipment": [{"anyOf": ["mat"], "optional": False}], "laterality": "unilateral",
  "instructions": {"en": ["Kneel and sit your hips back toward your heels, arms long in front.",
     "Walk both hands to one side until you feel a stretch along the opposite side of your back.",
     "Breathe out, hold 2 seconds, come back to the middle, then go to the other side."],
   "es": ["De rodillas, llevá la cadera hacia los talones con los brazos estirados adelante.",
     "Caminá las dos manos hacia un lado hasta sentir el estiramiento en el costado contrario de la espalda.",
     "Exhalá, sostené 2 segundos, volvé al centro y andá al otro lado."]},
  "cues": {"en": ["Hips stay back on the heels", "Reach long through the fingers"],
           "es": ["La cadera se queda atrás, sobre los talones", "Estirate largo hasta la punta de los dedos"]},
  "videos": vid("iDzzctkpim8", "Child's pose with lateral reach", "Mobility Rx Info"),
  "review": {"confidence": "high", "flags": [], "authored": AUTH}},
 {"id": "band_dislocate", "sourceName": "(upper-body warm-up) Pasaje de hombros con banda",
  "name": {"en": "Band shoulder pass-through", "es": "Pasaje de hombros con banda"},
  "category": "mobility", "region": "mobility",
  "muscles": {"primary": [], "secondary": ["rear_delts", "upper_back"]}, "mobilityTargets": ["shoulders"],
  "equipment": [{"anyOf": ["resistance_band"], "optional": False}], "laterality": "bilateral",
  "instructions": {"en": ["Hold a long light band in front of your hips with a wide grip.",
     "With straight arms, lift it over your head and down behind you as far as is comfortable.",
     "Bring it back over to the front. Widen your grip if your elbows bend or it pinches."],
   "es": ["Sostené una banda larga y liviana frente a la cadera con agarre bien abierto.",
     "Con los brazos estirados, pasala por encima de la cabeza hasta atrás, hasta donde sea cómodo.",
     "Volvé adelante. Abrí más el agarre si se doblan los codos o molesta."]},
  "cues": {"en": ["Slow and controlled", "Ribs down, do not arch the back to get through"],
           "es": ["Lento y controlado", "Costillas abajo, no arquees la espalda para pasar"]},
  "videos": vid("a9rqTzZaI7s", "Band Shoulder Dislocates", "STRONG ATHLETE"),
  "review": {"confidence": "high", "flags": ["Needs a long band; at home without one the wall slide replaces it"], "authored": AUTH},
  "alternatives": [{"exerciseId": "wall_slide", "fit": "good", "note": {
     "en": "No long band. Wall slides open the shoulders overhead too, with less range behind you.",
     "es": "Sin banda larga. El deslizamiento en la pared también abre los hombros arriba, con menos recorrido hacia atrás."}}]},
 {"id": "scapular_push_up", "sourceName": "(upper-body warm-up) Flexiones escapulares",
  "name": {"en": "Scapular push-up", "es": "Flexión escapular"},
  "category": "activation", "region": "upper_push",
  "muscles": {"primary": ["upper_back"], "secondary": ["chest", "abs"]}, "mobilityTargets": [],
  "equipment": [{"anyOf": ["mat"], "optional": False}], "laterality": "bilateral",
  "instructions": {"en": ["Start in a high plank, hands under shoulders, arms straight.",
     "Keeping the elbows locked, let your chest sink so the shoulder blades come together.",
     "Push the floor away so the shoulder blades spread apart and the upper back rounds slightly.",
     "Do it on your knees if the plank is hard to hold."],
   "es": ["Empezá en plancha alta, manos debajo de los hombros, brazos estirados.",
     "Sin doblar los codos, dejá caer el pecho para que se junten los omóplatos.",
     "Empujá el piso para separar los omóplatos y redondear un poco la espalda alta.",
     "Hacelo con rodillas apoyadas si cuesta sostener la plancha."]},
  "cues": {"en": ["Arms stay straight, only the shoulder blades move", "Body in one line"],
           "es": ["Los brazos quedan estirados, solo se mueven los omóplatos", "Cuerpo en una sola línea"]},
  "videos": vid("NKekqeudgWs", "Scap Push ups", "The Active Life"),
  "review": {"confidence": "high", "flags": [], "authored": AUTH}},
 {"id": "prone_ytw", "sourceName": "(upper-body warm-up) Y-T-W boca abajo",
  "name": {"en": "Prone Y-T-W raise", "es": "Elevaciones Y-T-W boca abajo"},
  "category": "activation", "region": "upper_pull",
  "muscles": {"primary": ["upper_back", "rear_delts"], "secondary": ["traps"]}, "mobilityTargets": [],
  "equipment": [{"anyOf": ["mat"], "optional": False}], "laterality": "bilateral",
  "instructions": {"en": ["Lie face down, forehead on a small towel or your hands.",
     "Lift both arms into a Y, thumbs up, hold 2 seconds, lower.",
     "Then a T (arms out to the sides), then a W (elbows bent, squeezing them toward your back pockets).",
     "One Y, T and W is one rep."],
   "es": ["Acostate boca abajo, la frente sobre una toalla chica o las manos.",
     "Levantá los dos brazos en Y, pulgares arriba, sostené 2 segundos y bajá.",
     "Después en T (brazos a los costados) y en W (codos doblados, llevándolos hacia los bolsillos de atrás).",
     "Una Y, una T y una W son una repetición."]},
  "cues": {"en": ["Shoulder blades down and back, no shrug", "Chin tucked, look at the floor"],
           "es": ["Omóplatos abajo y atrás, sin subir los hombros", "Mentón adentro, mirada al piso"]},
  "videos": vid("QdGTI4Lshg4", "Prone Y T W", "The Active Life"),
  "review": {"confidence": "high", "flags": [], "authored": AUTH}},
 {"id": "scapular_pull_up", "sourceName": "(upper-body warm-up) Dominadas escapulares",
  "name": {"en": "Scapular pull-up", "es": "Dominada escapular"},
  "category": "activation", "region": "upper_pull",
  "muscles": {"primary": ["lats", "traps"], "secondary": ["upper_back", "forearms"]}, "mobilityTargets": [],
  "equipment": [{"anyOf": ["pull_up_bar"], "optional": False}], "laterality": "bilateral",
  "instructions": {"en": ["Hang from the bar with straight arms, hands a bit wider than shoulders.",
     "Without bending the elbows, pull your shoulders down away from your ears so your body rises a few centimetres.",
     "Hold 1 second, then let the shoulders rise back up under control.",
     "Keep your toes on a box if a full hang is too much."],
   "es": ["Colgate de la barra con los brazos estirados, manos un poco más abiertas que los hombros.",
     "Sin doblar los codos, bajá los hombros lejos de las orejas para que el cuerpo suba unos centímetros.",
     "Sostené 1 segundo y dejá subir los hombros con control.",
     "Apoyá las puntas de los pies en un cajón si colgarte entero es mucho."]},
  "cues": {"en": ["Elbows stay straight", "Think chest up, shoulders down"],
           "es": ["Los codos no se doblan", "Pecho arriba, hombros abajo"]},
  "videos": vid("kCoCVLZvI8E", "Scap Pull ups", "The Active Life"),
  "review": {"confidence": "high", "flags": [], "authored": AUTH}},
 {"id": "band_pull_apart", "sourceName": "(upper-body warm-up) Apertura con banda",
  "name": {"en": "Band pull-apart", "es": "Apertura de banda"},
  "category": "activation", "region": "upper_pull",
  "muscles": {"primary": ["rear_delts", "upper_back"], "secondary": ["traps"]}, "mobilityTargets": [],
  "equipment": [{"anyOf": ["resistance_band"], "optional": False}], "laterality": "bilateral",
  "instructions": {"en": ["Hold a long light band in front of your chest, arms straight, hands shoulder width.",
     "Pull the band apart until it touches your chest, squeezing the shoulder blades together.",
     "Return slowly."],
   "es": ["Sostené una banda larga y liviana frente al pecho, brazos estirados, manos al ancho de hombros.",
     "Abrí la banda hasta que toque el pecho, juntando los omóplatos.",
     "Volvé despacio."]},
  "cues": {"en": ["Shoulders down, no shrug", "Do not arch the lower back"],
           "es": ["Hombros abajo, sin encogerlos", "No arquees la zona lumbar"]},
  "videos": vid("bYsgk9SrJ48", "How to Do Band Pull Aparts: A Guide from Physical Therapists", "Hinge Health"),
  "review": {"confidence": "high", "flags": ["Needs a long band; at home without one the prone Y-T-W replaces it"], "authored": AUTH},
  "alternatives": [{"exerciseId": "prone_ytw", "fit": "good", "note": {
     "en": "No long band. Prone Y-T-W works the same upper-back and rear-shoulder muscles.",
     "es": "Sin banda larga. Las Y-T-W boca abajo trabajan los mismos músculos de espalda alta y hombro posterior."}}]},
]
for n in NEW:
    if n['id'] in ex: EX['exercises'] = [n if e['id'] == n['id'] else e for e in EX['exercises']]
    else: EX['exercises'].append(n)
ex = {e['id']: e for e in EX['exercises']}

def it(e, sets, reps, per=None):
    d = {"exerciseId": e, "sets": sets, "reps": reps}
    if per: d['per'] = per
    return d
MOB = {"id": "mobility", "type": "circuit", "name": {"en": "Mobility (circuit)", "es": "Movilidad (intercalado)"}}
ACT = {"id": "activation", "type": "circuit", "name": {"en": "Activation (circuit)", "es": "Activación (intercalados)"}}
WARM = {
 # Push: overhead and pressing need thoracic extension and serratus (shoulder blades around the ribs).
 'up-a': ([it('cat_cow', 3, 10), it('wall_slide', 3, 10), it('thread_the_needle', 3, 10, 'side')],
          [it('scapular_push_up', 3, 10), it('prone_ytw', 3, 5), it('dead_bug', 3, 8, 'side')]),
 # Pull: lats and the upper back, shoulder blades down and back before hanging and rowing.
 'up-b': ([it('open_book', 3, 10, 'side'), it('child_pose_side_reach', 3, 6, 'side'), it('band_dislocate', 3, 10)],
          [it('scapular_pull_up', 3, 8), it('band_pull_apart', 3, 15), it('superman_alt', 3, 8, 'side')]),
 # Mixed and core: overhead press, floor press and pullover. Core activation stays as it was.
 'up-c': ([it('thread_the_needle', 3, 10, 'side'), it('wall_slide', 3, 10), it('child_pose_side_reach', 3, 6, 'side')], None),
}
# Full body 7-9: the PDF had no mobility there and we copied week 1's. Swap in drills with the same intent
# (supine hip flexion, thoracic rotation, hip rotation) so they are not identical to Full body 1-3.
VARY = {
 'w3-mon': [it('cat_cow', 3, 10), it('heel_slides', 3, 10, 'side'), it('open_book', 3, 10, 'side')],
 'w3-wed': [it('pelvic_tilt', 3, 10), it('thread_the_needle', 3, 10, 'side'), it('knee_windshield_wipers', 3, 10, 'side')],
 'w3-fri': [it('knee_to_chest_alt', 3, 10, 'side'), it('hip_90_90', 3, 10, 'side'), it('rock_back_quadruped', 3, 10)],
}
for r in P['routines']:
    if r['id'] in VARY:
        b = next(b for b in r['blocks'] if b['id'] == 'mobility')
        b['items'] = VARY[r['id']]
        b['note'] = 'Added: the PDF left mobility out of week 3. Same intent as week 1, different drills for variety.'

# Full body 4-6 (the coach's): one drill each swapped for one with the same intent, approved 2026-12-02.
SWAP = {'w2-mon': ('thread_the_needle', 'open_book'), 'w2-wed': ('hip_90_90', 'knee_windshield_wipers'),
        'w2-fri': ('knee_windshield_wipers', 'hip_90_90')}
for r in P['routines']:
    if r['id'] in SWAP:
        old, new = SWAP[r['id']]
        b = next(b for b in r['blocks'] if b['id'] == 'mobility')
        for i in b['items']:
            if i['exerciseId'] == old:
                i['exerciseId'] = new; i.pop('sourceText', None); i['note'] = f'Variety: replaces {old} (same intent)'

def equip(r):
    out = set()
    for b in r['blocks']:
        for i in b['items']:
            for g in ex[i['exerciseId']]['equipment']:
                if not g['optional'] and g['anyOf'] != ['none']: out.add('/'.join(g['anyOf']))
    return sorted(out)
for r in P['routines']:
    if r['id'] not in WARM: continue
    mob, act = WARM[r['id']]
    for b in r['blocks']:
        if b['id'] == 'mobility': b.clear(); b.update({**MOB, "items": mob})
        if b['id'] == 'activation' and act: b.clear(); b.update({**ACT, "items": act})
    r['equipment'] = equip(r)
for r in P['routines']:
    for b in r['blocks']:
        for i in b['items']: assert i['exerciseId'] in ex, i
json.dump(P, open(f'{D}/plan.json', 'w'), ensure_ascii=False, indent=2)
json.dump(EX, open(f'{D}/exercises.json', 'w'), ensure_ascii=False, indent=1)
print('ok', len(EX['exercises']))
