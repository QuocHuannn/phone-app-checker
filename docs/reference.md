# phone-app-checker reference

Detailed reference for the CLI. The [project README](../README.md) has the overview and quick start; this page documents behaviour, configuration, data handling and limits in depth.

Input: an Excel (`.xlsx`) or CSV list of phone numbers of people who agreed to be checked. Output: an Excel workbook that keeps your own rows and columns beside the answers (see [Excel files](#excel-files)), or a CSV with one row per number and one status column per app (Telegram, WhatsApp, Zalo, Viber, LINE, Threema, Matrix), plus a summary in the terminal.

Everything runs on your machine with **dedicated, disposable accounts**. Telegram, WhatsApp, Zalo, LINE and Viber are reached through open-source unofficial clients (or, for Viber, the real app); Threema and Matrix use their official lookup interfaces. Nothing is sent to a third party except the lookups the apps themselves make. **A Threema or Matrix lookup sends a hash of the number to the operator** (Threema Gateway, or your Matrix identity server); Threema's hash key is public, so the number is effectively disclosed.

> **Read this first.** The Telegram, WhatsApp, Zalo, LINE and Viber adapters drive an app in a way its terms of service do not allow, and the Threema and Matrix terms still apply to you. Checking accounts can be throttled, restricted or banned (you accept this risk by using the tool). Use dedicated accounts you can afford to lose, never a personal or business-critical number. Only check numbers of people who agreed to it: the tool cannot know who agreed; when your list says so, name that column with [`--consent-column`](#consent-column). See [responsible-use.md](responsible-use.md).

## Download for macOS (no Node.js needed)

Apple Silicon Macs (macOS 13.5 or newer) can run a prebuilt archive, `phone-app-checker-<version>-macos-arm64.tar.gz`, that carries its own Node.js runtime, precompiled JavaScript and dependencies. Verify the `.sha256`, unpack, and run `bash install.sh`. Then double-click `~/Applications/Phone App Checker.command`, or open a new Terminal and type `phone-app-checker` with no arguments, for the [interactive menu](#interactive-menu). Every command below works too, as `phone-app-checker <command>`. Step-by-step guide for non-developers: [install-macos.md](install-macos.md) (Vietnamese: [install-macos.vi.md](install-macos.vi.md)). Data, config and sessions live in `~/Library/Application Support/phone-app-checker`, never inside the program folder; keep customer lists in a dedicated local, non-synced folder (not `Documents`/`Desktop`/iCloud). The archive is built from this repository with `npm run release:build` (see [Development](#development)); the live-account checks listed under [What is verified, and what is not](#what-is-verified-and-what-is-not) still apply. The 13.5 floor is set by the bundled Node.js; the build and `release:verify` check every shipped Mach-O's minimum-OS load command, which is necessary but **not** a run on macOS 13.5 (only macOS 27 has run it). **Upgrading:** the first run upgrades your config in place (a 0.1.0 database is upgraded too); see [Config version and migration](#config-version-and-migration).

## Download for Windows (beta, no Node.js needed)

Windows 10 and 11 on x64 can run `phone-app-checker-<version>-windows-x64.zip`. **Beta:** not tried on a real PC yet ([what has been checked](windows-checks.md#state)). Unblock the zip (*Properties*, *Unblock*) **before** you extract it, then double-click `Phone App Checker.cmd`. It is not signed. Guide in Vietnamese: [install-windows.vi.md](install-windows.vi.md).

What differs from macOS:

- **Commands** go through the launcher: `"Phone App Checker.cmd" doctor`. It clears the `NODE_*` variables that change how Node.js works, sets `PHONE_APP_CHECKER_HOME` to `%LOCALAPPDATA%\phone-app-checker` and `PHONE_APP_CHECKER_DEFAULT_LANG` to `vi` unless they are set, and waits for a key after an error.
- **Installing is optional.** `Tao bieu tuong Desktop.cmd` copies the program to `%LOCALAPPDATA%\Programs\phone-app-checker\<version>`, switches `current.txt` there to it and puts an icon on the Desktop. Only files of the program are copied and deleted; anything else in these folders stays, and you are told where. No administrator rights, no registry, no change of `PATH`. A version that is still running is kept until the next installation. `Go cai dat.cmd` removes all of it and deletes the data only after you type `XOA`; files there that the program did not make are kept and named.
- **Results never go into the folder of the program**, also not `report.csv` when a Command Prompt is in that folder: an update or uninstalling would delete them. Work in the folder of your lists, or name the place with `--out`.
- **Drop a list into the open window**, never on the icon or on a `.cmd` file: Windows puts the name of the file into a command line, and a name such as `a&b.xlsx` can be read as a command. In a Command Prompt put every path in quotes.
- **An installation that was killed** (window closed, power cut) needs no repair: the next command notices it. The version in use was not touched.
- **`adb`** is only taken from folders that `PATH` names in full, or from a whole path in `adbPath`.
- **Privacy** comes from the folder. Windows has no modes 600 and 700, wherever these pages name them. Other normal users cannot enter your profile, an administrator of the computer can. The data is not encrypted: use BitLocker or device encryption. A result has the access rights of the folder you save it in. `doctor` warns when a data folder outside your profile is open to others, or when it cannot tell.
- **Awake and notified** use the PowerShell that comes with Windows. A company can forbid that, and it has not been tried on a real PC, so do not rely on either.
- **Closing the window** gives the program about 3 seconds. The answers it has are saved, the result file may be missing: start again and press `C`.
- **An open result in Excel** cannot be replaced; the new one goes beside it (`…-2.xlsx`).

## What it never does

No messages, calls, friend requests or group invites. It does not read or store names, avatars, user ids, last-seen or any profile data (Telegram's client library would cache the profiles it receives; the adapter disables that cache and scrubs sessions written by older versions). Logs show phone numbers masked (`+8490****567`), also inside URLs and file paths. The only place full numbers are stored is the local SQLite file and the report you asked for.

## Status values

| Value | Meaning |
| --- | --- |
| `yes` | The app answered that the number has an account. |
| `not_found` | The app did not return an account for the number. **Not proof the person has no account**: users can hide themselves from search by phone number (Telegram, Zalo, LINE), and Viber's answer depends on contact sync. |
| `unknown` | Not checked yet, or the check failed / was throttled. Re-run `check`; unknown results are retried. |
| `skipped` | App disabled or not selected (`--apps`) and without saved answers to keep (see [Which apps a report covers](#check)), or the number is outside the app's scope (Zalo only checks `+84`). |
| `invalid` | The cell is not a valid phone number (after normalisation with `defaultRegion`). Written for every app column. |

Report columns: `input` (your original cell), `e164`, `country`, `telegram`, `whatsapp`, `zalo`, `viber`, `line`, `threema`, `matrix`, `last_checked_at` (the newest time of **any** stored result for that number, an `unknown` attempt included, ISO-8601 UTC; empty for `invalid` rows; it says nothing about an individual app), then fourteen columns appended at the end: `<app>_checked_at` for the seven apps (when that app's `yes`/`not_found` itself was obtained; empty for `unknown`/`skipped`/`invalid`) and `<app>_stale` for the seven apps (`yes` when that `yes`/`not_found` is older than the max age or dated in the future, `no` when current, empty otherwise). The app columns follow the order of the app list, so read the report by header name, not by position. A `yes` or `not_found` is an observation at that time, not proof of identity or of a currently active account. A report from any release (0.1.0 with its five apps, 0.2.0, 0.3.0) is recognised as this tool's own and updated without `--force`.

## Requirements

- Node.js **>= 22.18** (the CLI runs the TypeScript sources directly; `node:sqlite` is built in). Tested on Node 24 and 22.18.0; the macOS archive bundles 24.24.0.
- npm (the LINE client comes from the JSR registry; `.npmrc` already points `@jsr` at `https://npm.jsr.io`). `package.json` `overrides` pins `thrift` (used by the LINE client) to `^0.25.0`, because 0.20.0 has published high-severity advisories, and `domutils` (used by the Telegram client's HTML parser) for the same reason; `npm audit --omit=dev` is clean with them. CI and the release build repeat that audit and fail on any new advisory.
- Per app, see [Per-app prerequisites](#per-app-prerequisites-and-limits).
- **Using the macOS download instead?** No Node.js or npm is needed: see [Download for macOS](#download-for-macos-no-nodejs-needed). The two requirements above apply only to running from source.

## Install

```sh
git clone https://github.com/QuocHuannn/phone-app-checker.git phone-app-checker && cd phone-app-checker
npm ci
cp checker.config.example.json checker.config.json     # then edit; checker.config.json is git-ignored
```

Run the CLI as any of:

```sh
npm run cli -- <command>          # used in all examples below
./bin/phone-app-checker.js <command>
npm link && phone-app-checker <command>
```

`npm run cli -- --help` and `npm run cli -- <command> --help` list every option.

## Interactive menu

Run `phone-app-checker` (or `npm run cli`) **with no arguments in a terminal**. The menu opens only then, and only when both stdin and stdout are terminals; piped or in a script, no arguments still prints the usage and exits `1`. Every action runs the ordinary command, so locks and the install/uninstall exclusion are taken and released per action. The [install guide](install-macos.md#quick-start) shows the main screens.

| Key | Screen | Commands behind it |
| --- | --- | --- |
| `C` | Continue the last check that is not finished. Only there when there is one; if its list is gone, a note says where it was. | `check` |
| `1` | Check a list | `check --no-wait` |
| `2` | Check one number | `check-number` |
| `3` | Accounts: log in, add, remove, end a rest | `login`, `account-remove`, `account-reset` |
| `4` | Saved results and history | `report` |
| `5` | Trial run with numbers you know the answers for | `trial` |
| `6` | Personal data: erase a person, clear old results | `erase`, `purge` |
| `7` | Settings: apps, limits, language, colours | |
| `H` `L` `0` | Guide, language, quit | |

- **Keys.** Arrows and Enter, or the key in front of a line. `Esc` or `b` goes back at every question and in every list; in the main menu `q` quits. PgUp / PgDn scroll a screen that is cut off. Because `b` means back, an account called `b` can only be created on the command line. Ctrl+C or Ctrl+D ends the menu; during a check Ctrl+C stops the check. Each screen shows its keys in its last line.
- **First start.** When a language can be saved, no account is logged in and the data folder has no `checker.db` yet, the menu asks for the language (the one of the system is offered), then offers the first login or the guide. `welcomed.json` in the data folder keeps it from showing again.
- **Check a list.** Drop the file on the window (quoted, backslash-escaped, `file://` and `~` paths are understood) or pick one of the **last 5 files**. When only a person can tell which sheet or phone column is meant, the menu asks. Then comes **the plan**: the file, the columns, the numbers, what each app has to be asked and how long that takes, what does not fit into today, and where the result goes. Everything can be changed there: the apps, the phone column, the consent column and its unclear answers, the sheet, the place of the result. Apps turned off in the settings are listed but not ticked. Nothing is looked up before *Start*.
- **Start, and stop at today's limit** is the default. *Start, and wait until all is done* keeps running through rests and daily caps, like `check` without `--no-wait`.
- **The result** goes to `<name of the list>-result.xlsx` next to the list (in the current folder when that one is not writable), with a CSV of the same name beside it. The last word is in the language of the menu (`-ket-qua` in Vietnamese). An earlier result **of the same list** is updated without a question. The menu asks before it replaces any other file, a workbook that another program has saved since, or one that is open in another program, and offers a free name. A missing folder can be created on the spot; the list itself, the data folder and a folder without write permission are refused.
- **The end of a check** is one screen: per app who was found, who is missing and why, when to go on, what was left out of the list, and where the result is. `O` opens the result, `F` shows it in its folder, `3` leads to an account that needs you, `C` goes on at once after a stop.
- **Accounts.** One table with what each account used today, its state in words and what to do. Enter logs the highlighted account in again, `n` adds one, `x` removes it, `r` ends its rest; the last two ask first, with "no" as the default answer. Without colours or arrow keys the keys are typed with the number of the row: `x2`, `r2`. Logging in asks for the app, a name (Enter takes `tg1`, `wa1`, `zalo1`, ...) and what the app needs; see [Login screens](#login-screens-qr-codes-pairing-codes-telegram-credentials).
- **Saved results.** The last 20 `check` runs, newest first, each with the numbers it ended with. A run whose result file is gone, or was changed since, says so. `R` makes the result of a list again from the saved answers of every app, without asking any. Runs are recorded in `runs.json` (mode 600, written atomically). Runs recorded before 0.4.0 have no numbers: theirs are read from what the report file contains now, and the screen says so.
- **Settings.** Turn apps on and off and change their daily limits (raising one above the default asks first), choose the colours and the language, stop or resume remembering recent files, and see where the data folder and the config file are. Apps, limits and the theme are saved in `checker.config.json` (mode 600, atomic), the language in `menu-language`. Without an app home (a source checkout) the theme and the language last for the session only.
- **A broken config file** is explained on the main menu, with what to fix; the menu can show the file in its folder and read it again.

**Language.** The menu, the login screens and the messages and summary of the commands are translated; the CSV, the English command errors and `doctor` are not. Precedence: `phone-app-checker --lang <code>` (a hidden flag that opens the menu in that language; only valid on its own) > the environment variable `PHONE_APP_CHECKER_LANG=<code>` > the saved choice > the answer at the first start > English. `login` has the same hidden flag. An unsupported value (anything other than the six codes below, any case) gives English, silently; an empty one counts as unset. The saved choice is the file `menu-language` (just the code, mode 600, written atomically) in the app home; it is removed by `uninstall.sh --purge-data` together with the rest of that folder. A language file that is missing, a symlink, oversized, owned by someone else, or readable or writable by others is ignored.

| Code | Language | Status |
| --- | --- | --- |
| `en` | English (default) | source text |
| `vi` | Tiếng Việt | the original menu text |
| `id` | Bahasa Indonesia | first-draft, machine-quality; needs native-speaker review |
| `ms` | Bahasa Melayu | first-draft, machine-quality; needs native-speaker review |
| `ko` | 한국어 | first-draft, machine-quality; needs native-speaker review |
| `zh` | 简体中文 | first-draft, machine-quality; needs native-speaker review |

Messages live in `src/i18n/`: one typed catalog per language, checked at compile time (`satisfies Catalog`) and by `tests/i18n.test.ts` (identical keys, identical placeholders, no empty strings, no control characters, no key that nothing uses). Non-English catalogs are loaded on first use. **Translations other than English and Vietnamese are first drafts and have not been reviewed by native speakers.**

### Terminal UI (colours, arrow keys, progress bar)

Three output tiers, chosen once at start:

| Tier | When | What it does |
| --- | --- | --- |
| rich | stdout is a TTY, `TERM` is set and not `dumb`, no `NO_COLOR`, no `--plain` | colour, arrow-key lists, spinners, the live dashboard |
| lines | a TTY without those features | numbered prompts, plain progress lines |
| plain | `--plain`, `PHONE_APP_CHECKER_PLAIN=1`, `NO_COLOR`, `TERM=dumb`, an unset `TERM`, or output that is not a terminal | no colour, no cursor movement, no raw keys, ASCII icons; timestamped `HH:MM` lines while a run is going |

Everywhere outside the rich tier nothing writes an ANSI escape sequence. `--plain` is a global flag and sets the same mode as `PHONE_APP_CHECKER_PLAIN=1`, also for the menu: its screens keep their content and become numbered lists. The UI layer is `src/ui.ts`, `src/select.ts`, `src/progress.ts` and `src/menu/widgets.ts` (hand-written ANSI; no UI dependency).

- **Icons.** `✔` ready, `●` working, `○` waiting or not there, `◷` resting or at the daily limit, `✖` needs you, with ASCII stand-ins on the plain tier. Boxes have a left bar only, so Korean and Chinese characters can never push a border out of line.
- **Small windows.** Text is wrapped to the window, lists and panels scroll, and long paths in a title are cut from the left. The screens are tested at 80 x 24 and 60 x 18.
- **The terminal is restored** (raw mode, hidden cursor) on every way out: a choice, going back, Ctrl+C, an error, `SIGINT` / `SIGTERM` / `SIGHUP` and exit.
- **Run dashboard.** On the rich tier `check` draws one panel, at most once a second:

  ```text
  ╭─ Checking customers.xlsx · 50 numbers ───────────────────────────────────────
  │ ████████████░░░░░░░░░░░░░░░░  44%  44 of 100 checks · running for 6 s
  │ Stops about 15:03 (in 38 s); 20 checks left for another day
  │
  │ APP        DONE  YES  NOT FOUND  UNKNOWN  NOW
  │ telegram  40/50   20         20        0  ○ next batch in 0 s
  │ zalo       4/50    2          2        0  ○ next batch in 0 s
  │
  │ Left today: telegram 160 · zalo 26
  │ 15:02 zalo zalo1: 1 checked, 46 left
  │ Log: ~/Library/Application Support/phone-app-checker/data/check-<timestamp>.log
  ╰──────────────────────────────────────────────────────────────────────────────
  Ctrl+C stops and saves the result (run again to continue)
  ```

  It shrinks in small windows and is erased before the end of the run is shown. `--progress lines` writes plain lines instead (for logs; at most one every 10 s), `--progress off` nothing extra; the default `auto` is the dashboard on a rich terminal and nothing extra anywhere else. In the plain tier, lines are prefixed with the local `HH:MM`.
- **Run log.** Every `check` writes `check-<timestamp>.log` in the data folder (mode 600, masked numbers), and so does a `trial` from the menu; the 5 newest are kept. A single number leaves none.
- **Awake and notified (macOS, Windows beta).** While a `check` or `trial` runs, `/usr/bin/caffeinate` keeps the Mac from falling asleep by itself; closing the lid still puts it to sleep. On Windows the program asks for the same through PowerShell, which is untested on a real PC. When stdout is a terminal, a notification says when the run ends, and when an account can no longer be used. It names no file, account or number.
- **Theme.** `theme` in the config and the `--theme` flag take `auto` (the default), `dark`, `light` or `high-contrast`. `auto` reads the background from `COLORFGBG`; where the terminal does not set it (Terminal on macOS does not), it uses colours that can be read on light and dark. Precedence: `--theme <mode>` > `theme` in `checker.config.json` > `auto`. The theme only affects the rich tier. Implementation: `resolveTheme` in `src/ui.ts`.

### Exit codes

| Code | When |
| --- | --- |
| `0` | The command did its work. For `check` and `trial` this does **not** mean that every number was answered: read the end of the output. |
| `1` | An error; no valid number, or nobody who agreed (`check`, `report`); a `FAIL` (`doctor`); something is left (`erase`, `purge`). |
| `130` | Stopped with Ctrl+C or cancelled at a question. `check` has written its report. |

## Configure

`checker.config.json` is optional; every key falls back to the built-in default. If the file is a symbolic link, saving a setting in the menu puts an ordinary file in its place and leaves the file it pointed to unchanged. Unknown keys are rejected so typos fail loudly. [`checker.config.example.json`](../checker.config.example.json) contains every key with its default.

| Key | Default | Meaning |
| --- | --- | --- |
| `configVersion` | `3` | Written by the tool. A file without it is a 0.1.0 file and is upgraded automatically (see [Config version and migration](#config-version-and-migration)); a file with a newer number than this build knows is refused untouched. |
| `defaultRegion` | `"VN"` | Country used for numbers written without a country code (`0901234567`). ISO-3166 alpha-2, upper case, and a real country (`GB`, not `UK`): an unknown code would mark every national number invalid, so it is refused. |
| `dataDir` | `"./data"` | Sessions (secrets!), SQLite results. |
| `maxAgeDays` | `30` | `yes` / `not_found` younger than this are reused, not re-checked. |
| `theme` | `"auto"` | Rich-tier colour theme: `auto`, `dark`, `light` or `high-contrast` (see [Terminal UI](#terminal-ui-colours-arrow-keys-progress-bar)). `--theme` overrides it for one run; menu item 7 (*Settings*) saves it when there is an app home. |
| `apps.<app>.enabled` | telegram/whatsapp/zalo `true`; viber/line/threema/matrix `false` | Apps checked when `--apps` is not given. |
| `apps.<app>.batchSize` | 10 / 20 / 1 / 100 / 1 / 1 / 1 | Numbers per call (whole number, at least 1), in the order telegram / whatsapp / zalo / viber / line / threema / matrix. |
| `apps.<app>.dailyCap` | 200 / 300 / 30 / 1000 / 50 / 100 / 100 | Numbers per account per local day (whole number, at least 1), same order. A number counts as soon as it is sent, whatever becomes of the lookup. A batch that is still out at midnight counts for both days. A batch that was out when the program was killed counts again for the next day the account is used, however much later that is, so that the cap is never exceeded: such a kill costs at most one batch of that day. While the computer's clock shows an earlier day than the one already counted (after a flight west, or when the clock was set back), the account waits until that day begins. The Zalo value is an estimate from one user's report of a search lock; up to 0.3.0 the default was 100, and a config file that sets `dailyCap` keeps its value. |
| `apps.<app>.minIntervalMs`, `jitterMs` | see example | Pause between two batches on one account (`min + random(0..jitter)`). Telegram always gets at least 3 seconds between two lookups; the program says so when the value is lower. Every duration setting is in milliseconds and at most one year, so an extra zero fails loudly instead of hanging a run. |
| `apps.<app>.rateLimitCooldownMs` | 6 h / 6 h / 24 h / 12 h / 24 h / 1 h / 6 h | Shortest rest after a throttle, same order. A longer wait named by the app is honoured. When the app names a wait no longer than the normal pause, a `check` that waits (without `--no-wait`) tries again after that pause, and rests at least twice as long each time it is throttled again (up to this value); the next run still takes the full rest. |
| `apps.<app>.errorCooldownMs` | 10 min | Rest after an unexpected error (a call that ran into its time limit included). An account failing 3 batches in a row is dropped for the rest of the run. |
| `apps.<app>.maxParallelAccounts` | `1` | How many accounts of this app may have a batch in flight at once (whole number, at least 1). `1` is the 0.1.0 behaviour. Viber is always one (a single device) and a higher value is refused. |
| `apps.<app>.options` | | App-specific settings, below. |

Defaults are conservative guesses: platforms do not publish limits (the Threema and Matrix values are guesses too, written without a live trial). Tune them with a small pilot run of your own. **Throughput = number of accounts x `dailyCap` per day**: 10 000 numbers on one Telegram account at the default `dailyCap` of 200 takes 50 days, so plan for several accounts or a higher, tested cap.

**Parallel accounts.** `maxParallelAccounts` above 1 only helps when a batch takes long compared with the pause between batches: with quick batches the run is bound by pacing and extra parallelism gains nothing (simulation in [performance.md](performance.md#parallel-accounts)). `accounts` shows each account's average and last batch time; measure first, raise one step at a time, and remember that more simultaneous sessions raise the ban exposure. The whole batch is charged to the daily cap before it is sent, so the cap is never exceeded, and errors, throttles, crashes and a forced quit cost the same as an answer.

### Config version and migration

`configVersion` is `3` since 0.3.0 (2 added it in 0.2.0; 3 adds `theme`). A file without it is the 0.1.0 format and upgrades through both steps. The first time this version reads an older file it validates the upgraded content, writes a mode-600 backup created exclusively — `checker.config.json.v2.bak` for a 0.2.0 file, `checker.config.json.v1.bak` for a 0.1.0 one; an existing backup is never overwritten, a numbered `.v2-2.bak` is added — replaces the config atomically (mode 600) and prints one line on stderr naming the backup. Running again changes nothing. Unknown keys are still rejected, and a file with a newer `configVersion` than this build knows is refused untouched (`the config file needs a newer version of this program (configVersion N, supported 3)`). The menu's own writes (the Telegram keys, the theme, apps and limits) go through the same upgrade first, so they keep the backup too. The upgrade is **one way**: 0.2.0 refuses a version-3 file for the same reason. To go back, copy the `.v<N>.bak` over `checker.config.json` and install the older build (the older build also needs the database backup — see [Data and secrets](#data-and-secrets)).

App-specific `options`:

| App | Option | Notes |
| --- | --- | --- |
| telegram | `apiId`, `apiHash` | From <https://my.telegram.org/apps>. The menu asks for them once (api_id digits only, api_hash 32 hex characters, hidden while typing) and saves them here (atomic write, mode 600, other settings kept). Leave `null` to use `TELEGRAM_API_ID` / `TELEGRAM_API_HASH` from the environment. A value in the file wins over the environment. |
| whatsapp | `pairingPhone`, `loginTimeoutMs`, `connectTimeoutMs` | `pairingPhone` (e.g. `"+84901234567"`) makes `login` print a pairing code instead of a QR when no `--method` is given. The menu and `--method code --phone <number>` need no config edit. |
| zalo | none | |
| viber | `registeredQuery`, `syncedQuery`, `authQuery` (**all three required**), `serial`, `adbPath`, `dbPath`, `contactAccountName`, `contactAccountType`, `syncTimeoutMs`, `pollIntervalMs`, `minWaitMs`, `stablePolls`, `foreground` | The Viber database schema is **not built in**: you supply read-only SQL found with `scripts/viber-discover-schema.sh`. The placeholders in the example file are intentionally invalid SQL. See [docs/viber-setup.md](viber-setup.md). |
| line | `loginMode` (`qr` / `password`), `device` | See [docs/line-setup.md](line-setup.md). |
| threema | none (`credentials.json` per account) | The Gateway ID and secret are asked at login and saved in the account directory (mode 600). See [docs/threema-setup.md](threema-setup.md). |
| matrix | `homeserver` (default `https://matrix.org`), `identityServer` (default `https://vector.im`) | The login obtains an identity-server token and saves it (mode 600); the homeserver session is discarded. See [docs/matrix-setup.md](matrix-setup.md). |

## Log in (once per account)

Each account is a directory `data/sessions/<app>/<account>`; every directory counts as one account for that app. Use several accounts per app to spread the load.

```sh
export TELEGRAM_API_ID=1234567 TELEGRAM_API_HASH=0123456789abcdef0123456789abcdef   # or set in the config
npm run cli -- login telegram --account tg1                      # phone number, login code (hidden), 2FA password (hidden)
npm run cli -- login telegram --account tg1 --method qr          # QR code: Telegram > Settings > Devices > Link Desktop Device
npm run cli -- login whatsapp --account wa1                      # QR -> Linked devices on the phone
npm run cli -- login whatsapp --account wa1 --method code --phone +84901234567   # 8-character pairing code instead of a QR
npm run cli -- login zalo     --account z1                       # QR in the terminal, scan it in the Zalo app
npm run cli -- login viber    --account vb1    # only VERIFIES the emulator/phone setup, see docs
npm run cli -- login line     --account l1     # QR or e-mail/password + PIN on the phone
npm run cli -- login threema  --account th1                       # Gateway ID, then the secret (hidden); verified with a credits call
npm run cli -- login matrix   --account mx1                       # homeserver, user name, password (hidden) -> identity-server token
```

Account names: 1-32 letters, digits, `-`, `_`. Re-running `login` for the same account refreshes its session and clears its disabled flag. It does not end a rest: the login says until when the account still rests, and only `account-reset` ends that early. Today's usage stays counted too. A first login that fails or is interrupted (Ctrl-C/SIGTERM) removes the half-created directory and registers nothing; account state in the database is only touched after a successful login. Login output (QR codes, URLs, pairing codes) is printed verbatim; it never contains customer numbers. Everything else (scheduler logs, top-level errors) masks every phone-like digit run, including inside URLs and paths. A WhatsApp account whose directory holds no linked device (for example after a failed re-pair) is disabled with a `login whatsapp --account <name>` hint instead of being retried on every run.

`login <app> --account b` is valid, but the menu cannot create an account called `b`: there `b` means "back". Threema and Matrix store `credentials.json` in the account directory; a failed login saves nothing and leaves an earlier working login as it was.

### Login screens: QR codes, pairing codes, Telegram credentials

- **One QR renderer for every app** (`src/qr.ts`). The code is drawn with *explicit* colours (pure black on pure white half blocks, white quiet zone of 4 modules, or 2 when the window is short), so it is the same on dark and light terminal themes and square on screen. Without colours (`NO_COLOR` set, `TERM=dumb`, output not a terminal, or a `CI` variable that Node reads as "no colour") it prints a plain `##` / blank version with a note: that one is only right on a light theme. If the window is too small the code is **not** drawn (a wrapped code cannot be scanned): a message gives the columns x rows needed, and the code appears by itself when the window is big enough. WhatsApp's current code is 61 modules (a 277-character link, measured on a live capture) and needs a window of about 72 x 39 (columns x rows; 68 x 37 with the smaller quiet zone): the default 80x24 Terminal window is too short for it, so expect the enlarge message there. When the service rotates the code (WhatsApp every ~20 s after the first one, Telegram every ~30 s, Zalo after ~100 s) the new one replaces the old one on a terminal and is marked `New QR code (#n)`; it is removed when the login ends.
- **Why the old picture did not scan.** The previous `qrcode-terminal` `small: true` picture used the terminal's own colours, a 1-module border (and none at the bottom for an odd size), and a WhatsApp code of 61 modules is 31+ rows, so it does not fit a default 24-row window. `tests/qr.test.ts` rasterises both outputs and decodes them with jsQR: the old one decodes only with ideal dark-theme colours (so a dark theme alone does not explain a failure: that was *measured*, not assumed) and is inverted on a light theme; the new one decodes on dark, light and hostile themes. That is a simulation, not a phone camera.
- **WhatsApp.** The menu offers the pairing code first (recommended) and asks for the account's phone number, checked with the same normaliser as a list. `login --method code --phone <number>` asks Baileys for an 8-character code and prints it with *Link with phone number*. The other way is the QR code. Since 2026-07-28 WhatsApp wants a second code right after a scan (`companion_reg_refresh`), which Baileys 7.3.0 answers; the adapter uses the WhatsApp Web version WhatsApp serves instead of the bundled one. Not yet confirmed with a phone: see [docs/whatsapp-setup.md](whatsapp-setup.md).

- **Zalo.** zca-js hands over the login QR only as a PNG (`data.image`; its `data.code` is a different, internal token). `src/qr-png.ts` reads the module grid back out of that picture (plain-PNG decoder on Node's `zlib`, no dependency; tolerates the rounded finder corners of Zalo's picture) and redraws it with the shared renderer, so no file is written. Only if the picture cannot be read does the adapter fall back to saving `login-qr.png` (mode 600, inside the account directory, deleted afterwards), printing its path and, on a macOS terminal, opening it.
- **Telegram.** Two ways: a QR login (`client.start({ qrCodeHandler })`: mtcute 0.32 supports it; every token Telegram issues is drawn, a two-step password is asked hidden after the scan, nobody scanning for 5 minutes ends the login), or phone number + login code. The menu puts the QR code first only when it fits in the window. With no `--method` the command keeps asking for phone + code. The menu asks for the `api_id` / `api_hash` first when they are missing, and opens <https://my.telegram.org/apps> only on a terminal and only after a yes. The tool ships no shared pair: that would break Telegram's rules. See [docs/telegram-setup.md](telegram-setup.md).
- **LINE** uses the same renderer for its QR URL.

Step-by-step guides with the exact prompts, risks and error meanings: [README.md](README.md).

## Check

```sh
npm run cli -- check customers.csv --out report.csv
npm run cli -- check customers.xlsx --out customers-result.xlsx --sheet "December" --consent-column "Agreed"
```

- The phone column is auto-detected from the titles and the first 200 rows. The title decides: a plain phone title or the customer's phone first (`phone`, `SĐT`, `Số ĐT`, `mobile`, `Customer phone`), then a plain `contact` / `liên hệ`, then any other phone title, then an app's name (`Zalo`). Titles written together (`PhoneNumber`, `SĐT1`) are read as separate words. A title that names somebody else (referrer, store, staff, relative, partner, driver, recipient, emergency contact, ...) comes last, because those people may not have agreed to be checked: when such a column is the only choice, `check`, `report` and the menu warn, and when a column without a phone title is full of numbers too, the commands refuse and ask for `--column` and the menu asks you to pick. The cells only choose between columns with equally good titles: the first one with valid numbers in at least one row in ten wins. A nearly empty `Phone` column therefore never loses to a full `Parent phone`. A column titled as a phone number stays the choice even when none of its cells is valid; without any promising title the cells alone decide. When there are other phone columns, even nearly empty ones, `check`, `report` and the menu name them (`this file has other phone columns: 1 "Referrer phone"; ...`): make sure the right column is used. Force it with `--column phone` or `--column 3` (1-based). Delimiter `,` `;` or tab, line endings LF / CRLF / CR, a UTF-8 BOM, a first line `sep=;` (skipped, and it names the delimiter) and Excel's **Unicode Text** export (UTF-16 with BOM) are handled. An `.xlsx` workbook is read as such (see [Excel files](#excel-files)); any other binary file is refused. Cells Excel turned into scientific notation (`8.49E+10`) lost their digits and are reported `invalid`, never guessed.
- A CSV has to be UTF-8, or UTF-16 with a byte order mark (Excel's "Unicode Text"). Any other encoding is refused before anything is asked, because it cannot be told apart safely and names would come out wrong: open the file in Excel and save it as `.xlsx` or "CSV UTF-8".
- Numbers are normalised to E.164, de-duplicated (first spelling is kept in the `input` column) and checked once per app.
- `--apps telegram,zalo` limits the run.
- **Which apps a report covers.** A new report file has the apps asked for; every other column is `skipped`. When `--out` is an earlier report, `check` and `report` also keep every app that has saved results for these numbers, so updating a report never loses answers (a number without a saved answer is `unknown` there). `check` names the apps it kept; its summary covers only the apps of the run.
- `--max-age 7` reuses answers younger than 7 days (`0` re-checks everything; the answers fetched by that run are not marked stale); a result dated in the future is never reused, even with `--max-age 0` or a huge value. `report` accepts `--max-age` too (it only decides which cells are flagged stale).
- **Output file safety.** `--out` must not be the input CSV (also through a symlink or hard link) nor anything inside `dataDir`, however its letters are cased on a case-insensitive volume (macOS, Windows), even when the file does not exist yet. An existing `--out` is replaced only when it is a previous report of this tool (or empty); any other existing file needs `--force`. A previous report is replaced without a word when it was made from the same list file, sheet and column and nobody changed it since, so a script can use the same `--out` every day. When it belongs to another list, or a CSV was changed (saved in Excel, a note added), it is left alone, the result goes beside it (`report-2.csv`, which the next run then uses again), the command says where, and the exit code stays the same; `--force` replaces it. The CSV beside a workbook follows the same rule, also with `--force`. A CSV from before 0.4.0, which has no record in `runs.json`, counts as unchanged when every cell is as this program writes it, and as the same list when a remembered run says so or all its numbers are in the list. The folder must exist and be writable, which is checked before anything is looked up. If the file at `--out` is replaced by something else **while a check runs**, it is left alone and the report goes beside it (`report-2.csv`); the command says where. Cells that a spreadsheet would run as a formula (`=`, `+`, `-`, `@`, tab, CR or LF at the start, also in full-width form or after spaces) are written with a leading `'` in the `input` column. The report is written to a private temp file and renamed into place, so an interrupted run never leaves a half-written report; temp files of killed runs are removed by the next run once they are 15 minutes old.
- **One run at a time.** `data/check.lock` stops a second `check` from sharing accounts with a running one (a second WhatsApp connection would disable that account). `login`, `account-reset`, `account-remove`, `check-number`, `trial`, `erase` and `purge` take the same lock, so they refuse to run next to a `check` (or each other) instead of changing an account or answers that are in use; wait for the other command or, if its process is gone, delete the lock file. The lock is published atomically (private file + `link()`), and a stale lock (dead owner) is reclaimed under a separate guard `check.lock.reclaim`. A guard left by a process killed *during* that recovery is **never** broken automatically (breaking it cannot be made safe against a second reclaimer): the command stops with `Lock recovery was interrupted … Repair: … delete …` and a person removes the named file once no command is running. Non-`ENOENT` read errors on the lock (permissions, I/O) are surfaced, never treated as a stale owner. The lock trusts a pid on this host: use a local, non-synced data directory.
- **Lifecycle exclusion (install/uninstall vs commands).** Every command (`check`, `login`, `report`, `accounts`, `account-reset`, `doctor`, `check-number`, `trial`, `account-remove`, `erase`, `purge`) registers in `~/Library/Application Support/phone-app-checker-lifecycle/shared/<pid>.<token>` **before** the home is bootstrapped or any database opened. `install.sh` / `uninstall.sh` publish `maintenance.lock` there, hold it for their whole run (including the `DELETE` prompt and the copy) and then read the registrations; every command reads the barrier after registering, so neither side can miss the other. The directory is outside the app home, the install tree and any `dataDir`, so it also covers `--config`, an external `dataDir` and another `PHONE_APP_CHECKER_HOME`. Maintenance waits up to 3 s for registered commands (then refuses naming the pid); registrations of dead processes are ignored. A barrier left by a killed install/uninstall fails everything closed with `An earlier install or uninstall … was interrupted … delete …maintenance.lock` and is never broken automatically. Every refusal (barrier, registration, run lock, reclaim guard) names the exact file and says `if nothing is running, delete <file>`: after a crash or power cut the recorded pid may have been reused by an unrelated process, and a pid that exists but cannot be signalled (EPERM) counts as alive in both Node and the shell scripts, so the check fails closed. The hidden `data-dir` command is exempt (the scripts call it while holding the barrier).
- Results are committed to SQLite after every batch. **Ctrl-C (or SIGTERM) stops dispatching, waits for the answers that are on their way, writes the report and exits 130**; a second Ctrl-C or SIGTERM quits immediately. Closing the terminal window (SIGHUP) stops the run in the same gentle way and never counts as a second Ctrl-C. Apps that are asked number by number (Telegram, Zalo, LINE, Threema) get no further number: the rest of the batch stays unfinished, does not count as failed, and is asked first next time; only today's cap still counts it. Any other batch is finished. An account that is still connecting when the run is stopped sends nothing, and its numbers are not charged. With `maxParallelAccounts` above 1 the program waits for every batch in flight, each up to its own time limit, and keeps the answers it already has. After the first Ctrl-C it says how long that can take at most. Running again continues where it stopped; numbers with a fresh answer are not asked again. A re-check that gets no answer never overwrites an earlier `yes` / `not_found`: the old answer stays, **but it is not re-confirmed**: its own time is in `<app>_checked_at` and `<app>_stale` flags it once it is older than the max age (`last_checked_at` is the newest time across all apps and attempts, so it can look recent while one app's answer is old). SIGKILL cannot be handled: results committed before it are kept, but the in-flight batch may be asked again and Viber's injected contacts may not have been cleaned up (Viber removes leftovers at the start of the next batch). Use one Ctrl-C and wait for the report. A sleeping laptop suspends the run until it wakes.
- A batch that keeps failing with an unexpected error although this run already got answers (e.g. one number a platform rejects) is retried, then parked after two failures and left `unknown` for this run, even when it is the last batch left. No account is put on cooldown for it (cooldowns its failures caused are lifted) and a parked batch does not count as an account failure; the account is dropped for the run after three other failures in a row, or after three parked batches in a row without an answer in between. Apps that are asked number by number (Telegram, Zalo, LINE, Threema) end the batch at the first error: the answers before it are kept and prove that the account works, only the number that failed is retried and parked, and the numbers behind it go back to the front of the queue. A session that will not open counts against the account only: its numbers go back to the front of the queue and are not remembered as failed. With no success yet in the run, repeated failures are treated as an outage: the account is dropped for the run after three in a row (not banned: usable again next run). Numbers from a failed batch are remembered in the database until they are answered; the next run checks them **one by one, behind the numbers never tried**, so the healthy numbers that shared a batch with a rejected one get their answer, and a few rejected numbers at the top of the list cannot stop everything behind them.
- **Order.** Numbers never tried come first, in the order of the file, then the others, the one tried longest ago first. A number counts as tried once it was sent, even when no answer came back (throttled, failed, or cut off by a crash). Within a run, a number whose lookup was throttled goes behind all others, those of its own batch included.
- **Time limits.** Opening an account and checking a batch each have a time limit (3 to 5 minutes for most apps, longer for a large batch and for Viber). A call that takes longer counts as an unexpected error.
- `check <file> --dry-run` shows what the check would do and how long it would take, app by app: numbers to ask, saved answers used again, what is left of today's cap, the earliest finish, and the days it takes when it stops at the daily cap. It asks no app, writes no report and works while another check runs.
- When every account is cooling down or at its daily cap, `check` sleeps until one is available, which can mean days for big lists. On a Mac the command keeps the computer from falling asleep by itself; keep the lid open. On Windows it asks for that too, but do not rely on it: check the power settings. Or pass `--no-wait` to stop instead and re-run later (cron).
- **Progress.** On a terminal the run dashboard is drawn in place (see [Terminal UI](#terminal-ui-colours-arrow-keys-progress-bar)); `--progress lines|off|auto` chooses plain lines, nothing, or the default, and `--plain` removes colour and cursor movement. Without a terminal the output is plain lines. Per-batch detail goes to the run log `check-<timestamp>.log` in the data folder (last 5 kept).
- **Run summary and INCOMPLETE banner.** Every app gets one line `needed N, attempted A, conclusive C, inconclusive I` with a reason (`no usable account`, cooldown, daily cap, errors, parked batches, unknown answers), and `(all conclusive)` replaces `(done)` only when nothing is inconclusive. If any number has no fresh `yes`/`not_found` from this run, a banner is printed **last** (after `Report written to …`; on the rich tier and in the menu the closing box carries the same facts instead, and the per-app lines and the banner go to the run log): `INCOMPLETE: X of Y checks have no fresh yes/not_found answer. The report is NOT final …` with per-app reasons (`no_accounts`, `adapter_error`, `aborted`, cooldown, daily cap, …) and `Next resume: <local time>` when known (earliest across apps). Apps without any logged-in account are included (`no_accounts`; also logged as `no accounts ... Run: login <app>`) and stay `unknown`. Exit code stays `0` (`130` if interrupted): it means the command produced its output, **not** that every number was conclusively checked, so read the banner and the `<app>_stale` columns. A file with zero valid numbers is an error: `check` exits `1` with `no valid phone numbers (N invalid); check --column …` before the store is opened and writes no report.
- **Reading the summary.** A run ends with `Done in <time> · N numbers · U unfinished` (U = lookups still without an answer, one per number and app), the per-app table whose cells are `N (P%)` where P is the share of input rows, a `TOTAL` line and a top-10 country table whose percentages are shares of all shown app-cells (not a within-country rate), `Accounts used: <app> <account> · ...` and the report path. `accounts` prints a batch-time column (average / last) per account, which is how you decide whether to raise `maxParallelAccounts`.
- **Long lists.** A list longer than the daily limits is one job that takes several runs: run the same command again each day (`--no-wait` stops at the limit). As long as the file and the choices are the same, its answers count as fresh until every number was asked once, even when that takes longer than `maxAgeDays`; numbers that stay `unknown`, or whose lookup failed, were tried and do not hold it up. Numbers that were sent but got no answer because the app limited the account or the program was stopped were not tried: the job stays open for them. Naming `--max-age`, changing the file or a pause longer than the max age starts a new job.

Monthly routine: put the new export through `check`; answers younger than `maxAgeDays` are reused, the rest are refreshed.

### Excel files

- **Reading.** `.xlsx` files are recognised by their content, not by their name. The column titles are looked for in the first 10 rows that are not empty, so a title or an export date above the table does no harm, and the rules for the phone column are the same as for a CSV. Numbers that Excel stored without their first 0 are read correctly. When one sheet has phone numbers it is used; when several have some the command stops and lists them, and `--sheet <name|number>` chooses. A hidden sheet is only read when it is named.
- **Not readable:** old `.xls` files, files with a password, `.xlsb`, files that unpack to more than 200 MB, and sheets with a stray cell far away from the list. The message says what to do.
- **`--out` ending in `.xlsx`** writes a workbook. Any other name gives the CSV described above, unchanged. Its first sheet has every row and column of your file in the same order, repeated and wrong numbers included, followed by the standard number, one column per app that was asked or has saved answers, and the time of the last answer. Then comes one sheet per app with only the rows of people found on it, and a summary. The titles stay in view and have filter buttons. Labels are in the language of the program (`PHONE_APP_CHECKER_LANG`, or the choice made in the menu).
- **What is kept.** Text, numbers, dates, yes/no cells and one number format per column and kind (`000123` stays `000123`). Text is always written as text, so nothing in it becomes a formula or a link; formulas are replaced by the value they showed. Colours, merged cells, comments, pictures and column widths of your file are not copied. A text over 32,767 characters, which Excel does not allow, is shortened and the command says so. A result over 1,048,576 rows or 16,384 columns is refused before the check starts.
- **An existing workbook** is replaced only while it is exactly as this program wrote it and `runs.json` says that it is of the same list, sheet and column; without that record (data folder deleted, or a result from another computer) the new result goes beside it. As soon as Excel or another program has saved it, it may hold your notes, and `--force` is needed. When it is open in Excel at the end of a check, the result goes beside it (`result-2.xlsx`).
- **A result as input.** Its first sheet is read, and only your own columns: the columns this program added (standard number, consent, one per app, checked at) are written anew. Columns you added are kept, also to the right of them. A column between them that has one of these titles counts as ours.

### Consent column

`--consent-column <name|number>` names the column that says who agreed. Without it, nobody is left out.

- Only a clear yes is looked up: `có`, `x`, `✓`, `ok`, `đồng ý`, `yes`, `y`, `true`, `agreed`, `1`, a ticked cell or a date, in any letter case and with or without accents, as the whole cell.
- A cell that starts with a no (`không`, `chưa`, `từ chối`, `hủy`, `no`, `not`, `none`, `false`, `0`, `-`, ...) blocks the number, also on other rows where it has a yes.
- Empty cells and anything else (`call back`, `có, đã rút`) are not looked up. The command lists what it did not understand; `--consent-yes "call back,form 12"` counts such answers as a yes for this run. It cannot turn a no around.
- Answers saved earlier for people without consent are not shown or counted, in the workbook, the CSV (`skipped`) or a rebuilt report, and they are not deleted. The command says how many there are.

## Report only, accounts

```sh
npm run cli -- report customers.csv --out report.csv      # rebuild report.csv from stored results, no network (also .xlsx, --sheet, --consent-column)
npm run cli -- accounts                                    # per account: ready / cooling down until ... / waits until ... / DISABLED: reason / no session, used today
npm run cli -- account-reset telegram tg1                  # clear cooldown / disabled flag after you fixed the cause
```

`waits until ...` means that the clock shows a day before the one the account last worked on, after a flight or a clock change: it is not used until that day has come.

`report` shows the last known answer even when older than `maxAgeDays`: such cells have `<app>_stale` = `yes` and the summary prints a `STALE:` line (use `--max-age <days>` to choose the threshold; a future-dated result is always stale). With zero valid numbers (or nobody who agreed) it still writes the report, prints `WARNING: no valid phone numbers (N invalid)` and exits `1`, like `check`.

## One number, a trial, and removing data

```sh
npm run cli -- check-number                                # asks for one number and for consent, shows the answer
npm run cli -- trial --template trial.csv                  # an empty file to fill in with answers you know
npm run cli -- trial trial.csv                             # compare the apps with those answers
npm run cli -- account-remove zalo z1                      # remove a login from this computer
npm run cli -- erase                                       # erase one person
npm run cli -- purge --older-than 90                       # delete what is older than 90 days
```

`check-number` and `erase` never take the number as an argument, because arguments end up in the history of the shell. They ask for it, or read one line from standard input. In a script (no terminal) there is nobody to ask, so the confirmation is a flag: `--consent` for `check-number`, `--yes` for `erase`, `purge` and `account-remove`. All of them take the run lock and refuse while a `check` or `login` runs.

```sh
printf '%s\n' "$number" | npm run --silent cli -- check-number --consent --apps zalo
```

### check-number

Asks the enabled apps (or `--apps <list>`) about one number and shows the answer. It uses the same accounts, pauses, daily caps and stored answers as `check`, and asks every time whether the person agreed. It writes no report, no run log and no history entry, but the answer is stored in the database like any other: `erase` removes it. It never waits for a resting account or for tomorrow's cap; it says from when that app can be asked again.

### trial

Tells you whether an app's answers can be trusted before you check a real list. The file (CSV or Excel, `--sheet` names the sheet) has a phone column and one column per app, titled `telegram`, `whatsapp`, `zalo`, `viber`, `line`, `threema` or `matrix`:

| Cell | Meaning |
| --- | --- |
| `yes`, `y`, `x`, `v`, `1`, `true`, `có`, `c` | The person has this app |
| `no`, `n`, `-`, `0`, `false`, `không`, `k`, `chưa` | The person does not have it |
| empty, `?` | You do not know. The app is not asked about this person, so no lookup is wasted |

Anything else is refused before the first lookup. Apart from that it is a normal check: same accounts, pauses, caps and stored answers. `--consent-column` and `--consent-yes` work as in `check`: only people with a clear yes are asked, and one clear no blocks a number on every row. `--ask-again` asks even where a recent answer is stored, `--no-wait` stops when every account rests or is at its cap, `--apps` picks other apps than the enabled ones, and `--column` names the phone column.

The table counts, per app, the people asked, the answers, the right ones, `wrong yes`, `wrong not_found` and those without an answer. Wrong rows are listed by row number as a spreadsheet shows it (the title row is row 1), never by phone number. Below the table is one judgement per app:

- **wrong**: at least one answer is wrong. A wrong `not_found` can also be a person who hides the number from search.
- **right**: at least 10 answers, 3 or more of each kind, all of them right. It shows that the app works on your computer, not that it is never wrong.
- **too few**: nothing wrong, but fewer answers than that.

`trial --template <file>` writes an empty file with the enabled apps as columns. It never replaces an existing file.

### account-remove

Deletes the login of one account from this computer. Nothing is sent to the app: open it on the phone and remove this computer from its linked devices or sessions yourself. What the account used today, and its rests, are kept: logging in again under the same name starts neither a new daily cap nor an early end of a rest. If the deletion is interrupted, or files are still in use, the account is already gone from every list and the next command deletes the rest (it waits in `data/sessions/.removed`).

### erase

Erases one person from the data folder:

1. The rows of the number in every table of `checker.db`. The file is then rewritten (`VACUUM`) and its write-ahead log emptied, because deleted rows can otherwise be read from the free space of the file.
2. The upgrade copies `checker.db.v<N>.bak`, as a whole: they hold everybody and are needed only to go back to the older version.
3. Run logs that mention the number, also masked, and entries of the run history and recent files whose path contains it.
4. Copies of Viber's own database that a killed run left behind.

Then it searches the name and the content of every file in the data folder for the number in its usual spellings. If something is left it says where and exits with code `1`. The usual reason is a login folder in which the library of an app keeps contacts of its own; `account-remove` deletes that. Everybody else's answers stay. Erasing again is safe, and after an interruption it finishes the work.

It does not touch your own files. It names the lists and reports it knows of that contain the number, in any spelling the program would read as that number: the CSV beside a workbook and rebuilt reports too, and in workbooks every sheet, also hidden ones, sheet names, links, filters, comments, drawings, pivot tables and properties. It only says that a file is without the number when it searched everything in it. Files it cannot read (damaged, protected with a password, `.xls`, an unknown encoding, workbooks over 200 MB unpacked) and workbooks with pictures, embedded files or macros are named as not searched. Ctrl+C has no effect while things are deleted and ends the command during the search; the number is erased from the data folder by then, but the list of your files is not shown. It cannot reach copies made elsewhere (Time Machine, OneDrive, iCloud, email), nor what the messaging apps received during the lookup; after a clean-up that failed, that can include a contact in Telegram or on the Viber phone. If the number is in the next list you check, it is looked up again.

### purge

`purge --older-than <days>` shows what it is about to delete and asks. It deletes stored answers, notes about lookups without an answer, run history, recent files and run logs older than that, and the upgrade copies whatever their age, because they hold old answers too. The database is cleaned as in `erase`. Purged numbers are looked up again when they are in a later list. Your own lists and reports are not deleted; those of the forgotten runs are named once, because the history no longer does.

## Data and secrets

| Path | Content | Handling |
| --- | --- | --- |
| `data/` itself | Everything below | Must be a real directory owned by you (a symlink is refused); created mode 700 and repaired to 700 on every run. |
| `data/sessions/**` | Logged-in sessions of the checking accounts (account dirs mode 700) | Full access to those accounts. File modes are set to 600 by the adapters (Telegram `session.sqlite*`, LINE, Zalo, Viber state, QR image; WhatsApp files are set to 600 when a session closes). Never commit, share or put in a synced folder. |
| `data/checker.db` (+ `-wal`/`-shm`) | Every checked number, its status and time, plus account cooldown state | Customer personal data. Created mode 600 before SQLite opens it; mode of the database and its sidecars is repaired to 600 on open; symlinks are refused. Telegram's own session database stores no customer profiles (see [docs/telegram-setup.md](telegram-setup.md)). |
| `data/checker.db.v<N>.bak` (`.v3.bak` from 0.2.0 or 0.3.0, `.v2.bak` from 0.1.0) | Full copy of the results database as it was before an upgrade: every number checked until then, its status and time | Customer personal data. Mode 600, never overwritten (a numbered `.v3-2.bak` is added). An upgrade never removes it, but [`erase`](#erase) and [`purge`](#purge) delete every such copy. Delete it once you are sure you will not go back to the older version, and whenever you delete `checker.db` for privacy reasons. |
| `data/check.lock` | pid of the running command that holds it (see "One run at a time" under Check) | Removed on exit, SIGINT/SIGTERM/SIGHUP; a lock left by a dead process is reclaimed on the next run, **unless** its reclaim guard `data/check.lock.reclaim` was abandoned mid-recovery: then the run refuses until a person deletes that file (see "One run at a time" under Check). |
| `~/Library/Application Support/phone-app-checker-lifecycle/` | `shared/<pid>.<token>` registrations of running commands; `maintenance.lock` while install/uninstall runs | Outside home, install tree and `dataDir`; emptied by the uninstaller; an abandoned `maintenance.lock` fails closed until deleted by hand. |
| `~/Applications/phone-app-checker/.incoming.*`, `.replaced.*` | New copy being prepared / previous copy kept until the new `--version` self-check passes | Removed when the install finishes; a killed install leaves `.replaced.<version>.*`, which the next `install.sh` restores. |
| `report.csv`, result workbooks, input files | Customer numbers; a result workbook also has every other column of your list | Reports are written mode 600 through a private temp file and renamed into place; input files keep their own mode. `*.csv` is git-ignored. |
| `data/check-<timestamp>.log` | The run log of a `check` (masked numbers) | Mode 600; the 5 newest are kept. |
| `recent-files.json` (data folder) | Paths of the last 5 lists picked in the menu; an entry whose file is gone is kept but marked missing | Mode 600; forgetting them in the file picker or in the settings also stops remembering; the settings turn it on again. |
| `runs.json` (data folder) | Run history of the last 20 `check` runs, written when a run starts and again when it ends: times, path, size and time of the phone list, sheet, positions and titles of the phone and consent columns (a title, sheet name or answer that is not kept as text is kept as a salted hash, to recognise it again; one with 5 or more digits is not kept in any form, because it could be a phone number), apps, rows, report and log paths, how many numbers ended with each status per app, how far the list is, and the size and time of the report file. Beside the runs, the last 500 result files written by `check` and `report` (path, size, time, and the list, sheet and column they were made from), so that a changed result is not replaced and `erase` and `purge` can name them | Mode 600, written atomically; no number or name is ever read from a file into it, but a file name you chose may contain one. Menu item 4 shows a run from it. |
| `welcomed.json` (data folder) | Flag that the first start is over | Mode 600. |
| `checker.config.json.v1.bak` / `.v2.bak` | Older configs kept by the upgrade (1 = 0.1.0 format, 2 = 0.2.0) | Mode 600, never overwritten (a numbered backup is added). Contains your settings and perhaps `api_hash`: treat it like the config. |

**Refused folders and purge rules.** The app home (`PHONE_APP_CHECKER_HOME`) and `dataDir` may not be `/`, the user's home or a parent of it, any of `Documents`, `Desktop`, `Downloads`, `Library`, `Applications`, `Movies`, `Music`, `Pictures`, `Public`, `.local`, `.config`, `Library/Application Support`, `.local/bin` (matched by inode and case-insensitively, so aliases and symlinks do not slip through, **even when a marker file exists**), nor overlap `~/Applications/phone-app-checker` (replaced on install, deleted on uninstall). Checked before anything is written. `uninstall.sh --purge-data` deletes a whole tree only when it is a real directory named `phone-app-checker`, owned by you, not overlapping the install tree, containing a real (non-symlink) `checker.config.json` or `data/checker.db`; custom or shared folders are refused even with `--yes` (delete what you created there by hand), and an absolute external `dataDir` is reported as retained, not deleted. The configured `dataDir` is read **before** anything is removed (from the installed copy, or from `checker.config.json` when the program is already gone, e.g. after an ordinary uninstall); if it is set but cannot be located with certainty, `--purge-data` refuses before the prompt and keeps the config. Anything other than `DELETE` at the prompt still uninstalls the program and keeps the data; delete the data later with `uninstall.sh --purge-data` from the downloaded bundle. Uninstall also removes `~/.zprofile`/`~/.bash_profile` again when the installer created the file and it is empty after its PATH block is removed. A plain uninstall refuses when the home or `dataDir` lies inside the install tree. Purge is local file deletion only: not a remote logout (unlink the devices first) and not secure erasure (backups and Time Machine snapshots may keep copies).

**Install activation.** `install.sh` holds the maintenance barrier, copies to `.incoming.<version>.<pid>`, moves the old copy of the same version to `.replaced.<version>.*`, activates, runs `--version`, and only then deletes the old copy; any failure (or an interruption caught by the EXIT trap) rolls back, a SIGKILL leaves the old copy for the next run to restore. `current` and `~/.local/bin/phone-app-checker` switch with an atomic rename, and shell profiles (also through a symlink) are rewritten beside the target and renamed over it. Rollback to an older retained version: `bash ~/Applications/phone-app-checker/<version>/install.sh`.

**Schema v4.** `data/checker.db` uses schema version 4 (`failed_checks` came with 2, per-account batch times with 3; 4 marks answers that must be asked again and remembers when a number was last sent without getting an answer). The first command that opens an older database copies it to `checker.db.v<N>.bak`, upgrades the file in place and prints one line (`Results database upgraded. The previous database was kept at ...`); if the copy or the upgrade fails, nothing is changed. A full disk, a folder that cannot be written or a database in use is reported as such, with the note that the saved results are intact; only a file that is really damaged is called damaged. The step to 4 marks every stored WhatsApp `not_found` for a re-check, because versions up to 0.3.0 also stored that when WhatsApp had not answered: such an answer is never reused, whatever `--max-age` says, and shows as stale until a real answer replaces it. A database written by a newer schema cannot be opened by an older build (`Database was written by a newer version`; the version check runs before anything is changed), so **0.3.0 and older cannot open an upgraded database**. To go back: stop every command, delete `checker.db` (and `checker.db-wal` / `checker.db-shm` if they exist), copy the `.bak` file to `checker.db`, then install the older version. Answers fetched after the upgrade are not in the copy.

Delete `data/` (the `checker.db.v<N>.bak` copies are in it) and the CSVs when you no longer need them.

**Packaged app (macOS download).** When the command is started through the bundled `phone-app-checker` wrapper it sets `PHONE_APP_CHECKER_HOME`, and everything above moves out of the working directory: the config is `~/Library/Application Support/phone-app-checker/checker.config.json` (created from the example on first run) and `data/` is `~/Library/Application Support/phone-app-checker/data` (relative `dataDir` values are resolved against that folder). Lists and `report.csv` stay in the current directory. With the variable unset (a source checkout) nothing changes.

## Per-app prerequisites and limits

| App | You need | Reliability and limits |
| --- | --- | --- |
| Telegram | >= 2 SIMs recommended, `api_id`/`api_hash`, aged account | `yes` = Telegram resolved the number at that time (an observation, not an identity or activity check); `not_found` can be a privacy setting. Throttling shows up as `FLOOD_WAIT`; `PEER_FLOOD` disables the account. [guide](telegram-setup.md) |
| WhatsApp | >= 1-2 SIMs, the phone at hand for the QR / pairing code | `not_found` fairly reliable; only explicit answers are stored, and an empty reply rests the account. No passkey accounts. Aggressive lookups get numbers banned; [guide](whatsapp-setup.md) |
| Zalo | A Zalo account; the Zalo app to scan the QR | **Vietnam (`+84`) only**; other countries are `skipped`. `not_found` also covers numbers hidden from phone search. Default cap 30 a day (an estimate); a throttle rests the account for 24 hours. [guide](zalo-setup.md) |
| Viber | Android emulator (Google **APIs** image) or rooted phone, `adb`, `sqlite3`, a SIM for activation, the pinned Viber APK, **schema discovery and your three SQL queries** | No lookup API: contacts are injected and Viber's own sync is read from its database. Slow (batches every ~30 min by default). **Needs a manual spike per Viber version.** [guide](viber-setup.md) |
| LINE | A LINE account (ideally HK/JP/KR/TW/TH or pre-13.11), terminal for login | Phone search is meaningful only in those regions; elsewhere `not_found` is close to no information. LINE's encrypted gateway refuses unofficial clients, so the ordinary HTTPS address is used; **not confirmed live**. [guide](line-setup.md) |
| Threema | A Threema Gateway ID and secret (Gateway is a paid service; whether lookups use credits is not verified) | Finds only people who **linked a phone number** to their Threema ID: `not_found` mostly means "not linked". The number is effectively disclosed to Threema (public hash key). Official API; **not verified live**. [guide](threema-setup.md) |
| Matrix | A Matrix account on a homeserver; an identity server (default `https://vector.im`) | Finds only people who linked their phone number to an identity server, which many no longer keep; coverage unknown. A hash of the number goes to the identity server. Official API; **not verified live**. [guide](matrix-setup.md) |

## What is verified, and what is not

Automated (`npm test`, no accounts needed): CSV parsing and normalisation, config validation and migration, the scheduler and its per-app dispatcher (batching, caps, cooldowns, resume, Ctrl-C, parallel accounts on a virtual clock, parking a batch that keeps failing), SQLite persistence, its migrations and its file permissions, report/summary and its output-file safety, the run lock, the menu and dashboard on an emulated screen grid, the CLI end to end with a **test-only injected adapter**, the seven real adapters failing closed with setup hints when no credentials exist, and each real adapter's error classification (`yes`/`not_found`/rate-limit/ban/other) against test doubles of the third-party client (Telegram's real mtcute storage is exercised to prove no customer profile is persisted), including the Viber adapter against a simulated Android device with a real SQLite file and the Threema and Matrix adapters against stubbed HTTP responses. The suite runs on Node 24 and on Node 22.18.0 (the minimum in `engines`; run there from an install made with that Node, because `better-sqlite3`, used by mtcute, is a native module built per Node version). The release archive is checked by `npm run release:verify` (V1-V20, including an upgrade from a 0.1.0 home). Speed and memory numbers: [performance.md](performance.md).

**Live accounts.** Only WhatsApp has been exercised against the real service, by the maintainer: one account linked with a pairing code and a handful of lookups (a registered number returned `yes`, an unregistered one `not_found`). That was with 0.1.0; the code that reads WhatsApp's answers has been rewritten since and has not been run against the live service. No known-answer trial of ~20 numbers has been done for any app. **Telegram, Zalo, Viber, LINE, Threema and Matrix have not been verified against the live platforms**, and the live-account pilot per app is still open. Not verifiable without credentials/devices:

- That each unofficial client still speaks the current Telegram / WhatsApp / Zalo / LINE protocol, including the exact error names/codes the adapters map to `rate limit` / `ban`.
- That `yes` / `not_found` match reality: run [`trial`](#trial) with about 20 staff whose apps you know before trusting a customer run. A silent soft throttle on the platform side can look like `not_found`; the tool cannot detect it.
- Real rate limits and the throughput you can sustain without losing accounts.
- Viber: the DB schema and queries for your Viber version, root access, whether Viber activates on the emulator (fallback: a rooted phone), and that the device has `tar` for the single-archive database read.
- LINE: whether lookups work at all over the ordinary HTTPS address, and availability of phone search for your account's region.
- Zalo: the real daily limit, and the exact answer Zalo gives when it is reached.
- Threema: whether lookups use Gateway credits, whether the Gateway terms allow checking a customer list, and whether a Basic Gateway ID is enough.
- Matrix: which identity servers still answer phone lookups in 2026, whether `vector.im` accepts a new token for an account on another homeserver, and how many people have a phone number linked at all.

## Development

```sh
npm run typecheck     # tsc --noEmit
npm test              # vitest
npm run smoke         # end-to-end demo (login, check, resume, report) with a test-only adapter
npm run build         # compile src/ and bin/ to build/js/ (what the macOS archive runs)
npm run bench         # offline benchmark with fake adapters; see performance.md (also bench:startup)
npm run licenses:check   # fail if THIRD_PARTY_LICENSES.md is out of date (npm run licenses regenerates it)
npm run release:build    # macOS arm64 portable archive -> dist/ (needs network + Apple Silicon; see below)
npm run release:verify   # clean-room install/upgrade/uninstall check of the archive in dist/
npm run release:build:windows    # Windows x64 zip (beta) -> dist/; see windows-checks.md
npm run release:verify:windows   # its clean-room checks W1-W20; they only count on Windows
```

`release:build` produces `dist/phone-app-checker-<version>-macos-arm64.tar.gz` plus a `.sha256`, bundling the pinned official Node.js build, the compiled JavaScript, the production `node_modules` built by that Node, and the install/uninstall scripts from `release/`. `release:verify` unpacks it in a temporary HOME without Node on `PATH` and exercises install, `doctor --deep`, offline `report`, reinstall, the upgrade from a 0.1.0 and a 0.2.0 home, and uninstall (V1-V21). Nothing is published or uploaded by these scripts; the `release` GitHub workflow builds and uploads the archive for tags. The tester's guide is [install-macos.md](install-macos.md) (shipped inside the archive as `INSTALL.md`, Vietnamese as `INSTALL.vi.md`), together with `LICENSE` and `THIRD_PARTY_LICENSES.…

Layout: `src/cli.ts` commands, `src/scheduler.ts` the per-app dispatcher, `src/store.ts` SQLite and its migrations, `src/adapters/<app>.ts` the seven real adapters behind `src/types.ts` (`Adapter`/`Session`), `src/android/adb.ts` adb wrapper for Viber, `src/menu.ts` and `src/menu/` / `src/ui.ts` / `src/progress.ts` the menu and dashboard. CLI/scheduler tests substitute adapters only through the `loadAdapter` seam of `createProgram`; adapter tests replace only the third-party client, `fetch` or `adb` with test doubles (`vi.mock`, `vi.stubGlobal`). There is no fake mode at runtime.
