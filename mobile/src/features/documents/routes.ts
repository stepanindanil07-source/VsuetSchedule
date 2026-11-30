/** Куда можно перейти с экранов раздела; переходами управляет навигация приложения. */
export type DocRoute = { name: 'Category' | 'Situation'; id: string } | { name: 'Forms' | 'Library' | 'Aid' };
