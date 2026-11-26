#!/usr/bin/env python3
"""
Переносит согласованные этажи в приложение: пишет файл данных корпуса (TypeScript, формат src/plan/types.ts).

Запуск: to_app.py building.ts context.json floor.json [floor.json ...]
  context.json  серые контуры здания и соседних построек ({"polygons": [...]}), рисуются под каждым этажом
  floor.json    этажи от floor_from_spec.py; проходимые клетки не переносятся: приложение строит их из геометрии само

Результат содержит данные плана, поэтому в git не хранится (src/plan/etalon/).
"""
import json
import sys

PROVENANCE = 'Схематичный план главного корпуса: составлен вручную по карте 2ГИС и схемам этажей. Возможны неточности.'
ROOM_FIELDS = ('ref', 'title', 'polygon', 'tone', 'office', 'access', 'doors')
FLOOR_FIELDS = ('id', 'level', 'title', 'width', 'height', 'stairs', 'outline', 'walls')


def main(argv):
    if len(argv) < 3:
        raise SystemExit(__doc__)
    out, context, sources = argv[0], argv[1], argv[2:]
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
    plan = {
        'provenance': PROVENANCE,
        'buildings': [{'id': 'main', 'name': 'Главный корпус', 'context': json.load(open(context))['polygons'], 'floors': floors}],
    }
    body = json.dumps(plan, ensure_ascii=False, separators=(',', ':'))
    with open(out, 'w') as target:
        target.write(
            '// СГЕНЕРИРОВАНО tools/plan-extract/to_app.py из согласованных этажей; не править руками и не коммитить: файл в .gitignore.\n'
            "import type { PlanData } from '../types';\n\n"
            f'export const BUILDING_PLAN: PlanData = {body} as unknown as PlanData;\n'
        )
    print('этажи', levels, 'помещений', sum(len(f['rooms']) for f in floors))


if __name__ == '__main__':
    main(sys.argv[1:])
