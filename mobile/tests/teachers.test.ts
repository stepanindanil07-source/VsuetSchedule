import { searchTeachers, teacherLessons, teacherList, type GroupEntry } from '../src/domain/teachers';

let n = 0;
const entry = (over: Partial<GroupEntry>): GroupEntry => ({
  id: `e${n++}`, groupId: 'uits/У-251', groupName: 'У-251', subject: 'Философия', lessonType: 'LECTURE', rawLessonType: 'л.', teacher: 'Иванов И.И.',
  classroom: '329', dayOfWeek: 1, specificDate: null, startTime: '08:00', endTime: '09:35', weekType: 'EVERY_WEEK', subgroupNumber: null, sourceId: 'uits',
  originalText: null, ...over,
});
const names = (list: readonly { name: string }[]) => list.map((t) => t.name);

describe('список преподавателей', () => {
  it('разные записи одного имени объединяются и показываются в одном виде', () => {
    const list = teacherList(['Алексеев Д.В..', 'Алексеев Д.В.', 'Алексеев Д. В', 'Чекмарева_Пол М.С.', 'Чекмарева Пол М.С.'].map((teacher) => entry({ teacher })));
    expect(names(list)).toEqual(['Алексеев Д.В.', 'Чекмарева Пол М.С.']);
  });

  const listOf = (...teachers: Array<string | null>) => names(teacherList(teachers.map((teacher) => entry({ teacher }))));

  it('неполная запись склеивается с единственным подходящим полным именем; двое в одном занятии считаются по отдельности', () => {
    expect(listOf('Абрамова Е.', 'Абрамова Е.Г.', 'Абрамова', 'Помигуев Д.', 'Помигуев Д.А.', 'Попова Л.В., Попова Н.Н.', null, ' ')).toEqual([
      'Абрамова Е.Г.', 'Помигуев Д.А.', 'Попова Л.В.', 'Попова Н.Н.',
    ]);
    expect(listOf('Орлов Е.', 'Орлов Е.Г.', 'Орлов А.А.')).toEqual(['Орлов А.А.', 'Орлов Е.Г.']);
    expect(listOf('Сидоров', 'Сидоров К.')).toEqual(['Сидоров К.']);
  });

  it('если подходящих полных имён несколько, записи без инициалов и с одной буквой стоят отдельно', () => {
    expect(listOf('Васечкин', 'Васечкин В.', 'Васечкин В.Г.', 'Васечкин В.В.')).toEqual(['Васечкин', 'Васечкин В.', 'Васечкин В.В.', 'Васечкин В.Г.']);
  });

  it('с другой буквой не склеивается', () => {
    expect(listOf('Петров А.', 'Петров В.Г.')).toEqual(['Петров А.', 'Петров В.Г.']);
  });

  it('поиск по фамилии: без учёта регистра и «ё», с начала слова раньше, пустой запрос даёт всех', () => {
    const list = teacherList(['Королёва А.А.', 'Ковалев Б.Б.', 'Яковалева В.В.'].map((teacher) => entry({ teacher })));
    expect(names(searchTeachers(list, 'королева'))).toEqual(['Королёва А.А.']);
    expect(names(searchTeachers(list, 'КОВАЛ'))).toEqual(['Ковалев Б.Б.', 'Яковалева В.В.']);
    expect(searchTeachers(list, '')).toHaveLength(3);
    expect(searchTeachers(list, 'сидоров')).toEqual([]);
  });
});

describe('занятия преподавателя', () => {
  const keyOf = (name: string) => teacherList([entry({ teacher: name })])[0].key;

  it('общее занятие нескольких групп это одна строка со списком групп', () => {
    const rows = teacherLessons(
      [
        entry({ groupName: 'У-252', groupId: 'uits/У-252' }),
        entry({ groupName: 'У-251', subject: 'ФИЛОСОФИЯ ', classroom: '329 ' }),
        entry({ groupName: 'У-253', startTime: '09:45', endTime: '11:20' }),
        entry({ groupName: 'У-254', weekType: 'NUMERATOR' }),
        entry({ groupName: 'У-255', classroom: '330' }),
        entry({ teacher: 'Другой Д.Д.' }),
      ],
      keyOf('Иванов И.И.'),
    );
    expect(rows.map((r) => r.groups)).toEqual(expect.arrayContaining([['У-251', 'У-252'], ['У-253'], ['У-254'], ['У-255']]));
    expect(rows).toHaveLength(4);
  });

  it('подгруппа подписана у своей группы; занятие видно у обоих преподавателей, второй назван', () => {
    const shared = [entry({ teacher: 'Иванов И.И., Петров П.П.', subgroupNumber: 2 }), entry({ groupName: 'У-252', teacher: 'Иванов И.И, Петров П. П.' })];
    const [mine] = teacherLessons(shared, keyOf('Иванов И.И.'));
    expect(mine.groups).toEqual(['У-251 (2 подгр.)', 'У-252']);
    expect(mine.entry.teacher).toBe('Петров П.П.');
    expect(mine.entry.subgroupNumber).toBeNull();
    expect(teacherLessons(shared, keyOf('Петров П.П.'))[0].entry.teacher).toBe('Иванов И.И.');
    expect(teacherLessons([entry({})], keyOf('Иванов И.И.'))[0].entry.teacher).toBeNull();
  });

  it('занятия склеенной записи видны под полным именем, и вторым преподавателем назван он же', () => {
    const rows = [
      entry({ teacher: 'Абрамова Е.', groupName: 'У-251' }),
      entry({ teacher: 'Абрамова Е.Г.', groupName: 'У-252' }),
      entry({ teacher: 'Петров П.П., Абрамова Е.', groupName: 'У-251', startTime: '09:45', endTime: '11:20' }),
    ];
    const key = (name: string) => teacherList(rows).find((t) => t.name === name)!.key;
    expect(teacherLessons(rows, key('Абрамова Е.Г.')).map((l) => l.groups)).toEqual([['У-251', 'У-252'], ['У-251']]);
    expect(teacherLessons(rows, key('Петров П.П.'))[0].entry.teacher).toBe('Абрамова Е.Г.');
  });
});
