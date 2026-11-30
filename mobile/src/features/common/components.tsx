import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from './text';
import { useTheme, type Theme } from './theme';

/**
 * Форма и тень карточки в этой теме. Все свойства задаются в каждой теме явно: Android не сбрасывает пунктир, если свойство просто
 * пропало из стиля.
 */
export const cardShape = (t: Theme): ViewStyle => ({
  backgroundColor: t.card,
  borderColor: t.border,
  borderRadius: t.radius.card,
  borderWidth: t.dashed ? 1.5 : t.outline !== null ? 1 : StyleSheet.hairlineWidth,
  borderStyle: t.dashed ? 'dashed' : 'solid',
  boxShadow: t.cardShadow ?? [],
});

export function Card({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const t = useTheme();
  return <View testID={testID} style={[styles.card, cardShape(t), style]}>{children}</View>;
}

/** Подзаголовок раздела: мелкий, заглавными. */
export function Heading({ children }: { children: string }) {
  const t = useTheme();
  return <Text style={[styles.heading, { color: t.muted }]}>{children}</Text>;
}

export function Title({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <Text style={[styles.title, { color: t.text }]}>{children}</Text>;
}

export function Body({ children, muted, style, selectable }: { children: ReactNode; muted?: boolean; style?: StyleProp<ViewStyle>; selectable?: boolean }) {
  const t = useTheme();
  return <Text selectable={selectable} style={[styles.body, { color: muted ? t.muted : t.text }, style as never]}>{children}</Text>;
}

export function Button({ label, onPress, kind = 'primary', disabled, busy, testID }: { label: string; onPress: () => void; kind?: 'primary' | 'secondary'; disabled?: boolean; busy?: boolean; testID?: string }) {
  const t = useTheme();
  const primary = kind === 'primary';
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      // название задано всегда: без него Android оставляет кнопке описание «busy» и после окончания работы
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { borderRadius: t.radius.button, borderWidth: 0, borderStyle: 'solid', backgroundColor: primary ? t.primary : t.accent, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        !primary && t.outline !== null && { backgroundColor: t.card, borderWidth: 1.5, borderColor: t.outline, borderStyle: t.dashed ? 'dashed' : 'solid' },
      ]}
    >
      {busy ? <ActivityIndicator color={primary ? t.onPrimary : t.primary} /> : <Text style={[styles.buttonText, { color: primary ? t.onPrimary : t.primary }]}>{label}</Text>}
    </Pressable>
  );
}

/** Мягкая заливка с контуром темы, если он ей нужен. Рамка задана всегда. */
const softFace = (t: Theme): ViewStyle => ({ backgroundColor: t.soft.background, borderWidth: t.softEdge === null ? 0 : 1.2, borderColor: t.softEdge ?? t.soft.background });

/**
 * Вид кнопки, которая не должна спорить с соседней. Обычно это мягкая заливка; в темах, где она совпадает с цветом главной кнопки,
 * контур на фоне карточки. Рамка задана всегда: Android не сбрасывает свойство, если оно пропало из стиля.
 */
export function quietFace(t: Theme): { face: ViewStyle; ink: string } {
  if (t.soft.background !== t.primary) return { face: softFace(t), ink: t.soft.ink };
  return { face: { backgroundColor: t.card, borderWidth: 1.5, borderColor: t.outline ?? t.primary }, ink: t.text };
}

/**
 * Небольшая кнопка для второстепенного действия: видна как кнопка, но не спорит с главной; зона нажатия не меньше 44 точек.
 * `primary` выделяет главное действие маленького окна, `quiet` отступает рядом с ним, `danger` удаление.
 */
export function SmallButton({ label, onPress, testID, accessibilityLabel, style, tone = 'soft', disabled }: { label: string; onPress: () => void; testID?: string; accessibilityLabel?: string; style?: StyleProp<ViewStyle>; tone?: 'soft' | 'primary' | 'quiet' | 'danger'; disabled?: boolean }) {
  const t = useTheme();
  const flat = (backgroundColor: string, borderColor = backgroundColor, borderWidth = 0): ViewStyle => ({ backgroundColor, borderColor, borderWidth });
  const { face, ink } =
    tone === 'quiet' ? quietFace(t)
    : tone === 'primary' ? { face: flat(t.primary), ink: t.onPrimary }
    : tone === 'danger' ? { face: flat(t.card, t.errorText, 1), ink: t.errorText }
    : { face: softFace(t), ink: t.soft.ink };
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} style={[styles.smallArea, style]}>
      {({ pressed }) => (
        <View testID="button-face" style={[styles.smallFace, face, { borderRadius: t.radius.button, opacity: disabled ? 0.45 : pressed ? 0.6 : 1 }]}>
          <Text style={[styles.smallText, { color: ink }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

/**
 * Строка выбора из нескольких вариантов (числитель/знаменатель, подгруппа); `stretch` делит ширину между ними поровну, `fill`
 * растягивает их на всю ширину внутри карточки, не ломая названия. `disabled`: строка бледная и не нажимается.
 */
export function Segmented<T extends string | number | null>({ options, value, onChange, stretch, fill, disabled }: { options: Array<{ label: string; value: T }>; value: T; onChange: (value: T) => void; stretch?: boolean; fill?: boolean; disabled?: boolean }) {
  const t = useTheme();
  // переключатель во всю ширину лежит прямо на фоне
  const idle = stretch ? t.segmentIdle : null;
  return (
    <View style={[styles.segmented, stretch && styles.nowrap]}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled: !!disabled }}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            style={[
              styles.segment,
              stretch && styles.half,
              fill && styles.fill,
              // прозрачность задана всегда: Android не сбрасывает пропавшие свойства
              { opacity: disabled ? 0.4 : 1 },
              { borderRadius: t.radius.button, borderWidth: 0, borderStyle: 'solid', backgroundColor: selected ? t.primary : (idle?.background ?? t.accent) },
              t.outline !== null && {
                borderWidth: 1.5,
                borderColor: selected ? t.primary : t.outline,
                borderStyle: t.dashed && !selected ? 'dashed' : 'solid',
                backgroundColor: selected ? t.primary : t.card,
              },
            ]}
          >
            <Text style={{ color: selected ? t.onPrimary : idle !== null ? idle.ink : t.outline !== null ? t.text : t.primary, fontWeight: '600', fontSize: stretch ? 16 : 14, textTransform: t.caps ? 'uppercase' : 'none' }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Banner({ children, tone = 'warning' }: { children: ReactNode; tone?: 'warning' | 'info' }) {
  const t = useTheme();
  return (
    <View style={[styles.banner, { borderRadius: t.radius.button, backgroundColor: tone === 'warning' ? t.warningBg : t.accent }]}>
      <Text style={{ color: tone === 'warning' ? t.warningText : t.text, fontSize: 14, lineHeight: 20 }}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 14 },
  heading: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', marginTop: 4 },
  title: { fontSize: 24, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 21 },
  button: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  buttonText: { fontSize: 16, fontWeight: '600' },
  segmented: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  segment: { minHeight: 40, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  nowrap: { flexWrap: 'nowrap' },
  half: { flex: 1, minHeight: 48 },
  fill: { flexGrow: 1, paddingHorizontal: 8 },
  smallArea: { minHeight: 44, justifyContent: 'center' },
  smallFace: { minHeight: 34, paddingHorizontal: 12, paddingVertical: 4, alignItems: 'center', justifyContent: 'center' },
  smallText: { fontSize: 13, fontWeight: '700' },
  banner: { padding: 12 },
});
