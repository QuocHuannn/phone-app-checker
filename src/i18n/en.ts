/** Month names of `dayAndTime`, January first. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * English catalog: the source of truth for the set of message keys and for the parameters each
 * message takes. Every other language must define exactly the same keys with the same parameter
 * types (checked at compile time by `satisfies Catalog` and again by tests/i18n.test.ts).
 *
 * A message is a plain string, or a function of one named-parameter object for messages that embed
 * runtime values. Values that come from the user or the file system (paths, tokens, error text) are
 * made terminal-safe by the caller before they get here.
 */
export const en = {
  // Main menu.
  menuCheck: 'Check a new file (Excel or CSV)',
  menuAccounts: 'Accounts',
  menuHistory: 'Saved results and history',
  menuGuide: 'Guide',
  menuSettings: 'Settings: apps, limits, language, colours',
  menuQuit: 'Quit',
  goodbye: 'Goodbye.',

  // Language chooser.
  languageUnknown: ({ input }: { input: string }) => `Did not understand "${input}". Type a number from the list, or a code such as en or vi.`,
  languageChanged: ({ language }: { language: string }) => `Language: ${language}.`,
  languageSaveFailed: 'Could not save the language choice; it applies to this session only.',

  // Files and confirmations.
  fileNotFound: ({ path }: { path: string }) => `File not found: ${path}`,
  notAFile: ({ path }: { path: string }) => `This is not a file: ${path}`,
  fileEmpty: ({ path }: { path: string }) => `This file is empty: ${path}`,
  fileNoPermission: ({ path }: { path: string }) => `Cannot read the file (no permission): ${path}`,
  confirmHintYes: 'Y/n; y = yes, n = no',
  confirmHintNo: 'y/N; y = yes, n = no',
  confirmRetry: 'Please type y (yes) or n (no).',
  answerYes: 'y, yes',
  answerNo: 'n, no',

  // Command results and configuration.
  commandError: ({ error }: { error: string }) => `Error: ${error}`,
  commandFailed: ({ code }: { code: number }) => `The command did not succeed (code ${code}). You are still in the menu.`,
  configUnreadable: ({ reason }: { reason: string }) => `Cannot read the configuration: ${reason}`,
  configFixHint: ({ file }: { file: string }) => `Open ${file} and correct it, then try again.`,

  // 1 - check a CSV.
  checkNoAccounts: 'No account is logged in yet, so nothing can be checked.',
  checkStarting: ({ apps }: { apps: string }) =>
    `Starting the check with: ${apps}. It can take a long time; press Ctrl+C once to stop and save the result.`,

  // Login.
  accountNameInvalid: 'Use only letters without accents, digits, "-" or "_" (up to 32 characters, starting with a letter or digit).',
  accountNameDevice: ({ name }: { name: string }) => `Windows does not allow the name "${name}". Choose another one.`,
  accountExists: ({ account, app }: { account: string; app: string }) =>
    `The ${app} account "${account}" is already logged in on this computer. Logging in again replaces that login.`,
  loginAgainConfirm: 'Log in again anyway?',
  loginDone: ({ app, account }: { app: string; account: string }) => `Logged in ${app} (account ${account}).`,
  hintViber:
    'You need: an Android phone connected by USB cable, with root access and Viber already activated on it. Setting it up takes some technical skill (see docs/viber-setup.md).',
  hintLine: 'You need: the phone where you use LINE. You scan a QR code with it, then type the PIN shown here on the phone (see docs/line-setup.md).',
  hintThreema:
    'You need: an account at gateway.threema.ch, a paid service of Threema. Have its Gateway ID (8 characters, starts with *) and its API secret ready; a personal Threema ID does not work (see docs/threema-setup.md).',
  hintMatrix:
    'You need: the username and password of a Matrix account, and the address of its server (usually matrix.org). The password is used once and never saved. An account without a password of its own does not work (see docs/matrix-setup.md).',

  // Choosing how to log in.
  whatsappMethodIntro: 'How do you want to link WhatsApp?',
  whatsappMethodCode: 'Link with your phone number: type an 8-character code on your phone (recommended)',
  whatsappMethodQr: 'Scan a QR code with your phone',
  whatsappMethodCodeDetail: 'On the phone: WhatsApp > Settings > Linked devices > Link with phone number',
  whatsappPhonePrompt: 'Phone number of the WhatsApp account you are linking, with country code (for example +84901234567 · Esc or b back): ',
  whatsappPhoneInvalid: 'This does not look like a valid phone number. Include the country code, for example +84901234567.',
  telegramMethodIntro: 'How do you want to log in to Telegram?',
  telegramMethodQr: 'Scan a QR code with the Telegram app on your phone',
  telegramMethodCode: 'Type the login code Telegram sends, using your phone number',
  hintTelegram: 'Telegram will ask for: your phone number (+84...), the login code (not shown while you type) and the two-step password if you have one.',
  hintTelegramQr: 'On the phone: Telegram > Settings > Devices > Link Desktop Device. A two-step password, if you have one, is asked after scanning.',

  // Telegram api_id / api_hash, asked once.
  tgStepKeys: 'Get your two Telegram codes (only once)',
  telegramIntro: 'Telegram asks every program that logs in for two codes of your own: api_id and api_hash. They are free, and you get them only once.',
  telegramStep1: '1) Open https://my.telegram.org/apps and sign in with the phone number of the account that will do the lookups.',
  telegramStep2:
    '2) Fill in the form: App title and Short name can be anything (for example "Checker" and "checker1"), Platform: Other, leave the rest empty, then click "Create application".',
  telegramStep3: '3) The page then shows your api_id (a number) and your api_hash (32 letters and digits). Copy both here.',
  tgOpenPrompt: 'Open https://my.telegram.org/apps in your browser now?',
  tgOpened: 'Opened in your browser. Come back to this window when you have both codes.',
  tgOpenFailed: 'Could not open the browser. Open the address above by hand.',
  telegramSecretNote: 'Both codes stay on this computer. The api_hash is a secret: it is not shown while you type; never send it to anyone.',
  telegramApiIdPrompt: 'api_id (digits only · Esc or b back): ',
  telegramApiIdInvalid: 'The api_id is a number made of digits only, for example 1234567.',
  telegramApiHashPrompt: 'api_hash (32 characters 0-9 and a-f, hidden while you type · Esc or b back): ',
  telegramApiHashInvalid: 'The api_hash is exactly 32 characters made of digits 0-9 and letters a-f. Copy it again from my.telegram.org/apps.',
  telegramApiIdLooksLikeHash: 'That looks like the api_hash (the long code). The api_id is the short number shown above it.',
  telegramApiHashLooksLikeId: 'That looks like the api_id (the short number). The api_hash is the long 32-character code shown below it.',
  telegramApiHashLength: ({ count }: { count: number }) =>
    `The api_hash you typed has ${count} characters; it needs exactly 32 (0-9 and a-f). Copy it again, with nothing before or after it.`,
  telegramSaveFailed: ({ reason }: { reason: string }) => `Could not save the api_id / api_hash: ${reason}`,
  telegramLinked: ({ who }: { who: string }) => `Telegram account linked: ${who}.`,

  // The header of every login step.
  stepLabel: ({ n, m }: { n: number; m: number }) => `Step ${n}/${m}`,
  loginStepAccount: ({ app }: { app: string }) => `Name the ${app} account`,
  loginStepLink: ({ app }: { app: string }) => `Log in to ${app}`,

  // 2 - Telegram refused something (mtcute / Telegram error codes in plain words).
  telegramErrFlood: ({ wait }: { wait: string }) =>
    `Telegram asks you to wait ${wait} before trying again (too many attempts). Nothing is wrong with your account; try again later.`,
  telegramErrMigrate: 'Telegram is moving this number to another server (PHONE_MIGRATE). Run the login again; it normally works the second time.',
  telegramErrPasswordNeeded:
    'This account has a two-step password (SESSION_PASSWORD_NEEDED). Run the login again and type that password when asked; it is not shown.',
  telegramErrPhoneInvalid: 'Telegram does not accept this phone number. Use the international format, for example +84901234567.',
  telegramErrCodeInvalid: 'The login code is wrong. Check the latest message from Telegram and try again.',
  telegramErrCodeExpired: 'The login code expired. Run the login again to get a new one.',
  telegramErrPasswordInvalid: 'The two-step password is wrong. Run the login again and retype it.',
  telegramErrApiId:
    'Telegram rejected the api_id / api_hash (API_ID_INVALID). Copy both values again from https://my.telegram.org/apps, then see docs/telegram-setup.md to replace the saved ones.',
  telegramErrBanned: 'Telegram does not let this phone number log in (it is banned or blocked by Telegram).',
  telegramErrBannedNext: 'Open Telegram on the phone to see what it says, or use another account.',
  telegramErrTooMany: 'Telegram blocked further login attempts for this number for now (too many attempts). Wait a few hours, then try again.',
  telegramErrGeneric: ({ code }: { code: string }) =>
    `Telegram refused the request (${code}). Try again in a few minutes; if it keeps happening, see docs/telegram-setup.md.`,
  // Login failures of every app, and the reasons a run gives when an app stops an account.
  telegramErrTimeout: ({ seconds }: { seconds: number }) =>
    `Telegram did not answer within ${seconds} seconds. Check the internet connection (some networks block Telegram), then try again.`,
  telegramErrDropped: 'The connection to Telegram dropped during a lookup. This is usually temporary; the numbers in this batch stay unchecked for now.',
  telegramErrSession: ({ account, code }: { account: string; code: string }) =>
    `Telegram ended this login (${code}). Log in again: login telegram --account ${account}`,
  telegramErrLimited: ({ code }: { code: string }) =>
    `Telegram has limited this account for looking up too many people (${code}). Let it rest for some days, or use another account`,
  telegramErrThrottled: ({ reason }: { reason: string }) => `Telegram is limiting lookups on this account for now (${reason}).`,
  telegramErrFrozen: ({ code }: { code: string }) =>
    `Telegram has frozen this account (${code}). Resting does not help, and Telegram deletes a frozen account unless an appeal is accepted: open Telegram on this account and submit the appeal`,
  telegramSpacingRaised: ({ set, seconds }: { set: number; seconds: number }) =>
    `minIntervalMs is ${set} in the config. Telegram asks for at least ${seconds} seconds between two lookups, so the program waits that long.`,
  whatsappErrLoggedOut: ({ account }: { account: string }) =>
    `WhatsApp logged this linked device out: it was removed on the phone, or the account is banned. Check WhatsApp on the phone, then log in again: login whatsapp --account ${account}`,
  whatsappErrForbidden: 'WhatsApp refused the connection (403): the account is banned or restricted. Check WhatsApp on the phone before using it again',
  whatsappErrReplaced: ({ account }: { account: string }) =>
    `Another program took over this WhatsApp login (440). Close it, then log in again: login whatsapp --account ${account}`,
  whatsappErrThrottled: 'WhatsApp is limiting lookups on this account for now (rate-overlimit).',
  whatsappErrNoAnswers: ({ count }: { count: number }) =>
    `WhatsApp sent back an empty reply for all ${count} number(s) in this batch. That usually means it is limiting this account, so the account rests; the numbers stay unchecked.`,
  whatsappErrConnect: 'The WhatsApp connection timed out. This is usually temporary; check the internet connection.',
  whatsappErrSession: ({ account, code }: { account: string; code: string }) =>
    `The saved WhatsApp login no longer works (${code}). Log in again: login whatsapp --account ${account}`,
  whatsappErrServer: ({ code }: { code: string }) => `WhatsApp had a server error (${code}). This is usually temporary; the saved login is fine.`,
  whatsappErrGeneric: ({ reason }: { reason: string }) =>
    `The WhatsApp connection failed (${reason}). Check the internet connection and try again; if it keeps happening, see docs/whatsapp-setup.md.`,
  whatsappErrNotLinked: ({ account }: { account: string }) =>
    `WhatsApp is not logged in: this device is not linked to an account. Log in: login whatsapp --account ${account}`,
  whatsappErrPasskey:
    'WhatsApp asks this account for a passkey before it links a device, and this tool does not support passkeys. Trying again will not help: use another dedicated WhatsApp account.',
  whatsappErrLoginTimeout:
    'The WhatsApp login timed out before the device was linked. Run the login again and have the phone ready: WhatsApp > Settings > Linked devices > Link a device, then scan the code (or type the pairing code) right away.',
  whatsappErrLoginRejected:
    'WhatsApp rejected the login (401). With a pairing code, check that the phone number (--phone, or "pairingPhone" in the config file) is the number of the phone you are linking, then run the login again.',
  whatsappErrPhoneFormat: 'The phone number for the WhatsApp pairing code must be in international format: "+", the country code, then the number.',
  whatsappErrPhoneMissing: 'The WhatsApp pairing code needs the phone number of the account being linked: add --phone <number>.',
  whatsappErrPairingRefused: ({ code }: { code: string }) =>
    `WhatsApp refused to give a pairing code (${code}). Check that the phone number is the full number of the WhatsApp account being linked, with the country code. If it is, wait a while before you try again, or log in with the QR code instead.`,
  whatsappSavedCheck: 'This account already has a saved login; checking that it still works.',
  whatsappSavedRejected: 'WhatsApp rejected the saved credentials (401): the linked device was removed. They were deleted; starting a new pairing.',
  whatsappSavedReplaced: ({ dir }: { dir: string }) =>
    `Another program is using this WhatsApp login (440). The saved login was kept. Close the other program (or a running check) and run the login again; to pair from scratch instead, delete that directory first: ${dir}`,
  whatsappRestarting: 'WhatsApp asked to restart the connection to finish pairing; reconnecting.',
  zaloErrLogin: ({ reason }: { reason: string }) =>
    `The Zalo login did not finish (${reason}). Open Zalo on the phone, answer any security question it shows (for example, confirming the password), then run the login again.`,
  zaloErrTimeout: ({ seconds }: { seconds: number }) => `Zalo did not answer within ${seconds} seconds. Check the internet connection, then try again.`,
  zaloErrThrottled: ({ reason }: { reason: string }) =>
    `Zalo says this account has searched too many phone numbers (${reason}). Let it rest until tomorrow, and check fewer numbers a day.`,
  zaloErrSession: ({ account, reason }: { account: string; reason: string }) =>
    `Zalo rejected the saved login (${reason}): the account is logged out or blocked. Open Zalo on the phone to check, then log in again: login zalo --account ${account}`,
  lineEmailPrompt: 'E-mail of the LINE account (Esc or b back): ',
  linePasswordPrompt: 'LINE password (not shown while you type · Esc or b back): ',
  lineErrService:
    "LINE's own service is failing right now (HTTP 404); your account and this computer are fine. Do not scan the code or log in again: that does not help and can end a login that still works. Try again in a few hours.",
  lineErrNoScan: 'Nobody scanned the LINE code in time. Run the login again and scan it with the LINE app right away.',
  lineErrPassword: 'LINE did not accept the e-mail or password. Check both in the LINE app (Settings > Account), then run the login again.',
  lineErrThrottled: ({ reason }: { reason: string }) => `LINE is limiting this account for now (${reason}). Let it rest; do not try again today.`,
  lineErrSession: ({ account, reason }: { account: string; reason: string }) =>
    `LINE logged this account out or blocked it (${reason}). Check the LINE app on the phone, then log in again: login line --account ${account}`,
  lineErrOutdated: ({ reason }: { reason: string }) =>
    `LINE no longer accepts this version of phone-app-checker (${reason}). Install the newest version first; logging in again does not help before that`,
  lineErrLogin: ({ reason }: { reason: string }) =>
    `The LINE login did not finish (${reason}). An earlier login, if there was one, is kept. Wait a few minutes and try once more; if it fails again, see docs/line-setup.md.`,
  lineSavedUnchecked: ({ reason }: { reason: string }) =>
    `LINE accepted the login and it is saved, but a later step failed (${reason}). Do not scan again; run a small check to see whether it works.`,
  threemaErrNetwork: ({ reason }: { reason: string }) =>
    `Could not reach the Threema Gateway (${reason}). Check the internet connection, then try again.`,
  threemaErrNoSecret: 'No secret entered; nothing was saved. Run the login again and paste the API secret from gateway.threema.ch.',
  threemaErrRejected:
    'Threema rejected the Gateway ID or secret; nothing was saved. Copy both again from gateway.threema.ch, then run the login again.',
  threemaErrHttp: ({ status }: { status: string }) =>
    `The Threema Gateway answered HTTP ${status} while checking the ID and secret; nothing was saved. Try again in a few minutes.`,
  threemaErrSession: ({ account }: { account: string }) =>
    `Threema no longer accepts the saved Gateway ID or secret. Log in again: login threema --account ${account}`,
  threemaErrNoCredits: 'Threema says there are no credits left on this Gateway ID. Add credits at gateway.threema.ch',
  threemaErrThrottled: 'Threema is limiting lookups on this Gateway ID for now (HTTP 429).',
  matrixErrNetwork: ({ server, reason }: { server: string; reason: string }) =>
    `Could not reach the Matrix server ${server} (${reason}). Check the address and the internet connection, then try again.`,
  matrixErrNoInput: 'No username or password entered; nothing was saved. Run the login again.',
  matrixErrCredentials:
    'Matrix rejected the username or password; nothing was saved. Check both by logging in to Element, then run the login again. Accounts that only use single sign-on do not work here.',
  matrixErrTooMany: 'The Matrix server is throttling logins (too many attempts); nothing was saved. Wait an hour, then try again.',
  matrixErrLogin: ({ server, reason }: { server: string; reason: string }) =>
    `The login on the Matrix server ${server} failed (${reason}); nothing was saved. Check the server address, then try again later.`,
  matrixErrIdentity: ({ server, reason }: { server: string; reason: string }) =>
    `The identity server ${server} did not complete the login (${reason}); nothing was saved. Try again later; to use another identity server, see docs/matrix-setup.md.`,
  matrixErrTerms: ({ account }: { account: string }) =>
    `The Matrix identity server has new terms to accept. Log in again to read and accept them: login matrix --account ${account}`,
  matrixErrSession: ({ account }: { account: string }) =>
    `The Matrix identity server no longer accepts the saved login. Log in again: login matrix --account ${account}`,
  matrixErrLimited: ({ reason }: { reason: string }) => `The Matrix identity server is limiting lookups on this account for now (${reason}).`,
  matrixWhyNoTerms: ({ reply }: { reply: string }) =>
    `it wants terms accepted but did not list any: ${reply}`,
  matrixWhyTermsRefused: ({ reply }: { reply: string }) =>
    `it did not take the terms agreement: ${reply}`,
  matrixWhyNoOpenId: ({ reply }: { reply: string }) =>
    `it would not issue an OpenID token: ${reply}`,
  matrixWhyOpenIdRefused: ({ reply }: { reply: string }) =>
    `it did not accept the OpenID token: ${reply}`,
  matrixWhyNoHashDetails: ({ reply }: { reply: string }) =>
    `it refused hash_details: ${reply}`,
  matrixWhyNoSha256: 'its hash_details does not offer sha256 with a pepper',
  errNoDetails: 'no details',
  spinConnecting: 'Connecting to Telegram...',
  spinWaitingScan: 'Waiting for you to scan the code...',
  spinWaitingLeave: 'Waiting for you to scan the code (Esc or b: stop and go back)',

  // Rich terminal screens: hints, empty states, final box.
  keyHintNavigate: '↑↓ move',
  keyHintSelect: 'Enter select',
  keyHintBack: 'Esc or b back',
  keyHintQuit: 'Esc or q quit',
  keyHintRowKey: 'or press the key in front of a row',
  keyHintTick: 'Space ticks',
  keyHintDone: 'Enter done',
  keyHintScroll: 'PgUp/PgDn show more',
  keyHintLogInAgain: 'log in again',
  keyHintEndRest: 'end the rest',
  // The same for a numbered list, where every answer is typed and ends with Enter.
  keyPromptPick: 'Type the number or letter in front of a line',
  keyPromptTick: 'Enter = as ticked above, or type the numbers you want, separated by commas',
  keyPromptUnknown: ({ input }: { input: string }) => `There is no choice "${input}" here.`,
  // Durations and times.
  durationSeconds: ({ count }: { count: number }) => `${count} s`,
  durationMinutes: ({ count }: { count: number }) => `${count} min`,
  durationHours: ({ count }: { count: number }) => `${count} h`,
  durationHoursMinutes: ({ hours, minutes }: { hours: number; minutes: number }) => `${hours} h ${String(minutes).padStart(2, '0')} min`,
  durationDays: ({ count }: { count: number }) => `${count} ${count === 1 ? 'day' : 'days'}`,
  durationAbout: ({ time }: { time: string }) => `about ${time}`,
  dayAndTime: ({ day, month, time }: { day: number; month: number; time: string }) =>
    `${String(day).padStart(2, '0')} ${MONTHS[month - 1] ?? month} ${time}`,
  emptyAccounts: 'No account is logged in yet. You need at least one to look up phone numbers.',
  loginPickApp: 'Log in to which app?',
  reportSavedTo: ({ path }: { path: string }) => `Report saved to ${path}`,
  finalNextOpen: 'Next: open the file with Excel or Numbers (double-click it).',
  finalNextFinder: ({ command }: { command: string }) => `To show it in Finder, type: ${command}`,
  finalNextOpenExcel: 'Next: open the file with Excel (double-click it).',
  finalIncomplete: ({ count }: { count: number }) =>
    `INCOMPLETE: the report is NOT final. Lookups without a fresh answer: ${count}.`,
  finalIncompleteNext: 'Run the same check again with the same file to continue; finished numbers are not repeated.',

  // Shown while a login runs (QR codes, pairing codes, prompts).
  qrPlainNote: 'Plain-text QR code (no colours). If it will not scan, use a light terminal theme or a normal colour terminal (without NO_COLOR).',
  qrTooBig: ({ needColumns, needRows, haveColumns, haveRows }: { needColumns: number; needRows: number; haveColumns: number; haveRows: number }) =>
    `The QR code does not fit in this window (it needs at least ${needColumns} columns x ${needRows} rows; this window is ${haveColumns} x ${haveRows}). Enlarge the window, or choose a smaller text size: the code is drawn again as soon as it fits.`,
  qrRefreshed: ({ count }: { count: number }) =>
    `New QR code (#${count}). The previous code no longer works. This one lasts about 20 seconds, then the next one replaces it automatically.`,
  qrFirst: 'This code lasts about 60 seconds, then a new code replaces it automatically.',
  qrRescan: 'WhatsApp asked for a fresh code after your scan (the phone may show an error once). Scan this new code.',
  whatsappQrReconnecting: ({ attempt, max }: { attempt: number; max: number }) =>
    `The connection to WhatsApp dropped before the code was scanned. Trying again (${attempt}/${max}).`,
  whatsappQrFailedHint:
    'QR code not working? Log in again and link by phone number instead (or run: login whatsapp --method code --phone +84...).',
  whatsappQrTitle: 'Scan this QR code with the phone that owns the WhatsApp account.',
  whatsappQrSteps: 'On the phone: WhatsApp > Settings > Linked devices > Link a device, then point the camera at the code.',
  whatsappPairingCode: ({ code }: { code: string }) => `Pairing code: ${code}`,
  whatsappPairingSteps:
    'On the phone: WhatsApp > Settings > Linked devices > Link a device > Link with phone number instead, then type this code.',
  zaloQrTitle: 'Scan this QR code with the Zalo app on your phone.',
  zaloQrSteps: 'In Zalo tap the QR scanner icon next to the search bar, scan the code, then confirm the login on the phone.',
  zaloQrFile: ({ path }: { path: string }) => `This window cannot show the code; scan this picture instead: ${path}`,
  zaloQrOpened: 'The QR picture was opened on this computer.',
  zaloQrNotSaved: 'The picture with the QR code could not be saved on this computer. Check that the disk is not full, then log in again.',
  zaloQrScanned: 'QR code scanned. Confirm the login on your phone.',
  zaloQrExpired: ({ attempt, max }: { attempt: number; max: number }) => `The QR code expired. Making a new one (${attempt}/${max}).`,
  zaloQrGaveUp: 'The QR code expired too many times. Run the login again.',
  zaloQrDeclined: 'Zalo login was declined on the phone. Log in again, and confirm it on the phone this time.',
  threemaIdPrompt: 'Threema Gateway ID (8 characters, starts with *, for example *ABCDEFG · Esc or b back): ',
  threemaSecretPrompt: 'Threema Gateway API secret (not shown while you type · Esc or b back): ',
  threemaIdInvalid: 'A Gateway ID is "*" followed by 7 capital letters or digits, for example *ABCDEFG. Try again.',
  matrixHomeserverPrompt: ({ url }: { url: string }) => `Matrix homeserver address (Enter = ${url} · Esc or b back): `,
  matrixHomeserverInvalid: 'Type an address that starts with https://, for example https://matrix.org. Try again.',
  matrixUserPrompt: 'Matrix username (for example alice, or @alice:matrix.org · Esc or b back): ',
  matrixPasswordPrompt: 'Matrix password (not shown while you type; used once, never saved · Esc or b back): ',
  matrixTermsIntro: ({ server }: { server: string }) => `The identity server ${server} asks you to accept its terms before it answers lookups. Read them here:`,
  matrixTermsPrompt: 'Do you accept these terms? (y/n · Esc or b back): ',
  matrixTermsDeclined: 'The terms were not accepted; nothing was saved. Without them this server answers no lookups: log in again if you want to accept them.',
  telegramPhonePrompt: 'Telegram phone number (international format, for example +84901234567 · Esc or b back): ',
  telegramCodePrompt: 'Login code sent by Telegram (not shown while you type · Esc or b back): ',
  telegramPasswordPrompt: 'Two-step verification password (not shown while you type · Esc or b back): ',
  telegramInvalidCode: 'Invalid code, try again.',
  telegramInvalidPassword: 'Invalid password, try again.',
  telegramQrTitle: 'Scan this QR code with the Telegram app on your phone.',
  telegramQrSteps: 'On the phone: Telegram > Settings > Devices > Link Desktop Device, then scan the code. It is renewed about every 30 seconds.',
  telegramQrTimeout: 'Nobody scanned the QR code in time. Run the login again.',
  lineQrTitle: 'Scan this QR code with the LINE app on the phone that owns the account.',
  lineQrUrl: ({ url }: { url: string }) => `(or open: ${url})`,
  linePin: ({ pin }: { pin: string }) => `Enter PIN ${pin} on the phone to confirm the login.`,

  // 4 - rebuild the report.
  reportIntro: 'Makes the result file of a list again from the saved answers. No app is asked.',

  // 6 - settings.
  settingsTitle: 'Settings',
  settingsTheme: 'Theme',
  settingsThemeSaved: 'Theme saved.',
  settingsSaveFailed: ({ reason }: { reason: string }) => `Not saved, so nothing has changed. Reason: ${reason}`,
  settingsLanguage: 'Language',
  settingsLanguageChoose: 'Choose this line to pick another language.',
  settingsRecents: 'Remember recent files',
  settingsRecentsOn: 'on',
  settingsRecentsOff: 'off',
  settingsRecentsClear: 'Choose this line to clear the list and stop remembering files.',
  settingsDataDir: ({ path }: { path: string }) => `Data folder: ${path}`,
  settingsConfigFile: ({ path }: { path: string }) => `Config file: ${path}`,

  // 5 - run history.
  historyTitle: 'Saved results',
  historyReportMissing: 'The result file is not there any more: it was deleted, renamed or moved.',
  historyEmpty: 'No check has run yet. The last 20 checks will be listed here.',

  // v0.2.0: recent files, CSV preview, checklist, QR gate, accounts actions, guide pages.
  accountsWord: ({ count }: { count: number }) => (count === 1 ? '1 account' : `${count} accounts`),
  recentClear: 'Forget the recent files and stop remembering them',
  recentConfirm: 'Clear the recent files and stop remembering them?',
  recentCleared: 'Recent files cleared; remembering is now off.',
  recentMissing: 'missing',
  recentWhenJustNow: 'just now',
  recentWhenMinutes: ({ count }: { count: number }) => `${count} min ago`,
  recentWhenHours: ({ count }: { count: number }) => `${count} h ago`,
  recentWhenYesterday: 'yesterday',
  appsTitle: 'Which apps?',
  appsPickNone: 'Tick at least one app with the space bar.',
  accountsTitle: 'Accounts',
  pressEnterForMenu: 'Press Enter for the menu.',
  qrGateTooSmall: ({ cols, rows, needCols, needRows }: { cols: number; rows: number; needCols: number; needRows: number }) =>
    `The window is ${cols} columns wide and ${rows} lines high. The QR code needs at least ${needCols} columns and ${needRows} lines.`,
  qrGateEnlarge: 'Make the window bigger by dragging a corner, or choose a smaller text size for this window.',

  // v0.2.0: live run dashboard, run log, summary, --plain flag.
  dashTitle: ({ file, numbers }: { file: string; numbers: number }) => `Checking ${file} · ${numbers} numbers`,
  dashElapsed: ({ time }: { time: string }) => `running for ${time}`,
  dashChecks: ({ done, total }: { done: number; total: number }) => `${done} of ${total} checks`,
  dashFinish: ({ clock, left, app }: { clock: string; left: string; app: string }) => `Earliest finish ${clock} (in ${left}, slowest: ${app})`,
  dashStopsToday: ({ clock, left, count }: { clock: string; left: string; count: number }) => `Stops about ${clock} (in ${left}); ${count} checks left for another day`,
  dashFinishUnknown: 'Finish time not known: no account can check the rest',
  dashColApp: 'APP',
  dashColDone: 'DONE',
  dashColYes: 'YES',
  dashColNotFound: 'NOT FOUND',
  dashColUnknown: 'UNKNOWN',
  dashColNow: 'NOW',
  dashWorking: 'checking',
  dashWaiting: 'waiting its turn',
  dashPacing: ({ left }: { left: string }) => `next batch in ${left}`,
  dashLimited: ({ clock }: { clock: string }) => `app limit until ${clock}`,
  dashCapped: 'daily limit, back tomorrow',
  dashResting: ({ clock }: { clock: string }) => `resting until ${clock}`,
  dashDisabled: 'not usable',
  dashDone: 'done',
  dashCounts: ({ yes, notFound, unknown }: { yes: number; notFound: number; unknown: number }) => `yes ${yes} · not found ${notFound} · unknown ${unknown}`,
  dashRoom: ({ list }: { list: string }) => `Left today: ${list}`,
  dashHintStop: 'Ctrl+C stops and saves the result (run again to continue)',
  dashHintPower: 'keep the computer on and plugged in',
  dashStopping: 'Stopping: waiting for the current batch to finish',
  dashStoppingAgain: 'Ctrl+C again ends the program at once, without a result file. The answers so far are saved, and the check can go on later.',
  dashStoppingLimit: ({ time }: { time: string }) => `Waiting for answers that are on their way: about ${time} at most.`,
  dashDetailsFile: ({ path }: { path: string }) => `Log: ${path}`,
  notifyAccountDisabled: ({ app }: { app: string }) => `An account of ${app} can no longer be used. The other accounts and apps go on; see the Accounts screen.`,
  notifyComplete: ({ done, total }: { done: number; total: number }) => `Check finished: ${done} of ${total} checks done.`,
  notifyDailyCap: ({ done, total }: { done: number; total: number }) => `Today's limit is reached: ${done} of ${total} checks done. Run it again tomorrow.`,
  notifyStopped: ({ done, total }: { done: number; total: number }) => `Check stopped: ${done} of ${total} checks done. Run it again to continue.`,
  notifyIncomplete: ({ done, total }: { done: number; total: number }) => `Check ended early: ${done} of ${total} checks done. The report says what is missing.`,
  progressPercent: ({ percent, done, total }: { percent: number; done: number; total: number }) =>
    `progress ${percent}% ${done}/${total}`,
  summaryDone: ({ time, numbers, unfinished }: { time: string; numbers: number; unfinished: number }) =>
    `Done in ${time} · ${numbers} numbers · ${unfinished} unfinished`,
  summaryNumbers: ({ total, valid, invalid }: { total: number; valid: number; invalid: number }) =>
    `Numbers: ${total} unique (${valid} valid, ${invalid} invalid)`,
  summaryAccountsUsed: ({ list }: { list: string }) => `Accounts used: ${list}`,
  summaryColApp: 'app',
  summaryColYes: 'yes',
  summaryColNotFound: 'not_found',
  summaryColUnknown: 'unknown',
  summaryColSkipped: 'skipped',
  summaryColInvalid: 'invalid',
  summaryColCountry: 'country',
  summaryYesByCountry: 'Registered (yes) by country:',
  summaryStale: ({ apps, count }: { apps: string; count: number }) =>
    `STALE: ${apps} — ${count} yes/not_found ${count === 1 ? 'result is' : 'results are'} older than the max age or dated in the future ` +
    '(see <app>_checked_at / <app>_stale in the report): kept, not re-confirmed.',
  summaryFootnote:
    '`not_found` can also mean the person hides their number from search; `unknown` = not checked yet or throttled.',
  cliNoValidNumbers: ({ invalid }: { invalid: number }) =>
    `no valid phone numbers (${invalid} invalid); check --column and the file's phone column and country codes`,
  cliCsvColumn: ({ name }: { name: string }) => `column "${name}"`,
  cliCsvColumnIndex: ({ index }: { index: string }) => `column ${index} (no header row)`,
  cliCsvRead: ({ file, labelled, rows, unique, invalid, duplicates }: { file: string; labelled: string; rows: number; unique: number; invalid: number; duplicates: number }) =>
    `${file}: using ${labelled}; ${rows} ${rows === 1 ? 'row' : 'rows'}, ${unique} unique` +
    `${duplicates === 0 ? '' : `, ${duplicates} ${duplicates === 1 ? 'duplicate' : 'duplicates'} merged`}, ${invalid} invalid`,
  cliReportWritten: ({ path }: { path: string }) => `Report written to ${path}`,
  cliInterruptOnce: 'Interrupt received: finishing the current batch, then writing the report (Ctrl-C again to force quit)...',
  cliInterruptOnceParallel:
    'Interrupt received: waiting for the batches in flight, then writing the report (Ctrl-C again to force quit)...',
  cliInterruptTwice: 'Second interrupt, exiting now.',
  cliWarnNoValid: ({ reason }: { reason: string }) => `WARNING: ${reason}. The report above lists only invalid rows.`,
  cliColApp: 'app',
  cliColAccount: 'account',
  cliColState: 'state',
  cliColUsedToday: 'used today',
  cliColBatchTime: 'batch time (avg / last)',
  cliAccountReady: 'ready',
  cliAccountDisabled: ({ reason }: { reason: string }) => `DISABLED: ${reason}`,
  cliAccountCooling: ({ time }: { time: string }) => `cooling down until ${time}`,
  cliAccountWaits: ({ time }: { time: string }) =>
    `waits until ${time}`,
  cliNoAccounts: 'No accounts yet. Log in first (menu item 3, or run: phone-app-checker login <app> --account <name>).',
  cliNoResetState: ({ app, account }: { app: string; account: string }) =>
    `No recorded state for ${app} account "${account}"; nothing to reset.`,
  cliResetDone: ({ app, account }: { app: string; account: string }) =>
    `Cleared cooldown and disabled flag for ${app} account "${account}".`,
  schNoAccounts: ({ numbers, app }: { numbers: number; app: string }) =>
    `no accounts, ${numbers} ${numbers === 1 ? 'number' : 'numbers'} left unchecked. Run: login ${app} --account <name>`,
  schToCheck: ({ numbers, accounts }: { numbers: number; accounts: number }) =>
    `${numbers} ${numbers === 1 ? 'number' : 'numbers'} to check with ${accounts} ${accounts === 1 ? 'account' : 'accounts'}`,
  schFailedBefore: ({ count }: { count: number }) =>
    `${count} ${count === 1 ? 'number' : 'numbers'} failed in an earlier run: checking them last, one by one`,
  schRateLimited: ({ account, time }: { account: string; time: string }) => `${account}: rate limited, resting until ${time}`,
  schBanned: ({ account, reason, app }: { account: string; reason: string; app: string }) =>
    `WARNING ${account}: account disabled (${reason}). Fix it, then: login ${app} --account ${account}`,
  schBatchError: ({ account, errors, max, reason }: { account: string; errors: number; max: number; reason: string }) =>
    `${account}: error (${errors}/${max}): ${reason}`,
  schParked: ({ count, failures }: { count: number; failures: number }) =>
    `${count} ${count === 1 ? 'number' : 'numbers'} failed ${failures} times in a run that otherwise works; ` +
    'leaving them unknown for this run (no account is put on cooldown for it)',
  schDropped: ({ account }: { account: string }) => `${account}: dropped for the rest of this run after repeated errors`,
  schNoUsable: ({ count }: { count: number }) =>
    `no usable account left (disabled or failing), ${count} ${count === 1 ? 'number' : 'numbers'} unchecked`,
  schAllBlockedNowait: ({ count }: { count: number }) =>
    `all accounts are cooling down or at their daily cap, ${count} ${count === 1 ? 'number' : 'numbers'} unchecked (--no-wait)`,
  schAllResting: ({ time, count }: { time: string; count: number }) =>
    `all accounts are resting; resuming at ${time} (${count} left)`,
  schChecked: ({ account, count, left }: { account: string; count: number; left: number }) =>
    `${account}: ${count} checked, ${left} left`,
  schCloseError: ({ account, reason }: { account: string; reason: string }) =>
    `${account}: error while closing session: ${reason}`,
  schStoppedByError: ({ reason }: { reason: string }) => `stopped by an unexpected error: ${reason}`,
  runComplete: 'all conclusive',
  runNotConclusive: 'finished, NOT conclusive',
  runStopDone: 'finished',
  runStopAborted: 'interrupted',
  runStopNoAccounts: 'no usable account',
  runStopBlocked: 'blocked',
  runStopAdapterError: 'adapter could not load',
  runKept: ({ count }: { count: number }) => `, ${count} keep an older result`,
  runLine: ({ app, needed, attempted, conclusive, inconclusive, kept, remaining, label }: { app: string; needed: number; attempted: number; conclusive: number; inconclusive: number; kept: string; remaining: number; label: string }) =>
    `${app}: needed ${needed}, attempted ${attempted}, conclusive ${conclusive}, ` +
    `inconclusive ${inconclusive}${kept}, no answer ${remaining} (${label})`,
  runIncomplete: ({ inconclusive, needed }: { inconclusive: number; needed: number }) =>
    `INCOMPLETE: ${inconclusive} of ${needed} ${needed === 1 ? 'check has' : 'checks have'} no fresh yes/not_found answer.`,
  runNotFinal:
    'The report is NOT final: cells marked unknown are unchecked, and an older yes/not_found may be outdated.',
  runAppLine: ({ app, inconclusive, attempted, conclusive }: { app: string; inconclusive: number; attempted: number; conclusive: number }) =>
    `${app}: ${inconclusive} inconclusive (${attempted} attempted, ${conclusive} conclusive)`,
  runReasonNoAccounts: ({ app }: { app: string }) =>
    `no_accounts: no usable ${app} account (log in, or fix a disabled one: login ${app} --account <name>)`,
  runReasonAdapterError: ({ app }: { app: string }) => `adapter_error: the ${app} adapter could not be loaded`,
  runReasonAborted: 'aborted: the run was interrupted',
  runReasonCooldown: 'cooldown: every account is resting after a rate limit or an error',
  runReasonDailyCap: 'daily cap: every usable account reached its daily limit',
  runReasonErrors: ({ count }: { count: number }) => `errors: ${count} ${count === 1 ? 'batch' : 'batches'} failed`,
  runReasonParked: ({ batches, numbers }: { batches: number; numbers: number }) =>
    `parked batches: ${batches} ${batches === 1 ? 'batch' : 'batches'}, ${numbers} ${numbers === 1 ? 'number' : 'numbers'}, given up for this run`,
  runReasonUnknown: ({ count }: { count: number }) =>
    `unknown answers: ${count} ${count === 1 ? 'number' : 'numbers'} came back unknown`,
  runReasonNotReached: 'not_reached: some numbers were not checked',
  runResumeHint: 'Run the same command again to continue (finished numbers are not repeated).',
  runResumeAt: ({ time }: { time: string }) =>
    `Next resume: ${time}. Run the same command again then (finished numbers are not repeated).`,
  themeAuto: 'Automatic (follows the window)',
  themeDark: 'Dark',
  themeLight: 'Light',
  themeHighContrast: 'High contrast',

  // v0.4.0: report updates, column choice, history counts, account states.
  reportFolderMissing: ({ path }: { path: string }) => `The folder ${path} does not exist. Create it`,
  reportFolderFailed: ({ path }: { path: string }) => `The folder ${path} could not be created. Choose another place for the result file.`,
  reportFolderReadOnly: ({ path }: { path: string }) => `The folder ${path} does not allow new files. Choose another place for the result file.`,
  reportIsInput: 'The result file cannot replace the phone list itself. Choose another name.',
  reportInDataFolder: 'The result file cannot go in the data folder of this program. Choose another place.',
  reportInProgramFolder: 'The result file cannot go in the folder of the program: an update or uninstalling deletes what is in it. Choose another place.',
  reportPathUnusable: ({ path }: { path: string }) => `This cannot be used as a result file: ${path}`,
  historyReportChanged: 'The result file was edited or replaced after this check. The numbers here are those of the check itself.',
  historyFromFile: 'An older version recorded this check without its numbers, so these are read from the result file as it is now.',
  cliAccountNoSession: 'no session: log in again',
  cliKeptApps: ({ apps }: { apps: string }) => `Not checked this time, but their saved answers stay in the report: ${apps}`,
  cliReportMoved: ({ path, moved }: { path: string; moved: string }) =>
    `${path} was changed while the check was running, so it was left alone. The report is in ${moved}`,
  cliReportNotWritten: ({ reason }: { reason: string }) =>
    `The report could not be written: ${reason}. The answers are saved: run the same check again, or rebuild the report.`,
  finalResumeAt: ({ time }: { time: string }) => `More numbers can be checked from ${time}.`,
  resetRestingWhy: ({ time, left }: { time: string; left: string }) =>
    `The account rests until ${time} (${left} left), because the app asked it to slow down or its last lookups failed.`,
  cliOtherPhones: ({ list }: { list: string }) =>
    `this file has other phone columns: ${list}; make sure this is the right one, or switch with --column <number>`,
  csvSomeoneElse: ({ name }: { name: string }) =>
    `The column "${name}" looks like somebody else's number, not the customer's. Continue only if these people agreed to be checked.`,

  // #region home
  menuSingle: 'Check one number',
  menuTrial: 'Trial run with numbers you know the answers for',
  menuPrivacy: 'Personal data: erase a person, clear old results',

  homeAttention: ({ count }: { count: number }) => `${count} ${count === 1 ? 'needs' : 'need'} attention`,
  homeLeftToday: ({ left, cap }: { left: number; cap: number }) => `${left} of ${cap} numbers left today`,
  homeUsedUp: ({ time }: { time: string }) => `today's limit is used up, goes on from ${time}`,
  homeBlocked: 'blocked or logged out, press 3 to fix it',
  homeLoggedOut: 'login is gone, press 3 to log in again',
  homeSomeLimited: ({ count }: { count: number }) => `${count} resting`,
  homeNotSetUp: ({ apps }: { apps: string }) => `no account yet: ${apps}`,
  homeNoAccount: 'No account is logged in yet, so no number can be checked.',
  homeNoAccountNext: 'Press 3 to log in an account, or H to read the guide first.',
  homeContinue: ({ file }: { file: string }) => `Continue ${file}`,
  homeJobLeft: ({ count }: { count: number }) => `${count} ${count === 1 ? 'check' : 'checks'} left`,
  homeJobWrite: 'only the result file is missing',
  homeJobChanged: 'file changed',
  homeJobGone: 'file not found',
  homeJobChangedMore: 'The file was changed after the last run. You see the plan again before anything is checked.',
  homeJobReading: 'Continue the unfinished check (reading its list...)',
  homeJobMissing: ({ folder }: { folder: string }) => `The file is no longer in ${folder}. Press C to say where it is now, or to skip this check.`,
  homeConfigProblem: 'The settings file cannot be read, so nothing can be checked for now.',
  homeConfigFix: ({ file }: { file: string }) => `To fix it: open ${file}, correct what is named above and save the file.`,
  homeConfigReset: ({ retry }: { retry: string }) =>
    `Or rename that file, then choose "${retry}": the program makes a new one. Accounts stay logged in; only the Telegram API key has to be typed again.`,
  homeConfigRetry: 'Read the settings again',
  homeConfigShow: 'Show the file in its folder',
  homeConfigShowFailed: 'The folder could not be opened. Its place is named on this screen.',

  languageNow: 'in use',
  languageLater: 'You can change it at any time: press L in the main menu.',
  languageKeep: ({ language }: { language: string }) => `Esc keeps ${language}`,

  welcomeTitle: 'Welcome to Phone App Checker',
  welcomeWhat: 'This program tells you which messaging apps the people on your list use.',
  welcomeStepLogin: '1. Log in an account that you keep for this work only (Telegram, WhatsApp, Zalo and others).',
  welcomeStepFile: '2. Give the program an Excel file with the numbers of people who agreed to this.',
  welcomeStepResult: '3. Get a new Excel file: all your columns, plus one for each app.',
  welcomeOnlyAsks: 'It only looks numbers up. It sends no messages, calls or friend requests.',
  welcomeLogin: 'Log in the first account',
  welcomeGuide: 'Read the guide first',
  welcomeMenu: 'Go to the main menu',
  welcomeKeyMenu: 'Esc main menu',

  guideTitle: 'Guide',
  guidePage: ({ n, m }: { n: number; m: number }) => `page ${n} of ${m}`,
  guideNext: 'Next page',
  guidePrevious: 'Previous page',
  guideDone: 'Close the guide',
  guideStart: 'How it works',
  guideStartWhat: 'You give the program an Excel or CSV file with a column of phone numbers. It asks each app which of them have an account.',
  guideStartLogin: '1. Press 3 and log in at least one account.',
  guideStartCheck: '2. Press 1 and drag your file into this window. Look at the plan, then start.',
  guideStartResult: '3. Open the result: an Excel file with all your rows and columns, plus one column for each app. Your own file is not changed.',
  guideConsent: 'Only people who agreed',
  guideConsentText: 'Check only numbers of people who agreed to it. The program cannot know who agreed.',
  guideConsentColumn: 'If your file has a column with their answers, choose it as the consent column: only rows with a clear yes are then looked up.',
  guidePlan: 'The plan and the daily limits',
  guidePlanText: 'The plan shows how many numbers will be looked up and when the check can be done at the earliest. No app is asked before you start.',
  guidePlanLimit: 'Each account looks up only so many numbers a day and rests in between. That makes it less likely to be blocked.',
  guidePlanContinue: 'When the limit for today is used up, the program saves the result and stops, unless you told it to wait. Press C the next day to continue.',
  guideAnswers: 'What the answers mean',
  guideAnswerYes: ({ answer }: { answer: string }) => `"${answer}": the app says this number has an account.`,
  guideAnswerNotFound: ({ answer }: { answer: string }) =>
    `"${answer}": the app did not find this number. The person may still use the app and have hidden the number.`,
  guideAnswerUnknown: ({ answer }: { answer: string }) => `"${answer}": no answer yet. Check the same file again to ask once more.`,
  guideAnswerScope: 'Zalo is only asked about Vietnamese numbers (+84). LINE is only useful for numbers from Hong Kong, Japan, South Korea, Taiwan and Thailand.',
  guideAnswerTrial: 'To see whether an app answers correctly, press 5 and try it with numbers you already know.',
  guideAccounts: 'Use spare accounts',
  guideAccountsText:
    'Use a SIM card and accounts kept for this work, never your own account or the one your customers write to. The apps do not want mass lookups: they can limit an account or block it for good.',
  guideBlocked: 'When an account stops working',
  guideBlockedLimited: 'Limited: leave it alone. It can be used again from the time shown on the main screen.',
  guideBlockedOut:
    'Blocked or logged out: open the app on the phone to see why. If the account still works there, press 3 and log it in again. If not, remove it here and use another spare account.',
  guideData: 'Personal data',
  guideDataText: 'Results and logins are kept on this computer only. The apps do receive the numbers you look up. When someone asks to be erased, press 6.',
  // #endregion home

  // #region plan

  planNothingAsked: 'Nothing was looked up. This is what the check would do:',
  planRows: ({ rows, check, duplicate, invalid, noConsent }: { rows: number; check: number; duplicate: number; invalid: number; noConsent: number }) =>
    `${rows} rows: ${check} numbers to look up, ${duplicate} repeated, ${invalid} not valid, ${noConsent} without consent`,
  planColAsk: 'to ask',
  planColReused: 'saved',
  planColSkipped: 'not asked',
  planColRoom: 'left today',
  planColFinish: 'earliest finish',
  planColDays: 'days',
  planNoAccount: 'no account',
  planNothingToAsk: 'nothing to ask',
  planNote:
    '"saved": recent answers that are used again. "not asked": numbers this app is not checked for. "earliest finish": when the check waits through rests and daily limits and nothing goes wrong. "days": when it stops at the daily limit instead and is continued every day.',

  // Choosing the list, its sheet and its columns.
  listTitle: 'Choose your phone list',
  listDrop: 'Drop an Excel (.xlsx) or CSV file on this window, or pick one you used before.',
  listDropOnly: 'Drag the Excel file (.xlsx) or CSV onto this window.',
  listIntro: 'Drop an Excel (.xlsx) or CSV file on this window, or type where it is. Then press Enter.',
  listAsk: 'Phone list',
  listType: 'Type or paste where the file is',
  listReading: 'Reading the file...',
  sheetTitle: 'Which sheet has the list?',
  sheetSeveral: 'More than one sheet of this file has phone numbers.',
  sheetOnlyHidden: 'Only a hidden sheet of this file has phone numbers. Choose it only if that is the list you mean.',
  sheetGone: 'The sheet used last time is not in this file any more.',
  sheetSingle: 'This file has only one sheet.',
  sheetColName: 'sheet name',
  sheetColNumbers: 'phone numbers',
  sheetPickColumn: 'several columns',
  sheetIsHidden: 'hidden sheet',
  columnTitle: 'Which column has the numbers to look up?',
  columnColName: 'column',
  columnColPhones: 'valid numbers',
  columnColSamples: 'examples',
  columnUndecided: 'Several columns have phone numbers, and one of them is titled as somebody else\'s. Choose the column of the people who agreed.',
  columnNotFound: 'No column looks like phone numbers. Choose the right one, or go back and take another file.',
  columnEmpty: ({ name }: { name: string }) => `${name} has no valid phone number. Choose another column, or go back and take another file.`,
  columnMoved: ({ title }: { title: string }) => `The column "${title}" is not where it was last time. Choose it again.`,
  partUnsure: 'The list has changed since then, so please choose again to be sure.',
  columnConfirm: 'More than one column may hold phone numbers. Check that this is the right one.',
  columnOther: 'This looks like the number of somebody else (family, staff, a referrer), not of the customer.',
  columnIsConsent: 'Now used as the consent column.',
  columnIsPhone: 'Now used as the phone column.',
  columnCounted: ({ rows }: { rows: number }) => `Counted in the first ${rows} rows.`,

  // Who agreed.
  agreeTitle: 'Which column says who agreed?',
  agreeHow: 'Only people with a clear yes in it (yes, x, ok or a date) are looked up. Empty cells and other answers are left out.',
  agreeAgain: 'The sheet or the columns are different now, so choose the consent column again.',
  agreeColYes: 'agreed',
  agreeNone: 'No column',
  agreeNoneMeans: 'everybody in the list is looked up',
  unclearTitle: 'Which of these answers mean yes?',
  unclearHow: 'Tick what means yes. People whose answer you do not tick are not looked up, and their answers are not shown.',
  unclearColAnswer: 'written in the file',
  unclearColRows: 'rows',
  unclearMore: ({ count }: { count: number }) => `${count} other answers do not fit here. Maybe this column is not about consent.`,
  unclearNone: 'Tick an answer, or press Esc to change nothing.',
  unclearKeep: 'Esc or b changes nothing',

  // The plan of a check.
  planTitle: 'What this check will do',
  planTitleJob: 'Continue the unfinished check',
  planLabelList: 'List',
  planLabelColumn: 'Phone',
  planLabelAgree: 'Consent',
  planLabelRows: 'Numbers',
  planLabelResult: 'Result',
  planAgreeNone: 'not used, everybody in the list is looked up',
  planAgreeLeftOut: ({ title, count }: { title: string; count: number }) => `${title}, ${count} ${count === 1 ? 'row' : 'rows'} not looked up`,
  planCounts: ({ rows, check, duplicate, invalid }: { rows: number; check: number; duplicate: number; invalid: number }) =>
    `${rows} ${rows === 1 ? 'row' : 'rows'}: ${check} different ${check === 1 ? 'number' : 'numbers'}, ${duplicate} repeated, ${invalid} wrong`,
  planCountsAgree: ({ rows, check, duplicate, invalid, noConsent }: { rows: number; check: number; duplicate: number; invalid: number; noConsent: number }) =>
    `${rows} ${rows === 1 ? 'row' : 'rows'}: ${check} different ${check === 1 ? 'number' : 'numbers'}, ${duplicate} repeated, ${invalid} wrong, ${noConsent} without consent`,
  planWithCsv: ({ name }: { name: string }) => `${name} (and .csv)`,
  planResultUpdate: 'updates the last result',
  planResultTaken: 'a file with this name exists',
  planResultReplace: 'replaces the file that is there',
  planColPerDay: 'most a day',
  planNotChosen: 'not chosen',
  planAccountDead: 'account cannot be used',
  planLate: ({ app, count, left }: { app: string; count: number; left: number }) =>
    `Today ${app} can only be asked about ${count}, the other ${left} on later days.`,
  planLateNow: ({ app }: { app: string }) => `${app} cannot be asked now: its account rests or is at today's limit.`,
  planDone: ({ clock }: { clock: string }) => `If nothing goes wrong, it is done at about ${clock}.`,
  planDoneSlowest: ({ clock, app }: { clock: string; app: string }) => `If nothing goes wrong, it is done at about ${clock}. Slowest is ${app}.`,
  planEndUnknown: 'How long this takes cannot be said.',
  planAllKnown: 'Every number already has a recent answer, so no app is asked again.',
  planForeign: ({ app, count }: { app: string; count: number }) => `${app} is not asked about ${count} foreign ${count === 1 ? 'number' : 'numbers'}.`,
  planOnlyAgreed: 'Only look up people who agreed to it.',
  planSomeoneElse: ({ title }: { title: string }) => `${title} looks like somebody else's number. Did these people agree?`,
  planOtherPhones: ({ list }: { list: string }) => `Other phone columns: ${list}. Is this the right one?`,
  planManyWrong: 'More than half of the rows have no valid number. Right column?',
  planAgreeOffer: ({ title }: { title: string }) => `column ${title} is not used, everybody is looked up`,
  planUnclear: ({ count, list }: { count: number; list: string }) => `${count} ${count === 1 ? 'row is' : 'rows are'} unclear, so not looked up: ${list}.`,
  planResultOpen: 'The result file is open in another program. Close it there.',
  planSynced: 'The folder of the result is copied to the cloud (OneDrive, Google Drive or similar), and so are the numbers in the file.',
  planAppOff: 'turned off in Settings',
  planTooBig: 'The list is too large for one Excel sheet, so the result is saved as .csv.',
  planJobSince: ({ time }: { time: string }) => `Started ${time}. Finished numbers are not asked again.`,
  planJobCut: ({ time }: { time: string }) => `Started ${time}, then cut off. The answers so far are kept.`,
  planJobChanged: ({ before, rows }: { before: number; rows: number }) => `The list has changed: ${before} rows then, ${rows} now.`,
  planListChanged: 'The list was saved again in the meantime. Please look at the plan once more.',
  jobGiveUp: 'Skip this check, do not offer it again (answers so far are kept)',
  remakeTitle: 'Make the result file again',
  remakeAsksNobody: 'Only the saved answers are used. No app is asked.',
  remakeAgreeNone: 'not used, the result shows the answers of everybody in the list',
  remakeLeftOut: ({ title, count }: { title: string; count: number }) => `${title}, answers of ${count} ${count === 1 ? 'row' : 'rows'} left out`,
  planJobGone: ({ name }: { name: string }) => `${name} is not where it was. Choose the file again; answers you already have are used again.`,
  planStart: 'Start',
  planStartToday: 'Start, and stop at today\'s limit',
  planStartWait: 'Start, and wait until all is done (computer stays on and plugged in)',
  planStartWrite: 'Write the result file from the answers there are',
  planPickApps: 'Choose apps',
  planPickColumn: 'Change the phone column',
  planPickAgree: 'Choose the consent column',
  planPickUnclear: 'Go through the unclear answers',
  planPickSheet: 'Change the sheet',
  planPickPlace: 'Change where the result is saved',
  planPickMore: 'Change the apps, columns or where the result is saved',
  planPickTitle: 'What do you want to change?',
  planLogin: 'Log in an account',
  planOffNoApp: 'no app is chosen',
  planOffNobody: 'nobody has a clear yes',
  planOffPlace: 'the result cannot be saved there',
  planOffResting: 'the accounts rest or have used up today\'s limit',
  planOffNoAccount: 'no account can be used',
  planTickOff: 'Turned off in Settings. A tick here is for this check only.',

  // Where the result goes.
  placeTitle: 'Where to save the result?',
  placeAsk: 'Save the result as',
  placeEdited: ({ name }: { name: string }) => `${name} is the last result, but somebody changed and saved it since. It may have notes in it.`,
  placeForeign: ({ name }: { name: string }) => `There is already a file ${name}, and it is not a result of this program.`,
  placeOtherList: ({ name }: { name: string }) => `${name} is the result of another list, or has numbers that are not in this one.`,
  placeOpen: ({ name }: { name: string }) => `${name} is open in another program, for example Excel. It cannot be written until you close it there.`,
  placeFree: ({ name }: { name: string }) => `Save as ${name} and keep the old file`,
  placeClosed: 'I have closed it, go on',
  placeReplace: 'Replace the old file',
  placeReplaceAsk: ({ name }: { name: string }) => `Replace ${name}? What is in it now will be lost.`,
  placeNoFolder: ({ path }: { path: string }) => `The folder ${path} is not there. Choose another place for the result.`,
  placeOther: 'Choose another name or folder',

  // #endregion plan

  // #region excel

  excelLegacy:
    'This is an old Excel file (.xls), or an Excel file protected with a password. Open it in Excel, remove the password if it has one, save it as "Excel Workbook (.xlsx)" and use that file.',
  excelNotWorkbook: 'This is not an Excel workbook this program can read. Open it in Excel, save it as "Excel Workbook (.xlsx)" and use that file.',
  excelDamaged: 'This Excel file is damaged or incomplete. Open it in Excel, save it under a new name as "Excel Workbook (.xlsx)" and use the new file.',
  excelTooBig: ({ size, limit }: { size: number; limit: number }) =>
    `This Excel file is too large to read: ${size} MB unpacked, and the limit is ${limit} MB. Copy only the sheet with the phone numbers to a new file, or save it as "CSV UTF-8".`,
  excelTooSpread:
    'This sheet has something in a cell far to the right or far below the list, which makes it too large to read. Copy only the list to a new file and use that one.',
  excelSheetEmpty: ({ sheet }: { sheet: string }) => `The sheet "${sheet}" is empty.`,
  excelSheetMissing: ({ sheet, list }: { sheet: string; list: string }) => `There is no sheet "${sheet}" in this file. Its sheets: ${list}`,
  excelSeveralSheets: ({ list }: { sheet: string; list: string }) =>
    `Several sheets of this file have phone numbers: ${list}. Choose one with --sheet <name or number>.`,
  excelHiddenSheets: ({ list }: { sheet: string; list: string }) =>
    `Only a hidden sheet of this file has phone numbers: ${list}. If that is the list you mean, choose it with --sheet <name or number>.`,
  excelTooManyRows: ({ rows, columns, maxRows, maxColumns }: { rows: number; columns: number; maxRows: number; maxColumns: number }) =>
    `The result would have ${rows} rows and ${columns} columns, and an Excel sheet holds at most ${maxRows} rows and ${maxColumns} columns. Save the result as .csv instead.`,
  excelFileSheet: ({ file, sheet }: { file: string; sheet: string }) => `${file}, sheet "${sheet}"`,
  excelCutCells: ({ count }: { count: number }) =>
    `${count} ${count === 1 ? 'cell has' : 'cells have'} more text than Excel allows (32,767 characters) and ${count === 1 ? 'was' : 'were'} shortened in the result; your own file is unchanged.`,
  excelOpenBefore: ({ path }: { path: string }) =>
    `${path} is open in another program. Close it there before the check ends; otherwise the result is saved beside it under another name.`,
  excelOpenMoved: ({ path, moved }: { path: string; moved: string }) => `${path} is open in another program, so it was left alone. The result is in ${moved}`,
  excelCompanionFailed: ({ path, reason }: { path: string; reason: string }) =>
    `The extra CSV file ${path} could not be written (${reason}). The Excel result is complete.`,
  jobGone: 'This check is no longer in the history, so it cannot be continued. Start a new check with the same file: saved answers are used again.',
  jobContinued: ({ time }: { time: string }) => `Continuing the check that started at ${time}: its answers are kept until the whole list is done.`,
  jobListChanged: ({ option }: { option: string }) =>
    `The list was changed since this check started, so it is not certain any more what ${option} was. Run the same command again with ${option} and the right name; saved answers are used again.`,

  /** End of the name of a result file: `customers-result.xlsx`. Letters, digits and hyphens only. */
  resultSuffix: 'result',

  // The result workbook.
  xlsxNumber: 'Standard number',
  xlsxConsent: 'Consent',
  xlsxCheckedAt: 'Checked at',
  xlsxYes: 'Yes',
  xlsxNotFound: 'Not found',
  xlsxUnknown: 'Unclear',
  xlsxNotApplicable: 'Not applicable',
  xlsxInvalid: 'Wrong number',
  xlsxPhone: 'Phone',
  xlsxColumn: ({ n }: { n: number }) => `Column ${n}`,
  xlsxSheetAll: 'All',
  xlsxSheetApp: ({ app }: { app: string }) => `On ${app}`,
  xlsxSheetSummary: 'Summary',
  xlsxFile: 'File',
  xlsxSourceSheet: 'Sheet',
  xlsxWrittenAt: 'Result written at',
  xlsxRowsTotal: 'Rows in the list',
  xlsxRowsCheck: 'Different numbers checked',
  xlsxRowsDuplicate: 'Rows that repeat a number',
  xlsxRowsInvalid: 'Rows with a wrong number',
  xlsxRowsNoConsent: 'Rows without consent (not checked)',
  xlsxApp: 'App',
  xlsxOldAnswers: 'Of these, old answers',
  xlsxNoteNotFound: '"Not found" does not prove that somebody has no account: they may hide their number from search.',
  xlsxNoteUnknown: '"Unclear" means that there is no answer yet: check the same list again to ask for it.',
  xlsxNoteOld: 'Old answers are from an earlier check and may have changed since.',

  reportKept: ({ path, moved }: { path: string; moved: string }) =>
    `${path} is the result of another list or column, or somebody changed it, so it was left alone. The result is in ${moved}`,
  listEncoding:
    'The letters in this file are stored in an old way, and names would come out wrong. Open it in Excel, save it as "Excel Workbook (.xlsx)" or "CSV UTF-8", and use that file.',
  // #endregion excel

  // #region consent

  consentSameColumn: 'The phone column and the consent column are the same. Choose the column that says who agreed.',
  consentColumnMissing: ({ name, list }: { name: string; list: string }) => `Consent column "${name}" not found. Columns: ${list}`,
  consentYesIsNo: ({ value }: { value: string }) => `"${value}" means no, so it cannot count as a yes.`,
  consentRead: ({ column, yes, no, empty, unclear }: { column: string; yes: number; no: number; empty: number; unclear: number }) =>
    `Consent column "${column}": ${yes} yes, ${no} no, ${empty} empty, ${unclear} unclear. Only numbers with a clear yes are looked up.`,
  consentUnclear: ({ list }: { list: string }) => `Unclear answers, not looked up: ${list}. If they mean yes, name them with --consent-yes <values>.`,
  consentConflicts: ({ count }: { count: number }) =>
    `${count} ${count === 1 ? 'number has' : 'numbers have'} a yes in one row and a no in another, so ${count === 1 ? 'it is' : 'they are'} not looked up.`,
  consentStored: ({ count }: { count: number }) =>
    `${count} ${count === 1 ? 'person' : 'people'} without consent still ${count === 1 ? 'has' : 'have'} saved answers from an earlier check. They are not shown in this result, and not deleted.`,
  consentNobody: 'Nobody with a valid number has a clear yes in the consent column, so there is nothing to look up.',
  consentGiven: 'Agreed',
  consentNotGiven: 'No consent',
  consentConflict: 'Contradicting answers',

  // #endregion consent

  // #region closing
  closeColMissing: 'STILL MISSING',
  closeColWhy: 'WHY',
  closeTitleDone: ({ total, time }: { total: number; time: string }) => `Done: all ${total} checks have an answer (${time})`,
  closeTitleToday: ({ done, total }: { done: number; total: number }) => `Today: ${done} of ${total} checks done`,
  closeTitleStopped: ({ done, total }: { done: number; total: number }) => `Stopped: ${done} of ${total} checks done`,
  closeTitlePartly: ({ done, total }: { done: number; total: number }) => `Not finished: ${done} of ${total} checks done`,
  closeTitleUnclear: ({ left }: { left: number }) => `Everything was asked; ${left} without a clear answer`,
  closeTitleNothing: 'No number could be checked this time',
  closeTitleNoNumbers: 'There was no number to check',
  closeTitleFailed: 'The check could not be done',
  closeTitleRebuilt: 'The result file was made again',
  closeTitleRebuiltPartly: ({ left, total }: { left: number; total: number }) => `Made again, but ${left} of ${total} answers are missing`,
  closeTitleRebuildFailed: 'The result file could not be made',
  closeWhyNoAccount: 'no account logged in yet',
  closeWhyBlocked: ({ names }: { names: string }) => `${names} cannot be used`,
  closeWhyAccountsFail: 'no account could go on',
  closeWhyNoConnection: 'could not start the connection to the app',
  closeWhyStopped: 'you stopped it',
  closeWhyResting: 'account resting',
  closeWhyRestingUntil: ({ time }: { time: string }) => `account resting until ${time}`,
  closeWhyRestingOrCap: ({ time }: { time: string }) => `daily limit reached or account resting, more from ${time}`,
  closeWhyCap: 'daily limit reached, more tomorrow',
  closeWhyErrors: ({ count }: { count: number }) => `${count} failed ${count === 1 ? 'try' : 'tries'}`,
  closeWhyGivenUp: ({ count }: { count: number }) => `${count} ${count === 1 ? 'number' : 'numbers'} left out after repeated errors`,
  closeWhyUnclear: ({ count }: { count: number }) => `the app gave no clear answer for ${count} ${count === 1 ? 'number' : 'numbers'}`,
  closeWhyNotReached: 'not reached yet',
  closeAllSaved: 'No app had to be asked: the saved answers are still recent enough.',
  closeNextAccounts: ({ apps }: { apps: string }) => `No usable account for: ${apps}. Press 3 to put that right first.`,
  closeNextLater: ({ time }: { time: string }) =>
    `The rest is remembered. From ${time}, press C in the main menu to go on; finished numbers are not asked again.`,
  closeNextAnyTime: 'The rest is remembered. Press C in the main menu to go on; finished numbers are not asked again.',
  closeNextAgain: 'To ask again for the missing answers, check the same list on another day. Finished numbers are not asked again.',
  closeNextMissing: 'To fill the gaps, check this list: only the missing answers are asked for.',
  closeFile: ({ path }: { path: string }) => `Result file: ${path}`,
  closeFileAndCsv: ({ path }: { path: string }) => `Result file: ${path} (with a .csv copy beside it)`,
  closeMoved: 'This is not the name you chose: that file was open in another program or had been changed, so it was left alone.',
  closeRows: ({ rows, list }: { rows: number; list: string }) => `Not looked up, of ${rows} rows: ${list}.`,
  closeRowsRepeated: ({ count }: { count: number }) => `${count} that repeat a number`,
  closeRowsInvalid: ({ count }: { count: number }) => `${count} with a wrong number`,
  closeRowsNoConsent: ({ count }: { count: number }) => `${count} without consent`,
  closeOld: ({ count }: { count: number }) => `Old answers in the table: ${count}. They may have changed since.`,
  closeOutOfScope: ({ list }: { list: string }) => `Not asked, because the app is not checked for numbers of that country: ${list}.`,
  closeNotAsked: ({ list }: { list: string }) => `Not asked, for want of consent or because the app is not checked for that country: ${list}.`,
  closeNotFoundNote: '"Not found" can also mean that the person hides their number from search.',
  closeOpen: 'Open the result file',
  closeReveal: 'Show it in its folder',
  closeOpened: 'The file was opened.',
  closeRevealed: 'The file is shown in its folder.',
  closeOpenFailed: 'That did not work. Please open the file yourself; its place is written on this screen.',
  closeHandleAccount: ({ names }: { names: string }) => `See to the account: ${names}`,
  closeLogIn: ({ app }: { app: string }) => `Log in an account for ${app}`,
  closeContinueNow: 'Go on with the rest now',
  closeCheckMissing: 'Check this list for the missing answers',
  closeToMenu: 'Main menu',
  closeBack: 'Go back',

  savedIntro: 'Newest first. The last 20 checks are remembered.',
  savedColWhen: 'WHEN',
  savedColList: 'LIST',
  savedColResult: 'RESULT',
  savedEnter: 'details',
  savedRunning: 'running now',
  savedInterrupted: 'cut short',
  savedUnread: 'open to see',
  savedAll: ({ total }: { total: number }) => `complete, ${total} checks`,
  savedPart: ({ done, total }: { done: number; total: number }) => `${done} of ${total} checks`,
  savedNumbers: ({ rows, valid, invalid, done, total }: { rows: number; valid: number; invalid: number; done: number; total: number }) =>
    `Rows: ${rows} · valid: ${valid} · wrong: ${invalid} · checks done: ${done} of ${total}`,
  savedRunningWhy: 'This check is running in another window. Its numbers will be here when it ends.',
  savedInterruptedWhy: 'This check was cut short (window closed, power cut or an error) before it wrote its result file. The answers it got are saved.',
  savedContinue: 'Go on with this check',
  savedRemake: 'Make a result file from saved answers',
  savedRemakeThis: 'Make the result file of this list again',
  savedLog: 'Show the log in its folder',

  // The summary table of the command line.
  summaryTotal: 'TOTAL',
  summaryColTotal: 'total',
  summaryMore: ({ count }: { count: number }) => `… ${count} more`,
  // #endregion closing

  // #region accounts
  acctRemoveAsk: ({ app, account }: { app: string; account: string }) =>
    `Remove the ${app} account "${account}" from this computer? To use it again you will have to log in again.`,
  acctRemoveNone: ({ app, account }: { app: string; account: string }) => `There is no ${app} account "${account}" on this computer.`,
  acctLoginBusy: ({ app, account }: { app: string; account: string }) =>
    `The files of an earlier login to the ${app} account "${account}" cannot be deleted yet, because something still uses them. Close other windows of this program, wait a minute and try again, or choose another name.`,
  acctRemoveBusy: ({ app, account }: { app: string; account: string }) =>
    `The files of the ${app} account "${account}" are in use, so nothing was removed. Close other windows of this program and try again.`,
  acctRemoved: ({ app, account }: { app: string; account: string }) => `The ${app} account "${account}" was removed from this computer.`,
  acctRemoveLater: 'Some of its files could not be deleted yet. Nothing uses them any more, and they will be deleted the next time you use the program.',
  acctRemoveUsage: ({ count }: { count: number }) =>
    `The numbers it checked today (${count}) still count if you log in again under the same name.`,
  acctRemoveUnlink: ({ app }: { app: string }) =>
    `${app} itself still lists this computer. Open ${app} on the phone, find the list of linked devices or active sessions, and remove this computer there.`,
  acctLoginResting: ({ time }: { time: string }) =>
    `This account still has to rest until ${time}: logging in again does not change that the app asked it to slow down, or that its last lookups failed.`,
  // Accounts screen.
  acctColName: 'NAME',
  acctColToday: 'TODAY',
  acctColState: 'STATE',
  acctAdd: 'Add an account',
  acctBack: 'Go back',
  acctKeyRemove: 'remove',
  acctRestUntil: ({ clock, left }: { clock: string; left: string }) => `resting until ${clock} (${left} left)`,
  acctWaitUntil: ({ clock, left }: { clock: string; left: string }) =>
    `waits until ${clock} (${left} left)`,
  acctStateSignedOut: 'logged out',
  acctStateBlocked: 'blocked',
  acctStateLimited: 'restricted',
  acctStateTaken: 'in use elsewhere',
  acctStateOutdated: 'needs an update',
  acctStateNoCredit: 'out of credit',
  acctStateNewTerms: 'new terms to accept',
  acctStateNoLogin: 'login missing',
  acctRoomToday: ({ count, time }: { count: number; time: string }) => `It can look up ${count} more today. The daily limit starts over at ${time}.`,
  acctUsedUp: ({ time }: { time: string }) => `Today's limit is used up. It can go on from ${time}.`,
  acctWaitWhy: 'The clock of this computer shows an earlier day than the one this account last worked on, after a flight or a clock change. It looks nobody up until that day has come, so that its daily limit holds. If the clock is wrong, correct it.',
  acctRestWhy: 'The app asked this account to slow down, or its last lookups failed.',
  acctRestWait: 'You do not have to do anything: it can be used again when the rest is over.',
  acctWhySignedOut: ({ app }: { app: string }) => `${app} has logged this account out.`,
  acctWhyBlocked: ({ app }: { app: string }) => `${app} has blocked or restricted this account.`,
  acctWhyLimited: ({ app }: { app: string }) => `${app} has restricted this account because it looked up too many people.`,
  acctWhyTaken: ({ app }: { app: string }) => `Another program or computer is using this ${app} login.`,
  acctWhyOutdated: ({ app }: { app: string }) => `${app} no longer accepts this version of the program.`,
  acctWhyNoCredit: 'The credit of this Threema Gateway account is used up.',
  acctWhyNewTerms: 'The Matrix lookup service has new terms that you have to accept first.',
  acctWhyUnknown: ({ app }: { app: string }) => `${app} no longer lets this account look up numbers.`,
  acctWhyNoLogin: 'The login of this account is no longer on this computer.',
  acctNextPhone: ({ app }: { app: string }) => `Open ${app} on the phone to see why. If the account still works there, log in again; if not, remove it here.`,
  acctNextLogin: 'Log in again to use it, or remove it if you no longer need it.',
  acctNextLimited: 'Leave it alone for some days, then log in again. If you cannot wait, add another account.',
  acctNextTaken: 'Close that program first, then log in again.',
  acctNextOutdated: 'Install the newest version first, then log in again. Logging in before that does not help.',
  acctNextNoCredit: 'Add credit at gateway.threema.ch, then log in again.',
  acctNextNewTerms: 'Log in again to read and accept them.',
  acctAppSaid: ({ text }: { text: string }) => `The app said: ${text}`,
  acctRemoveTitle: ({ app, account }: { app: string; account: string }) => `Remove the ${app} account "${account}"?`,
  acctRemoveDeletes: 'Deleted: the login of this account on this computer. To use it again you have to log in again.',
  acctRemoveKeeps: 'Kept: all results so far. Your account in the app itself is not touched.',
  acctRemoveCounted: ({ used, cap }: { used: number; cap: number }) =>
    `The ${used} of ${cap} lookups used today still count if you log in again today under the same name.`,
  acctRemoveNo: 'No, keep it',
  acctRemoveYes: 'Yes, remove it',
  acctRemovedTitle: ({ app, account }: { app: string; account: string }) => `The ${app} account "${account}" is removed`,
  acctUnlinkAsk: ({ app }: { app: string }) => `One thing is left for you to do. ${app} still lists this computer; end that on the phone:`,
  acctUnlinkTelegram: 'Telegram > Settings > Devices, choose this computer, then Terminate Session.',
  acctUnlinkWhatsapp: 'WhatsApp > Settings > Linked devices, choose this computer, then Log out.',
  acctUnlinkZalo: 'Zalo > Me > Settings > Account and security > Login devices, then log this computer out.',
  acctUnlinkLine: 'LINE > Settings > Account > Devices, then log this computer out.',
  acctRestTitle: ({ app, account }: { app: string; account: string }) => `End the rest of the ${app} account "${account}"?`,
  acctRestRisk: 'Using it again too early can get the account blocked for good.',
  acctRestInstead: 'If you are in a hurry, adding another account is safer.',
  acctRestNo: 'No, let it rest',
  acctRestYes: 'Yes, use it again now, I accept the risk',
  acctRestEnded: ({ app, account }: { app: string; account: string }) => `The ${app} account "${account}" can be used again.`,
  // Login wizard.
  accountsNone: 'none',
  acctColHave: 'ACCOUNTS',
  acctColNeeds: 'WHAT YOU NEED',
  acctNeedPhone: ({ app }: { app: string }) => `the phone with ${app}`,
  acctNeedViber: 'an Android phone with root access',
  acctNeedThreema: 'a paid Threema Gateway account',
  acctNeedMatrix: 'a Matrix username and password',
  acctSpare: 'Use a spare account, not your main one: looking up many numbers can get an account restricted or blocked.',
  acctNameHelp: 'The name only helps you tell your accounts apart in this program.',
  acctNameAsk: 'Account name',
  acctQrNeeds: ({ columns, rows }: { columns: number; rows: number }) => `This window is too small for the QR code: it needs ${columns} columns and ${rows} lines.`,
  acctQrTitle: 'The QR code does not fit in this window',
  acctQrRetry: 'The window is bigger now, show the QR code',
  acctDoneTitle: ({ app, account }: { app: string; account: string }) => `The ${app} account "${account}" is logged in`,
  acctDoneRoom: ({ count }: { count: number }) => `It is ready and can look up ${count} numbers today.`,
  acctDoneRests: ({ time, left }: { time: string; left: string }) => `It still has to rest until ${time} (${left} left). After that it can be used again.`,
  acctDoneOff: ({ app }: { app: string }) => `${app} is turned off in the settings, so a check does not choose it by itself.`,
  acctDoneCheck: 'Check a phone list',
  acctAddMore: 'Add another account',
  acctDoneThen: 'Now back to what you were doing.',
  acctFailTitle: ({ app, account }: { app: string; account: string }) => `The ${app} account "${account}" is not logged in`,
  acctFailNothing: 'Nothing new was saved.',
  acctLeaveHint: 'To stop this login and go back, press Esc or b.',
  acctLeaveHintPlain: 'To stop this login and go back, press Ctrl+C.',
  tgCodesTaken: 'Got both codes. They are saved as soon as Telegram accepts them.',
  tgChangeCodes: 'Change the two Telegram codes (api_id and api_hash)',
  tgChangeCodesWhy: 'For when the saved codes were typed wrong or no longer work. All your Telegram accounts share them. The old codes stay until Telegram accepts the new ones.',
  tgCodesRefusedTitle: 'Telegram does not accept this api_id and api_hash',
  tgCodesRefusedWhy: 'Most often one of them was mistyped or not copied whole. Open https://my.telegram.org/apps again and copy both codes once more.',
  tgCodesNotKept: 'The codes you typed were not saved.',
  tgCodesOldKept: 'The codes you typed were not saved. The ones saved before are unchanged.',
  tgCodesOldRefused: 'These are the saved codes. They stay until Telegram accepts new ones.',
  tgCodesPending: 'The two Telegram codes you typed are not saved yet. They are only remembered until you quit the program.',
  tgCodesRetype: 'Type the two codes again',
  acctFailRetry: 'Try again',
  // #endregion accounts

  // #region settings
  settingsCapInvalid: 'The daily limit must be a whole number, 1 or more.',
  settingsApps: 'Apps and daily limits',
  settingsAppsNone: 'no app is on',
  settingsAppsChoose: 'Which apps a check uses, and how many people each account may look up in a day.',
  settingsThemeNext: ({ mode }: { mode: string }) => `Choose this line to change it to: ${mode}`,
  settingsSessionOnly: 'Changed until you close the program. This copy of it has no place to save the choice.',
  settingsRecentsStart: 'Choose this line to remember the files you use from now on.',
  settingsRecentsStarted: 'Files you use from now on are remembered.',
  settingsAppsIntro: 'The limit is how many people each account may look up in a day. Changes apply from the next check.',
  settingsLimitRisk: 'The higher the limit, the more likely an app restricts or blocks your account.',
  settingsColUse: 'USE',
  settingsColLimit: 'DAILY LIMIT',
  settingsColStandard: 'RECOMMENDED',
  settingsColAccounts: 'ACCOUNTS',
  settingsUseOn: 'on',
  settingsUseOff: 'off',
  settingsToggle: 'on/off',
  settingsEditLimit: 'change the limit',
  settingsLimitAbove: ({ app, standard }: { app: string; standard: number }) => `Above the recommended ${standard} a day: ${app} may restrict or block the account.`,
  settingsNoAccount: ({ app }: { app: string }) => `No ${app} account is logged in yet, so this app cannot be used.`,
  settingsLimitField: ({ app, standard }: { app: string; standard: number }) => `Daily limit of each ${app} account, recommended ${standard}`,
  settingsLimitRaise: ({ app, limit, standard }: { app: string; limit: number; standard: number }) =>
    `${limit} a day is more than the recommended ${standard}. ${app} may restrict the account or block it for good.`,
  settingsLimitRaiseAsk: 'Use this higher limit anyway?',
  settingsNowOn: ({ app }: { app: string }) => `Saved: ${app} is on.`,
  settingsNowOff: ({ app }: { app: string }) => `Saved: ${app} is off.`,
  settingsNowLimit: ({ app, limit }: { app: string; limit: number }) => `Saved: each ${app} account looks up at most ${limit} people a day.`,
  // #endregion settings

  // #region privacy
  privNumberPrompt: 'Phone number of the person to erase: ',
  numberInvalid: 'This is not a valid phone number. Check the digits; a foreign number needs "+" and its country code.',
  numberNoTerminal: 'The question for the number would not be visible, because the output does not go to the screen. Pipe the number in instead.',
  privNeedYes: 'Nothing was changed: there is nobody here to ask for confirmation. Add --yes to confirm.',
  privCancelled: 'Nothing was changed.',
  privFound: ({ number }: { number: string }) => `Stored on this computer about ${number}:`,
  privNothingFound: ({ number }: { number: string }) =>
    `No answer, log or history entry about ${number} was found. Erasing also cleans the free space of the database file.`,
  privEraseAsk: ({ number }: { number: string }) => `Erase ${number} for good?`,
  privRemoved: 'Deleted:',
  privPeople: ({ count }: { count: number }) => `people: ${count}`,
  privAnswers: ({ count }: { count: number }) => `saved answers: ${count}`,
  privAttempts: ({ count }: { count: number }) => `notes about lookups without an answer: ${count}`,
  privBackups: ({ count }: { count: number }) =>
    `copies of the database kept by an upgrade: ${count} (needed only to go back to the older version)`,
  privLogs: ({ count }: { count: number }) => `run logs and temporary files: ${count}`,
  privRuns: ({ count }: { count: number }) => `entries in the run history: ${count}`,
  privRecentFiles: ({ count }: { count: number }) => `entries in the list of recent files: ${count}`,
  privDatabaseProblem: ({ reason }: { reason: string }) =>
    `The answers were deleted, but the database file could not be cleaned (${reason}), so copies of them may still be inside it. Close other windows of this program, then run the same command again.`,
  privErased: ({ number }: { number: string }) =>
    `${number} is erased: the data folder was searched, and the number is not in it any more.`,
  privNotErased: ({ number }: { number: string }) => `${number} is NOT completely erased. The data folder still has it here:`,
  privLeftInLogin: ({ app, account }: { app: string; account: string }) =>
    `the login of the ${app} account "${account}", where the app keeps contacts of its own; removing that account deletes it`,
  privOwnFiles: 'Your own files are never changed. Take the person out of these yourself:',
  privFileContains: ({ path }: { path: string }) => `${path} (contains the number)`,
  privFileUnsearched: ({ path }: { path: string }) => `${path} (could not be searched: open it and look)`,
  privFilesClean: ({ count }: { count: number }) => `Other lists and result files the program knows of, without this number: ${count}.`,
  privElsewhere: 'Not erased: copies made elsewhere (backups, cloud folders, email) and what the messaging apps received when the number was looked up.',
  privLookedUpAgain: 'If the number is still in the next list you check, it will be looked up again.',
  privNothingOlder: ({ days }: { days: number }) => `Nothing stored is older than ${days} ${days === 1 ? 'day' : 'days'}.`,
  privFoundOlder: ({ days }: { days: number }) => `Older than ${days} ${days === 1 ? 'day' : 'days'}, with the copies kept by upgrades:`,
  privPurgeAsk: 'Delete all of this for good?',
  privNotDeleted: ({ path }: { path: string }) => `Could not be deleted, delete it yourself: ${path}`,
  privForgottenFiles: 'The lists and result files of those runs are your own files, so they are still there:',
  privTitle: 'Personal data',
  privKeeps: ({ path }: { path: string }) =>
    `The program keeps on this computer: numbers with their answers, run logs and history, recent files, and the logins of your accounts. Folder: ${path}`,
  privEraseOne: 'Erase one person',
  privEraseOneWhy: 'For when someone asks you to delete what you keep about them.',
  privTidy: 'Clean up old answers',
  privTidyWhy: 'Deletes answers, logs and history older than the number of days you choose.',
  privNumberField: 'Phone number of the person to erase, for example 0901234567',
  privNothingHere: ({ number }: { number: string }) =>
    `No answer, log or history entry about ${number} was found. If you go on, the whole data folder is searched to make sure.`,
  privCheckedOn: ({ apps }: { apps: string }) => `answers from: ${apps}`,
  privForGood: 'All of this is deleted for good and cannot be brought back.',
  privOwnFilesLater: 'Your own lists and results are not changed. Afterwards you see which of them still have this number.',
  privWorking: 'This can take a while. Keep this window open.',
  privStep: ({ n, m, what }: { n: number; m: number; what: string }) => `Step ${n} of ${m}: ${what}`,
  privStepAnswers: 'deleting the saved answers',
  privStepDatabase: 'cleaning the data file so that no copy stays in it',
  privStepBackups: 'deleting the copies kept by upgrades',
  privStepLogs: 'deleting run logs',
  privStepHistory: 'cleaning the history and the recent files',
  privStepSearch: 'searching the data folder once more',
  privErasedTitle: ({ number }: { number: string }) => `${number} is erased`,
  privNotErasedTitle: ({ number }: { number: string }) => `${number} is not completely erased yet`,
  privErasedProof: 'The data folder was searched, and the number is not in it any more.',
  privStillIn: 'The data folder still has the number here:',
  privLeftFilesHow: 'Close other windows of this program, then try again. If a file stays in this list, ask whoever looks after this computer for help.',
  privDatabaseLeft: ({ reason }: { reason: string }) =>
    `The answers are deleted, but copies of them may still be inside the data file, because it could not be cleaned. Close other windows of this program, then try again. (Details: ${reason})`,
  privTryAgain: 'Try again',
  privOpenAccounts: 'Go to the accounts, to remove one',
  privDone: 'Done',
  privAgeWhat: 'Deletes what is older than the days you choose: answers, run logs and history. Copies kept by an upgrade always go too.',
  privAgeAgain: 'Whoever is still in your next list is then looked up again, which counts towards the daily limit.',
  privAgeOption: ({ days }: { days: number }) => `Older than ${days} days`,
  privAgeOther: 'Another number of days',
  privAgeField: 'Older than how many days',
  privAgeInvalid: 'Type the days as a whole number, 1 or more.',
  privFilesStay: 'Your own lists and results are not changed.',
  privTidiedTitle: 'Old answers are cleaned up',
  privNotTidiedTitle: 'Not everything could be cleaned up',
  privBusyTitle: 'Another window is busy',
  privFailedTitle: 'This did not work',
  privAgainIsSafe: 'You can safely try again: what is already deleted stays deleted.',
  // #endregion privacy

  // #region trial
  trialColPhone: 'Phone number',
  trialColAsked: 'asked',
  trialColJudged: 'answered',
  trialColAgree: 'right',
  trialColWrongYes: 'wrong yes',
  trialColWrongNotFound: 'wrong not_found',
  trialColUnknown: 'no answer',
  trialPlace: ({ row, app }: { row: number; app: string }) => `row ${row} (${app})`,
  trialNoColumns: ({ apps }: { apps: string }) =>
    `The file has no column named after an app (${apps}). Add one per app you want to try, or start from an empty file made with --template.`,
  trialUnclear: ({ places }: { places: string }) => `Nothing was looked up. These cells are neither yes, no nor empty: ${places}.`,
  trialConflict: ({ places }: { places: string }) =>
    `Nothing was looked up. These rows repeat a number with a different answer: ${places}.`,
  trialNeedsFile: 'Name the file with the numbers and the answers you know. To make an empty one first, use --template with a file name.',
  trialNothingToJudge: 'The file has no known answer for the apps that are turned on. Write yes or no under an app, or choose apps with --apps.',
  trialInvalidRows: ({ rows }: { rows: string }) => `Left out, because the phone number is not valid: rows ${rows}`,
  trialTemplateWritten: ({ path }: { path: string }) => `An empty trial file was written to ${path}`,
  trialTemplateHow: 'Write one person per row. Under each app write yes or no; leave the cell empty when you do not know. Use people who agreed to it.',
  trialTemplateExists: ({ path }: { path: string }) =>
    `${path} already exists and was left as it is. Choose another name for the empty trial file.`,
  trialTemplateEnding: ({ endings }: { endings: string }) => `The name of the empty trial file must end in ${endings}`,
  trialVerdictWrong: ({ app, wrong, judged }: { app: string; wrong: number; judged: number }) =>
    `${app}: ${wrong} of ${judged} answers ${wrong === 1 ? 'is' : 'are'} wrong. Find out why before you use the results of this app.`,
  trialVerdictRight: ({ app, judged }: { app: string; judged: number }) =>
    `${app}: all ${judged} answers are right. That shows the app works here, not that it is never wrong.`,
  trialVerdictTooFew: ({ app, judged, least, each }: { app: string; judged: number; least: number; each: number }) =>
    `${app}: nothing wrong so far, but ${judged} ${judged === 1 ? 'answer is' : 'answers are'} too few to judge. Use at least ${least} people, with ${each} or more who have the app and ${each} or more who do not.`,
  trialVerdictNoAnswer: ({ app }: { app: string }) => `${app}: no answer at all, so this says nothing about the app.`,
  trialRowsWrongNotFound: ({ rows }: { rows: string }) => `has the app, but was not found: rows ${rows}`,
  trialRowsWrongYes: ({ rows }: { rows: string }) => `does not have the app, but was reported as yes: rows ${rows}`,
  trialRowsUnknown: ({ rows }: { rows: string }) => `no answer: rows ${rows}`,
  trialRowsOutOfScope: ({ rows }: { rows: string }) =>
    `not asked, because the app is not checked for numbers of that country: rows ${rows}`,
  trialSaved: ({ count }: { count: number }) =>
    `Answers that were already saved and not asked again: ${count}. Add --ask-again to ask the apps now.`,
  trialAppsOff: ({ apps }: { apps: string }) =>
    `Turned off, so their known answers were not used: ${apps}. Name them with --apps to try them.`,
  trialTitle: 'Try it with people you know',
  trialWhy: 'Before you trust the result of a long list, try about 20 people for whom you know which apps they use, and see whether the apps answer correctly.',
  trialShared: "Numbers asked in a trial count towards today's limits, together with your other checks.",
  trialMake: 'Make an empty Excel file to fill in',
  trialUse: 'Use a file I have filled in',
  trialNeedsAnswers: 'This needs the file with the answers you know: yes or no under each app.',
  trialFileName: 'trial',
  trialWhere: 'Save the empty file as',
  trialNotSaved: ({ folder }: { folder: string }) => `The file could not be saved in ${folder}. Choose another folder that already exists.`,
  trialMadeTitle: 'The empty file is ready, now fill it in',
  trialHowMany: 'About 20 people is a good number, with some who use each app and some who do not.',
  trialOpen: 'Open the file to fill it in',
  trialOpened: 'The file is open. Fill it in, save it, then come back to this window.',
  trialOpenFailed: 'The file could not be opened. Open it yourself; its place is shown above.',
  trialFilled: 'I have filled it in and saved it, use this file',
  trialProblemTitle: 'This file cannot be tried yet',
  trialNothingKnown: 'The file has no known answer to compare with.',
  trialNoAppColumn: ({ apps }: { apps: string }) =>
    `The file has no column named after an app. Every app you want to try needs a column with one of these names: ${apps}.`,
  trialReadAgain: 'I have corrected and saved it, read it again',
  trialOther: 'Use another file',
  trialPlanTitle: ({ file }: { file: string }) => `Trial: ${file}`,
  trialPeople: ({ count }: { count: number }) => `People in the file: ${count}`,
  trialColKnown: 'KNOWN ANSWERS',
  trialNoneInScope: 'this app does not cover any number in the file',
  trialShort: ({ app, room }: { app: string; room: number }) =>
    `${app}: only ${room} more ${room === 1 ? 'number' : 'numbers'} can be asked today; the rest can follow another day.`,
  trialConsent: 'Only try numbers of people who agreed that you look them up.',
  trialStart: 'start asking',
  trialStartsNext: 'The program starts asking as soon as you have chosen the apps.',
  trialNoneToAsk: 'No app can be asked yet, so the trial cannot start.',
  trialDoneTitle: 'Result of the trial',
  trialWrongTitle: 'Result of the trial: some answers are wrong',
  trialLeftTitle: 'The trial is not finished',
  trialHeadAsked: 'ASKED',
  trialHeadRight: 'RIGHT',
  trialHeadWrongYes: 'WRONG YES',
  trialHeadWrongNo: 'WRONG NOT FOUND',
  trialMeansWrong: ({ apps }: { apps: string }) =>
    `${apps}: some answers are wrong. Find out why before you check a long list: the person may hide the number, or your own answer may be out of date.`,
  trialMeansRight: ({ apps }: { apps: string }) => `${apps}: no wrong answer. The app works here, which does not mean that it is never wrong.`,
  trialMeansFew: ({ apps, least, each }: { apps: string; least: number; each: number }) =>
    `${apps}: nothing wrong so far, but too few answers to say anything. Each app needs at least ${least} people, with ${each} or more who use it and ${each} or more who do not.`,
  trialMeansNothing: ({ apps }: { apps: string }) => `${apps}: no answer yet, so there is nothing to compare.`,
  trialLeft: ({ app, why }: { app: string; why: string }) => `${app}: not everybody was asked (${why}).`,
  trialGoOn: 'To go on, run the trial again with the same file: the answers you have are kept.',
  trialGoOnFrom: ({ apps, time }: { apps: string; time: string }) =>
    `${apps}: more can be asked from ${time} at the earliest. Run the trial again with the same file then; the answers you have are kept.`,
  trialContinue: 'Ask for the missing answers now',
  trialFromBefore: ({ count }: { count: number }) => `Answers saved by an earlier check and not asked again: ${count}.`,
  trialAskAgain: "Ask for all of them again now (counts towards today's limits)",
  trialHintStop: 'Ctrl+C stops; the answers you have so far are kept',
  // #endregion trial

  // #region single check
  oneNumberPrompt: 'Phone number to check: ',
  oneConsentAsk: 'Has this person agreed that you look up which apps they use?',
  oneNeedConsent: 'Nothing was looked up. Add --consent to confirm that this person agreed to be checked.',
  oneNotAsked: 'Nothing was looked up.',
  oneAsking: ({ number, apps }: { number: string; apps: string }) =>
    `Looking up ${number} on ${apps}. This can take a few minutes: every account pauses between two lookups.`,
  oneYes: 'yes, has an account',
  oneNotFound: 'not found (the person may also have hidden the number)',
  oneSaved: ({ time }: { time: string }) => `saved answer from ${time}`,
  oneOutOfScope: 'not asked: this app is not checked for numbers of this country',
  oneNoAccount: 'no answer: no account can be used, log one in first',
  oneResting: ({ time }: { time: string }) => `no answer: the account is resting until ${time}`,
  oneDailyCap: ({ time }: { time: string }) => `no answer: today's limit is used up, more from ${time}`,
  oneStopped: 'no answer: stopped before it came',
  oneFailed: 'no answer: the app did not say, or the lookup failed',
  oneOlderYes: ({ time }: { time: string }) => `an older answer from ${time} was yes`,
  oneOlderNotFound: ({ time }: { time: string }) => `an older answer from ${time} was not found`,
  lookupStopping: 'Stopping: waiting for the lookups that are out (Ctrl-C again to quit at once)...',
  oneTitle: 'Check one number',
  oneIntro: 'Type or paste a phone number to see which apps that person uses.',
  oneNoTrace: 'No file is made and nothing goes into the history. This computer only remembers the answer, so the app need not be asked again soon.',
  oneUnderstood: ({ typed, number }: { typed: string; number: string }) => `You typed "${typed}", which was read as ${number}.`,
  oneRetype: 'Not right? Go back and type the number with "+" and its country code in front.',
  oneLimitNote: "Each app that is asked uses 1 number of today's limit, shared with your lists. An answer that is still recent is used again without asking the app.",
  oneColRoom: 'LEFT TODAY',
  oneRoom: ({ count }: { count: number }) => `${count} ${count === 1 ? 'number' : 'numbers'}`,
  oneRoomUsedUp: ({ time }: { time: string }) => `limit used up, more from ${time}`,
  oneNoApp: 'No app can look up this number yet.',
  oneConsentTitle: 'Has the person agreed?',
  oneWillAsk: ({ number, apps }: { number: string; apps: string }) => `About to look up ${number} on ${apps}.`,
  oneConsentNo: 'No, do not look it up',
  oneConsentYes: 'Yes, look it up now',
  oneStopHint: 'Press Ctrl+C to stop before it is done.',
  oneResultTitle: ({ number }: { number: string }) => `Result for ${number}`,
  oneColAnswer: 'ANSWER',
  oneColDetails: 'DETAILS',
  oneAskedAt: ({ time }: { time: string }) => `asked just now, at ${time}`,
  oneSavedAt: ({ time }: { time: string }) => `saved from ${time}, not asked again`,
  oneWhyScope: 'this app does not cover numbers of this country',
  oneWhyAccount: 'no account can be used',
  oneWhyResting: 'the account is resting',
  oneWhyUsedUp: "today's limit is used up",
  oneWhyStopped: 'you stopped it',
  oneWhyFailed: 'the app gave no clear answer, or the lookup failed',
  oneAgainFrom: ({ time }: { time: string }) => `can be asked again from ${time}`,
  oneNoWaiting: 'The program does not wait for that: look the number up again at the time shown above.',
  oneAnother: 'Look up another number',
  oneDone: 'Back to the menu',
  oneFailedTitle: 'Nothing was looked up',
  oneTryAgain: 'Try again',
  oneLogIn: 'Log in to an app',
  oneSeeAccounts: 'See the accounts',
  oneAccountsShutOut: 'No account can be used any more: the apps blocked them or logged them out. See the reason in the list of accounts, or log in to an app.',
  // #endregion single check

  // #region errors
  // `UserError` can carry another text for the command line; what stands here is what the menu says.
  lockBusy: ({ path }: { path: string }) =>
    `Another window is checking or logging in. Wait for it to finish, or stop it there, then try again. If you are sure that no window is open, for example after a power cut, delete the file ${path}.`,
  errLockStuck: ({ path }: { path: string }) =>
    `The program cannot tell whether another window is still working. Close every window of this program, delete the file ${path}, then try again.`,
  errLockContended: ({ path }: { path: string }) =>
    `Another window is starting at this very moment. Try again shortly. If this keeps happening and no other window is open, delete the file ${path}.`,
  errInstalling: ({ path }: { path: string }) =>
    `The program is being installed or removed right now. Wait until that is done, then try again. If you are sure that it is not, delete the file ${path}.`,
  errInstallBroken: ({ path }: { path: string }) =>
    `Installing or removing the program was cut off earlier. Close every window of this program, delete the file ${path}, then try again. If something is still missing, install the program again.`,

  errCfgGroup: ({ setting }: { setting: string }) => `"${setting}" must be a group of settings in curly brackets { }.`,
  errCfgUnknown: ({ setting }: { setting: string }) => `The program does not know the setting "${setting}". Check the spelling, or delete it.`,
  errCfgSwitch: ({ setting }: { setting: string }) => `"${setting}" must be true or false, without quotes.`,
  errCfgNumber: ({ setting }: { setting: string }) => `"${setting}" must be a number, 0 or more, without quotes.`,
  errCfgCount: ({ setting }: { setting: string }) => `"${setting}" must be a whole number, 1 or more, without quotes.`,
  errCfgTooLong: ({ setting, max }: { setting: string; max: number }) => `"${setting}" is too long a time. The most is ${max}, which is one year in milliseconds.`,
  errCfgViberOne: '"apps.viber.maxParallelAccounts" must be 1, because all Viber accounts share one Android phone.',
  errCfgRegion: '"defaultRegion" must be the code of a country in two capital letters, for example VN, SG, US or GB.',
  errCfgDataDir: '"dataDir" must name a folder.',
  errCfgTheme: ({ choices }: { choices: string }) => `"theme" must be one of: ${choices}.`,
  errCfgRead: 'The config file cannot be opened. Check that you may open it, then try again.',
  errCfgQuotes: ({ line, column }: { line: number; column: number }) =>
    `There are curly quotes in the config file, at line ${line}, column ${column}. Replace them with straight quotes: ".`,
  errCfgSyntaxAt: ({ line, column }: { line: number; column: number }) =>
    `The config file has a typing mistake near line ${line}, column ${column}, such as a missing quote, comma or bracket.`,
  errCfgSyntax: 'The config file has a typing mistake. Check the quotes, commas and brackets near your last change.',
  errCfgShape: 'The config file must begin with { and end with }.',
  errCfgNewer: 'The config file was written by a newer version of this program. Install the newest version instead of changing the file.',
  errCfgNotUpgraded: 'The config file could not be updated for this version. Check that the disk is not full and that you may change files in that folder.',
  errNoAppsOn: 'No app is turned on. Turn one on in Settings, then try again.',
  cfgUpgraded: ({ path }: { path: string }) => `The config file was updated for this version. The previous file was kept: ${path}`,

  errFolderLink: ({ path }: { path: string }) => `${path} only points to another place. The program needs a real folder there; write the real one in the config file ("dataDir").`,
  errFolderForeign: ({ path }: { path: string }) => `${path} belongs to another user of this computer. Sign in to the computer as that user, or choose another folder.`,
  errFolderUnusable: ({ path }: { path: string }) => `The folder ${path} cannot be used. Check that it is a folder and that you may open it.`,
  errFolderHome: ({ path, example }: { path: string; example: string }) => `The program cannot keep its data right in ${path}. Choose a folder of its own, for example ${example}.`,
  errFolderSynced: ({ path, example }: { path: string; example: string }) =>
    `${path} is copied to the cloud (iCloud, Dropbox, Google Drive, OneDrive or Box). Phone numbers and logins must stay on this computer: choose another folder, for example ${example}.`,
  errFolderShared: ({ path, example }: { path: string; example: string }) => `${path} holds your own files. Choose a folder only for this program, for example ${example}.`,
  errNoLauncher: 'Open the program with the file "Phone App Checker". Started in any other way, it does not know where your data is.',
  errFolderInstall: ({ path, example }: { path: string; example: string }) =>
    `${path} is where the program itself is installed, and is emptied by every update. Choose another folder, for example ${example}.`,
  errFolderGone: ({ path }: { path: string }) => `The folder ${path} does not exist any more. Create it, or choose another place for the result.`,
  errFileTaken: ({ path }: { path: string }) => `There is already another file at ${path}. Choose another name for the result.`,
  errFileWrite: ({ path }: { path: string }) => `The file ${path} could not be written. Check that the disk is not full and that you may change files in that folder.`,

  errDbSpace: ({ path }: { path: string }) => `The disk is full, so the saved answers in ${path} cannot be opened. Nothing is lost: free some space, then try again.`,
  errDbAccess: ({ path }: { path: string }) =>
    `The saved answers in ${path} cannot be opened. Nothing is lost: check that the disk is connected and that you may change files in that folder, then try again.`,
  errDbBusy: ({ path }: { path: string }) => `Another program is using the saved answers in ${path}. Nothing is lost: close the other windows of this program, then try again.`,
  errDbDamaged: ({ path }: { path: string }) =>
    `The file with the saved answers may be damaged: ${path}. It was not changed. Put a copy of it back, or move it to another folder to start with an empty one.`,
  errDbNewer: 'The saved answers were written by a newer version of this program. Install the newest version, then try again.',
  errDbBackups: ({ path }: { path: string }) => `There are too many old copies beside ${path}. Delete those you no longer need (their names end in .bak), then try again.`,
  dbUpgraded: ({ path }: { path: string }) => `The saved answers were updated for this version. A copy from before was kept: ${path}`,
  errReasonBusy: 'another window is using it',
  errReasonSpace: 'the disk is full',
  errReasonAccess: 'it may not be changed, or the disk is not connected',
  errReasonUnknown: 'the reason is not known',

  errListEmpty: 'The file is empty. Choose another file.',
  errListUnreadable: ({ path }: { path: string }) => `The file ${path} cannot be read. Check that you may open it, then try again.`,
  errListFormat: 'The rows of this file cannot be read. Open it in Excel, save it as "Excel Workbook (.xlsx)" and use the new file.',
  errColumnMissing: ({ list }: { list: string }) => `The file does not have the chosen column. Its columns are: ${list}.`,
  errColumnUndecided: ({ list }: { list: string }) =>
    `Cannot tell which column holds the numbers of the people to check: ${list}. One is titled as somebody else's number, another holds phone numbers too.`,
  errColumnNone: ({ list }: { list: string }) => `No column with phone numbers was found. Write "phone" as the title of the right one. The columns are: ${list}.`,

  errDiskFull: 'The disk is full. Free some space, then try again.',
  errNoAccess: ({ path }: { path: string }) => `This computer does not let the program use ${path}. Check that you may open and change it, then try again.`,
  errFileBusy: ({ path }: { path: string }) => `The file ${path} is open in another program. Close it there, then try again.`,
  errFileName: 'Windows does not allow this file name. Leave out these characters: < > : " | ? *. Then try again.',
  errNetwork: 'There is no connection to the app. Check the internet connection, then try again.',
  errSystem: ({ code }: { code: string }) => `This computer refused something the program needs (${code}). Try again; if it keeps happening, ask whoever looks after this computer.`,
  errAppLoad: ({ app }: { app: string }) => `The part of the program for ${app} could not be started. Install the program again, then try again.`,
  errAppOption: ({ setting }: { setting: string }) => `The value of "${setting}" in the config file cannot be used. Correct it, or delete it to use the standard one.`,
  errLoginNotSaved: 'The login could not be saved on this computer. Check that the disk is not full, then log in again.',
  errLoginUnfinished: ({ app }: { app: string }) => `The login to ${app} did not finish. Log in again.`,
  loginInterrupted: 'Login interrupted; nothing was saved.',
  loginCheckDevices: ({ app }: { app: string }) =>
    `${app} may already have linked this computer. Look at the list of linked devices in the app on your phone, and remove this one if you do not want it.`,
  errPhoneTool: 'The program that talks to an Android phone (adb) is not installed. Ask whoever set up Viber here to look at docs/viber-setup.md.',
  errPhoneMissing: 'No Android phone is connected. Connect it with the USB cable, unlock it, allow USB debugging on its screen, then try again.',
  errPhoneSeveral: 'More than one Android phone is connected. Leave only the one with Viber connected, then try again.',
  errViberSetup: 'Viber is not set up correctly on this computer or on the phone. Ask whoever set it up to look at docs/viber-setup.md.',
  errViberInactive: 'Viber on the phone is not logged in. Open Viber there, confirm the phone number, then try again.',
  viberErrLoggedOut: 'Viber authQuery returned no rows: the app appears to be logged out or deactivated. Re-activate it manually, then run login again.',
  viberErrReset: ({ path }: { path: string }) =>
    `Viber database ${path} is gone: the app was probably logged out, reset, or reinstalled. Re-activate Viber, then run login again.`,
  viberVersionChanged: ({ from, to }: { from: string; to: string }) =>
    `viber: app version changed ${from} -> ${to}; re-validating DB queries`,
  viberDbChanged: ({ path }: { path: string }) => `viber: saved DB ${path} no longer valid; rediscovering`,
  viberReady: ({ device, version, path, registered, synced }: { device: string; version: string | undefined; path: string; registered: number; synced: number }) =>
    `viber: device ${device}, Viber ${version ?? 'unknown version'}, DB ${path}, ${registered} registered / ${synced} synced numbers visible`,
  // #endregion errors
};
