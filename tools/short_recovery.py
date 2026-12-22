# 30 and 15 minute strength sessions, stretching and yoga sessions, and the stretches they need.
# Idempotent: run `python3 tools/short_recovery.py data` from the repo root.
import json, sys
D = sys.argv[1]
P = json.load(open(f'{D}/plan.json')); EX = json.load(open(f'{D}/exercises.json'))
TODAY = '2026-12-22'

def new_ex(id, en, es, how_en, how_es, cues_en, cues_es, yt, targets, secondary, lat='unilateral', gear='mat'):
    return {"id": id, "sourceName": f"(recovery) {es}", "name": {"en": en, "es": es}, "category": "mobility", "region": "mobility",
            "muscles": {"primary": [], "secondary": secondary}, "mobilityTargets": targets,
            "equipment": [{"anyOf": [gear], "optional": False}], "laterality": lat,
            "instructions": {"en": how_en, "es": how_es}, "cues": {"en": cues_en, "es": cues_es},
            "videos": [{"youtubeId": yt[0], "startSec": 0, "source": "found", "url": f"https://www.youtube.com/watch?v={yt[0]}",
                        "title": yt[1], "channel": yt[2], "verified": TODAY}],
            "review": {"confidence": "high", "flags": ["Video title and still frames checked, not watched in full"],
                       "authored": "Recovery exercise written by Claude, pending review"}}

