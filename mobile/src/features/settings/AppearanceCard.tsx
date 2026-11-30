import { Children, useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, useColorScheme, useWindowDimensions, View } from 'react-native';
import { DEFAULT_APPEARANCE, isPhotoTheme, SEASONS, SPECIAL_THEMES, type Accent, type Mode, type SpecialTheme } from '../../domain/appearance';
import { Banner, Card, Heading, Segmented } from '../common/components';
import { useAppStore, useServices, useStoreApi } from '../common/StoreContext';
import { Text } from '../common/text';
import { buildTheme, useTheme } from '../common/theme';
import { useTextWidth } from '../common/useTextWidth';
import { Swatch } from '../common/Wallpaper';

const MODE_OPTIONS: Array<{ label: string; value: Mode }> = [
  { label: 'Как в телефоне', value: 'system' },
  { label: 'Светлое', value: 'light' },
  { label: 'Тёмное', value: 'dark' },
];

const SPECIAL_NAMES: Record<SpecialTheme, string> = { notebook: 'Тетрадь', chalk: 'Доска', blueprint: 'Чертёж', zefir: 'Зефир', cloud: 'Облачко', snow: 'Снежок', cocoa: 'Какао', garland: 'Гирлянда', fjord: 'Фьорд', road: 'Дорога', own: 'Своё фото' };

/** Названия тем с одним видом в родительном падеже, для подписи «У «Доски» один вид». */
const ONE_LOOK_OF: Record<Exclude<SpecialTheme, 'fjord' | 'road' | 'own'>, string> = { notebook: 'Тетради', chalk: 'Доски', blueprint: 'Чертежа', zefir: 'Зефира', cloud: 'Облачка', snow: 'Снежка', cocoa: 'Какао', garland: 'Гирлянды' };

const ACCENT_NAMES: Array<[Accent, string]> = [
  ['blue', 'Синий'],
  ['green', 'Зелёный'],
  ['violet', 'Фиолетовый'],
  ['orange', 'Оранжевый'],
];

/** Ширина экрана, занятая отступами экрана настроек и карточки. */
const MARGINS = 60;

/**
 * Выбор оформления: вид (светлый или тёмный), цвет обычного оформления или особая тема. Нажатие применяется сразу и запоминается.
 */
export function AppearanceCard() {
  const t = useTheme();
  const phone = useColorScheme() === 'dark' ? 'dark' : 'light';
  const store = useStoreApi();
  const appearance = useAppStore((s) => s.appearance);
  const { special } = appearance;
  const choose = store.getState().setAppearance;
  const { photos } = useServices();
  const [failed, setFailed] = useState(false);
  /** У рисованных тем вид один: переключать нечего. */
  const oneLook = special !== null && !isPhotoTheme(special) ? special : null;

  // сколько в ряду: когда названия не помещаются (крупный шрифт, узкий телефон), плиток в ряду меньше
  const room = useWindowDimensions().width - MARGINS - t.gutter - 2 * (t.frame?.width ?? 0);
  const colourColumns = room >= 4 * useTextWidth(84) ? 4 : 2;
  const themeColumns = room >= 3 * useTextWidth(96) ? 3 : 2;

  const tile = (name: SpecialTheme) => (
    <Tile key={name} special={name} photo={appearance.photo} selected={special === name} onPress={() => void (name === 'own' ? pickOwn() : choose({ special: name }))} />
  );
  const seasonal = SEASONS.flatMap((season) => season.themes);

  /** Нажатие на «Своё фото» всегда открывает выбор: так же меняется уже выбранный снимок. */
  const pickOwn = async (): Promise<void> => {
    setFailed(false);
    try {
      const photo = await photos!.pick();
      if (photo !== null) await choose({ special: 'own', photo });
    } catch {
      setFailed(true);
    }
  };

  return (
    <Card style={styles.card}>
      <Heading>Оформление</Heading>
      <Text style={[styles.part, { color: t.text }]}>Вид</Text>
      <Segmented fill disabled={oneLook !== null} options={MODE_OPTIONS} value={(oneLook === null ? appearance.mode : null) as Mode} onChange={(mode) => void choose({ mode })} />
      {oneLook !== null && <Text style={[styles.why, { color: t.muted }]}>{`У «${ONE_LOOK_OF[oneLook]}» один вид`}</Text>}
      <Text style={[styles.part, { color: t.text }]}>Цвет</Text>
      <Grid testID="colours" columns={colourColumns}>
        {ACCENT_NAMES.map(([accent, name]) => (
          <Colour
            key={accent}
            name={name}
            look={buildTheme({ ...appearance, accent, special: null }, phone, false)}
            selected={special === null && appearance.accent === accent}
            onPress={() => void choose({ accent, special: null })}
          />
        ))}
      </Grid>
      <Text style={[styles.part, { color: t.text }]}>Особое</Text>
      <Grid testID="special" columns={themeColumns}>
        {SPECIAL_THEMES.filter((name) => !seasonal.includes(name) && (name !== 'own' || photos !== undefined)).map(tile)}
      </Grid>
      {SEASONS.map((season) => (
        <View key={season.title} testID={`season-${season.title}`} style={styles.card}>
          <Text style={[styles.part, { color: t.text }]}>{season.title}</Text>
          <Grid columns={themeColumns}>{season.themes.map(tile)}</Grid>
        </View>
      ))}
      {failed && <Banner>Не получилось открыть фото. Попробуйте ещё раз.</Banner>}
    </Card>
  );
}

