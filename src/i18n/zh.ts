import type { Catalog } from './index.ts';

/** 简体中文: first draft, needs review by a native speaker. */
export const zh = {
  menuCheck: '检查 CSV 文件',
  menuLogin: '登录应用账号',
  menuAccounts: '查看已登录的账号',
  menuReport: '重新生成最近的报告',
  menuHistory: '查看运行历史',
  menuGuide: '指南 / 警告',
  menuSettings: '设置',
  menuQuit: '退出',
  menuPrompt: '请选择 0-7 或 L，然后按 Enter: ',
  menuInvalid: ({ choice }) => `无效的选择: "${choice}"。请输入 0 到 7 的数字或 L，然后按 Enter。`,
  goodbye: '再见。',

  languageHeader: '请选择语言:',
  languagePrompt: ({ max }) => `语言 (编号 1-${max} 或代码，Enter 返回): `,
  languageUnknown: ({ input }) => `无法识别 "${input}"。请输入列表中的编号，或 en、vi 之类的代码。`,
  languageChanged: ({ language }) => `语言: ${language}。`,
  languageSaveFailed: '无法保存语言选择；仅对本次运行有效。',

  fileNotFound: ({ path }) => `找不到文件: ${path}`,
  notAFile: ({ path }) => `这不是文件: ${path}`,
  fileEmpty: ({ path }) => `文件是空的: ${path}`,
  fileNoPermission: ({ path }) => `无法读取文件 (没有权限): ${path}`,
  confirmHintYes: 'Y/n; y = 是, n = 否',
  confirmHintNo: 'y/N; y = 是, n = 否',
  confirmRetry: '请输入 y (是) 或 n (否)。',
  answerYes: 'y, yes, 是, shi',
  answerNo: 'n, no, 否, 不, bu',

  askCsvIntro: '请把 CSV 文件从 Finder 拖到此窗口 (或输入路径)，然后按 Enter。',
  askCsvPrompt: ({ hint }) => `CSV 文件 (${hint}): `,
  askCsvHintBack: 'b = 返回',
  askCsvHintDefault: ({ path }) => `b = 返回 · Enter = ${path}`,
  askReportPrompt: ({ path }) => `报告文件 (Enter = ${path}): `,
  reportExists: ({ path }) => `文件 ${path} 已存在，而且不是此列表之前的报告。是否覆盖并丢弃其内容`,

  appsLoggedInHeader: '已登录的应用:',
  appsChoosePrompt: '要用哪些应用检查? (Enter = 全部，或用逗号分隔的编号): ',
  appSelectionUnknown: ({ token }) => `无法识别 "${token}"。请输入上面列表中的编号 (例如 1,2)，或按 Enter 选择全部。`,

  commandError: ({ error }) => `错误: ${error}`,
  commandFailed: ({ code }) => `命令未成功 (代码 ${code})。你仍在菜单中。`,
  configUnreadable: ({ reason }) => `无法读取配置: ${reason}`,
  configFixHint: ({ file }) => `请打开文件 ${file} 进行修改，然后运行 phone-app-checker doctor 查看详情。`,

  checkNoAccounts: '还没有已登录的账号，因此无法检查。',
  checkLoginNow: '现在登录一个账号吗?',
  checkStarting: ({ apps }) => `开始使用以下应用检查: ${apps}。可能需要很长时间；按一次 Ctrl+C 可停止并保存报告。`,
  reportDone: ({ path }) => `完成。报告: ${path}`,
  checkSummaryHint: '各应用的汇总表就在上方。请用 Excel 或 Numbers 打开报告文件。',
  checkInterrupted: ({ path }) => `已中途停止。报告 (不完整): ${path}。用同一个 CSV 文件再次运行即可继续，已有的结果会保留。`,

  appNotSetUp: '尚未设置',
  appLoggedIn: ({ count, names }) => `已登录: ${count} 个账号 (${names})`,
  loginAppsHeader: '应用:',
  loginAppPrompt: ({ max }) => `登录哪个应用? (编号 1-${max}, b = 返回): `,
  loginUnknown: ({ input, max }) => `无法识别 "${input}"。请输入 1 到 ${max} 的数字。`,
  askAccountPrompt: ({ name }) => `账号名称 (Enter = ${name}, b = 返回): `,
  accountNameInvalid: '只能使用不带音调符号的字母、数字、"-" 或 "_" (最多 32 个字符，以字母或数字开头)。',
  accountExists: ({ account, app }) => `${app} 的账号 "${account}" 已存在。重新登录会替换旧的登录会话。`,
  loginAgainConfirm: '仍要重新登录吗?',
  loginDone: ({ app, account }) => `已登录 ${app} (账号 ${account})。`,
  loginNextStep: '下一步: 选择 1 ("检查 CSV 文件")，用这个账号查询电话号码。',
  hintTelegram: 'Telegram 会询问: 手机号码 (+84...)、登录验证码 (输入时不显示)，如果设置了两步验证还会要求输入密码。',
  hintViber: 'Viber 需要通过 USB 数据线连接的 Android 手机 (见 docs/viber-setup.md)。',
  hintLine: 'LINE 会在屏幕上给出指引 (见 docs/line-setup.md)。',
  hintThreema: 'Threema 会询问: Gateway ID (以 * 开头，共 8 个字符) 和它的密钥 (输入时不显示)。见 docs/threema-setup.md。',
  hintMatrix: 'Matrix 会询问: 主服务器 (Enter = matrix.org)、用户名和密码 (输入时不显示)。密码只使用一次，不会保存。见 docs/matrix-setup.md。',

  loginMethodPrompt: ({ max }) => `请选择 1-${max} (Enter = 1): `,
  loginMethodInvalid: ({ max }) => `请输入 1 到 ${max} 之间的数字。`,
  loginFailed: ({ app, account }) => `${app} (账号 ${account}) 的登录没有完成，也没有保存任何内容。已返回菜单: 选择 2 重试。`,
  whatsappMethodIntro: '你想怎样关联 WhatsApp?',
  whatsappMethodCode: '用手机号码关联: 在手机上输入 8 位配对码 (推荐)',
  whatsappMethodQr: '用手机扫描二维码',
  whatsappMethodCodeDetail: '在手机上: WhatsApp > 设置 > 已关联的设备 > 使用手机号码关联',
  whatsappMethodQrDetail: ({ need }) => `需要至少 ${need} 大小的窗口`,
  whatsappPhonePrompt: '要关联的 WhatsApp 账号的手机号码，含国家区号 (例如 +84901234567; b = 返回): ',
  whatsappPhoneInvalid: '这不是有效的手机号码。请包含国家区号，例如 +84901234567。',
  telegramMethodIntro: '你想怎样登录 Telegram?',
  telegramMethodQr: '用手机上的 Telegram 应用扫描二维码 (默认)',
  telegramMethodCode: '使用手机号码，输入 Telegram 发送的登录验证码',
  hintTelegramQr:
    'Telegram 会显示二维码: 在手机上打开 Telegram > 设置 > 设备 > 关联桌面设备，然后扫描。如果设置了两步验证密码，扫描后会询问 (输入时不显示)。',

  telegramIntro: 'Telegram 需要 api_id 和 api_hash (只需获取一次，免费):',
  telegramStep1: '1) 打开 https://my.telegram.org/apps，用用于检查的账号的手机号码登录。',
  telegramStep2: '2) 创建一个 "application" (名称随意)，然后复制 api_id (一个数字) 和 api_hash (32 位字母和数字)。',
  telegramStep3: '在下方输入它们。它们会保存在只有你能读取的配置文件中。',
  telegramSecretNote: 'api_hash 是机密: 输入时和其他任何地方都不会显示; 不要发给任何人，也不要粘贴到聊天里。',
  telegramApiIdPrompt: 'api_id (只能是数字; b = 返回): ',
  telegramApiIdInvalid: 'api_id 是只由数字组成的号码，例如 1234567。',
  telegramApiHashPrompt: 'api_hash (32 个字符，0-9 和 a-f，输入时不显示; b = 返回): ',
  telegramApiHashInvalid: 'api_hash 必须正好是 32 个字符，由数字 0-9 和字母 a-f 组成。请从 my.telegram.org/apps 重新复制。',
  telegramApiIdLooksLikeHash: '这看起来是 api_hash (较长的那串代码)。api_id 是它上方显示的较短数字。',
  telegramApiHashLooksLikeId: '这看起来是 api_id (较短的数字)。api_hash 是它下方显示的 32 位长代码。',
  telegramApiHashLength: ({ count }) => `你输入的 api_hash 有 ${count} 个字符; 必须正好是 32 个 (0-9 和 a-f)。请重新复制，前后不要有任何多余内容。`,
  telegramHashAccepted: ({ count }) => `api_hash 已接受 (${count} 个字符，已隐藏显示)。`,
  telegramCredentialsSaved: ({ path }) => `api_id 和 api_hash 已保存到 ${path} (不会显示 api_hash)。`,
  telegramSaveFailed: ({ reason }) => `无法保存 api_id / api_hash: ${reason}`,
  stepLabel: ({ n, m }) => `第 ${n}/${m} 步`,
  tgStepKeys: '获取免费的 Telegram API 密钥 (只需一次)',
  tgStepSave: '保存密钥',
  tgStepSignIn: '扫描二维码 (或输入手机号 + 验证码)',
  tgWhyKeys: '为什么需要密钥? Telegram 要求每个登录 Telegram 的程序都提供密钥。二维码会在保存密钥后的第 3 步出现。',
  tgKeysFound: '已找到 API 密钥: 第 1 步和第 2 步已完成。',
  tgFormFields: '在表单中: App title 和 Short name 可以随意填写 (例如 "Checker" 和 "checker1")；Platform: Other；其余栏目留空；然后点击 "Create application"。',
  tgOpenPrompt: '现在在浏览器中打开 https://my.telegram.org/apps 吗?',
  tgOpened: '已在浏览器中打开。两个值都准备好后，请回到此窗口。',
  tgOpenFailed: '无法打开浏览器。请手动打开上面的地址。',
  tgBackHint: '在此处的任何问题中输入 b 即可返回。',
  telegramLinked: ({ who }) => `已关联 Telegram 账号: ${who}。`,
  loginStepAccount: '为此账号命名',
  loginStepLink: '关联账号',
  telegramErrFlood: ({ wait }) => `Telegram 要求你等待 ${wait} 后再试 (尝试次数过多)。你的账号没有问题; 请稍后再试。`,
  telegramErrMigrate: 'Telegram 正在把此号码迁移到另一台服务器 (PHONE_MIGRATE)。请重新运行登录; 通常第二次就能成功。',
  telegramErrPasswordNeeded: '此账号设置了两步验证密码 (SESSION_PASSWORD_NEEDED)。请重新运行登录，并在提示时输入该密码; 输入时不会显示。',
  telegramErrPhoneInvalid: 'Telegram 不接受此手机号码。请使用国际格式，例如 +84901234567。',
  telegramErrCodeInvalid: '登录验证码错误。请查看 Telegram 发来的最新消息后重试。',
  telegramErrCodeExpired: '登录验证码已过期。请重新运行登录以获取新验证码。',
  telegramErrPasswordInvalid: '两步验证密码错误。请重新运行登录并再次输入。',
  telegramErrApiId: 'Telegram 拒绝了 api_id / api_hash (API_ID_INVALID)。请从 https://my.telegram.org/apps 重新复制两个值，然后参阅 docs/telegram-setup.md 替换已保存的值。',
  telegramErrBanned: 'Telegram 不允许此手机号码登录 (已被 Telegram 封禁或阻止)。',
  telegramErrTooMany: '由于尝试次数过多，Telegram 暂时阻止了此号码继续尝试登录。请等待几个小时后再试。',
  telegramErrGeneric: ({ code }) => `Telegram 拒绝了此请求 (${code})。请几分钟后再试; 如果仍然出现，请参阅 docs/telegram-setup.md。`,
  telegramErrTimeout: ({ seconds }) => `Telegram 在 ${seconds} 秒内没有响应。请检查网络连接 (有些网络会屏蔽 Telegram)，然后重试。`,
  telegramErrDropped: '查询过程中与 Telegram 的连接中断。这通常是暂时的; 本批号码暂时仍未检查。',
  telegramErrSession: ({ account, code }) => `Telegram 已结束此次登录 (${code})。请重新登录: login telegram --account ${account}`,
  telegramErrLimited: ({ code }) => `由于查询的人数过多，Telegram 已限制此账号 (${code})。请让账号休息几天，或改用其他账号`,
  telegramErrThrottled: ({ reason }) => `Telegram 目前正在限制此账号的查询 (${reason})。`,
  telegramContactsRetry: ({ count, numbers, reason }) => `无法删除 ${count} 个临时联系人 (${numbers}): ${reason}。稍后会再次尝试。`,
  telegramContactsLeft: ({ count, numbers, reason }) =>
    `无法删除 ${count} 个临时联系人 (${numbers}): ${reason}。请打开此账号的 Telegram，删除名称为 "chk" 加数字的联系人。`,
  whatsappErrLoggedOut: ({ account }) =>
    `WhatsApp 已让此关联设备退出登录: 设备在手机上被移除，或账号被封禁。请在手机上检查 WhatsApp，然后重新登录: login whatsapp --account ${account}`,
  whatsappErrForbidden: 'WhatsApp 拒绝了连接 (403): 账号被封禁或受限。再次使用前请先在手机上检查 WhatsApp',
  whatsappErrReplaced: ({ account }) => `另一个程序占用了此 WhatsApp 登录 (440)。请关闭该程序，然后重新登录: login whatsapp --account ${account}`,
  whatsappErrThrottled: 'WhatsApp 目前正在限制此账号的查询 (rate-overlimit)。',
  whatsappErrNoAnswers: ({ count }) =>
    `WhatsApp 对这一批的全部 ${count} 个号码返回了空结果。这通常表示账号正受到限制，因此账号会暂停休息; 这些号码仍未检查。`,
  whatsappErrConnect: 'WhatsApp 连接超时。这通常是暂时的; 请检查网络连接。',
  whatsappErrSession: ({ account, code }) => `已保存的 WhatsApp 登录不再有效 (${code})。请重新登录: login whatsapp --account ${account}`,
  whatsappErrServer: ({ code }) => `WhatsApp 服务器出错 (${code})。这通常是暂时的; 已保存的登录没有问题。`,
  whatsappErrGeneric: ({ reason }) => `WhatsApp 连接失败 (${reason})。请检查网络连接后重试; 如果仍然出现，请参阅 docs/whatsapp-setup.md。`,
  whatsappErrNotLinked: ({ account }) => `WhatsApp 尚未登录: 此设备没有关联任何账号。请登录: login whatsapp --account ${account}`,
  whatsappErrPasskey: 'WhatsApp 要求此账号先使用通行密钥 (passkey) 才能关联设备，而本工具不支持通行密钥。重试也没有用: 请改用另一个专用的 WhatsApp 账号。',
  whatsappErrLoginTimeout:
    'WhatsApp 登录超时，设备尚未关联。请准备好手机并重新运行登录: WhatsApp > 设置 > 已关联的设备 > 关联设备，然后立即扫描二维码 (或输入配对码)。',
  whatsappErrLoginRejected:
    'WhatsApp 拒绝了登录 (401)。如果使用配对码，请确认手机号码 (--phone，或配置文件中的 "pairingPhone") 就是要关联的手机的号码，然后重新运行登录。',
  whatsappErrPhoneFormat: '用于 WhatsApp 配对码的手机号码必须是国际格式: "+"、国家区号，然后是号码。',
  whatsappErrPhoneMissing: 'WhatsApp 配对码需要所关联账号的手机号码: 请加上 --phone <号码>。',
  whatsappErrPairingRefused: ({ code }) =>
    `WhatsApp 拒绝提供配对码 (${code})。请确认手机号码是所关联 WhatsApp 账号的完整号码，并包含国家代码。如果号码无误，请稍等一段时间再试，或改用二维码登录。`,
  whatsappSavedCheck: '此账号已有保存的登录; 正在检查是否仍然有效。',
  whatsappSavedRejected: 'WhatsApp 拒绝了已保存的登录 (401): 关联设备已被移除。旧的登录已删除; 开始重新配对。',
  whatsappSavedReplaced: ({ dir }) =>
    `另一个程序正在使用此 WhatsApp 登录 (440)。已保存的登录被保留。请关闭另一个程序 (或正在运行的检查)，然后重新运行登录; 如果要从头配对，请先删除此文件夹: ${dir}`,
  whatsappRestarting: 'WhatsApp 要求重新建立连接以完成配对; 正在重新连接。',
  zaloErrLogin: ({ reason }) => `Zalo 登录未完成 (${reason})。请在手机上打开 Zalo，处理出现的安全提示 (例如确认密码)，然后重新运行登录。`,
  zaloErrTimeout: ({ seconds }) => `Zalo 在 ${seconds} 秒内没有响应。请检查网络连接，然后重试。`,
  zaloErrThrottled: ({ reason }) => `Zalo 表示此账号搜索的手机号码过多 (${reason})。请让账号休息到明天，并减少每天检查的号码数量。`,
  zaloErrSession: ({ account, reason }) =>
    `Zalo 拒绝了已保存的登录 (${reason}): 账号已退出登录或被封锁。请在手机上打开 Zalo 检查，然后重新登录: login zalo --account ${account}`,
  lineEmailPrompt: 'LINE 账号的邮箱: ',
  linePasswordPrompt: 'LINE 密码 (输入时不显示): ',
  lineErrService:
    'LINE 自身的服务目前出现故障 (HTTP 404); 你的账号和电脑没有问题。请不要扫描二维码或重新登录: 这没有帮助，还可能使仍然有效的登录失效。请几个小时后再试。',
  lineErrNoScan: '没有及时扫描 LINE 二维码。请重新运行登录，并立即用 LINE 应用扫描。',
  lineErrPassword: 'LINE 不接受此邮箱或密码。请在 LINE 应用 (设置 > 账号) 中检查两者，然后重新运行登录。',
  lineErrThrottled: ({ reason }) => `LINE 目前正在限制此账号 (${reason})。请让账号休息; 今天不要再试。`,
  lineErrSession: ({ account, reason }) => `LINE 已让此账号退出登录或将其封锁 (${reason})。请在手机上检查 LINE 应用，然后重新登录: login line --account ${account}`,
  lineErrOutdated: ({ reason }) => `LINE 不再接受此版本的 phone-app-checker (${reason})。请先安装最新版本; 在此之前重新登录没有用`,
  lineErrLogin: ({ reason }) =>
    `LINE 登录未完成 (${reason})。之前的登录 (如果有) 会保留。请等几分钟后再试一次; 如果仍然失败，请参阅 docs/line-setup.md。`,
  lineSavedUnchecked: ({ reason }) => `LINE 已接受登录并已保存，但之后的一个步骤失败了 (${reason})。请不要再次扫描; 先检查少量号码，看看是否可用。`,
  threemaErrNetwork: ({ reason }) => `无法连接 Threema Gateway (${reason})。请检查网络连接，然后重试。`,
  threemaErrNoSecret: '没有输入密钥; 没有保存任何内容。请重新运行登录，并粘贴 gateway.threema.ch 上的 API 密钥。',
  threemaErrRejected: 'Threema 拒绝了 Gateway ID 或密钥; 没有保存任何内容。请从 gateway.threema.ch 重新复制两者，然后重新运行登录。',
  threemaErrHttp: ({ status }) => `检查 ID 和密钥时，Threema Gateway 返回了 HTTP ${status}; 没有保存任何内容。请几分钟后再试。`,
  threemaErrSession: ({ account }) => `Threema 不再接受已保存的 Gateway ID 或密钥。请重新登录: login threema --account ${account}`,
  threemaErrNoCredits: 'Threema 表示此 Gateway ID 的点数已用完。请在 gateway.threema.ch 充值',
  threemaErrThrottled: 'Threema 目前正在限制此 Gateway ID 的查询 (HTTP 429)。',
  matrixErrNetwork: ({ server, reason }) => `无法连接 Matrix 服务器 ${server} (${reason})。请检查地址和网络连接，然后重试。`,
  matrixErrNoInput: '没有输入用户名或密码; 没有保存任何内容。请重新运行登录。',
  matrixErrCredentials:
    'Matrix 拒绝了用户名或密码; 没有保存任何内容。请先登录 Element 确认两者是否正确，然后重新运行登录。只使用单点登录 (SSO) 的账号无法在这里使用。',
  matrixErrTooMany: '由于尝试次数过多，Matrix 服务器正在限制登录; 没有保存任何内容。请等一个小时后再试。',
  matrixErrLogin: ({ server, reason }) => `在 Matrix 服务器 ${server} 上登录失败 (${reason}); 没有保存任何内容。请检查服务器地址，稍后再试。`,
  matrixErrIdentity: ({ server, reason }) =>
    `身份服务器 ${server} 没有完成登录 (${reason}); 没有保存任何内容。请稍后再试; 如需使用其他身份服务器，请参阅 docs/matrix-setup.md。`,
  matrixErrTerms: ({ account }) => `Matrix 身份服务器有新的条款需要接受。请重新登录以阅读并接受: login matrix --account ${account}`,
  matrixErrSession: ({ account }) => `Matrix 身份服务器不再接受已保存的登录。请重新登录: login matrix --account ${account}`,
  matrixErrLimited: ({ reason }) => `Matrix 身份服务器目前正在限制此账号的查询 (${reason})。`,
  spinConnecting: '正在连接 Telegram...',
  spinWaitingScan: '正在等待你扫描二维码...',
  keyHintNavigate: '↑↓ 移动',
  keyHintSelect: 'Enter 选择',
  keyHintBack: 'Esc, q 或 b 返回',
  keyHintQuit: 'q 退出',
  bannerAccounts: '可用账号:',
  emptyAccounts: '还没有已登录的账号。请先选择"登录应用账号"，然后再回到这里。',
  loginPickApp: '登录哪个应用?',
  reportSavedTo: ({ path }) => `报告已保存到 ${path}`,
  finalNextOpen: '下一步: 用 Excel 或 Numbers 打开文件 (双击即可)。',
  finalNextFinder: ({ command }) => `要在 Finder 中显示，请输入: ${command}`,
  finalIncomplete: ({ count }) => `INCOMPLETE: 报告并非最终版本。没有新答案的查询: ${count}。`,
  finalIncompleteNext: '用同一个文件再次运行相同的检查即可继续; 已完成的号码不会重复检查。',

  qrPlainNote: '纯文本二维码 (无颜色)。如果扫不出来，请使用浅色终端主题或普通彩色终端 (不要设置 NO_COLOR)。',
  qrTooBig: ({ needColumns, needRows, haveColumns, haveRows }) =>
    `二维码在此窗口中放不下 (至少需要 ${needColumns} 列 x ${needRows} 行; 当前窗口为 ${haveColumns} x ${haveRows})。请放大窗口，或按 Cmd+减号 缩小文字: 窗口足够大时会立即重新绘制。`,
  qrRefreshed: ({ count }) => `新二维码 (#${count})。之前的二维码已失效。此码约 20 秒内有效，之后下一个会自动替换。`,
  qrFirst: '此二维码约 60 秒内有效，之后会自动换成新的。',
  qrRescan: '扫描后 WhatsApp 要求换新二维码 (手机可能会提示一次错误)。请扫描这个新二维码。',
  whatsappQrReconnecting: ({ attempt, max }) => `扫描前与 WhatsApp 的连接中断了。正在重试 (${attempt}/${max})。`,
  whatsappQrFailedHint: '二维码不行? 请改用配对码: 在菜单选择 2，再选 WhatsApp，然后选 1 (或运行: login whatsapp --method code --phone +84...)。',
  whatsappQrTitle: '请用拥有该 WhatsApp 账号的手机扫描此二维码。',
  whatsappQrSteps: '在手机上: WhatsApp > 设置 > 已关联的设备 > 关联设备，然后将摄像头对准二维码。',
  whatsappPairingCode: ({ code }) => `配对码: ${code}`,
  whatsappPairingSteps:
    '在手机上: WhatsApp > 设置 > 已关联的设备 > 关联设备 > 改为使用手机号码关联，然后输入此配对码。',
  zaloQrTitle: '请用手机上的 Zalo 应用扫描此二维码。',
  zaloQrSteps: '在 Zalo 中点击搜索栏旁边的二维码扫描图标，扫描二维码，然后在手机上确认登录。',
  zaloQrFile: ({ path }) => `此窗口无法显示二维码; 请改为扫描这张图片: ${path}`,
  zaloQrOpened: '二维码图片已在这台 Mac 上打开。',
  zaloQrScanned: '二维码已扫描。请在手机上确认登录。',
  zaloQrExpired: ({ attempt, max }) => `二维码已过期。正在生成新的二维码 (${attempt}/${max})。`,
  zaloQrGaveUp: '二维码过期次数过多。请重新登录。',
  zaloQrDeclined: 'Zalo 登录在手机上被拒绝。',
  threemaIdPrompt: 'Threema Gateway ID (8 个字符，以 * 开头，例如 *ABCDEFG): ',
  threemaSecretPrompt: 'Threema Gateway API 密钥 (输入时不显示): ',
  threemaIdInvalid: 'Gateway ID 是 "*" 加 7 个大写字母或数字，例如 *ABCDEFG。请重试。',
  matrixHomeserverPrompt: ({ url }) => `Matrix 主服务器地址 (Enter = ${url}): `,
  matrixHomeserverInvalid: '请输入以 https:// 开头的地址，例如 https://matrix.org。请重试。',
  matrixUserPrompt: 'Matrix 用户名 (例如 alice，或 @alice:matrix.org): ',
  matrixPasswordPrompt: 'Matrix 密码 (输入时不显示; 只使用一次，不会保存): ',
  matrixTermsIntro: ({ server }) => `身份服务器 ${server} 要求你先接受它的条款，才会回答查询。请在此阅读:`,
  matrixTermsPrompt: '你接受这些条款吗? (y/n): ',
  matrixTermsDeclined: '条款未被接受; 没有保存任何内容。',
  telegramPhonePrompt: 'Telegram 手机号码 (国际格式，例如 +84901234567): ',
  telegramCodePrompt: 'Telegram 发送的登录验证码 (输入时不显示): ',
  telegramPasswordPrompt: '两步验证密码 (输入时不显示): ',
  telegramInvalidCode: '验证码无效，请重试。',
  telegramInvalidPassword: '密码无效，请重试。',
  telegramQrTitle: '请用手机上的 Telegram 应用扫描此二维码。',
  telegramQrSteps: '在手机上: Telegram > 设置 > 设备 > 关联桌面设备，然后扫描二维码。二维码约每 30 秒更新一次。',
  telegramQrTimeout: '没有及时扫描二维码。请重新登录。',
  lineQrTitle: '请用拥有该账号的手机上的 LINE 应用扫描此二维码。',
  lineQrUrl: ({ url }) => `(或打开: ${url})`,
  linePin: ({ pin }) => `请在手机上输入 PIN ${pin} 以确认登录。`,

  reportIntro: '根据已保存的结果重新生成报告 (不会进行新的检查)。',

  settingsTitle: '设置',
  settingsTheme: ({ mode }) => `主题: ${mode}`,
  settingsThemeSaved: '主题已保存到配置文件。',
  settingsSaveFailed: ({ reason }) => `无法保存该设置 (${reason})；仅对本次运行有效。`,
  settingsLanguage: ({ language }) => `语言: ${language}`,
  settingsLanguageChoose: '选择语言',
  settingsRecents: '记住最近文件',
  settingsRecentsOn: '开',
  settingsRecentsOff: '关',
  settingsRecentsClear: 'Enter = 清空列表并停止记住文件',
  settingsDataDir: ({ path }) => `数据文件夹: ${path}`,
  settingsConfigFile: ({ path }) => `配置文件: ${path}`,
  settingsPrompt: ({ max }) => `要更改的设置 (1-${max}, Enter = 返回): `,

  welcomeTitle: '欢迎',
  welcomeBody: '欢迎使用 Phone App Checker。目前还没有已登录的账号；进行检查至少需要一个账号。',
  welcomeLogin: '按 2 登录应用账号。',
  welcomeGuide: '按 6 先阅读指南和警告。',


  historyTitle: '运行历史',
  historyRow: ({ when, csv, appCount, rows, report }) =>
    `${when} · ${csv} · ${appCount} 个应用 · ${rows} 行 · ${report}`,
  historyPrompt: ({ max }) => `要打开的运行 (1-${max}, Enter = 返回): `,
  historyReportMissing: '报告文件已不存在或无法读取。',
  historyLogMissing: '本次运行没有留下日志。',
  historyEmpty: '还没有运行过检查。历史记录列出最近 20 次运行。',
  guideTitle: '指南和警告',
  guideConsent: '- 只检查同意被联系的人的号码。本工具不会替你核实对方是否同意。',
  guideNotFound: '- “not_found”不一定表示没有账号: 用户可能在搜索中隐藏了自己的手机号码 (隐私设置)。',
  guideLine: '- LINE 只对 HK / JP / KR / TW / TH 的号码有意义；其他国家的号码几乎得不到信息。',
  guideZalo: '- Zalo 只检查越南号码 (+84)。',
  guideBan: '- 请使用公司专用、可以舍弃的 SIM 卡 / 账号: 账号可能被限制或封禁 (ban)。',
  guideEvidence: '- 结果只是检查当时的观察，不是证据。',
  guideDetails: '- 详情: README.md 和 docs/install-macos.md。',

  // v0.2.0: 最近文件、CSV 预览、清单、二维码门槛、账号操作、指南分页。
  accountsWord: ({ count }) => (count === 1 ? '1 个账号' : `${count} 个账号`),
  accountsNone: '无',
  pickCsvTitle: '选择电话号码列表 (CSV)',
  pickCsvDrag: '把 CSV 文件从 Finder 拖到此窗口，或选择一个以前用过的文件。',
  pickCsvType: '输入或粘贴路径',
  pickCsvRecentHint: '列表中的编号，或 b = 返回',
  recentClear: '清空列表并停止记住文件',
  recentConfirm: '清空最近文件并停止记住它们吗?',
  recentCleared: '最近文件已清空；现已停止记住。',
  recentMissing: '不存在',
  recentWhenJustNow: '刚刚',
  recentWhenMinutes: ({ count }) => `${count} 分钟前`,
  recentWhenHours: ({ count }) => `${count} 小时前`,
  recentWhenYesterday: '昨天',
  previewTitle: ({ name, column }) => `${name} · 电话号码列 "${column}"`,
  previewCounts: ({ rows, usable, unusable }) =>
    `${rows} 行 · ${usable} 个可用号码 · ${unusable} 个不可用`,
  previewUnusable: ({ examples }) => `不可用，例如: ${examples} (仍会保留在报告中)`,
  previewCountries: ({ list }) => `国家/地区: ${list}`,
  previewPrompt: '使用这个文件吗? (Enter = 继续, b = 选择其他文件): ',
  appsTitle: '哪些应用?',
  appsHint: '↑↓ 移动 · 空格勾选 · Enter 开始 · b 返回',
  appsPickNone: '请用空格键至少勾选一个应用。',
  accountsTitle: '账号',
  accountsActionHint: '↑↓ 移动 · r 重置冷却 · l 重新登录 · b 返回',
  pressEnterForMenu: '按 Enter 返回菜单。',
  guidePage: ({ n, m }) => `指南和警告 · 第 ${n} 页，共 ${m} 页`,
  guideNext: 'Enter = 下一页 · b 返回',
  qrGateTooSmall: ({ cols, rows, needCols, needRows }) =>
    `当前窗口为 ${cols} x ${rows}; 二维码需要 ${needCols} x ${needRows}。`,
  qrGateEnlarge: '请放大窗口 (拖动边角)，或按一次 Cmd+减号 缩小文字。',
  qrGateAltWhatsapp: '改用配对码',
  qrGateAltTelegram: '改用短信验证码',
  qrGatePrompt: ({ alt }) =>
    `请放大窗口，然后按 Enter 重试${alt === '' ? '' : `，或输入 c 来${alt}`} (b = 返回): `,
  tgLoginTitle: '登录 Telegram',

  // v0.2.0: live run dashboard, run log, summary, --plain flag.
  dashTitle: ({ file, numbers }) => `正在检查 ${file} · ${numbers} 个号码`,
  dashElapsed: ({ time }) => `已运行 ${time}`,
  dashChecks: ({ done, total }) => `${done}/${total} 项检查`,
  dashFinish: ({ clock, left, app }) => `最早 ${clock} 完成 (还剩 ${left}，最慢: ${app})`,
  dashStopsToday: ({ clock, left, count }) => `约 ${clock} 停止 (还剩 ${left})，余下 ${count} 项改天继续`,
  dashFinishUnknown: '完成时间未知: 没有账号可以检查剩余号码',
  dashDays: ({ days }) => `${days} 天`,
  dashColApp: '应用',
  dashColDone: '已完成',
  dashColYes: '有',
  dashColNotFound: '未找到',
  dashColUnknown: '未知',
  dashColNow: '当前',
  dashWorking: '检查中',
  dashWaiting: '等待轮到',
  dashPacing: ({ left }) => `下一批: ${left} 后`,
  dashLimited: ({ clock }) => `应用限制至 ${clock}`,
  dashCapped: '今日额度用完，明天继续',
  dashResting: ({ clock }) => `休息至 ${clock}`,
  dashDisabled: '无法使用',
  dashDone: '完成',
  dashCounts: ({ yes, notFound, unknown }) => `有 ${yes} · 未找到 ${notFound} · 未知 ${unknown}`,
  dashRoom: ({ list }) => `今日剩余额度: ${list}`,
  dashHintStop: 'Ctrl+C 停止并保存报告 (再次运行会继续)',
  dashHintPower: '请保持电脑开机并接通电源',
  dashStopping: '正在停止: 等待当前批次完成',
  dashDetailsFile: ({ path }) => `日志: ${path}`,
  notifyAccountDisabled: ({ app }) => `${app} 的一个账号已无法使用。其他账号和应用会继续；请查看账号页面。`,
  notifyComplete: ({ done, total }) => `检查完成: ${done}/${total} 项。`,
  notifyDailyCap: ({ done, total }) => `今日额度已用完: 已检查 ${done}/${total} 项。请明天再次运行。`,
  notifyStopped: ({ done, total }) => `检查已停止: 已检查 ${done}/${total} 项。再次运行会继续。`,
  notifyIncomplete: ({ done, total }) => `检查提前结束: 已检查 ${done}/${total} 项。报告中列出了未完成的内容。`,
  progressPercent: ({ percent, done, total }) =>
    `进度 ${percent}% ${done}/${total}`,
  progressEta: ({ time }) => `预计完成 ${time}`,
  progressPacing: ({ time }) => `节奏 ${time}`,
  progressRestingUntil: ({ clock }) => `休息至 ${clock}`,
  summaryDone: ({ time, numbers, unfinished }) =>
    `用时 ${time} · ${numbers} 个号码 · ${unfinished} 个未完成`,
  summaryNumbers: ({ total, valid, invalid }) =>
    `号码: ${total} 个去重 (${valid} 个有效，${invalid} 个无效)`,
  summaryAccountsUsed: ({ list }) => `使用的账号: ${list}`,
  summaryColApp: '应用',
  summaryColYes: 'yes',
  summaryColNotFound: 'not_found',
  summaryColUnknown: 'unknown',
  summaryColSkipped: 'skipped',
  summaryColInvalid: 'invalid',
  summaryColCountry: '国家/地区',
  summaryYesByCountry: '各国家/地区已注册 (yes):',
  summaryStale: ({ apps, count }) =>
    `STALE: ${apps} — ${count} 条 yes/not_found ${count === 1 ? '结果' : '结果'}已超过最大保留期或日期在未来 ` +
    '(见报告中的 <app>_checked_at / <app>_stale): 已保留，未重新确认。',
  summaryFootnote:
    '`not_found` 也可能表示对方隐藏了号码、不允许被搜索；`unknown` = 尚未检查或被限流。',
  cliNoValidNumbers: ({ invalid }) =>
    `没有有效的电话号码 (${invalid} 个无效)；请检查 --column 以及文件中的号码列和国家代码`,
  cliCsvColumn: ({ name }) => `列 "${name}"`,
  cliCsvColumnIndex: ({ index }) => `第 ${index} 列 (无表头行)`,
  cliCsvRead: ({ file, labelled, rows, unique, invalid, duplicates }) =>
    `${file}: 使用 ${labelled}; ${rows} ${rows === 1 ? '行' : '行'}，${unique} 个去重` +
    `${duplicates === 0 ? '' : `，合并了 ${duplicates} ${duplicates === 1 ? '条重复' : '条重复'}`}，${invalid} 个无效`,
  cliReportWritten: ({ path }) => `报告已写入 ${path}`,
  cliInterruptOnce: '收到中断信号: 正在完成当前批次，然后写入报告 (再按一次 Ctrl-C 强制退出)...',
  cliInterruptOnceParallel:
    '收到中断信号: 正在等待进行中的批次，然后写入报告 (再按一次 Ctrl-C 强制退出)...',
  cliInterruptTwice: '第二次中断，立即退出。',
  cliWarnNoValid: ({ reason }) => `警告: ${reason}。上面的报告只列出了无效行。`,
  cliColApp: '应用',
  cliColAccount: '账号',
  cliColState: '状态',
  cliColUsedToday: '今日已用',
  cliColBatchTime: '批次耗时 (平均 / 最近)',
  cliAccountReady: '就绪',
  cliAccountDisabled: ({ reason }) => `已禁用: ${reason}`,
  cliAccountCooling: ({ time }) => `冷却中，至 ${time}`,
  cliNoAccounts: '还没有账号。请先登录 (菜单第 2 项，或运行: phone-app-checker login <app> --account <name>)。',
  cliNoResetState: ({ app, account }) =>
    `没有 ${app} 账号 "${account}" 的已记录状态；无需重置。`,
  cliResetDone: ({ app, account }) =>
    `已清除 ${app} 账号 "${account}" 的冷却和禁用标记。`,
  revealPrompt: 'o = 在 Finder 中显示 · Enter = 菜单',
  revealDone: '报告已在 Finder 中显示。',
  revealFailed: '无法打开 Finder；路径见上方。',
  schNoAccounts: ({ numbers, app }) =>
    `没有账号，${numbers} ${numbers === 1 ? '个号码' : '个号码'}未检查。运行: login ${app} --account <name>`,
  schToCheck: ({ numbers, accounts }) =>
    `将用 ${accounts} ${accounts === 1 ? '个账号' : '个账号'}检查 ${numbers} ${numbers === 1 ? '个号码' : '个号码'}`,
  schFailedBefore: ({ count }) =>
    `${count} ${count === 1 ? '个号码' : '个号码'}在之前的运行中失败: 放到最后逐个检查`,
  schRateLimited: ({ account, time }) => `${account}: 被限流，休息至 ${time}`,
  schBanned: ({ account, reason, app }) =>
    `警告 ${account}: 账号已禁用 (${reason})。修复后运行: login ${app} --account ${account}`,
  schBatchError: ({ account, errors, max, reason }) =>
    `${account}: 错误 (${errors}/${max}): ${reason}`,
  schParked: ({ count, failures }) =>
    `${count} ${count === 1 ? '个号码' : '个号码'}在一次正常的运行中失败了 ${failures} 次；` +
    '本次运行将它们留为 unknown (不会因此让任何账号进入冷却)',
  schDropped: ({ account }) => `${account}: 因反复出错，本次运行剩余时间不再使用`,
  schBatchTimeout: ({ account, count }) =>
    `${account}: 一批 ${count} ${count === 1 ? '个号码' : '个号码'}未及时返回；这些号码保持 unknown 且计入今日上限`,
  schNoUsable: ({ count }) =>
    `没有可用账号 (已禁用或出错)，${count} ${count === 1 ? '个号码' : '个号码'}未检查`,
  schAllBlockedNowait: ({ count }) =>
    `所有账号都在冷却或已达每日上限，${count} ${count === 1 ? '个号码' : '个号码'}未检查 (--no-wait)`,
  schAllResting: ({ time, count }) =>
    `所有账号都在休息；${time} 恢复 (剩 ${count} 个)`,
  schChecked: ({ account, count, left }) =>
    `${account}: 已检查 ${count} 个，剩 ${left} 个`,
  schCloseError: ({ account, reason }) =>
    `${account}: 关闭会话时出错: ${reason}`,
  schStoppedByError: ({ reason }) => `因意外错误停止: ${reason}`,
  runComplete: '全部有结论',
  runNotConclusive: '已结束，但无结论',
  runStopDone: '已完成',
  runStopAborted: '已中断',
  runStopNoAccounts: '无可用账号',
  runStopBlocked: '被阻止',
  runStopAdapterError: '适配器无法加载',
  runKept: ({ count }) => `，${count} 个保留旧结果`,
  runLine: ({ app, needed, attempted, conclusive, inconclusive, kept, remaining, label }) =>
    `${app}: 需要 ${needed}，已尝试 ${attempted}，有结论 ${conclusive}，` +
    `无结论 ${inconclusive}${kept}，无应答 ${remaining} (${label})`,
  runIncomplete: ({ inconclusive, needed }) =>
    `不完整: ${needed} 项检查中有 ${inconclusive} ${needed === 1 ? '项' : '项'}没有新的 yes/not_found 结果。`,
  runNotFinal:
    '报告并非最终结果: 标记为 unknown 的单元格尚未检查，旧的 yes/not_found 可能已过期。',
  runAppLine: ({ app, inconclusive, attempted, conclusive }) =>
    `${app}: ${inconclusive} 项无结论 (已尝试 ${attempted}，有结论 ${conclusive})`,
  runReasonNoAccounts: ({ app }) =>
    `no_accounts: 没有可用的 ${app} 账号 (请登录，或修复被禁用的账号: login ${app} --account <name>)`,
  runReasonAdapterError: ({ app }) => `adapter_error: 无法加载 ${app} 适配器`,
  runReasonAborted: 'aborted: 运行被中断',
  runReasonCooldown: 'cooldown: 所有账号都在限流或出错后休息',
  runReasonDailyCap: 'daily cap: 所有可用账号都已达到每日上限',
  runReasonErrors: ({ count }) => `errors: ${count} ${count === 1 ? '个批次' : '个批次'}失败`,
  runReasonParked: ({ batches, numbers }) =>
    `parked batches: ${batches} ${batches === 1 ? '个批次' : '个批次'}，${numbers} ${numbers === 1 ? '个号码' : '个号码'}，本次运行已放弃`,
  runReasonUnknown: ({ count }) =>
    `unknown answers: ${count} ${count === 1 ? '个号码' : '个号码'}返回了 unknown`,
  runReasonNotReached: 'not_reached: 部分号码未被检查',
  runResumeHint: '再次运行相同命令即可继续 (已完成的号码不会重复检查)。',
  runResumeAt: ({ time }) =>
    `下次恢复: ${time}。届时再次运行相同命令 (已完成的号码不会重复检查)。`,
  themeAuto: '自动 (检测终端)',
  themeDark: '深色',
  themeLight: '浅色',
  themeHighContrast: '高对比度',

  // v0.4.0: report updates, column choice, history counts, account states.
  homeRestingCount: ({ count }) => `${count} 个休息中`,
  homeDisabledCount: ({ count }) => `${count} 个已禁用`,
  homeConfigProblem: ({ reason }) => `配置文件无法使用，因此无法检查或登录: ${reason}`,
  previewColumns: ({ list }) => `列: ${list} (输入编号可改用其他列)`,
  previewPromptNone: '这一列没有可用的电话号码。请输入其他列的编号，或 b = 选择其他文件: ',
  appsOff: '已在配置中关闭',
  appsChoosePromptOn: ({ apps }) => `要用哪些应用检查? (Enter = ${apps}，或用逗号分隔的编号): `,
  appsChooseNumbers: '要用哪些应用检查? (用逗号分隔的编号): ',
  reportPickAnother: '没有做任何更改。请为报告选择其他名称。',
  reportFolderMissing: ({ path }) => `文件夹 ${path} 不存在。是否创建`,
  reportFolderFailed: ({ path }) => `无法创建文件夹 ${path}。请为报告选择其他位置。`,
  reportFolderReadOnly: ({ path }) => `无法写入文件夹 ${path}。请为报告选择其他位置。`,
  reportIsInput: '报告不能覆盖电话号码列表本身。请选择其他名称。',
  reportInDataFolder: '报告不能保存在本程序的数据文件夹中。请选择其他位置。',
  reportPathUnusable: ({ path }) => `不能用作报告文件: ${path}`,
  historyReportChanged: '本次运行之后报告文件已被更改。上面的表格是本次运行自身的结果。',
  historyFromFile: '本次运行由旧版本记录，因此表格显示的是报告文件现在的内容。',
  cliAccountNoSession: '没有会话: 请重新登录',
  cliKeptApps: ({ apps }) => `这次没有检查，但已保存的答案仍保留在报告中: ${apps}`,
  cliReportMoved: ({ path, moved }) => `检查期间 ${path} 被更改，因此保持原样。报告位于 ${moved}`,
  cliReportNotWritten: ({ reason }) => `无法写入报告: ${reason}。答案已保存: 请再次运行相同的检查，或重新生成报告。`,
  finalResumeAt: ({ time }) => `从 ${time} 起可以继续检查。`,
  resetRestingWhy: ({ app, account, time, left }) => `${app} 账号 "${account}" 正在休息，直到 ${time} (还剩 ${left}): 应用要求放慢速度，或最近的查询失败。提前结束休息可能导致账号被封禁。`,
  resetDisabledWhy: ({ app, account, reason }) => `${app} 账号 "${account}" 已禁用: ${reason}。在这里清除标记并不能解封账号: 请先在手机上查看该应用，然后重新登录。`,
  resetLoginInstead: '现在重新登录吗?',
  resetConfirm: '仍要立即再次使用这个账号吗?',
  resetNothing: ({ app, account }) => `${app} 账号 "${account}" 既没有休息也没有被禁用; 没有需要清除的内容。`,
  previewOtherPhones: ({ list }) =>
    `此文件还有其他电话号码列: ${list}。请确认这一列属于已同意的人; 输入编号可切换。`,
  cliOtherPhones: ({ list }) =>
    `此文件还有其他电话号码列: ${list}; 请确认所用的列正确，或用 --column <编号> 切换`,
  reportDiffers: ({ path }) =>
    `文件 ${path} 是包含其他号码的报告，或由其他文件或电话号码列生成。是否覆盖`,
  csvSomeoneElse: ({ name }) =>
    `列 "${name}" 看起来是其他人的号码，而不是客户的。仅当这些人同意被检查时才继续。`,
  previewUndecided: ({ list }) =>
    `无法判断哪一列是要检查的人的号码: ${list}。一列的标题是其他人的号码，另一列也有电话号码。`,
  previewPromptPick: '请输入要检查的列的编号，或 b = 选择其他文件: ',

  // #region home

  // #endregion home

  // #region plan

  // #endregion plan

  // #region excel

  excelLegacy: '这是旧版 Excel 文件 (.xls)，或是有密码保护的 Excel 文件。请用 Excel 打开，如有密码请先取消，再另存为“Excel 工作簿 (.xlsx)”，然后使用该文件。',
  excelNotWorkbook: '这不是本程序能读取的 Excel 工作簿。请用 Excel 打开，另存为“Excel 工作簿 (.xlsx)”，然后使用该文件。',
  excelDamaged: '此 Excel 文件已损坏或不完整。请用 Excel 打开，以新名称另存为“Excel 工作簿 (.xlsx)”，然后使用新文件。',
  excelTooBig: ({ size, limit }) => `此 Excel 文件太大，无法读取: 解压后为 ${size} MB，上限为 ${limit} MB。请只把含电话号码的工作表复制到新文件，或另存为“CSV UTF-8”。`,
  excelTooSpread: '此工作表在列表右侧或下方很远的单元格里有内容，因此太大而无法读取。请只把列表复制到新文件后使用。',
  excelSheetEmpty: ({ sheet }) => `工作表“${sheet}”是空的。`,
  excelSheetMissing: ({ sheet, list }) => `此文件中没有工作表“${sheet}”。现有工作表: ${list}`,
  excelSeveralSheets: ({ list }) => `此文件有多个工作表含电话号码: ${list}。请用 --sheet <名称或编号> 选择一个。`,
  excelHiddenSheets: ({ list }) => `此文件只有隐藏的工作表含电话号码: ${list}。如果这就是您要的列表，请用 --sheet <名称或编号> 选择。`,
  excelTooManyRows: ({ rows, columns, maxRows, maxColumns }) =>
    `结果将有 ${rows} 行、${columns} 列，而一个 Excel 工作表最多容纳 ${maxRows} 行、${maxColumns} 列。请把结果保存为 .csv。`,
  excelFileSheet: ({ file, sheet }) => `${file}，工作表“${sheet}”`,
  excelCutCells: ({ count }) => `${count} 个单元格的文字超过 Excel 上限 (32,767 个字符)，在结果文件中已截短；您自己的文件没有变化。`,
  excelOpenBefore: ({ path }) => `${path} 正在其他程序中打开。请在检查结束前关闭它；否则结果会以其他名称保存在旁边。`,
  excelOpenMoved: ({ path, moved }) => `${path} 正在其他程序中打开，因此保持原样。结果位于 ${moved}`,
  excelCompanionFailed: ({ path, reason }) => `无法写入附带的 CSV 文件 ${path} (${reason})。Excel 结果是完整的。`,
  jobGone: '此次检查已不在历史记录中，无法继续。请用同一文件开始新的检查: 已保存的答案会再次使用。',
  jobContinued: ({ time }) => `继续 ${time} 开始的检查: 在整个列表完成之前，已有答案一直有效。`,
  jobColumnMoved: ({ title }) => `列“${title}”已不在此次检查开始时的位置。请开始新的检查并重新选择列；已保存的答案会再次使用。`,

  xlsxNumber: '标准号码',
  xlsxConsent: '同意',
  xlsxCheckedAt: '检查时间',
  xlsxYes: '有',
  xlsxNotFound: '未找到',
  xlsxUnknown: '不明确',
  xlsxNotApplicable: '不适用',
  xlsxInvalid: '号码错误',
  xlsxPhone: '电话号码',
  xlsxColumn: ({ n }) => `第 ${n} 列`,
  xlsxSheetAll: '全部',
  xlsxSheetApp: ({ app }) => `有 ${app}`,
  xlsxSheetSummary: '汇总',
  xlsxFile: '文件',
  xlsxSourceSheet: '工作表',
  xlsxWrittenAt: '结果写入时间',
  xlsxRowsTotal: '列表行数',
  xlsxRowsCheck: '已检查的不同号码',
  xlsxRowsDuplicate: '号码重复的行',
  xlsxRowsInvalid: '号码错误的行',
  xlsxRowsNoConsent: '未同意的行 (未检查)',
  xlsxApp: '应用',
  xlsxOldAnswers: '其中旧答案',
  xlsxNoteNotFound: '“未找到”并不证明对方没有账号: 对方可能隐藏了号码，不允许被搜索。',
  xlsxNoteUnknown: '“不明确”表示还没有答案: 再次检查同一列表即可重新查询。',
  xlsxNoteOld: '旧答案来自以前的检查，此后可能已有变化。',

  // #endregion excel

  // #region consent

  consentSameColumn: '电话号码列和同意列是同一列。请选择写明谁已同意的那一列。',
  consentColumnMissing: ({ name, list }) => `找不到同意列“${name}”。现有列: ${list}`,
  consentYesIsNo: ({ value }) => `“${value}”表示不同意，不能算作同意。`,
  consentRead: ({ column, yes, no, empty, unclear }) => `同意列“${column}”: 同意 ${yes}，不同意 ${no}，空白 ${empty}，不明确 ${unclear}。只查询明确同意的号码。`,
  consentUnclear: ({ list }) => `不明确的回答，不查询: ${list}。如果它们表示同意，请用 --consent-yes <值> 指定。`,
  consentConflicts: ({ count }) => `${count} 个号码在一行写同意、在另一行写不同意，因此不查询。`,
  consentStored: ({ count }) => `${count} 位未同意的人仍有以前检查保存的答案。这些答案不会显示在此结果中，也不会被删除。`,
  consentNobody: '同意列中没有任何有效号码明确写着同意，因此没有可查询的内容。',
  consentGiven: '已同意',
  consentNotGiven: '未同意',
  consentConflict: '同意情况不一致',

  // #endregion consent

  // #region closing

  // #endregion closing

  // #region accounts

  // #endregion accounts

  // #region settings

  // #endregion settings

  // #region privacy

  // #endregion privacy

  // #region trial

  // #endregion trial

  // #region single check

  // #endregion single check

  // #region errors

  // #endregion errors
} satisfies Catalog;
