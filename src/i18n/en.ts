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
  menuCheck: 'Check a CSV file',
  menuLogin: 'Log in an app account',
  menuAccounts: 'View logged-in accounts',
  menuReport: 'Rebuild the latest report',
  menuHistory: 'View run history',
  menuGuide: 'Guide / warnings',
  menuSettings: 'Settings',
  menuQuit: 'Quit',
  menuPrompt: 'Choose 0-7 or L, then Enter: ',
  menuInvalid: ({ choice }: { choice: string }) => `Invalid choice: "${choice}". Type a number from 0 to 7, or L, then press Enter.`,
  goodbye: 'Goodbye.',

  // Language chooser.
  languageHeader: 'Choose a language:',
  languagePrompt: ({ max }: { max: number }) => `Language (number 1-${max} or code, Enter to go back): `,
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

  // Asking for the CSV and the report.
  askCsvIntro: 'Drag the CSV file from Finder into this window (or type its path), then press Enter.',
  askCsvPrompt: ({ hint }: { hint: string }) => `CSV file (${hint}): `,
  askCsvHintBack: 'b = back',
  askCsvHintDefault: ({ path }: { path: string }) => `b = back · Enter = ${path}`,
  askReportPrompt: ({ path }: { path: string }) => `Report file (Enter = ${path}; b = back): `,
  reportExists: ({ path }: { path: string }) => `File ${path} already exists and is not an earlier report of this phone list. Overwrite it and lose its contents`,

  // Choosing apps.
  appsLoggedInHeader: 'Logged-in apps:',
  appsChoosePrompt: 'Check which apps? (Enter = all, or numbers separated by commas; b = back): ',
  appSelectionUnknown: ({ token }: { token: string }) =>
    `Did not understand "${token}". Type numbers from the list above (for example 1,2) or press Enter to choose all.`,

  // Command results and configuration.
  commandError: ({ error }: { error: string }) => `Error: ${error}`,
  commandFailed: ({ code }: { code: number }) => `The command did not succeed (code ${code}). You are still in the menu.`,
  configUnreadable: ({ reason }: { reason: string }) => `Cannot read the configuration: ${reason}`,
  configFixHint: ({ file }: { file: string }) => `Open ${file} to fix it, then run phone-app-checker doctor to check the details.`,

  // 1 - check a CSV.
  checkNoAccounts: 'No account is logged in yet, so nothing can be checked.',
  checkLoginNow: 'Log in an account now?',
  checkStarting: ({ apps }: { apps: string }) =>
    `Starting the check with: ${apps}. It can take a long time; press Ctrl+C once to stop and save the report.`,
  reportDone: ({ path }: { path: string }) => `Done. Report: ${path}`,
  checkSummaryHint: 'The summary table for each app is just above. Open the report file with Excel or Numbers.',
  checkInterrupted: ({ path }: { path: string }) =>
    `Stopped midway. Report (incomplete): ${path}. Run again with the same CSV file to continue; the results already collected are kept.`,

  // 2 - login.
  appNotSetUp: 'not set up',
  appLoggedIn: ({ count, names }: { count: number; names: string }) =>
    `logged in: ${count} ${count === 1 ? 'account' : 'accounts'} (${names})`,
  loginAppsHeader: 'Apps:',
  loginAppPrompt: ({ max }: { max: number }) => `Log in to which app? (number 1-${max}, b = back): `,
  loginUnknown: ({ input, max }: { input: string; max: number }) => `Did not understand "${input}". Type a number from 1 to ${max}.`,
  askAccountPrompt: ({ name }: { name: string }) => `Account name (Enter = ${name}, b = back): `,
  accountNameInvalid: 'Use only letters without accents, digits, "-" or "_" (up to 32 characters, starting with a letter or digit).',
  accountExists: ({ account, app }: { account: string; app: string }) =>
    `Account "${account}" of ${app} already exists. Logging in again replaces the old login session.`,
  loginAgainConfirm: 'Log in again anyway?',
  loginDone: ({ app, account }: { app: string; account: string }) => `Logged in ${app} (account ${account}).`,
  loginNextStep: 'Next step: choose 1 ("Check a CSV file") to look up phone numbers with this account.',
  hintTelegram: 'Telegram will ask for: your phone number (+84...), the login code (not shown while you type) and the two-step password if you have one.',
  hintViber: 'Viber needs an Android phone connected by USB cable (see docs/viber-setup.md).',
  hintLine: 'LINE will guide you on the screen (see docs/line-setup.md).',
  hintThreema: 'Threema will ask for: your Gateway ID (starts with *, 8 characters) and its secret (not shown while you type). See docs/threema-setup.md.',
  hintMatrix: 'Matrix will ask for: your homeserver (Enter = matrix.org), your username and your password (not shown while you type). The password is used once and never saved. See docs/matrix-setup.md.',

  // 2 - choosing how to log in.
  loginMethodPrompt: ({ max }: { max: number }) => `Choose 1-${max} (Enter = 1; b = back): `,
  loginMethodInvalid: ({ max }: { max: number }) => `Please type a number from 1 to ${max}.`,
  loginFailed: ({ app, account }: { app: string; account: string }) =>
    `Login of ${app} (account ${account}) did not finish and nothing was saved. You are back in the menu: choose 2 to try again.`,
  whatsappMethodIntro: 'How do you want to link WhatsApp?',
  whatsappMethodCode: 'Link with your phone number: type an 8-character code on your phone (recommended)',
  whatsappMethodQr: 'Scan a QR code with your phone',
  whatsappMethodCodeDetail: 'On the phone: WhatsApp > Settings > Linked devices > Link with phone number',
  whatsappMethodQrDetail: ({ need }: { need: string }) => `Needs a window of at least ${need}`,
  whatsappPhonePrompt: 'Phone number of the WhatsApp account you are linking, with country code (for example +84901234567; b = back): ',
  whatsappPhoneInvalid: 'This does not look like a valid phone number. Include the country code, for example +84901234567.',
  telegramMethodIntro: 'How do you want to log in to Telegram?',
  telegramMethodQr: 'Scan a QR code with the Telegram app on your phone (default)',
  telegramMethodCode: 'Type the login code Telegram sends, using your phone number',
  hintTelegramQr:
    'Telegram will show a QR code: on your phone open Telegram > Settings > Devices > Link Desktop Device, then scan it. A two-step password, if you have one, is asked after scanning (not shown while you type).',

  // 2 - Telegram api_id / api_hash, asked once.
  telegramIntro: 'Telegram needs an api_id and an api_hash (obtained once, free):',
  telegramStep1: '1) Open https://my.telegram.org/apps and sign in with the phone number of the account used for checking.',
  telegramStep2: '2) Create an "application" (any name), then copy the api_id (a number) and the api_hash (32 letters and digits).',
  telegramStep3: 'Type them below. They are saved in the config file, which only you can read.',
  telegramSecretNote: 'The api_hash is a secret: it is not shown while you type or anywhere else; do not send it to anyone or paste it into a chat.',
  telegramApiIdPrompt: 'api_id (digits only; b = back): ',
  telegramApiIdInvalid: 'The api_id is a number made of digits only, for example 1234567.',
  telegramApiHashPrompt: 'api_hash (32 characters 0-9 and a-f, hidden while you type; b = back): ',
  telegramApiHashInvalid: 'The api_hash is exactly 32 characters made of digits 0-9 and letters a-f. Copy it again from my.telegram.org/apps.',
  telegramApiIdLooksLikeHash: 'That looks like the api_hash (the long code). The api_id is the short number shown above it.',
  telegramApiHashLooksLikeId: 'That looks like the api_id (the short number). The api_hash is the long 32-character code shown below it.',
  telegramApiHashLength: ({ count }: { count: number }) =>
    `The api_hash you typed has ${count} characters; it needs exactly 32 (0-9 and a-f). Copy it again, with nothing before or after it.`,
  telegramHashAccepted: ({ count }: { count: number }) => `api_hash accepted (${count} characters, kept hidden).`,
  telegramCredentialsSaved: ({ path }: { path: string }) => `api_id and api_hash saved in ${path} (the api_hash is not shown).`,
  telegramSaveFailed: ({ reason }: { reason: string }) => `Could not save the api_id / api_hash: ${reason}`,

  // 2 - Telegram login in three steps.
  stepLabel: ({ n, m }: { n: number; m: number }) => `Step ${n}/${m}`,
  tgStepKeys: 'Get your free Telegram API keys (one-time)',
  tgStepSave: 'Save the keys',
  tgStepSignIn: 'Scan the QR code (or enter phone + code)',
  tgWhyKeys:
    'Why keys? Telegram requires them from every program that logs in to Telegram. The QR code appears in Step 3, right after the keys are saved.',
  tgKeysFound: 'API keys found: steps 1 and 2 are already done.',
  tgFormFields:
    'In the form: App title and Short name can be anything (for example "Checker" and "checker1"); Platform: Other; leave the other fields empty; then click "Create application".',
  tgOpenPrompt: 'Open https://my.telegram.org/apps in your browser now?',
  tgOpened: 'Opened in your browser. Come back to this window when you have both values.',
  tgOpenFailed: 'Could not open the browser. Open the address above by hand.',
  tgBackHint: 'Type b at any question here to go back.',
  telegramLinked: ({ who }: { who: string }) => `Telegram account linked: ${who}.`,
  loginStepAccount: 'Name this account',
  loginStepLink: 'Link the account',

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
  telegramContactsRetry: ({ count, numbers, reason }: { count: number; numbers: string; reason: string }) =>
    `could not delete ${count} imported contact(s) (${numbers}): ${reason}. This will be tried again.`,
  telegramContactsLeft: ({ count, numbers, reason }: { count: number; numbers: string; reason: string }) =>
    `could not delete ${count} imported contact(s) (${numbers}): ${reason}. Open Telegram on this account and delete the contacts named "chk" plus a number.`,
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
  lineEmailPrompt: 'E-mail of the LINE account (b = back): ',
  linePasswordPrompt: 'LINE password (not shown while you type; b = back): ',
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
  spinConnecting: 'Connecting to Telegram...',
  spinWaitingScan: 'Waiting for you to scan the code...',

  // Rich terminal screens: hints, empty states, final box.
  keyHintNavigate: '↑↓ move',
  keyHintSelect: 'Enter select',
  keyHintBack: 'Esc or b back',
  keyHintQuit: 'q quit',
  keyHintRowKey: 'or press the key in front of a row',
  keyHintTick: 'Space ticks',
  keyHintDone: 'Enter done',
  keyHintLogInAgain: 'log in again',
  keyHintAddAccount: 'add an account',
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
  bannerAccounts: 'Accounts ready:',
  emptyAccounts: 'No account is logged in yet. Choose "Log in an app account" first, then come back here.',
  loginPickApp: 'Log in to which app?',
  reportSavedTo: ({ path }: { path: string }) => `Report saved to ${path}`,
  finalNextOpen: 'Next: open the file with Excel or Numbers (double-click it).',
  finalNextFinder: ({ command }: { command: string }) => `To show it in Finder, type: ${command}`,
  finalIncomplete: ({ count }: { count: number }) =>
    `INCOMPLETE: the report is NOT final. Lookups without a fresh answer: ${count}.`,
  finalIncompleteNext: 'Run the same check again with the same file to continue; finished numbers are not repeated.',

  // Shown while a login runs (QR codes, pairing codes, prompts).
  qrPlainNote: 'Plain-text QR code (no colours). If it will not scan, use a light terminal theme or a normal colour terminal (without NO_COLOR).',
  qrTooBig: ({ needColumns, needRows, haveColumns, haveRows }: { needColumns: number; needRows: number; haveColumns: number; haveRows: number }) =>
    `The QR code does not fit in this window (it needs at least ${needColumns} columns x ${needRows} rows; this window is ${haveColumns} x ${haveRows}). Enlarge the window, or press Cmd+minus to make the text smaller: the code is drawn again as soon as it fits.`,
  qrRefreshed: ({ count }: { count: number }) =>
    `New QR code (#${count}). The previous code no longer works. This one lasts about 20 seconds, then the next one replaces it automatically.`,
  qrFirst: 'This code lasts about 60 seconds, then a new code replaces it automatically.',
  qrRescan: 'WhatsApp asked for a fresh code after your scan (the phone may show an error once). Scan this new code.',
  whatsappQrReconnecting: ({ attempt, max }: { attempt: number; max: number }) =>
    `The connection to WhatsApp dropped before the code was scanned. Trying again (${attempt}/${max}).`,
  whatsappQrFailedHint:
    'QR code not working? Use the pairing code instead: choose 2 in the menu, then WhatsApp, then option 1 (or run: login whatsapp --method code --phone +84...).',
  whatsappQrTitle: 'Scan this QR code with the phone that owns the WhatsApp account.',
  whatsappQrSteps: 'On the phone: WhatsApp > Settings > Linked devices > Link a device, then point the camera at the code.',
  whatsappPairingCode: ({ code }: { code: string }) => `Pairing code: ${code}`,
  whatsappPairingSteps:
    'On the phone: WhatsApp > Settings > Linked devices > Link a device > Link with phone number instead, then type this code.',
  zaloQrTitle: 'Scan this QR code with the Zalo app on your phone.',
  zaloQrSteps: 'In Zalo tap the QR scanner icon next to the search bar, scan the code, then confirm the login on the phone.',
  zaloQrFile: ({ path }: { path: string }) => `This window cannot show the code; scan this picture instead: ${path}`,
  zaloQrOpened: 'The QR picture was opened on this Mac.',
  zaloQrScanned: 'QR code scanned. Confirm the login on your phone.',
  zaloQrExpired: ({ attempt, max }: { attempt: number; max: number }) => `The QR code expired. Making a new one (${attempt}/${max}).`,
  zaloQrGaveUp: 'The QR code expired too many times. Run the login again.',
  zaloQrDeclined: 'Zalo login was declined on the phone.',
  threemaIdPrompt: 'Threema Gateway ID (8 characters, starts with *, for example *ABCDEFG; b = back): ',
  threemaSecretPrompt: 'Threema Gateway API secret (not shown while you type; b = back): ',
  threemaIdInvalid: 'A Gateway ID is "*" followed by 7 capital letters or digits, for example *ABCDEFG. Try again.',
  matrixHomeserverPrompt: ({ url }: { url: string }) => `Matrix homeserver address (Enter = ${url}; b = back): `,
  matrixHomeserverInvalid: 'Type an address that starts with https://, for example https://matrix.org. Try again.',
  matrixUserPrompt: 'Matrix username (for example alice, or @alice:matrix.org; b = back): ',
  matrixPasswordPrompt: 'Matrix password (not shown while you type; used once, never saved; b = back): ',
  matrixTermsIntro: ({ server }: { server: string }) => `The identity server ${server} asks you to accept its terms before it answers lookups. Read them here:`,
  matrixTermsPrompt: 'Do you accept these terms? (y/n; b = back): ',
  matrixTermsDeclined: 'The terms were not accepted; nothing was saved.',
  telegramPhonePrompt: 'Telegram phone number (international format, for example +84901234567; b = back): ',
  telegramCodePrompt: 'Login code sent by Telegram (not shown while you type; b = back): ',
  telegramPasswordPrompt: 'Two-step verification password (not shown while you type; b = back): ',
  telegramInvalidCode: 'Invalid code, try again.',
  telegramInvalidPassword: 'Invalid password, try again.',
  telegramQrTitle: 'Scan this QR code with the Telegram app on your phone.',
  telegramQrSteps: 'On the phone: Telegram > Settings > Devices > Link Desktop Device, then scan the code. It is renewed about every 30 seconds.',
  telegramQrTimeout: 'Nobody scanned the QR code in time. Run the login again.',
  lineQrTitle: 'Scan this QR code with the LINE app on the phone that owns the account.',
  lineQrUrl: ({ url }: { url: string }) => `(or open: ${url})`,
  linePin: ({ pin }: { pin: string }) => `Enter PIN ${pin} on the phone to confirm the login.`,

  // 4 - rebuild the report.
  reportIntro: 'Rebuilds the report from the saved results (no new checks are made).',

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

  // First-run welcome (shown once, when nothing is logged in and no check has run).
  welcomeTitle: 'WELCOME',
  welcomeBody: 'Welcome to Phone App Checker. No accounts are logged in yet; a check needs at least one.',
  welcomeLogin: 'Press 2 to log in an app account.',
  welcomeGuide: 'Press 6 to read the guide and warnings first.',


  // 5 - run history.
  historyTitle: 'RUN HISTORY',
  historyRow: ({ when, csv, appCount, rows, report }: { when: string; csv: string; appCount: number; rows: number; report: string }) =>
    `${when} · ${csv} · ${appCount} ${appCount === 1 ? 'app' : 'apps'} · ${rows} ${rows === 1 ? 'row' : 'rows'} · ${report}`,
  historyPrompt: ({ max }: { max: number }) => `Run to open (1-${max}, Enter = back): `,
  historyReportMissing: 'The report file is missing or unreadable.',
  historyLogMissing: 'No log of this run is left.',
  historyEmpty: 'No check has run yet. History lists the last 20 runs.',
  // 6 - guide and warnings.
  guideTitle: 'GUIDE AND WARNINGS',
  guideConsent: '- Only check numbers of people who agreed to be contacted. The tool does not verify consent for you.',
  guideNotFound: '- "not_found" does not necessarily mean there is no account: the user may hide their phone number from search (privacy).',
  guideLine: '- LINE is only meaningful for HK / JP / KR / TW / TH numbers; for other countries it gives almost no information.',
  guideZalo: '- Zalo only checks Vietnamese numbers (+84).',
  guideBan: '- Use the company\'s own disposable SIM / accounts: accounts can be restricted or banned.',
  guideEvidence: '- A result is only an observation at the time of checking, not evidence.',
  guideDetails: '- Details: README.md and docs/install-macos.md.',

  // v0.2.0: recent files, CSV preview, checklist, QR gate, accounts actions, guide pages.
  accountsWord: ({ count }: { count: number }) => (count === 1 ? '1 account' : `${count} accounts`),
  accountsNone: 'none',
  pickCsvTitle: 'Choose the phone list (CSV)',
  pickCsvDrag: 'Drag a CSV file from Finder into this window, or pick one you used before.',
  pickCsvType: 'Type or paste a path',
  pickCsvRecentHint: 'a number from the list, or b = back',
  recentClear: 'clear the list and stop remembering files',
  recentConfirm: 'Clear the recent files and stop remembering them?',
  recentCleared: 'Recent files cleared; remembering is now off.',
  recentMissing: 'missing',
  recentWhenJustNow: 'just now',
  recentWhenMinutes: ({ count }: { count: number }) => `${count} min ago`,
  recentWhenHours: ({ count }: { count: number }) => `${count} h ago`,
  recentWhenYesterday: 'yesterday',
  previewTitle: ({ name, column }: { name: string; column: string }) => `${name} · phone column "${column}"`,
  previewCounts: ({ rows, usable, unusable }: { rows: number; usable: number; unusable: number }) =>
    `${rows} rows · ${usable} usable numbers · ${unusable} unusable`,
  previewUnusable: ({ examples }: { examples: string }) => `Unusable, for example: ${examples} (kept in the report)`,
  previewCountries: ({ list }: { list: string }) => `Countries: ${list}`,
  previewPrompt: 'Use this file? (Enter = continue, b = pick another): ',
  appsTitle: 'Which apps?',
  appsPickNone: 'Tick at least one app with the space bar.',
  accountsTitle: 'Accounts',
  pressEnterForMenu: 'Press Enter for the menu.',
  guidePage: ({ n, m }: { n: number; m: number }) => `Guide and warnings · page ${n} of ${m}`,
  guideNext: 'Enter = next page · b back',
  qrGateTooSmall: ({ cols, rows, needCols, needRows }: { cols: number; rows: number; needCols: number; needRows: number }) =>
    `This window is ${cols} x ${rows}; the code needs ${needCols} x ${needRows}.`,
  qrGateEnlarge: 'Enlarge the window (drag a corner), or press Cmd+minus once to shrink the text.',
  qrGateAltWhatsapp: 'use the pairing code instead',
  qrGateAltTelegram: 'use the phone-number code instead',
  qrGatePrompt: ({ alt }: { alt: string }) =>
    `Enlarge the window, then press Enter to try again${alt === '' ? '' : `, or type c to ${alt}`} (b = back): `,
  tgLoginTitle: 'Log in to Telegram',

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
  dashHintStop: 'Ctrl+C stops and saves the report (run again to continue)',
  dashHintPower: 'keep the computer on and plugged in',
  dashStopping: 'Stopping: waiting for the current batch to finish',
  dashDetailsFile: ({ path }: { path: string }) => `Log: ${path}`,
  notifyAccountDisabled: ({ app }: { app: string }) => `An account of ${app} can no longer be used. The other accounts and apps go on; see the Accounts screen.`,
  notifyComplete: ({ done, total }: { done: number; total: number }) => `Check finished: ${done} of ${total} checks done.`,
  notifyDailyCap: ({ done, total }: { done: number; total: number }) => `Today's limit is reached: ${done} of ${total} checks done. Run it again tomorrow.`,
  notifyStopped: ({ done, total }: { done: number; total: number }) => `Check stopped: ${done} of ${total} checks done. Run it again to continue.`,
  notifyIncomplete: ({ done, total }: { done: number; total: number }) => `Check ended early: ${done} of ${total} checks done. The report says what is missing.`,
  progressPercent: ({ percent, done, total }: { percent: number; done: number; total: number }) =>
    `progress ${percent}% ${done}/${total}`,
  progressRestingUntil: ({ clock }: { clock: string }) => `resting until ${clock}`,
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
  cliNoAccounts: 'No accounts yet. Log in first (menu item 2, or run: phone-app-checker login <app> --account <name>).',
  cliNoResetState: ({ app, account }: { app: string; account: string }) =>
    `No recorded state for ${app} account "${account}"; nothing to reset.`,
  cliResetDone: ({ app, account }: { app: string; account: string }) =>
    `Cleared cooldown and disabled flag for ${app} account "${account}".`,
  revealPrompt: 'o = show in Finder · Enter = menu',
  revealDone: 'The report is shown in Finder.',
  revealFailed: 'Could not open Finder; the path is above.',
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
  schBatchTimeout: ({ account, count }: { account: string; count: number }) =>
    `${account}: a batch of ${count} ${count === 1 ? 'number' : 'numbers'} did not return in time; its numbers stay unknown and count against today's cap`,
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
  homeRestingCount: ({ count }: { count: number }) => `${count} resting`,
  homeDisabledCount: ({ count }: { count: number }) => `${count} disabled`,
  homeConfigProblem: ({ reason }: { reason: string }) => `The configuration file cannot be used, so checks and logins will not work: ${reason}`,
  previewColumns: ({ list }: { list: string }) => `Columns: ${list} (type a number to use another one)`,
  previewPromptNone: 'No usable phone number in this column. Type the number of another column, or b = pick another file: ',
  appsOff: 'turned off in the config',
  appsChoosePromptOn: ({ apps }: { apps: string }) => `Check which apps? (Enter = ${apps}, or numbers separated by commas; b = back): `,
  appsChooseNumbers: 'Check which apps? (numbers separated by commas; b = back): ',
  reportPickAnother: 'Nothing was changed. Choose another name for the report.',
  reportFolderMissing: ({ path }: { path: string }) => `The folder ${path} does not exist. Create it`,
  reportFolderFailed: ({ path }: { path: string }) => `The folder ${path} could not be created. Choose another place for the report.`,
  reportFolderReadOnly: ({ path }: { path: string }) => `The folder ${path} does not allow new files. Choose another place for the report.`,
  reportIsInput: 'The report cannot replace the phone list itself. Choose another name.',
  reportInDataFolder: 'The report cannot go in the data folder of this program. Choose another place.',
  reportPathUnusable: ({ path }: { path: string }) => `This cannot be used as a report file: ${path}`,
  historyReportChanged: 'The report file has changed since this run. The table above is the result of the run itself.',
  historyFromFile: 'This run was recorded by an older version, so the table shows what its report file contains now.',
  cliAccountNoSession: 'no session: log in again',
  cliKeptApps: ({ apps }: { apps: string }) => `Not checked this time, but their saved answers stay in the report: ${apps}`,
  cliReportMoved: ({ path, moved }: { path: string; moved: string }) =>
    `${path} was changed while the check was running, so it was left alone. The report is in ${moved}`,
  cliReportNotWritten: ({ reason }: { reason: string }) =>
    `The report could not be written: ${reason}. The answers are saved: run the same check again, or rebuild the report.`,
  finalResumeAt: ({ time }: { time: string }) => `More numbers can be checked from ${time}.`,
  resetRestingWhy: ({ app, account, time, left }: { app: string; account: string; time: string; left: string }) =>
    `${app} account "${account}" is resting until ${time} (${left} left): the app asked it to slow down, or its last lookups failed. Ending the rest early can get the account banned.`,
  resetDisabledWhy: ({ app, account, reason }: { app: string; account: string; reason: string }) =>
    `${app} account "${account}" is disabled: ${reason}. Clearing the flag here does not unlock it: check the app on the phone, then log in again.`,
  resetLoginInstead: 'Log in again now?',
  resetConfirm: 'Use this account again right away anyway?',
  previewOtherPhones: ({ list }: { list: string }) =>
    `This file has other phone columns: ${list}. Make sure this is the column of the people who agreed; type a number to switch.`,
  cliOtherPhones: ({ list }: { list: string }) =>
    `this file has other phone columns: ${list}; make sure this is the right one, or switch with --column <number>`,
  reportDiffers: ({ path }: { path: string }) =>
    `File ${path} is a report with other numbers, or made from another file or phone column. Overwrite it`,
  csvSomeoneElse: ({ name }: { name: string }) =>
    `The column "${name}" looks like somebody else's number, not the customer's. Continue only if these people agreed to be checked.`,
  previewUndecided: ({ list }: { list: string }) =>
    `Cannot tell which column holds the numbers of the people to check: ${list}. One is titled as somebody else's number, another holds phone numbers too.`,
  previewPromptPick: 'Type the number of the column to check, or b = pick another file: ',

  // #region home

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
  jobColumnMoved: ({ title }: { title: string }) =>
    `The column "${title}" is no longer where it was when this check started. Start a new check and choose the column again; saved answers are used again.`,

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

  // #endregion closing

  // #region accounts
  acctRemoveAsk: ({ app, account }: { app: string; account: string }) =>
    `Remove the ${app} account "${account}" from this computer? To use it again you will have to log in again.`,
  acctRemoveNone: ({ app, account }: { app: string; account: string }) => `There is no ${app} account "${account}" on this computer.`,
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
  settingsColUse: 'use',
  settingsColLimit: 'daily limit',
  settingsColStandard: 'recommended',
  settingsColAccounts: 'accounts',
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
  privFilesClean: ({ count }: { count: number }) => `Other lists and reports the program knows of, without this number: ${count}.`,
  privElsewhere: 'Not erased: copies made elsewhere (backups, cloud folders, email) and what the messaging apps received when the number was looked up.',
  privLookedUpAgain: 'If the number is still in the next list you check, it will be looked up again.',
  privNothingOlder: ({ days }: { days: number }) => `Nothing stored is older than ${days} ${days === 1 ? 'day' : 'days'}.`,
  privFoundOlder: ({ days }: { days: number }) => `Older than ${days} ${days === 1 ? 'day' : 'days'}, with the copies kept by upgrades:`,
  privPurgeAsk: 'Delete all of this for good?',
  privNotDeleted: ({ path }: { path: string }) => `Could not be deleted, delete it yourself: ${path}`,
  privForgottenFiles: 'The lists and reports of those runs are your own files, so they are still there:',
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
  errColumnNone: ({ list }: { list: string }) => `No column with phone numbers was found. Write "phone" as the title of the right one. The columns are: ${list}.`,

  errDiskFull: 'The disk is full. Free some space, then try again.',
  errNoAccess: ({ path }: { path: string }) => `This computer does not let the program use ${path}. Check that you may open and change it, then try again.`,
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
  // #endregion errors
};
