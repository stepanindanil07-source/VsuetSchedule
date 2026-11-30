import { useContext, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { dayMonth, weekdayOf, weekdayShort } from '../../domain/dates';
import { joinedText, targetOf, type LessonNote, type NoteTarget } from '../../domain/notes';
import { lessonTypeLabel, readableSubject } from '../../domain/schedule';
import type { EntryRow } from '../../storage/datasetRepo';
import { Banner, cardShape, Heading, SmallButton } from '../common/components';
import { useStoreApi } from '../common/StoreContext';
import { Text, TextInput } from '../common/text';
import { solid, useTheme } from '../common/theme';
import { useKeyboardOverlap } from '../map/useKeyboardOverlap';

type Choice = 'this' | 'next';

export interface NoteRequest {
  /** Пара (или прежняя пара изменившейся заметки), у которой открыто окно. */
  source: NoteTarget;
  /** Заметки этой пары: их заменяет всё, что сохранено или удалено здесь. */
  current: LessonNote[];
  next: { date: string; entry: EntryRow } | null;
  /** Что уже записано на следующей паре. */
  nextNotes: LessonNote[];
  initial: Choice;
  /** Пара изменилась в расписании. */
  changed: boolean;
}

export const shortDate = (date: string): string => `${weekdayShort(weekdayOf(date)).toLowerCase()}, ${dayMonth(date)}`;

/** Окно заметки снизу экрана: текст, выбор «эта пара» или «следующая», удаление. */
export function NoteEditor({ request, onClose, onMoved }: { request: NoteRequest; onClose: () => void; onMoved?: (date: string) => void }) {
  const t = useTheme();
  const store = useStoreApi();
  const insets = useContext(SafeAreaInsetsContext);
  const keyboard = useKeyboardOverlap();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [opened] = useState(() => ({ text: joinedText(request.current), choice: (request.next === null ? 'this' : request.initial) as Choice }));
  const [text, setText] = useState(opened.text);
  const [choice, setChoice] = useState<Choice>(opened.choice);
  /** Нажали «назад» с несохранёнными изменениями: окно спрашивает, что с ними сделать. */
  const [asking, setAsking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const { source, current, next } = request;
  const ids = current.map((n) => n.id);
  // что уже есть на выбранной паре, помимо открытых здесь заметок
  const kept = choice === 'next' ? request.nextNotes.filter((n) => !ids.includes(n.id)) : [];
  const empty = text.trim() === '';
  // перенос пустой новой заметки на другую пару ничего не меняет
  const changed = text.trim() !== opened.text.trim() || (current.length > 0 && choice !== opened.choice);

  /** Системная «назад»: набранное не стирается молча. Повторная «назад» возвращает к тексту. */
  const back = (): void => {
    if (busy) return;
    if (asking) return setAsking(false);
    if (!changed) return onClose();
    Keyboard.dismiss();
    setAsking(true);
  };

  /** Окно закрывается только после удачной записи: набранный текст не теряется. */
  const apply = async (action: () => Promise<void>, message: string): Promise<void> => {
    setBusy(true);
    setFailure(null);
    try {
      await action();
      onClose();
    } catch {
      setFailure(message);
      setBusy(false);
    }
  };

  const save = (): Promise<void> => {
    setAsking(false);
    const target = choice === 'next' && next !== null ? targetOf(next.entry, next.date) : source;
    const full = [joinedText(kept), text.trim()].filter(Boolean).join('\n');
    const write = async (): Promise<void> => {
      await store.getState().saveNote({ ...target, text: full }, [...ids, ...kept.map((n) => n.id)]);
      // заметка ушла на другую пару: на открытом экране её не видно
      if (target !== source) onMoved?.(target.date);
    };
    return apply(write, 'Не получилось сохранить заметку. Попробуйте ещё раз.');
  };

  const remove = (): Promise<void> | void => {
    if (!confirming) return setConfirming(true);
    return apply(() => store.getState().removeNotes(ids), 'Не получилось удалить заметку. Попробуйте ещё раз.');
  };

  const type = lessonTypeLabel(source.lessonType) || (source.rawLessonType ?? '');

  return (
    <Modal
      testID="note-modal"
      visible
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={back}
      // autoFocus внутри окна на Android не открывает клавиатуру: курсор ставится, когда окно уже на экране
      onShow={() => {
        setTimeout(() => input.current?.focus(), 100);
      }}
    >
      <View ref={keyboard.ref} style={[styles.dim, { paddingBottom: keyboard.overlap }]}>
        <View testID="note-sheet" style={[styles.sheet, cardShape(t), { backgroundColor: solid(t.card) }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: 16 + (keyboard.overlap > 0 ? 0 : (insets?.bottom ?? 0)) }]}>
            <Text style={[styles.title, { color: t.text }]}>Заметка к паре</Text>
            <Text style={[styles.subtitle, { color: t.muted }]}>{[readableSubject(source.groupId, source.subject), type].filter(Boolean).join(' · ')}</Text>
            <TextInput
              testID="note-input"
              accessibilityLabel="Текст заметки"
              placeholder="Что не забыть"
              placeholderTextColor={t.muted}
              value={text}
              onChangeText={setText}
              ref={input}
              multiline
              cursorColor={t.primary}
              style={[styles.input, { borderRadius: t.radius.button, borderColor: t.primary, color: t.text }]}
            />
            <Heading>Показать на паре</Heading>
            <View style={styles.choices}>
              <Option title={request.changed ? 'Оставить здесь' : 'Эта пара'} detail={shortDate(source.date)} selected={choice === 'this'} onPress={() => setChoice('this')} />
              <Option title="Следующая" detail={next === null ? 'нет в расписании' : shortDate(next.date)} selected={choice === 'next'} disabled={next === null} onPress={() => setChoice('next')} />
            </View>
            {kept.length > 0 && <Banner tone="info">{`На этой паре уже есть заметка: «${joinedText(kept)}». Новый текст добавится к ней.`}</Banner>}
            {failure !== null && <Banner>{failure}</Banner>}
            {asking ? (
              <>
                <Text style={[styles.question, { color: t.text }]}>{empty ? 'Закрыть без сохранения?' : 'Сохранить изменения?'}</Text>
                <View style={styles.actions}>
                  <SmallButton tone="danger" label="Не сохранять" onPress={onClose} />
                  <View style={styles.main}>
                    <SmallButton tone="quiet" label="Вернуться" onPress={() => setAsking(false)} />
                    {!empty && <SmallButton tone="primary" label="Сохранить" onPress={() => void save()} />}
                  </View>
                </View>
              </>
            ) : (
              <View style={styles.actions}>
                {current.length > 0 && <SmallButton tone="danger" label={confirming ? 'Точно удалить?' : 'Удалить'} disabled={busy} onPress={() => void remove()} />}
                <View style={styles.main}>
                  <SmallButton tone="quiet" label="Отмена" onPress={onClose} />
                  <SmallButton tone="primary" label="Сохранить" disabled={busy || empty} onPress={() => void save()} />
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Option({ title, detail, selected, disabled, onPress }: { title: string; detail: string; selected: boolean; disabled?: boolean; onPress: () => void }) {
  const t = useTheme();
  const ink = selected ? t.onPrimary : t.outline !== null ? t.text : t.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${detail}`}
      accessibilityState={{ selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.option,
        { borderRadius: t.radius.button, borderWidth: 0, borderStyle: 'solid', backgroundColor: selected ? t.primary : t.accent, opacity: disabled ? 0.45 : 1 },
        t.outline !== null && { borderWidth: 1.5, borderColor: selected ? t.primary : t.outline, borderStyle: t.dashed && !selected ? 'dashed' : 'solid', backgroundColor: selected ? t.primary : t.card },
      ]}
    >
      <Text style={[styles.optionTitle, { color: ink }]}>{title}</Text>
      <Text style={[styles.optionDetail, { color: ink }]}>{detail}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dim: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(10, 14, 24, 0.55)' },
  sheet: { maxHeight: '88%', borderBottomLeftRadius: 0, borderBottomRightRadius: 0, overflow: 'hidden' },
  content: { padding: 18, gap: 10 },
  title: { fontSize: 19, fontWeight: '700' },
  subtitle: { fontSize: 14, marginTop: -6 },
  input: { borderWidth: 1.5, minHeight: 88, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, lineHeight: 21, textAlignVertical: 'top' },
  choices: { flexDirection: 'row', gap: 8 },
  option: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 8 },
  optionTitle: { fontSize: 14, fontWeight: '700' },
  optionDetail: { fontSize: 12.5, textAlign: 'center' },
  question: { fontSize: 16, fontWeight: '700', marginTop: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 4 },
  main: { flexDirection: 'row', gap: 8, marginLeft: 'auto' },
});
