import { useState } from 'react';
import { Linking, Share, StyleSheet, View } from 'react-native';
import { Banner, SmallButton } from '../common/components';
import { useAppStore, useServices } from '../common/StoreContext';
import { buildReport } from './report';

/** Бот, который принимает ошибки и идеи (telegram-bot/). Сначала само приложение Telegram, без него ссылка в браузере. */
const BOT = 'vsuet_pocket_bot';
const BOT_LINKS = [`tg://resolve?domain=${BOT}`, `https://t.me/${BOT}`];

async function openBot(): Promise<void> {
  try {
    await Linking.openURL(BOT_LINKS[0]);
  } catch {
    await Linking.openURL(BOT_LINKS[1]);
  }
}

/** «Написать боту» и «Отправить отчёт»: отчёт собирается и отдаётся системному окну «Поделиться». */
export function FeedbackButtons() {
  const { app } = useServices();
  const dataset = useAppStore((s) => s.dataset);
  const [problem, setProblem] = useState<string | null>(null);

  const attempt = async (action: () => Promise<unknown>, failed: string): Promise<void> => {
    setProblem(null);
    try {
      await action();
    } catch {
      setProblem(failed);
    }
  };
  const write = () => attempt(openBot, `Не получилось открыть Telegram. Найдите в нём бота @${BOT}.`);
  const send = () => attempt(async () => Share.share({ message: await buildReport(app, dataset) }), 'Не получилось открыть отправку. Попробуйте ещё раз.');

  return (
    <View style={styles.column}>
      <View style={styles.row}>
        <SmallButton label="Написать боту" onPress={() => void write()} />
        <SmallButton label="Отправить отчёт" onPress={() => void send()} />
      </View>
      {problem !== null && <Banner>{problem}</Banner>}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
