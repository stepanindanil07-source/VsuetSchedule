import { DEMO_PLAN } from './demoMainFloor1';
import type { PlanArea, PlanBuilding, PlanData } from './types';

/**
 * Какой план показывает приложение: согласованные этажи корпуса (etalon/mainBuilding.ts, в git не хранится). Если их рядом нет
 * (например, в CI или в чистой копии репозитория), показывается схематичный демо-план из репозитория. Рабочие сборки из
 * tools/plan-extract (generated/) приложение не читает: в него они переносятся только после проверки (tools/plan-extract/to_app.py).
 * Названия частей корпуса, подсказки по предмету и деканаты факультетов лежат рядом, в etalon/places.ts: это тоже сведения о плане, и его
 * пересборка их не трогает.
 */
function load(): PlanData {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('./etalon/mainBuilding') as { BUILDING_PLAN: PlanData }).BUILDING_PLAN;
  } catch {
    return DEMO_PLAN;
  }
}

function places(): Pick<PlanBuilding, 'areas' | 'deaneries' | 'entranceNames'> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const file = require('./etalon/places') as {
      BUILDING_AREAS: readonly PlanArea[];
      DEANERIES: Readonly<Record<string, string>>;
      ENTRANCE_NAMES: Readonly<Record<number, string>>;
    };
    return { areas: file.BUILDING_AREAS, deaneries: file.DEANERIES, entranceNames: file.ENTRANCE_NAMES };
  } catch {
    return {};
  }
}

const plan = load();
// части и деканаты названы только для главного корпуса
export const ACTIVE_PLAN: PlanData = { ...plan, buildings: plan.buildings.map((b, i) => (i === 0 && b.id === 'main' ? { ...b, ...places() } : b)) };
