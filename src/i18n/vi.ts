import type { Catalog } from './index.ts';

/** Tiếng Việt: the original menu text. */
export const vi = {
  menuCheck: 'Kiểm tra file mới (Excel hoặc CSV)',
  menuAccounts: 'Tài khoản',
  menuHistory: 'Kết quả đã lưu và lịch sử',
  menuGuide: 'Hướng dẫn',
  menuSettings: 'Cài đặt: app, hạn mức, ngôn ngữ, giao diện',
  menuQuit: 'Thoát',
  goodbye: 'Tạm biệt.',

  languageUnknown: ({ input }) => `Không hiểu "${input}". Gõ một số trong danh sách, hoặc mã như en, vi.`,
  languageChanged: ({ language }) => `Ngôn ngữ: ${language}.`,
  languageSaveFailed: 'Không lưu được lựa chọn ngôn ngữ; chỉ áp dụng cho lần chạy này.',

  fileNotFound: ({ path }) => `Không tìm thấy file: ${path}`,
  notAFile: ({ path }) => `Đây không phải là file: ${path}`,
  fileEmpty: ({ path }) => `File này trống: ${path}`,
  fileNoPermission: ({ path }) => `Không đọc được file (không có quyền): ${path}`,
  confirmHintYes: 'C/k; c = có, k = không',
  confirmHintNo: 'c/K; c = có, k = không',
  confirmRetry: 'Hãy gõ c (có) hoặc k (không).',
  answerYes: 'c, co, có, y, yes',
  answerNo: 'k, khong, không, n, no',

  askCsvIntro: 'Kéo file CSV từ Finder thả vào cửa sổ này (hoặc gõ đường dẫn), rồi nhấn Enter.',
  askCsvPrompt: ({ hint }) => `File CSV (${hint}): `,
  askCsvHintBack: 'b = quay lại',
  askCsvHintDefault: ({ path }) => `b = quay lại · Enter = ${path}`,
  askReportPrompt: ({ path }) => `File báo cáo (Enter = ${path}; b = quay lại): `,
  reportExists: ({ path }) => `File ${path} đã có và không phải báo cáo trước đây của danh sách này. Ghi đè và mất nội dung cũ`,

  appsLoggedInHeader: 'Các app đã đăng nhập:',
  appsChoosePrompt: 'Kiểm tra app nào? (Enter = tất cả, hoặc gõ số cách nhau bằng dấu phẩy; b = quay lại): ',
  appSelectionUnknown: ({ token }) => `Không hiểu "${token}". Gõ số ở danh sách trên (ví dụ 1,2) hoặc Enter để chọn tất cả.`,

  commandError: ({ error }) => `Lỗi: ${error}`,
  commandFailed: ({ code }) => `Lệnh không thành công (mã ${code}). Bạn đang ở lại menu.`,
  configUnreadable: ({ reason }) => `Không đọc được cấu hình: ${reason}`,
  configFixHint: ({ file }) => `Mở file ${file} để sửa, rồi chạy phone-app-checker doctor để xem chi tiết.`,

  checkNoAccounts: 'Chưa có tài khoản nào đăng nhập, nên chưa thể kiểm tra.',
  checkLoginNow: 'Đăng nhập một tài khoản ngay bây giờ?',
  checkStarting: ({ apps }) => `Bắt đầu kiểm tra bằng: ${apps}. Có thể mất lâu; nhấn Ctrl+C một lần để dừng và lưu báo cáo.`,
  reportDone: ({ path }) => `Xong. Báo cáo: ${path}`,
  checkSummaryHint: 'Bảng tóm tắt từng app ở ngay phía trên. Mở file báo cáo bằng Excel hoặc Numbers.',
  checkInterrupted: ({ path }) =>
    `Đã dừng giữa chừng. Báo cáo (chưa đầy đủ): ${path}. Chạy lại cùng file CSV để làm tiếp, kết quả đã có được giữ lại.`,

  appNotSetUp: 'chưa thiết lập',
  appLoggedIn: ({ count, names }) => `đã đăng nhập: ${count} tài khoản (${names})`,
  loginAppsHeader: 'Các app:',
  loginAppPrompt: ({ max }) => `Đăng nhập app nào? (số 1-${max}, b = quay lại): `,
  loginUnknown: ({ input, max }) => `Không hiểu "${input}". Gõ một số từ 1 đến ${max}.`,
  askAccountPrompt: ({ name }) => `Tên tài khoản (Enter = ${name}, b = quay lại): `,
  accountNameInvalid: 'Tên chỉ gồm chữ không dấu, số, "-" hoặc "_" (tối đa 32 ký tự, bắt đầu bằng chữ hoặc số).',
  accountExists: ({ account, app }) => `Tài khoản "${account}" của ${app} đã có. Đăng nhập lại sẽ thay phiên đăng nhập cũ.`,
  loginAgainConfirm: 'Vẫn đăng nhập lại?',
  loginDone: ({ app, account }) => `Đã đăng nhập ${app} (tài khoản ${account}).`,
  loginNextStep: 'Bước tiếp theo: chọn 1 ("Kiểm tra file CSV") để tra cứu số điện thoại bằng tài khoản này.',
  hintTelegram: 'Telegram sẽ hỏi: số điện thoại (+84...), mã đăng nhập (không hiện khi gõ), mật khẩu 2 bước nếu có.',
  hintViber: 'Viber cần điện thoại Android nối cáp USB (xem docs/viber-setup.md).',
  hintLine: 'LINE sẽ hướng dẫn trên màn hình (xem docs/line-setup.md).',
  hintThreema: 'Threema sẽ hỏi: Gateway ID (bắt đầu bằng *, 8 ký tự) và mã bí mật của nó (không hiện khi gõ). Xem docs/threema-setup.md.',
  hintMatrix: 'Matrix sẽ hỏi: máy chủ homeserver (Enter = matrix.org), tên đăng nhập và mật khẩu (không hiện khi gõ). Mật khẩu chỉ dùng một lần và không được lưu. Xem docs/matrix-setup.md.',

  loginMethodPrompt: ({ max }) => `Chọn 1-${max} (Enter = 1; b = quay lại): `,
  loginMethodInvalid: ({ max }) => `Hãy gõ một số từ 1 đến ${max}.`,
  loginFailed: ({ app, account }) => `Đăng nhập ${app} (tài khoản ${account}) chưa hoàn tất và chưa lưu gì. Bạn đã quay lại menu: chọn 2 để thử lại.`,
  whatsappMethodIntro: 'Bạn muốn liên kết WhatsApp bằng cách nào?',
  whatsappMethodCode: 'Liên kết bằng số điện thoại: nhập mã 8 ký tự trên điện thoại (nên dùng)',
  whatsappMethodQr: 'Quét mã QR bằng điện thoại',
  whatsappMethodCodeDetail: 'Trên điện thoại: WhatsApp > Cài đặt > Thiết bị đã liên kết > Liên kết bằng số điện thoại',
  whatsappMethodQrDetail: ({ need }) => `Cần cửa sổ ít nhất ${need}`,
  whatsappPhonePrompt: 'Số điện thoại của tài khoản WhatsApp cần liên kết, có mã quốc gia (ví dụ +84901234567; b = quay lại): ',
  whatsappPhoneInvalid: 'Số điện thoại này không hợp lệ. Hãy gõ kèm mã quốc gia, ví dụ +84901234567.',
  telegramMethodIntro: 'Bạn muốn đăng nhập Telegram bằng cách nào?',
  telegramMethodQr: 'Quét mã QR bằng app Telegram trên điện thoại (mặc định)',
  telegramMethodCode: 'Nhập mã đăng nhập Telegram gửi đến, dùng số điện thoại của bạn',
  hintTelegramQr:
    'Telegram sẽ hiện mã QR: trên điện thoại mở Telegram > Cài đặt > Thiết bị > Liên kết thiết bị máy tính, rồi quét. Mật khẩu 2 bước (nếu có) sẽ được hỏi sau khi quét (không hiện khi gõ).',

  telegramIntro: 'Telegram cần api_id và api_hash (lấy một lần, miễn phí):',
  telegramStep1: '1) Mở https://my.telegram.org/apps và đăng nhập bằng số điện thoại của tài khoản dùng để kiểm tra.',
  telegramStep2: '2) Tạo một "application" (tên bất kỳ), rồi chép api_id (một số) và api_hash (32 ký tự gồm chữ và số).',
  telegramStep3: 'Gõ chúng ở dưới. Chúng được lưu trong file cấu hình mà chỉ riêng bạn đọc được.',
  telegramSecretNote: 'api_hash là bí mật: nó không hiện khi gõ và không hiện ở bất kỳ đâu khác; đừng gửi cho ai, đừng dán vào chat.',
  telegramApiIdPrompt: 'api_id (chỉ gồm chữ số; b = quay lại): ',
  telegramApiIdInvalid: 'api_id là một số chỉ gồm chữ số, ví dụ 1234567.',
  telegramApiHashPrompt: 'api_hash (32 ký tự 0-9 và a-f, không hiện khi gõ; b = quay lại): ',
  telegramApiHashInvalid: 'api_hash gồm đúng 32 ký tự là chữ số 0-9 và chữ cái a-f. Hãy chép lại từ my.telegram.org/apps.',
  telegramApiIdLooksLikeHash: 'Đó có vẻ là api_hash (mã dài). api_id là số ngắn hiển thị phía trên nó.',
  telegramApiHashLooksLikeId: 'Đó có vẻ là api_id (số ngắn). api_hash là mã dài 32 ký tự hiển thị phía dưới nó.',
  telegramApiHashLength: ({ count }) => `api_hash bạn gõ có ${count} ký tự; cần đúng 32 ký tự (0-9 và a-f). Hãy chép lại, không thừa ký tự nào trước hoặc sau.`,
  telegramHashAccepted: ({ count }) => `Đã nhận api_hash (${count} ký tự, được giữ kín).`,
  telegramCredentialsSaved: ({ path }) => `Đã lưu api_id và api_hash vào ${path} (api_hash không được hiện ra).`,
  telegramSaveFailed: ({ reason }) => `Không lưu được api_id / api_hash: ${reason}`,
  stepLabel: ({ n, m }) => `Bước ${n}/${m}`,
  tgStepKeys: 'Lấy khóa API Telegram miễn phí (một lần)',
  tgStepSave: 'Lưu khóa',
  tgStepSignIn: 'Quét mã QR (hoặc nhập số điện thoại + mã)',
  tgWhyKeys: 'Vì sao cần khóa? Telegram yêu cầu chúng từ mọi chương trình đăng nhập vào Telegram. Mã QR sẽ hiện ở Bước 3, ngay sau khi khóa được lưu.',
  tgKeysFound: 'Đã tìm thấy khóa API: bước 1 và 2 đã xong.',
  tgFormFields: 'Trong form: "App title" và "Short name" có thể đặt tùy ý (ví dụ "Checker" và "checker1"); "Platform: Other"; để trống các ô còn lại; rồi bấm "Create application".',
  tgOpenPrompt: 'Mở https://my.telegram.org/apps trong trình duyệt ngay bây giờ?',
  tgOpened: 'Đã mở trong trình duyệt. Quay lại cửa sổ này khi bạn có đủ cả hai giá trị.',
  tgOpenFailed: 'Không mở được trình duyệt. Hãy tự mở địa chỉ trên.',
  tgBackHint: 'Gõ b ở bất kỳ câu hỏi nào để quay lại.',
  telegramLinked: ({ who }) => `Đã liên kết tài khoản Telegram: ${who}.`,
  loginStepAccount: 'Đặt tên cho tài khoản này',
  loginStepLink: 'Liên kết tài khoản',
  telegramErrFlood: ({ wait }) => `Telegram yêu cầu bạn đợi ${wait} trước khi thử lại (quá nhiều lần thử). Tài khoản của bạn không có vấn đề gì; hãy thử lại sau.`,
  telegramErrMigrate: 'Telegram đang chuyển số này sang máy chủ khác (PHONE_MIGRATE). Hãy chạy đăng nhập lại; thường lần thứ hai sẽ được.',
  telegramErrPasswordNeeded: 'Tài khoản này có mật khẩu 2 bước (SESSION_PASSWORD_NEEDED). Hãy chạy đăng nhập lại và gõ mật khẩu đó khi được hỏi; mật khẩu không hiện ra.',
  telegramErrPhoneInvalid: 'Telegram không chấp nhận số điện thoại này. Hãy dùng định dạng quốc tế, ví dụ +84901234567.',
  telegramErrCodeInvalid: 'Mã đăng nhập không đúng. Hãy kiểm tra tin nhắn mới nhất từ Telegram rồi thử lại.',
  telegramErrCodeExpired: 'Mã đăng nhập đã hết hạn. Hãy chạy đăng nhập lại để nhận mã mới.',
  telegramErrPasswordInvalid: 'Mật khẩu 2 bước không đúng. Hãy chạy đăng nhập lại và gõ lại.',
  telegramErrApiId: 'Telegram từ chối api_id / api_hash (API_ID_INVALID). Hãy chép lại cả hai giá trị từ https://my.telegram.org/apps, rồi xem docs/telegram-setup.md để thay các giá trị đã lưu.',
  telegramErrBanned: 'Telegram không cho số điện thoại này đăng nhập (bị khóa hoặc chặn bởi Telegram).',
  telegramErrTooMany: 'Telegram tạm chặn các lần đăng nhập tiếp theo cho số này (quá nhiều lần thử). Hãy đợi vài giờ rồi thử lại.',
  telegramErrGeneric: ({ code }) => `Telegram từ chối yêu cầu (${code}). Hãy thử lại sau vài phút; nếu vẫn lặp lại, xem docs/telegram-setup.md.`,
  telegramErrTimeout: ({ seconds }) => `Telegram không trả lời trong ${seconds} giây. Hãy kiểm tra kết nối mạng (một số mạng chặn Telegram) rồi thử lại.`,
  telegramErrDropped: 'Mất kết nối tới Telegram khi đang tra cứu. Lỗi này thường chỉ tạm thời; các số trong lô này tạm thời chưa được kiểm tra.',
  telegramErrSession: ({ account, code }) => `Telegram đã kết thúc phiên đăng nhập này (${code}). Hãy đăng nhập lại: login telegram --account ${account}`,
  telegramErrLimited: ({ code }) => `Telegram đã hạn chế tài khoản này vì tra cứu quá nhiều người (${code}). Hãy để tài khoản nghỉ vài ngày hoặc dùng tài khoản khác`,
  telegramErrThrottled: ({ reason }) => `Telegram đang tạm giới hạn việc tra cứu của tài khoản này (${reason}).`,
  telegramContactsRetry: ({ count, numbers, reason }) => `chưa xóa được ${count} liên hệ tạm (${numbers}): ${reason}. Sẽ thử xóa lại.`,
  telegramContactsLeft: ({ count, numbers, reason }) =>
    `không xóa được ${count} liên hệ tạm (${numbers}): ${reason}. Hãy mở Telegram của tài khoản này và xóa các liên hệ có tên "chk" kèm một con số.`,
  whatsappErrLoggedOut: ({ account }) =>
    `WhatsApp đã đăng xuất thiết bị liên kết này: thiết bị bị gỡ trên điện thoại, hoặc tài khoản bị cấm. Hãy kiểm tra WhatsApp trên điện thoại rồi đăng nhập lại: login whatsapp --account ${account}`,
  whatsappErrForbidden: 'WhatsApp từ chối kết nối (403): tài khoản bị cấm hoặc bị hạn chế. Hãy kiểm tra WhatsApp trên điện thoại trước khi dùng lại',
  whatsappErrReplaced: ({ account }) =>
    `Một chương trình khác đã chiếm phiên đăng nhập WhatsApp này (440). Hãy tắt chương trình đó rồi đăng nhập lại: login whatsapp --account ${account}`,
  whatsappErrThrottled: 'WhatsApp đang tạm giới hạn việc tra cứu của tài khoản này (rate-overlimit).',
  whatsappErrNoAnswers: ({ count }) =>
    `WhatsApp trả về kết quả trống cho cả ${count} số trong lượt này. Thường là do WhatsApp đang giới hạn tài khoản, nên tài khoản sẽ tạm nghỉ; các số này vẫn chưa được kiểm tra.`,
  whatsappErrConnect: 'Kết nối WhatsApp quá thời gian chờ. Lỗi này thường chỉ tạm thời; hãy kiểm tra kết nối mạng.',
  whatsappErrSession: ({ account, code }) => `Phiên đăng nhập WhatsApp đã lưu không dùng được nữa (${code}). Hãy đăng nhập lại: login whatsapp --account ${account}`,
  whatsappErrServer: ({ code }) => `Máy chủ WhatsApp gặp lỗi (${code}). Lỗi này thường chỉ tạm thời; phiên đăng nhập đã lưu vẫn dùng được.`,
  whatsappErrGeneric: ({ reason }) =>
    `Kết nối WhatsApp bị lỗi (${reason}). Hãy kiểm tra kết nối mạng rồi thử lại; nếu vẫn lặp lại, xem docs/whatsapp-setup.md.`,
  whatsappErrNotLinked: ({ account }) => `Chưa đăng nhập WhatsApp: thiết bị này chưa được liên kết với tài khoản nào. Hãy đăng nhập: login whatsapp --account ${account}`,
  whatsappErrPasskey:
    'WhatsApp yêu cầu tài khoản này dùng khóa truy cập (passkey) khi liên kết thiết bị, mà công cụ này chưa hỗ trợ passkey. Thử lại cũng không được: hãy dùng một tài khoản WhatsApp riêng khác.',
  whatsappErrLoginTimeout:
    'Hết thời gian đăng nhập WhatsApp mà thiết bị vẫn chưa được liên kết. Hãy chạy đăng nhập lại và chuẩn bị sẵn điện thoại: WhatsApp > Cài đặt > Thiết bị đã liên kết > Liên kết thiết bị, rồi quét mã (hoặc nhập mã ghép đôi) ngay.',
  whatsappErrLoginRejected:
    'WhatsApp từ chối đăng nhập (401). Nếu dùng mã ghép đôi, hãy kiểm tra số điện thoại (--phone, hoặc "pairingPhone" trong file cấu hình) đúng là số của điện thoại đang liên kết, rồi chạy đăng nhập lại.',
  whatsappErrPhoneFormat: 'Số điện thoại để lấy mã ghép đôi WhatsApp phải ở dạng quốc tế: dấu "+", mã quốc gia, rồi đến số.',
  whatsappErrPhoneMissing: 'Mã ghép đôi WhatsApp cần số điện thoại của tài khoản đang liên kết: hãy thêm --phone <số>.',
  whatsappErrPairingRefused: ({ code }) =>
    `WhatsApp từ chối cấp mã ghép đôi (${code}). Hãy kiểm tra số điện thoại là số đầy đủ, có mã quốc gia, của tài khoản WhatsApp đang liên kết. Nếu số đã đúng, hãy đợi một lúc rồi thử lại, hoặc đăng nhập bằng mã QR.`,
  whatsappSavedCheck: 'Tài khoản này đã có phiên đăng nhập được lưu; đang kiểm tra xem còn dùng được không.',
  whatsappSavedRejected: 'WhatsApp từ chối phiên đăng nhập đã lưu (401): thiết bị liên kết đã bị gỡ. Đã xóa phiên cũ; bắt đầu ghép đôi lại.',
  whatsappSavedReplaced: ({ dir }) =>
    `Một chương trình khác đang dùng phiên đăng nhập WhatsApp này (440). Phiên đã lưu vẫn được giữ. Hãy tắt chương trình kia (hoặc lượt kiểm tra đang chạy) rồi đăng nhập lại; nếu muốn ghép đôi từ đầu, hãy xóa thư mục này trước: ${dir}`,
  whatsappRestarting: 'WhatsApp yêu cầu kết nối lại để hoàn tất ghép đôi; đang kết nối lại.',
  zaloErrLogin: ({ reason }) =>
    `Đăng nhập Zalo chưa hoàn tất (${reason}). Hãy mở Zalo trên điện thoại, xử lý yêu cầu bảo mật nếu có (ví dụ xác nhận mật khẩu), rồi chạy đăng nhập lại.`,
  zaloErrTimeout: ({ seconds }) => `Zalo không trả lời trong ${seconds} giây. Hãy kiểm tra kết nối mạng rồi thử lại.`,
  zaloErrThrottled: ({ reason }) =>
    `Zalo báo tài khoản này đã tìm quá nhiều số điện thoại (${reason}). Hãy để tài khoản nghỉ đến ngày mai và kiểm tra ít số hơn mỗi ngày.`,
  zaloErrSession: ({ account, reason }) =>
    `Zalo từ chối phiên đăng nhập đã lưu (${reason}): tài khoản đã bị đăng xuất hoặc bị khóa. Hãy mở Zalo trên điện thoại để kiểm tra, rồi đăng nhập lại: login zalo --account ${account}`,
  lineEmailPrompt: 'E-mail của tài khoản LINE (b = quay lại): ',
  linePasswordPrompt: 'Mật khẩu LINE (không hiện khi gõ; b = quay lại): ',
  lineErrService:
    'Dịch vụ của LINE đang gặp sự cố (HTTP 404); tài khoản và máy tính của bạn không có vấn đề gì. Đừng quét mã hay đăng nhập lại: việc đó không giúp ích và có thể làm mất phiên đăng nhập còn dùng được. Hãy thử lại sau vài giờ.',
  lineErrNoScan: 'Không có ai quét mã LINE kịp thời. Hãy chạy đăng nhập lại và quét mã bằng app LINE ngay.',
  lineErrPassword: 'LINE không chấp nhận e-mail hoặc mật khẩu. Hãy kiểm tra cả hai trong app LINE (Cài đặt > Tài khoản) rồi chạy đăng nhập lại.',
  lineErrThrottled: ({ reason }) => `LINE đang tạm giới hạn tài khoản này (${reason}). Hãy để tài khoản nghỉ; hôm nay đừng thử lại.`,
  lineErrSession: ({ account, reason }) =>
    `LINE đã đăng xuất hoặc khóa tài khoản này (${reason}). Hãy kiểm tra app LINE trên điện thoại rồi đăng nhập lại: login line --account ${account}`,
  lineErrOutdated: ({ reason }) =>
    `LINE không còn chấp nhận phiên bản phone-app-checker này (${reason}). Hãy cài phiên bản mới nhất trước; đăng nhập lại khi chưa cập nhật sẽ không có tác dụng`,
  lineErrLogin: ({ reason }) =>
    `Đăng nhập LINE chưa hoàn tất (${reason}). Phiên đăng nhập cũ, nếu có, vẫn được giữ. Hãy đợi vài phút rồi thử thêm một lần; nếu vẫn lỗi, xem docs/line-setup.md.`,
  lineSavedUnchecked: ({ reason }) =>
    `LINE đã chấp nhận đăng nhập và phiên đã được lưu, nhưng một bước sau đó bị lỗi (${reason}). Đừng quét lại; hãy kiểm tra thử vài số để xem có dùng được không.`,
  threemaErrNetwork: ({ reason }) => `Không kết nối được tới Threema Gateway (${reason}). Hãy kiểm tra kết nối mạng rồi thử lại.`,
  threemaErrNoSecret: 'Chưa nhập mã bí mật; chưa lưu gì. Hãy chạy đăng nhập lại và dán mã bí mật API lấy từ gateway.threema.ch.',
  threemaErrRejected: 'Threema từ chối Gateway ID hoặc mã bí mật; chưa lưu gì. Hãy chép lại cả hai từ gateway.threema.ch rồi chạy đăng nhập lại.',
  threemaErrHttp: ({ status }) => `Threema Gateway trả về HTTP ${status} khi kiểm tra ID và mã bí mật; chưa lưu gì. Hãy thử lại sau vài phút.`,
  threemaErrSession: ({ account }) => `Threema không còn chấp nhận Gateway ID hoặc mã bí mật đã lưu. Hãy đăng nhập lại: login threema --account ${account}`,
  threemaErrNoCredits: 'Threema báo Gateway ID này đã hết credit. Hãy nạp thêm tại gateway.threema.ch',
  threemaErrThrottled: 'Threema đang tạm giới hạn việc tra cứu của Gateway ID này (HTTP 429).',
  matrixErrNetwork: ({ server, reason }) => `Không kết nối được tới máy chủ Matrix ${server} (${reason}). Hãy kiểm tra địa chỉ và kết nối mạng rồi thử lại.`,
  matrixErrNoInput: 'Chưa nhập tên đăng nhập hoặc mật khẩu; chưa lưu gì. Hãy chạy đăng nhập lại.',
  matrixErrCredentials:
    'Matrix từ chối tên đăng nhập hoặc mật khẩu; chưa lưu gì. Hãy thử đăng nhập vào Element để kiểm tra, rồi chạy đăng nhập lại. Tài khoản chỉ dùng đăng nhập một lần (SSO) không dùng được ở đây.',
  matrixErrTooMany: 'Máy chủ Matrix đang chặn bớt lượt đăng nhập (quá nhiều lần thử); chưa lưu gì. Hãy đợi một giờ rồi thử lại.',
  matrixErrLogin: ({ server, reason }) => `Đăng nhập vào máy chủ Matrix ${server} bị lỗi (${reason}); chưa lưu gì. Hãy kiểm tra địa chỉ máy chủ rồi thử lại sau.`,
  matrixErrIdentity: ({ server, reason }) =>
    `Máy chủ định danh ${server} chưa hoàn tất đăng nhập (${reason}); chưa lưu gì. Hãy thử lại sau; để dùng máy chủ định danh khác, xem docs/matrix-setup.md.`,
  matrixErrTerms: ({ account }) => `Máy chủ định danh Matrix có điều khoản mới cần chấp nhận. Hãy đăng nhập lại để đọc và chấp nhận: login matrix --account ${account}`,
  matrixErrSession: ({ account }) => `Máy chủ định danh Matrix không còn chấp nhận phiên đăng nhập đã lưu. Hãy đăng nhập lại: login matrix --account ${account}`,
  matrixErrLimited: ({ reason }) => `Máy chủ định danh Matrix đang tạm giới hạn việc tra cứu của tài khoản này (${reason}).`,
  spinConnecting: 'Đang kết nối tới Telegram...',
  spinWaitingScan: 'Đang chờ bạn quét mã...',
  keyHintNavigate: '↑↓ di chuyển',
  keyHintSelect: 'Enter chọn',
  keyHintBack: 'Esc hoặc b quay lại',
  keyHintQuit: 'q thoát',
  keyHintRowKey: 'hoặc bấm phím đầu dòng',
  keyHintTick: 'phím cách đánh dấu',
  keyHintDone: 'Enter xong',
  keyHintLogInAgain: 'đăng nhập lại',
  keyHintAddAccount: 'thêm tài khoản',
  keyHintEndRest: 'bỏ giới hạn',
  keyPromptPick: 'Gõ số hoặc chữ ở đầu dòng',
  keyPromptTick: 'Enter = như đã đánh dấu ở trên, hoặc gõ các số muốn chọn, cách nhau bằng dấu phẩy',
  keyPromptUnknown: ({ input }) => `Ở đây không có lựa chọn "${input}".`,
  durationSeconds: ({ count }) => `${count} giây`,
  durationMinutes: ({ count }) => `${count} phút`,
  durationHours: ({ count }) => `${count} giờ`,
  durationHoursMinutes: ({ hours, minutes }) => `${hours} giờ ${minutes} phút`,
  durationDays: ({ count }) => `${count} ngày`,
  durationAbout: ({ time }) => `khoảng ${time}`,
  dayAndTime: ({ day, month, time }) => `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')} ${time}`,
  emptyAccounts: 'Chưa có tài khoản nào đăng nhập. Hãy chọn "Đăng nhập tài khoản app" trước, rồi quay lại đây.',
  loginPickApp: 'Đăng nhập vào app nào?',
  reportSavedTo: ({ path }) => `Đã lưu báo cáo vào ${path}`,
  finalNextOpen: 'Tiếp theo: mở file bằng Excel hoặc Numbers (nhấp đúp vào file).',
  finalNextFinder: ({ command }) => `Để hiện file trong Finder, gõ: ${command}`,
  finalIncomplete: ({ count }) => `INCOMPLETE: báo cáo này KHÔNG phải bản cuối. Lượt kiểm chưa có câu trả lời mới: ${count}.`,
  finalIncompleteNext: 'Chạy lại kiểm tra này với cùng file để tiếp tục; các số đã xong sẽ không được kiểm tra lại.',

  qrPlainNote: 'Mã QR dạng chữ (không có màu). Nếu không quét được, hãy dùng giao diện Terminal nền sáng hoặc Terminal có màu bình thường (không đặt NO_COLOR).',
  qrTooBig: ({ needColumns, needRows, haveColumns, haveRows }) =>
    `Mã QR không vừa cửa sổ này (cần ít nhất ${needColumns} cột x ${needRows} dòng; cửa sổ hiện là ${haveColumns} x ${haveRows}). Hãy phóng to cửa sổ, hoặc nhấn Cmd+dấu trừ để thu nhỏ chữ: mã sẽ được vẽ lại ngay khi vừa.`,
  qrRefreshed: ({ count }) =>
    `Mã QR mới (#${count}). Mã trước đó không còn dùng được. Mã này dùng được khoảng 20 giây, sau đó mã tiếp theo sẽ tự thay thế.`,
  qrFirst: 'Mã này dùng được khoảng 60 giây, sau đó mã mới sẽ tự thay thế.',
  qrRescan: 'WhatsApp yêu cầu mã mới sau khi bạn quét (điện thoại có thể báo lỗi một lần). Hãy quét mã mới này.',
  whatsappQrReconnecting: ({ attempt, max }) => `Kết nối tới WhatsApp bị ngắt trước khi mã được quét. Đang thử lại (${attempt}/${max}).`,
  whatsappQrFailedHint:
    'Mã QR không được? Hãy dùng mã ghép đôi: chọn 2 trong menu, rồi WhatsApp, rồi tùy chọn 1 (hoặc chạy: login whatsapp --method code --phone +84...).',
  whatsappQrTitle: 'Quét mã QR này bằng điện thoại đang dùng tài khoản WhatsApp.',
  whatsappQrSteps: 'Trên điện thoại: WhatsApp > Cài đặt > Thiết bị đã liên kết > Liên kết thiết bị, rồi hướng camera vào mã.',
  whatsappPairingCode: ({ code }) => `Mã ghép đôi: ${code}`,
  whatsappPairingSteps:
    'Trên điện thoại: WhatsApp > Cài đặt > Thiết bị đã liên kết > Liên kết thiết bị > Liên kết bằng số điện thoại, rồi nhập mã này.',
  zaloQrTitle: 'Quét mã QR này bằng app Zalo trên điện thoại.',
  zaloQrSteps: 'Trong Zalo bấm biểu tượng quét mã QR cạnh thanh tìm kiếm, quét mã, rồi xác nhận đăng nhập trên điện thoại.',
  zaloQrFile: ({ path }) => `Cửa sổ này không hiện được mã; hãy quét ảnh này: ${path}`,
  zaloQrOpened: 'Đã mở ảnh mã QR trên máy Mac này.',
  zaloQrScanned: 'Đã quét mã QR. Hãy xác nhận đăng nhập trên điện thoại.',
  zaloQrExpired: ({ attempt, max }) => `Mã QR đã hết hạn. Đang tạo mã mới (${attempt}/${max}).`,
  zaloQrGaveUp: 'Mã QR đã hết hạn quá nhiều lần. Hãy đăng nhập lại.',
  zaloQrDeclined: 'Đăng nhập Zalo đã bị từ chối trên điện thoại.',
  threemaIdPrompt: 'Gateway ID của Threema (8 ký tự, bắt đầu bằng *, ví dụ *ABCDEFG; b = quay lại): ',
  threemaSecretPrompt: 'Mã bí mật API của Threema Gateway (không hiện khi gõ; b = quay lại): ',
  threemaIdInvalid: 'Gateway ID gồm dấu "*" và 7 chữ cái in hoa hoặc chữ số, ví dụ *ABCDEFG. Hãy thử lại.',
  matrixHomeserverPrompt: ({ url }) => `Địa chỉ homeserver Matrix (Enter = ${url}; b = quay lại): `,
  matrixHomeserverInvalid: 'Hãy gõ địa chỉ bắt đầu bằng https://, ví dụ https://matrix.org. Hãy thử lại.',
  matrixUserPrompt: 'Tên đăng nhập Matrix (ví dụ alice, hoặc @alice:matrix.org; b = quay lại): ',
  matrixPasswordPrompt: 'Mật khẩu Matrix (không hiện khi gõ; chỉ dùng một lần, không được lưu; b = quay lại): ',
  matrixTermsIntro: ({ server }) => `Máy chủ định danh ${server} yêu cầu bạn chấp nhận điều khoản trước khi trả lời tra cứu. Đọc tại đây:`,
  matrixTermsPrompt: 'Bạn có chấp nhận các điều khoản này không? (c/k; b = quay lại): ',
  matrixTermsDeclined: 'Điều khoản chưa được chấp nhận; chưa lưu gì.',
  telegramPhonePrompt: 'Số điện thoại Telegram (dạng quốc tế, ví dụ +84901234567; b = quay lại): ',
  telegramCodePrompt: 'Mã đăng nhập Telegram gửi đến (không hiện khi gõ; b = quay lại): ',
  telegramPasswordPrompt: 'Mật khẩu xác minh 2 bước (không hiện khi gõ; b = quay lại): ',
  telegramInvalidCode: 'Mã không đúng, hãy thử lại.',
  telegramInvalidPassword: 'Mật khẩu không đúng, hãy thử lại.',
  telegramQrTitle: 'Quét mã QR này bằng app Telegram trên điện thoại.',
  telegramQrSteps: 'Trên điện thoại: Telegram > Cài đặt > Thiết bị > Liên kết thiết bị máy tính, rồi quét mã. Mã được đổi khoảng 30 giây một lần.',
  telegramQrTimeout: 'Không ai quét mã QR kịp lúc. Hãy đăng nhập lại.',
  lineQrTitle: 'Quét mã QR này bằng app LINE trên điện thoại đang dùng tài khoản.',
  lineQrUrl: ({ url }) => `(hoặc mở: ${url})`,
  linePin: ({ pin }) => `Nhập mã PIN ${pin} trên điện thoại để xác nhận đăng nhập.`,

  reportIntro: 'Dựng lại báo cáo từ kết quả đã lưu (không kiểm tra thêm gì).',

  settingsTitle: 'Cài đặt',
  settingsTheme: ({ mode }) => `Giao diện: ${mode}`,
  settingsThemeSaved: 'Đã lưu giao diện vào file cấu hình.',
  settingsSaveFailed: ({ reason }) => `Không lưu được cài đặt (${reason}); chỉ áp dụng cho lần chạy này.`,
  settingsLanguage: ({ language }) => `Ngôn ngữ: ${language}`,
  settingsLanguageChoose: 'chọn ngôn ngữ',
  settingsRecents: 'Ghi nhớ file gần đây',
  settingsRecentsOn: 'bật',
  settingsRecentsOff: 'tắt',
  settingsRecentsClear: 'Enter = xóa danh sách và ngừng ghi nhớ file',
  settingsDataDir: ({ path }) => `Thư mục dữ liệu: ${path}`,
  settingsConfigFile: ({ path }) => `File cấu hình: ${path}`,
  settingsPrompt: ({ max }) => `Cài đặt cần đổi (1-${max}, Enter = quay lại): `,

  historyTitle: 'LỊCH SỬ KIỂM TRA',
  historyRow: ({ when, csv, appCount, rows, report }) =>
    `${when} · ${csv} · ${appCount} app · ${rows} dòng · ${report}`,
  historyPrompt: ({ max }) => `Lần kiểm tra cần mở (1-${max}, Enter = quay lại): `,
  historyReportMissing: 'File báo cáo không còn hoặc không đọc được.',
  historyLogMissing: 'Không còn nhật ký của lần chạy này.',
  historyEmpty: 'Chưa chạy lần kiểm tra nào. Lịch sử liệt kê 20 lần gần nhất.',

  // v0.2.0: file gần đây, xem trước CSV, checklist, cổng QR, tác vụ tài khoản, trang hướng dẫn.
  accountsWord: ({ count }) => (count === 1 ? '1 tài khoản' : `${count} tài khoản`),
  pickCsvTitle: 'Chọn danh sách số điện thoại (CSV)',
  pickCsvDrag: 'Kéo file CSV từ Finder thả vào cửa sổ này, hoặc chọn file đã dùng gần đây.',
  pickCsvType: 'Gõ hoặc dán đường dẫn',
  pickCsvRecentHint: 'một số trong danh sách, hoặc b = quay lại',
  recentClear: 'xóa danh sách và ngừng ghi nhớ file',
  recentConfirm: 'Xóa danh sách file gần đây và ngừng ghi nhớ?',
  recentCleared: 'Đã xóa danh sách file gần đây; đã tắt ghi nhớ.',
  recentMissing: 'không còn',
  recentWhenJustNow: 'vừa xong',
  recentWhenMinutes: ({ count }) => `${count} phút trước`,
  recentWhenHours: ({ count }) => `${count} giờ trước`,
  recentWhenYesterday: 'hôm qua',
  previewTitle: ({ name, column }) => `${name} · cột số điện thoại "${column}"`,
  previewCounts: ({ rows, usable, unusable }) => `${rows} dòng · ${usable} số dùng được · ${unusable} không dùng được`,
  previewUnusable: ({ examples }) => `Không dùng được, ví dụ: ${examples} (vẫn ghi vào báo cáo)`,
  previewCountries: ({ list }) => `Quốc gia: ${list}`,
  previewPrompt: 'Dùng file này? (Enter = tiếp tục, b = chọn file khác): ',
  appsTitle: 'Kiểm tra app nào?',
  appsPickNone: 'Hãy đánh dấu ít nhất một app bằng phím cách.',
  accountsTitle: 'Tài khoản',
  pressEnterForMenu: 'Nhấn Enter để về menu.',
  qrGateTooSmall: ({ cols, rows, needCols, needRows }) => `Cửa sổ này là ${cols} x ${rows}; mã cần ${needCols} x ${needRows}.`,
  qrGateEnlarge: 'Phóng to cửa sổ (kéo một góc), hoặc nhấn Cmd+dấu trừ một lần để thu nhỏ chữ.',
  qrGateAltWhatsapp: 'dùng mã ghép đôi thay thế',
  qrGateAltTelegram: 'dùng mã đăng nhập theo số điện thoại thay thế',
  qrGatePrompt: ({ alt }) => `Phóng to cửa sổ rồi nhấn Enter để thử lại${alt === '' ? '' : `, hoặc gõ c để ${alt}`} (b = quay lại): `,
  tgLoginTitle: 'Đăng nhập Telegram',

  // v0.2.0: live run dashboard, run log, summary, --plain flag.
  dashTitle: ({ file, numbers }) => `Đang kiểm tra ${file} · ${numbers} số`,
  dashElapsed: ({ time }) => `đã chạy ${time}`,
  dashChecks: ({ done, total }) => `${done}/${total} lượt`,
  dashFinish: ({ clock, left, app }) => `Sớm nhất xong ${clock} (còn ${left}, chờ ${app})`,
  dashStopsToday: ({ clock, left, count }) => `Dừng khoảng ${clock} (còn ${left}), để lại ${count} lượt cho hôm khác`,
  dashFinishUnknown: 'Chưa biết khi nào xong: không có tài khoản nào kiểm tra tiếp được',
  dashColApp: 'ỨNG DỤNG',
  dashColDone: 'XONG',
  dashColYes: 'CÓ',
  dashColNotFound: 'KHÔNG THẤY',
  dashColUnknown: 'CHƯA RÕ',
  dashColNow: 'HIỆN TẠI',
  dashWorking: 'đang kiểm tra',
  dashWaiting: 'chờ đến lượt',
  dashPacing: ({ left }) => `lượt sau: ${left}`,
  dashLimited: ({ clock }) => `app giới hạn tới ${clock}`,
  dashCapped: 'hết hạn mức, mai tiếp',
  dashResting: ({ clock }) => `nghỉ tới ${clock}`,
  dashDisabled: 'không dùng được',
  dashDone: 'xong',
  dashCounts: ({ yes, notFound, unknown }) => `có ${yes} · không thấy ${notFound} · chưa rõ ${unknown}`,
  dashRoom: ({ list }) => `Hôm nay còn: ${list}`,
  dashHintStop: 'Ctrl+C dừng và lưu báo cáo (chạy lại sẽ làm tiếp)',
  dashHintPower: 'giữ máy mở, cắm điện',
  dashStopping: 'Đang dừng, chờ đợt hiện tại xong',
  dashDetailsFile: ({ path }) => `Nhật ký: ${path}`,
  notifyAccountDisabled: ({ app }) => `Một tài khoản ${app} không dùng được nữa. Các tài khoản và app khác vẫn chạy tiếp; xem mục Tài khoản.`,
  notifyComplete: ({ done, total }) => `Đã kiểm tra xong: ${done}/${total} lượt.`,
  notifyDailyCap: ({ done, total }) => `Hết hạn mức hôm nay: đã kiểm ${done}/${total} lượt. Ngày mai chạy lại để làm tiếp.`,
  notifyStopped: ({ done, total }) => `Đã dừng: đã kiểm ${done}/${total} lượt. Chạy lại để làm tiếp.`,
  notifyIncomplete: ({ done, total }) => `Kết thúc sớm: đã kiểm ${done}/${total} lượt. Báo cáo cho biết còn thiếu gì.`,
  progressPercent: ({ percent, done, total }) =>
    `tiến độ ${percent}% ${done}/${total}`,
  progressRestingUntil: ({ clock }) => `nghỉ đến ${clock}`,
  summaryDone: ({ time, numbers, unfinished }) =>
    `Xong trong ${time} · ${numbers} số · ${unfinished} chưa xong`,
  summaryNumbers: ({ total, valid, invalid }) =>
    `Số điện thoại: ${total} duy nhất (${valid} hợp lệ, ${invalid} không hợp lệ)`,
  summaryAccountsUsed: ({ list }) => `Tài khoản đã dùng: ${list}`,
  summaryColApp: 'ứng dụng',
  summaryColYes: 'yes',
  summaryColNotFound: 'not_found',
  summaryColUnknown: 'unknown',
  summaryColSkipped: 'skipped',
  summaryColInvalid: 'invalid',
  summaryColCountry: 'quốc gia',
  summaryYesByCountry: 'Đã đăng ký (yes) theo quốc gia:',
  summaryStale: ({ apps, count }) =>
    `STALE: ${apps} — ${count} ${count === 1 ? 'kết quả' : 'kết quả'} yes/not_found cũ hơn tuổi tối đa hoặc có ngày ở tương lai ` +
    '(xem <app>_checked_at / <app>_stale trong báo cáo): được giữ lại, không xác nhận lại.',
  summaryFootnote:
    '`not_found` cũng có thể nghĩa là người đó ẩn số điện thoại khỏi tìm kiếm; `unknown` = chưa kiểm tra hoặc bị giới hạn tần suất.',
  cliNoValidNumbers: ({ invalid }) =>
    `không có số điện thoại hợp lệ (${invalid} không hợp lệ); hãy kiểm tra --column, cột số điện thoại trong tệp và mã quốc gia`,
  cliCsvColumn: ({ name }) => `cột "${name}"`,
  cliCsvColumnIndex: ({ index }) => `cột ${index} (không có hàng tiêu đề)`,
  cliCsvRead: ({ file, labelled, rows, unique, invalid, duplicates }) =>
    `${file}: dùng ${labelled}; ${rows} ${rows === 1 ? 'hàng' : 'hàng'}, ${unique} duy nhất` +
    `${duplicates === 0 ? '' : `, gộp ${duplicates} ${duplicates === 1 ? 'bản trùng' : 'bản trùng'}`}, ${invalid} không hợp lệ`,
  cliReportWritten: ({ path }) => `Đã ghi báo cáo vào ${path}`,
  cliInterruptOnce: 'Đã nhận lệnh ngắt: đang hoàn tất đợt hiện tại rồi ghi báo cáo (nhấn Ctrl-C lần nữa để buộc thoát)...',
  cliInterruptOnceParallel:
    'Đã nhận lệnh ngắt: đang chờ các đợt đang chạy rồi ghi báo cáo (nhấn Ctrl-C lần nữa để buộc thoát)...',
  cliInterruptTwice: 'Ngắt lần thứ hai, thoát ngay.',
  cliWarnNoValid: ({ reason }) => `CẢNH BÁO: ${reason}. Báo cáo trên chỉ liệt kê các hàng không hợp lệ.`,
  cliColApp: 'ứng dụng',
  cliColAccount: 'tài khoản',
  cliColState: 'trạng thái',
  cliColUsedToday: 'đã dùng hôm nay',
  cliColBatchTime: 'thời gian đợt (TB / gần nhất)',
  cliAccountReady: 'sẵn sàng',
  cliAccountDisabled: ({ reason }) => `VÔ HIỆU: ${reason}`,
  cliAccountCooling: ({ time }) => `đang nghỉ đến ${time}`,
  cliNoAccounts: 'Chưa có tài khoản nào. Hãy đăng nhập trước (mục menu 2, hoặc chạy: phone-app-checker login <app> --account <name>).',
  cliNoResetState: ({ app, account }) =>
    `Không có trạng thái đã ghi cho tài khoản "${account}" của ${app}; không có gì để đặt lại.`,
  cliResetDone: ({ app, account }) =>
    `Đã xóa cooldown và cờ disabled cho tài khoản "${account}" của ${app}.`,
  revealPrompt: 'o = hiện trong Finder · Enter = menu',
  revealDone: 'Báo cáo đã được hiển thị trong Finder.',
  revealFailed: 'Không mở được Finder; đường dẫn ở phía trên.',
  schNoAccounts: ({ numbers, app }) =>
    `không có tài khoản, ${numbers} ${numbers === 1 ? 'số' : 'số'} chưa được kiểm tra. Chạy: login ${app} --account <name>`,
  schToCheck: ({ numbers, accounts }) =>
    `${numbers} ${numbers === 1 ? 'số' : 'số'} cần kiểm tra với ${accounts} ${accounts === 1 ? 'tài khoản' : 'tài khoản'}`,
  schFailedBefore: ({ count }) =>
    `${count} ${count === 1 ? 'số' : 'số'} thất bại ở lần chạy trước: kiểm tra chúng sau cùng, từng số một`,
  schRateLimited: ({ account, time }) => `${account}: bị giới hạn tần suất, nghỉ đến ${time}`,
  schBanned: ({ account, reason, app }) =>
    `CẢNH BÁO ${account}: tài khoản disabled (${reason}). Khắc phục rồi chạy: login ${app} --account ${account}`,
  schBatchError: ({ account, errors, max, reason }) =>
    `${account}: lỗi (${errors}/${max}): ${reason}`,
  schParked: ({ count, failures }) =>
    `${count} ${count === 1 ? 'số' : 'số'} thất bại ${failures} lần trong một lần chạy vốn bình thường; ` +
    'để chúng ở trạng thái unknown trong lần chạy này (không tài khoản nào bị cooldown vì việc này)',
  schDropped: ({ account }) => `${account}: bị loại khỏi phần còn lại của lần chạy này sau nhiều lỗi lặp lại`,
  schBatchTimeout: ({ account, count }) =>
    `${account}: một đợt ${count} ${count === 1 ? 'số' : 'số'} không phản hồi kịp thời; các số đó vẫn ở trạng thái unknown và tính vào hạn mức hôm nay`,
  schNoUsable: ({ count }) =>
    `không còn tài khoản dùng được (bị disabled hoặc lỗi), ${count} ${count === 1 ? 'số' : 'số'} chưa kiểm tra`,
  schAllBlockedNowait: ({ count }) =>
    `tất cả tài khoản đang cooldown hoặc đã đạt hạn mức ngày, ${count} ${count === 1 ? 'số' : 'số'} chưa kiểm tra (--no-wait)`,
  schAllResting: ({ time, count }) =>
    `tất cả tài khoản đang nghỉ; tiếp tục lúc ${time} (còn ${count} số)`,
  schChecked: ({ account, count, left }) =>
    `${account}: đã kiểm ${count}, còn ${left}`,
  schCloseError: ({ account, reason }) =>
    `${account}: lỗi khi đóng phiên: ${reason}`,
  schStoppedByError: ({ reason }) => `dừng do lỗi không mong đợi: ${reason}`,
  runComplete: 'tất cả đều kết luận',
  runNotConclusive: 'đã xong, CHƯA kết luận',
  runStopDone: 'đã xong',
  runStopAborted: 'bị ngắt',
  runStopNoAccounts: 'không có tài khoản dùng được',
  runStopBlocked: 'bị chặn',
  runStopAdapterError: 'không tải được adapter',
  runKept: ({ count }) => `, ${count} giữ kết quả cũ`,
  runLine: ({ app, needed, attempted, conclusive, inconclusive, kept, remaining, label }) =>
    `${app}: cần ${needed}, đã thử ${attempted}, kết luận ${conclusive}, ` +
    `chưa kết luận ${inconclusive}${kept}, không trả lời ${remaining} (${label})`,
  runIncomplete: ({ inconclusive, needed }) =>
    `INCOMPLETE: ${inconclusive} trong ${needed} ${needed === 1 ? 'lượt kiểm' : 'lượt kiểm'} chưa có câu trả lời yes/not_found mới.`,
  runNotFinal:
    'Báo cáo CHƯA phải bản cuối: các ô ghi unknown là chưa kiểm tra, và kết quả yes/not_found cũ có thể đã lỗi thời.',
  runAppLine: ({ app, inconclusive, attempted, conclusive }) =>
    `${app}: ${inconclusive} chưa kết luận (${attempted} đã thử, ${conclusive} kết luận)`,
  runReasonNoAccounts: ({ app }) =>
    `no_accounts: không có tài khoản ${app} nào dùng được (đăng nhập, hoặc sửa một tài khoản disabled: login ${app} --account <name>)`,
  runReasonAdapterError: ({ app }) => `adapter_error: không tải được adapter ${app}`,
  runReasonAborted: 'aborted: lần chạy đã bị ngắt',
  runReasonCooldown: 'cooldown: mọi tài khoản đang nghỉ sau khi bị giới hạn tần suất hoặc gặp lỗi',
  runReasonDailyCap: 'daily cap: mọi tài khoản dùng được đã đạt giới hạn ngày',
  runReasonErrors: ({ count }) => `errors: ${count} ${count === 1 ? 'đợt' : 'đợt'} thất bại`,
  runReasonParked: ({ batches, numbers }) =>
    `parked batches: ${batches} ${batches === 1 ? 'đợt' : 'đợt'}, ${numbers} ${numbers === 1 ? 'số' : 'số'}, đã bỏ qua cho lần chạy này`,
  runReasonUnknown: ({ count }) =>
    `unknown answers: ${count} ${count === 1 ? 'số' : 'số'} trả về unknown`,
  runReasonNotReached: 'not_reached: một số số chưa được kiểm tra',
  runResumeHint: 'Chạy lại đúng lệnh đó để tiếp tục (các số đã xong sẽ không bị lặp lại).',
  runResumeAt: ({ time }) =>
    `Lần tiếp tục tiếp theo: ${time}. Chạy lại đúng lệnh đó vào lúc đó (các số đã xong sẽ không bị lặp lại).`,
  themeAuto: 'Tự động (theo terminal)',
  themeDark: 'Tối',
  themeLight: 'Sáng',
  themeHighContrast: 'Tương phản cao',

  // v0.4.0: report updates, column choice, history counts, account states.
  previewColumns: ({ list }) => `Các cột: ${list} (gõ số để dùng cột khác)`,
  previewPromptNone: 'Cột này không có số điện thoại nào dùng được. Gõ số của cột khác, hoặc b = chọn file khác: ',
  appsOff: 'đang tắt trong cấu hình',
  appsChoosePromptOn: ({ apps }) => `Kiểm tra app nào? (Enter = ${apps}, hoặc gõ số cách nhau bằng dấu phẩy; b = quay lại): `,
  appsChooseNumbers: 'Kiểm tra app nào? (gõ số cách nhau bằng dấu phẩy; b = quay lại): ',
  reportPickAnother: 'Chưa có gì thay đổi. Hãy chọn tên khác cho báo cáo.',
  reportFolderMissing: ({ path }) => `Chưa có thư mục ${path}. Tạo thư mục này`,
  reportFolderFailed: ({ path }) => `Không tạo được thư mục ${path}. Hãy chọn chỗ khác để lưu báo cáo.`,
  reportFolderReadOnly: ({ path }) => `Không ghi được vào thư mục ${path}. Hãy chọn chỗ khác để lưu báo cáo.`,
  reportIsInput: 'Báo cáo không được ghi đè lên chính danh sách số điện thoại. Hãy chọn tên khác.',
  reportInDataFolder: 'Không lưu báo cáo trong thư mục dữ liệu của chương trình được. Hãy chọn chỗ khác.',
  reportPathUnusable: ({ path }) => `Không dùng được đường dẫn này làm file báo cáo: ${path}`,
  historyReportChanged: 'File báo cáo đã thay đổi sau lần chạy này. Bảng ở trên là kết quả của chính lần chạy đó.',
  historyFromFile: 'Lần chạy này do phiên bản cũ ghi lại, nên bảng cho thấy nội dung hiện tại của file báo cáo.',
  cliAccountNoSession: 'mất phiên đăng nhập: hãy đăng nhập lại',
  cliKeptApps: ({ apps }) => `Lần này không kiểm tra, nhưng kết quả đã lưu vẫn được giữ trong báo cáo: ${apps}`,
  cliReportMoved: ({ path, moved }) => `${path} đã bị thay đổi trong lúc kiểm tra nên được giữ nguyên. Báo cáo nằm ở ${moved}`,
  cliReportNotWritten: ({ reason }) =>
    `Không ghi được báo cáo: ${reason}. Kết quả đã được lưu: hãy chạy lại đúng lần kiểm tra này, hoặc dựng lại báo cáo.`,
  finalResumeAt: ({ time }) => `Có thể kiểm tra tiếp từ ${time}.`,
  resetRestingWhy: ({ app, account, time, left }) =>
    `Tài khoản "${account}" của ${app} đang nghỉ đến ${time} (còn ${left}): app đã yêu cầu chậm lại, hoặc các lượt kiểm gần nhất bị lỗi. Bỏ qua thời gian nghỉ có thể khiến tài khoản bị khóa.`,
  resetDisabledWhy: ({ app, account, reason }) =>
    `Tài khoản "${account}" của ${app} đang bị vô hiệu: ${reason}. Xóa dấu này ở đây không mở khóa được tài khoản: hãy mở app trên điện thoại để xem, rồi đăng nhập lại.`,
  resetLoginInstead: 'Đăng nhập lại ngay bây giờ?',
  resetConfirm: 'Vẫn dùng lại tài khoản này ngay?',
  previewOtherPhones: ({ list }) =>
    `File này còn có cột số điện thoại khác: ${list}. Hãy chắc chắn đây là cột của những người đã đồng ý; gõ số để đổi cột.`,
  cliOtherPhones: ({ list }) =>
    `file này còn có cột số điện thoại khác: ${list}; hãy chắc chắn đã đúng cột, hoặc đổi bằng --column <số>`,
  reportDiffers: ({ path }) =>
    `File ${path} là báo cáo có số khác, hoặc được tạo từ file hay cột số điện thoại khác. Ghi đè`,
  csvSomeoneElse: ({ name }) =>
    `Cột "${name}" có vẻ là số của người khác, không phải của khách hàng. Chỉ tiếp tục nếu những người này đã đồng ý cho kiểm tra.`,
  previewUndecided: ({ list }) =>
    `Không rõ cột nào chứa số của những người cần kiểm tra: ${list}. Một cột có tên là số của người khác, cột còn lại cũng có số điện thoại.`,
  previewPromptPick: 'Gõ số của cột cần kiểm tra, hoặc b = chọn file khác: ',

  // #region home
  menuSingle: 'Kiểm nhanh 1 số',
  menuTrial: 'Chạy thử với các số đã biết đáp án',
  menuPrivacy: 'Dữ liệu cá nhân: xóa một người, dọn kết quả cũ',

  homeAttention: ({ count }) => `${count} cần xử lý`,
  homeLeftToday: ({ left, cap }) => `hôm nay còn ${left}/${cap} số`,
  homeUsedUp: ({ time }) => `hết hạn mức hôm nay, tra tiếp được từ ${time}`,
  homeLimited: ({ time }) => `bị giới hạn đến ${time}`,
  homeBlocked: 'bị khóa hoặc đăng xuất, bấm 3 để xử lý',
  homeLoggedOut: 'mất đăng nhập, bấm 3 để đăng nhập lại',
  homeSomeLimited: ({ count }) => `${count} bị giới hạn`,
  homeNotSetUp: ({ apps }) => `chưa có tài khoản: ${apps}`,
  homeNoAccount: 'Chưa có tài khoản nào đăng nhập nên chưa kiểm tra được số nào.',
  homeNoAccountNext: 'Bấm 3 để đăng nhập tài khoản, hoặc H để đọc hướng dẫn trước.',
  homeContinue: ({ file }) => `Làm tiếp ${file}`,
  homeJobLeft: ({ count }) => `còn ${count} lượt`,
  homeJobWrite: 'chỉ còn ghi file kết quả',
  homeJobChanged: 'file đã thay đổi',
  homeJobChangedMore: 'File đã được sửa sau lần chạy trước. Bạn sẽ xem lại kế hoạch trước khi chương trình tra số.',
  homeJobReading: 'Làm tiếp lần kiểm tra còn dở (đang đọc danh sách...)',
  homeJobMissing: ({ file, folder, left }) =>
    `Chưa làm tiếp được ${file} (${left}): file không còn ở ${folder}. Hãy đưa file về chỗ cũ để làm tiếp.`,
  homeConfigProblem: 'Không đọc được file cài đặt, chưa kiểm tra được số nào.',
  homeConfigFix: ({ file }) => `Cách sửa: mở ${file}, sửa chỗ nêu trên rồi lưu file.`,
  homeConfigReset: ({ retry }) =>
    `Hoặc đổi tên file đó rồi chọn "${retry}": chương trình tạo file mới. Tài khoản vẫn còn, chỉ phải nhập lại khóa API của Telegram.`,
  homeConfigRetry: 'Đọc lại file cài đặt',
  homeConfigShow: 'Hiện file trong thư mục',
  homeConfigShowFailed: 'Không mở được thư mục. Chỗ để file có ghi trên màn hình này.',

  languageNow: 'đang dùng',
  languageLater: 'Có thể đổi bất cứ lúc nào: bấm L ở màn hình chính.',
  languageKeep: ({ language }) => `Esc giữ ${language}`,

  welcomeTitle: 'Chào mừng bạn đến với Phone App Checker',
  welcomeWhat: 'Chương trình cho biết những người trong danh sách của bạn đang dùng app nhắn tin nào.',
  welcomeStepLogin: '1. Đăng nhập một tài khoản dành riêng cho việc này (Telegram, WhatsApp, Zalo...).',
  welcomeStepFile: '2. Đưa vào file Excel có số của những người đã đồng ý.',
  welcomeStepResult: '3. Nhận lại file Excel mới: đủ các cột của bạn, thêm một cột cho mỗi app.',
  welcomeOnlyAsks: 'Chương trình chỉ tra số, không nhắn tin, không gọi, không kết bạn với ai.',
  welcomeLogin: 'Đăng nhập tài khoản đầu tiên',
  welcomeGuide: 'Đọc hướng dẫn trước',
  welcomeMenu: 'Vào màn hình chính',
  welcomeKeyMenu: 'Esc về màn hình chính',

  guideTitle: 'Hướng dẫn',
  guidePage: ({ n, m }) => `trang ${n}/${m}`,
  guideNext: 'Trang sau',
  guidePrevious: 'Trang trước',
  guideDone: 'Đóng hướng dẫn',
  guideStart: 'Cách dùng',
  guideStartWhat: 'Bạn đưa vào một file Excel hoặc CSV có cột số điện thoại. Chương trình hỏi từng app xem số nào có tài khoản.',
  guideStartLogin: '1. Bấm 3 để đăng nhập ít nhất một tài khoản.',
  guideStartCheck: '2. Bấm 1, kéo file vào cửa sổ này, xem kế hoạch rồi bắt đầu.',
  guideStartResult: '3. Mở file kết quả: file Excel có đủ các dòng và cột của bạn, thêm một cột cho mỗi app. File gốc không bị thay đổi.',
  guideConsent: 'Chỉ tra người đã đồng ý',
  guideConsentText: 'Chỉ kiểm tra số của những người đã đồng ý. Chương trình không tự biết ai đã đồng ý.',
  guideConsentColumn: 'Nếu file có cột ghi câu trả lời của họ, hãy chọn cột đó làm cột đồng ý: khi đó chỉ những dòng ghi rõ là có mới được tra.',
  guidePlan: 'Kế hoạch và hạn mức mỗi ngày',
  guidePlanText: 'Kế hoạch cho biết sẽ tra bao nhiêu số và sớm nhất khi nào xong. Chương trình chưa hỏi app nào trước khi bạn bấm bắt đầu.',
  guidePlanLimit: 'Mỗi tài khoản chỉ tra một số lượng nhất định mỗi ngày và nghỉ giữa các lượt, để ít bị khóa hơn.',
  guidePlanContinue: 'Hết hạn mức hôm nay, chương trình lưu kết quả rồi dừng, trừ khi bạn chọn chờ. Hôm sau bấm C để làm tiếp.',
  guideAnswers: 'Kết quả nghĩa là gì',
  guideAnswerYes: ({ answer }) => `"${answer}": app báo số này có tài khoản.`,
  guideAnswerNotFound: ({ answer }) => `"${answer}": app không tìm ra số này. Người đó vẫn có thể đang dùng app nhưng đã ẩn số.`,
  guideAnswerUnknown: ({ answer }) => `"${answer}": chưa có câu trả lời. Kiểm tra lại đúng file đó để hỏi thêm lần nữa.`,
  guideAnswerScope: 'Zalo chỉ tra số Việt Nam (+84). LINE chỉ có ích với số Hồng Kông, Nhật Bản, Hàn Quốc, Đài Loan và Thái Lan.',
  guideAnswerTrial: 'Muốn biết app trả lời có đúng không, bấm 5 để thử với các số bạn đã biết đáp án.',
  guideAccounts: 'Dùng tài khoản phụ',
  guideAccountsText:
    'Hãy dùng SIM và tài khoản dành riêng cho việc này, đừng dùng tài khoản cá nhân hay tài khoản đang nhắn tin với khách. Các app không muốn bị tra số hàng loạt nên có thể giới hạn hoặc khóa hẳn tài khoản.',
  guideBlocked: 'Khi tài khoản không dùng được',
  guideBlockedLimited: 'Bị giới hạn: cứ để yên. Tài khoản dùng lại được từ giờ ghi ở màn hình chính.',
  guideBlockedOut:
    'Bị khóa hoặc đăng xuất: mở app trên điện thoại để xem lý do. Nếu ở đó vẫn dùng được, bấm 3 để đăng nhập lại. Nếu không, gỡ tài khoản khỏi đây và dùng tài khoản phụ khác.',
  guideData: 'Dữ liệu cá nhân',
  guideDataText: 'Kết quả và phần đăng nhập chỉ lưu trên máy này. Các app vẫn nhận được những số bạn tra. Khi có người yêu cầu xóa, bấm 6.',
  // #endregion home

  // #region plan

  planNothingAsked: 'Chưa tra số nào. Nếu chạy, chương trình sẽ làm như sau:',
  planRows: ({ rows, check, duplicate, invalid, noConsent }) =>
    `${rows} dòng: ${check} số sẽ tra, ${duplicate} trùng, ${invalid} sai số, ${noConsent} chưa đồng ý`,
  planColAsk: 'cần tra',
  planColReused: 'đã có',
  planColSkipped: 'không tra',
  planColRoom: 'hôm nay còn',
  planColFinish: 'sớm nhất xong',
  planColDays: 'số ngày',
  planNoAccount: 'chưa có tài khoản',
  planNothingToAsk: 'không cần tra',
  planNote:
    '"đã có": kết quả còn mới, được dùng lại. "không tra": số mà app này không hỗ trợ. "sớm nhất xong": khi chương trình chờ qua các lần nghỉ và hạn mức ngày, và không gặp trục trặc. "số ngày": khi mỗi ngày dừng ở hạn mức rồi hôm sau làm tiếp.',

  // #endregion plan

  // #region excel

  excelLegacy:
    'Đây là file Excel kiểu cũ (.xls), hoặc file Excel có đặt mật khẩu. Hãy mở bằng Excel, bỏ mật khẩu nếu có, lưu lại thành "Excel Workbook (.xlsx)" rồi dùng file đó.',
  excelNotWorkbook: 'Chương trình không đọc được file này như một file Excel. Hãy mở bằng Excel, lưu lại thành "Excel Workbook (.xlsx)" rồi dùng file đó.',
  excelDamaged: 'File Excel này bị hỏng hoặc bị thiếu. Hãy mở bằng Excel, lưu sang tên mới thành "Excel Workbook (.xlsx)" rồi dùng file mới.',
  excelTooBig: ({ size, limit }) =>
    `File Excel này quá lớn: ${size} MB sau khi giải nén, tối đa là ${limit} MB. Hãy chép riêng sheet có số điện thoại sang file mới, hoặc lưu thành "CSV UTF-8".`,
  excelTooSpread: 'Sheet này có ô nằm rất xa bên phải hoặc bên dưới danh sách nên quá lớn để đọc. Hãy chép riêng danh sách sang file mới rồi dùng file đó.',
  excelSheetEmpty: ({ sheet }) => `Sheet "${sheet}" không có gì.`,
  excelSheetMissing: ({ sheet, list }) => `File này không có sheet "${sheet}". Các sheet hiện có: ${list}`,
  excelSeveralSheets: ({ list }) => `File này có nhiều sheet chứa số điện thoại: ${list}. Hãy chọn một sheet bằng --sheet <tên hoặc số>.`,
  excelHiddenSheets: ({ list }) =>
    `Trong file này chỉ có sheet đang ẩn chứa số điện thoại: ${list}. Nếu đúng là danh sách bạn cần, hãy chọn bằng --sheet <tên hoặc số>.`,
  excelTooManyRows: ({ rows, columns, maxRows, maxColumns }) =>
    `Kết quả sẽ có ${rows} dòng và ${columns} cột, trong khi một sheet Excel chỉ chứa tối đa ${maxRows} dòng và ${maxColumns} cột. Hãy lưu kết quả thành file .csv.`,
  excelFileSheet: ({ file, sheet }) => `sheet "${sheet}" của ${file}`,
  excelCutCells: ({ count }) => `${count} ô có nhiều chữ hơn mức Excel cho phép (32.767 ký tự) nên đã được cắt bớt trong file kết quả; file gốc của bạn không đổi.`,
  excelOpenBefore: ({ path }) => `${path} đang mở trong chương trình khác. Hãy đóng file trước khi kiểm tra xong; nếu không, kết quả sẽ được lưu bên cạnh với tên khác.`,
  excelOpenMoved: ({ path, moved }) => `${path} đang mở trong chương trình khác nên được giữ nguyên. Kết quả nằm ở ${moved}`,
  excelCompanionFailed: ({ path, reason }) => `Không ghi được file CSV đi kèm ${path} (${reason}). File kết quả Excel vẫn đầy đủ.`,
  jobGone: 'Lần kiểm tra này không còn trong lịch sử nên không làm tiếp được. Hãy bắt đầu lần mới với cùng file: kết quả đã lưu vẫn được dùng lại.',
  jobContinued: ({ time }) => `Làm tiếp lần kiểm tra bắt đầu lúc ${time}: kết quả đã có được giữ đến khi xong cả danh sách.`,
  jobColumnMoved: ({ title }) =>
    `Cột "${title}" không còn ở vị trí như lúc bắt đầu lần kiểm tra này. Hãy bắt đầu lần mới và chọn lại cột; kết quả đã lưu vẫn được dùng lại.`,

  xlsxNumber: 'Số chuẩn',
  xlsxConsent: 'Đồng ý',
  xlsxCheckedAt: 'Kiểm lúc',
  xlsxYes: 'Có',
  xlsxNotFound: 'Không thấy',
  xlsxUnknown: 'Chưa rõ',
  xlsxNotApplicable: 'Không áp dụng',
  xlsxInvalid: 'Sai số',
  xlsxPhone: 'SĐT',
  xlsxColumn: ({ n }) => `Cột ${n}`,
  xlsxSheetAll: 'Tất cả',
  xlsxSheetApp: ({ app }) => `Có ${app}`,
  xlsxSheetSummary: 'Tổng kết',
  xlsxFile: 'Tên file',
  xlsxSourceSheet: 'Tên sheet',
  xlsxWrittenAt: 'Ghi kết quả lúc',
  xlsxRowsTotal: 'Số dòng trong danh sách',
  xlsxRowsCheck: 'Số điện thoại khác nhau đã tra',
  xlsxRowsDuplicate: 'Dòng trùng số',
  xlsxRowsInvalid: 'Dòng sai số',
  xlsxRowsNoConsent: 'Dòng chưa đồng ý (không tra)',
  xlsxApp: 'Ứng dụng',
  xlsxOldAnswers: 'Trong đó kết quả cũ',
  xlsxNoteNotFound: '"Không thấy" không chắc là người đó không dùng app: có thể họ ẩn số khỏi tìm kiếm.',
  xlsxNoteUnknown: '"Chưa rõ" nghĩa là chưa có câu trả lời: kiểm tra lại đúng danh sách này để hỏi tiếp.',
  xlsxNoteOld: 'Kết quả cũ là từ lần kiểm tra trước, đến nay có thể đã khác.',

  resultSuffix: 'ket-qua',
  // #endregion excel

  // #region consent

  consentSameColumn: 'Cột số điện thoại và cột đồng ý đang là cùng một cột. Hãy chọn cột cho biết ai đã đồng ý.',
  consentColumnMissing: ({ name, list }) => `Không tìm thấy cột đồng ý "${name}". Các cột hiện có: ${list}`,
  consentYesIsNo: ({ value }) => `"${value}" nghĩa là không đồng ý nên không thể tính là đồng ý.`,
  consentRead: ({ column, yes, no, empty, unclear }) =>
    `Cột đồng ý "${column}": ${yes} đồng ý, ${no} không, ${empty} để trống, ${unclear} chưa rõ. Chỉ tra những số ghi rõ là đồng ý.`,
  consentUnclear: ({ list }) => `Câu trả lời chưa rõ nên không tra: ${list}. Nếu chúng nghĩa là đồng ý, hãy khai báo bằng --consent-yes <các giá trị>.`,
  consentConflicts: ({ count }) => `${count} số có dòng ghi đồng ý và dòng khác ghi không, nên không tra.`,
  consentStored: ({ count }) => `${count} người chưa đồng ý vẫn còn kết quả lưu từ lần kiểm tra trước. Kết quả đó không hiện trong file này và cũng không bị xóa.`,
  consentNobody: 'Không có số hợp lệ nào ghi rõ là đồng ý trong cột đồng ý, nên không có gì để tra.',
  consentGiven: 'Đã đồng ý',
  consentNotGiven: 'Chưa đồng ý',
  consentConflict: 'Đồng ý không thống nhất',

  // #endregion consent

  // #region closing

  // #endregion closing

  // #region accounts
  acctRemoveAsk: ({ app, account }) => `Xóa tài khoản "${account}" của ${app} khỏi máy này? Muốn dùng lại thì phải đăng nhập lại.`,
  acctRemoveNone: ({ app, account }) => `Trên máy này không có tài khoản "${account}" của ${app}.`,
  acctRemoveBusy: ({ app, account }) =>
    `File của tài khoản "${account}" (${app}) đang được dùng nên chưa xóa gì. Hãy đóng các cửa sổ khác của chương trình này rồi thử lại.`,
  acctRemoved: ({ app, account }) => `Đã xóa tài khoản "${account}" của ${app} khỏi máy này.`,
  acctRemoveLater: 'Còn vài file chưa xóa được. Không còn gì dùng đến chúng nữa, và chúng sẽ được xóa ở lần dùng chương trình tiếp theo.',
  acctRemoveUsage: ({ count }) => `Các số nó đã tra hôm nay (${count}) vẫn được tính vào hạn mức nếu bạn đăng nhập lại với cùng tên này.`,
  acctRemoveUnlink: ({ app }) =>
    `Bản thân ${app} vẫn còn ghi nhận máy này. Hãy mở ${app} trên điện thoại, vào danh sách thiết bị đã liên kết (hoặc phiên đăng nhập) và gỡ máy này ở đó.`,
  acctLoginResting: ({ time }) =>
    `Tài khoản này vẫn phải nghỉ đến ${time}: đăng nhập lại không xóa được việc app đã yêu cầu chậm lại, hoặc các lượt tra gần nhất bị lỗi.`,
  // #endregion accounts

  // #region settings
  settingsCapInvalid: 'Hạn mức mỗi ngày phải là số nguyên, từ 1 trở lên.',
  // #endregion settings

  // #region privacy
  privNumberPrompt: 'Số điện thoại của người cần xóa: ',
  numberInvalid: 'Đây không phải số điện thoại hợp lệ. Hãy xem lại các chữ số; số nước ngoài cần có "+" và mã quốc gia.',
  numberNoTerminal: 'Màn hình không hiện được câu hỏi vì kết quả đang ghi ra file. Hãy đưa số vào qua đường ống (pipe).',
  privNeedYes: 'Chưa thay đổi gì: không có ai ở đây để hỏi xác nhận. Thêm --yes để xác nhận.',
  privCancelled: 'Chưa thay đổi gì.',
  privFound: ({ number }) => `Trên máy này đang lưu về ${number}:`,
  privNothingFound: ({ number }) =>
    `Không thấy kết quả, nhật ký hay lịch sử nào về ${number}. Lệnh xóa vẫn dọn cả vùng trống trong file dữ liệu.`,
  privEraseAsk: ({ number }) => `Xóa vĩnh viễn ${number}?`,
  privRemoved: 'Đã xóa:',
  privPeople: ({ count }) => `số người: ${count}`,
  privAnswers: ({ count }) => `kết quả đã lưu: ${count}`,
  privAttempts: ({ count }) => `ghi chú về lượt tra chưa có trả lời: ${count}`,
  privBackups: ({ count }) => `bản sao dữ liệu giữ lại khi nâng cấp: ${count} (chỉ cần khi muốn quay về phiên bản cũ)`,
  privLogs: ({ count }) => `nhật ký chạy và file tạm: ${count}`,
  privRuns: ({ count }) => `mục trong lịch sử chạy: ${count}`,
  privRecentFiles: ({ count }) => `mục trong danh sách file gần đây: ${count}`,
  privDatabaseProblem: ({ reason }) =>
    `Đã xóa kết quả, nhưng chưa dọn được file dữ liệu (${reason}), nên bên trong có thể vẫn còn bản sao. Hãy đóng các cửa sổ khác của chương trình này rồi chạy lại đúng lệnh này.`,
  privErased: ({ number }) => `Đã xóa xong ${number}: đã tìm lại trong thư mục dữ liệu và không còn thấy số này.`,
  privNotErased: ({ number }) => `CHƯA xóa hết ${number}. Trong thư mục dữ liệu vẫn còn ở:`,
  privLeftInLogin: ({ app, account }) =>
    `phần đăng nhập của tài khoản "${account}" (${app}), nơi app tự lưu danh bạ của nó; xóa tài khoản đó thì mới hết`,
  privOwnFiles: 'Chương trình không sửa file của bạn. Hãy tự xóa người này khỏi các file sau:',
  privFileContains: ({ path }) => `${path} (có số này)`,
  privFileUnsearched: ({ path }) => `${path} (không tìm bên trong được: hãy mở ra xem)`,
  privFilesClean: ({ count }) => `Danh sách và báo cáo khác mà chương trình biết, không có số này: ${count}.`,
  privElsewhere: 'Những nơi không xóa được: bản sao ở chỗ khác (sao lưu máy, thư mục đám mây, email) và những gì các app nhắn tin đã nhận khi tra số này.',
  privLookedUpAgain: 'Nếu số này còn trong danh sách bạn kiểm tra lần sau, nó sẽ lại được tra.',
  privNothingOlder: ({ days }) => `Không có dữ liệu nào cũ hơn ${days} ngày.`,
  privFoundOlder: ({ days }) => `Cũ hơn ${days} ngày, kèm các bản sao giữ lại khi nâng cấp:`,
  privPurgeAsk: 'Xóa vĩnh viễn tất cả những mục này?',
  privNotDeleted: ({ path }) => `Không xóa được, hãy tự xóa: ${path}`,
  privForgottenFiles: 'Danh sách và báo cáo của các lần chạy đó là file của bạn nên vẫn còn nguyên:',
  // #endregion privacy

  // #region trial
  trialColPhone: 'Số điện thoại',
  trialColAsked: 'đã hỏi',
  trialColJudged: 'có trả lời',
  trialColAgree: 'đúng',
  trialColWrongYes: 'sai: báo có',
  trialColWrongNotFound: 'sai: báo không thấy',
  trialColUnknown: 'chưa có trả lời',
  trialPlace: ({ row, app }) => `dòng ${row} (${app})`,
  trialNoColumns: ({ apps }) =>
    `File không có cột nào mang tên app (${apps}). Hãy thêm một cột cho mỗi app muốn thử, hoặc tạo file mẫu trống bằng --template.`,
  trialUnclear: ({ places }) => `Chưa tra số nào. Các ô này không phải có, không hay để trống: ${places}.`,
  trialConflict: ({ places }) => `Chưa tra số nào. Các dòng này lặp lại một số nhưng ghi đáp án khác: ${places}.`,
  trialNeedsFile: 'Hãy ghi tên file có các số và đáp án đã biết. Để tạo file mẫu trống trước, dùng --template kèm tên file.',
  trialNothingToJudge: 'File chưa có đáp án nào cho các app đang bật. Hãy ghi có hoặc không dưới tên app, hoặc chọn app bằng --apps.',
  trialInvalidRows: ({ rows }) => `Bỏ qua vì số điện thoại không hợp lệ: dòng ${rows}`,
  trialTemplateWritten: ({ path }) => `Đã tạo file mẫu trống: ${path}`,
  trialTemplateHow: 'Mỗi dòng ghi một người. Dưới mỗi app ghi có hoặc không; không biết thì để trống. Chỉ dùng số của những người đã đồng ý.',
  trialTemplateExists: ({ path }) => `${path} đã có sẵn và được giữ nguyên. Hãy chọn tên khác cho file mẫu.`,
  trialTemplateEnding: ({ endings }) => `Tên file mẫu phải có đuôi ${endings}`,
  trialVerdictWrong: ({ app, wrong, judged }) =>
    `${app}: sai ${wrong} trên ${judged} câu trả lời. Hãy tìm hiểu vì sao trước khi dùng kết quả của app này.`,
  trialVerdictRight: ({ app, judged }) =>
    `${app}: đúng cả ${judged} câu trả lời. Như vậy là app chạy được ở đây, không có nghĩa là không bao giờ sai.`,
  trialVerdictTooFew: ({ app, judged, least, each }) =>
    `${app}: chưa thấy sai, nhưng ${judged} câu trả lời là quá ít để kết luận. Nên thử ít nhất ${least} người, trong đó từ ${each} người có và từ ${each} người không có app này.`,
  trialVerdictNoAnswer: ({ app }) => `${app}: chưa có câu trả lời nào nên chưa nói được gì về app này.`,
  trialRowsWrongNotFound: ({ rows }) => `có dùng app nhưng báo không thấy: dòng ${rows}`,
  trialRowsWrongYes: ({ rows }) => `không dùng app nhưng báo có: dòng ${rows}`,
  trialRowsUnknown: ({ rows }) => `chưa có trả lời: dòng ${rows}`,
  trialRowsOutOfScope: ({ rows }) => `không hỏi, vì app này không tra số của nước đó: dòng ${rows}`,
  trialSaved: ({ count }) => `Số câu trả lời đã lưu từ trước, không hỏi lại: ${count}. Thêm --ask-again để hỏi lại các app ngay.`,
  trialAppsOff: ({ apps }) =>
    `Các app đang tắt nên chưa thử, dù file có đáp án: ${apps}. Muốn thử thì ghi tên chúng sau --apps.`,
  // #endregion trial

  // #region single check
  oneNumberPrompt: 'Số điện thoại cần kiểm tra: ',
  oneConsentAsk: 'Người này đã đồng ý cho bạn tra họ dùng app nào chưa?',
  oneNeedConsent: 'Chưa tra gì. Thêm --consent để xác nhận người này đã đồng ý cho kiểm tra.',
  oneNotAsked: 'Chưa tra gì.',
  oneAsking: ({ number, apps }) => `Đang tra ${number} trên ${apps}. Có thể mất vài phút vì mỗi tài khoản phải nghỉ giữa hai lượt tra.`,
  oneYes: 'có tài khoản',
  oneNotFound: 'không thấy (cũng có thể người này đã ẩn số)',
  oneSaved: ({ time }) => `kết quả đã lưu lúc ${time}`,
  oneOutOfScope: 'không tra: app này không kiểm tra số của nước này',
  oneNoAccount: 'chưa có trả lời: không có tài khoản dùng được, hãy đăng nhập trước',
  oneResting: ({ time }) => `chưa có trả lời: tài khoản đang nghỉ đến ${time}`,
  oneDailyCap: ({ time }) => `chưa có trả lời: đã hết hạn mức hôm nay, tra tiếp được từ ${time}`,
  oneStopped: 'chưa có trả lời: đã dừng trước khi có kết quả',
  oneFailed: 'chưa có trả lời: app không cho biết, hoặc lượt tra bị lỗi',
  oneOlderYes: ({ time }) => `kết quả cũ lúc ${time} là có`,
  oneOlderNotFound: ({ time }) => `kết quả cũ lúc ${time} là không thấy`,
  lookupStopping: 'Đang dừng: chờ nốt các lượt tra đã gửi (nhấn Ctrl-C lần nữa để thoát ngay)...',
  // #endregion single check

  // #region errors

  // #endregion errors
} satisfies Catalog;
