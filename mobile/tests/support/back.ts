import { act } from '@testing-library/react-native';
import { BackHandler } from 'react-native';

/**
 * Системная «назад» в проверках: запоминает обработчики и вызывает их, как Android, от последнего к первому, пока один не возьмёт
 * нажатие на себя. Вызывать до `render`; возвращает функцию нажатия: false значит, что нажатие досталось системе (выход).
 */
export function systemBack(): () => Promise<boolean> {
  type Handler = Parameters<typeof BackHandler.addEventListener>[1];
  let handlers: Handler[] = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    handlers.push(handler);
    return { remove: () => void (handlers = handlers.filter((h) => h !== handler)) };
  });
  return async () => {
    let handled = false;
    await act(async () => {
      handled = [...handlers].reverse().some((h) => h({} as Parameters<Handler>[0]) === true);
    });
    return handled;
  };
}
