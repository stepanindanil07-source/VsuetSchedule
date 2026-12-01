import type { PhotoLibrary } from '../storage/photoLibrary';

/** Выбор и уменьшение снимка в браузере. */
export interface PhotoPorts {
  /** Системное окно выбора файла; null, если его закрыли без выбора. */
  pickFile(): Promise<Blob | null>;
  /** Уменьшенная копия снимка адресом-данными: такой адрес переживает перезапуск страницы, чего не умеет blob:. */
  toDataUrl(file: Blob): Promise<string>;
}

/** Своё фото для оформления. Снимок хранится прямо в настройках приложения и никуда не отправляется. */
export function webPhotos(ports: PhotoPorts): PhotoLibrary {
  return {
    async pick() {
      const file = await ports.pickFile();
      return file === null ? null : ports.toDataUrl(file);
    },
    exists: (uri) => uri.startsWith('data:image/'),
  };
}
