const UNIVERSITY = 'https://vsuet.ru/';

/**
 * Сайт вуза не отдаёт файлы браузерам со стороны (нет заголовков CORS), поэтому страница берёт их у посредника:
 * https://vsuet.ru/путь превращается в «база/vsuet/путь». Пустая база это та же страница, где живёт и посредник.
 */
export function viaProxy(base: string): (url: string) => string {
  const root = base.replace(/\/+$/, '');
  return (url) => {
    if (url.startsWith('http://vsuet.ru/')) throw new Error('Посредник пропускает только https-адреса vsuet.ru');
    if (!url.startsWith(UNIVERSITY)) throw new Error(`Посредник пропускает только адреса vsuet.ru, а не ${url}`);
    return `${root}/vsuet/${url.slice(UNIVERSITY.length)}`;
  };
}
