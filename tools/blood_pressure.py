# Isometric sessions to lower resting blood pressure, and the two holds they need.
# Idempotent: run `python3 tools/blood_pressure.py data` from the repo root.
# Dose: 4 x 2 min, 3 days a week. Sources:
#   Edwards 2023, BJSM 57:1317 (270 trials, isometric about -8/-4 mmHg)
#   Swift 2026, BMJ Open Sport Exerc Med, PMC13629862 (3 days a week for 4 weeks, then less often)
#   PMC10786991 (wall squat at home, height set by effort: hold 1 about 4/10, hold 4 about 8.5/10)
#   PMC11239608 (review: dose, breathing, who should be careful)
import json, sys
D = sys.argv[1]
P = json.load(open(f'{D}/plan.json')); EX = json.load(open(f'{D}/exercises.json'))
TODAY = '2026-12-29'

def new_ex(id, en, es, how_en, how_es, cues_en, cues_es, yt, region, primary, secondary, lat):
    return {"id": id, "sourceName": f"(blood pressure) {es}", "name": {"en": en, "es": es}, "category": "isometric", "region": region,
            "muscles": {"primary": primary, "secondary": secondary}, "mobilityTargets": [],
            "equipment": [{"anyOf": ["none"], "optional": False}], "laterality": lat,
            "instructions": {"en": how_en, "es": how_es}, "cues": {"en": cues_en, "es": cues_es},
            "videos": [{"youtubeId": yt[0], "startSec": 0, "source": "found", "url": f"https://www.youtube.com/watch?v={yt[0]}",
                        "title": yt[1], "channel": yt[2], "verified": TODAY}],
            "review": {"confidence": "high", "flags": ["Video title and still frames checked, not watched in full"] + ([] if yt[2] else ["Video channel name not confirmed"]),
                       "authored": "Blood pressure exercise written by Claude, pending review"}}

NEW = [
 new_ex("wall_sit_bp", "Wall sit", "Sentadilla isométrica en la pared",
  ["Lean your back on a wall, feet hip-width apart, and slide down. Shins stay vertical.",
   "Pick a height you can hold for the full 2 minutes. The first hold should feel like 4 out of 10.",
   "Use the same height for all four holds. It gets harder each time: the last one should feel like 8 out of 10.",
   "Too hard to finish? Stand a little higher next time. Too easy? Go a little lower.",
   "Stand up slowly after each hold, then sit down for the break."],
  ["Apoyá la espalda en la pared, pies al ancho de la cadera, y bajá deslizándote. Las canillas quedan verticales.",
   "Elegí una altura que puedas sostener los 2 minutos. La primera vez tiene que sentirse como 4 de 10.",
   "Usá la misma altura las cuatro veces. Cada una cuesta más: la última tiene que sentirse como 8 de 10.",
   "¿No llegás al final? La próxima quedate un poco más arriba. ¿Muy fácil? Bajá un poco más.",
   "Levantate despacio después de cada una y sentate durante la pausa."],
  ["Keep breathing, never hold your breath", "Same height for all four holds", "Hands off your thighs"],
  ["Respirá todo el tiempo, nunca aguantes el aire", "La misma altura las cuatro veces", "No apoyes las manos en los muslos"],
  ("oakWtFaQOxU", "How to Do a Wall Sit | Exercise with PartnerMD", "PartnerMD"), "lower_quad", ["quads"], ["glutes"], "bilateral"),
 new_ex("hand_squeeze_bp", "Hand squeeze", "Apretar con la mano",
  ["Sit down and rest your forearm on a table or your thigh. Use the spring gripper, the finger exerciser or a rolled towel.",
   "Spring gripper or finger exerciser: press it closed and hold it there for the full 2 minutes. It fits if the first hold feels like 4 out of 10.",
   "Can't keep it closed for 2 minutes? It is too strong for this: use the lighter tool or the towel.",
   "Towel: squeeze once as hard as you can, let go, then hold about a third of that.",
   "Change hands during the break."],
  ["Sentado, apoyá el antebrazo en una mesa o en el muslo. Usá la pinza de resorte, el ejercitador de dedos o una toalla enrollada.",
   "Pinza o ejercitador: cerralo y sostenelo cerrado los 2 minutos. Sirve si la primera vez se siente como 4 de 10.",
   "¿No podés mantenerlo cerrado 2 minutos? Es muy duro para esto: usá el más liviano o la toalla.",
   "Toalla: apretá una vez lo más fuerte que puedas, soltá, y después sostené más o menos un tercio de eso.",
   "Cambiá de mano durante la pausa."],
  ["Keep breathing, never hold your breath", "Moderate effort, not your maximum", "Shoulder and jaw relaxed"],
  ["Respirá todo el tiempo, nunca aguantes el aire", "Esfuerzo moderado, no el máximo", "Hombro y mandíbula relajados"],
  ("amvYaXrBKE0", "Isometric Towel Grip", ""), "core", ["forearms"], [], "unilateral"),
]
ids = {e['id'] for e in NEW}
EX['exercises'] = [e for e in EX['exercises'] if e['id'] not in ids] + NEW

# auto: after the first hold, the breaks and the next holds follow by themselves.
def session(id, en, es, intro_en, intro_es, rest, item):
    return {"id": id, "kind": "bp", "name": {"en": en, "es": es}, "intro": {"en": intro_en, "es": intro_es}, "muscleLoad": {},
            "blocks": [{"id": "holds", "type": "straight_sets", "name": {"en": "Four 2-minute holds", "es": "Cuatro veces 2 minutos"},
                        "rest": rest, "auto": True, "items": [item]}]}
P['bp'] = [
 session("bp-wall", "Wall sit for blood pressure", "Pared para la presión",
  "The most studied option. Only a wall and a chair for the breaks.", "La opción más estudiada. Solo una pared y una silla para las pausas.",
  120, {"exerciseId": "wall_sit_bp", "sets": 4, "durationSec": 120}),
 session("bp-grip", "Hand squeeze for blood pressure", "Apretar la mano para la presión",
  "Sitting down, at your desk or on the couch, with a gripper or a rolled towel. Good for sore legs or the days between wall sits. The studies used a grip meter, so this is an approximation.",
  "Sentado, en el escritorio o el sillón, con una pinza o una toalla enrollada. Sirve con las piernas doloridas o en los días entre sesiones de pared. Los estudios usaron un medidor de fuerza, así que esto es una aproximación.",
  60, {"exerciseId": "hand_squeeze_bp", "sets": 2, "durationSec": 120, "per": "side"}),
]
json.dump(P, open(f'{D}/plan.json', 'w'), ensure_ascii=False, indent=2)
json.dump(EX, open(f'{D}/exercises.json', 'w'), ensure_ascii=False, indent=1)
