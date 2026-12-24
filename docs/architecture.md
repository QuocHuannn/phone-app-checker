# Architecture

phone-app-checker is a single-process Node.js CLI written in TypeScript. From a source checkout Node >= 22.18 runs the `.ts` sources directly (type stripping) and `tsc --noEmit` is the type check. The macOS release archive runs the same code **precompiled**: `npm run build` compiles `src/` and `bin/` to JavaScript under `build/js/`, and the archive ships only that (no `.ts`). Package-relative files (`package.json`, `checker.config.example.json`, `BUILD-INFO.json`) resolve from both trees.

## Overview

```mermaid
flowchart LR
    CSV[/"Excel or CSV list"/] --> P["input.ts, csv.ts, consent.ts, phone.ts<br/>sheet, columns, who agreed,<br/>E.164, de-duplicate"]
    P --> S["scheduler.ts<br/>per-app dispatcher: batching, pacing,<br/>daily caps, cooldowns, resume, Ctrl-C"]
    ST[("store.ts<br/>SQLite schema 4: results, accounts,<br/>failed_checks, unanswered_checks")] <--> S
    S -->|"Adapter.open(ctx).check(batch)"| A

    subgraph A["src/adapters (one per app)"]
        direction TB
        TG["telegram.ts<br/>mtcute, contacts.resolvePhone"]
        WA["whatsapp.ts<br/>Baileys, onWhatsApp"]
        ZA["zalo.ts<br/>zca-js, findUser (+84 only)"]
        LN["line.ts<br/>linejs, findContactByPhoneV3"]
        VB["viber.ts<br/>adb + Viber's own contact sync"]
        TH["threema.ts<br/>Gateway lookup/phone_hash (HTTPS)"]
        MX["matrix.ts<br/>identity-server 3PID lookup (HTTPS)"]
    end

    A -->|"yes / not_found / unknown,<br/>RateLimited, AccountBanned"| S
    ST --> R["report.ts, result-workbook.ts<br/>CSV, workbook, summary"]
    R --> OUT[/".xlsx or .csv"/]
    CLI["cli.ts / menu.ts<br/>commands and interactive menu"] --> PL["plan.ts, estimate.ts, job.ts<br/>what would be asked, how long,<br/>which job goes on"]
    PL --> P
    CLI --> L["login flows<br/>(QR / pairing code / OTP)"]
    L --> SES[("data/sessions/&lt;app&gt;/&lt;account&gt;<br/>mode 700, files 600")]
    SES --> A
```

## Components

