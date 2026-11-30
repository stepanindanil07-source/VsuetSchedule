import { useState, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { numericDate, todayIso } from '../../domain/dates';
import { bundledDocuments, expiredUntil, remoteDocuments, type Line, type PackDocument } from '../../domain/documents';
import { Backing } from '../common/Backing';
import { Banner, Body, Card, Heading, SmallButton, Title } from '../common/components';
import { Screen } from '../common/Screen';
import { useAppStore, useServices, useStoreApi } from '../common/StoreContext';
import { Text } from '../common/text';
import { useTheme } from '../common/theme';
import { DocumentRow } from './DocumentRow';
import { EmptyScreen, NOT_FOUND } from './EmptyScreen';
import type { DocRoute } from './routes';

/** «Куда идти», за которым стоит деканат своего факультета (а не любого, как при переводе из другого вуза). */
const OWN_DEANERY = /деканат своего факультета|декану факультета/i;

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/;
/** Адрес сайта вместе с двоеточием перед ним: в подписи он не читается, его открывает кнопка. */
const SITE = /:?\s*(https?:\/\/[^\s)]+)/;

/** Что сделать в одной ситуации: куда идти, шаги с отметками, вложения, сроки, бланки и дата проверки. Пустые части не показываются. */
export function SituationScreen({ situationId, onOpen, onShowDeanery }: {
  situationId: string;
  onOpen(route: DocRoute): void;
  /** Показать на карте деканат своего факультета; нет, если его кабинет неизвестен. */
  onShowDeanery?: () => void;
}) {
  const t = useTheme();
  const store = useStoreApi();
  const pack = useServices().documents?.pack;
  const checked = useAppStore((s) => s.docChecks[situationId]);
  const [problem, setProblem] = useState<string | null>(null);
  const situation = pack?.situations.find((s) => s.id === situationId);
  if (pack === undefined || situation === undefined) return <EmptyScreen text={NOT_FOUND} />;

  const today = todayIso();
  const expired = expiredUntil(situation, today);
  const forms = bundledDocuments(pack, situation.formIds);
  const related = bundledDocuments(pack, situation.relatedDocumentIds);
  // положение ситуации первым; оно же может быть названо и среди связанных
  const official = remoteDocuments(pack, [...new Set([situation.regulationId, ...situation.relatedDocumentIds].filter((id): id is string => id !== null))]);
  // документы матпомощи зависят от категории: кнопка поиска стоит сверху и под списком «Что приложить»
  const byCategory = pack.aidFormId !== null && situation.formIds.includes(pack.aidFormId);
  const email = situation.submitTo?.match(EMAIL)?.[0];
  const site = situation.sourceRef.match(SITE)?.[1];
  const source = situation.sourceRef.replace(SITE, '');
  const follow = (address: string, failed: string): void => {
    setProblem(null);
    void Linking.openURL(address).catch(() => setProblem(failed));
  };
  const findCategory = <SmallButton label="Найти свою категорию" onPress={() => onOpen({ name: 'Aid' })} style={styles.start} />;

  return (
    <Screen margin>
    <ScrollView contentContainerStyle={styles.content}>
      {expired !== null && (
        <View style={[styles.expired, { borderRadius: t.radius.button, backgroundColor: t.warningBg }]}>
          <Text style={[styles.expiredTitle, { color: t.warningText }]}>Срок действия истёк</Text>
          <Text style={[styles.text, { color: t.warningText }]}>{`Часть сведений действовала до ${numericDate(expired)}. Уточните в деканате.`}</Text>
        </View>
      )}
      <Backing style={styles.head}>
        <Title>{situation.title}</Title>
        <Body>{situation.summary}</Body>
      </Backing>
      {byCategory && findCategory}

      {situation.submitTo !== null && (
        <Part title="Куда идти">
          {/* адрес из текста можно выделить и скопировать */}
          <Body selectable>{situation.submitTo}</Body>
          {email !== undefined && (
            <SmallButton
              label="Написать письмо"
              accessibilityLabel={`Написать письмо на ${email}`}
              onPress={() => follow(`mailto:${email}`, 'Не нашлось программы для писем. Адрес можно выделить и скопировать.')}
              style={styles.start}
            />
          )}
          {onShowDeanery !== undefined && OWN_DEANERY.test(situation.submitTo) && (
            <SmallButton label="На карте" accessibilityLabel="Показать деканат на карте" onPress={onShowDeanery} style={styles.start} />
          )}
        </Part>
      )}
      {situation.steps.length > 0 && (
        <Part title="Что сделать">
          {situation.steps.map((step) => {
            const done = checked?.includes(step) ?? false;
            return (
              <Pressable
                key={step}
                accessibilityRole="checkbox"
                accessibilityLabel={step}
                accessibilityState={{ checked: done }}
                onPress={() => void store.getState().toggleStep(situationId, step)}
                style={styles.step}
              >
                <View style={[styles.box, { borderColor: done ? t.primary : t.muted, backgroundColor: done ? t.primary : t.card, borderRadius: Math.min(t.radius.button, 6) }]}>
                  <Text style={[styles.tick, { color: done ? t.onPrimary : t.card }]}>✓</Text>
                </View>
                <Text style={[styles.text, styles.grow, { color: done ? t.muted : t.text }]}>{step}</Text>
              </Pressable>
            );
          })}
        </Part>
      )}
      {situation.attachments.length > 0 && (
        <Part title="Что приложить" testID="attachments">
          {situation.attachments.map((a) => (
            <Body key={a}>{situation.attachments.length > 1 ? `• ${a}` : a}</Body>
          ))}
          {byCategory && findCategory}
        </Part>
      )}
      <Lines title="Сроки" lines={situation.deadlines} today={today} />
      <Lines title="Важно" lines={situation.notes} today={today} />
      <Files title="Бланк" docs={forms} />
      <Files title="Образцы и перечни" docs={related} />
      <Files title="Положение и приказы" docs={official} />

      {problem !== null && <Banner>{problem}</Banner>}
      {site !== undefined && (
        <SmallButton label="Открыть на сайте" accessibilityLabel={`Открыть на сайте: ${site}`} onPress={() => follow(site, 'Не получилось открыть сайт.')} style={styles.start} />
      )}
      <Backing style={styles.head}>
        <Text style={[styles.small, { color: t.muted }]}>{`Проверено ${numericDate(pack.verified)} · ${source}`}</Text>
        <Text style={[styles.small, { color: t.muted }]}>Справочная информация, требования уточняйте в деканате.</Text>
      </Backing>
    </ScrollView>
    </Screen>
  );
}