CALF = ("YfjeXeiREic", "Standing Calf Stretch for Plantar Fasciitis", "Sharp HealthCare")
NEW = [
 new_ex("calf_stretch_straight", "Wall calf stretch, straight knee", "Estiramiento de gemelos en la pared, rodilla estirada",
  ["Hands on a wall, step one foot back.", "Keep the back knee straight and the heel on the floor.", "Lean forward until you feel the upper calf stretch, and hold."],
  ["Manos en la pared, un pie atrás.", "Rodilla de atrás estirada y talón en el piso.", "Inclinate hacia adelante hasta sentir el estiramiento arriba en el gemelo y sostené."],
  ["Back toes point at the wall", "Heel stays down"], ["La punta del pie de atrás mira a la pared", "El talón no se levanta"], CALF, [], ["calves"], gear="none"),
 new_ex("calf_stretch_bent", "Wall calf stretch, bent knee", "Estiramiento de sóleo en la pared, rodilla flexionada",
  ["Same position at the wall, with the back foot a little closer.", "Bend the back knee and keep the heel on the floor.", "Sink down until you feel the stretch low, near the Achilles, and hold."],
  ["Misma posición en la pared, con el pie de atrás un poco más cerca.", "Flexioná la rodilla de atrás con el talón en el piso.", "Bajá hasta sentir el estiramiento abajo, cerca del Aquiles, y sostené."],
  ["Knee goes over the toes", "Gentle on the Achilles"], ["La rodilla va hacia la punta del pie", "Suave con el Aquiles"], CALF, [], ["calves"], gear="none"),
 new_ex("hip_flexor_stretch", "Half-kneeling hip flexor stretch", "Estiramiento de flexores de cadera de rodillas",
  ["Kneel on one knee, the other foot in front. The side you stretch is the kneeling side.", "Tuck your pelvis under and squeeze the glute of the kneeling side.", "Shift forward a little until you feel the front of the hip, and hold."],
  ["Apoyá una rodilla, el otro pie adelante. El lado que estirás es el de la rodilla apoyada.", "Meté la pelvis y apretá el glúteo del lado apoyado.", "Avanzá apenas hasta sentir el frente de la cadera y sostené."],
  ["Small movement, no low-back arch", "Fold the mat under the knee"], ["Movimiento chico, sin arquear la lumbar", "Doblá la colchoneta debajo de la rodilla"],
  ("byELpFW9TUA", "Half-Kneeling Hip Flexor Stretch | Psoas Mobility & Anterior Hip Relief", "Dr. Hansen"), ["hips"], ["hip_flexors", "quads"]),
 new_ex("hamstring_stretch_supine", "Lying hamstring stretch", "Estiramiento de isquiosurales acostado",
  ["Lie on your back and lift one leg. Hold behind the thigh, or loop a towel or belt around the foot.", "Straighten the knee as far as is comfortable.", "Bring the leg toward you until you feel the back of the thigh, and hold."],
  ["Acostado boca arriba, levantá una pierna. Agarrala por detrás del muslo o pasá una toalla o cinturón por el pie.", "Estirá la rodilla hasta donde sea cómodo.", "Acercá la pierna hasta sentir la parte de atrás del muslo y sostené."],
  ["A soft knee is fine", "Shoulders relaxed on the floor"], ["La rodilla puede quedar apenas flexionada", "Hombros relajados en el piso"],
  ("iUNc_M2VvIU", "Supine Hamstring Stretch", "Bronwyn Spira"), ["hips"], ["hamstrings"]),
 new_ex("figure_four_stretch", "Lying figure four stretch", "Estiramiento en cuatro acostado (glúteo)",
  ["Lie on your back, knees bent. Cross the ankle of the side you stretch over the other knee.", "Hold behind the thigh of the bottom leg.", "Pull it toward your chest until you feel the outer hip and glute, and hold."],
  ["Boca arriba, rodillas flexionadas. Cruzá el tobillo del lado que estirás sobre la otra rodilla.", "Agarrá por detrás el muslo de la pierna de abajo.", "Acercalo al pecho hasta sentir el costado de la cadera y el glúteo, y sostené."],
  ["Ease off if the front of the hip or the knee pinches", "Head and shoulders stay down"], ["Aflojá si pincha el frente de la cadera o la rodilla", "Cabeza y hombros apoyados"],
  ("7psHL_Yn_R0", "How to Do a Lying Figure Four Stretch Correctly | Glutes Exercise Form Guide", "BACK2BASICS"), ["hips"], ["glutes", "glute_med"]),
 new_ex("butterfly_stretch", "Butterfly stretch", "Estiramiento mariposa",
  ["Sit tall with the soles of your feet together and let the knees fall out.", "Hold your ankles.", "Lean forward from the hips with a long back until you feel the inner thighs, and hold."],
  ["Sentado bien derecho, juntá las plantas de los pies y dejá caer las rodillas a los lados.", "Agarrate los tobillos.", "Inclinate desde la cadera con la espalda larga hasta sentir la cara interna de los muslos y sostené."],
  ["Don't push the knees down", "Sit on a folded mat if your back rounds"], ["No empujes las rodillas hacia abajo", "Sentate sobre la colchoneta doblada si se redondea la espalda"],
  ("Xf8W0Q3MePE", "Sitting Adductor Stretch or Butterfly Stretch", "ReflexClinic"), ["hips"], ["adductors"], lat="bilateral"),
 new_ex("childs_pose", "Child's pose", "Postura del niño",
  ["Kneel, big toes together, knees apart.", "Sit back toward your heels and walk your hands forward.", "Rest your forehead down and breathe slowly into your back."],
  ["De rodillas, dedos gordos juntos y rodillas separadas.", "Llevá la cadera hacia los talones y caminá las manos adelante.", "Apoyá la frente y respirá lento hacia la espalda."],
  ["Long, slow exhales", "Put a pillow under the hips if the knees complain"], ["Exhalaciones largas y lentas", "Poné una almohada bajo la cadera si molestan las rodillas"],
  ("fzM3uSrr4-g", "CHILD'S POSE (Balasana) Yoga Pose Tutorial", "High Desert Yogi"), ["lumbar_spine", "hips"], ["lats", "lower_back"], lat="bilateral"),
 new_ex("downward_dog", "Downward-facing dog", "Perro boca abajo",
  ["From hands and knees, tuck your toes and lift your hips up and back.", "Push the floor away and make your back long.", "Bend the knees as much as you need. Pedal the heels slowly if the calves are tight."],
  ["En cuatro apoyos, apoyá los dedos de los pies y llevá la cadera arriba y atrás.", "Empujá el piso y alargá la espalda.", "Flexioná las rodillas lo que necesites. Pedaleá lento con los talones si los gemelos están tensos."],
  ["Long back matters more than straight legs", "Fingers spread"], ["Importa más la espalda larga que las piernas estiradas", "Dedos de las manos abiertos"],
  ("Y0GDgQqt-bA", "How to do Downward Facing Dog | Yoga for Beginners Pose Tutorial", "SarahBethYoga"), ["shoulders", "hips"], ["hamstrings", "calves"], lat="bilateral"),
 new_ex("low_lunge", "Low lunge", "Estocada baja",
  ["Step one foot between your hands and lower the back knee to the mat.", "Lift your chest, hands on the front thigh or overhead.", "Let the hips sink forward and breathe. The side named on screen is the front leg."],
  ["Llevá un pie entre las manos y apoyá la rodilla de atrás.", "Subí el pecho, manos en el muslo de adelante o arriba.", "Dejá que la cadera baje hacia adelante y respirá. El lado que indica la pantalla es la pierna de adelante."],
  ["Front heel stays down", "Fold the mat under the knee"], ["El talón de adelante no se levanta", "Doblá la colchoneta debajo de la rodilla"],
  ("E2x_h98KmXk", "Anjaneyasana - Low Lunge Yoga Pose How to Do - Yoga for Beginners", "Asana at Home Online Yoga"), ["hips"], ["hip_flexors", "quads"]),
 new_ex("sphinx_pose", "Sphinx pose", "Postura de la esfinge",
  ["Lie face down, elbows under your shoulders, forearms flat.", "Press the forearms down and lift your chest.", "Keep the glutes relaxed and breathe into your belly."],
  ["Boca abajo, codos bajo los hombros y antebrazos apoyados.", "Empujá con los antebrazos y subí el pecho.", "Glúteos relajados, respirá hacia el abdomen."],
  ["Slide the elbows forward if your low back pinches", "Shoulders away from the ears"], ["Llevá los codos más adelante si pincha la lumbar", "Hombros lejos de las orejas"],
  ("HTYD97mUo8E", "How To: Sphinx Pose (Salamba Bhujangasana) | Tips & Modifications", "Black Yogi Nico Marie"), ["lumbar_spine", "thoracic_spine"], ["abs"], lat="bilateral"),
 new_ex("supine_twist", "Lying spinal twist", "Torsión acostado",
  ["Lie on your back with your arms out to the sides.", "Bend the knee of the side named on screen and let it fall across your body.", "Look the other way and let both shoulders get heavy."],
  ["Boca arriba con los brazos abiertos a los lados.", "Flexioná la rodilla del lado que indica la pantalla y dejala caer cruzando el cuerpo.", "Mirá hacia el otro lado y dejá pesados los dos hombros."],
  ["Put a pillow under the knee if it hangs", "Relax a little more with each exhale"], ["Poné una almohada bajo la rodilla si queda en el aire", "Aflojá un poco más en cada exhalación"],
  ("hZduN8rruKM", "How To Supine Spinal Twist | YogaRenew Yoga Poses", "YogaRenew"), ["lumbar_spine", "thoracic_spine"], ["glutes", "obliques"]),
 new_ex("legs_up_wall", "Legs up the wall", "Piernas arriba en la pared",
  ["Sit sideways next to a wall, then lie back as you swing your legs up it.", "Move your hips as close to the wall as is comfortable, knees soft.", "Arms relaxed, eyes closed, slow breathing."],
  ["Sentate de costado contra una pared y acostate mientras subís las piernas.", "Acercá la cadera a la pared hasta donde sea cómodo, rodillas flojas.", "Brazos relajados, ojos cerrados, respiración lenta."],
  ["Breathe out longer than you breathe in", "Move away from the wall if the hamstrings pull"], ["Exhalá más largo de lo que inhalás", "Alejate de la pared si tiran los isquios"],
  ("Q8uCrud5ijo", "Legs Up The Wall Pose -Viparita Karani", "flowing yogini"), ["hips"], ["hamstrings"], lat="bilateral"),
]
ids = {e['id'] for e in NEW}
EX['exercises'] = [e for e in EX['exercises'] if e['id'] not in ids] + NEW
ex = {e['id']: e for e in EX['exercises']}

