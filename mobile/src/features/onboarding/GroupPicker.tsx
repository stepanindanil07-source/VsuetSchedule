import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { subgroupNumbers } from '../../domain/schedule';
import type { GroupRow, UnitRow } from '../../storage/datasetRepo';
import { Backing } from '../common/Backing';
import { Body, Button, Card, Heading, Segmented, Title } from '../common/components';
import { Screen } from '../common/Screen';
import { Text } from '../common/text';
import { useAppStore, useServices, useStoreApi } from '../common/StoreContext';
import { useTheme } from '../common/theme';

/** Подразделение, у которого подключены не все файлы курсов (core-ts/src/sources/registry.ts). */
const PARTLY_CONNECTED = 'zao';

/**
 * Выбор факультета, курса, группы и подгруппы. Данные читаются из локальной базы, интернет не нужен.
 * Курс «не определён» показывается отдельным пунктом: группа с неизвестным курсом не должна пропадать из выбора.
 * При смене группы открывается на прежней с отмеченной подгруппой; «Готово» закреплено внизу, `bottomSpace` отступает от края экрана.
 */
export function GroupPicker({ onDone, initialGroupId, bottomSpace = 0 }: { onDone: () => void; initialGroupId?: string | null; bottomSpace?: number }) {
  const t = useTheme();
  const { datasets } = useServices();
  const store = useStoreApi();
  const [units, setUnits] = useState<UnitRow[] | null>(null);
  const [unitId, setUnitId] = useState<string | null>(null);
  const [courses, setCourses] = useState<Array<number | null>>([]);
  const [course, setCourse] = useState<number | null | undefined>(undefined);
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [group, setGroup] = useState<GroupRow | null>(null);
  const [subgroups, setSubgroups] = useState<number[]>([]);
  const [subgroup, setSubgroup] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [unitsOpen, setUnitsOpen] = useState(true);
  const saved = useAppStore((s) => s.subgroup);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  // после нажатия на группу список докручивается до выбора подгруппы
  const reveal = useRef(false);

  useEffect(() => {
    void datasets.units().then(setUnits);
  }, [datasets]);

  // открыть выбор на прежней группе
  useEffect(() => {
    if (!initialGroupId) return;
    void datasets.group(initialGroupId).then((g) => {
      if (g) {
        setUnitId(g.unitId);
        setCourse(g.course);
        setGroup(g);
        setUnitsOpen(false);
      }
    });
  }, [datasets, initialGroupId]);

  useEffect(() => {
    if (unitId === null) return;
    void datasets.courses(unitId).then(setCourses);
  }, [datasets, unitId]);

  useEffect(() => {
    if (unitId === null || course === undefined) return;
    void datasets.groups(unitId, course).then(setGroups);
  }, [datasets, unitId, course]);

  useEffect(() => {
    // у своей группы подгруппа уже известна, у другой выбирается заново
    setSubgroup(group !== null && group.id === initialGroupId ? saved : null);
    if (group === null) {
      setSubgroups([]);
      return;
    }
    void datasets.entries(group.id).then((entries) => setSubgroups(subgroupNumbers(entries, group.subgroupCount)));
    // сохранённая подгруппа читается в момент выбора группы
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasets, group, initialGroupId]);

  if (units === null) return <ActivityIndicator style={{ marginTop: 40 }} />;

  const save = async (): Promise<void> => {
    if (group === null) return;
    setSaving(true);
    try {
      await store.getState().chooseGroup(group.id, subgroup);
      onDone();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen margin>
    <ScrollView
      testID="picker-scroll"
      ref={list}
      style={styles.list}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      onContentSizeChange={() => {
        if (!reveal.current || subgroups.length === 0) return;
        reveal.current = false;
        list.current?.scrollToEnd({ animated: true });
      }}
    >
      <Backing>
        <Title>Выберите группу</Title>
      </Backing>

      <Section title="Факультет">
        {units
          .filter((u) => unitsOpen || u.id === unitId)
          .map((u) => (
            <Choice
              key={u.id}
              label={u.name}
              selected={u.id === unitId}
              onPress={() => {
                if (u.id === unitId && !unitsOpen) {
                  setUnitsOpen(true); // нажатие на выбранный факультет снова открывает список
                  return;
                }
                setUnitId(u.id);
                setUnitsOpen(false);
                setCourse(undefined);
                setGroup(null);
                setGroups([]);
              }}
            />
          ))}
        {!unitsOpen && (
          <Backing>
            <Body muted>Нажмите на факультет, чтобы выбрать другой.</Body>
          </Backing>
        )}
      </Section>

      {unitId !== null && (
        <Section title="Курс">
          <Segmented
            options={courses.map((c) => ({ label: c === null ? 'Курс не определён' : `${c} курс`, value: c as number | null }))}
            value={course === undefined ? (undefined as unknown as number | null) : course}
            onChange={(c) => { setCourse(c); setGroup(null); }}
          />
          {unitId === PARTLY_CONNECTED && (
            <Backing>
              <Body muted>Расписания остальных курсов пока не подключены, смотрите на сайте вуза.</Body>
            </Backing>
          )}
        </Section>
      )}

      {course !== undefined && unitId !== null && (
        <Section title="Группа">
          <View style={styles.groupGrid}>
            {groups.map((g) => (
              <Pressable
                key={g.id}
                accessibilityRole="button"
                accessibilityState={{ selected: group?.id === g.id }}
                onPress={() => {
                  reveal.current = true;
                  setGroup(g);
                }}
                style={[styles.groupChip, { borderRadius: t.radius.button, backgroundColor: group?.id === g.id ? t.primary : t.card, borderColor: t.border }]}
              >
                <Text style={{ color: group?.id === g.id ? t.onPrimary : t.text, fontWeight: '600', fontSize: 14 }}>{g.name}</Text>
              </Pressable>
            ))}
            {groups.length === 0 && (
              <Backing>
                <Body muted>Групп нет</Body>
              </Backing>
            )}
          </View>
        </Section>
      )}

      {group !== null && subgroups.length > 0 && (
        <Section title="Подгруппа">
          <Segmented options={[{ label: 'Все', value: null as number | null }, ...subgroups.map((n) => ({ label: `${n}`, value: n as number | null }))]} value={subgroup} onChange={setSubgroup} />
          <Backing>
            <Body muted>В расписании группы есть занятия по подгруппам. «Все» покажет занятия всех подгрупп с пометкой.</Body>
          </Backing>
        </Section>
      )}

    </ScrollView>
    <View testID="picker-footer" style={[styles.footer, { paddingBottom: 12 + bottomSpace }]}>
      <Button testID="save-group" label="Готово" onPress={() => void save()} disabled={group === null} busy={saving} />
    </View>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Backing>
        <Heading>{title}</Heading>
      </Backing>
      {children}
    </View>
  );
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress}>
      <Card style={selected ? { borderColor: t.primary, borderWidth: 2 } : undefined}>
        <Text style={{ color: t.text, fontSize: 15, fontWeight: selected ? '700' : '500' }}>{label}</Text>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  content: { padding: 16, gap: 18 },
  footer: { paddingHorizontal: 16, paddingTop: 8 },
  section: { gap: 10 },
  groupGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  groupChip: { minHeight: 44, paddingHorizontal: 14, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
});
