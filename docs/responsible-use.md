# Responsible use

phone-app-checker tells you whether a phone number is registered on Telegram, WhatsApp, Zalo, Viber, LINE, Threema or Matrix. Looking up whether a number has an account is a form of processing personal data, and doing it at scale against platforms that do not allow it carries real risk for you, for the accounts you use, and for the people whose numbers you check. Read this page before you run it.

This page is general information, **not legal advice**. Rules differ by country and change; you are responsible for knowing and following the ones that apply to you.

## The rules of the road

1. **Consent first.** Only check numbers of people who agreed to be contacted or checked, or where you have another lawful basis that you have assessed yourself. The tool does not and cannot verify consent. If your list has a column that says who agreed, name it (in the plan of the menu, or with [`--consent-column`](reference.md#consent-column)): then only rows with a clear yes are looked up, and one clear no blocks the number. Without it, everybody in the list is looked up. Do not check numbers you scraped, bought, guessed or generated.
2. **Purpose limitation.** Use the result for the purpose you collected the number for (for example: finding the channel a customer who asked to be reached prefers). Do not use it to track, profile, harass, stalk, discriminate against, pressure or spam anyone.
3. **Data minimisation.** Check only what you need. The tool stores each number, its status and a timestamp locally, and nothing else about the person. Clear old results regularly, with `6` in the menu or [`purge --older-than <days>`](reference.md#purge): it deletes old answers, run history, logs and the copies of the database that upgrades leave. Reports and lists are your own files: delete them yourself when you no longer need them (see [data and secrets](reference.md#data-and-secrets)).
4. **Keep it local and private.** The data folder holds live login sessions of your checking accounts and the numbers you checked. Do not commit, share, sync or upload it. Do not paste phone numbers, session files, `api_hash` values or reports into public issues, chats or logs.
5. **Honour a request to be erased.** `6` in the menu, or [`erase`](reference.md#erase), removes one person from everything the tool keeps, checks that nothing is left, and names your lists and reports that still contain the number. It cannot reach backups, cloud copies or email, nor what the messaging apps received when the number was looked up: tell the person so. Take the number out of your lists too, or the next check looks it up again.
6. **No contact, no side effects.** The tool never sends messages, calls, friend requests or invitations. Do not extend it, or combine it with other tools, to do so for people who did not ask for it.

## Privacy and data-protection law

Many countries regulate collecting and checking phone numbers of identifiable people. **Check your local law.** Examples of regimes that may apply, depending on where you and the people you check are located:

- Vietnam: Personal Data Protection Law (Law No. 91/2025/QH15) and its implementing decrees.
- European Union / EEA and UK: GDPR / UK GDPR.
- Singapore: PDPA (including the Do Not Call provisions). Malaysia: PDPA 2010.
- Indonesia: Personal Data Protection Law (Law No. 27/2022).
- Australia: Privacy Act 1988 and the Spam Act. New Zealand: Privacy Act 2020.
- South Korea: Personal Information Protection Act (PIPA).
- United States: a growing set of state privacy laws (for example California's CCPA/CPRA) plus federal rules on marketing contact.

Typical obligations include having a lawful basis (often consent), telling people what you do with their data, keeping it secure, limiting retention, honouring access and deletion requests, and rules for transferring data abroad. Marketing-contact rules may apply separately from data-protection rules. If in doubt, ask a qualified lawyer.

### When somebody asks you to stop, or to delete their data

In Vietnam, [Decree 356/2025/NĐ-CP](https://congbaocdn.chinhphu.vn/180507251028987904/2026/1/17/356signed-1768638052103952849513.pdf) (Article 5) sets deadlines that count from the request:

| Request | Answer the person within | Do it within |
| --- | --- | --- |
| Delete my data | 2 working days | 20 days; 30 when somebody who processes the data for you, or a third party, has to act too |
| I withdraw my consent | 2 working days | 15 days; 20 when others have to act too |

Each can be extended once, with reasons. Other countries have other deadlines. What to do with this tool:

1. Run `erase` (`6` in the menu) for the number. It removes the person from everything the tool keeps on this computer and names the lists and results it knows of that still have the number.
2. Delete the number from those files yourself, or write a clear no in your consent column, so that the next check does not look it up again.
3. Delete copies elsewhere: backups, cloud storage, email, other computers.
4. Tell the person what you could not delete: the messaging apps received the number when it was looked up, and the tool cannot take that back.

## Platform terms of service and account risk

- The tool talks to Telegram, WhatsApp, Zalo and LINE through **unofficial, reverse-engineered clients** (mtcute, Baileys, zca-js, linejs) and, for Viber, by driving the real Viber app on an Android device. None of these platforms offers a sanctioned way to do this, and **their terms of service probably forbid it**.
- Threema and Matrix are reached through their **official lookup interfaces** (the Threema Gateway API, and the Matrix identity-service API). That is not a licence to check any list: each operator's terms and acceptable-use rules still apply to you, and the Threema Gateway terms and the identity server's terms were **not** reviewed for customer-list checking (an open question, see [threema-setup.md](threema-setup.md) and [matrix-setup.md](matrix-setup.md)).
- The accounts you log in with can be rate-limited, restricted, or **permanently banned**, and so can the phone numbers behind them. Use dedicated, disposable SIMs and accounts, never a personal or business-critical number. Age new accounts with a few days of normal use first.
- The defaults are conservative guesses; platforms publish no limits. Start small, watch `phone-app-checker accounts`, and raise limits slowly. Raising `maxParallelAccounts` above 1 runs several sessions at once and **raises the ban exposure**; the default is 1.
- You, not the project, accept this risk by running the tool.

## Who sees the number: Threema and Matrix

A lookup on these two apps discloses the number, in hashed form, to a third party that is not the person you check:

- **Threema.** The adapter sends `HMAC-SHA256(key, number)` to the Threema Gateway together with your Gateway ID and secret. Threema publishes the key, so the hash is a **pseudonym, not protection**: anyone can recompute it for a known number. Treat each lookup as telling Threema that you asked about that number.
- **Matrix.** The adapter sends a salted SHA-256 hash of the number to the identity server you configured (default `https://vector.im`), together with an identity token obtained from your Matrix account. The operator sees which hashes you ask about and from which account.

Both apps are **disabled by default**. Do not enable them for a list you may not disclose to those operators, and say so in your own privacy notice. Neither adapter was verified against the live service.

## Accuracy: what a result means

- A result is an **observation at a point in time**, not proof of identity, of an active account, or of consent.
- `not_found` does **not** mean the person has no account. Users can hide themselves from search by phone number (Telegram, Zalo, LINE), Viber's answer depends on contact sync, a silent soft throttle on the platform side can look like `not_found`, and on **Threema and Matrix** it usually means only that the person never linked a phone number (many users never do), so `not_found` is a weak lower bound there.
- **LINE** phone search is meaningful only in a few regions (Hong Kong, Japan, South Korea, Taiwan, Thailand); elsewhere `not_found` carries almost no information.
- **Zalo** is checked for Vietnamese (`+84`) numbers only.
- Before trusting a run, use [`trial`](reference.md#trial) with a small file of people whose answers you already know, per app. It lists the wrong answers. A small trial shows that an app works for you, not how often it is wrong.
- Verification status of each app is listed in the [README](../README.md#verification-status).

## Not affiliated

phone-app-checker is an independent project. It is **not affiliated with, endorsed by, or sponsored by** Telegram, WhatsApp / Meta, Zalo / VNG, Viber / Rakuten, LINE / LY Corporation, Threema or the Matrix.org Foundation. All product names and trademarks belong to their owners and are used only to say which service a check is about.

## If something goes wrong

- A person asks you to stop: stop, run `erase` for their number, take them out of your lists and reports, and do not check them again.
- A platform asks you to stop: stop, delete the related data (`purge --older-than 0` empties the results), and do not retry.
- A session file or `api_hash` leaked: log the device out in the app (Linked devices / Devices / Sessions), run [`account-remove`](reference.md#account-remove), and for Telegram regenerate the key at <https://my.telegram.org/apps>.
- You found a security problem in this project: see [SECURITY.md](../SECURITY.md) and report it privately.
