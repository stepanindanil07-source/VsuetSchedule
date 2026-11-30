#!/usr/bin/env python3
"""
Переносит согласованные этажи в приложение: пишет файл данных корпуса (TypeScript, формат src/plan/types.ts).

Запуск: to_app.py building.ts context.json stairs.json floor.json [floor.json ...]
  context.json  серые контуры здания и соседних построек ({"polygons": [...]}), рисуются под каждым этажом
  stairs.json   лестницы [{"id", "stops": [{"level", "at": [x, y]}]}]: между остановками одной лестницы можно перейти
  floor.json    этажи от floor_from_spec.py; проходимые клетки не переносятся: приложение строит их из геометрии само

Результат содержит данные плана, поэтому в git не хранится (src/plan/etalon/).
"""
import json
import sys

PROVENANCE = 'Схематичный план главного корпуса: составлен вручную по карте 2ГИС и схемам этажей. Возможны неточности.'
ROOM_FIELDS = ('ref', 'title', 'polygon', 'tone', 'office', 'access', 'doors')
FLOOR_FIELDS = ('id', 'level', 'title', 'width', 'height', 'stairs', 'outline', 'walls')


def main(argv):
    if len(argv) < 4:
        raise SystemExit(__doc__)
    out, context, stairs, sources = argv[0], argv[1], json.load(open(argv[2])), argv[3:]
    floors = []
    for path in sources:
        source = json.load(open(path))
        floor = {key: source[key] for key in FLOOR_FIELDS}
        if source.get('entrances'):
            floor['entrances'] = source['entrances']
        floor['corridors'] = []
        floor['rooms'] = [{key: room[key] for key in ROOM_FIELDS if key in room} for room in source['rooms']]
        floors.append(floor)
    floors.sort(key=lambda f: f['level'])
    levels = [f['level'] for f in floors]
    if len(set(levels)) != len(levels):
        raise SystemExit(f'этажи повторяются: {levels}')
    for stair in stairs:
        missing = [s['level'] for s in stair['stops'] if s['level'] not in levels]
        if missing or len(stair['stops']) < 2:
            raise SystemExit(f'лестница {stair["id"]}: этажей {missing} нет или остановка одна')
    building = {'id': 'main', 'name': 'Главный корпус', 'context': json.load(open(context))['polygons'], 'floors': floors, 'stairs': stairs}
    plan = {'provenance': PROVENANCE, 'buildings': [building]}
    body = json.dumps(plan, ensure_ascii=False, separators=(',', ':'))
    with open(out, 'w') as target:
        target.write(
            '// СГЕНЕРИРОВАНО tools/plan-extract/to_app.py из согласованных этажей; не править руками и не коммитить: файл в .gitignore.\n'
            "import type { PlanData } from '../types';\n\n"
            f'export const BUILDING_PLAN: PlanData = {body} as unknown as PlanData;\n'
        )
    print('этажи', levels, 'помещений', sum(len(f['rooms']) for f in floors), 'лестниц', len(stairs))


if __name__ == '__main__':
    main(sys.argv[1:])
