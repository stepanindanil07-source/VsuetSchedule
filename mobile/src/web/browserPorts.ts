import type { PdfPorts } from './webDocuments';
import type { PhotoPorts } from './webPhotos';

const fileName = (title: string): string => `${title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()}.pdf`;
const pdf = (bytes: Uint8Array): Blob => new Blob([bytes as BlobPart], { type: 'application/pdf' });

/** Настоящие действия браузера над PDF (проверяются на устройстве, не в Jest). */
export const browserPdfPorts: PdfPorts = {
  openUrl: (url) => window.open(url, '_blank') !== null,
  openBytes(bytes) {
    // адрес живёт, пока открыта страница: окно просмотра читает файл по нему
    return window.open(URL.createObjectURL(pdf(bytes)), '_blank') !== null;
  },
  async shareLink(url, title) {
    if (typeof navigator.share !== 'function') {
      window.open(url, '_blank');
      return;
    }
    try {
      await navigator.share({ url, title });
    } catch (error) {
      // человек закрыл окно «Поделиться»: это не ошибка
      if ((error as Error).name !== 'AbortError') throw error;
    }
  },
  async share(bytes, title) {
    const file = new File([pdf(bytes)], fileName(title), { type: 'application/pdf' });
    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title });
      } catch (error) {
        // человек закрыл окно «Поделиться»: это не ошибка
        if ((error as Error).name !== 'AbortError') throw error;
      }
      return;
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  },
};

/** Самая длинная сторона сохранённого снимка: фон экрана телефона не требует больше, а настройки не должны разбухать. */
const MAX_SIDE = 1600;


export const browserPhotoPorts: PhotoPorts = {
  pickFile() {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.onchange = () => resolve(input.files?.[0] ?? null);
      // Safari 16.4+ присылает cancel, когда окно закрыли без выбора
      input.addEventListener('cancel', () => resolve(null));
      input.click();
    });
  },
  async toDataUrl(file) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', 0.82);
  },
};