/** Ровные ряды во всю ширину карточки; неполный ряд не растягивается. */
function Grid({ columns, testID, children }: { columns: number; testID?: string; children: ReactNode }) {
  return (
    <View testID={testID} style={styles.grid}>
      {Children.map(children, (child) => (
        <View testID="grid-cell" style={[styles.cell, { width: `${100 / columns}%` }]}>
          {child}
        </View>
      ))}
    </View>
  );
}

/** Прямоугольник цвета обычного оформления: так он будет выглядеть при выбранном виде. */
function Colour({ name, look, selected, onPress }: { name: string; look: ReturnType<typeof buildTheme>; selected: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.colour, { backgroundColor: look.primary, borderColor: selected ? t.text : look.primary }]}
    >
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.colourName, { color: look.onPrimary }]}>
        {name}
      </Text>
    </Pressable>
  );
}

/** Плитка особой темы: маленький кусочек её фона с названием. */
function Tile({ special, photo, selected, onPress }: { special: SpecialTheme; photo: string | null; selected: boolean; onPress: () => void }) {
  const look = buildTheme({ ...DEFAULT_APPEARANCE, special, photo }, 'light', false);
  const name = SPECIAL_NAMES[special];
  const lines = special === 'notebook' || special === 'blueprint' ? [14, 28, 42] : [];
  const picture = special === 'own' && photo === null ? null : look.photo;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.tile,
        { backgroundColor: look.background, borderRadius: look.radius.card === 0 ? 0 : 6, borderColor: selected ? look.primary : (look.frame?.color ?? look.border), borderWidth: selected ? 3 : look.frame ? 4 : 1 },
      ]}
    >
      {picture !== null && <Image source={picture} resizeMode="cover" style={styles.picture} />}
      <Swatch backdrop={look.backdrop} />
      {special === 'notebook' && <View style={styles.margin} />}
      {lines.map((top) => (
        <View key={top} style={[styles.line, { top, backgroundColor: special === 'notebook' ? look.border : 'rgba(160, 200, 255, 0.3)' }]} />
      ))}
      {special === 'blueprint' && [24, 48, 72].map((left) => <View key={left} style={[styles.column, { left }]} />)}
      <Text style={[styles.tileLabel, { color: look.text, backgroundColor: picture === null && look.backdrop !== 'clouds' && look.backdrop !== 'snow' ? look.background : '#FFFFFFE6' }]}>{name}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  part: { fontSize: 15, fontWeight: '600' },
  why: { fontSize: 13, marginTop: -4 },
  // отступы между плитками внутри ячеек: так ряды ровные при любой ширине
  grid: { flexDirection: 'row', flexWrap: 'wrap', margin: -4 },
  cell: { padding: 4 },
  colour: { minHeight: 48, borderRadius: 6, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  colourName: { fontSize: 12, fontWeight: '700' },
  tile: { height: 62, borderRadius: 6, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  picture: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  margin: { position: 'absolute', left: 12, top: 0, bottom: 0, width: 1.5, backgroundColor: '#E58A8A' },
  line: { position: 'absolute', left: 0, right: 0, height: 1 },
  column: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(160, 200, 255, 0.3)' },
  // отступ от краёв у названия: отступы самой плитки сузили бы снимок на ней
  tileLabel: { fontSize: 14, fontWeight: '700', paddingHorizontal: 6, marginHorizontal: 4, borderRadius: 3 },
});
