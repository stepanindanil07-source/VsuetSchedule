import { useEffect, useRef, useState } from 'react';
import { Keyboard, type HostInstance } from 'react-native';

/**
 * Насколько клавиатура закрывает нижнюю часть блока. Android в режиме «от края до края» не сжимает окно под клавиатуру, поэтому
 * списку под полем ввода нужно освободить это место самому.
 */
export function useKeyboardOverlap() {
  const ref = useRef<HostInstance>(null);
  const [overlap, setOverlap] = useState(0);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', (event) => {
      ref.current?.measureInWindow((_x, y, _width, height) => setOverlap(Math.max(0, y + height - event.endCoordinates.screenY)));
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => setOverlap(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return { ref, overlap };
}