def it(id, sets, reps, per=None): return {"exerciseId": id, "sets": sets, "reps": reps, **({"per": per} if per else {})}
def lr(id, l, r, reps, per='leg'):
    return {**it(id, max(l, r), reps, per), "sides": {"left": {"sets": l, "reps": reps}, "right": {"sets": r, "reps": reps}}}
def hold(id, sec, sides=False): return {"exerciseId": id, "sets": 1, "durationSec": sec, **({"per": "side"} if sides else {})}
def circuit(id, en, es, items, rest, end): return {"id": id, "type": "circuit", "name": {"en": en, "es": es}, "restRound": rest, "restEnd": end, "items": items}
def prep(*items): return circuit("prep", "Quick prep", "Preparación rápida", list(items), 0, 10)
def pair(n, *items): return circuit(f"pair{n}", f"Superset {n}", f"Superserie {n}", list(items), 60, 60)
def trio(*items): return circuit("main", "Main circuit", "Circuito principal", list(items), 45, 45)
def calves(id): return {"id": "calves", "type": "straight_sets", "name": {"en": "Calves (left first)", "es": "Pantorrillas (izquierda primero)"}, "rest": 15, "items": [lr(id, 2, 1, 12)]}
def finish(*items): return circuit("finish", "Finisher", "Cierre", list(items), 30, 30)

