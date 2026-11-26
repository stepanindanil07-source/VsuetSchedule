#!/usr/bin/env python3
"""
Предлагает, где у помещений двери, чтобы маршрут шёл от двери до двери; предложения проверяет человек по картинке.

Запуск: doors.py floor.json doors.json [floor_with_doors.json]
  doors.json             предложения: [{"ref", "title"?, "center", "door", "sure", "others": [...]}]
  floor_with_doors.json  тот же этаж с точками дверей для render_floor.py

Дверь возможна на стороне помещения, перед которой есть свободный пол. Сторона одна: дверь посередине свободного участка ("sure").
Сторон несколько: берётся та, куда выходят соседи по тому же ряду (при равенстве самый длинный участок); остальные в "others".
"""
import json
import math
import sys

OUT = 8        # на таком расстоянии от стены проверяется пол перед стороной
STEP = 2       # шаг вдоль стороны
SHORTEST = 16  # участок короче этого дверь не вмещает
ROW = 400      # соседи по ряду ищутся не дальше этого
SAME_LINE = 6  # стены соседей считаются одной линией при таком расхождении


def inside(p, polygon):
    x, y = p
    result = False
    for i, (ax, ay) in enumerate(polygon):
        bx, by = polygon[i - 1]
        if (ay > y) != (by > y) and x < ax + (y - ay) * (bx - ax) / (by - ay):
            result = not result
    return result


def to_segment(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / ((dx * dx + dy * dy) or 1)))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)


def crosses(a, b, c, d):
    def side(p, q, r):
        v = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
        return (v > 0) - (v < 0)
    return side(a, b, c) * side(a, b, d) < 0 and side(c, d, a) * side(c, d, b) < 0


def obstacles(floor):
    stairs = floor.get('stairs', [])
    return [r for r in floor['rooms'] if r['ref'] or r.get('title') or not any(inside(s, r['polygon']) for s in stairs)]


def sides_of(floor, room, blocked):
    """Участки сторон помещения, перед которыми свободный пол: (длина, середина, наружу, начало, конец)."""
    walls = floor.get('walls', [])

    def free(p):
        # как при чётно-нечётной заливке: внутри нечётного числа контуров
        if sum(inside(p, loop) for loop in floor['outline']) % 2 == 0:
            return False
        if any(r is not room and inside(p, r['polygon']) for r in blocked):
            return False
        return all(to_segment(p, a, b) > 3 for a, b in walls)

    found = []
    polygon = room['polygon']
    for i, a in enumerate(polygon):
        b = polygon[(i + 1) % len(polygon)]
        length = math.hypot(b[0] - a[0], b[1] - a[1])
        if length < SHORTEST:
            continue
        ux, uy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
        nx, ny = -uy, ux
        middle = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        if inside((middle[0] + nx, middle[1] + ny), polygon):
            nx, ny = -nx, -ny
        runs, run = [], []
        for k in range(int(length / STEP) + 1):
            t = min(length, k * STEP + STEP / 2)
            on = (a[0] + ux * t, a[1] + uy * t)
            front = (on[0] + nx * OUT, on[1] + ny * OUT)
            behind = (on[0] - nx, on[1] - ny)
            if free(front) and free((on[0] + nx * OUT / 2, on[1] + ny * OUT / 2)) and not any(crosses(behind, front, c, d) for c, d in walls):
                run.append(on)
            elif run:
                runs.append(run)
                run = []
        if run:
            runs.append(run)
        if not runs:
            continue
        best = max(runs, key=len)
        size = len(best) * STEP
        if size >= SHORTEST:
            door = ((best[0][0] + best[-1][0]) / 2, (best[0][1] + best[-1][1]) / 2)
            found.append({'size': size, 'door': [round(door[0]), round(door[1])], 'out': (round(nx), round(ny))})
    return found


def propose(floor):
    blocked = obstacles(floor)
    named = [r for r in floor['rooms'] if r['ref'] or r.get('title')]
    sides = [sides_of(floor, r, blocked) for r in named]
    sure = [s[0] for s in sides if len(s) == 1]

    def row_votes(side):
        nx, ny = side['out']
        across = 0 if nx else 1  # координата, общая для стены ряда
        along = 1 - across
        return sum(1 for other in sure if other['out'] == side['out']
                   and abs(other['door'][across] - side['door'][across]) <= SAME_LINE
                   and abs(other['door'][along] - side['door'][along]) <= ROW)

    result = []
    for room, options in zip(named, sides):
        xs = [p[0] for p in room['polygon']]
        ys = [p[1] for p in room['polygon']]
        entry = {'ref': room['ref'], 'center': [round((min(xs) + max(xs)) / 2), round((min(ys) + max(ys)) / 2)]}
        if room.get('title'):
            entry['title'] = room['title']
        ordered = sorted(options, key=lambda s: (row_votes(s), s['size']), reverse=True)
        entry['door'] = ordered[0]['door'] if ordered else None
        entry['sure'] = len(ordered) == 1
        entry['others'] = [s['door'] for s in ordered[1:]]
        result.append(entry)
    return result


def main(argv):
    if len(argv) < 2:
        raise SystemExit(__doc__)
    floor = json.load(open(argv[0]))
    doors = propose(floor)
    json.dump(doors, open(argv[1], 'w'), ensure_ascii=False, indent=1)
    if len(argv) > 2:
        marks = []
        for d in doors:
            if d['door']:
                marks.append({'at': d['door'], 'kind': 'sure' if d['sure'] else 'guess'})
            marks += [{'at': p, 'kind': 'other'} for p in d['others']]
        json.dump(dict(floor, doors=marks), open(argv[2], 'w'), ensure_ascii=False)
    name = lambda d: d['ref'] or d.get('title')
    print(floor['title'], '| одна сторона', sum(d['sure'] for d in doors), '| спорных', sum(1 for d in doors if d['door'] and not d['sure']),
          '| без двери', [name(d) for d in doors if not d['door']])


if __name__ == '__main__':
    main(sys.argv[1:])
