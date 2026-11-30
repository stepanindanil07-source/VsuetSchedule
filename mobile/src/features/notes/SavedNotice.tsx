import { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { cardShape } from '../common/components';
import { Text } from '../common/text';
import { solid, useTheme } from '../common/theme';

const SHOWN_MS = 4000;

/**
 * Строка внизу экрана после заметки, ушедшей на другую пару: иначе после сохранения на экране ничего не меняется. Пропадает сама или
 * по нажатию.
 */
export function SavedNotice({ text, onHide }: { text: string; onHide(): void }) {
  const t = useTheme();
  useEffect(() => {
    const timer = setTimeout(onHide, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [text, onHide]);
  return (
    <Pressable testID="saved-notice" accessibilityRole="alert" accessibilityLiveRegion="polite" onPress={onHide} style={[styles.notice, cardShape(t), { backgroundColor: solid(t.card), borderColor: t.primary, borderWidth: 1.5 }]}>
      <Text style={[styles.text, { color: t.text }]}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  notice: { position: 'absolute', left: 16, right: 16, bottom: 12, minHeight: 48, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 10 },
  text: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
});
