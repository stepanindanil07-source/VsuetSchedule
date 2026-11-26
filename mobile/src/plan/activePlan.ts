import { DEMO_PLAN } from './demoMainFloor1';
import type { PlanData } from './types';

/**
 * Какой план показывает приложение: согласованные этажи корпуса (etalon/mainBuilding.ts, в git не хранится). Если их рядом нет
 * (например, в CI или в чистой копии репозитория), показывается схематичный демо-план из репозитория. Рабочие сборки из
 * tools/plan-extract (generated/) приложение не читает: в него они переносятся только после проверки (tools/plan-extract/to_app.py).
 */
function load(): PlanData {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('./etalon/mainBuilding') as { BUILDING_PLAN: PlanData }).BUILDING_PLAN;
  } catch {
    return DEMO_PLAN;
  }
}

export const ACTIVE_PLAN: PlanData = load();
