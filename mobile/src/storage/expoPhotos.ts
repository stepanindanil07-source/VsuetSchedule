import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import type { PhotoLibrary } from './photoLibrary';

/**
 * Системное окно выбора фото (разрешения на камеру и галерею не нужны). Снимок копируется в память приложения, чтобы тема не пропала,
 * если его удалят из галереи; никуда не отправляется. Прежняя копия удаляется.
 */
export const expoPhotos: PhotoLibrary = {
  async pick() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    if (result.canceled || !result.assets[0]) return null;
    const source = new File(result.assets[0].uri);
    const dir = new Directory(Paths.document, 'theme-photo');
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    // новое имя каждый раз: иначе экран показал бы прежний снимок из кэша
    const target = new File(dir, `${Date.now()}${source.extension || '.jpg'}`);
    await source.copy(target);
    // по имени, а не по адресу: адрес из списка папки может быть записан иначе
    for (const old of dir.list()) if (old.name !== target.name) old.delete();
    return target.uri;
  },
  exists(uri) {
    return new File(uri).exists;
  },
};
