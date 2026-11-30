import type { AppRepo, DiagnosticRecord } from '../../storage/appRepo';
import type { DatasetInfo } from '../../storage/datasetRepo';

/** Отчёт разработчику простым текстом: версия набора, файлы, последние синхронизации и сообщения парсеров. */
export async function buildReport(app: AppRepo, dataset: DatasetInfo | null): Promise<string> {
  const syncs = await app.recentSyncs(5);
  const metas = await app.listSourceMeta();
  // сообщения последней синхронизации, которая что-то разбирала
  let issues: DiagnosticRecord[] = [];
  for (const s of syncs) {
    issues = await app.diagnosticsOf(s.id);
    if (issues.length > 0) break;
  }

  const lines: string[] = ['Диагностика расписания ВГУИТ'];
  if (dataset) lines.push(`Набор: версия ${dataset.datasetVersion}, хеш ${dataset.contentHash.slice(0, 12)}, собран ${dataset.generatedAt}`);
  lines.push('', 'Файлы:');
  for (const m of metas) lines.push(`- ${m.sourceId}: ${m.entries ?? '?'} занятий, sha ${m.fileSha256?.slice(0, 10) ?? '-'}, парсер ${m.parserId}@${m.parserVersion}, проверен ${m.lastCheckedAt ?? '-'}`);
  lines.push('', 'Синхронизации:');
  for (const s of syncs) lines.push(`- #${s.id} ${s.startedAt} ${s.outcome}${s.message ? `: ${s.message}` : ''}`);
  lines.push('', `Сообщения парсеров (${issues.length}):`);
  for (const i of issues.slice(0, 200)) lines.push(`- [${i.severity}] ${i.sourceId} ${i.code}${i.sheet ? ` ${i.sheet}!${i.range ?? ''}` : ''}: ${i.message}${i.rawText ? ` | «${i.rawText.slice(0, 120)}»` : ''}`);
  return lines.join('\n');
}
