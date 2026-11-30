/** Своё фото для оформления: выбор в системном окне и проверка, что копия на месте. */
export interface PhotoLibrary {
  /** Адрес копии выбранного снимка в памяти приложения или null, если окно закрыли без выбора. */
  pick(): Promise<string | null>;
  exists(uri: string): boolean;
}
