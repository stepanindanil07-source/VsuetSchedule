import { StyleSheet, Text as NativeText, TextInput as NativeTextInput, type StyleProp, type TextProps, type TextStyle } from 'react-native';
import { useContext, type ComponentProps } from 'react';
import { OnPhoto } from './Backing';
import { useTheme, type Theme } from './theme';

/** Стиль с шрифтом темы: заданные кегль и высота строки растут вместе с ним. */
function inTheme(style: StyleProp<TextStyle>, font: Theme['font']): StyleProp<TextStyle> {
  if (font === null) return style;
  const { fontSize, lineHeight } = StyleSheet.flatten(style) ?? {};
  const grown = (value: number): number => Math.round(value * font.scale);
  const weight = StyleSheet.flatten(style)?.fontWeight;
  // у темы есть настоящее жирное начертание: подделывать его поверх обычного не нужно
  const bold = font.bold !== undefined && (weight === 'bold' || Number(weight) >= 600);
  return [style, bold ? { fontFamily: font.bold, fontWeight: 'normal' as const } : { fontFamily: font.family }, fontSize !== undefined && { fontSize: grown(fontSize) }, lineHeight !== undefined && { lineHeight: grown(lineHeight) }];
}

/** Любой текст приложения: шрифт берётся из темы. Напрямую из react-native Text не берётся. */
export function Text({ style, ...props }: TextProps) {
  const t = useTheme();
  const onPhoto = useContext(OnPhoto) && t.onBackdrop !== null;
  const themed = inTheme(style, t.font);
  return <NativeText {...props} style={onPhoto ? [themed, whiteOnPhoto] : themed} />;
}

const whiteOnPhoto: TextStyle = { color: '#FFFFFF', textShadowColor: 'rgba(0, 0, 0, 0.75)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 5 };

export function TextInput({ style, ...props }: ComponentProps<typeof NativeTextInput>) {
  const t = useTheme();
  return <NativeTextInput {...props} style={inTheme(style, t.font)} />;
}