def load(blocks):
    out = {}
    for b in blocks:
        if b['id'] == 'prep': continue
        for i in b['items']:
            m = ex[i['exerciseId']]['muscles']
            for k in m['primary']: out[k] = out.get(k, 0) + i['sets']
            for k in m['secondary']: out[k] = out.get(k, 0) + i['sets'] * .5
    return out
def short(id, length, en, es, *blocks):
    return {"id": id, "length": length, "name": {"en": en, "es": es}, "muscleLoad": load(blocks), "blocks": list(blocks)}

P['shortRoutines'] = [
 short("s30-a", 30, "30 min A: squat, hinge, push, pull", "30 min A: sentadilla, bisagra, empuje, tracción",
  prep(it("hip_90_90", 1, 8, "side"), it("scapular_push_up", 1, 10)),
  pair(1, it("goblet_squat_tempo", 3, 10), lr("single_arm_db_row", 3, 3, 8, "side")),
  pair(2, it("db_rdl", 3, 10), it("db_floor_press", 3, 10)),
  finish(lr("calf_raise_straight_sl", 2, 1, 12), it("dead_bug", 2, 8, "side"))),
 short("s30-b", 30, "30 min B: single leg and glutes", "30 min B: a una pierna y glúteos",
  prep(it("hip_90_90", 1, 8, "side"), it("wall_slide", 1, 10)),
  pair(1, lr("bulgarian_split_squat", 3, 2, 8, "side"), it("db_overhead_press", 3, 10)),
  pair(2, it("db_hip_thrust_couch", 3, 12), it("bent_over_db_row", 3, 10)),
  finish(lr("calf_raise_bent_sl", 2, 1, 12), it("plank_shoulder_taps", 2, 8, "side"))),
 short("s30-c", 30, "30 min C: upper body and core", "30 min C: tren superior y core",
  prep(it("thread_the_needle", 1, 8, "side"), it("scapular_push_up", 1, 10)),
  pair(1, it("pull_up_negative", 3, 4), it("db_floor_press", 3, 10)),
  pair(2, lr("single_arm_db_row", 3, 3, 8, "side"), it("db_overhead_press", 3, 10)),
  finish(it("half_kneeling_db_chop", 2, 10, "side"), it("dead_bug", 2, 8, "side"))),
 short("s15-a", 15, "15 min A: squat, push, pull", "15 min A: sentadilla, empuje, tracción",
  prep(it("hip_90_90", 1, 8, "side")),
  trio(it("goblet_squat_tempo", 3, 10), it("db_floor_press", 3, 10), it("bent_over_db_row", 3, 10)),
  calves("calf_raise_straight_sl")),
 short("s15-b", 15, "15 min B: hinge, press, pull-up", "15 min B: bisagra, press, dominada",
  prep(it("rock_back_quadruped", 1, 10)),
  trio(it("db_rdl", 3, 12), it("db_overhead_press", 3, 10), it("pull_up_negative", 3, 4)),
  calves("calf_raise_bent_sl")),
 short("s15-c", 15, "15 min C: upper body and core", "15 min C: tren superior y core",
  prep(it("scapular_push_up", 1, 10)),
  trio(it("incline_push_up", 3, 8), it("bent_over_db_row", 3, 10), it("dead_bug", 3, 8, "side")),
  finish({"exerciseId": "side_plank", "sets": 2, "durationSec": 20, "per": "side"})),
]

