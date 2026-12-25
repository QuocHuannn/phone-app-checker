# Telegram setup

The Telegram adapter logs in as a real user account over MTProto (via
[mtcute](https://mtcute.dev)) and asks Telegram about one phone number at a time, without
touching the account's contacts ([how a check works](#3-how-a-check-works)). It sends no messages,
and keeps only whether there is an account: no names, usernames, user ids or avatars.

> This is an unofficial-client technique. Telegram may throttle or ban the account used
> for checking. Use a dedicated SIM/account you can afford to lose, not a personal one.

## 0. Why there is a QR code only after the keys, and why there are keys at all

Telegram requires **every program that logs in to a Telegram account** to identify itself with an `api_id` and an `api_hash`. They are free, belong to the person who creates them, and are tied to that person's phone number. A shared pair (one shipped inside this tool) would break Telegram's rules and put every user's accounts at risk of bans, so the tool deliberately does **not** include one: each operator makes their own, once.

The first login in the menu therefore has three steps:

| Step | What happens |
| --- | --- |
| Name the account | Only you see the name. Enter takes the one on offer. |
| Get the two codes of Telegram, once | You create them on <https://my.telegram.org/apps>; the menu can open the page for you, only after you answer yes. You paste `api_id` and `api_hash`. |
| Log in to Telegram | With a QR code, or with your phone number and a login code. Once that worked, the menu saves the two codes in the config file. |

When the codes are saved already, the menu skips that step.

## 1. Get API credentials

1. Sign in at <https://my.telegram.org/apps> with the checking account's phone number (Telegram sends a code to the Telegram app).
2. Fill the form: **App title** and **Short name** can be anything (for example `Checker` and `checker1`), **Platform** `Other`, leave URL and Description empty, click **Create application**. Copy **api_id** (integer, the short number) and **api_hash** (32 hex characters, the long code below it). If the page only shows an error, try again later or from another network: that is Telegram's page, not this tool.
3. Provide them to the CLI, either way:

```sh
export TELEGRAM_API_ID=1234567
export TELEGRAM_API_HASH=0123456789abcdef0123456789abcdef
```

or in `checker.config.json`:

```json
{ "apps": { "telegram": { "options": { "apiId": 1234567, "apiHash": "0123456789abcdef0123456789abcdef" } } } }
```

Config options win over environment variables. `api_hash` is a secret: do not commit it.

## 2. Log in

Easiest: run `phone-app-checker`, press `3` (with accounts already there, then `n`) and choose Telegram. If `api_id` / `api_hash` are missing the menu says why they are needed, prints the address, tells you what to type in the form, offers to open the page (only on a terminal, only that one address, only after you answer yes), asks for the `api_id` (digits only) and the `api_hash` (32 hex characters, **shown only as mask characters while you type and never printed back**), validates them with a friendly message for the usual mistakes (hash typed as id and the reverse, wrong length), and saves them in the config file once a login worked with them (atomic write, mode 600, every other setting kept). If Telegram refuses them, the menu asks again. Type `b` (or press Enter) at any of those questions to go back. Then it asks how to log in. Or directly:

```sh
npm run cli -- login telegram --account tg1 --method qr   # QR code
npm run cli -- login telegram --account tg1               # phone number + login code
```

**QR code** (`--method qr`, mtcute `start({ qrCodeHandler })`): scan with the Telegram app on the phone, *Settings > Devices > Link Desktop Device*. Telegram issues a new login token about every 30 seconds; each one is drawn (replacing the previous code, marked `New QR code (#n)`). If the account has a two-step password you are asked for it after the scan (**not echoed**). If nobody scans within 5 minutes the login ends with an error. In the menu, `Esc` or `b` leaves the wait at any time.

After a successful login the screen says which account was linked (display name and a **masked** phone number, for example `Telegram account linked: An Nguyen (+8490****567).`); the session itself is never shown.

**When Telegram says no**, the message is one plain sentence with what to do next:

| Telegram says | The tool says |
| --- | --- |
| `FLOOD_WAIT_n` | wait n s / min / h before trying again; nothing is wrong with the account |
| `PHONE_MIGRATE_n` | Telegram is moving the number to another server; run the login again |
| `SESSION_PASSWORD_NEEDED` | the account has a two-step password; run the login again and type it (not shown) |
| `PHONE_NUMBER_INVALID` | use the international format, for example `+84901234567` |
| `PHONE_CODE_INVALID` / `PHONE_CODE_EXPIRED` | the code is wrong / expired; check the latest message or log in again |
| `PASSWORD_HASH_INVALID` | the two-step password is wrong |
| `API_ID_INVALID` | Telegram rejected the `api_id` / `api_hash`; copy both again from my.telegram.org/apps; the menu asks for them, otherwise replace the saved ones (below) |
| `PHONE_NUMBER_BANNED`, `USER_DEACTIVATED*` | Telegram does not let this number log in |
| `PHONE_NUMBER_FLOOD` | too many attempts; wait a few hours |
| `FROZEN_*` | Telegram has frozen the account; open Telegram on it and appeal (see [Limits](#4-limits-and-caveats)) |
| nothing for 30 seconds | Telegram did not answer; check the internet connection (some networks block Telegram). The time you take to type or scan does not count |
| anything else | `Telegram refused the request (<CODE>)`, with the code, and a pointer here |

To **replace saved keys**, log in from the menu and choose *Change the two Telegram codes* in the list of login methods. The old ones stay until Telegram has accepted the new ones. Without the menu, edit `apps.telegram.options.apiId` / `apiHash` in the config file.

**Phone number + code** (default without `--method`) prompts in the terminal for:

1. the account's phone number in international format (`+84...`) (shown as you type),
2. the login code Telegram sends (in-app message or SMS) (**not echoed**),
3. the two-step verification password, only if the account has one (**not echoed**).

Ctrl-C (or Ctrl-D) at a prompt cancels the login and restores the terminal; a first login that
is cancelled or fails removes its half-created account directory.

Only session material is saved, to `data/sessions/telegram/tg1/session.sqlite` (files set to
mode 600 inside a mode 700 directory). Anyone with that file has full access to the Telegram
account: keep `data/` out of git and backups you do not control.

To use several accounts, repeat with different `--account` names. To re-login after a
`logged out` warning, run the same command again.

## 3. How a check works

The adapter asks Telegram about one number at a time with `contacts.resolvePhone`, and leaves at
least 3 seconds between two requests, as Telegram asks for this method. That also holds between two
batches and after a new connection: when `minIntervalMs` in the config is below 3000, the program
says so and still waits 3 seconds. A batch of 10 numbers therefore takes about 30 seconds. Nothing is added to, changed in or removed from the account's
contacts, so somebody you already have as a contact stays exactly as you saved them.

| Telegram response | Status |
|---|---|
| a user account | `yes` |
| `PHONE_NOT_OCCUPIED` | `not_found` |
| a deleted account, or something that is not a user | `unknown` |
| `FLOOD_WAIT_X` | rate-limited for X seconds |
| no answer within 30 seconds, a dropped connection, any other error | error; the account rests for `errorCooldownMs` |
| `PEER_FLOOD`, `AUTH_KEY_UNREGISTERED`, `SESSION_REVOKED`, `USER_DEACTIVATED*`, any HTTP-401-class error | account marked banned/logged out; re-login required |
| `FROZEN_METHOD_INVALID`, `FROZEN_PARTICIPANT_MISSING` | account marked as frozen and not used again; see [Limits](#4-limits-and-caveats) |

The first error ends the batch. Answers received before it are kept, no request is repeated on the
spot, and the numbers after it are not sent; they are asked later. They do count against today's
`dailyCap`, because the whole batch is counted before it starts.

What others can see: Telegram sees every number you look up, when, and through which `api_id`.
The people you look up are not added as contacts and get no message from this tool.

### Contacts left or changed by version 0.3.0 and earlier

Those versions added each number as a temporary contact and deleted it afterwards. Two things may
be left in the account you checked with:

- **Contacts named `chk` plus a number** (`chk1`, `chk27`), if a clean-up failed. Open Telegram on
  that account, go to *Contacts*, search for `chk`, and delete those you do not recognise as your
  own. The program does not delete them for you.
- **Missing or renamed contacts of your own.** If a number in your list was already a contact, it
  could be renamed to `chk…` and then deleted from your Telegram contacts. The program kept no
  record of the old names. Compare with the contacts on your phone and add missing people again.
  Look inside a `chk…` contact before deleting it: it may be somebody you know.

Phone numbers appear in logs only masked (`+8490****567`). Telegram user ids and profile
data returned by the API are discarded, and **not** cached on disk: mtcute normally stores
every user object it receives in the `peers` table of `session.sqlite`, so this adapter
replaces that cache with a non-persistent one (credentials stay on disk, customer profiles
never do) and runs without an update loop.

**Sessions created by an earlier version** may still hold cached customer profiles. No action
is needed: the next `login` or `check` deletes every row of `peers` from the session file
before opening it, vacuums the file so the profile bytes do not linger in free pages, and
logs `removed N cached peer profile(s)`. To do it by hand: close the CLI, then
`sqlite3 data/sessions/telegram/<account>/session.sqlite 'PRAGMA secure_delete=ON; DELETE FROM peers; VACUUM;'`.

## 4. Limits and caveats

- **`not_found` is not proof that a person has no Telegram.** Users can set
  *Settings → Privacy → Phone Number → Who can find me by my number → My Contacts*;
  for them Telegram gives the same answer as for a number without an account. Treat `not_found` as "could not be
  found by number", i.e. a possible false negative. `yes` means Telegram resolved the number at
  that time: an observation, not proof of identity, ownership or an active account.
- **Throttling.** Telegram answers `FLOOD_WAIT` once an account looks up too many numbers, and does
  not publish how many that is. The account then rests for as long as Telegram asks. Stay within
  the `apps.telegram` pacing limits (`batchSize`, `dailyCap`, `minIntervalMs`); reduce them if
  this happens often.
- **Frozen accounts.** Telegram [freezes](https://core.telegram.org/api/auth#frozen-accounts) an
  account for serious violations of its terms. The account can then only read, and Telegram deletes it
  after some time unless an appeal is accepted. Resting does not help, so the program stops using the
  account. Open Telegram on it and submit the appeal; once it is accepted, run
  `account-reset telegram <account>`.
- **New or unused accounts** are flagged (`PEER_FLOOD`) much faster. Use the account normally
  for a few days first and run from a residential IP, not a datacenter VPN.
- Telegram's official Gateway `checkSendAbility` API is deliberately not used: its terms
  forbid user enumeration.
