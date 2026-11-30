import { useWindowDimensions } from 'react-native';
import { useTheme } from './theme';

/** Во сколько раз буквы крупнее обычных: шрифт телефона вместе с темой. */
export function useTextScale(): number {
  const { fontScale } = useWindowDimensions();
  return Math.max(1, fontScale) * (useTheme().font?.scale ?? 1);
}

/**
 * Ширина под короткую надпись, растущая вместе с буквами. Задаётся как `minWidth`: жёсткая ширина ломала при крупном шрифте слова и
 * время посередине.
 */
export function useTextWidth(normal: number): number {
  return Math.ceil(normal * useTextScale());
}
