# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). While the major version is 0, a minor release may break compatibility; such changes are marked **breaking** below.

## [Unreleased]

### Upgrading from 0.3.0

Install over 0.3.0 with the new `install.sh`; config, sessions and results are kept.

- **Database.** The first command that opens `checker.db` (the installer's own `doctor` run already does) upgrades it to schema 4. Before that it writes a private copy, `checker.db.v3.bak`, next to it (mode 600, never overwritten; a numbered one is added) and prints one line naming it. If the copy cannot be made, the upgrade does not run. The copy needs about as much disk space as the database and holds every checked number, so delete it once you are sure you will not go back. A 0.1.0 database leaves `checker.db.v2.bak`.
- **One way.** 0.3.0 cannot open the upgraded database. To go back: stop every command, delete `checker.db` (and `checker.db-wal` / `checker.db-shm` if they exist), copy `checker.db.v3.bak` to `checker.db`, then install 0.3.0 again. Answers fetched after the upgrade are not in the copy. The config needs nothing: `configVersion` is still 3.
- **WhatsApp `not_found` answers are asked again.** Earlier versions also stored `not_found` when WhatsApp had not answered for a number at all, for example while it was limiting the account. The two cannot be told apart afterwards, so every WhatsApp `not_found` from an earlier version is checked again on the next run, whatever its age. Until then the report still shows it, marked stale. These checks count against the daily cap, so a long list can take several days.
- **Zalo daily cap.** The default is now 30 instead of 100, but a config file that sets `dailyCap` keeps its value, and the macOS app writes every setting into the file on its first run. Set `apps.zalo.dailyCap` to 30 yourself if the file says 100.
- **Daily caps fill up sooner.** Lookups that fail now count too (see Changed), so a run with many errors stops earlier in the day than before.
- **Report name.** The menu now suggests `<name of the list>-report.csv` instead of `report.csv`. The `check` and `report` commands still default to `report.csv`.

### Added

- **Choose the phone column in the menu.** The preview lists the columns; type a number to use another one.
- **Warnings about the phone column.** `check`, `report` and the menu name the other phone columns and say how to switch, and warn when the chosen column looks like somebody else's number (staff, a relative, a driver), so you do not check people who never agreed to it. When only you can tell which column is right, the commands ask for `--column` and the menu asks you to pick.
- **Reasons in the closing message.** An incomplete run says, app by app, why lookups are missing and from what time more numbers can be checked.
- **Translated login problems.** Login failures and the reasons for a resting or disabled account are explained in all six menu languages, with what to do next. (Indonesian, Malay, Korean and Chinese are still unreviewed drafts.)
- `accounts` marks an account whose login is gone (`no session: log in again`), and `doctor` warns about disabled accounts.
- A CSV that starts with Excel's `sep=;` line is read correctly.

### Changed

- **Every lookup is paced and counted, even when it fails.** Numbers count against the daily cap as soon as they are sent. Errors, throttles, timeouts, a crash and a forced quit used to be free, and a failed lookup could be followed by the next one without the usual pause.
- **A daily cap holds for every calendar day.** A batch that is still out at midnight counts for both days, also when the program is killed during it. While the computer's clock shows an earlier day than the one already counted (after a flight west, or when it was set back), the account waits until that day begins.
- **Short throttles.** When an app asks for a wait of only a few seconds, the account still rests for at least its normal pause. If it is throttled again in the same run, it rests at least twice as long as before, up to `rateLimitCooldownMs`.
- **Numbers not tried yet go first**, then the ones tried longest ago. A number that was sent but got no answer counts as tried. Numbers that never get an answer, failed before or were throttled can no longer use up every day's cap on a long list.
- **Zalo.** Zalo's own "too many requests" and "too many searches" answers now rest the account for 24 hours instead of counting as ordinary errors. The default cap is 30 numbers a day. That is an estimate from one user's report of a search lock; Zalo publishes no limit.
- **WhatsApp.** Only an explicit answer is stored. A number WhatsApp does not answer for stays `unknown`, and a completely empty reply rests the account.
- **LINE.** Lookups use LINE's ordinary HTTPS address, because its encrypted gateway has been refusing unofficial clients since November 2026. **Not confirmed with a live account.** A failed login no longer costs the login you already had.
- **Updating a report keeps saved answers.** When the report file already exists, apps that were not part of this run, or whose account is gone, keep their saved answers instead of turning into `skipped`. Rebuilding a report in the menu covers every app with saved results.
- **Overwriting.** The menu updates an earlier report without asking only when nothing in it gets lost: every number in it is in the new list, and it was not made from another file or phone column. For any other file it asks, and "no" suggests a free name instead of cancelling. A missing folder can be created on the spot.
- **Accounts shown honestly.** The home screen says `resting until 16:32` or `disabled` instead of counting such accounts as ready. Ending a rest asks first and explains the risk.
- **Ctrl+C is a stop, not a failure.** The menu no longer calls the run failed. With several accounts at work the program now waits for every batch it has sent, instead of giving up on slow ones after 30 seconds, so their answers are kept. There is one closing message, and it counts lookups (one number on one app) instead of numbers. An account that is still connecting when you stop sends nothing more.
- Apps turned off in the config are not ticked in the menu's app list.
- The macOS archive bundles Node.js 24.24.0. The macOS test and release jobs run on `macos-15` because GitHub retired `macos-14`; pull requests that touch the archive build and verify it, and a weekly job looks for new advisories.

### Fixed

- **Telegram could rename and delete your own contacts.** Up to 0.3.0 each number was added as a temporary contact and deleted afterwards. If a number in your list was already in that account's Telegram contacts, your contact could be renamed to `chk…` and then deleted. Lookups no longer touch contacts at all. They now go one number at a time, at least 3 seconds apart whatever the config says, so a batch of 10 takes about 30 seconds. Saved Telegram answers stay valid. The program cannot bring lost contacts back: [what to look for in your account](docs/telegram-setup.md#contacts-left-or-changed-by-version-030-and-earlier).
- **A batch that ends with an error keeps its answers** (Telegram, Zalo, LINE, Threema). Numbers that were not asked yet no longer count as failed, and on Telegram a dropped connection or a server error no longer sends the same lookup again.
- **One bad number no longer stops an account.** A batch that brought answers before an error counts as a success, so an account that works is not dropped, and the number that failed is given up on after two tries. A number that is always throttled no longer holds up the others of its batch.
- **Frozen Telegram accounts.** When Telegram has frozen the account, the program says so, stops using it and tells you to appeal. It used to call this a temporary limit and try again after every rest.
- **Hung connections.** Opening an account and checking a batch have time limits, so an app that stops answering can no longer hold up a run for ever.
- **A second window next to a running check.** Opening the menu, `accounts` or `report` while a check runs in another window can no longer damage the results database.
- **The summary stays on screen.** The live dashboard no longer draws over the final summary when a late message arrives.
- **Run history keeps each run's own counts.** It used to re-read the report file, which a later run may have replaced. Runs recorded by earlier versions have no counts; for those the screen says that it shows the current file.
- **Phone column.** The first column whose title looked like a phone used to win. Now a plain or customer phone title comes first, then other phone titles, then an app's name; a title that names somebody else (referrer, store, staff, relative, recipient, emergency contact) comes last, even when the customer's column is nearly empty. Between equally good titles, a column with almost no valid numbers is passed over. Titles such as `PhoneNumber` or `SĐT1` are understood, and a `Zalo` column that says yes or no no longer wins.
- **Report file.** A missing or read-only folder is refused before the check starts. If the file is replaced by something else during a check, the report goes beside it (`report-2.csv`) and the program says so. A full disk no longer leaves a cut-off report.
- Reports written by 0.1.0, or saved again as UTF-8 by a spreadsheet, are recognised and updated without `--force`.
- An account that cannot connect no longer makes its numbers look faulty, and results are saved before the connection is closed, also those other accounts bring in while it closes.
- Closing the Terminal window during a check stops it gently: it saves the current batch and writes the report. Only a second Ctrl-C (or SIGTERM) quits at once.
- A full disk or a folder that cannot be written is no longer reported as a damaged database: the message names the problem and says that the saved results are intact. This also holds during the upgrade.
- Long waits follow the clock after sleep or a clock change, and flying west no longer resets the daily usage.
- `--max-age 0` no longer marks the answers it has just fetched as stale.
- Viber waits its minimum time before it reports `not_found`.
- WhatsApp: an account that WhatsApp asks for a passkey is told so at once instead of waiting for the timeout, and a server error is no longer called a broken login.
- Saving a theme or the Telegram keys into a config file of an older format keeps the backup of the old file.

### Security

- Published advisories in dependencies are cleared (`undici`, `ws`, `semver`, `domutils`, and `vite` for development); `npm audit` reports 0 vulnerabilities.
- The bundled Node.js includes the security releases published since 24.21.0.
- LINE error messages can no longer contain access tokens.
- The database backup is created exclusively, mode 600; it never follows a link or replaces a file.

## [0.3.0] - 2026-10-12

### Upgrading from 0.2.0

Install 0.3.0 over 0.2.0 with its `install.sh`; config, sessions and results are kept.

- **Config.** The first run rewrites `checker.config.json` with `"configVersion": 3` and `"theme": "auto"` added, and keeps your old file next to it as `checker.config.json.v2.bak` (mode 600; an existing backup is never overwritten, a numbered one is added). One line on stderr names the backup. Running again changes nothing. A 0.1.0 file (no `configVersion`) upgrades through both steps and leaves `checker.config.json.v1.bak`. Unknown keys are still rejected.
- **Database.** Unchanged: `checker.db` is already schema 3 since 0.2.0, so no migration runs and 0.2.0 can still open the database.
- **One way.** 0.2.0 refuses a `configVersion` 3 file as a newer format (`the config file needs a newer version of this program (configVersion 3, supported 2); upgrade instead of editing it`). To go back: install 0.2.0 again and copy `checker.config.json.v2.bak` over `checker.config.json`; the database needs nothing.
- **Menu.** The numbered rows are now 1-7: 5 is run history, 6 the guide, 7 Settings. `doctor` is no longer a menu item (the command is unchanged). A theme or language chosen in Settings is saved and survives the upgrade.

### Added

- **Terminal theme.** The `theme` config key and the `--theme` global flag take `auto` (default), `dark`, `light` or `high-contrast`. `auto` detects the terminal background from `COLORFGBG` and falls back to dark. The accent colour follows the theme (cyan on dark, blue on light, bold + inverse on high-contrast); the plain tier is unaffected. Menu item 7 toggles it and saves the choice.
- **Run history (menu item 5).** Each `check` records the run — time, CSV, apps, row count, report and log paths — in `runs.json` in the data folder (mode 600, the 20 newest kept, written atomically). Enter re-draws that run's summary from its report; when the report is gone the row says so and the run's log is offered instead.
- **Settings (menu item 7).** View and change the theme (saved to `checker.config.json`), the menu language (`menu-language`), and recent-file remembering (`recent-files.json`), and see the config and data paths. The theme is written to the config file (mode 600, atomic); without an app home (a source checkout) a Settings change is session-only and says so.
- **First-run welcome.** A one-time welcome box points new users at the guide (shown once, when no account is logged in and no `checker.db` exists in the data folder yet; `welcomed.json` there is the flag).
- **Dashboard.** Account rows are colour-coded by state (working and done green, cooldown yellow, disabled red, an idle wait dim), columns are labelled, and a legend line names every state icon. The same header and legend print once on the lines and plain tiers.
- **Richer summary.** Per-app cells show `N (P%)` where P is the share of input rows; a bold `TOTAL` line sums each status over all shown app-cells; a country table (top 10) adds a `%` column that is likewise a share of all shown app-cells, not a within-country rate.
- **Persistent key hints.** Every arrow-key list and the main menu draws a hint line naming its keys (`↑↓ move · Enter select · Esc, q or b back`; the main menu's is `↑↓ move · Enter select · q quit · 1-7, L, 0`).

### Changed

- **Menu order.** The numbered rows run 1-7 (above); `doctor` was removed from the menu — use the `doctor` command.
- **Waiting icon.** `◷` now means resting only: a cooldown or a wait with a known resume time. A plainly waiting account shows `○`.
- `configVersion` is `3` (see Upgrading). `checker.config.example.json` documents `theme`.

### Security

- `runs.json`, `welcomed.json`, the saved menu language and the theme setting are stored mode 600; history writes are atomic.
- No new runtime dependency. `npm audit --omit=dev` reports 0 vulnerabilities.

## [0.2.0] - 2026-10-10

### Upgrading from 0.1.0

Install 0.2.0 over 0.1.0 with its `install.sh`; config, sessions and results are kept.

- **Config.** The first run rewrites `checker.config.json` with `"configVersion": 2` and keeps your old file next to it as `checker.config.json.v1.bak` (mode 600; an existing backup is never overwritten, a numbered one is added). One line on stderr names the backup. Running again changes nothing. Unknown keys are still rejected.
- **Database.** `checker.db` is upgraded in place to schema 3 (adds per-account batch times) by explicit per-version steps. Your rows are kept.
- **One way.** 0.1.0 refuses the new config keys and a database written by a newer schema. To go back: install 0.1.0 again, restore `checker.config.json.v1.bak` as `checker.config.json`, and restore a copy of `checker.db` made before upgrading. Copy `checker.db` first if you may want to roll back.
- **Menu.** `b` is now the one back key, and `b` can no longer be used as an account name.
- **Defaults unchanged.** `maxParallelAccounts` defaults to 1, so a run behaves as in 0.1.0 until you raise it. Threema and Matrix are disabled until you enable them.

### Added

- **Threema adapter** (official Threema Gateway `lookup/phone_hash`, plain HTTPS, no new dependency). Disabled by default. Setup guide: `docs/threema-setup.md`. Tested against stubbed HTTP responses only; **not verified live**. The lookup hash uses a public key, so the number is effectively disclosed to Threema.
- **Matrix adapter** (identity-service 3PID lookup, plain HTTPS, no new dependency; options `homeserver`, `identityServer`). Disabled by default. Setup guide: `docs/matrix-setup.md`. Tested against stubbed HTTP responses only; **not verified live**; coverage depends on identity servers that keep phone associations.
- **Parallel accounts.** New per-app setting `maxParallelAccounts` (default 1; Viber is always 1). A per-app dispatcher keeps one batch in flight per account, reserves the daily cap when a batch is sent, and records batch latency. With more than one account in flight, Ctrl-C gives batches 30 s to return before abandoning them (those numbers stay unknown and are charged to the cap).
- **Live run dashboard.** One row per account with state, done count, per-status counts and last batch time; rate, ETA and cooldown countdown in local time; the run log path. Plain and lines tiers carry the same facts without cursor movement. The run ends with a clearer summary (`Done in …`, `Accounts used: …`) and `o` reveals the report in Finder. Each check writes `check-<timestamp>.log` (mode 600, last 5 kept) in the data folder.
- `--plain` global flag and `PHONE_APP_CHECKER_PLAIN=1` force the plain tier (no colour, no cursor movement, no raw keys).
- **Menu.** The last 5 CSV files are remembered (mode 600, with "clear and stop remembering"), a CSV preview step before a run, an app checklist (Space ticks), an accounts view with reset and login actions, scrolling lists for short windows, text wrapped to the window in every tier, and a QR window-size check before login.
- `doctor --deep` loads every adapter module; the default `doctor` only resolves each adapter's package.
- `accounts` shows each account's batch time (average / last).
- `configVersion` and a config migration ladder; a database migration ladder with explicit per-version steps; fixtures of a 0.1.0 config and database; release verification check V20 upgrades a 0.1.0 home.
- Benchmark harness (`npm run bench`, `npm run bench:startup`) with a golden report hash, and `docs/performance.md`.
- `npm run build` compiles the TypeScript to `build/js/`.
- Documentation: `docs/performance.md`, `docs/adding-an-adapter.md`, release runbook in `CONTRIBUTING.md`, app-request issue template, `.github/release-template.md`.
- Project logo and brand assets in `docs/assets/` (SVG logo, light and dark lockups, one-colour marks, favicon and app icons, GitHub social preview) and a short usage guide in `docs/brand.md`.

### Changed

- **Breaking:** `checker.config.json` gains `configVersion` and is upgraded in place on first use (see Upgrading). A newer config file is refused untouched.
- **Breaking:** `checker.db` is schema 3. 0.1.0 cannot open it.
- **Breaking:** the report gains a status column each for `threema` and `matrix` (after `line`) plus their `*_checked_at` / `*_stale` columns, so anything that reads the report by column position must use the header names.
- **Breaking (menu):** prompts say `b = back`, and `b` is reserved: it can no longer be used as an account name.
- Faster: the scheduler no longer does quadratic work on large lists, the CSV is read in chunks and the report is streamed, prepared SQL statements are reused, and results are loaded once per app and run. A five-app 100 000-row `check` stage went from 158 s to 29 s; the report is identical to 0.1.0's except for the six new threema/matrix columns (this Mac; see `docs/performance.md`).
- Faster start: `doctor` no longer imports adapter libraries by default, non-English catalogs and `libphonenumber-js` load lazily, and the macOS archive runs precompiled JavaScript (cold `doctor` about 480 ms to about 70 ms).
- Progress output is drawn on a 1 Hz tick instead of on every event.
- User-visible times (rest until, resume at, ETA) are shown in local time.
- The macOS archive's post-install self-check runs `doctor --deep`.
- Icons are single-width (`✔`, `○`, `●`, `◷`) with ASCII fallbacks; no emoji in the menu.

### Removed

- The five-app literals in the release scripts and tests: the app list now comes from `APPS`.

### Fixed

- Menu QR gate read the window size once, so pressing Enter after enlarging the window checked the old size; the pre-login QR fit check also sized the code as plain output.
- Release verification V20 compared the database version against a literal; it now reads the version from the bundle.
- Dashboard rows wider than the window and column drift between header and rows.

### Security

- No new runtime dependency. Threema and Matrix requests never log URLs, secrets, tokens or passwords, and their credentials are stored mode 600.
- The config backup is created exclusively (no overwrite, no symlink following) with mode 600.
- `npm audit --omit=dev` reports 0 vulnerabilities.

## [0.1.0] - 2026-10-09

First public release.

### Added

- `phone-app-checker` CLI with the commands `login`, `check`, `report`, `accounts`, `account-reset` and `doctor`.
- Adapters for Telegram (mtcute), WhatsApp (Baileys v7), Zalo (zca-js), Viber (Android emulator / rooted phone via adb and Viber's own contact sync) and LINE (linejs).
- CSV input with phone-column auto-detection, delimiter and encoding sniffing, E.164 normalisation and de-duplication; CSV report with per-app status, `*_checked_at` and `*_stale` columns.
- Scheduler with batching, per-account daily caps, pacing with jitter, rate-limit and error cooldowns, resumable runs, Ctrl-C handling and an `INCOMPLETE` banner; SQLite result store with a result cache (`maxAgeDays`).
- Interactive menu with colours, arrow-key selection, progress bar and scannable terminal QR codes; menu languages English, Vietnamese, Bahasa Indonesia, Bahasa Melayu, Korean and Simplified Chinese (the last four are unreviewed first drafts).
- Privacy hardening: masked phone numbers in logs, no profile data stored (Telegram peer cache disabled and scrubbed), private file modes, refusal of cloud-synced folders, spreadsheet-formula and terminal-escape neutralisation.
- macOS Apple Silicon portable archive (bundled, pinned Node.js; `install.sh` / `uninstall.sh`; clean-room verification checks V1-V19) with `LICENSE` and `THIRD_PARTY_LICENSES.md`.
- Documentation: README, English and Vietnamese macOS install guides, per-app setup guides, reference, architecture, responsible-use notice.
- GitHub project files: CI, release workflow, Dependabot, issue and pull request templates, security policy, code of conduct.

### Known limitations

- Only WhatsApp has been exercised against the live service (one account, a few lookups). Telegram, Zalo, Viber and LINE are verified with test doubles only.
- The release archive is Apple Silicon only, not code-signed or notarised, and was not run on macOS 13.5 or Intel Macs.
- Licensed GPL-3.0-or-later because the bundled `baileys` dependency tree includes the GPL-3.0 package `libsignal`.

[Unreleased]: https://github.com/QuocHuannn/phone-app-checker/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/QuocHuannn/phone-app-checker/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/QuocHuannn/phone-app-checker/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/QuocHuannn/phone-app-checker/releases/tag/v0.1.0