function Part({ title, testID, children }: { title: string; testID?: string; children: ReactNode }) {
  return (
    <Card testID={testID} style={styles.part}>
      <Heading>{title}</Heading>
      {children}
    </Card>
  );
}

/** Строки сроков и важного: с источником и датой окончания; просроченная зачёркнута. */
function Lines({ title, lines, today }: { title: string; lines: Line[]; today: string }) {
  const t = useTheme();
  if (lines.length === 0) return null;
  return (
    <Part title={title}>
      {lines.map((l) => {
        const gone = l.validUntil !== undefined && today > l.validUntil;
        const caption = [l.source, l.validUntil === undefined ? undefined : `действует до ${numericDate(l.validUntil)}`].filter(Boolean).join(', ');
        return (
          <View key={l.text}>
            {/* стиль задан всегда: Android не снимает зачёркивание, если свойство пропало */}
            <Text style={[styles.text, { color: gone ? t.muted : t.text, textDecorationLine: gone ? 'line-through' : 'none' }]}>{l.text}</Text>
            {caption !== '' && <Text style={[styles.small, { color: gone ? t.errorText : t.muted, fontWeight: gone ? '700' : '400' }]}>{caption}</Text>}
          </View>
        );
      })}
    </Part>
  );
}

function Files({ title, docs }: { title: string; docs: PackDocument[] }) {
  if (docs.length === 0) return null;
  return (
    <Part title={title}>
      {docs.map((doc) => (
        <DocumentRow key={doc.id} doc={doc} />
      ))}
    </Part>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  head: { gap: 6 },
  start: { alignSelf: 'flex-start' },
  part: { gap: 8 },
  expired: { padding: 12, gap: 2 },
  expiredTitle: { fontSize: 15, fontWeight: '700' },
  text: { fontSize: 15, lineHeight: 21 },
  small: { fontSize: 13, lineHeight: 18 },
  grow: { flex: 1 },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 44, paddingVertical: 4 },
  box: { width: 22, height: 22, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 13, lineHeight: 16, fontWeight: '700' },
});
