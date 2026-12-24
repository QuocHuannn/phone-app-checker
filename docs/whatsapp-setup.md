# WhatsApp setup

The WhatsApp adapter ([`src/adapters/whatsapp.ts`](../src/adapters/whatsapp.ts)) uses [Baileys](https://github.com/WhiskeySockets/Baileys) (v7), an **unofficial** WhatsApp Web client. The tool signs in as a *linked device* of a dedicated WhatsApp account and asks WhatsApp's contact-discovery service which numbers are registered. It never sends messages and never reads chats, profiles, or contacts.

## Risk

WhatsApp does not allow unofficial clients. The checking account can be restricted or banned, and number lookups at volume are exactly what its anti-abuse systems look for. Use a **dedicated SIM/account** that you can afford to lose, never a personal or business-critical number. A fresh account should be used normally for a few days before bulk checking. Keep `dailyCap` / `minIntervalMs` conservative (defaults: 300 numbers/day, ~2 min between batches of 20).

## Log in

```sh
npm run cli -- login whatsapp --account wa1
```

Two ways to link the device (the menu, **2 → WhatsApp**, asks which; no config edit is needed):

1. **Pairing code (recommended; the menu's option 1 and its default).** `npm run cli -- login whatsapp --account wa1 --method code --phone +84901234567` (the menu asks for the number and checks it like a CSV number). The CLI prints an 8-character code such as `ABCD-1234`. On the phone: *Linked devices > Link a device > Link with phone number instead*, then enter the code. `--method qr` forces the QR even when `pairingPhone` is configured; with no `--method`, a configured `pairingPhone` still selects the pairing code (below).
2. **QR code.** Drawn in the terminal with explicit black-on-white colours; a window smaller than about 72 x 39 gets an "enlarge the window / Cmd+minus" message. On the phone: *WhatsApp > Settings > Linked devices > Link a device*, then scan. The first code lasts about 60 s, later ones about 20 s; each new one replaces the last. **A second scan can be needed:** since 2026-07-28 WhatsApp sends a `companion_reg_refresh` notification right after a scan and expects a new secret and a redrawn code; the phone may show "check your connection and try again" once. Baileys 7.3.0 answers it (up to 0.3.0 this tool had to do it itself), and the CLI says "WhatsApp asked for a fresh code after your scan": scan the code again. This is tested with the real library against an offline stand-in for WhatsApp's servers; it has **not** been confirmed with a phone. If it still fails, use the pairing code.

```json
{
  "apps": {
    "whatsapp": {
      "options": {
        "pairingPhone": "+84901234567",
        "loginTimeoutMs": 180000,
        "connectTimeoutMs": 60000
      }
    }
  }
}
```

| Option | Default | Meaning |
| --- | --- | --- |
| `pairingPhone` | unset (QR) | Number of the account being linked, international format. Enables pairing-code login. |
| `loginTimeoutMs` | `180000` | Total time `login` waits for you to scan/enter the code (5 000 - 900 000). |
| `connectTimeoutMs` | `60000` | Time allowed to bring a saved session online when checking (5 000 - 900 000). |

`login` returns only after the device is paired, the connection is open, and credentials are written to disk. WhatsApp ends the first connection right after pairing and the CLI reconnects automatically; this is expected. If nothing is scanned before the timeout, `login` fails with an error and the process exits; nothing keeps running in the background.

If WhatsApp refuses to give a pairing code, `login` stops and shows WhatsApp's error number instead of a code that could never work. Check the phone number first; if it is right, wait a while or use the QR code.

Credentials live in the account's session directory under `data/` (`creds.json` plus Signal key files, each with the previous version kept as `.bak`). The directory is mode 700 and the files are set to mode 600 whenever a session is closed (Baileys itself writes them with the default umask, so a crash can leave a file at 644 inside the 700 directory until the next run). Treat them like a password: anyone holding them can act as the linked device. Do not commit `data/`.

## What the checker does

Each batch makes one contact-discovery request (the one behind Baileys' `onWhatsApp`) for all numbers in the batch:

| WhatsApp answer | Status |
| --- | --- |
| number registered | `yes` |
| WhatsApp says the number is not registered | `not_found` |
| number missing from the reply, refused, or the answer cannot be attributed to a queried number | `unknown` |
| reply without a single answer | the account is rested like after a throttle; every number stays `unknown` |

Each batch is sent once. If the connection breaks or WhatsApp stays silent for 60 seconds, the batch fails and its numbers stay `unknown`; only the scheduler decides, after `errorCooldownMs`, whether to try again.

The adapter reads WhatsApp's reply itself instead of using the list `onWhatsApp` returns. That list contains only registered numbers, so "not registered" and "WhatsApp did not answer" look the same in it. Versions up to 0.3.0 took both for `not_found`: a `not_found` stored by them may be wrong if the account was being throttled at the time. The database upgrade therefore marks every WhatsApp `not_found` from those versions: the next run asks about it again, whatever its age, and until then the report shows it as stale.

WhatsApp has no setting that hides an account from contact discovery, so `not_found` is reasonably reliable, but it is still a statement about what WhatsApp returned, not proof the person has no account.

Logs never contain full phone numbers or the linked account's own number.

## Failure handling

| Condition | Result |
| --- | --- |
| Logged out (401), forbidden (403), session replaced (440) | `AccountBanned`: the account is disabled until you act. Check the phone; if the device was unlinked or revoked, `login` again re-pairs it (see above). |
| `rate-overlimit` (429), for the whole request or inside the reply; a reply without any answer | `RateLimited`: the account cools down for `rateLimitCooldownMs`. |
| Timeouts, dropped connection, WhatsApp server error (5xx) in the answer to a lookup | Temporary error: retried after `errorCooldownMs`. The saved login is fine. |
| Saved session missing or damaged, or WhatsApp ends the connection with 500 / 411 | Error asking you to run `login` again. |
| WhatsApp refuses a pairing code (for example 400, 403 or 429) | `login` stops and says so. Nothing of the attempt is kept. |
| WhatsApp asks for a passkey while linking | `login` stops at once. See below. |

**Accounts that need a passkey.** WhatsApp asks some accounts to confirm a new linked device with a passkey ([Baileys #2672](https://github.com/WhiskeySockets/Baileys/issues/2672)). Neither Baileys nor this tool can answer that, with the QR code or with the pairing code, so trying again does not help. Use another dedicated account. The detection was written from Baileys' own handling of the notification and has not been seen with a live account here.

If `login` is interrupted before pairing finishes, the next `login` discards the half-finished state in that account's directory and starts clean. A new account whose first login fails or is interrupted (Ctrl-C, SIGTERM) has its directory removed, so it never shows up as an account.

**Re-login after the device was unlinked or revoked.** Running `login` for an already-linked account first reconnects with the saved credentials. If WhatsApp answers *logged out (401)* (you removed the linked device on the phone, or WhatsApp revoked it), those credentials can never work again: `login` deletes them, says so, and starts a fresh QR / pairing-code flow in the same directory. If WhatsApp answers *session replaced (440)* instead, another client is using the same linked device; the credentials are **kept** and the error names the account directory: close the other client (or a running `check`), then run `login` again, or delete that directory yourself to pair from scratch.

## Maintenance

- WhatsApp changes its protocol often. The adapter asks Baileys for the current WhatsApp Web version at connect time and falls back to the version bundled with the library.
- When lookups start failing after a WhatsApp change, update Baileys: `npm install --save-exact baileys@latest`, run `npx vitest run tests/adapter-whatsapp`, then a small check. This tool is locked to 7.3.0, which has not been tested here with a real phone yet. Pin the version you validated.
- A login saved by 0.3.0 or earlier (Baileys 7.0.0-rc14) needs no new pairing: the files have the same format, and an offline test logs in with them as the same device. WhatsApp's own servers have not been asked yet.
- To unlink an account, remove the device on the phone (*Linked devices*) and delete its directory under `data/sessions/whatsapp/`.
