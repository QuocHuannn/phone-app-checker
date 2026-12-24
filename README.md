<div align="center">

<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-horizontal-dark.svg">
    <img src="docs/assets/logo-horizontal.svg" alt="Phone App Checker (phone-app-checker)" width="420">
  </picture>
</h1>

**Find out which messaging apps the people on your list use: Telegram, WhatsApp, Zalo, Viber, LINE, Threema, Matrix.**
Excel in, Excel out. Runs on your own computer, and never sends a message.

[![CI](https://github.com/QuocHuannn/phone-app-checker/actions/workflows/ci.yml/badge.svg)](https://github.com/QuocHuannn/phone-app-checker/actions/workflows/ci.yml)
[![License: GPL v3+](https://img.shields.io/badge/license-GPL--3.0--or--later-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/QuocHuannn/phone-app-checker?display_name=tag&sort=semver)](https://github.com/QuocHuannn/phone-app-checker/releases)
[![Node](https://img.shields.io/badge/node-%3E%3D22.18-339933?logo=node.js&logoColor=white)](package.json)
[![Platform](https://img.shields.io/badge/platform-macOS%20arm64%20%7C%20Windows%20x64%20(beta)%20%7C%20Node%20(source)-lightgrey)](#quick-start)

</div>

You give phone-app-checker an Excel or CSV list of phone numbers of people who agreed to be checked. It asks each messaging app whether the number has an account, through accounts that **you** log in, and gives your list back with one more column per app. A menu in your language leads you through it; there are also commands for scripts. It keeps to daily limits and pauses so that your accounts are less likely to be blocked, goes on another day where it stopped, and stores nothing about a person except the number, the answers and their times.

```text
╭─ What this check will do ────────────────────────────────────────────────────
│ List      customers.xlsx, sheet "December"
│ Phone     "Phone"
│ Consent   "Agreed", 10 rows not looked up
│ Numbers   61 rows: 50 different numbers, 0 repeated, 1 wrong, 10 without
│           consent
│ Result    customers-result.xlsx (and .csv)
│ ⚠ 4 rows are unclear, so not looked up: "call back".
│ APP            TO ASK   SAVED   MOST A DAY   EARLIEST FINISH
│ [x] telegram       50       0          200   about 2 min
│ [x] zalo           50       0           30   about 2 days
│ ⚠ Today zalo can only be asked about 30, the other 20 on later days.
│ Only look up people who agreed to it.
╰──────────────────────────────────────────────────────────────────────────────
❯ Start, and stop at today's limit
```

```text
╭─ ⚠ Today: 80 of 100 checks done ─────────────────────────────────────────────
│ APP       YES  NOT FOUND  STILL MISSING  WHY
│ telegram   28         22              0
│ zalo       16         14             20  daily limit reached, more tomorrow
│
│ The rest is remembered. From 25 Dec 00:00, press C in the main menu to go on;
│ finished numbers are not asked again.
│ Not looked up, of 61 rows: 1 with a wrong number, 10 without consent.
│ "Not found" can also mean that the person hides their number from search.
│ Result file: /Users/an/phone-checks/customers-result.xlsx (with a .csv
│ copy beside it)
╰──────────────────────────────────────────────────────────────────────────────
```

These are the real screens before and after a check, with made-up numbers and made-up answers instead of real apps.

> [!WARNING]
> **Responsible use: read before you run it.**
>
> - **Consent only.** Use it only for numbers of people who agreed to be contacted or checked. The tool cannot verify consent; if your list has a column that says who agreed, name it and nobody else is looked up. Looking up whether a number has an account is processing of personal data: **check your local law** before you start (examples: Vietnam PDPL Law 91/2025/QH15, GDPR, Singapore and Malaysia PDPA, Indonesia PDP Law, Australia Privacy Act, New Zealand Privacy Act, Korea PIPA, US state privacy laws). This is not legal advice.
> - **Platform terms and bans.** Telegram, WhatsApp, Zalo and LINE are reached through unofficial clients, and Viber by driving the real app. That very probably violates each platform's terms of service, and the accounts and SIMs you use **can be restricted or permanently banned**. Use dedicated, disposable accounts; never a personal or business-critical number. Threema and Matrix use official lookup interfaces, but their terms still apply to you.
> - **Threema and Matrix send a hash of the number to a third party.** A Threema lookup sends an HMAC of the number to Threema's Gateway; a Matrix lookup sends a salted hash of the number to an identity server. The Threema key is public, so its hash is a pseudonym, not protection. Treat both as disclosing the number to that operator. Both apps are **disabled by default**.
> - **Not affiliated.** Independent project; not affiliated with, endorsed by or sponsored by Telegram, WhatsApp/Meta, Zalo/VNG, Viber/Rakuten, LINE/LY Corporation, Threema or the Matrix.org Foundation.
> - **No accuracy guarantee.** `not_found` can simply mean the person hides their number from search or never linked it. LINE results are meaningful only in HK / JP / KR / TW / TH; Zalo is checked for Vietnam (+84) numbers only. Only part of this has been verified against the live platforms: see [Verification status](#verification-status).
>
> Full text: [docs/responsible-use.md](docs/responsible-use.md).

## Contents

[Features](#features) · [Quick start](#quick-start) · [Interactive menu](#interactive-menu) · [CLI reference](#cli-reference) · [Configuration](#configuration) · [Performance](#performance) · [How it works](#how-it-works) · [Per-app setup](#per-app-setup) · [Verification status](#verification-status) · [FAQ](#faq) · [Roadmap](#roadmap) · [Known limits](#known-limits) · [Contributing](#contributing) · [Security](#security) · [License](#license)

## Features

| App | Method | Limits and caveats | Confidence |
| --- | --- | --- | --- |
| **Telegram** | A logged-in user account (MTProto via [mtcute](https://github.com/mtcute/mtcute)) looks up one number at a time, at least 3 seconds apart, without touching your contacts. Needs your own free `api_id` / `api_hash`. | `not_found` can be a privacy setting. Throttling shows as `FLOOD_WAIT`; `PEER_FLOOD` disables the account. Default cap 200 numbers/day/account. | Tests with doubles only; **not verified live** |
| **WhatsApp** | Linked device of a dedicated account ([Baileys](https://github.com/WhiskeySockets/Baileys) v7) asks WhatsApp's contact-discovery service which numbers are registered. Pairing code (recommended) or QR. | No setting hides a user from this lookup, so `not_found` is fairly reliable, but aggressive lookups get numbers banned. Only explicit answers are stored; a number WhatsApp does not answer for stays `unknown`. Accounts that WhatsApp asks for a passkey cannot be linked. Default cap 300/day/account. | Linked with a pairing code and a few lookups answered correctly on a real account (0.1.0); the way answers are read has changed since and is **not confirmed live**. **No 20-number known-answer trial yet** |
| **Zalo** | Logged-in session ([zca-js](https://github.com/RFS-ADRENO/zca-js)); finds a user by phone number. QR login in the terminal. | **Vietnam (+84) numbers only**; others are `skipped`. `not_found` covers "no account" and "hidden from phone search". Default cap 30/day/account, an **estimate** from one user's report of a search lock; Zalo publishes no limit. When Zalo says there were too many searches, the account rests for 24 hours. | Login and 3 lookups worked on a real account, all answered; **no known-answer trial yet** |
| **Viber** | No lookup API exists. Injects contacts on an Android emulator / rooted phone, lets Viber sync, reads which ones Viber marked registered from its own database using SQL **you** supply. | Slow (batches ~30 min apart), needs `adb`, root and a manual schema spike per Viber version. Always one batch at a time. Disabled by default. | Tests against a simulated device only; **not verified live** |
| **LINE** | Logged-in secondary device ([linejs](https://github.com/evex-dev/linejs)); read-only phone lookup. QR or e-mail/password login. | Phone search is meaningful **only in HK / JP / KR / TW / TH**; elsewhere `not_found` is close to no information. LINE's encrypted gateway has refused unofficial clients since November 2026, so the tool uses LINE's ordinary HTTPS address; whether that works is **not confirmed**. Disabled by default. Default cap 50/day/account. | Tests with doubles only; **not verified live** |
| **Threema** | The official [Threema Gateway](https://gateway.threema.ch) `lookup/phone_hash` call, over plain HTTPS: no unofficial client, no new dependency. Needs a Threema Gateway ID and API secret (Gateway is a paid service; whether lookups use credits is not verified). | Finds only people who **linked a phone number** to their Threema ID, so `not_found` mostly means "not linked". The hash key is public: the number is effectively disclosed to Threema. Disabled by default. Default cap 100/day. | Tests against stubbed HTTP responses only; **not verified live** |
| **Matrix** | The Matrix [identity-service](https://spec.matrix.org/v1.19/identity-service-api/) 3PID lookup (salted SHA-256 of the number), over plain HTTPS: no `matrix-js-sdk`, no new dependency. Needs a Matrix account to obtain an identity-server token. | Finds only people who **linked their phone number to an identity server**, which many servers no longer keep; current coverage is unknown. The number's hash goes to the identity server. Disabled by default. Default cap 100/day. | Tests against stubbed HTTP responses only; **not verified live** |

Also:

- **Lists:** Excel (`.xlsx`) and CSV saved as UTF-8 or Unicode text (UTF-16); a CSV in an older encoding is refused with a hint how to save it again, so that names never come out wrong; finds the sheet and the phone column, asks when it cannot tell, and warns about columns with somebody else's numbers; optional consent column.
- **Before a check:** a plan with what each app has to be asked, how long it takes and what does not fit into today.
- **Results:** a workbook with all your rows and columns, one column per app and one sheet per app with the people found, and a CSV for other programs. Cells that a spreadsheet would run as a formula are made harmless.
- **Accounts:** several per app; what each can still do today; a rest after a throttle, which is kept.
- **Trial run** with people whose apps you know, before you trust an answer.
- **Personal data:** erase one person, clear old results, masked numbers in logs, private file permissions.
- **Six menu languages**, and a `doctor` command that checks the installation offline.

## Quick start

### Option A: macOS portable download (Apple Silicon, no Node.js needed)

Requires an Apple Silicon Mac, macOS 13.5 or newer. Download the archive and its checksum from the [latest release](https://github.com/QuocHuannn/phone-app-checker/releases/latest), then:

```sh
cd ~/Downloads
shasum -a 256 -c phone-app-checker-0.3.0-macos-arm64.tar.gz.sha256   # must print: ...tar.gz: OK
tar -xzf phone-app-checker-0.3.0-macos-arm64.tar.gz
bash phone-app-checker-0.3.0-macos-arm64/install.sh
```

Then double-click **Phone App Checker.command** in the *Applications* folder of your home folder (`~/Applications`), or open a **new** Terminal window and run `phone-app-checker`. The archive carries its own official Node.js runtime and precompiled JavaScript, installs under `~/Applications/phone-app-checker`, and keeps config, sessions and results in `~/Library/Application Support/phone-app-checker`. The archive is not signed or notarised; `install.sh` clears the download quarantine flag. Step-by-step guide for non-developers: [docs/install-macos.md](docs/install-macos.md) (Vietnamese: [docs/install-macos.vi.md](docs/install-macos.vi.md)). Uninstall: `~/Applications/phone-app-checker/current/uninstall.sh` (add `--purge-data` to delete data as well).

**Upgrading:** run the new `install.sh`; it keeps your config, sessions and results. From **0.3.0** to the next release (see [Unreleased](CHANGELOG.md#unreleased)), the results database is upgraded to schema 4 after a private copy, `checker.db.v3.bak`, is written next to it; **0.3.0 cannot open the upgraded database**, so put the copy back if you return to 0.3.0. WhatsApp `not_found` answers from earlier versions are asked again, because some of them may only mean that WhatsApp did not answer. The Zalo default cap is now 30, but an existing config keeps its own value: lower it yourself if it says 100. The menu has new keys, stops at today's limit by default, and saves an Excel result beside your list. From **0.2.0**, the first start also adds `"theme": "auto"` and bumps `configVersion` to 3 in `checker.config.json`, keeping `checker.config.json.v2.bak` (mode 600); **0.2.0 cannot read the upgraded config** — restore both backups if you go back. From **0.1.0** the backups are `checker.config.json.v1.bak` and `checker.db.v2.bak`. See [Configuration](#configuration) and the [CHANGELOG](CHANGELOG.md#030---2026-10-12).

### Option B: Windows zip (beta, x64, no Node.js needed)

Comes with the next release, for Windows 10 and 11. **Beta:** nobody has tried it on a real Windows 10 or 11 PC yet. [What has been checked, and what has not](docs/windows-checks.md#state).

1. Download `phone-app-checker-<version>-windows-x64.zip` from the [releases](https://github.com/QuocHuannn/phone-app-checker/releases).
2. **Before you extract it:** right-click the zip, *Properties*, tick **Unblock**, *OK*. Otherwise Windows may warn about the program or refuse to open it: it is not signed.
3. Right-click, *Extract All…*, then double-click **Phone App Checker** in the folder `phone-app-checker`.

*Tao bieu tuong Desktop* ("create a Desktop icon") installs it for you alone and puts an icon on the Desktop; *Go cai dat* ("uninstall") removes it and asks before it deletes any data. Your data is in `%LOCALAPPDATA%\phone-app-checker`. Step-by-step guide in Vietnamese: [docs/install-windows.vi.md](docs/install-windows.vi.md).

### Option C: from source (Node.js >= 22.18)

```sh
git clone https://github.com/QuocHuannn/phone-app-checker.git
cd phone-app-checker
npm ci                                                  # the LINE client comes from the JSR registry; .npmrc already points to it
cp checker.config.example.json checker.config.json      # optional; git-ignored
npm run cli -- doctor                                   # offline readiness check
npm run cli -- login whatsapp --account wa1 --method code --phone +84901234567
npm run cli -- check customers.xlsx --apps whatsapp --dry-run                 # what it would do; asks nobody
npm run cli -- check customers.xlsx --apps whatsapp --out customers-result.xlsx
```

Replace `npm run cli --` with `phone-app-checker` if you installed the macOS archive or ran `npm link`. Run `phone-app-checker` with no arguments in a terminal for the [interactive menu](#interactive-menu). A source checkout runs the TypeScript directly; `npm run build` compiles it to `build/js/`, which is what the macOS archive ships.

### Your first check

1. **Log in an account** that you keep for this work only: `3` in the menu. The [setup guides](#per-app-setup) have the details for each app.
2. **Try it** with about 20 people whose apps you know: `5`. The program prepares the Excel file and tells you which answers are wrong.
3. **Check your list:** `1`, then drop the Excel or CSV file on the window. Read the plan: is it the right phone column, and the right consent column?
4. **Start.** The check stops at today's limit. Press `C` tomorrow to go on.
5. **Open the result** with `O`. It is a new file next to your list; your own file is not changed.

## Interactive menu

Run `phone-app-checker` with nothing after it. This is the main menu at 80 x 24, with two accounts and a check that is not finished:

```text
╭─ Phone App Checker ──────────────────────────────────────────────────────────
│ ✔ telegram   tg1     140 of 200 numbers left today
│ ◷ zalo       zalo1   today's limit is used up, goes on from 25 Dec 00:00
│
│ ○ no account yet: whatsapp, viber, line, threema, matrix
╰──────────────────────────────────────────────────────────────────────────────
❯ C Continue customers.xlsx (30 checks left)
  1 Check a new file (Excel or CSV)
  2 Check one number
  3 Accounts
  4 Saved results and history
  5 Trial run with numbers you know the answers for
  6 Personal data: erase a person, clear old results
  7 Settings: apps, limits, language, colours
  H Guide
  L Language / Ngôn ngữ / Bahasa / 언어 / 语言: English
  0 Quit
```

- **Keys.** Arrows and Enter, or the key in front of a line. `Esc` or `b` goes back everywhere. Ctrl+C stops a check and saves what is done.
- **First start.** The program asks for your language once, then offers the first login or the guide. `L` changes the language later. Indonesian, Malay, Korean and Chinese are first drafts that no native speaker has reviewed.
- **Accounts** (`3`) shows what is wrong with an account in words, and what to do. **Saved results** (`4`) has the last 20 checks and makes a result again without asking any app. **Settings** (`7`) turns apps on and off and changes daily limits.
- **Without colours or arrow keys** (`--plain`, `NO_COLOR`, `TERM=dumb`) the same screens are numbered lists.

More: [reference](docs/reference.md#interactive-menu), and the [step-by-step guide](docs/install-macos.md) with every screen a check goes through.

## CLI reference

```text
phone-app-checker [--config <path>] [--plain] [--theme <mode>] <command>

  login <app> [--account <name>] [--method qr|code] [--phone <number>]
      Log an account in; the session is stored under data/sessions.
  check <file> [--out <file>] [--force] [--apps <list>] [--column <name|index>] [--sheet <name|index>]
               [--consent-column <name|index>] [--consent-yes <values>] [--max-age <days>]
               [--no-wait] [--progress auto|lines|off] [--dry-run]
      Check every number and write the result. Resumable; recent answers are used again.
      --dry-run only shows what it would do and how long it would take.
  report <file> [--out <file>] [--force] [--apps <list>] [--column <name|index>] [--sheet <name|index>]
                [--consent-column <name|index>] [--consent-yes <values>] [--max-age <days>]
      Make the result again from stored answers, without any network access.
  check-number [--apps <list>] [--max-age <days>] [--consent]
      Check one number. It is asked for or read from standard input, never an argument.
  trial [<file>] [--template <file>] [--apps <list>] [--column <name|index>] [--sheet <name|index>]
        [--consent-column <name|index>] [--consent-yes <values>] [--ask-again] [--no-wait]
      Compare the apps with answers you already know.
  accounts
      Per account: ready / cooling down until ... / waits until ... / DISABLED: reason, usage today and batch time (avg / last).
  account-reset <app> <account>
      End a rest or clear a disabled flag after you fixed the cause.
  account-remove <app> <account> [--yes]
      Remove the login of an account from this computer.
  erase [--yes]
      Erase everything stored about one person.
  purge --older-than <days> [--yes]
      Delete old answers, run history, logs and the copies kept by upgrades.
  doctor [--deep]
      Offline readiness check; exit 1 when something blocks use. --deep also loads every adapter module.
```

`--apps` takes `telegram,whatsapp,zalo,viber,line,threema,matrix`. Exit codes: `0` the command did its work (not that every number was answered), `1` error or no valid numbers, `130` interrupted (`check` still writes its report); [details](docs/reference.md#exit-codes). When `--out` is an earlier report, apps that are not part of this run keep their saved answers in it. `--help` on any command lists every option. `--plain` and `--theme` are global flags; `--theme auto` (the default) follows the terminal background when `COLORFGBG` names it, and otherwise uses colours that can be read on light and dark. `--progress` only chooses how `check` reports progress (`auto` = the dashboard on a rich terminal and nothing extra elsewhere, `lines` = plain progress lines, `off`).

**Result.** With `--out` ending in `.xlsx`: a workbook with every row and column of your list and one column per app ([details](docs/reference.md#excel-files)). Any other name gives a CSV with one row per unique number: `input, e164, country, telegram, whatsapp, zalo, viber, line, threema, matrix, last_checked_at`, then `<app>_checked_at` and `<app>_stale` per app.

| Status | Meaning |
| --- | --- |
| `yes` | The app answered that the number has an account (an observation at that time, not proof of identity or activity). |
| `not_found` | The app returned no account. **Not proof the person has none**: they may hide themselves from search, or (Threema, Matrix) never have linked their number. |
| `unknown` | Not checked yet, or the check failed or was throttled. Re-run `check`. |
| `skipped` | App disabled or not selected and without a saved answer to keep, or the number is outside the app's scope (Zalo: +84 only). |
| `invalid` | The cell is not a valid phone number for `defaultRegion`. |

An `INCOMPLETE` warning is printed last when some lookups have no fresh answer (in the closing box on a colour terminal, as a banner elsewhere); run the same command again to continue.

## Configuration

`checker.config.json` is optional and every key has a default; unknown keys are rejected so typos fail loudly. [`checker.config.example.json`](checker.config.example.json) lists everything. Packaged macOS app: `~/Library/Application Support/phone-app-checker/checker.config.json`; Windows zip: `%LOCALAPPDATA%\phone-app-checker\checker.config.json`.

| Key | Default | Meaning |
| --- | --- | --- |
| `configVersion` | `3` | Written by the tool. A file without it is a 0.1.0 file and is upgraded automatically (below). A file with a newer number than this build knows is refused untouched. |
| `defaultRegion` | `"VN"` | ISO-3166 alpha-2 country used for numbers without a country code (`0901234567`). |
| `dataDir` | `"./data"` | Sessions (secrets) and the SQLite result database. |
| `maxAgeDays` | `30` | `yes` / `not_found` younger than this are reused, not re-checked. |
| `theme` | `"auto"` | Colours: `auto` (follows the terminal background when `COLORFGBG` names it, otherwise readable on both), `dark`, `light` or `high-contrast`. `--theme <mode>` overrides it for one run. |
| `apps.<app>.enabled` | telegram, whatsapp, zalo: `true`; viber, line, threema, matrix: `false` | Apps checked when `--apps` is not given; ticked at first in the menu. Also in the menu: `7`. |
| `apps.<app>.batchSize` | 10 / 20 / 1 / 100 / 1 / 1 / 1 | Numbers per call (telegram / whatsapp / zalo / viber / line / threema / matrix). |
| `apps.<app>.dailyCap` | 200 / 300 / 30 / 1000 / 50 / 100 / 100 | Numbers per account per local day. Every number sent counts, also when the lookup fails. |
| `apps.<app>.minIntervalMs`, `jitterMs` | see example | Pause between batches on one account: `min + random(0..jitter)`. |
| `apps.<app>.rateLimitCooldownMs`, `errorCooldownMs` | 1-24 h / 10 min | Rest after a throttle / an unexpected error. A longer wait the app asks for is honoured, a shorter one does not shorten the rest. |
| `apps.<app>.maxParallelAccounts` | `1` | Accounts of this app that may have a batch in flight at once. `1` is the 0.1.0 behaviour. Viber is always one (one device) and refuses a higher value. See [Performance](#performance). |
| `apps.<app>.options` | | App-specific: Telegram `apiId` / `apiHash`; WhatsApp `pairingPhone`; LINE `loginMode`, `device`; Matrix `homeserver`, `identityServer`; Viber SQL queries and adb settings. |

Throughput is accounts x `dailyCap` per day: 10 000 numbers on one Telegram account at the default cap takes 50 days. The defaults are conservative guesses; platforms publish no limits. Raising `maxParallelAccounts` only helps when a batch takes long compared with the pacing pause; the `accounts` command shows each account's real batch time, so measure before you raise it, and remember that more simultaneous sessions raise the ban exposure. Details, data layout and secrets handling: [docs/reference.md](docs/reference.md).

**Migration and backup.** The first time a new version reads an old config it validates the upgraded content, writes the file atomically (mode 600) and keeps the old one next to it (mode 600, created exclusively; an existing backup is never overwritten, a numbered one is added), then prints one line naming the backup. 0.3.0 upgrades a 0.2.0 file to `"configVersion": 3` with `"theme": "auto"` and leaves `checker.config.json.v2.bak`; a 0.1.0 file goes through both steps and leaves `checker.config.json.v1.bak`. The SQLite database is upgraded in place by explicit per-version steps (now schema 4), after a private copy of the old file is written next to it as `checker.db.v<N>.bak` (mode 600; `.v3.bak` from 0.2.0 and 0.3.0, `.v2.bak` from 0.1.0); without that copy there is no upgrade. Running again changes nothing. Both upgrades are **one way**: an older build refuses a newer `configVersion` (`the config file needs a newer version of this program`), and no earlier release can open a schema-4 database. To go back, stop every command, replace `checker.db` with its `.bak` copy (delete `checker.db-wal` and `checker.db-shm` if they exist), for 0.2.0 or 0.1.0 also copy the config backup over `checker.config.json`, then install the older version again. Answers fetched after the upgrade are not in the copy.

## Performance

0.2.0 removes the quadratic work in the scheduler and streams the CSV and the report. On the maintainer's Mac (Apple Silicon, Node 24.14), a five-app 100 000-row `check` stage went from 158 s to 29 s and produces the same result rows as 0.1.0 (the report is identical except for the six new threema/matrix columns), `doctor` from about 480 ms to about 70 ms in the macOS archive, and 300 000-row parsing uses about 19 % less memory. Machine, commands, before/after tables, the parallel-accounts simulation and how to reproduce them: [docs/performance.md](docs/performance.md).

## How it works

```mermaid
flowchart LR
    CSV[/"customers.xlsx"/] --> N["Detect columns, who agreed,<br/>normalise to E.164,<br/>de-duplicate"]
    N --> S["Scheduler / dispatcher<br/>batches, pacing, caps,<br/>cooldowns, resume"]
    S --> T["Telegram"] & W["WhatsApp"] & Z["Zalo"] & V["Viber"] & L["LINE"] & TH["Threema"] & M["Matrix"]
    S <--> DB[("SQLite results<br/>+ account state")]
    DB --> R[/"customers-result.xlsx"/]
```

Each app has an adapter behind one small interface; an adapter logs in once (session stored privately under `data/sessions/<app>/<account>`) and then answers `yes` / `not_found` / `unknown` for a batch of numbers, or signals that the account is throttled or banned. The scheduler runs one dispatcher per app: it spreads batches over your accounts, enforces caps and cooldowns (every number counts from the moment it is sent, whatever becomes of the lookup), takes numbers not tried yet first, gives up on a connection that hangs, commits every batch to SQLite and never lets a failed lookup overwrite an earlier answer. Read more in [docs/architecture.md](docs/architecture.md).

## Per-app setup

| App | Guide | Effort |
| --- | --- | --- |
| Telegram | [docs/telegram-setup.md](docs/telegram-setup.md) | minutes (needs `api_id` / `api_hash` from <https://my.telegram.org/apps>) |
| WhatsApp | [docs/whatsapp-setup.md](docs/whatsapp-setup.md) | minutes (phone at hand for the pairing code) |
| Zalo | [docs/zalo-setup.md](docs/zalo-setup.md) | minutes (Vietnam numbers only) |
| LINE | [docs/line-setup.md](docs/line-setup.md) | minutes (useful mainly in HK/JP/KR/TW/TH) |
| Threema | [docs/threema-setup.md](docs/threema-setup.md) | minutes (a Threema Gateway ID and secret; Gateway is a paid service, lookup credit use not verified; people who linked a phone number only) |
| Matrix | [docs/matrix-setup.md](docs/matrix-setup.md) | minutes (a Matrix account; coverage depends on the identity server) |
| Viber | [docs/viber-setup.md](docs/viber-setup.md) | hours (Android emulator or rooted phone, `adb`, schema discovery) |

## Verification status

What has and has not been checked. Nothing here is a guarantee about live platforms.

| Area | Status |
| --- | --- |
| Excel and CSV reading, result workbook, phone normalisation, the menu in a real terminal, config validation and migration, scheduler and dispatcher, SQLite store and its migrations, report writer, run lock, file permissions, CLI end to end (with a test-only injected adapter) | Automated tests (`npm test`, over 2 800 tests); CI runs them on macOS and Ubuntu |
| Each adapter's error classification (yes / not_found / rate limit / ban) | Tested against **test doubles** of the third-party clients, and for Threema and Matrix against stubbed HTTP responses |
| Performance numbers in [docs/performance.md](docs/performance.md) | Measured with the offline bench harness (`npm run bench`) and fake adapters on one Mac; real platform latency is unknown |
| macOS arm64 archive: install, `doctor --deep`, offline `report`, reinstall, the upgrade from a 0.1.0 and a 0.2.0 home, uninstall, minimum-OS load commands, no secrets or data shipped | `npm run release:verify` (checks V1-V21) on a development Mac. Not run on macOS 13.5 itself, on Intel Macs, or under Gatekeeper |
| Windows x64 zip (beta): contents, install, upgrade, uninstall, the menu in a console | `npm run release:verify:windows` (checks W1-W20); [where they have run so far](docs/windows-checks.md#state). **Not run on a real Windows 10 or 11 PC**, under Smart App Control or with antivirus software |
| **WhatsApp** against the live service | One real account linked with a pairing code; a handful of lookups returned the expected answers. That was with 0.1.0: the code that reads WhatsApp's answers has been rewritten since and has **not** been run against the live service. QR linking on a real phone is unconfirmed (WhatsApp changed its flow in 2026-07; see the [guide](docs/whatsapp-setup.md)). No 20-number known-answer trial yet |
| **Zalo** against the live service | QR login and 3 lookups on a real account: all answered, no error ([Known limits](#known-limits)). The throttle answers the tool recognises come from other users' reports and were not seen live; the cap of 30 a day is an estimate |
| **Telegram, Viber, LINE** against the live platforms | **Not verified.** For LINE this includes the switch to its ordinary HTTPS address |
| **Threema, Matrix** against the live services | **Not verified.** Written from the published API documents; no Gateway account and no Matrix account was used, no real lookup was made. Whether Threema lookups use credits, and which Matrix identity servers still answer phone lookups, are open |
| Real rate limits, ban thresholds, sustainable throughput | **Unknown**; defaults are guesses |
| Menu translations other than English and Vietnamese | First-draft machine translation, not reviewed by native speakers |

Please run your own known-answer trial and open an issue with what you learn (without phone numbers or session data).

## FAQ

**Does it message or add the people it checks?** No. It sends no messages, calls, friend requests or invitations, and reads no names, avatars, ids, last-seen or profile data. Telegram lookups do not touch your contacts. (Threema returns a Threema ID and Matrix a Matrix ID for a match; the tool uses only the fact that one exists.)

**Why did I get `not_found` for someone who uses the app?** Privacy settings can hide a user from phone search (Telegram, Zalo, LINE); Viber's answer depends on contact sync; Threema and Matrix find only people who linked their number; a silent soft throttle can look like `not_found`. It is an observation, not proof.

**Which apps work where?** WhatsApp, Telegram, Threema and Matrix take numbers from any country (Threema and Matrix only if the person linked the number). Zalo checks Vietnam (+84) numbers only. LINE's phone search is meaningful only in HK / JP / KR / TW / TH.

**Can I use my personal number or my main account?** Please do not. Use dedicated, disposable accounts; they can be banned.

**Why does Telegram need my own `api_id`?** Telegram requires every program that logs in to carry keys that belong to its operator. The tool ships none and a shared pair would break Telegram's rules. Create yours at <https://my.telegram.org/apps>.

**Does a Threema or Matrix lookup tell someone about my list?** The number is sent to the operator in hashed form (Threema Gateway, or the Matrix identity server you chose). Threema's HMAC key is public, so anyone can recompute the hash of a known number. Do not use these apps for lists you may not disclose to those operators.

**Can I delete what it stores about one person?** Yes: `6` in the menu, or `erase`. It cannot reach backups, copies you sent somewhere, or what the apps received when the number was looked up.

**Does it run on Windows or Linux?** Windows 10 and 11 (x64) are a **beta**: there is a zip, [not yet tried on a real PC](docs/windows-checks.md#state). On Linux it runs from source with Node >= 22.18; CI runs the tests on Ubuntu. Viber needs `adb` and an Android device or emulator.

**Will my 0.1.0 or 0.2.0 config and results still work?** Yes: they are upgraded automatically on first use, with mode-600 backups of the config and the results database. WhatsApp `not_found` answers from earlier versions are asked again. The upgrade is one way; see [Configuration](#configuration).

**Where is my data?** In `dataDir` (default `./data`; packaged app: `~/Library/Application Support/phone-app-checker`, on Windows `%LOCALAPPDATA%\phone-app-checker`): login sessions (treat like passwords), a SQLite database of checked numbers, the run logs and the history. Results are written where you say. It refuses cloud-synced folders such as iCloud Drive or Dropbox. Clear it regularly: `6` in the menu, or `purge`.

**Why is it GPL-3.0-or-later?** Up to 0.3.0 the WhatsApp library brought in a part under GPL-3.0. Since the update to `baileys` 7.3.0 nothing in it requires that licence any more. The project keeps it by choice: whoever passes the tool on, changed or not, passes on its source and the same freedoms. See [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

**Is this legal?** It depends on where you and the people you check are, what you do with the result, and whether they consented. See [docs/responsible-use.md](docs/responsible-use.md); this is not legal advice.

## Roadmap

Nothing below is promised; it is where help is most useful.

- Live pilots and known-answer trials for every app, with the results documented. Threema and Matrix are the least tested.
- Confirm WhatsApp QR linking on real phones after the 2026-07 flow change.
- Find which Matrix identity servers still answer phone lookups, and whether Threema lookups use credits.
- Run the portable archive on macOS 13.5 and on a clean Mac under Gatekeeper; consider code signing and notarisation.
- The [manual checks on real Windows PCs](docs/windows-checks.md), then no more "beta"; perhaps a signature.
- Intel macOS and Linux builds of the portable archive.
- Native-speaker review of the Indonesian, Malay, Korean and Chinese menu texts.
- Tuning of default pacing and `maxParallelAccounts` from real-world reports.

Apps that were looked at and rejected for lack of a lawful, practical lookup path (Signal, iMessage, KakaoTalk, WeChat and others) are listed in [docs/adding-an-adapter.md](docs/adding-an-adapter.md#apps-already-considered).

## Known limits

**Tried with real accounts.** State of 24 December 2026, for the version that will be 0.4. Update this table after every trial, and leave out numbers and names.

| What | Tried | Result |
| --- | --- | --- |
| Zalo | yes | The login and 3 lookups worked, without an error: 3 times "yes", and all 3 were right. No "not found" came up yet, and 3 is too few to say how often an answer is right |
| WhatsApp | not with 0.4 | A link by pairing code and a few lookups worked with 0.1.0; the code has changed since |
| Telegram, LINE, Viber, Threema, Matrix | no | Tests with stand-ins only |
| Windows (beta) | no | Never run on a real PC; [what has been checked](docs/windows-checks.md#state) |

**What the program does on purpose, or cannot do better:**

- **A number that failed before is tried again** in the next run, alone and after the numbers that are new, and is set aside when it fails once more. Otherwise one bad number could block a list for ever. So after a first new error one or two more lookups can still leave, on an account that may already be in trouble. For a careful trial set `batchSize` to `1` for that app and use `--no-wait`.
- **Telegram can get the same lookup twice**, 1.5 seconds apart, in the rare case that its server says that an answer exists but was not delivered. The library that talks to Telegram (mtcute) does this by itself.
- **After Ctrl+C** the request that is out is still waited for. WhatsApp, Viber and Matrix are asked about a whole batch at once, so there the batch is finished.

**Limits of the apps:**

- Telegram, WhatsApp, Zalo and LINE depend on unofficial clients that follow protocols which can change without notice; lookups can break after any platform update.
- Platforms publish no limits; bans can happen at any time. Parallel accounts raise the exposure.
- Zalo: Vietnam only. LINE: a handful of regions. Viber: requires root and per-version SQL; no official API. Threema and Matrix: only people who linked a phone number can be found.
- LINE may not work at all at the moment: its gateway refuses unofficial clients, and the workaround has not been confirmed live.
- WhatsApp accounts that must use a passkey to link a device are not supported.
- Results are point-in-time observations; `not_found` is never proof of absence.
- Upgrades are one way: 0.2.0 cannot read a `configVersion` 3 file, and no release up to 0.3.0 can open a schema-4 database.
- The macOS archive is for Apple Silicon only and is neither code-signed nor notarised.
- The Windows zip is a beta for x64 and is not signed. On Windows, privacy comes from your user profile: an administrator of the computer can read the data.

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Do **not** paste phone numbers, session files or `api_hash` values into issues. Want another app? Open an [app request](https://github.com/QuocHuannn/phone-app-checker/issues/new?template=new_app.yml) and read [docs/adding-an-adapter.md](docs/adding-an-adapter.md). Development: `npm ci`, `npm run typecheck`, `npm test`, `npm run smoke`, `npm run bench`; macOS release scripts: `npm run release:build`, `npm run release:verify`.

## Security

Report vulnerabilities privately through GitHub Security Advisories; see [SECURITY.md](SECURITY.md).

## License

Copyright (C) 2026 QuocHuannn and contributors. Licensed under the [GNU General Public License v3.0 or later](LICENSE) (`GPL-3.0-or-later`). Third-party components keep their own licences; see [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md). The software is provided without warranty.
