import type { Translator } from '../i18n/index.ts';
import type { Traces } from '../privacy.ts';

/** What was found or removed, one line per kind; kinds with nothing are left out. */
export function describeTraces(traces: Traces, tr: Translator, options: { people: boolean }): string[] {
  const { people, answers, attempts, backups, logs, runs, recentFiles } = traces;
  return [
    ...(options.people && people > 0 ? [tr('privPeople', { count: people })] : []),
    ...(answers > 0 ? [tr('privAnswers', { count: answers })] : []),
    ...(attempts > 0 ? [tr('privAttempts', { count: attempts })] : []),
    ...(backups > 0 ? [tr('privBackups', { count: backups })] : []),
    ...(logs > 0 ? [tr('privLogs', { count: logs })] : []),
    ...(runs > 0 ? [tr('privRuns', { count: runs })] : []),
    ...(recentFiles > 0 ? [tr('privRecentFiles', { count: recentFiles })] : []),
  ].map((line) => `  ${line}`);
}
