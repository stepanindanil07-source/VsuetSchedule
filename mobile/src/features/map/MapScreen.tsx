import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { NavigationContext } from '@react-navigation/native';
import { BackHandler, Keyboard, StyleSheet, View, useWindowDimensions } from 'react-native';
import { ACTIVE_PLAN } from '../../plan/activePlan';
import { roomOptions } from '../../plan/areas';
import { instruction, levelLabel, placePoint, planTrip, type Endpoint, type Trip } from '../../plan/navigate';
import { findRooms } from '../../plan/rooms';
import { withPassages } from '../../plan/passages';
import { buildIndex, entryForPlace, entryForRef, searchPlaces, type SearchEntry } from '../../plan/search';
import type { PlanData, PlanRoom, Point } from '../../plan/types';
import { Backing } from '../common/Backing';
import { Banner, Body, Button, cardShape, SmallButton } from '../common/components';
import { Screen } from '../common/Screen';
import { Text } from '../common/text';
import { useTheme } from '../common/theme';
import { PlaceField, Suggestions } from './PlaceField';
import { PlanCanvas } from './PlanCanvas';
import { RoomChooser } from './RoomChooser';
import { useKeyboardOverlap } from './useKeyboardOverlap';
import { useTextScale } from '../common/useTextWidth';

type Field = 'from' | 'to';

/** Выше этого (с поправкой на размер букв) карточка шага и кнопки располагаются свободно. */
const LOW_SCREEN = 660;

/** Аудитория, на которую нажали «На карте» в расписании. */
interface Lesson {
  ref: string;
  entry: SearchEntry | null;
  approximate: boolean;
  /** Номер с припиской части корпуса: какое помещение найдено вместо него. */
  wing?: { name: string; ref: string };
  subject?: string;
}

interface Journey {
  trip: Trip;
  title: string;
}

/**
 * Карта корпуса: выбор «Откуда» и «Куда» (вводом или нажатием на плане) и маршрут по этапам с подтверждением каждого перехода между
 * этажами. Из расписания открывается с подсвеченной аудиторией; если её номер есть в разных местах, сначала спрашивает, куда вести.
 * Данные плана берутся из src/plan/activePlan.ts.
 */
