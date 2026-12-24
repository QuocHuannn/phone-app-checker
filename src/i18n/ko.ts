import type { Catalog } from './index.ts';

/** 한국어: first draft, needs review by a native speaker. */
export const ko = {
  menuCheck: 'CSV 파일 확인',
  menuLogin: '앱 계정 로그인',
  menuAccounts: '로그인된 계정 보기',
  menuReport: '최근 보고서 다시 만들기',
  menuHistory: '검사 기록 보기',
  menuGuide: '안내 / 주의사항',
  menuSettings: '설정',
  menuQuit: '종료',
  menuPrompt: '0-7 또는 L을 선택하고 Enter를 누르세요: ',
  menuInvalid: ({ choice }) => `잘못된 선택입니다: "${choice}". 0부터 7까지의 숫자 또는 L을 입력하고 Enter를 누르세요.`,
  goodbye: '안녕히 가세요.',

  languageHeader: '언어를 선택하세요:',
  languagePrompt: ({ max }) => `언어 (번호 1-${max} 또는 코드, Enter = 돌아가기): `,
  languageUnknown: ({ input }) => `"${input}"을(를) 이해하지 못했습니다. 목록의 번호 또는 en, vi 같은 코드를 입력하세요.`,
  languageChanged: ({ language }) => `언어: ${language}.`,
  languageSaveFailed: '언어 선택을 저장하지 못했습니다. 이번 실행에만 적용됩니다.',

  fileNotFound: ({ path }) => `파일을 찾을 수 없습니다: ${path}`,
  notAFile: ({ path }) => `파일이 아닙니다: ${path}`,
  fileEmpty: ({ path }) => `파일이 비어 있습니다: ${path}`,
  fileNoPermission: ({ path }) => `파일을 읽을 수 없습니다 (권한 없음): ${path}`,
  confirmHintYes: 'Y/n; y = 예, n = 아니요',
  confirmHintNo: 'y/N; y = 예, n = 아니요',
  confirmRetry: 'y (예) 또는 n (아니요)를 입력하세요.',
  answerYes: 'y, yes, 예, 네',
  answerNo: 'n, no, 아니오, 아니요',

  askCsvIntro: 'Finder에서 CSV 파일을 이 창으로 끌어다 놓거나 경로를 입력한 다음 Enter를 누르세요.',
  askCsvPrompt: ({ hint }) => `CSV 파일 (${hint}): `,
  askCsvHintBack: 'b = 돌아가기',
  askCsvHintDefault: ({ path }) => `b = 돌아가기 · Enter = ${path}`,
  askReportPrompt: ({ path }) => `보고서 파일 (Enter = ${path}; b = 돌아가기): `,
  reportExists: ({ path }) => `${path} 파일이 이미 있으며 이 목록의 이전 보고서가 아닙니다. 기존 내용을 버리고 덮어쓸까요`,

  appsLoggedInHeader: '로그인된 앱:',
  appsChoosePrompt: '어떤 앱으로 확인할까요? (Enter = 전체, 또는 쉼표로 구분한 번호; b = 돌아가기): ',
  appSelectionUnknown: ({ token }) => `"${token}"을(를) 이해하지 못했습니다. 위 목록의 번호(예: 1,2)를 입력하거나 Enter를 눌러 모두 선택하세요.`,

  commandError: ({ error }) => `오류: ${error}`,
  commandFailed: ({ code }) => `명령이 실패했습니다 (코드 ${code}). 메뉴에 그대로 있습니다.`,
  configUnreadable: ({ reason }) => `설정을 읽을 수 없습니다: ${reason}`,
  configFixHint: ({ file }) => `${file} 파일을 열어 수정한 다음 phone-app-checker doctor를 실행해 자세한 내용을 확인하세요.`,

  checkNoAccounts: '로그인된 계정이 아직 없어서 확인할 수 없습니다.',
  checkLoginNow: '지금 계정 하나에 로그인할까요?',
  checkStarting: ({ apps }) => `다음 앱으로 확인을 시작합니다: ${apps}. 오래 걸릴 수 있습니다. Ctrl+C를 한 번 누르면 중단하고 보고서를 저장합니다.`,
  reportDone: ({ path }) => `완료. 보고서: ${path}`,
  checkSummaryHint: '앱별 요약 표는 바로 위에 있습니다. 보고서 파일은 Excel 또는 Numbers로 여세요.',
  checkInterrupted: ({ path }) =>
    `도중에 중단했습니다. 보고서(미완성): ${path}. 같은 CSV 파일로 다시 실행하면 이어서 진행하며, 이미 얻은 결과는 유지됩니다.`,

  appNotSetUp: '설정 안 됨',
  appLoggedIn: ({ count, names }) => `로그인됨: 계정 ${count}개 (${names})`,
  loginAppsHeader: '앱:',
  loginAppPrompt: ({ max }) => `어떤 앱에 로그인할까요? (번호 1-${max}, b = 돌아가기): `,
  loginUnknown: ({ input, max }) => `"${input}"을(를) 이해하지 못했습니다. 1부터 ${max}까지의 숫자를 입력하세요.`,
  askAccountPrompt: ({ name }) => `계정 이름 (Enter = ${name}, b = 돌아가기): `,
  accountNameInvalid: '악센트 없는 영문자, 숫자, "-" 또는 "_"만 사용하세요 (최대 32자, 영문자 또는 숫자로 시작).',
  accountExists: ({ account, app }) => `${app}의 "${account}" 계정이 이미 있습니다. 다시 로그인하면 기존 로그인 세션이 교체됩니다.`,
  loginAgainConfirm: '그래도 다시 로그인할까요?',
  loginDone: ({ app, account }) => `${app}에 로그인했습니다 (계정 ${account}).`,
  loginNextStep: '다음 단계: 1번("CSV 파일 확인")을 선택해 이 계정으로 전화번호를 조회하세요.',
  hintTelegram: 'Telegram이 전화번호(+84...), 로그인 코드(입력할 때 표시되지 않음), 그리고 있다면 2단계 인증 비밀번호를 물어봅니다.',
  hintViber: 'Viber는 USB 케이블로 연결된 Android 휴대폰이 필요합니다 (docs/viber-setup.md 참고).',
  hintLine: 'LINE은 화면에서 안내합니다 (docs/line-setup.md 참고).',
  hintThreema: 'Threema가 Gateway ID(*로 시작, 8자)와 그 비밀 키(입력할 때 표시되지 않음)를 물어봅니다 (docs/threema-setup.md 참고).',
  hintMatrix: 'Matrix가 홈서버(Enter = matrix.org), 사용자 이름, 비밀번호(입력할 때 표시되지 않음)를 물어봅니다. 비밀번호는 한 번만 사용하며 저장되지 않습니다 (docs/matrix-setup.md 참고).',

  loginMethodPrompt: ({ max }) => `1-${max} 중에서 선택하세요 (Enter = 1; b = 돌아가기): `,
  loginMethodInvalid: ({ max }) => `1부터 ${max}까지의 숫자를 입력하세요.`,
  loginFailed: ({ app, account }) => `${app} (계정 ${account}) 로그인이 끝나지 않았고 아무것도 저장되지 않았습니다. 메뉴로 돌아왔습니다: 2를 선택해 다시 시도하세요.`,
  whatsappMethodIntro: 'WhatsApp을 어떻게 연결할까요?',
  whatsappMethodCode: '전화번호로 연결: 휴대폰에서 8자리 코드 입력 (권장)',
  whatsappMethodQr: '휴대폰으로 QR 코드 스캔',
  whatsappMethodCodeDetail: '휴대폰에서: WhatsApp > 설정 > 연결된 기기 > 전화번호로 연결',
  whatsappMethodQrDetail: ({ need }) => `최소 ${need} 크기의 창이 필요합니다`,
  whatsappPhonePrompt: '연결할 WhatsApp 계정의 전화번호를 국가 번호와 함께 입력하세요 (예: +84901234567, b = 돌아가기): ',
  whatsappPhoneInvalid: '올바른 전화번호가 아닙니다. 국가 번호를 포함하세요 (예: +84901234567).',
  telegramMethodIntro: 'Telegram에 어떻게 로그인할까요?',
  telegramMethodQr: '휴대폰의 Telegram 앱으로 QR 코드 스캔 (기본)',
  telegramMethodCode: '전화번호를 사용해 Telegram이 보내는 로그인 코드 입력',
  hintTelegramQr:
    'Telegram이 QR 코드를 표시합니다. 휴대폰에서 Telegram > 설정 > 기기 > 데스크톱 기기 연결을 열고 스캔하세요. 2단계 인증 비밀번호가 있다면 스캔 후에 물어봅니다 (입력할 때 표시되지 않음).',

  telegramIntro: 'Telegram에는 api_id와 api_hash가 필요합니다 (한 번만 무료로 발급):',
  telegramStep1: '1) https://my.telegram.org/apps 를 열고 확인에 사용할 계정의 전화번호로 로그인하세요.',
  telegramStep2: '2) "application"을 만들고(이름은 아무거나) api_id(숫자)와 api_hash(영문자와 숫자 32자)를 복사하세요.',
  telegramStep3: '아래에 입력하세요. 본인만 읽을 수 있는 설정 파일에 저장됩니다.',
  telegramSecretNote: 'api_hash는 비밀입니다. 입력할 때나 다른 어디에도 표시되지 않습니다. 다른 사람에게 보내거나 채팅에 붙여 넣지 마세요.',
  telegramApiIdPrompt: 'api_id (숫자만; b = 돌아가기): ',
  telegramApiIdInvalid: 'api_id는 숫자로만 이루어진 번호입니다 (예: 1234567).',
  telegramApiHashPrompt: 'api_hash (0-9와 a-f로 된 32자, 입력할 때 표시되지 않음; b = 돌아가기): ',
  telegramApiHashInvalid: 'api_hash는 숫자 0-9와 영문자 a-f로 된 정확히 32자입니다. my.telegram.org/apps 에서 다시 복사하세요.',
  telegramApiIdLooksLikeHash: 'api_hash(긴 코드)처럼 보입니다. api_id는 그 위에 표시된 짧은 숫자입니다.',
  telegramApiHashLooksLikeId: 'api_id(짧은 숫자)처럼 보입니다. api_hash는 그 아래에 표시된 긴 32자 코드입니다.',
  telegramApiHashLength: ({ count }) => `입력한 api_hash는 ${count}자입니다. 정확히 32자(0-9, a-f)여야 합니다. 앞뒤에 아무것도 없이 다시 복사하세요.`,
  telegramHashAccepted: ({ count }) => `api_hash를 확인했습니다 (${count}자, 화면에 표시하지 않음).`,
  telegramCredentialsSaved: ({ path }) => `api_id와 api_hash를 ${path} 에 저장했습니다 (api_hash는 표시되지 않습니다).`,
  telegramSaveFailed: ({ reason }) => `api_id / api_hash를 저장하지 못했습니다: ${reason}`,
  stepLabel: ({ n, m }) => `단계 ${n}/${m}`,
  tgStepKeys: '무료 Telegram API 키 받기 (한 번만)',
  tgStepSave: '키 저장',
  tgStepSignIn: 'QR 코드 스캔 (또는 전화번호 + 코드 입력)',
  tgWhyKeys: '왜 키가 필요한가요? Telegram은 Telegram에 로그인하는 모든 프로그램에 이 키를 요구합니다. QR 코드는 키를 저장한 직후 3단계에서 나타납니다.',
  tgKeysFound: 'API 키를 찾았습니다: 1단계와 2단계는 이미 완료되었습니다.',
  tgFormFields: '양식에서: App title과 Short name은 아무 이름이나 괜찮습니다 (예: "Checker", "checker1"). Platform: Other를 선택하고, 나머지 칸은 비워 둔 다음 "Create application"을 클릭하세요.',
  tgOpenPrompt: '지금 브라우저에서 https://my.telegram.org/apps 를 열까요?',
  tgOpened: '브라우저에서 열었습니다. 두 값을 모두 준비하면 이 창으로 돌아오세요.',
  tgOpenFailed: '브라우저를 열 수 없습니다. 위 주소를 직접 여세요.',
  tgBackHint: '여기의 질문에서 언제든 b를 입력하면 이전으로 돌아갑니다.',
  telegramLinked: ({ who }) => `Telegram 계정 연결됨: ${who}.`,
  loginStepAccount: '이 계정의 이름 정하기',
  loginStepLink: '계정 연결하기',
  telegramErrFlood: ({ wait }) => `Telegram이 시도 횟수가 너무 많다며 ${wait} 기다린 후 다시 시도하라고 요청합니다. 계정에는 문제가 없습니다; 나중에 다시 시도하세요.`,
  telegramErrMigrate: 'Telegram이 이 번호를 다른 서버로 옮기고 있습니다 (PHONE_MIGRATE). 로그인을 다시 실행하세요. 보통 두 번째에는 잘 됩니다.',
  telegramErrPasswordNeeded: '이 계정에는 2단계 인증 비밀번호가 설정되어 있습니다 (SESSION_PASSWORD_NEEDED). 로그인을 다시 실행하고 물어보면 그 비밀번호를 입력하세요. 화면에 표시되지 않습니다.',
  telegramErrPhoneInvalid: 'Telegram이 이 전화번호를 받지 않습니다. 국제 형식으로 입력하세요 (예: +84901234567).',
  telegramErrCodeInvalid: '로그인 코드가 틀렸습니다. Telegram의 최신 메시지를 확인하고 다시 시도하세요.',
  telegramErrCodeExpired: '로그인 코드가 만료되었습니다. 로그인을 다시 실행해 새 코드를 받으세요.',
  telegramErrPasswordInvalid: '2단계 인증 비밀번호가 틀렸습니다. 로그인을 다시 실행하고 다시 입력하세요.',
  telegramErrApiId: 'Telegram이 api_id / api_hash를 거부했습니다 (API_ID_INVALID). https://my.telegram.org/apps 에서 두 값을 다시 복사한 다음, docs/telegram-setup.md를 보고 저장된 값을 교체하세요.',
  telegramErrBanned: 'Telegram이 이 전화번호로 로그인하지 못하게 합니다 (금지되었거나 Telegram에 의해 차단됨).',
  telegramErrTooMany: '시도 횟수가 너무 많아 Telegram이 이 번호의 로그인 시도를 당분간 차단했습니다. 몇 시간 뒤에 다시 시도하세요.',
  telegramErrGeneric: ({ code }) => `Telegram이 요청을 거부했습니다 (${code}). 몇 분 후 다시 시도하세요. 계속 발생하면 docs/telegram-setup.md를 보세요.`,
  telegramErrTimeout: ({ seconds }) => `Telegram이 ${seconds}초 안에 응답하지 않았습니다. 인터넷 연결을 확인하고 (일부 네트워크는 Telegram을 차단합니다) 다시 시도하세요.`,
  telegramErrDropped: '조회 중에 Telegram 연결이 끊어졌습니다. 보통 일시적인 문제이며, 이 묶음의 번호는 아직 확인되지 않은 상태로 남습니다.',
  telegramErrSession: ({ account, code }) => `Telegram이 이 로그인을 종료했습니다 (${code}). 다시 로그인하세요: login telegram --account ${account}`,
  telegramErrLimited: ({ code }) => `너무 많은 사람을 조회하여 Telegram이 이 계정을 제한했습니다 (${code}). 며칠 동안 쉬게 하거나 다른 계정을 사용하세요`,
  telegramErrThrottled: ({ reason }) => `Telegram이 현재 이 계정의 조회를 제한하고 있습니다 (${reason}).`,
  telegramContactsRetry: ({ count, numbers, reason }) => `임시 연락처 ${count}개를 삭제하지 못했습니다 (${numbers}): ${reason}. 다시 시도합니다.`,
  telegramContactsLeft: ({ count, numbers, reason }) =>
    `임시 연락처 ${count}개를 삭제하지 못했습니다 (${numbers}): ${reason}. 이 계정의 Telegram을 열고 이름이 "chk"와 숫자로 된 연락처를 삭제하세요.`,
  whatsappErrLoggedOut: ({ account }) =>
    `WhatsApp이 이 연결된 기기를 로그아웃시켰습니다. 휴대폰에서 기기가 제거되었거나 계정이 차단되었습니다. 휴대폰의 WhatsApp을 확인한 다음 다시 로그인하세요: login whatsapp --account ${account}`,
  whatsappErrForbidden: 'WhatsApp이 연결을 거부했습니다 (403): 계정이 차단되었거나 제한되었습니다. 다시 사용하기 전에 휴대폰의 WhatsApp을 확인하세요',
  whatsappErrReplaced: ({ account }) => `다른 프로그램이 이 WhatsApp 로그인을 가져갔습니다 (440). 그 프로그램을 닫은 다음 다시 로그인하세요: login whatsapp --account ${account}`,
  whatsappErrThrottled: 'WhatsApp이 현재 이 계정의 조회를 제한하고 있습니다 (rate-overlimit).',
  whatsappErrNoAnswers: ({ count }) =>
    `WhatsApp이 이번 묶음의 번호 ${count}개 모두에 대해 빈 응답을 보냈습니다. 보통 계정이 제한되고 있다는 뜻이므로 계정을 쉬게 합니다. 이 번호들은 아직 확인되지 않았습니다.`,
  whatsappErrConnect: 'WhatsApp 연결 시간이 초과되었습니다. 보통 일시적인 문제입니다. 인터넷 연결을 확인하세요.',
  whatsappErrSession: ({ account, code }) => `저장된 WhatsApp 로그인이 더 이상 작동하지 않습니다 (${code}). 다시 로그인하세요: login whatsapp --account ${account}`,
  whatsappErrServer: ({ code }) => `WhatsApp 서버에 오류가 발생했습니다 (${code}). 보통 일시적인 문제이며 저장된 로그인은 문제없습니다.`,
  whatsappErrGeneric: ({ reason }) => `WhatsApp 연결에 실패했습니다 (${reason}). 인터넷 연결을 확인하고 다시 시도하세요. 계속 발생하면 docs/whatsapp-setup.md를 보세요.`,
  whatsappErrNotLinked: ({ account }) => `WhatsApp에 로그인되어 있지 않습니다. 이 기기는 계정에 연결되어 있지 않습니다. 로그인하세요: login whatsapp --account ${account}`,
  whatsappErrPasskey:
    'WhatsApp이 기기를 연결하기 전에 이 계정에 패스키를 요구하지만, 이 도구는 패스키를 지원하지 않습니다. 다시 시도해도 소용없으니 다른 전용 WhatsApp 계정을 사용하세요.',
  whatsappErrLoginTimeout:
    '기기가 연결되기 전에 WhatsApp 로그인 시간이 초과되었습니다. 휴대폰을 준비하고 로그인을 다시 실행하세요: WhatsApp > 설정 > 연결된 기기 > 기기 연결을 열고 바로 코드를 스캔하세요 (또는 페어링 코드를 입력하세요).',
  whatsappErrLoginRejected:
    'WhatsApp이 로그인을 거부했습니다 (401). 페어링 코드를 사용한다면 전화번호 (--phone 또는 설정 파일의 "pairingPhone")가 연결하려는 휴대폰의 번호인지 확인한 다음 로그인을 다시 실행하세요.',
  whatsappErrPhoneFormat: 'WhatsApp 페어링 코드용 전화번호는 국제 형식이어야 합니다: "+", 국가 번호, 그다음 번호.',
  whatsappErrPhoneMissing: 'WhatsApp 페어링 코드에는 연결할 계정의 전화번호가 필요합니다: --phone <번호>를 추가하세요.',
  whatsappErrPairingRefused: ({ code }) =>
    `WhatsApp이 페어링 코드 발급을 거부했습니다 (${code}). 전화번호가 국가 번호를 포함한, 연결하려는 WhatsApp 계정의 전체 번호인지 확인하세요. 번호가 맞다면 잠시 기다렸다가 다시 시도하거나 QR 코드로 로그인하세요.`,
  whatsappSavedCheck: '이 계정에는 이미 저장된 로그인이 있습니다. 아직 작동하는지 확인합니다.',
  whatsappSavedRejected: 'WhatsApp이 저장된 로그인을 거부했습니다 (401): 연결된 기기가 제거되었습니다. 이전 로그인을 삭제하고 새로 페어링을 시작합니다.',
  whatsappSavedReplaced: ({ dir }) =>
    `다른 프로그램이 이 WhatsApp 로그인을 사용하고 있습니다 (440). 저장된 로그인은 유지되었습니다. 다른 프로그램(또는 실행 중인 확인)을 닫고 로그인을 다시 실행하세요. 처음부터 페어링하려면 먼저 이 폴더를 삭제하세요: ${dir}`,
  whatsappRestarting: 'WhatsApp이 페어링을 마치기 위해 연결을 다시 시작하라고 요청했습니다. 다시 연결합니다.',
  zaloErrLogin: ({ reason }) =>
    `Zalo 로그인이 완료되지 않았습니다 (${reason}). 휴대폰에서 Zalo를 열고 보안 요청(예: 비밀번호 확인)이 있으면 처리한 다음 로그인을 다시 실행하세요.`,
  zaloErrTimeout: ({ seconds }) => `Zalo가 ${seconds}초 안에 응답하지 않았습니다. 인터넷 연결을 확인한 다음 다시 시도하세요.`,
  zaloErrThrottled: ({ reason }) => `Zalo에 따르면 이 계정은 전화번호를 너무 많이 검색했습니다 (${reason}). 내일까지 쉬게 하고 하루에 확인하는 번호 수를 줄이세요.`,
  zaloErrSession: ({ account, reason }) =>
    `Zalo가 저장된 로그인을 거부했습니다 (${reason}): 계정이 로그아웃되었거나 차단되었습니다. 휴대폰에서 Zalo를 열어 확인한 다음 다시 로그인하세요: login zalo --account ${account}`,
  lineEmailPrompt: 'LINE 계정의 이메일 (b = 돌아가기): ',
  linePasswordPrompt: 'LINE 비밀번호 (입력할 때 표시되지 않음; b = 돌아가기): ',
  lineErrService:
    '현재 LINE 서비스 자체에 문제가 있습니다 (HTTP 404). 계정과 컴퓨터에는 문제가 없습니다. 코드를 스캔하거나 다시 로그인하지 마세요. 도움이 되지 않으며 아직 작동하는 로그인이 끊길 수 있습니다. 몇 시간 뒤에 다시 시도하세요.',
  lineErrNoScan: '제시간에 LINE 코드를 스캔하지 않았습니다. 로그인을 다시 실행하고 바로 LINE 앱으로 스캔하세요.',
  lineErrPassword: 'LINE이 이메일 또는 비밀번호를 받아들이지 않았습니다. LINE 앱(설정 > 계정)에서 둘 다 확인한 다음 로그인을 다시 실행하세요.',
  lineErrThrottled: ({ reason }) => `LINE이 현재 이 계정을 제한하고 있습니다 (${reason}). 계정을 쉬게 하고 오늘은 다시 시도하지 마세요.`,
  lineErrSession: ({ account, reason }) =>
    `LINE이 이 계정을 로그아웃시켰거나 차단했습니다 (${reason}). 휴대폰의 LINE 앱을 확인한 다음 다시 로그인하세요: login line --account ${account}`,
  lineErrOutdated: ({ reason }) =>
    `LINE이 이 버전의 phone-app-checker를 더 이상 허용하지 않습니다 (${reason}). 먼저 최신 버전을 설치하세요. 그 전에는 다시 로그인해도 소용없습니다`,
  lineErrLogin: ({ reason }) =>
    `LINE 로그인이 완료되지 않았습니다 (${reason}). 이전 로그인이 있으면 그대로 유지됩니다. 몇 분 뒤에 한 번 더 시도하고, 또 실패하면 docs/line-setup.md를 보세요.`,
  lineSavedUnchecked: ({ reason }) =>
    `LINE이 로그인을 승인했고 저장되었지만 이후 단계가 실패했습니다 (${reason}). 다시 스캔하지 말고, 번호 몇 개만 확인해 작동하는지 보세요.`,
  threemaErrNetwork: ({ reason }) => `Threema Gateway에 연결할 수 없습니다 (${reason}). 인터넷 연결을 확인한 다음 다시 시도하세요.`,
  threemaErrNoSecret: '비밀 키를 입력하지 않아 아무것도 저장되지 않았습니다. 로그인을 다시 실행하고 gateway.threema.ch의 API 비밀 키를 붙여 넣으세요.',
  threemaErrRejected: 'Threema가 Gateway ID 또는 비밀 키를 거부하여 아무것도 저장되지 않았습니다. gateway.threema.ch에서 둘 다 다시 복사한 다음 로그인을 다시 실행하세요.',
  threemaErrHttp: ({ status }) => `ID와 비밀 키를 확인하는 중 Threema Gateway가 HTTP ${status}로 응답하여 아무것도 저장되지 않았습니다. 몇 분 후 다시 시도하세요.`,
  threemaErrSession: ({ account }) => `Threema가 저장된 Gateway ID 또는 비밀 키를 더 이상 받아들이지 않습니다. 다시 로그인하세요: login threema --account ${account}`,
  threemaErrNoCredits: 'Threema에 따르면 이 Gateway ID의 크레딧이 모두 소진되었습니다. gateway.threema.ch에서 크레딧을 추가하세요',
  threemaErrThrottled: 'Threema가 현재 이 Gateway ID의 조회를 제한하고 있습니다 (HTTP 429).',
  matrixErrNetwork: ({ server, reason }) => `Matrix 서버 ${server}에 연결할 수 없습니다 (${reason}). 주소와 인터넷 연결을 확인한 다음 다시 시도하세요.`,
  matrixErrNoInput: '사용자 이름 또는 비밀번호를 입력하지 않아 아무것도 저장되지 않았습니다. 로그인을 다시 실행하세요.',
  matrixErrCredentials:
    'Matrix가 사용자 이름 또는 비밀번호를 거부하여 아무것도 저장되지 않았습니다. Element에 로그인해 둘 다 확인한 다음 로그인을 다시 실행하세요. 통합 로그인(SSO)만 사용하는 계정은 여기서 사용할 수 없습니다.',
  matrixErrTooMany: '시도 횟수가 너무 많아 Matrix 서버가 로그인을 제한하고 있습니다. 아무것도 저장되지 않았습니다. 한 시간 뒤에 다시 시도하세요.',
  matrixErrLogin: ({ server, reason }) => `Matrix 서버 ${server} 로그인에 실패하여 아무것도 저장되지 않았습니다 (${reason}). 서버 주소를 확인한 다음 나중에 다시 시도하세요.`,
  matrixErrIdentity: ({ server, reason }) =>
    `ID 서버 ${server}가 로그인을 완료하지 않아 아무것도 저장되지 않았습니다 (${reason}). 나중에 다시 시도하세요. 다른 ID 서버를 사용하려면 docs/matrix-setup.md를 보세요.`,
  matrixErrTerms: ({ account }) => `Matrix ID 서버에 동의해야 할 새 약관이 있습니다. 다시 로그인하여 읽고 동의하세요: login matrix --account ${account}`,
  matrixErrSession: ({ account }) => `Matrix ID 서버가 저장된 로그인을 더 이상 받아들이지 않습니다. 다시 로그인하세요: login matrix --account ${account}`,
  matrixErrLimited: ({ reason }) => `Matrix ID 서버가 현재 이 계정의 조회를 제한하고 있습니다 (${reason}).`,
  spinConnecting: 'Telegram에 연결하는 중...',
  spinWaitingScan: '코드를 스캔할 때까지 기다리는 중...',
  keyHintNavigate: '↑↓ 이동',
  keyHintSelect: 'Enter 선택',
  keyHintBack: 'Esc 또는 b 뒤로',
  keyHintQuit: 'q 종료',
  keyHintRowKey: '또는 줄 앞의 키 누르기',
  keyHintTick: '스페이스 체크',
  keyHintDone: 'Enter 완료',
  keyHintLogInAgain: '다시 로그인',
  keyHintAddAccount: '계정 추가',
  keyHintEndRest: '휴식 끝내기',
  keyPromptPick: '줄 앞의 번호나 글자를 입력하세요',
  keyPromptTick: 'Enter = 위에 체크된 대로, 또는 원하는 번호를 쉼표로 구분해 입력',
  keyPromptUnknown: ({ input }) => `여기에는 "${input}" 항목이 없습니다.`,
  durationSeconds: ({ count }) => `${count}초`,
  durationMinutes: ({ count }) => `${count}분`,
  durationHours: ({ count }) => `${count}시간`,
  durationHoursMinutes: ({ hours, minutes }) => `${hours}시간 ${minutes}분`,
  durationDays: ({ count }) => `${count}일`,
  durationAbout: ({ time }) => `약 ${time}`,
  dayAndTime: ({ day, month, time }) => `${month}월 ${day}일 ${time}`,
  bannerAccounts: '준비된 계정:',
  emptyAccounts: '로그인된 계정이 아직 없습니다. 먼저 "앱 계정 로그인"을 선택한 다음 여기로 돌아오세요.',
  loginPickApp: '어떤 앱에 로그인할까요?',
  reportSavedTo: ({ path }) => `보고서를 ${path}에 저장했습니다`,
  finalNextOpen: '다음: 파일을 Excel 또는 Numbers로 여세요 (더블클릭).',
  finalNextFinder: ({ command }) => `Finder에서 보려면 입력하세요: ${command}`,
  finalIncomplete: ({ count }) => `INCOMPLETE: 보고서는 최종본이 아닙니다. 새 답변이 없는 확인: ${count}건.`,
  finalIncompleteNext: '같은 파일로 같은 확인을 다시 실행하면 이어서 진행합니다. 완료된 번호는 다시 확인하지 않습니다.',

  qrPlainNote: '일반 텍스트 QR 코드(색상 없음)입니다. 스캔되지 않으면 밝은 터미널 테마나 일반 컬러 터미널(NO_COLOR 없이)을 사용하세요.',
  qrTooBig: ({ needColumns, needRows, haveColumns, haveRows }) =>
    `QR 코드가 이 창에 맞지 않습니다 (최소 ${needColumns}열 x ${needRows}행 필요, 현재 창은 ${haveColumns} x ${haveRows}). 창을 키우거나 Cmd+마이너스를 눌러 글자를 줄이세요. 맞는 크기가 되면 코드를 다시 그립니다.`,
  qrRefreshed: ({ count }) =>
    `새 QR 코드 (#${count}). 이전 코드는 더 이상 사용할 수 없습니다. 이 코드는 약 20초 동안 유효하며, 이후 다음 코드로 자동 교체됩니다.`,
  qrFirst: '이 코드는 약 60초 동안 유효하며, 이후 새 코드로 자동 교체됩니다.',
  qrRescan: '스캔 후 WhatsApp이 새 코드를 요청했습니다 (휴대폰에 오류가 한 번 표시될 수 있습니다). 이 새 코드를 스캔하세요.',
  whatsappQrReconnecting: ({ attempt, max }) => `코드를 스캔하기 전에 WhatsApp 연결이 끊어졌습니다. 다시 시도합니다 (${attempt}/${max}).`,
  whatsappQrFailedHint:
    'QR 코드가 안 되나요? 페어링 코드를 사용하세요: 메뉴에서 2, WhatsApp, 1번을 선택하세요 (또는 실행: login whatsapp --method code --phone +84...).',
  whatsappQrTitle: 'WhatsApp 계정을 가진 휴대폰으로 이 QR 코드를 스캔하세요.',
  whatsappQrSteps: '휴대폰에서: WhatsApp > 설정 > 연결된 기기 > 기기 연결을 열고 카메라를 코드에 맞추세요.',
  whatsappPairingCode: ({ code }) => `페어링 코드: ${code}`,
  whatsappPairingSteps:
    '휴대폰에서: WhatsApp > 설정 > 연결된 기기 > 기기 연결 > 전화번호로 연결을 열고 이 코드를 입력하세요.',
  zaloQrTitle: '휴대폰의 Zalo 앱으로 이 QR 코드를 스캔하세요.',
  zaloQrSteps: 'Zalo에서 검색창 옆의 QR 스캔 아이콘을 눌러 코드를 스캔한 다음 휴대폰에서 로그인을 확인하세요.',
  zaloQrFile: ({ path }) => `이 창에는 코드를 표시할 수 없습니다. 대신 이 그림을 스캔하세요: ${path}`,
  zaloQrOpened: 'QR 그림을 이 Mac에서 열었습니다.',
  zaloQrScanned: 'QR 코드를 스캔했습니다. 휴대폰에서 로그인을 확인하세요.',
  zaloQrExpired: ({ attempt, max }) => `QR 코드가 만료되었습니다. 새 코드를 만듭니다 (${attempt}/${max}).`,
  zaloQrGaveUp: 'QR 코드가 너무 많이 만료되었습니다. 로그인을 다시 실행하세요.',
  zaloQrDeclined: '휴대폰에서 Zalo 로그인이 거부되었습니다.',
  threemaIdPrompt: 'Threema Gateway ID (8자, *로 시작, 예: *ABCDEFG; b = 돌아가기): ',
  threemaSecretPrompt: 'Threema Gateway API 비밀 키 (입력할 때 표시되지 않음; b = 돌아가기): ',
  threemaIdInvalid: 'Gateway ID는 "*" 뒤에 대문자 또는 숫자 7자가 옵니다. 예: *ABCDEFG. 다시 시도하세요.',
  matrixHomeserverPrompt: ({ url }) => `Matrix 홈서버 주소 (Enter = ${url}; b = 돌아가기): `,
  matrixHomeserverInvalid: 'https://로 시작하는 주소를 입력하세요. 예: https://matrix.org. 다시 시도하세요.',
  matrixUserPrompt: 'Matrix 사용자 이름 (예: alice 또는 @alice:matrix.org; b = 돌아가기): ',
  matrixPasswordPrompt: 'Matrix 비밀번호 (입력할 때 표시되지 않음; 한 번만 사용하며 저장되지 않음; b = 돌아가기): ',
  matrixTermsIntro: ({ server }) => `ID 서버 ${server}가 조회에 답하기 전에 약관에 동의하라고 요구합니다. 여기서 읽으세요:`,
  matrixTermsPrompt: '이 약관에 동의하십니까? (y/n; b = 돌아가기): ',
  matrixTermsDeclined: '약관에 동의하지 않아 아무것도 저장되지 않았습니다.',
  telegramPhonePrompt: 'Telegram 전화번호 (국제 형식, 예: +84901234567; b = 돌아가기): ',
  telegramCodePrompt: 'Telegram이 보낸 로그인 코드 (입력할 때 표시되지 않음; b = 돌아가기): ',
  telegramPasswordPrompt: '2단계 인증 비밀번호 (입력할 때 표시되지 않음; b = 돌아가기): ',
  telegramInvalidCode: '코드가 올바르지 않습니다. 다시 시도하세요.',
  telegramInvalidPassword: '비밀번호가 올바르지 않습니다. 다시 시도하세요.',
  telegramQrTitle: '휴대폰의 Telegram 앱으로 이 QR 코드를 스캔하세요.',
  telegramQrSteps: '휴대폰에서: Telegram > 설정 > 기기 > 데스크톱 기기 연결을 열고 코드를 스캔하세요. 코드는 약 30초마다 갱신됩니다.',
  telegramQrTimeout: '제때 QR 코드를 스캔하지 않았습니다. 로그인을 다시 실행하세요.',
  lineQrTitle: '계정을 가진 휴대폰의 LINE 앱으로 이 QR 코드를 스캔하세요.',
  lineQrUrl: ({ url }) => `(또는 열기: ${url})`,
  linePin: ({ pin }) => `로그인을 확인하려면 휴대폰에서 PIN ${pin}을(를) 입력하세요.`,

  reportIntro: '저장된 결과로 보고서를 다시 만듭니다 (새로 확인하지 않습니다).',

  settingsTitle: '설정',
  settingsTheme: ({ mode }) => `테마: ${mode}`,
  settingsThemeSaved: '테마가 설정 파일에 저장되었습니다.',
  settingsSaveFailed: ({ reason }) => `설정을 저장하지 못했습니다 (${reason}). 이번 실행에만 적용됩니다.`,
  settingsLanguage: ({ language }) => `언어: ${language}`,
  settingsLanguageChoose: '언어 선택',
  settingsRecents: '최근 파일 기억',
  settingsRecentsOn: '켜짐',
  settingsRecentsOff: '꺼짐',
  settingsRecentsClear: 'Enter = 목록을 지우고 파일 기억 중지',
  settingsDataDir: ({ path }) => `데이터 폴더: ${path}`,
  settingsConfigFile: ({ path }) => `설정 파일: ${path}`,
  settingsPrompt: ({ max }) => `변경할 설정 (1-${max}, Enter = 돌아가기): `,

  welcomeTitle: '환영합니다',
  welcomeBody: 'Phone App Checker에 오신 것을 환영합니다. 아직 로그인된 계정이 없습니다. 확인하려면 계정이 하나 이상 필요합니다.',
  welcomeLogin: '2를 눌러 앱 계정에 로그인하세요.',
  welcomeGuide: '6을 눌러 안내와 주의사항을 먼저 읽으세요.',


  historyTitle: '검사 기록',
  historyRow: ({ when, csv, appCount, rows, report }) =>
    `${when} · ${csv} · ${appCount}개 앱 · ${rows}행 · ${report}`,
  historyPrompt: ({ max }) => `열 검사 (1-${max}, Enter = 돌아가기): `,
  historyReportMissing: '보고서 파일이 없거나 읽을 수 없습니다.',
  historyLogMissing: '이 실행의 로그가 남아 있지 않습니다.',
  historyEmpty: '아직 실행된 검사가 없습니다. 기록에는 최근 20회 실행이 표시됩니다.',
  guideTitle: '안내 및 주의사항',
  guideConsent: '- 연락하는 데 동의한 사람의 번호만 확인하세요. 이 도구는 동의 여부를 대신 확인해 주지 않습니다.',
  guideNotFound: '- "not_found"가 반드시 계정이 없다는 뜻은 아닙니다. 사용자가 검색에서 전화번호를 숨겼을 수 있습니다(개인정보 보호).',
  guideLine: '- LINE은 HK / JP / KR / TW / TH 번호에서만 의미가 있으며, 다른 나라 번호는 거의 정보를 주지 못합니다.',
  guideZalo: '- Zalo는 베트남 번호(+84)만 확인합니다.',
  guideBan: '- 회사 전용으로 잃어도 되는 SIM / 계정을 사용하세요. 계정이 제한되거나 차단(ban)될 수 있습니다.',
  guideEvidence: '- 결과는 확인 시점의 관찰일 뿐 증거가 아닙니다.',
  guideDetails: '- 자세한 내용: README.md 및 docs/install-macos.md.',

  // v0.2.0: 최근 파일, CSV 미리보기, 체크리스트, QR 게이트, 계정 작업, 안내 페이지.
  accountsWord: ({ count }) => (count === 1 ? '계정 1개' : `계정 ${count}개`),
  accountsNone: '없음',
  pickCsvTitle: '전화번호 목록 선택 (CSV)',
  pickCsvDrag: 'Finder에서 CSV 파일을 이 창으로 끌어다 놓거나, 이전에 사용한 파일을 고르세요.',
  pickCsvType: '경로를 입력하거나 붙여 넣기',
  pickCsvRecentHint: '목록의 번호, 또는 b = 돌아가기',
  recentClear: '목록을 지우고 파일 기억 중지',
  recentConfirm: '최근 파일 목록을 지우고 기억을 중지할까요?',
  recentCleared: '최근 파일을 지웠습니다. 이제 기억하지 않습니다.',
  recentMissing: '없어짐',
  recentWhenJustNow: '방금',
  recentWhenMinutes: ({ count }) => `${count}분 전`,
  recentWhenHours: ({ count }) => `${count}시간 전`,
  recentWhenYesterday: '어제',
  previewTitle: ({ name, column }) => `${name} · 전화번호 열 "${column}"`,
  previewCounts: ({ rows, usable, unusable }) =>
    `${rows}행 · 사용 가능한 번호 ${usable}개 · 사용 불가 ${unusable}개`,
  previewUnusable: ({ examples }) => `사용 불가 예: ${examples} (보고서에는 유지됨)`,
  previewCountries: ({ list }) => `국가: ${list}`,
  previewPrompt: '이 파일을 사용할까요? (Enter = 계속, b = 다른 파일 선택): ',
  appsTitle: '어떤 앱?',
  appsPickNone: '스페이스 키로 앱을 하나 이상 선택하세요.',
  accountsTitle: '계정',
  pressEnterForMenu: 'Enter를 누르면 메뉴가 나옵니다.',
  guidePage: ({ n, m }) => `안내 및 주의사항 · ${n}/${m} 페이지`,
  guideNext: 'Enter = 다음 페이지 · b 뒤로',
  qrGateTooSmall: ({ cols, rows, needCols, needRows }) =>
    `이 창은 ${cols} x ${rows}이며, 코드에는 ${needCols} x ${needRows}이 필요합니다.`,
  qrGateEnlarge: '창을 키우거나(모서리를 끌기) Cmd+마이너스를 한 번 눌러 글자를 줄이세요.',
  qrGateAltWhatsapp: '대신 페어링 코드 사용',
  qrGateAltTelegram: '대신 전화번호 코드 사용',
  qrGatePrompt: ({ alt }) =>
    `창을 키운 다음 Enter를 눌러 다시 시도하세요${alt === '' ? '' : `, 또는 c를 입력해 ${alt}`} (b = 돌아가기): `,
  tgLoginTitle: 'Telegram 로그인',

  // v0.2.0: 실시간 실행 대시보드, 실행 로그, 요약, --plain 플래그.
  dashTitle: ({ file, numbers }) => `${file} 확인 중 · 번호 ${numbers}개`,
  dashElapsed: ({ time }) => `${time} 경과`,
  dashChecks: ({ done, total }) => `확인 ${done}/${total}`,
  dashFinish: ({ clock, left, app }) => `빠르면 ${clock} 완료 (${left} 남음, 가장 느린 앱: ${app})`,
  dashStopsToday: ({ clock, left, count }) => `약 ${clock}에 멈춤 (${left} 남음), ${count}건은 다른 날에 계속`,
  dashFinishUnknown: '완료 시각을 알 수 없음: 나머지를 확인할 계정이 없습니다',
  dashColApp: '앱',
  dashColDone: '완료',
  dashColYes: '있음',
  dashColNotFound: '찾지 못함',
  dashColUnknown: '알 수 없음',
  dashColNow: '현재',
  dashWorking: '확인 중',
  dashWaiting: '차례 대기',
  dashPacing: ({ left }) => `다음 배치까지 ${left}`,
  dashLimited: ({ clock }) => `앱 제한: ${clock}까지`,
  dashCapped: '일일 한도 도달, 내일 계속',
  dashResting: ({ clock }) => `${clock}까지 휴식`,
  dashDisabled: '사용할 수 없음',
  dashDone: '완료됨',
  dashCounts: ({ yes, notFound, unknown }) => `있음 ${yes} · 찾지 못함 ${notFound} · 알 수 없음 ${unknown}`,
  dashRoom: ({ list }) => `오늘 남은 한도: ${list}`,
  dashHintStop: 'Ctrl+C: 중지하고 보고서 저장 (다시 실행하면 이어서 진행)',
  dashHintPower: '컴퓨터를 켜 두고 전원을 연결하세요',
  dashStopping: '중지하는 중: 현재 배치가 끝나기를 기다립니다',
  dashDetailsFile: ({ path }) => `로그: ${path}`,
  notifyAccountDisabled: ({ app }) => `${app} 계정 하나를 더 이상 사용할 수 없습니다. 다른 계정과 앱은 계속됩니다. 계정 화면을 확인하세요.`,
  notifyComplete: ({ done, total }) => `확인 완료: ${total}건 중 ${done}건.`,
  notifyDailyCap: ({ done, total }) => `오늘 한도에 도달: ${total}건 중 ${done}건 확인. 내일 다시 실행하세요.`,
  notifyStopped: ({ done, total }) => `확인 중지됨: ${total}건 중 ${done}건 확인. 다시 실행하면 이어집니다.`,
  notifyIncomplete: ({ done, total }) => `확인이 일찍 끝남: ${total}건 중 ${done}건 확인. 빠진 내용은 보고서에 있습니다.`,
  progressPercent: ({ percent, done, total }) =>
    `진행 ${percent}% ${done}/${total}`,
  progressEta: ({ time }) => `예상 완료 ${time}`,
  progressPacing: ({ time }) => `간격 조절 ${time}`,
  progressRestingUntil: ({ clock }) => `${clock}까지 휴식 중`,
  summaryDone: ({ time, numbers, unfinished }) =>
    `${time} 만에 완료 · 번호 ${numbers}개 · 미완료 ${unfinished}개`,
  summaryNumbers: ({ total, valid, invalid }) =>
    `번호: 고유 ${total}개 (유효 ${valid}개, 무효 ${invalid}개)`,
  summaryAccountsUsed: ({ list }) => `사용된 계정: ${list}`,
  summaryColApp: '앱',
  summaryColYes: 'yes',
  summaryColNotFound: 'not_found',
  summaryColUnknown: 'unknown',
  summaryColSkipped: 'skipped',
  summaryColInvalid: 'invalid',
  summaryColCountry: '국가',
  summaryYesByCountry: '국가별 등록 (yes):',
  summaryStale: ({ apps, count }) =>
    `STALE: ${apps} — ${count === 1 ? '결과' : '결과'} ${count}개의 yes/not_found가 최대 기한보다 오래되었거나 미래 날짜입니다 ` +
    '(보고서의 <app>_checked_at / <app>_stale 참조): 유지되며 다시 확인되지 않았습니다.',
  summaryFootnote:
    '`not_found`는 상대방이 검색에서 번호를 숨겼을 수도 있습니다. `unknown` = 아직 확인되지 않았거나 제한됨.',
  cliNoValidNumbers: ({ invalid }) =>
    `유효한 전화번호가 없습니다 (무효 ${invalid}개). --column과 파일의 전화번호 열 및 국가 코드를 확인하세요`,
  cliCsvColumn: ({ name }) => `"${name}" 열`,
  cliCsvColumnIndex: ({ index }) => `열 ${index} (헤더 행 없음)`,
  cliCsvRead: ({ file, labelled, rows, unique, invalid, duplicates }) =>
    `${file}: ${labelled} 사용 중. ${rows === 1 ? '행' : '행'} ${rows}개, 고유 ${unique}개` +
    `${duplicates === 0 ? '' : `, ${duplicates === 1 ? '중복' : '중복'} ${duplicates}개 병합됨`}, 무효 ${invalid}개`,
  cliReportWritten: ({ path }) => `보고서가 작성되었습니다: ${path}`,
  cliInterruptOnce: '중단 요청을 받았습니다: 현재 배치를 마무리한 다음 보고서를 작성합니다 (강제 종료하려면 Ctrl-C를 다시 누르세요)...',
  cliInterruptOnceParallel:
    '중단 요청을 받았습니다: 진행 중인 배치를 기다린 다음 보고서를 작성합니다 (강제 종료하려면 Ctrl-C를 다시 누르세요)...',
  cliInterruptTwice: '두 번째 중단 요청, 지금 종료합니다.',
  cliWarnNoValid: ({ reason }) => `경고: ${reason}. 위 보고서에는 무효한 행만 나열되어 있습니다.`,
  cliColApp: '앱',
  cliColAccount: '계정',
  cliColState: '상태',
  cliColUsedToday: '오늘 사용량',
  cliColBatchTime: '배치 시간 (평균 / 최근)',
  cliAccountReady: '준비됨',
  cliAccountDisabled: ({ reason }) => `비활성화됨: ${reason}`,
  cliAccountCooling: ({ time }) => `${time}까지 쿨다운 중`,
  cliNoAccounts: '아직 계정이 없습니다. 먼저 로그인하세요 (메뉴 항목 2 또는 실행: phone-app-checker login <app> --account <name>).',
  cliNoResetState: ({ app, account }) =>
    `${app} 계정 "${account}"에 기록된 상태가 없습니다. 초기화할 것이 없습니다.`,
  cliResetDone: ({ app, account }) =>
    `${app} 계정 "${account}"의 쿨다운 및 비활성화 플래그를 지웠습니다.`,
  revealPrompt: 'o = Finder에서 보기 · Enter = 메뉴',
  revealDone: '보고서가 Finder에 표시되었습니다.',
  revealFailed: 'Finder를 열 수 없습니다. 경로는 위에 있습니다.',
  schNoAccounts: ({ numbers, app }) =>
    `계정이 없어 ${numbers === 1 ? '번호' : '번호'} ${numbers}개가 확인되지 않았습니다. 실행: login ${app} --account <name>`,
  schToCheck: ({ numbers, accounts }) =>
    `${accounts === 1 ? '계정' : '계정'} ${accounts}개로 ${numbers === 1 ? '번호' : '번호'} ${numbers}개를 확인합니다`,
  schFailedBefore: ({ count }) =>
    `이전 실행에서 ${count === 1 ? '번호' : '번호'} ${count}개가 실패했습니다: 마지막에 하나씩 확인합니다`,
  schRateLimited: ({ account, time }) => `${account}: 속도 제한, ${time}까지 휴식`,
  schBanned: ({ account, reason, app }) =>
    `경고 ${account}: 계정이 비활성화되었습니다 (${reason}). 해결한 다음: login ${app} --account ${account}`,
  schBatchError: ({ account, errors, max, reason }) =>
    `${account}: 오류 (${errors}/${max}): ${reason}`,
  schParked: ({ count, failures }) =>
    `정상적으로 작동하는 실행에서 ${count === 1 ? '번호' : '번호'} ${count}개가 ${failures}번 실패했습니다. ` +
    '이번 실행에서는 unknown으로 둡니다 (이로 인해 계정이 쿨다운되지 않습니다)',
  schDropped: ({ account }) => `${account}: 반복된 오류로 이번 실행의 나머지에서 제외되었습니다`,
  schBatchTimeout: ({ account, count }) =>
    `${account}: ${count === 1 ? '번호' : '번호'} ${count}개 배치가 제시간에 응답하지 않았습니다. 해당 번호는 unknown으로 유지되며 오늘의 한도에 계산됩니다`,
  schNoUsable: ({ count }) =>
    `사용 가능한 계정이 없습니다 (비활성화되었거나 실패함). ${count === 1 ? '번호' : '번호'} ${count}개가 미확인 상태입니다`,
  schAllBlockedNowait: ({ count }) =>
    `모든 계정이 쿨다운 중이거나 일일 한도에 도달했습니다. ${count === 1 ? '번호' : '번호'} ${count}개가 미확인 상태입니다 (--no-wait)`,
  schAllResting: ({ time, count }) =>
    `모든 계정이 휴식 중입니다. ${time}에 재개합니다 (${count}개 남음)`,
  schChecked: ({ account, count, left }) =>
    `${account}: ${count}개 확인됨, ${left}개 남음`,
  schCloseError: ({ account, reason }) =>
    `${account}: 세션을 닫는 중 오류 발생: ${reason}`,
  schStoppedByError: ({ reason }) => `예기치 않은 오류로 중단되었습니다: ${reason}`,
  runComplete: '모두 확정됨',
  runNotConclusive: '종료됨, 확정되지 않음',
  runStopDone: '종료됨',
  runStopAborted: '중단됨',
  runStopNoAccounts: '사용 가능한 계정 없음',
  runStopBlocked: '차단됨',
  runStopAdapterError: '어댑터를 로드할 수 없음',
  runKept: ({ count }) => `, ${count}개는 이전 결과 유지`,
  runLine: ({ app, needed, attempted, conclusive, inconclusive, kept, remaining, label }) =>
    `${app}: 필요 ${needed}, 시도 ${attempted}, 확정 ${conclusive}, ` +
    `미확정 ${inconclusive}${kept}, 응답 없음 ${remaining} (${label})`,
  runIncomplete: ({ inconclusive, needed }) =>
    `미완료: ${needed === 1 ? '확인' : '확인'} ${needed}개 중 ${inconclusive}개에 새로운 yes/not_found 응답이 없습니다.`,
  runNotFinal:
    '보고서가 최종이 아닙니다: unknown으로 표시된 셀은 확인되지 않았으며, 이전 yes/not_found는 오래되었을 수 있습니다.',
  runAppLine: ({ app, inconclusive, attempted, conclusive }) =>
    `${app}: 미확정 ${inconclusive}개 (시도 ${attempted}개, 확정 ${conclusive}개)`,
  runReasonNoAccounts: ({ app }) =>
    `no_accounts: 사용 가능한 ${app} 계정이 없습니다 (로그인하거나 비활성화된 계정을 해결하세요: login ${app} --account <name>)`,
  runReasonAdapterError: ({ app }) => `adapter_error: ${app} 어댑터를 로드할 수 없습니다`,
  runReasonAborted: 'aborted: 실행이 중단되었습니다',
  runReasonCooldown: 'cooldown: 모든 계정이 속도 제한 또는 오류 후 휴식 중입니다',
  runReasonDailyCap: 'daily cap: 사용 가능한 모든 계정이 일일 한도에 도달했습니다',
  runReasonErrors: ({ count }) => `errors: ${count === 1 ? '배치' : '배치'} ${count}개가 실패했습니다`,
  runReasonParked: ({ batches, numbers }) =>
    `parked batches: ${batches === 1 ? '배치' : '배치'} ${batches}개, ${numbers === 1 ? '번호' : '번호'} ${numbers}개, 이번 실행에서 포기됨`,
  runReasonUnknown: ({ count }) =>
    `unknown answers: ${count === 1 ? '번호' : '번호'} ${count}개가 unknown으로 돌아왔습니다`,
  runReasonNotReached: 'not_reached: 일부 번호가 확인되지 않았습니다',
  runResumeHint: '같은 명령을 다시 실행하면 계속됩니다 (완료된 번호는 반복되지 않습니다).',
  runResumeAt: ({ time }) =>
    `다음 재개: ${time}. 그때 같은 명령을 다시 실행하세요 (완료된 번호는 반복되지 않습니다).`,
  themeAuto: '자동 (터미널 감지)',
  themeDark: '다크',
  themeLight: '라이트',
  themeHighContrast: '고대비',

  // v0.4.0: report updates, column choice, history counts, account states.
  homeRestingCount: ({ count }) => `휴식 중 ${count}개`,
  homeDisabledCount: ({ count }) => `비활성화 ${count}개`,
  homeConfigProblem: ({ reason }) => `설정 파일을 사용할 수 없어 확인과 로그인을 할 수 없습니다: ${reason}`,
  previewColumns: ({ list }) => `열: ${list} (다른 열을 쓰려면 번호 입력)`,
  previewPromptNone: '이 열에는 사용할 수 있는 전화번호가 없습니다. 다른 열의 번호를 입력하거나 b = 다른 파일 선택: ',
  appsOff: '설정에서 꺼져 있음',
  appsChoosePromptOn: ({ apps }) => `어떤 앱으로 확인할까요? (Enter = ${apps}, 또는 쉼표로 구분한 번호; b = 돌아가기): `,
  appsChooseNumbers: '어떤 앱으로 확인할까요? (쉼표로 구분한 번호; b = 돌아가기): ',
  reportPickAnother: '변경된 것은 없습니다. 보고서의 다른 이름을 선택하세요.',
  reportFolderMissing: ({ path }) => `${path} 폴더가 없습니다. 새로 만들까요`,
  reportFolderFailed: ({ path }) => `${path} 폴더를 만들 수 없습니다. 보고서를 저장할 다른 위치를 선택하세요.`,
  reportFolderReadOnly: ({ path }) => `${path} 폴더에 쓸 수 없습니다. 보고서를 저장할 다른 위치를 선택하세요.`,
  reportIsInput: '보고서로 전화번호 목록 자체를 덮어쓸 수 없습니다. 다른 이름을 선택하세요.',
  reportInDataFolder: '이 프로그램의 데이터 폴더에는 보고서를 저장할 수 없습니다. 다른 위치를 선택하세요.',
  reportPathUnusable: ({ path }) => `보고서 파일로 사용할 수 없습니다: ${path}`,
  historyReportChanged: '이 실행 이후 보고서 파일이 변경되었습니다. 위 표는 그 실행 자체의 결과입니다.',
  historyFromFile: '이전 버전이 기록한 실행이므로 표는 보고서 파일의 현재 내용을 보여 줍니다.',
  cliAccountNoSession: '세션 없음: 다시 로그인하세요',
  cliKeptApps: ({ apps }) => `이번에는 확인하지 않았지만 저장된 답변은 보고서에 남아 있습니다: ${apps}`,
  cliReportMoved: ({ path, moved }) => `확인하는 동안 ${path} 파일이 변경되어 그대로 두었습니다. 보고서 위치: ${moved}`,
  cliReportNotWritten: ({ reason }) => `보고서를 쓸 수 없습니다: ${reason}. 답변은 저장되어 있습니다. 같은 확인을 다시 실행하거나 보고서를 다시 만드세요.`,
  finalResumeAt: ({ time }) => `${time}부터 번호를 더 확인할 수 있습니다.`,
  resetRestingWhy: ({ app, account, time, left }) =>
    `${app} 계정 "${account}"은(는) ${time}까지 휴식 중입니다 (${left} 남음). 앱이 속도를 늦추라고 했거나 최근 확인이 실패했습니다. 휴식을 일찍 끝내면 계정이 차단될 수 있습니다.`,
  resetDisabledWhy: ({ app, account, reason }) =>
    `${app} 계정 "${account}"이(가) 비활성화되었습니다: ${reason}. 여기서 표시를 지워도 계정 차단은 풀리지 않습니다. 휴대폰에서 앱을 확인한 다음 다시 로그인하세요.`,
  resetLoginInstead: '지금 다시 로그인할까요?',
  resetConfirm: '그래도 이 계정을 바로 다시 사용할까요?',
  previewOtherPhones: ({ list }) =>
    `이 파일에는 다른 전화번호 열이 있습니다: ${list}. 동의한 사람들의 열이 맞는지 확인하세요. 바꾸려면 번호를 입력하세요.`,
  cliOtherPhones: ({ list }) =>
    `이 파일에는 다른 전화번호 열이 있습니다: ${list}. 올바른 열인지 확인하거나 --column <번호>로 바꾸세요`,
  reportDiffers: ({ path }) =>
    `${path} 파일은 다른 번호가 있거나 다른 파일 또는 전화번호 열로 만든 보고서입니다. 덮어쓸까요`,
  csvSomeoneElse: ({ name }) =>
    `"${name}" 열은 고객이 아닌 다른 사람의 번호로 보입니다. 이 사람들이 확인에 동의한 경우에만 계속하세요.`,
  previewUndecided: ({ list }) =>
    `확인할 사람들의 번호가 어느 열에 있는지 알 수 없습니다: ${list}. 한 열은 다른 사람의 번호라는 제목이고, 다른 열에도 전화번호가 있습니다.`,
  previewPromptPick: '확인할 열의 번호를 입력하거나 b = 다른 파일 선택: ',

  // #region home

  // #endregion home

  // #region plan

  // #endregion plan

  // #region excel

  // #endregion excel

  // #region consent

  // #endregion consent

  // #region closing

  // #endregion closing

  // #region accounts
  acctRemoveAsk: ({ app, account }) => `이 컴퓨터에서 ${app} 계정 "${account}"을(를) 제거할까요? 다시 쓰려면 다시 로그인해야 합니다.`,
  acctRemoveNone: ({ app, account }) => `이 컴퓨터에는 ${app} 계정 "${account}"이(가) 없습니다.`,
  acctRemoveBusy: ({ app, account }) => `${app} 계정 "${account}"의 파일이 사용 중이라 아무것도 제거하지 않았습니다. 이 프로그램의 다른 창을 닫고 다시 시도하세요.`,
  acctRemoved: ({ app, account }) => `${app} 계정 "${account}"을(를) 이 컴퓨터에서 제거했습니다.`,
  acctRemoveLater: '일부 파일은 아직 삭제하지 못했습니다. 더 이상 쓰이지 않으며, 다음에 프로그램을 쓸 때 삭제됩니다.',
  acctRemoveUsage: ({ count }) => `같은 이름으로 다시 로그인하면 오늘 이미 확인한 번호 수(${count})가 그대로 계산됩니다.`,
  acctRemoveUnlink: ({ app }) => `${app}에는 이 컴퓨터가 아직 등록되어 있습니다. 휴대폰에서 ${app}을(를) 열고 연결된 기기 또는 활성 세션 목록에서 이 컴퓨터를 제거하세요.`,
  acctLoginResting: ({ time }) =>
    `이 계정은 ${time}까지 계속 쉬어야 합니다. 다시 로그인해도 앱이 속도를 늦추라고 했거나 최근 조회가 실패했다는 사실은 바뀌지 않습니다.`,
  // #endregion accounts

  // #region settings
  settingsCapInvalid: '일일 한도는 1 이상의 정수여야 합니다.',
  // #endregion settings

  // #region privacy
  privNumberPrompt: '데이터를 지울 사람의 전화번호: ',
  numberInvalid: '올바른 전화번호가 아닙니다. 숫자를 확인하세요. 외국 번호에는 "+"와 국가 번호가 필요합니다.',
  numberNoTerminal: '출력이 화면으로 나가지 않아 번호를 묻는 질문이 보이지 않습니다. 번호를 파이프로 전달하세요.',
  privNeedYes: '변경하지 않았습니다. 확인을 받을 사람이 없습니다. 확인하려면 --yes를 추가하세요.',
  privCancelled: '아무것도 변경하지 않았습니다.',
  privFound: ({ number }) => `이 컴퓨터에 저장된 ${number} 관련 데이터:`,
  privNothingFound: ({ number }) => `${number}에 대한 답변, 로그, 기록을 찾지 못했습니다. 지우기는 데이터베이스 파일의 빈 공간도 정리합니다.`,
  privEraseAsk: ({ number }) => `${number}을(를) 완전히 지울까요?`,
  privRemoved: '삭제됨:',
  privPeople: ({ count }) => `사람 수: ${count}`,
  privAnswers: ({ count }) => `저장된 답변: ${count}`,
  privAttempts: ({ count }) => `답이 없던 조회 메모: ${count}`,
  privBackups: ({ count }) => `업그레이드 때 남긴 데이터베이스 사본: ${count} (이전 버전으로 돌아갈 때만 필요)`,
  privLogs: ({ count }) => `실행 로그와 임시 파일: ${count}`,
  privRuns: ({ count }) => `실행 기록 항목: ${count}`,
  privRecentFiles: ({ count }) => `최근 파일 목록 항목: ${count}`,
  privDatabaseProblem: ({ reason }) => `답변은 삭제했지만 데이터베이스 파일을 정리하지 못해(${reason}) 사본이 남아 있을 수 있습니다. 이 프로그램의 다른 창을 닫고 같은 명령을 다시 실행하세요.`,
  privErased: ({ number }) => `${number}을(를) 지웠습니다. 데이터 폴더를 검색했고 이 번호는 더 이상 없습니다.`,
  privNotErased: ({ number }) => `${number}이(가) 완전히 지워지지 않았습니다. 데이터 폴더에서 아직 남아 있는 곳:`,
  privLeftInLogin: ({ app, account }) => `${app} 계정 "${account}"의 로그인 데이터(앱이 자체 연락처를 보관하는 곳). 그 계정을 제거하면 삭제됩니다`,
  privOwnFiles: '사용자의 파일은 변경하지 않습니다. 다음 파일에서 이 사람을 직접 지우세요:',
  privFileContains: ({ path }) => `${path} (번호가 들어 있음)`,
  privFileUnsearched: ({ path }) => `${path} (검색할 수 없음: 열어서 확인하세요)`,
  privFilesClean: ({ count }) => `프로그램이 알고 있는 다른 목록과 보고서 중 이 번호가 없는 것: ${count}.`,
  privElsewhere: '지우지 못하는 것: 다른 곳의 사본(백업, 클라우드 폴더, 이메일)과 번호를 조회할 때 메신저 앱이 받은 정보.',
  privLookedUpAgain: '다음에 확인할 목록에 이 번호가 남아 있으면 다시 조회됩니다.',
  privNothingOlder: ({ days }) => `${days}일보다 오래된 데이터가 없습니다.`,
  privFoundOlder: ({ days }) => `${days}일보다 오래된 데이터와 업그레이드 때 남긴 사본:`,
  privPurgeAsk: '모두 완전히 삭제할까요?',
  privNotDeleted: ({ path }) => `삭제하지 못했습니다. 직접 삭제하세요: ${path}`,
  privForgottenFiles: '해당 실행의 목록과 보고서는 사용자의 파일이므로 그대로 있습니다:',
  // #endregion privacy

  // #region trial
  trialColPhone: '전화번호',
  trialColAsked: '질문',
  trialColJudged: '답변',
  trialColAgree: '맞음',
  trialColWrongYes: '틀림: 있음',
  trialColWrongNotFound: '틀림: not_found',
  trialColUnknown: '답 없음',
  trialPlace: ({ row, app }) => `${row}행 (${app})`,
  trialNoColumns: ({ apps }) => `파일에 앱 이름의 열이 없습니다 (${apps}). 시험할 앱마다 열을 하나씩 추가하거나 --template으로 만든 빈 파일을 사용하세요.`,
  trialUnclear: ({ places }) => `아무것도 조회하지 않았습니다. 다음 셀은 예, 아니요, 빈칸 중 어느 것도 아닙니다: ${places}.`,
  trialConflict: ({ places }) => `아무것도 조회하지 않았습니다. 다음 행은 같은 번호에 다른 답을 적었습니다: ${places}.`,
  trialNeedsFile: '번호와 알고 있는 답이 든 파일 이름을 적으세요. 먼저 빈 파일을 만들려면 --template과 파일 이름을 사용하세요.',
  trialNothingToJudge: '켜져 있는 앱에 대해 적힌 답이 없습니다. 앱 아래에 yes 또는 no를 적거나 --apps로 앱을 선택하세요.',
  trialInvalidRows: ({ rows }) => `전화번호가 올바르지 않아 제외함: ${rows}행`,
  trialTemplateWritten: ({ path }) => `빈 시험 파일을 만들었습니다: ${path}`,
  trialTemplateHow: '한 행에 한 사람씩 적으세요. 앱마다 yes 또는 no를 적고, 모르면 비워 두세요. 동의한 사람의 번호만 사용하세요.',
  trialTemplateExists: ({ path }) => `${path} 파일이 이미 있어 그대로 두었습니다. 빈 시험 파일에 다른 이름을 선택하세요.`,
  trialTemplateEnding: ({ endings }) => `빈 시험 파일 이름은 ${endings}(으)로 끝나야 합니다`,
  trialVerdictWrong: ({ app, wrong, judged }) => `${app}: 답변 ${judged}개 중 ${wrong}개가 틀렸습니다. 이 앱의 결과를 쓰기 전에 이유를 확인하세요.`,
  trialVerdictRight: ({ app, judged }) => `${app}: 답변 ${judged}개가 모두 맞습니다. 여기서 작동한다는 뜻이지, 절대 틀리지 않는다는 뜻은 아닙니다.`,
  trialVerdictTooFew: ({ app, judged, least, each }) =>
    `${app}: 지금까지 틀린 답은 없지만 답변 ${judged}개로는 판단하기에 너무 적습니다. 최소 ${least}명, 그중 앱이 있는 사람과 없는 사람을 각각 ${each}명 이상 사용하세요.`,
  trialVerdictNoAnswer: ({ app }) => `${app}: 답변이 하나도 없어 이 앱에 대해 알 수 없습니다.`,
  trialRowsWrongNotFound: ({ rows }) => `앱이 있는데 찾지 못함: ${rows}행`,
  trialRowsWrongYes: ({ rows }) => `앱이 없는데 있다고 나옴: ${rows}행`,
  trialRowsUnknown: ({ rows }) => `답 없음: ${rows}행`,
  trialRowsOutOfScope: ({ rows }) => `해당 국가 번호는 이 앱에서 확인하지 않아 묻지 않음: ${rows}행`,
  trialSaved: ({ count }) => `이미 저장되어 다시 묻지 않은 답변: ${count}. 지금 다시 물으려면 --ask-again을 추가하세요.`,
  trialAppsOff: ({ apps }) =>
    `꺼져 있어 적힌 답을 쓰지 않은 앱: ${apps}. 시험하려면 --apps에 이름을 적으세요.`,
  // #endregion trial

  // #region single check
  oneNumberPrompt: '확인할 전화번호: ',
  oneConsentAsk: '이 사람이 어떤 앱을 쓰는지 조회하는 데 동의했나요?',
  oneNeedConsent: '아무것도 조회하지 않았습니다. 이 사람이 동의했음을 확인하려면 --consent를 추가하세요.',
  oneNotAsked: '아무것도 조회하지 않았습니다.',
  oneAsking: ({ number, apps }) => `${apps}에서 ${number}을(를) 조회합니다. 계정마다 조회 사이에 쉬므로 몇 분 걸릴 수 있습니다.`,
  oneYes: '계정 있음',
  oneNotFound: '찾지 못함 (번호를 숨겼을 수도 있음)',
  oneSaved: ({ time }) => `${time}에 저장된 답변`,
  oneOutOfScope: '묻지 않음: 이 앱은 이 국가의 번호를 확인하지 않습니다',
  oneNoAccount: '답 없음: 쓸 수 있는 계정이 없습니다. 먼저 로그인하세요',
  oneResting: ({ time }) => `답 없음: 계정이 ${time}까지 휴식 중입니다`,
  oneDailyCap: ({ time }) => `답 없음: 오늘 한도를 다 썼습니다. ${time}부터 다시 가능합니다`,
  oneStopped: '답 없음: 답이 오기 전에 중지했습니다',
  oneFailed: '답 없음: 앱이 알려 주지 않았거나 조회에 실패했습니다',
  oneOlderYes: ({ time }) => `${time}의 이전 답변은 있음`,
  oneOlderNotFound: ({ time }) => `${time}의 이전 답변은 찾지 못함`,
  lookupStopping: '중지하는 중: 이미 보낸 조회를 기다립니다 (바로 끝내려면 Ctrl-C를 다시 누르세요)...',
  // #endregion single check

  // #region errors

  // #endregion errors
} satisfies Catalog;
