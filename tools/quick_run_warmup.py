"""Adds the quick standing run warm-up (plan.json runQuick) and its exercises. Safe to run again."""
import json, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent / 'data'

def load(n): return json.loads((ROOT / n).read_text(encoding='utf-8'))
def dump(n, d, tail, indent): (ROOT / n).write_text(json.dumps(d, ensure_ascii=False, indent=indent) + tail, encoding='utf-8')

def ex(id, en, es, cat, prim, sec, lat, steps_en, steps_es, cues_en, cues_es, yt, title, channel):
    return {
        'id': id, 'sourceName': f'(quick run warm-up) {es}', 'name': {'en': en, 'es': es}, 'category': cat, 'region': 'mobility',
        'muscles': {'primary': prim, 'secondary': sec}, 'mobilityTargets': ['hips'] if 'swing' in id else [],
        'equipment': [{'anyOf': ['none'], 'optional': False}], 'laterality': lat,
        'instructions': {'en': steps_en, 'es': steps_es}, 'cues': {'en': cues_en, 'es': cues_es},
        'videos': [{'youtubeId': yt, 'startSec': 0, 'source': 'found', 'url': f'https://www.youtube.com/watch?v={yt}',
                    'title': title, 'channel': channel, 'verified': '2026-12-22'}],
        'review': {'confidence': 'medium', 'flags': ['Quick run warm-up; video matched by title, not watched'],
                   'authored': 'Written by Claude, pending review'},
    }

NEW = [
    ex('run_march', 'High-knee march', 'Marcha con rodillas altas', 'activation', [], ['hip_flexors', 'glutes'], 'alternating',
       ['March on the spot and swing your arms as if running.', 'Bring each knee up to about hip height.', 'Speed up a little in the last 10 seconds.'],
       ['Marchá en el lugar moviendo los brazos como si corrieras.', 'Subí cada rodilla más o menos a la altura de la cadera.', 'Acelerá un poco en los últimos 10 segundos.'],
       ['Stand tall', 'Push the floor away with the standing leg'], ['Cuerpo alto', 'Empujá el piso con la pierna de apoyo'],
       '-aQbL65YHR0', 'How To Do High Knee March | Exercise Demo', 'OriGym'),
    ex('leg_swing_front', 'Leg swing, front to back', 'Balanceo de pierna, adelante y atrás', 'mobility', [], ['hip_flexors', 'hamstrings'], 'unilateral',
       ['Stand side-on to a wall with one hand on it.', 'Swing the leg shown forward and back, relaxed.', 'Start small and let the swing grow.'],
       ['Parate de costado a una pared con una mano apoyada.', 'Balanceá la pierna indicada hacia adelante y atrás, suelta.', 'Empezá corto y dejá que el recorrido crezca.'],
       ['Trunk still, only the leg moves', 'Stay below any hip pain'], ['Tronco quieto, solo se mueve la pierna', 'Sin llegar al dolor de cadera'],
       '0XvKtEZ4i38', 'How To Do A STANDING FRONT TO BACK LEG SWING', 'Live Lean TV Daily Exercises'),
    ex('leg_swing_side', 'Leg swing, side to side', 'Balanceo de pierna, de lado a lado', 'mobility', [], ['adductors', 'glute_med'], 'unilateral',
       ['Face the wall with both hands on it.', 'Swing the leg shown across your body and out to the side.', 'Start small and let the swing grow.'],
       ['Mirá hacia la pared con las dos manos apoyadas.', 'Balanceá la pierna indicada cruzando por delante del cuerpo y hacia afuera.', 'Empezá corto y dejá que el recorrido crezca.'],
       ['Hips face the wall', 'Stay below any hip pain'], ['Cadera mirando a la pared', 'Sin llegar al dolor de cadera'],
       'Bc_c-UlILp8', 'Dynamic Warm Up for Runners: Side Leg Swings', 'Matt Phillips Education'),
    ex('glute_wall_press', 'Standing glute press into wall', 'Empuje de glúteo contra la pared, de pie', 'activation', ['glute_med'], ['glutes'], 'unilateral',
       ['The side shown is your standing leg. Put your other side next to the wall.', 'Lift the knee nearest the wall to hip height, bent 90 degrees.', 'Press that knee into the wall and hold. The glute of the standing leg should work hard.'],
       ['El lado indicado es la pierna de apoyo. Poné el otro lado junto a la pared.', 'Subí la rodilla más cercana a la pared a la altura de la cadera, doblada a 90 grados.', 'Empujá esa rodilla contra la pared y sostené. Tiene que trabajar fuerte el glúteo de la pierna de apoyo.'],
       ['Stand on the side shown, press the other knee into the wall', 'Stand tall, hips level', 'Standing knee soft, pointing forward', 'Keep breathing'], ['Parate sobre el lado indicado, empujá la otra rodilla contra la pared', 'Cuerpo alto, cadera nivelada', 'Rodilla de apoyo suelta, mirando al frente', 'Seguí respirando'],
       'TS7tLpZhhPA', 'How to Do a Standing Isometric Hip Abduction with Knee at Wall Exercise', 'Medbridge'),
    ex('calf_raise_both', 'Calf raise, both legs', 'Elevación de talones, dos piernas', 'activation', ['calves'], [], 'bilateral',
       ['Stand with your feet hip width, fingertips on the wall if you need them.', 'Rise onto your toes, then lower with control.'],
       ['Parado con los pies al ancho de cadera, dedos en la pared si hace falta.', 'Subí en puntas de pie y bajá con control.'],
       ['Same weight on both legs', 'All the way up'], ['El mismo peso en las dos piernas', 'Subí del todo'],
       '0PhsQvV-ZXg', 'Double Leg Calf Raise', "Ann & Robert H. Lurie Children's Hospital of Chicago"),
]

def it(id, sec, **k): return {'exerciseId': id, 'sets': 1, 'durationSec': sec, **k}
QUICK = {
    'id': 'run-quick', 'kind': 'run', 'name': {'en': 'Quick run warm-up', 'es': 'Calentamiento rápido para correr'},
    'muscleLoad': {'glute_med': 2, 'glutes': 1.5, 'calves': 1.5, 'hamstrings': 1, 'hip_flexors': 1},
    # auto first: every move starts its own timer, the first one included, so one tap on Start runs the whole block.
    'blocks': [{'id': 'quick', 'type': 'straight_sets', 'auto': 'first', 'rest': 5,
                'name': {'en': 'Standing, no equipment', 'es': 'De pie, sin equipo'}, 'items': [
        it('run_march', 30), it('leg_swing_front', 15, per='side'), it('leg_swing_side', 15, per='side'),
        it('glute_wall_press', 20, per='side'), it('run_hamstring_sweep', 30), it('run_psoas_reach', 30),
        it('calf_raise_both', 30), it('pogo_hops', 20)]}],
}

for name in ('exercises.json', 'plan.json'):
    raw = (ROOT / name).read_text(encoding='utf-8'); tail = '\n' if raw.endswith('\n') else ''
    d = json.loads(raw)
    if name == 'exercises.json':
        ids = {e['id'] for e in NEW}
        d['exercises'] = [e for e in d['exercises'] if e['id'] not in ids] + NEW
    else:
        d['runQuick'] = QUICK
    dump(name, d, tail, 1 if name == 'exercises.json' else 2)
