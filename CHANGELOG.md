# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). While the major version is 0, a minor release may break compatibility; such changes are marked **breaking** below.

## [Unreleased]

Excel in and Excel out, a new menu that explains itself in six languages, a check that says beforehand what it will do, and fixes for lookups that could harm your accounts or your contacts. No account was tried against the live platforms for this version; the [README](README.md#verification-status) says what is and is not verified.

### Upgrading from 0.3.0

Install over 0.3.0 with the new `install.sh`; config, sessions and results are kept.

- **Database.** The first command that opens `checker.db` (the installer's own `doctor` run already does) upgrades it to schema 4. Before that it writes a private copy, `checker.db.v3.bak`, next to it (mode 600, never overwritten; a numbered one is added) and prints one line naming it. If the copy cannot be made, the upgrade does not run. The copy needs about as much disk space as the database and holds every checked number, so delete it once you are sure you will not go back. A 0.1.0 database leaves `checker.db.v2.bak`.
- **One way.** 0.3.0 cannot open the upgraded database. To go back: stop every command, delete `checker.db` (and `checker.db-wal` / `checker.db-shm` if they exist), copy `checker.db.v3.bak` to `checker.db`, then install 0.3.0 again. Answers fetched after the upgrade are not in the copy. The config needs nothing: `configVersion` is still 3.
- **WhatsApp `not_found` answers are asked again.** Earlier versions also stored `not_found` when WhatsApp had not answered for a number at all, for example while it was limiting the account. The two cannot be told apart afterwards, so every WhatsApp `not_found` from an earlier version is checked again on the next run, whatever its age. Until then the report still shows it, marked stale. These checks count against the daily cap, so a long list can take several days.
- **Zalo daily cap.** The default is now 30 instead of 100, but a config file that sets `dailyCap` keeps its value, and the macOS app writes every setting into the file on its first run. If yours says 100, set it to 30 yourself: `7` in the menu, then *Apps and daily limits*.
- **Daily caps fill up sooner.** Lookups that fail now count too, so a run with many errors stops earlier in the day than before.
- **New menu keys.** `3` accounts (also logging in), `4` saved results, `5` trial run, `6` personal data, `7` settings, `H` guide, `C` continue. Item 2, which used to be the login, now checks one number.
- **A check from the menu stops at today's limit** unless you choose to wait. It used to wait, for days if it had to. The `check` command still waits unless you add `--no-wait`.
- **The menu saves an Excel result beside your list**, `<name of the list>-result.xlsx` (the last word is in the language of the menu), with a CSV of the same name next to it. The `check` and `report` commands still write `report.csv` by default.

### Added

**Windows (beta)**

- **A zip for Windows 10 and 11 (x64)**, `phone-app-checker-<version>-windows-x64.zip`: extract it and double-click *Phone App Checker*. No Node.js and no administrator rights needed; an icon on the Desktop if you want. The menu starts in Vietnamese until you choose a language. Unblock the zip before you extract it, because the program is not signed. **Not tried on a real Windows PC yet**: see the [guide](docs/install-windows.vi.md) (Vietnamese) and [what has been checked](docs/windows-checks.md#state).
- On Windows a result that is open in Excel is left alone and the new one goes beside it, and closing the window during a check saves the answers it has.

**Lists and results**

- **Excel.** `check`, `report`, `trial` and the menu read `.xlsx` files, also with a title above the table, several sheets (`--sheet`) or numbers that lost their first 0. With `--out` ending in `.xlsx`, the result keeps every row and column of your list, adds one column per app, and has a sheet with the people found on each app and a summary.
- **Consent column.** Name the column that says who agreed (`--consent-column`, or in the menu) and only rows with a clear yes are looked up. One clear no blocks the number. Unclear answers are listed, and you decide what they mean (`--consent-yes`).
- **Choose the phone column.** The program names the other phone columns, and warns when the chosen one looks like somebody else's number (staff, a relative, a driver). When only you can tell which one is right, the commands ask for `--column` and the menu asks you.
- **The plan before a check.** What will be read, how many numbers each app has to be asked, how long that takes, what does not fit into today, and where the result goes. Nothing is looked up before you start it. On the command line: `check --dry-run`.
- **Going on with a long list.** An unfinished check is remembered as one job. Press `C` in the menu, or run the same command again; numbers that are done are not asked again, however many days it takes.
- **One screen at the end of a check.** Per app: who was found, who is missing and why, and when to go on. Open the result, show it in its folder, or go straight to an account that needs you.

**Accounts and apps**

- **The main menu shows what each account can still do today**, until when it is limited, and which one needs you. *Accounts* says in words what is wrong with an account and what to do.
- **Remove an account** in the menu or with `account-remove`, with a reminder to unlink this computer in the app.
- **Turn apps on and off and change daily limits** in the settings, with the recommended limit beside them and a warning before you go higher.
- **Check one number** from the menu or with `check-number`. No result file is written.
- **Trial run.** Give the program people whose apps you know, in an Excel file it prepares for you. It says how many answers are right, wrong or missing, with row numbers. On the command line: `trial`.

**Personal data**

- **Erase one person** from everything the program keeps, with a list of your own files that still have the number: `6` in the menu, or `erase`.
- **Clear old results**, history, logs and upgrade copies: `6` in the menu, or `purge --older-than <days>`.

**Using it**

- **Open it with a double-click.** The macOS installer creates *Phone App Checker.command* in the *Applications* folder of your home folder, and on the Desktop if you want.
- **The first start asks for your language**, then offers the first login or the guide.
- **Errors in your language, with what to do next**, in all six menu languages: login failures, a broken config file, a list that cannot be read, a full disk. (Indonesian, Malay, Korean and Chinese are still unreviewed drafts.) The English text of the commands is unchanged.
- **The Mac stays awake during a check**, as long as the lid is open, and a notification says when a check ends or an account can no longer be used. It names no file, account or number.
- `accounts` marks an account whose login is gone (`no session: log in again`), and `doctor` warns about disabled accounts.
- A CSV that starts with Excel's `sep=;` line is read correctly.

### Changed

**Lookups**

- **Telegram** is asked about one number at a time, at least 3 seconds apart, without touching your contacts (see Fixed). A batch of 10 takes about 30 seconds.
- **Every lookup is paced and counted, even when it fails.** Numbers count against the daily cap as soon as they are sent. Errors, throttles, timeouts, a crash and a forced quit used to be free, and a failed lookup could be followed by the next one without the usual pause.
- **A daily cap holds for every calendar day.** A batch that is still out at midnight counts for both days, also when the program is killed during it. While the computer's clock shows an earlier day than the one already counted (after a flight west, or when it was set back), the account waits until that day begins.
- **Rests are not cut short.** After a throttle an account rests for at least `rateLimitCooldownMs`, also when the app names a shorter time. Only a run that goes on waiting tries again earlier, after a very short wait. Logging in again no longer ends a rest; `account-reset` does, or ending the rest in the menu, after a warning.
- **Numbers not tried yet go first**, then the ones tried longest ago. Numbers that never get an answer, failed before or were throttled can no longer use up every day's cap on a long list.
- **Zalo.** Zalo's own "too many requests" and "too many searches" answers now rest the account for 24 hours instead of counting as ordinary errors. The default cap is 30 numbers a day. That is an estimate from one user's report of a search lock; Zalo publishes no limit.
- **WhatsApp.** Only an explicit answer is stored. A number WhatsApp does not answer for stays `unknown`, and a completely empty reply rests the account. The library behind it is now Baileys 7.3.0 instead of a release candidate; a login saved by 0.3.0 needs no new pairing. **Not confirmed with a live account.**
- **LINE.** Lookups use LINE's ordinary HTTPS address, because its encrypted gateway has been refusing unofficial clients since November 2026. **Not confirmed with a live account.** A failed login no longer costs the login you already had.

**Results**

- **No result goes into the folder of the program**, where an update or uninstalling would delete it. The commands refuse it and the menu offers another place.
- **Updating a report keeps saved answers.** Apps that were not part of this run, or whose account is gone, keep their saved answers instead of turning into `skipped`.
- **Your files are safe.** The menu updates an earlier result of the same list without asking. It asks before it replaces anything else, and a workbook that Excel has saved since, because it may hold your notes. A missing folder can be created on the spot.
- **A CSV result is replaced only when it is of the same list and column and you have not edited it.** Otherwise the new one goes beside it (`report-2.csv`) and a line says so. `--force` replaces it.
- **A CSV that is not saved as UTF-8 or UTF-16 is refused with advice** instead of giving damaged names. Save the list as Excel or as *CSV UTF-8*.
- **Saved results** lists the last 20 checks, each with its own numbers, and makes a result again without asking any app. A result with missing answers says how many.
- The summary of the commands follows the chosen language. The English output and the values in the CSV are unchanged.

**Menu**

- `Esc` or `b` goes back everywhere, and each screen shows its keys. A file can be dropped on the list of recent files, and remembering recent files can be turned on again.
- Durations and dates follow the menu language. Colours can be read on light windows and on windows whose background is unknown.
- Logging in offers a ready-made name, says what each app needs, warns against using a main account, and ends with what the account can do today. You can leave a waiting login with `Esc` or `b`.
- The two Telegram codes are saved only once a login worked with them, are asked again when Telegram refuses them, and can be changed in the menu.
- **Ctrl+C is a stop, not a failure**, and the check can go on at once. The program waits for every batch it has sent, also with several accounts at work, says how long that can take at most, and keeps the answers. An account that is still connecting when you stop sends nothing more. Cancelling a login question exits with code 130 and no error.
- Apps turned off in the settings are not ticked for a check.
- Long digit runs that are hidden in titles and names are shown as `*****` instead of `<digits hidden>`, also by the commands.

**Release**

- The macOS archive bundles Node.js 24.24.0. The macOS test and release jobs run on `macos-15` because GitHub retired `macos-14`; pull requests that touch the archive build and verify it, and a weekly job looks for new advisories.

### Fixed

- **Telegram could rename and delete your own contacts.** Up to 0.3.0 each number was added as a temporary contact and deleted afterwards. If a number in your list was already in that account's Telegram contacts, your contact could be renamed to `chk…` and then deleted. Lookups no longer touch contacts at all; they go one number at a time, at least 3 seconds apart whatever the config says. Saved Telegram answers stay valid. The program cannot bring lost contacts back: [what to look for in your account](docs/telegram-setup.md#contacts-left-or-changed-by-version-030-and-earlier).
- **A batch that ends with an error keeps its answers** (Telegram, Zalo, LINE, Threema). Numbers that were not asked yet no longer count as failed, and on Telegram a dropped connection or a server error no longer sends the same lookup again.
- **One bad number no longer stops an account.** A batch that brought answers before an error counts as a success, so an account that works is not dropped, and the number that failed is given up on after two tries. A number that is always throttled no longer holds up the others of its batch.
- **Frozen Telegram accounts.** When Telegram has frozen the account, the program says so, stops using it and tells you to appeal. It used to call this a temporary limit and try again after every rest.
- **Hung connections.** Opening an account and checking a batch have time limits, so an app that stops answering can no longer hold up a run for ever.
- **A second window next to a running check.** Opening the menu, `accounts` or `report` while a check runs in another window can no longer damage the results database.
- **The menu stays open** after it has shown a file in Finder or opened the Telegram page.
- **The summary stays on screen.** The live dashboard no longer draws over it when a late message arrives.
- **Run history keeps each run's own counts.** It used to re-read the report file, which a later run may have replaced. Runs recorded by earlier versions have no counts; for those the screen says that it shows the current file.
- **Phone column.** The first column whose title looked like a phone used to win. Now a plain or customer phone title comes first, then other phone titles, then an app's name; a title that names somebody else (referrer, store, staff, relative, recipient, emergency contact) comes last, even when the customer's column is nearly empty. Between equally good titles, a column with almost no valid numbers is passed over. Titles such as `PhoneNumber` or `SĐT1` are understood, and a `Zalo` column that says yes or no no longer wins.
- **Report file.** A missing or read-only folder is refused before the check starts. If the file is replaced by something else during a check, the report goes beside it (`report-2.csv`) and the program says so. A full disk no longer leaves a cut-off report.
- Unticking every app no longer ticks them all again, and pasted text no longer triggers keys.
- Reports written by 0.1.0, or saved again as UTF-8 by a spreadsheet, are recognised and updated without `--force`.
- An account that cannot connect no longer makes its numbers look faulty, and results are saved before the connection is closed, also those other accounts bring in while it closes.
- **Ctrl+C stops sooner.** Telegram, Zalo, LINE and Threema are asked about no further number; the rest of the batch stays unfinished and does not count as failed. Up to nine more Telegram numbers used to be asked.
- **Logins in your language.** Viber, Matrix and Zalo logins showed some English sentences in the other languages, and a few failures did not say what to do next.
- `accounts` and the accounts screen say until when an account waits when the clock shows a day before the one it last worked on. They used to call it ready, or its limit used up.
- A program that is ended by force right after a short wait for the app no longer forgets the full rest.
- When 99 backups of the config file are in the way of an upgrade, the message says so.
- Closing the Terminal window during a check stops it gently: it saves the current batch and writes the report. Only a second Ctrl-C (or SIGTERM) quits at once.
- A full disk or a folder that cannot be written is no longer reported as a damaged database: the message names the problem and says that the saved results are intact. This also holds during the upgrade.
- Long waits follow the clock after sleep or a clock change, and flying west no longer resets the daily usage.
- `--max-age 0` no longer marks the answers it has just fetched as stale.
- Viber waits its minimum time before it reports `not_found`.
- WhatsApp: an account that WhatsApp asks for a passkey is told so at once instead of waiting for the timeout, and a server error is no longer called a broken login.
- Saving a theme or the Telegram keys into a config file of an older format keeps the backup of the old file.

### Security

- Workbooks and lists come from other people: sizes are limited, formulas and links are never written, and names of files and columns cannot send commands to your terminal.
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