| Path | Responsibility |
| --- | --- |
| `src/menu.ts`, `src/menu/*.ts` | The interactive menu. `runMenu` holds the only loop and the way back: a screen returns where to go next (`nav.ts`) and never calls another one. `data.ts` (`HostData`) is what screens can ask and change besides running a command, each change under the run lock; `run.ts` builds the commands they run and `outcome.ts` in `src/` gives the result as data, so no screen reads printed text. `widgets.ts` and `prompts.ts` are the shared panels and questions. |
| `src/cli.ts`, `src/select.ts`, `src/ui.ts`, `src/progress.ts`, `src/recent.ts`, `src/history.ts` | [commander](https://github.com/tj/commander.js) command tree, what the menu needs from it (`menuHost`), the terminal UI (colour themes, arrow-key selection, the live run dashboard) and its plain tier. Run history is `runs.json` in the data directory (mode 600, the 20 newest, atomic write); it keeps each run's own counts, never numbers. Everything degrades to plain text when stdout is not a terminal or `--plain` / `PHONE_APP_CHECKER_PLAIN` is set. |
| `src/input.ts`, `src/xlsx-read.ts`, `src/zip.ts`, `src/table.ts`, `src/consent.ts` | The phone list, a CSV or an Excel workbook told apart by content: which sheet, where the titles are, the original rows, and who agreed. `numbersToCheck` in `src/csv.ts` is the one definition of what may be looked up. |
| `src/plan.ts`, `src/estimate.ts`, `src/job.ts`, `src/result-target.ts` | Before a check: what it would ask and how long it takes (also `check --dry-run`), which job it continues, and what stands where the result is to go. They only read and take no lock. |
| `src/result-workbook.ts`, `src/xlsx-write.ts`, `src/replace-file.ts` | The result workbook with every original row and column, and replacing a file safely, also while a spreadsheet program has it open. |
| `src/csv.ts`, `src/phone.ts` | Delimiter / encoding sniffing, phone column detection, normalisation to E.164 with [libphonenumber-js](https://gitlab.com/catamphetamine/libphonenumber-js), de-duplication. |
| `src/scheduler.ts` | One dispatcher per app (see [Process model](#process-model-and-dispatcher-invariants)). Turns "numbers x apps x accounts" into batches. Enforces `batchSize`, `dailyCap`, `minIntervalMs` + jitter, `maxParallelAccounts`, rate-limit and error cooldowns and a time limit per adapter call, drops an account after repeated failures, parks a batch that keeps failing, resumes after an interruption, records batch latency, and handles Ctrl-C. |
| `src/commands/*.ts` | One file per command: `check-number`, `trial`, `account-remove`, `erase`, `purge`, each with a register function. `context.ts` lists what `createProgram` shares with them, `ask.ts` holds their questions (a phone number is typed or piped in, never an argument). |
| `src/lookup-run.ts`, `src/single-check.ts`, `src/trial.ts` | Lookups without a report: the scheduler run with its Ctrl-C handling, what each app says about one number, and the comparison of a trial file with the answers. |
| `src/privacy.ts`, `src/number-trace.ts` | Erasing one person and purging old data under the run lock: delete, rewrite the database, remove upgrade copies, logs and history entries. Every part can be repeated after an interruption. `number-trace.ts` recognises a number in its usual spellings, in text and in the bytes of any file. |
| `src/accounts.ts` | Removing a login: the folder is renamed into `data/sessions/.removed` first, then deleted; `openStore` in `cli.ts` finishes an interrupted removal. |
| `src/store.ts` | SQLite (`node:sqlite`) with schema version 4 and an explicit per-version migration ladder: `results(e164, app, status, checked_at, needs_recheck)`, `accounts` (cooldown, disabled reason, daily usage, next allowed start, batch latency), `failed_checks`, `unanswered_checks(e164, app, sent_at)`. Prepared statements are reused. Created with mode 600; symlinks and foreign owners are refused. |
| `src/keep-awake.ts`, `src/notify.ts` | On macOS and Windows: no sleep while a check runs, and a notification at its end. Best effort; a check never depends on them. |
| `src/user-error.ts`, `src/outcome.ts` | What went wrong and how a run ended, as data: the command line and the menu each say it in their own way. |
| `src/adapters/*.ts` | One adapter per app behind the interface in `src/types.ts` (`Adapter.login`, `Adapter.open`, `Session.check`). Adapters are imported dynamically, so an unofficial client that breaks does not take the other apps or `report` down. Errors are classified as `RateLimited` (back off) or `AccountBanned` (needs a human); everything else is a temporary error. `APPS` in `src/types.ts` is the single source of truth for the app list. How to add one: [adding-an-adapter.md](adding-an-adapter.md). |
| `src/report.ts` | Builds `report.csv` (status and `*_checked_at` / `*_stale` columns per app) by streaming rows to a private temp file, and the terminal summary; protects against overwriting the input or foreign files, and neutralises spreadsheet formulas. |
| `src/home.ts`, `src/paths.ts`, `src/lock.ts`, `src/private-file.ts` | App home and data directory resolution, refusal of unsafe or cloud-synced folders, the single-run lock and the lifecycle barrier that keeps install/uninstall from running next to a command, private file modes. |
| `src/doctor.ts` | Offline readiness checks (runtime, config, data dir, each adapter's prerequisites). By default it only resolves each adapter's package; `--deep` also loads every adapter module. It never contacts a platform. |
| `src/i18n/*` | Menu, login and run texts: English (source), Vietnamese, and first-draft Indonesian, Malay, Korean, Chinese. Non-English catalogs load lazily. |
| `release/`, `scripts/build-release.sh`, `scripts/verify-release.sh`, `tsconfig.build.json` | macOS arm64 portable archive: pinned official Node.js, precompiled JavaScript, production `node_modules` built by that Node, `install.sh` / `uninstall.sh`, and a clean-room verification (V1-V21). |
| `release/windows/`, `scripts/build-release-windows.mjs`, `scripts/verify-release-windows.mjs`, `scripts/windows-release.mjs` | Windows x64 zip (beta): the same with the official `node.exe`, launchers for a double-click, and `setup.ts`, which installs and uninstalls with the locks of `src/lock.ts`. Clean-room verification W1-W20; what is open is in [windows-checks.md](windows-checks.md). |

## How each app is checked

| App | Mechanism | Sends anything to the person? |
| --- | --- | --- |
| Telegram | Logs in as a user account (MTProto, via mtcute) and looks up one number at a time (`contacts.resolvePhone`), at least 3 seconds apart; only the mapping `number -> exists` is used. The account's contacts are not touched. The session database stores credentials only, not profiles. | No |
| WhatsApp | Linked device of a dedicated account (Baileys); asks WhatsApp's contact-discovery service (`onWhatsApp`) which numbers are registered. | No |
| Zalo | Logged-in session (zca-js); `findUser` by phone number. Error 216 is treated as `not_found` (no account **or** hidden from phone search). Vietnamese numbers only. | No |
| LINE | Logged-in secondary device (linejs); read-only `findContactByPhoneV3`. Meaningful only where LINE enables phone search. | No |
| Viber | No lookup API exists. Injects contacts on an Android emulator or rooted phone under a dedicated account, lets Viber sync them, reads which ones Viber marked as registered from Viber's own database with queries **you** supply, then deletes the contacts. | No |
| Threema | Official Threema Gateway: `GET lookup/phone_hash/<HMAC-SHA256(public key, number)>` with your Gateway ID and secret. Matches only people who linked a phone number. The key is public, so the number is effectively disclosed to Threema. Not verified live. | No |
| Matrix | Matrix identity-service API: log in once to obtain an identity-server token, then `POST /_matrix/identity/v2/lookup` with salted SHA-256 hashes of the numbers. Matches only people who linked a phone number to an identity server. Not verified live. | No |

## Process model and dispatcher invariants

`check` runs in one process. For every app the scheduler starts one dispatcher. A dispatcher owns a queue of numbers and a set of accounts (the directories under `data/sessions/<app>/`) and keeps these invariants:

- **One batch in flight per account**, and at most `maxParallelAccounts` per app (default 1; Viber is always 1 because there is one device). With 1 the behaviour is the one of 0.1.0.
- **Every lookup is charged and paces its account, whatever becomes of it.** Right before `Session.check` is called, the whole batch is written to the database as used today and as sent (`unanswered_checks`), together with `nextAllowedAt = start + minIntervalMs`. An error, a throttle, a ban, a timeout and a crash therefore cost the same as an answer, and `dailyCap` holds with several batches in flight. A batch that was out when a new day began counts for both days, because nobody knows which of its numbers were asked when; after a crash the next run finds the mark that the batch was still out (a negative `accounts.last_batch_ms`). A session that fails to open sent nothing: it is not charged, but it paces the account too, so nothing is reopened in a tight loop.
- **Pacing is per account.** When a batch ends, the account waits `minIntervalMs + random(0..jitterMs)` from that moment before the next one, whatever the other accounts do.
- **A throttle never shortens a rest.** The account rests for `rateLimitCooldownMs`, or longer when the platform asks for more, and that is what the database holds. One exception: a wait no longer than the normal pause belongs to the platform's pacing, so a run that goes on waiting tries again after the normal pause and rests at least twice as long after each further throttle, up to `rateLimitCooldownMs`. Only that run knows about the shorter rest: the full one stays stored until the lookup after the short one has come back, so when it ends or is killed meanwhile, the next one takes the full rest. An adapter that has answers to hand over after an ordinary failure throws `FailedPartway`, which rests for the time the adapter says.
- **Errors for people are `UserError`s.** `message` is the English text of the command line, which scripts may match; the menu shows the catalog text of `key` instead, in its language. Give `message` only where the two differ. `tests/menu-vietnamese-walk.test.ts` goes through the screens in Vietnamese and fails on an English sentence; a new screen is one line in its `ROUTES`.
- **Failures are blamed on what caused them.** A lookup that fails twice in a run that otherwise works parks its batch (its numbers stay `unknown`) and lifts the error cooldowns it caused. A session that will not open says nothing about the numbers: the batch goes back to the front of its queue and any ready account takes it. An account is dropped for the run after three errors in a row, or after three parked batches in a row without an answer in between. Answers in a batch that ends with an error count as answers: `askOneByOne` (`src/adapters/one-by-one.ts`) hands them over for every app that is asked number by number, together with the numbers that were not asked.
- **Adapter calls have a time limit** (`CALL_LIMITS` in `src/scheduler.ts`, one entry per app; Viber's grows with its options and the batch). An expired call is an unexpected error: its session is closed and its late answer ignored.
- **The outcome is committed before the session is closed**, in one transaction per batch on one store connection, with SQLite `synchronous` left at FULL. The batches of other accounts are committed while a session is still closing. A crash loses the answers of the batches in flight, never their charge.
- **The clock is not trusted.** Waits look at it again at least once a minute, so sleep and clock corrections are noticed. A stored pause further away than `minIntervalMs + jitterMs` is cut back to that. Usage starts over only when the local day moves forward. While a time zone change or a corrected clock makes the day look earlier, by up to two days, the account is not used at all: what it used on that earlier day is no longer stored.
- **Least recently tried first.** Numbers never tried come first, in input order, then the others by their last attempt (`unanswered_checks.sent_at` or `failed_checks.last_failed_at`, else the time of the stored answer), so numbers that stay `unknown`, go stale, are always rejected or sit in a batch that is always throttled cannot use up every day's cap. Numbers whose batch failed in an earlier run take their turn in the same order but are sent one by one, so a number the platform rejects cannot take its neighbours down. Within a run, what a throttled lookup left unanswered goes behind everything else, the numbers of its batch that were not asked included, so one number cannot block a run that waits for days.
- **Results are loaded once per app and run** and shared with the pending-number selection and the report.
- **A failed lookup never overwrites an earlier `yes` / `not_found`.**
- **Ctrl-C.** The first interrupt stops dispatching; a batch whose session is still opening goes back unsent and uncharged. Every batch in flight gets the stop signal (`Session.check(numbers, stop)`): `askOneByOne` sends no further request and throws `LookupStopped`, which hands over the answers and the numbers that were not asked and blames nobody. Other batches are finished, each waited for up to its own time limit. A second interrupt quits at once. Either way the report is written and the exit code is 130.
- **Progress is event-driven.** The dispatcher emits `ProgressEvent`s with one row per account (`working`, `waiting`, `cooldown`, `disabled`, `done`, `waitingUntil`, per-status counts, done count, last batch time) and the time at which the batches in flight are over at the latest, which is what the first Ctrl-C shows. The dashboard renders them at most once a second; the plain and lines tiers print the same facts as text.

Why not group commits: durability was kept as in 0.1.0 on purpose, and the 100k-row benchmark shows the transaction time is not the bottleneck any more ([performance.md](performance.md)).

## Config and database migrations

Both are one-way ladders with explicit per-version steps, so later versions add a step instead of an ad-hoc change.

- **Config.** `configVersion` (absent means 1, the 0.1.0 format; current is 3, which added `theme`). `loadConfig` migrates in memory, validates, then writes a mode-600 backup (`checker.config.json.v<N>.bak`, created exclusively, never overwritten) and replaces the file atomically; it prints one line naming the backup. A file with a newer version is refused untouched (`the config file needs a newer version of this program`). Unknown keys are still rejected. New optional keys with defaults need no step. The `theme` key (`auto` / `dark` / `light` / `high-contrast`, `auto` resolves the terminal background from `COLORFGBG` and uses colours for both when it is not set) and the `--theme` flag choose the rich-tier accent colour; the plain tier is unaffected.
- **Database.** `src/store.ts` `migrate()` runs `version < 1` to `version < 4` blocks and sets `PRAGMA user_version`, all in one transaction that reads the version again under the write lock, so two processes cannot upgrade the same file twice. An existing database is first copied to `checker.db.v<N>.bak` next to it (mode 600, never overwritten; `VACUUM INTO`, so the WAL is included). The copy is made as `checker.db.backup.tmp`, flushed, and only then given its name, so a kill never leaves an incomplete backup; without the copy there is no upgrade, and it is removed if the upgrade rolls back. `Store.upgradeBackup` holds its path and the CLI prints it once. Schema 2 added `failed_checks`; schema 3 added `last_batch_ms`, `avg_batch_ms` and `batches_done` to `accounts`; schema 4 adds `results.needs_recheck` and the table `unanswered_checks`. `needs_recheck` marks answers that cannot be trusted: the upgrade sets it for every stored WhatsApp `not_found`, because earlier versions also stored that when WhatsApp gave no answer. Such a row is never fresh, still shows in the report as an old (stale) answer, and is cleared by the next real answer. `unanswered_checks` holds the time a number was last sent without a stored answer to show for it; it is a table of its own because a row in `results` would be an answer nobody gave. A number is personal data in three tables: `results`, `failed_checks` and `unanswered_checks`. A database from a newer build is refused before anything is changed.
- **Tested with fixtures.** `tests/fixtures/v0.1.0/` holds a synthetic 0.1.0 config and a generator for the 0.1.0 database; the unit tests and release check V20 upgrade them.

## Design decisions

- **Fail closed.** Missing credentials, an unknown schema, an unsafe folder or a stale lock stop the run with a message instead of guessing.
- **Resumable by default.** Results are committed after every batch; a re-run asks only for what is missing or older than `maxAgeDays`. A later failed lookup never overwrites an earlier `yes` / `not_found`, and the report marks such cells stale.
- **Privacy by construction.** No names, avatars, ids or profile data are read or stored. Logs mask numbers (`+8490****567`), including inside URLs and paths.
- **Honest outputs.** Every report states per app how many numbers were needed, attempted and conclusive, and an `INCOMPLETE` warning with the reasons is printed last when some are not (in the closing box on a colour terminal, as a banner elsewhere).
- **No fake mode at runtime.** Tests substitute adapters only through the `loadAdapter` seam of `createProgram`, and adapter tests replace only the third-party client (or `adb`) with test doubles.

## Release pipeline

`scripts/build-release.sh` downloads the pinned Node.js tarball, verifies its SHA-256 and Apple signature, compiles the TypeScript with that Node, runs `npm ci --omit=dev` with it (deployment target macOS 13.5), then gates the stage: load gate (every adapter in `APPS` imports from the compiled `.js`), architecture gate (every native file is arm64), minimum-OS gate (every Mach-O `minos` <= 13.5), `npm audit --omit=dev`, hygiene gate (no config, CSV, databases, maps, `.ts` sources). `scripts/verify-release.sh` unpacks the finished archive in a temporary `HOME` with an empty environment and runs install, `doctor --deep`, an offline `report`, reinstall, an upgrade from a 0.1.0 home (config and database migrate, backup is mode 600, second run is a no-op) and uninstall (checks V1-V21). The archive ships `LICENSE`, `THIRD_PARTY_LICENSES.md` and the bundled Node.js licence. The tag workflow and the maintainer runbook are in [CONTRIBUTING.md](../CONTRIBUTING.md#releasing-maintainers).