# auto: the next hold starts by itself after a short break to change position.
def flow(id, en, es, intro_en, intro_es, *items):
    return {"id": id, "kind": "recovery", "name": {"en": en, "es": es}, "intro": {"en": intro_en, "es": intro_es}, "muscleLoad": {},
            "blocks": [{"id": "flow", "type": "straight_sets", "name": {"en": "Follow along", "es": "Seguí la secuencia"}, "rest": 10, "auto": True, "items": list(items)}]}
P['recovery'] = [
 flow("rec-legs", "Stretch: legs and hips", "Estiramiento: piernas y cadera",
  "Best after a run or when the legs feel heavy. Calves first, then the floor.", "Ideal después de correr o con las piernas pesadas. Primero gemelos, después al piso.",
  hold("calf_stretch_straight", 40, True), hold("calf_stretch_bent", 40, True), hold("hip_flexor_stretch", 45, True),
  hold("hamstring_stretch_supine", 45, True), hold("figure_four_stretch", 45, True), hold("butterfly_stretch", 60)),
 flow("rec-yoga", "Easy yoga flow", "Yoga suave",
  "Whole-body mobility at an easy pace. Move with your breath and stay short of pain.", "Movilidad de todo el cuerpo a ritmo suave. Movete con la respiración y sin llegar al dolor.",
  hold("childs_pose", 45), hold("cat_cow", 45), hold("downward_dog", 40), hold("low_lunge", 40, True), hold("downward_dog", 40),
  hold("sphinx_pose", 45), hold("child_pose_side_reach", 30, True), hold("hip_90_90", 60), hold("figure_four_stretch", 45, True),
  hold("supine_twist", 45, True), hold("legs_up_wall", 120)),
 flow("rec-easy", "Wind-down on the floor", "Relajación en el piso",
  "For the days you want to do nothing. You never have to stand up.", "Para los días en que no querés hacer nada. No hace falta ponerse de pie.",
  hold("cat_cow", 45), hold("childs_pose", 60), hold("supine_twist", 45, True), hold("figure_four_stretch", 45, True), hold("legs_up_wall", 180)),
]
json.dump(P, open(f'{D}/plan.json', 'w'), ensure_ascii=False, indent=2)
json.dump(EX, open(f'{D}/exercises.json', 'w'), ensure_ascii=False, indent=1)
