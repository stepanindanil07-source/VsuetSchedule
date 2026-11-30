import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { dayMonth, todayIso, updatedAt } from '../../domain/dates';
import { datedOnly, subgroupNumbers } from '../../domain/schedule';
import { weekTypeLabel } from '../../domain/weeks';
import type { UnitRow } from '../../storage/datasetRepo';
import { Banner, Body, Button, Card, Heading, Segmented } from '../common/components';
import { useAppStore, useServices, useStoreApi } from '../common/StoreContext';
import { Screen } from '../common/Screen';
import { useWeekResolver } from '../common/week';
import { AppearanceCard } from './AppearanceCard';
import { FeedbackButtons } from './SendReport';

export function SettingsScreen({ onChangeGroup }: { onChangeGroup: () => void }) {
  const store = useStoreApi();
  const { datasets } = useServices();
  const group = useAppStore((s) => s.group);
  const entries = useAppStore((s) => s.entries);
  const subgroup = useAppStore((s) => s.subgroup);
  const dataset = useAppStore((s) => s.dataset);
  const override = useAppStore((s) => s.weekOverride);
  const syncing = useAppStore((s) => s.syncing);
  const progress = useAppStore((s) => s.syncProgress);
  const last = useAppStore((s) => s.lastSync);
  const resolve = useWeekResolver();
  const [unit, setUnit] = useState<UnitRow | null>(null);

  useEffect(() => {
    if (group === null) return;
    void datasets.units().then((units) => setUnit(units.find((u) => u.id === group.unitId) ?? null));
  }, [datasets, group]);

  const week = resolve(todayIso());
  const subgroups = group === null ? [] : subgroupNumbers(entries, group.subgroupCount);

  return (
    <Screen margin>
    <ScrollView contentContainerStyle={styles.content}>
      <Card style={styles.card}>
        <Heading>Группа</Heading>
        <Body>
          {group?.name ?? '—'}
          {group?.course ? ` · ${group.course} курс` : ''}
        </Body>
        {unit && <Body muted>{unit.name}</Body>}
        <Button kind="secondary" label="Изменить группу" onPress={onChangeGroup} />
        {subgroups.length > 0 && (
          <>
            <Heading>Подгруппа</Heading>
            <Segmented options={[{ label: 'Все', value: null as number | null }, ...subgroups.map((n) => ({ label: `${n}`, value: n as number | null }))]} value={subgroup} onChange={(v) => void store.getState().setSubgroup(v)} />
          </>
        )}
      </Card>

      <AppearanceCard />

      {/* расписанию только по датам тип недели ни к чему */}
      {!datedOnly(entries) && (
        <Card style={styles.card}>
          <Heading>Числитель и знаменатель</Heading>
          <Body>Сейчас: {weekTypeLabel(week.type)}{week.origin === 'MANUAL' ? ' (указано вручную)' : week.origin === 'CALENDAR' ? ' (по календарю семестра)' : ''}</Body>
          <Segmented
            options={[
              { label: 'Автоматически', value: 'AUTO' },
              { label: 'Сейчас числитель', value: 'NUMERATOR' },
              { label: 'Сейчас знаменатель', value: 'DENOMINATOR' },
            ]}
            value={override === null ? 'AUTO' : override.type}
            onChange={(v) => void store.getState().setWeekType(v === 'AUTO' ? null : v)}
          />
          <Body muted>Если неделя определена неверно, выберите правильную, дальше они будут чередоваться сами.</Body>
        </Card>
      )}

      <Card style={styles.card}>
        <Heading>Обновление расписания</Heading>
        {dataset ? (
          <>
            <Body>Версия расписания: {dataset.datasetVersion}</Body>
            <Body muted>
              Период: {dayMonth(dataset.manifest.academicPeriod.startDate)} – {dayMonth(dataset.manifest.academicPeriod.endDate)} ({dataset.manifest.academicPeriod.academicYear}).
            </Body>
            <Body muted>{`Обновлено ${updatedAt(dataset.generatedAt)}`}</Body>
          </>
        ) : (
          <Body muted>Расписание ещё не загружено.</Body>
        )}
        {/* когда ниже есть плашка, она говорит то же самое */}
        {last && !syncing && !last.usedOfflineCopies && last.outcome !== 'REJECTED' && <Body muted>Последняя проверка: {last.message}</Body>}
        {syncing && <Body muted>{progress ? `Идёт обновление: ${progress.completed}/${progress.total}` : 'Идёт обновление…'}</Body>}
        {last?.usedOfflineCopies && (
          <Banner>
            {last.unreachable ? 'Нет связи с сайтом вуза. Проверьте интернет: расписание на телефоне работает.' : 'Часть файлов не загрузилась. Проверьте интернет: если он работает, не отвечает сайт вуза. Показано сохранённое расписание.'}
          </Banner>
        )}
        {last?.outcome === 'REJECTED' && <Banner>Новое расписание не принято (например, один из файлов не разобрался), поэтому показано прежнее.</Banner>}
        <Button testID="check-updates" label="Проверить обновления" onPress={() => void store.getState().sync(true)} busy={syncing} />
      </Card>

      <Card style={styles.card}>
        <Heading>Нашли ошибку или есть идея?</Heading>
        <Body muted>Напишите боту приложения в Telegram. Если ошибка в расписании, нажмите «Отправить отчёт» и выберите этого бота.</Body>
        <FeedbackButtons />
      </Card>
    </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  card: { gap: 10 },
});