export function MapScreen({ plan = ACTIVE_PLAN, request, unitId }: { plan?: PlanData; request?: { roomRef: string; subject?: string; nonce: number }; unitId?: string }) {
  const t = useTheme();
  const building = plan.buildings[0];
  const floors = useMemo(() => [...building.floors].sort((a, b) => a.level - b.level), [building]);
  const index = useMemo(() => buildIndex(building), [building]);
  const home = (floors.find((f) => f.level === 1) ?? floors[0]).id;

  const [places, setPlaces] = useState<{ from: SearchEntry | null; to: SearchEntry | null }>({ from: null, to: null });
  const [editing, setEditing] = useState<Field | null>(null);
  const [query, setQuery] = useState('');
  const [floorId, setFloorId] = useState(home);
  const [picked, setPicked] = useState<SearchEntry | null>(null);
  const [journey, setJourney] = useState<Journey | null>(null);
  const [step, setStep] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [focus, setFocus] = useState<{ points: readonly Point[]; key: string } | null>(null);
  /** Выбранный вариант, когда номер из расписания есть в разных местах. */
  const [option, setOption] = useState<number | null>(null);
  // повторное нажатие на тот же вариант снова наводит на него камеру
  const shown = useRef(0);

  // новый запрос из расписания: прежний маршрут и выбор сбрасываются
  useEffect(() => {
    if (request === undefined) return;
    const entry = entryForRef(index, plan, request.roomRef);
    const hit = findRooms(plan, request.roomRef)[0];
    const approximate = hit?.approximate === true;
    const wing = hit?.wing === undefined ? undefined : { name: hit.wing, ref: hit.room.ref };
    const variants = entry === null ? null : roomOptions(building, entry.places, request.subject);
    setLesson({ ref: request.roomRef, entry, approximate, wing, subject: request.subject });
    // из разных мест приложение само не выбирает: цель появится только по «Вести сюда»
    setPlaces({ from: null, to: variants === null ? entry : null });
    setOption(variants !== null && variants[0].reason !== null ? 0 : null);
    setJourney(null);
    setStep(0);
    setEditing(null);
    setPicked(null);
    setMessage(null);
    const first = variants === null ? entry?.places[0] : variants[0].places[0];
    if (first) {
      setFloorId(first.floor.id);
      setFocus({ points: [placePoint(first)], key: `lesson:${request.nonce}` });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.nonce, request?.roomRef, request?.subject, index]);

  const variants = useMemo(() => (lesson?.entry ? roomOptions(building, lesson.entry.places, lesson.subject) : null), [building, lesson]);

  // пока открыта клавиатура, подсказки заканчиваются над ней
  const keyboard = useKeyboardOverlap();
  // экран низкий для обычного расположения (маленький телефон или крупные буквы)
  const compact = useWindowDimensions().height / useTextScale() < LOW_SCREEN;

  const floor = floors.find((f) => f.id === floorId) ?? floors[0];
  const leg = journey?.trip.legs[step] ?? null;

  const showStep = (trip: Trip, next: number): void => {
    const target = trip.legs[next];
    setStep(next);
    setFloorId(target.floor.id);
    setFocus({ points: target.points, key: `step:${next}:${target.points.join(';')}` });
  };

  const build = (from: SearchEntry, to: SearchEntry): void => {
    Keyboard.dismiss();
    setPicked(null);
    const found = planTrip(building, from.places, to.places);
    const trip = found === null ? null : withPassages(building, found);
    if (trip === null) {
      setJourney(null);
      setMessage(`Не получается построить маршрут: между «${from.label}» и «${to.label}» на плане прохода нет.`);
      return;
    }
    if (trip.legs.length === 0) {
      setJourney(null);
      setMessage('Вы уже здесь: начало и цель это одно место.');
      return;
    }
    setMessage(null);
    setJourney({ trip, title: `${from.label} → ${to.label}` });
    showStep(trip, 0);
  };

  const choose = (field: Field, entry: SearchEntry): void => {
    // другую цель студент назвал сам: варианты больше не нужны
    if (field === 'to' && variants !== null) setLesson(null);
    const next = { ...places, [field]: entry };
    setPlaces(next);
    setEditing(null);
    setQuery('');
    setPicked(null);
    setMessage(null);
    if (next.from !== null && next.to !== null) {
      build(next.from, next.to);
      return;
    }
    const first = entry.places[0];
    setFloorId(first.floor.id);
    setFocus({ points: [placePoint(first)], key: `pick:${entry.key}:${field}` });
  };

  const open = (field: Field): void => {
    setEditing(field);
    setQuery('');
    setPicked(null);
  };

  const select = (i: number): void => {
    const { floor: on } = variants![i].places[0];
    setOption(i);
    setPlaces((p) => ({ ...p, to: null }));
    setMessage(null);
    setFloorId(on.id);
    shown.current += 1;
    setFocus({ points: variants![i].places.map(placePoint), key: `option:${shown.current}` });
  };

  const lead = (i: number): void => {
    const picks = variants![i].places;
    // цель называется номером, который выбирал студент, а не названием помещения
    const entry: SearchEntry = { key: `spot:${lesson!.ref}:${i}`, label: lesson!.entry!.label, detail: variants![i].label, places: picks };
    setPlaces((p) => ({ ...p, to: entry }));
    if (places.from === null) open('from');
    else build(places.from, entry);
  };

  const finish = (): void => {
    setJourney(null);
    setStep(0);
    setPlaces({ from: null, to: null });
    setLesson(null);
    setFocus(null);
  };

  const suggestions = (): SearchEntry[] => searchPlaces(index, query, 8, unitId === undefined ? undefined : building.deaneries?.[unitId]);

  const cancel = (): void => {
    setJourney(null);
    setStep(0);
    setLesson(null);
  };

  // системная «назад»: сначала закрывает открытое на карте (поиск, шаг маршрута, выбранное место) и только потом уходит с вкладки
  const navigation = useContext(NavigationContext);
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (navigation !== undefined && !navigation.isFocused()) return false;
      if (editing !== null) setEditing(null);
      else if (journey !== null) {
        if (step > 0) showStep(journey.trip, step - 1);
        else cancel();
      } else if (picked !== null) setPicked(null);
      else return false;
      return true;
    });
    return () => subscription.remove();
  });

  // что подсветить на показанном этаже
  const roomsOn = (list: readonly Endpoint[]): PlanRoom[] => list.flatMap((p) => ('room' in p && p.floor === floor ? [p.room] : []));
  // варианты под планом: пока не названы и «Откуда», и «Куда»
  const choosing = variants !== null && editing === null && (places.from === null || places.to === null);
  const offered = choosing ? (option === null ? variants.flatMap((v) => v.places) : variants[option].places) : null;
  const goal = journey ? [journey.trip.target] : (offered ?? places.to?.places ?? []);
  // начало отмечается, когда это одно помещение (или соседние двойники), а не «ближайший туалет» из разных мест
  const origin = journey ? [journey.trip.start] : places.from && (places.from.places.length === 1 || places.from.key.startsWith('room:')) ? places.from.places.slice(0, 1) : [];
  const originEntrance = origin.flatMap((p) => ('entrance' in p && p.floor === floor ? [p.entrance] : []))[0] ?? null;

  const canvas = (
    <PlanCanvas
      building={building}
      floor={floor}
      targets={roomsOn(goal)}
      start={roomsOn(origin)[0] ?? null}
      startEntrance={originEntrance}
      route={leg !== null && leg.floor === floor ? leg.points : null}
      focus={focus}
      onPick={(place) => {
        if (journey === null) setPicked(entryForPlace(index, place));
      }}
      onFloor={setFloorId}
    />
  );
  if (journey !== null && leg !== null) {
    const last = leg.end.kind === 'arrive';
    const forward = <Button label={last ? 'Я на месте' : 'Выполнено'} onPress={() => (last ? finish() : showStep(journey.trip, step + 1))} />;
    const back = step > 0 && <SmallButton label={compact ? '‹ Назад' : '‹ Предыдущий шаг'} accessibilityLabel="‹ Предыдущий шаг" onPress={() => showStep(journey.trip, step - 1)} />;
    const stop = <SmallButton label={compact ? 'Отмена' : 'Отменить маршрут'} accessibilityLabel="Отменить маршрут" onPress={cancel} />;
    return (
      <Screen style={[styles.screen, compact && styles.tight]}>
        <Backing style={styles.head}>
          <Text style={{ color: t.text, fontSize: compact ? 15 : 17, fontWeight: '700' }}>{journey.title}</Text>
          <Body muted>{`Шаг ${step + 1} из ${journey.trip.legs.length} · ${leg.floor.title}`}</Body>
        </Backing>
        {canvas}
        <View style={[styles.card, cardShape(t), compact && styles.low]}>
          <Text style={{ color: t.text, fontSize: compact ? 15 : 18, fontWeight: '700' }}>{instruction(leg)}</Text>
          {leg.floor !== floor && <Body muted>{`Сейчас показан другой этаж: линия этого шага на ${levelLabel(leg.floor.level)} этаже.`}</Body>}
          {compact ? (
            // на низком экране кнопки в одну строку: иначе плану не остаётся места
            <View testID="step-row" style={styles.stepRow}>
              {back}
              <View style={styles.forward}>{forward}</View>
              {stop}
            </View>
          ) : (
            <>
              {forward}
              <View style={styles.links}>
                {back}
                {stop}
              </View>
            </>
          )}
        </View>
      </Screen>
    );
  }

  // открыто из расписания и маршрут ещё не просили: только аудитория на плане и кнопка
  const showing = lesson !== null && lesson.entry !== null && places.from === null && editing === null;
  const here = lesson?.entry ? roomsOn(lesson.entry.places) : [];

  return (
    <Screen ref={keyboard.ref} style={[styles.screen, editing !== null && { paddingBottom: 12 + keyboard.overlap }]}>
      {showing && variants !== null ? null : showing ? (
        <Backing style={styles.head}>
          <Text style={{ color: t.text, fontSize: 18, fontWeight: '700' }}>{lesson.entry!.label}</Text>
          <Body muted>
            {`${building.name}, ${floor.title}`}
            {here.length > 1 ? `. На плане ${here.length} помещения с таким номером, подсвечены все` : ''}
          </Body>
        </Backing>
      ) : (
        <>
          <PlaceField testID="field-from" label="Откуда" value={places.from} editing={editing === 'from'} query={query} onOpen={() => open('from')} onQuery={setQuery} onClose={() => setEditing(null)} />
          <PlaceField testID="field-to" label="Куда" value={places.to} editing={editing === 'to'} query={query} onOpen={() => open('to')} onQuery={setQuery} onClose={() => setEditing(null)} />
        </>
      )}

      {editing !== null ? (
        <Suggestions entries={suggestions()} query={query} onChoose={(entry) => choose(editing, entry)} />
      ) : (
        <>
          {showing && lesson.approximate && <Banner tone="info">{`В расписании аудитория «${lesson.ref}», на плане найдена «${lesson.entry!.label}». Это вероятное совпадение: проверьте номер на двери.`}</Banner>}
          {showing && lesson.wing && <Banner tone="info">{`В расписании «${lesson.ref}»: это аудитория ${lesson.wing.ref}, часть «${lesson.wing.name}».`}</Banner>}
          {lesson !== null && lesson.entry === null && <Banner>{`Аудитория «${lesson.ref}» пока не размечена на плане.`}</Banner>}
          {message !== null && <Banner>{message}</Banner>}
          {canvas}
          {picked !== null && (
            <View style={[styles.card, cardShape(t)]}>
              <Text style={{ color: t.text, fontSize: 16, fontWeight: '700' }}>{picked.label}</Text>
              <Body muted>{picked.detail}</Body>
              <View style={styles.row}>
                <View style={styles.grow}>
                  <Button kind="secondary" label="Отсюда" onPress={() => choose('from', picked)} />
                </View>
                <View style={styles.grow}>
                  <Button label="Сюда" onPress={() => choose('to', picked)} />
                </View>
              </View>
              <SmallButton label="Закрыть" onPress={() => setPicked(null)} style={styles.close} />
            </View>
          )}
          {picked === null && choosing && <RoomChooser title={lesson!.entry!.label} options={variants} selected={option} onSelect={select} onLead={lead} />}
          {picked === null && !choosing && showing && <Button label="Построить маршрут" onPress={() => open('from')} />}
          {picked === null && !showing && places.from !== null && places.to !== null && <Button label="Построить маршрут" onPress={() => build(places.from!, places.to!)} />}
          {picked === null && !choosing && !showing && (
            <Backing>
              <Body muted>Выберите «Откуда» и «Куда» или нажмите нужное место на плане.</Body>
            </Backing>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 12, gap: 8 },
  tight: { padding: 8, gap: 6 },
  low: { padding: 10, gap: 6 },
  stepRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8 },
  forward: { flexGrow: 1, minWidth: 130 },
  head: { gap: 2 },
  card: { padding: 14, gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1 },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 10 },
  close: { alignSelf: 'center' },
});
