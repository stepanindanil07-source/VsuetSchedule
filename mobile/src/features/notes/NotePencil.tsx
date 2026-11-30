import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { quietFace, SmallButton } from '../common/components';
import { Text } from '../common/text';
import { useTheme } from '../common/theme';

function PencilIcon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z" />
      <Path d="M13.5 6.5l4 4" />
    </Svg>
  );
}

/** Кнопка заметки в углу карточки: жёлтая, когда заметка есть. Видимая часть 34 точки, зона нажатия 44. */
export function NotePencil({ filled, onPress }: { filled: boolean; onPress: () => void }) {
  const t = useTheme();
  const { face, ink } = filled ? { face: { backgroundColor: t.warningBg, borderWidth: 0, borderColor: t.warningBg }, ink: t.warningText } : quietFace(t);
  return (
    <Pressable testID="note-button" accessibilityRole="button" accessibilityLabel={filled ? 'Изменить заметку' : 'Добавить заметку'} onPress={onPress} style={styles.area}>
      {({ pressed }) => (
        <View testID="note-face" style={[styles.face, face, { borderRadius: Math.min(t.radius.button, 12), opacity: pressed ? 0.6 : 1 }]}>
          <PencilIcon size={17} color={ink} />
        </View>
      )}
    </Pressable>
  );
}

/** Столько строк длинной заметки видно до «Показать всё». */
const LINES = 5;
/** Длиннее этого заметка заняла бы больше пяти строк и на широком экране. */
const LONG = 160;

/** Текст заметки на карточке, не нажимается (правка через карандаш). Длинная свёрнута, чтобы не выталкивать остальные пары. */
export function NoteStrip({ text }: { text: string }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const long = text.length > LONG || text.split('\n').length > LINES;
  return (
    <View testID="note-strip" style={[styles.strip, { borderRadius: Math.min(t.radius.button, 12), backgroundColor: t.warningBg }]}>
      <View style={styles.stripIcon}>
        <PencilIcon size={15} color={t.warningText} />
      </View>
      <View style={styles.stripBody}>
        {/* 0 значит «без ограничения»: Android не снимает свойство, если оно пропало */}
        <Text testID="note-text" numberOfLines={long ? (open ? 0 : LINES) : undefined} style={[styles.stripText, { color: t.warningText }]}>
          {text}
        </Text>
        {long && <SmallButton tone="quiet" label={open ? 'Свернуть' : 'Показать всё'} onPress={() => setOpen(!open)} style={styles.more} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  area: { position: 'absolute', top: 4, right: 4, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  face: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  strip: { flexDirection: 'row', gap: 8, paddingHorizontal: 10, paddingVertical: 8, marginTop: 10 },
  stripIcon: { paddingTop: 2 },
  stripBody: { flex: 1, gap: 4 },
  stripText: { fontSize: 14, lineHeight: 19 },
  more: { alignSelf: 'flex-start' },
});
