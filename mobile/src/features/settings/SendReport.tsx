import { useState } from 'react';
import { Share, View } from 'react-native';
import { Banner, Button } from '../common/components';
import { useAppStore, useServices } from '../common/StoreContext';
import { buildReport } from './report';

/** Кнопка «Отправить отчёт»: собирает отчёт и отдаёт его системному окну «Поделиться». */
export function SendReportButton() {
  const { app } = useServices();
  const dataset = useAppStore((s) => s.dataset);
  const [failed, setFailed] = useState(false);

  const send = async (): Promise<void> => {
    setFailed(false);
    try {
      await Share.share({ message: await buildReport(app, dataset) });
    } catch {
      setFailed(true);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <Button kind="secondary" label="Отправить отчёт" onPress={() => void send()} />
      {failed && <Banner>Не получилось открыть отправку. Попробуйте ещё раз.</Banner>}
    </View>
  );
}
