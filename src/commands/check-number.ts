import type { Command } from 'commander';
import { translator, type Translator } from '../i18n/index.ts';
import { runLookups } from '../lookup-run.ts';
import { padDisplay } from '../report.ts';
import { readAnswers, type SingleAnswer } from '../single-check.ts';
import { maskPhone } from '../types.ts';
import { displayWidth, formatLocalTime } from '../ui.ts';
import { askNumber, assertCanAsk, confirm } from './ask.ts';
import type { CommandContext } from './context.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

function describeAnswer({ answer, reason, checkedAt, saved, older, resumeAt }: SingleAnswer, tr: Translator, now: number): string {
  const at = checkedAt === undefined ? '' : formatLocalTime(checkedAt, tr, now);
  if (answer !== undefined) {
    const text = tr(answer === 'yes' ? 'oneYes' : 'oneNotFound');
    return saved ? `${text} · ${tr('oneSaved', { time: at })}` : text;
  }
  const until = formatLocalTime(resumeAt ?? now, tr, now);
  const why = {
    out_of_scope: tr('oneOutOfScope'),
    no_account: tr('oneNoAccount'),
    resting: tr('oneResting', { time: until }),
    daily_cap: tr('oneDailyCap', { time: until }),
    stopped: tr('oneStopped'),
    failed: tr('oneFailed'),
  }[reason ?? 'failed'];
  return older === undefined ? why : `${why} · ${tr(older === 'yes' ? 'oneOlderYes' : 'oneOlderNotFound', { time: at })}`;
}

export function registerCheckNumber(program: Command, context: CommandContext): void {
  const { guarded, config, lang, log, print, now, loadAdapter, sleep, random, exit } = context;
  program
    .command('check-number')
    .description('Check one number (asks for it, or reads it from standard input) and show the answer; no report is written')
    .option('--apps <list>', 'comma-separated apps to ask; default: enabled apps in config')
    .option('--max-age <days>', 'reuse a yes/not_found answer younger than this (default: config maxAgeDays)', context.parseNonNegative)
    .option('--consent', 'confirm that this person agreed to be checked (for scripts)')
    .action(guarded(async (options: { apps?: string; maxAge?: number; consent?: boolean }) => {
      if (options.consent !== true) assertCanAsk(context, 'oneNeedConsent');
      const cfg = config();
      const apps = context.resolveApps(cfg, options.apps);
      const tr = translator(lang());
      const phone = await askNumber(context, cfg, tr('oneNumberPrompt'));
      if (options.consent !== true && !(await confirm(context, tr('oneConsentAsk')))) {
        print(tr('oneNotAsked'));
        return;
      }

      const maxAgeMs = (options.maxAge ?? cfg.maxAgeDays) * DAY_MS;
      const number = maskPhone(phone.e164);
      const { store, lock } = context.openLockedStore(cfg.dataDir);
      try {
        // The menu says it all on its own screens: what is asked before, and what became of every app after it.
        const say = context.embedded ? () => {} : log;
        say(tr('oneAsking', { number, apps: apps.join(', ') }));
        context.outliveTerminal();
        const { summaries, startedAt, stopped } = await runLookups({
          loadAdapter,
          now,
          sleep,
          random,
          exit,
          // The menu says why an app gave no answer; nothing about a single number is written to a file.
          log: say,
          say: log,
          store,
          config: cfg,
          numbers: [phone],
          apps,
          maxAgeMs,
          // Resting accounts can need a day: say until when instead of waiting.
          wait: false,
          // The scheduler's lines about batches say nothing about a single number.
          logDetail: () => {},
          tr,
          lang: lang(),
        });
        const finished = now();
        const answers = readAnswers(phone, summaries, { startedAt, now: finished, maxAgeMs });
        context.onAnswers?.(answers);
        const width = Math.max(...answers.map(({ app }) => displayWidth(app)));
        if (!context.embedded) print([number, ...answers.map((answer) => `  ${padDisplay(answer.app, width)}  ${describeAnswer(answer, tr, finished)}`)].join('\n'));
        if (stopped) process.exitCode = 130;
      } finally {
        store.close();
        lock.release();
      }
    }));
}
