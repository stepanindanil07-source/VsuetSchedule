import { useMemo, useRef } from 'react';
import { PanResponder, type GestureResponderHandlers, type PanResponderGestureState } from 'react-native';

/** С какого сдвига жест забирается у списка и с какого считается листанием. */
const TAKE = 24;
const STEP = 60;

/** Движение заметно более вбок, чем по вертикали: иначе это прокрутка списка. */
const sideways = ({ dx, dy }: PanResponderGestureState): boolean => Math.abs(dx) > 2 * Math.abs(dy);

/** Листание пальцем вбок: влево это «дальше» (1), вправо «назад» (−1). Обработчики кладутся на блок вокруг прокручиваемого списка. */
export function useSideSwipe(onSwipe: (direction: 1 | -1) => void): GestureResponderHandlers {
  // жест создаётся один раз: действие читается отсюда
  const latest = useRef(onSwipe);
  latest.current = onSwipe;
  return useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > TAKE && sideways(g),
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_, g) => {
          if (Math.abs(g.dx) >= STEP && sideways(g)) latest.current(g.dx < 0 ? 1 : -1);
        },
      }).panHandlers,
    [],
  );
}
