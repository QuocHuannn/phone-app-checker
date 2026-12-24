# phone-app-checker – Hướng dẫn cài đặt và dùng thử trên macOS

> English version: [install-macos.md](install-macos.md). Phần mềm theo giấy phép GPL-3.0-or-later; xem thêm [responsible-use.md](responsible-use.md) (tiếng Anh) về việc dùng có trách nhiệm.

Tài liệu này dành cho người **không cần biết lập trình**. Làm lần lượt từng mục, copy–paste từng lệnh vào ứng dụng **Terminal** (Spotlight: bấm `Cmd + Space`, gõ `Terminal`, Enter). Không cần cài Node.js, npm, Homebrew hay Xcode: mọi thứ đã nằm sẵn trong file tải về.

> **Đọc trước khi dùng.** phone-app-checker kiểm tra một danh sách số điện thoại xem có tài khoản Telegram, WhatsApp, Zalo, Viber, LINE, Threema hay Matrix hay không. Telegram, WhatsApp, Zalo, LINE và Viber được tra cứu bằng các cách *không chính thức* – cách dùng này **vi phạm điều khoản sử dụng** của các ứng dụng đó, và tài khoản dùng để kiểm tra có thể bị giới hạn hoặc bị khóa. Threema và Matrix dùng giao diện tra cứu chính thức, nhưng mỗi lần tra cứu vẫn gửi một mã băm của số điện thoại tới Threema hoặc tới máy chủ định danh Matrix. Chỉ dùng **SIM/tài khoản riêng, chấp nhận mất**; tuyệt đối không dùng số cá nhân hay số đang phục vụ kinh doanh. Chỉ kiểm tra số của người đã đồng ý được liên hệ – công cụ **không** tự kiểm tra sự đồng ý đó. Xem thêm mục 11.
>
> Bản này được kiểm thử tự động trên máy phát triển (macOS 27, Apple Silicon). Với tài khoản thật, mới chỉ **WhatsApp** được chạy thử một lần (đăng nhập bằng mã ghép đôi và vài lượt tra cứu, với bản 0.1.0; phần đọc câu trả lời của WhatsApp đã thay đổi từ đó và chưa được thử lại với tài khoản thật); **Telegram, Zalo, Viber, LINE, Threema, Matrix chưa được kiểm chứng trên nền tảng thật**, chưa chạy thử trên Mac của bạn và chưa chạy thử trên macOS 13.5. Một kết quả `yes` / `not_found` chỉ là **quan sát tại một thời điểm** – không xác nhận người đó là ai, tài khoản còn hoạt động hay không, hay hiện giờ vẫn như vậy – nên phải đối chiếu thủ công như mục 12 trước khi tin dùng.

## Bắt đầu nhanh

Bạn chỉ cần Terminal một lần, để cài đặt. Sau đó mở chương trình bằng cách bấm đúp.

1. **Cài đặt** (mục 2 đến 4). Trình cài đặt tạo file **Phone App Checker.command** trong thư mục *Applications* nằm trong thư mục cá nhân của bạn, và hỏi bạn có muốn đặt thêm một bản trên Desktop không.
2. **Mở chương trình.** Bấm đúp **Phone App Checker.command**. Để tìm file: trong Finder chọn *Đi (Go) → Nhà (Home)*, rồi mở *Applications*. Một cửa sổ Terminal hiện ra với chương trình ở trong. Bạn cũng có thể tự mở Terminal, gõ `phone-app-checker` (không thêm gì), rồi nhấn Enter.
3. **Lần mở đầu tiên.** Chương trình hỏi bạn dùng ngôn ngữ nào, chỉ hỏi một lần. Sau đó nó giới thiệu ngắn gọn rồi mời bạn đăng nhập tài khoản đầu tiên hoặc đọc hướng dẫn.
4. **Đăng nhập một tài khoản** dành riêng cho việc này (bấm `3` ở màn hình chính). Mục 6 hướng dẫn từng app.
5. **Chạy thử với những người bạn đã biết đáp án** (bấm `5`). Chỉ có cách đó mới cho biết app trả lời có đáng tin không. Xem mục 12.
6. **Kiểm tra danh sách** (bấm `1`): kéo file Excel hoặc CSV thả vào cửa sổ, nhấn Enter, xem kế hoạch rồi bắt đầu.

Các phím: `↑` `↓` và Enter, hoặc phím ghi ở đầu dòng. `Esc` hoặc `b` để quay lại. Ở màn hình chính, `q` hoặc `0` để thoát. Ctrl+C dừng lần kiểm tra và lưu phần đã xong; ở chỗ khác thì đóng chương trình.

Các hình dưới đây là màn hình thật của chương trình trong cửa sổ 80 x 24, với số và câu trả lời giả, không hỏi app thật.

### Màn hình chính

```text
╭─ Phone App Checker ──────────────────────────────────────────────────────────
│ ✔ telegram   tg1     hôm nay còn 140/200 số
│ ◷ zalo       zalo1   hết hạn mức hôm nay, tra tiếp được từ 25/12 00:00
│
│ ○ chưa có tài khoản: whatsapp, viber, line, threema, matrix
╰──────────────────────────────────────────────────────────────────────────────
❯ C Làm tiếp customers.xlsx (còn 30 lượt)
  1 Kiểm tra file mới (Excel hoặc CSV)
  2 Kiểm nhanh 1 số
  3 Tài khoản
  4 Kết quả đã lưu và lịch sử
  5 Chạy thử với các số đã biết đáp án
  6 Dữ liệu cá nhân: xóa một người, dọn kết quả cũ
  7 Cài đặt: app, hạn mức, ngôn ngữ, giao diện
  H Hướng dẫn
  L Language / Ngôn ngữ / Bahasa / 언어 / 语言: Tiếng Việt
  0 Thoát
↑↓ di chuyển · Enter chọn · hoặc bấm phím đầu dòng · q thoát
```

| Phím | Việc |
| --- | --- |
| C | Làm tiếp lần kiểm tra còn dở. Dòng này chỉ hiện khi có việc còn dở. |
| 1 | Kiểm tra một danh sách: file Excel (`.xlsx`) hoặc CSV. |
| 2 | Kiểm một số. Chương trình hỏi người đó đã đồng ý chưa. Không tạo file kết quả. |
| 3 | Các tài khoản: hôm nay mỗi tài khoản còn tra được bao nhiêu; đăng nhập, thêm, gỡ. |
| 4 | 20 lần kiểm tra gần nhất với số liệu của từng lần. Mở file kết quả, hoặc tạo lại file từ các câu trả lời đã lưu mà không hỏi app nào. |
| 5 | Chạy thử với những người bạn đã biết đáp án. |
| 6 | Xóa một người khỏi chương trình, hoặc dọn các kết quả cũ. |
| 7 | Bật tắt app, đổi hạn mức mỗi ngày, màu, ngôn ngữ, và việc ghi nhớ các file gần đây. |
| H, L, 0 | Hướng dẫn, ngôn ngữ, thoát. |

### Kế hoạch

Chương trình chưa tra số nào trước khi bạn xem màn hình này và nhấn Enter:

```text
╭─ Kế hoạch kiểm tra ──────────────────────────────────────────────────────────
│ File      sheet "December" của customers.xlsx
│ Cột số    "Phone"
│ Đồng ý    "Agreed", 10 dòng không được tra
│ Số        61 dòng: 50 số khác nhau, 0 trùng, 1 sai số, 10 chưa đồng ý
│ Kết quả   customers-ket-qua.xlsx (và .csv)
│ ⚠ 4 dòng ghi chưa rõ nên không tra: "call back".
│ ỨNG DỤNG       CẦN TRA   ĐÃ CÓ   TỐI ĐA/NGÀY   SỚM NHẤT XONG
│ [x] telegram        50       0           200   khoảng 2 phút
│ [x] zalo            50       0            30   khoảng 2 ngày
│ ⚠ Hôm nay zalo chỉ tra 30 số, còn 20 số để các ngày sau.
│ Chỉ tra số của những người đã đồng ý.
╰──────────────────────────────────────────────────────────────────────────────
❯ Bắt đầu, dừng khi hết hạn mức hôm nay
  Bắt đầu và chờ đến khi xong hết (máy luôn bật, cắm điện)
  Chọn app
  Đổi cột số điện thoại
  Chọn cột đồng ý
  Xem các câu trả lời chưa rõ
  Đổi sheet
  Đổi nơi lưu kết quả
```

- **Cột số** là cột chương trình sẽ đọc. Hãy xem đó có đúng là số của những người đã đồng ý không, chứ không phải số của nhân viên hay người thân. Nếu không tự nhận ra được, chương trình sẽ hỏi bạn.
- **Đồng ý.** Nếu danh sách có cột ghi ai đã đồng ý, hãy chọn cột đó ở đây. Khi đó chỉ những dòng ghi rõ là có mới được tra. Nếu không chọn, mọi số trong danh sách đều được tra.
- **Bắt đầu, dừng khi hết hạn mức hôm nay** là lựa chọn an toàn. Hôm sau bấm `C` để làm tiếp. *Bắt đầu và chờ* thì chạy tới khi xong, có thể mất nhiều ngày. Chương trình giữ cho máy Mac không tự ngủ, nhưng bạn cần cắm điện và để máy mở nắp.
- Thời gian chỉ là ước tính. Nếu app bắt tài khoản chậm lại thì sẽ lâu hơn.

Khi đang kiểm tra, bạn thấy từng tài khoản đã làm được bao nhiêu và dự kiến khi nào xong. Muốn dừng, bấm Ctrl+C **một lần**: chương trình làm nốt những số vừa gửi, lưu kết quả rồi hiện màn hình kết thúc. Khi kiểm tra xong, máy hiện một thông báo.

### Khi kiểm tra xong

```text
╭─ ⚠ Hôm nay xong 80/100 lượt ─────────────────────────────────────────────────
│ ỨNG DỤNG   CÓ   KHÔNG THẤY   CÒN THIẾU   VÌ SAO
│ telegram   28           22           0
│ zalo       16           14          20   hết hạn mức hôm nay, mai tiếp
│
│ Phần còn lại đã được ghi nhớ. Từ 25/12 00:00, bấm C ở màn hình chính để làm
│ tiếp; số đã xong không bị hỏi lại.
│ Trong 61 dòng, không tra: 1 dòng sai số, 10 dòng chưa đồng ý.
│ "Không thấy" cũng có thể do người đó ẩn số khỏi tìm kiếm.
│ File kết quả: /Users/an/phone-checks/customers-ket-qua.xlsx (kèm bản .csv
│ bên cạnh)
╰──────────────────────────────────────────────────────────────────────────────
❯ O Mở file kết quả
  F Hiện trong thư mục
  0 Về màn hình chính
```

Một *lượt* là một số trên một app. Nếu có tài khoản cần bạn xử lý, phím `3` ở màn hình này đưa bạn tới đó ngay.

Kết quả là một file Excel mới nằm cạnh danh sách: đủ các dòng và cột của bạn, thêm một cột cho mỗi app. File gốc không bị thay đổi. Nếu file kết quả đã có ghi chú của bạn, hoặc là của danh sách khác, chương trình hỏi trước khi thay.

### Ngôn ngữ và màu

- **Ngôn ngữ.** Lần mở đầu tiên chương trình hỏi một lần. Muốn đổi, bấm `L`; lựa chọn được nhớ cho lần sau. Chỉ đổi cho một lần chạy: `phone-app-checker --lang vi`, hoặc đặt `PHONE_APP_CHECKER_LANG=vi`. Các mã là `en`, `vi`, `id`, `ms`, `ko` và `zh`. **Bản tiếng Indonesia, Malay, Hàn và Trung là bản nháp, chưa được người bản ngữ xem lại.** Riêng lệnh `doctor` chỉ có tiếng Anh.
- **Màu.** `7` → *Màu giao diện*. *Tự động* theo màu cửa sổ khi Terminal cho biết nền sáng hay tối; nếu Terminal không cho biết, chương trình dùng những màu đọc được trên cả hai nền.
- **Không có màu hoặc phím mũi tên?** Với `NO_COLOR`, `TERM=dumb` hoặc `--plain`, các màn hình giữ nguyên nội dung nhưng thành danh sách có số: gõ số hoặc chữ ở đầu dòng rồi nhấn Enter.

---

## Mục lục

1. [Bạn cần gì](#1-bạn-cần-gì)
2. [Kiểm tra file tải về](#2-kiểm-tra-file-tải-về)
3. [Giải nén](#3-giải-nén)
4. [Cài đặt](#4-cài-đặt)
5. [Cấu hình lần đầu và `doctor`](#5-cấu-hình-lần-đầu-và-doctor)
6. [Đăng nhập tài khoản cho từng ứng dụng](#6-đăng-nhập-tài-khoản-cho-từng-ứng-dụng)
7. [File danh sách số (Excel hoặc CSV)](#7-file-danh-sách-số-excel-hoặc-csv)
8. [Chạy kiểm tra, xem báo cáo, xem tài khoản](#8-chạy-kiểm-tra-xem-báo-cáo-xem-tài-khoản)
9. [Đọc kết quả trong báo cáo](#9-đọc-kết-quả-trong-báo-cáo)
10. [Dữ liệu nằm ở đâu](#10-dữ-liệu-nằm-ở-đâu)
11. [Quyền riêng tư và an toàn](#11-quyền-riêng-tư-và-an-toàn)
12. [Cách thử nghiệm đề xuất và gửi kết quả về](#12-cách-thử-nghiệm-đề-xuất-và-gửi-kết-quả-về)
13. [Cập nhật, quay lại bản cũ, gỡ cài đặt](#13-cập-nhật-quay-lại-bản-cũ-gỡ-cài-đặt)
14. [Sự cố thường gặp](#14-sự-cố-thường-gặp)

---

## 1. Bạn cần gì

- Mac chip **Apple Silicon** (M1, M2, M3, M4…) – kiểm tra: menu Apple  → *About This Mac* (Giới thiệu về máy Mac này) → dòng **Chip** phải ghi "Apple M…". Mac Intel **không** chạy được bản này.
- **macOS 13.5 trở lên** (menu Apple → *About This Mac* → số phiên bản; hoặc gõ `sw_vers -productVersion` trong Terminal). Mức 13.5 do chính Node.js đi kèm quy định; mọi file thực thi trong gói đã được kiểm tra khai báo yêu cầu tối thiểu ≤ 13.5, nhưng đó chỉ là kiểm tra thông tin trong file – **chưa chạy thật trên macOS 13.5** (chỉ chạy thử trên macOS 27). Nếu máy bạn là macOS 13.x hay 14.x, hãy ghi rõ phiên bản khi gửi kết quả (mục 12).
- Ứng dụng Terminal (có sẵn trong macOS). Nếu Terminal của bạn đang chạy ở chế độ Rosetta (Intel), hãy tắt chế độ đó (xem mục 14).
- Khoảng 600 MB dung lượng trống (file tải về ~65 MB, thư mục giải nén ~240 MB, bản đã cài ~240 MB; có thể xóa file tải và thư mục giải nén sau khi cài xong).
- Mỗi ứng dụng cần kiểm tra cần có **tài khoản riêng** và điện thoại/SIM của tài khoản đó ở bên cạnh lúc đăng nhập lần đầu (nhận mã, quét QR).
- **Chỉ Viber**: thêm một máy Android (hoặc máy ảo Android) và công cụ **`adb`** (Android platform-tools). `adb` **không** nằm trong file tải về. Viber là phần thiết lập kỹ thuật phức tạp (vài giờ) – nên để sau, xem mục 6.4. Bỏ qua Viber vẫn dùng được 6 ứng dụng còn lại.

## 2. Kiểm tra file tải về

Bạn nhận được hai file đặt cùng một chỗ (ví dụ thư mục *Downloads*):

- `phone-app-checker-0.3.0-macos-arm64.tar.gz`
- `phone-app-checker-0.3.0-macos-arm64.tar.gz.sha256`

Kiểm tra file không bị hỏng hoặc bị sửa trên đường chuyển:

```sh
cd ~/Downloads
shasum -a 256 -c phone-app-checker-0.3.0-macos-arm64.tar.gz.sha256
```

Kết quả đúng:

```
phone-app-checker-0.3.0-macos-arm64.tar.gz: OK
```

Nếu thấy `FAILED` hoặc `No such file`: **dừng lại**, không giải nén. Xin gửi lại file (hoặc đảm bảo bạn đang đứng trong thư mục chứa file – lệnh `cd` ở trên).

> `.sha256` chỉ phát hiện file bị lỗi/bị đổi *so với file `.sha256` đi kèm*. Chỉ nhận cả hai file từ chính người gửi bản này.

> Lần đầu Terminal đọc file trong *Downloads*, macOS có thể hỏi "Terminal would like to access files in your Downloads folder" – bấm **Allow**. Nếu lỡ từ chối hoặc gặp `Operation not permitted`: xem mục 14.

## 3. Giải nén

Cách 1 (Finder): bấm đúp vào file `.tar.gz` trong *Downloads*. Một thư mục `phone-app-checker-0.3.0-macos-arm64` xuất hiện.

Cách 2 (Terminal):

```sh
cd ~/Downloads
tar -xzf phone-app-checker-0.3.0-macos-arm64.tar.gz
```

Thư mục chứa: `install.sh`, `uninstall.sh`, `INSTALL.md` (bản tiếng Anh), `INSTALL.vi.md` (chính tài liệu này), `LICENSE`, `THIRD_PARTY_LICENSES.md`, `VERSION`, `phone-app-checker`, `runtime/` (Node.js kèm sẵn) và `app/`.

## 4. Cài đặt

```sh
bash ~/Downloads/phone-app-checker-0.3.0-macos-arm64/install.sh
```

> Chạy bằng lệnh `bash …` như trên. **Đừng bấm đúp vào `install.sh`** trong Finder – macOS có thể chặn hoặc mở nó bằng ứng dụng khác.

Trình cài đặt, không cần mật khẩu quản trị (không dùng `sudo`):

1. Kiểm tra máy: chip Apple Silicon (không phải Terminal Rosetta), macOS ≥ 13.5. Không đạt → in lý do và dừng, chưa thay đổi gì.
2. Giữ "khóa bảo trì" cho tới khi cài xong: trong lúc đó không lệnh `phone-app-checker` nào chạy hoặc mở được dữ liệu, và nếu đang có lệnh chạy thì trình cài đặt đợi tối đa ~3 giây rồi **từ chối** (mục 14).
3. Chép chương trình vào thư mục tạm cạnh nơi cài rồi mới thay vào `~/Applications/phone-app-checker/0.3.0`. Bản cũ cùng số phiên bản (nếu có) **được giữ lại cho tới khi bản mới chạy được `phone-app-checker --version`**; lỗi hoặc bị ngắt giữa chừng thì quay về bản cũ.
4. Gỡ dấu "tải từ Internet" (quarantine) của macOS khỏi bản đã cài, để Gatekeeper không chặn.
5. Tạo lệnh `phone-app-checker` tại `~/.local/bin` và, nếu cần, thêm một đoạn nhỏ vào `~/.zprofile` (hoặc `~/.bash_profile`) để Terminal tìm thấy lệnh. File shell được ghi sang file tạm cùng thư mục rồi đổi tên đè lên (giữ nguyên quyền, không bao giờ bị cắt ngắn giữa chừng). Đoạn này nằm giữa hai dòng `# >>> phone-app-checker >>>` và `# <<< phone-app-checker <<<` và sẽ bị xóa khi gỡ cài đặt.
6. Chạy `phone-app-checker --version` và `phone-app-checker doctor` (xem mục 5).
7. Tạo **Phone App Checker.command** trong `~/Applications`: đây là file bạn bấm đúp để mở chương trình. Trình cài đặt hỏi có đặt thêm một bản trên Desktop không: gõ `y` rồi Enter để đồng ý, chỉ Enter để bỏ qua.

Cuối cùng trình cài đặt in đường dẫn đã cài, đường dẫn file cấu hình, và cách xóa các bản cũ nếu có. **Dòng tóm tắt đầu tiên không bao giờ là lời khẳng định "xong"**:

- Nếu `doctor` không có `FAIL`, nó in `Đã chép file / Files installed: phone-app-checker 0.3.0 (doctor: không có FAIL / no FAIL)` cùng dòng `NOT yet trustworthy: doctor checks offline readiness only. Run login, then a small trial with known-truth numbers.` – nghĩa là mới chép xong file; **chưa** đăng nhập, **chưa** thử với đáp án đã biết (mục 6 và 12).
- Nếu `doctor` báo `FAIL`, nó in `CHƯA SẴN SÀNG / NOT READY: phone-app-checker 0.3.0 đã được chép vào máy nhưng doctor báo FAIL (mã / exit 1).` Các file vẫn nằm trên máy nên `install.sh` thoát với mã `0`; **đừng** coi mã thoát đó là "dùng được" – sửa mọi dòng `FAIL` ở trên rồi chạy lại `phone-app-checker doctor` cho tới khi không còn `FAIL`.

Khi gỡ cài đặt, đoạn PATH trong `~/.zprofile`/`~/.bash_profile` chỉ bị xóa nếu hai dòng đánh dấu còn **nguyên văn** (không thêm khoảng trắng hay ghi chú ở cuối dòng) và đi thành từng cặp. Nếu bạn đã sửa chúng, chương trình **không đụng vào** file đó và in hướng dẫn: tự xóa các dòng từ `# >>> phone-app-checker >>>` đến `# <<< phone-app-checker <<<`. Nếu `~/.zprofile` (hoặc `~/.bash_profile`) **do chính trình cài đặt tạo ra** (trước đó chưa có file) và sau khi bỏ đoạn PATH file trở nên trống, file trống đó cũng được xóa; file có sẵn từ trước (kể cả file trống) hoặc còn nội dung khác thì **luôn được giữ nguyên**. Việc nhớ "file do trình cài đặt tạo" nằm trong `~/Applications/phone-app-checker/.created-profiles` (bị xóa cùng thư mục cài đặt).

**Mở cửa sổ Terminal mới** (hoặc đóng và mở lại Terminal), rồi thử:

```sh
phone-app-checker --version
```

Phải in `0.3.0`. Nếu báo `command not found` xem mục 14.

Sau đó bấm đúp **Phone App Checker.command** trong thư mục *Applications* của thư mục cá nhân, hoặc gõ `phone-app-checker` (không thêm gì); xem "Bắt đầu nhanh" ở đầu tài liệu. Các mục 5 đến 8 mô tả cùng các việc đó bằng lệnh gõ tay, dùng được song song với menu.

Cài lại cùng lệnh nhiều lần là an toàn. Trong lúc **bất kỳ** lệnh `phone-app-checker` nào đang chạy (`check`, `login`, `report`, `accounts`, `account-reset`, `doctor`) việc cài, cài lại hoặc gỡ cài đặt đều **bị từ chối** (sau ~3 giây chờ, có ghi số pid); ngược lại, khi đang cài/gỡ thì các lệnh đó từ chối chạy. Đợi bên kia xong rồi làm lại (mục 14). **Nếu lần cài bị ngắt đột ngột** (mất điện, buộc đóng Terminal bằng cách tắt nguồn/`kill -9`): chạy lại `install.sh` ngay sẽ **bị từ chối** vì file khóa `maintenance.lock` (trong `~/Library/Application Support/phone-app-checker-lifecycle/`) còn sót – thông báo lỗi ghi rõ đường dẫn file đó. Làm đúng thứ tự: (1) chắc chắn không còn `install.sh`/`uninstall.sh`/lệnh `phone-app-checker` nào đang chạy (`ps aux | grep phone-app-checker`; sau khi khởi động lại máy thì chắc chắn không còn); (2) xóa file `maintenance.lock` mà thông báo nêu (`rm ~/Library/Application\ Support/phone-app-checker-lifecycle/maintenance.lock`) – chương trình **cố ý không tự xóa** file này; (3) chạy lại `install.sh` từ gói đã tải – lúc đó nó tự khôi phục bản cũ còn sót lại (`~/Applications/phone-app-checker/.replaced.<phiên bản>.*`) và dọn thư mục tạm `.incoming.*`. Trong lúc chờ, `phone-app-checker --version` vẫn chạy được, còn các lệnh khác từ chối chạy và nói rõ file cần xóa. Nếu đã có một lệnh `phone-app-checker` khác không phải của chương trình này trong `~/.local/bin`, trình cài đặt dừng lại và không ghi đè – đổi tên hoặc xóa nó rồi chạy lại.

## 5. Cấu hình lần đầu và `doctor`

Lần chạy đầu tiên chương trình tự tạo thư mục dữ liệu và file cấu hình:

```
~/Library/Application Support/phone-app-checker/checker.config.json
```

Mở file bằng TextEdit:

```sh
open -e ~/Library/Application\ Support/phone-app-checker/checker.config.json
```

> **Quan trọng – tắt "Smart Quotes" trước khi gõ.** TextEdit mặc định tự đổi dấu nháy thẳng `"` thành nháy cong `“ ”`; file JSON sẽ hỏng (`doctor` báo `FAIL config … curly quotes at line …`). Trong TextEdit: menu *Edit → Substitutions* → bỏ chọn **Smart Quotes** (và **Smart Dashes**), rồi mới gõ. Cách khác, không cần TextEdit: dùng `nano ~/Library/Application\ Support/phone-app-checker/checker.config.json` (lưu: Ctrl+O rồi Enter; thoát: Ctrl+X). Nếu bạn dán `apiHash` từ trang web, hãy dán vào giữa hai dấu `"` thẳng đã có sẵn thay vì gõ lại dấu nháy.

> **File cấu hình phải là văn bản thuần (plain text), tên đúng `checker.config.json`, đuôi `.json`.** TextEdit có thể lưu dạng *Rich Text*: nếu menu *Format* có mục **Make Plain Text** (Shift + Cmd + T) thì bấm trước khi lưu. Đừng để TextEdit thêm đuôi `.rtf` hoặc `.txt` (ví dụ `checker.config.json.txt` là một file khác, chương trình không đọc nó và vẫn dùng file cũ). `nano` (ở trên) là cách ít rủi ro nhất.

Những chỗ bạn thường cần sửa:

**a) Telegram `apiId` / `apiHash`** (bắt buộc nếu dùng Telegram). **Cách dễ nhất: không cần sửa file** – khi đăng nhập Telegram từ menu (phím `3`), chương trình hỏi hai giá trị này và tự lưu (mục 6.1). Nếu muốn điền tay: lấy tại <https://my.telegram.org/apps> bằng số điện thoại của tài khoản kiểm tra (hướng dẫn chi tiết: mục 6.1). Điền vào đúng chỗ này – `apiId` là số (không có dấu nháy), `apiHash` nằm trong dấu nháy kép:

```json
"telegram": {
  "enabled": true,
  "options": {
    "apiId": 1234567,
    "apiHash": "0123456789abcdef0123456789abcdef"
  }
}
```

(Trong file thật, các khóa khác như `batchSize`, `dailyCap` nằm cùng khối `telegram` – giữ nguyên, chỉ sửa `apiId` và `apiHash`.)

**b) Bật/tắt từng ứng dụng** bằng `"enabled": true` hoặc `false`, hoặc ngay trong menu: `7` → *App và hạn mức mỗi ngày*; ở đó bạn cũng đổi được số lượng mỗi tài khoản tra trong một ngày. Mặc định: Telegram, WhatsApp, Zalo **bật**; Viber, LINE, Threema, Matrix **tắt**. Trong menu, bạn vẫn có thể đánh dấu một ứng dụng đang tắt nếu nó đã có tài khoản.

**c) `defaultRegion`** (mặc định `"VN"`): quốc gia dùng cho các số viết không có mã nước, ví dụ `0901234567`.

**d) `theme`** (mặc định `"auto"`): màu của chương trình. `auto` theo màu cửa sổ khi Terminal cho biết nền sáng hay tối (`COLORFGBG`); nếu không, chương trình dùng những màu đọc được trên cả hai nền. Cũng có thể đặt `"dark"`, `"light"` hoặc `"high-contrast"`. Trong menu: `7` → *Màu giao diện*. `--theme <mode>` chỉ đổi cho một lần chạy.

Quy tắc khi sửa file JSON: giữ nguyên dấu `"` `,` `{` `}` (dấu nháy phải là nháy thẳng); không để dấu phẩy thừa ở phần tử cuối. Sai cú pháp → `doctor` báo `FAIL config` kèm vị trí (dòng, cột) – chương trình cố ý không in lại nội dung file để không lộ `apiHash`. Các khóa **bên ngoài mục `options`** mà không có trong file mẫu bị từ chối (để lỗi gõ sai không bị bỏ qua); trong `options` bạn được thêm các tùy chọn của ứng dụng (ví dụ `adbPath` cho Viber). `batchSize`, `dailyCap` phải là số nguyên ≥ 1; `defaultRegion` phải là mã nước thật (`VN`, `GB` – **không** phải `UK`); thời gian tính bằng mili-giây và tối đa một năm; `dataDir` không được để trống. File lưu từ Notepad (có BOM) vẫn đọc được. Muốn quay lại bản gốc: đổi tên file cấu hình hiện tại (ví dụ thêm `.bak`) rồi chạy lại `phone-app-checker doctor` – chương trình tạo lại file mới.

Lưu file (Cmd + S), rồi chạy:

```sh
phone-app-checker doctor
```

`doctor` in một bảng, mỗi dòng gồm mức, tên mục và chi tiết:

| Mức | Nghĩa | Việc cần làm |
| --- | --- | --- |
| `OK` | Mục này sẵn sàng. | Không. |
| `WARN` | Chưa làm xong một bước thiết lập (ví dụ chưa nhập `apiId`/`apiHash`, chưa đăng nhập tài khoản nào, chưa thấy thiết bị Android cho Viber). **Vẫn chạy được**, chỉ ứng dụng đó chưa dùng được. | Làm theo gợi ý ở cuối dòng. Lần đầu cài, các dòng `WARN` là bình thường. |
| `FAIL` | Chương trình không chạy được (file cấu hình sai, thư mục dữ liệu bị lỗi quyền, thiếu `adb` khi đã bật Viber, …). | Sửa theo chi tiết ghi trên dòng đó rồi chạy lại `doctor`. |

`doctor` thoát với lỗi chỉ khi có `FAIL`. Lặp lại cho tới khi **không còn `FAIL`**. Dòng của mọi ứng dụng (telegram, whatsapp, zalo, viber, line, threema, matrix) đều có mặt, kể cả ứng dụng đang tắt – `OK … disabled (adapter package installed)` nghĩa là chương trình tìm thấy gói của ứng dụng đó, chưa nạp nó. Muốn nạp luôn mô-đun của từng ứng dụng (chậm hơn, khoảng nửa giây), chạy `phone-app-checker doctor --deep`: trình cài đặt chạy lệnh này một lần sau khi chép file.

**`doctor` chỉ cho biết máy đã sẵn sàng *offline*** (máy, cấu hình, thư mục dữ liệu, mô-đun nạp được, có thư mục tài khoản). `OK` **không** có nghĩa là tài khoản còn đăng nhập hay ứng dụng còn trả lời đúng – điều đó chỉ biết sau khi bạn `login` và chạy thử file ~20 số có đáp án đã biết (mục 12). `doctor` không đọc số điện thoại nào và không mở kết nối tới ứng dụng nhắn tin. Vì vậy `doctor` **luôn** kết thúc bằng đúng ba dòng sau (dù có `FAIL` hay không):

```
NOTE: doctor checks offline readiness only (no live account authentication).
OK does not prove an account can check numbers: run `phone-app-checker login <app> --account <name>`,
then a small trial on numbers whose answers you already know, before trusting any result.
```

Nghĩa tiếng Việt: *doctor chỉ kiểm tra độ sẵn sàng offline (không xác thực tài khoản thật); `OK` chưa chứng minh tài khoản kiểm tra được số – phải `login`, rồi chạy thử một lô nhỏ có đáp án đã biết trước khi tin bất kỳ kết quả nào.* Việc chạy `doctor` lần đầu cũng tạo thư mục `data/` trong thư mục dữ liệu (mục 10).

## 6. Đăng nhập tài khoản cho từng ứng dụng

Mỗi tài khoản đăng nhập **một lần**; phiên đăng nhập được lưu lại, lần sau không hỏi nữa. Đặt cho mỗi tài khoản một tên ngắn (`--account`): 1–32 ký tự gồm chữ, số, `-`, `_` (ví dụ `tg1`, `wa1`). Có thể đăng nhập nhiều tài khoản cho một ứng dụng để chia tải. Phải chạy trong Terminal thật (có bàn phím tương tác), mỗi lần một lệnh `login`.

Kiểm tra bất cứ lúc nào:

```sh
phone-app-checker accounts
```

Dòng mỗi tài khoản cho biết `ready` (sẵn sàng), `cooling down until …` (đang nghỉ, xem mục 14 "Bị giới hạn tốc độ"), `waits until …` (đồng hồ máy đang chỉ ngày sớm hơn ngày tài khoản làm việc gần nhất), `DISABLED: <lý do>` (cần người xử lý) hoặc `no session: log in again` (phiên đăng nhập đã lưu không còn, hãy đăng nhập lại).

Hướng dẫn chi tiết, lời nhắc và ý nghĩa lỗi của từng ứng dụng nằm trong thư mục tài liệu đã cài: `~/Applications/phone-app-checker/current/app/docs/`. Mở bằng: `open ~/Applications/phone-app-checker/current/app/docs`.

### 6.0 Nếu mã QR không hiện hoặc không quét được

- Mã QR được vẽ bằng **màu cố định** (đen tuyệt đối trên nền trắng, có viền trắng quanh mã) nên quét được ở cả giao diện Terminal nền tối lẫn nền sáng. Hãy giữ điện thoại cách màn hình một quãng vừa phải và để màn hình đủ sáng.
- Mã WhatsApp cao khoảng 35 dòng và rộng khoảng 70 cột. Cửa sổ của **Phone App Checker.command** mở ra ở cỡ 100 x 40 nên đủ chỗ. Cửa sổ Terminal thường (80 x 24) thì **không đủ**: khi đó chương trình không vẽ mã bị cắt mà báo cần bao nhiêu cột và bao nhiêu dòng. Hãy kéo góc cửa sổ cho to ra, hoặc thu nhỏ chữ (trong Terminal: **Cmd + dấu trừ**).
- Mã đổi liên tục (WhatsApp ~20 giây, Telegram ~30 giây): mã mới thay mã cũ ngay tại chỗ. Quét mã đang hiện.
- Nếu đặt biến `NO_COLOR` hoặc chạy không phải Terminal, chương trình in bản chữ `##` kèm ghi chú: bản này chỉ đúng với giao diện **nền sáng**.

### 6.1 Telegram

Ở màn hình chính, bấm `3` (nếu đã có tài khoản thì bấm thêm `n`) rồi chọn Telegram. Bạn không cần sửa file nào:

1. **Đặt tên cho tài khoản.** Chỉ mình bạn thấy tên này. Nhấn Enter để dùng tên gợi ý (`tg1`).
2. **Lấy hai mã của Telegram, chỉ một lần.** Telegram yêu cầu mọi chương trình đăng nhập phải có `api_id` và `api_hash`. Hai mã này miễn phí và bạn tự tạo; chương trình không kèm mã dùng chung, vì làm vậy trái quy định của Telegram và dễ khiến tài khoản bị khóa. Chương trình hiện địa chỉ <https://my.telegram.org/apps> và hỏi bạn có muốn mở trong trình duyệt không. Trên trang đó: đăng nhập bằng số điện thoại của tài khoản dùng để tra số, điền form (**App title** và **Short name** đặt gì cũng được, ví dụ `Checker` và `checker1`; **Platform**: `Other`; các ô khác để trống), rồi bấm **Create application**. Chép cả hai mã vào chương trình. `api_hash` không hiện ra khi bạn dán. Hai mã được lưu trong file cấu hình trên máy này và không bị hỏi lại. *(Cũng có thể điền tay như ở mục 5a, hoặc đặt `TELEGRAM_API_ID` và `TELEGRAM_API_HASH`; giá trị trong file được ưu tiên.)*
3. **Đăng nhập**, theo một trong hai cách. *Quét mã QR*: trong Telegram trên điện thoại, vào *Cài đặt → Thiết bị → Liên kết thiết bị máy tính*. Mã đổi khoảng 30 giây một lần; sau 5 phút không ai quét thì chương trình dừng việc đăng nhập. *Nhập mã đăng nhập*: gõ số điện thoại kèm mã nước (`+84…`), rồi gõ mã Telegram gửi đến. Nếu tài khoản có mật khẩu 2 bước, chương trình sẽ hỏi; mật khẩu không hiện khi gõ. Cách đứng đầu là cách dùng được với cửa sổ của bạn.

Cuối cùng, chương trình cho biết hôm nay tài khoản tra được bao nhiêu số.

Dùng lệnh trực tiếp: `phone-app-checker login telegram --account tg1 --method qr` (hoặc không có `--method` để nhập số điện thoại + mã). Ctrl-C để hủy.

Tài khoản mới tinh rất dễ bị Telegram hạn chế: hãy dùng bình thường vài ngày trước khi kiểm tra hàng loạt.

### 6.2 WhatsApp

```sh
phone-app-checker login whatsapp --account wa1
```

Ở màn hình chính, bấm `3` (nếu đã có tài khoản thì bấm thêm `n`) rồi chọn WhatsApp. Có hai cách; Enter chọn cách đầu:

- **Mã ghép đôi (nên dùng):** chương trình hỏi số điện thoại của tài khoản WhatsApp, rồi hiện mã 8 ký tự dạng `ABCD-1234`. Trên điện thoại: *WhatsApp → Cài đặt → Thiết bị đã liên kết → Liên kết thiết bị → Liên kết bằng số điện thoại*, rồi nhập mã. Không cần sửa file cấu hình. Dùng lệnh trực tiếp: `phone-app-checker login whatsapp --account wa1 --method code --phone +84901234567`. Nếu WhatsApp đòi tài khoản dùng **khóa truy cập (passkey)**, chương trình báo ngay rồi dừng: công cụ chưa hỗ trợ passkey, hãy dùng một tài khoản riêng khác.
- **QR:** Terminal in mã **QR** (xem 6.0). Mã đầu dùng được ~60 giây, các mã sau ~20 giây; mã mới thay mã cũ. Từ 28/07/2026 WhatsApp yêu cầu mã mới ngay sau khi quét; chương trình xử lý việc này (điện thoại có thể báo lỗi một lần, hãy quét mã mới hiện ra). **Chưa xác nhận bằng điện thoại thật**: nếu QR vẫn báo lỗi, dùng mã ghép đôi.

### 6.3 Zalo (chỉ số Việt Nam `+84`)

```sh
phone-app-checker login zalo --account z1
```

Terminal **vẽ mã QR ngay trong cửa sổ** – không cần mở file ảnh. Trong Zalo bấm biểu tượng quét QR cạnh thanh tìm kiếm, quét mã rồi xác nhận đăng nhập trên điện thoại. Chương trình báo "đã quét", "hết hạn" (mã hết hạn sau khoảng 100 giây và tự tạo lại tối đa 3 lần, mã mới thay mã cũ) hoặc "bị từ chối". Chỉ khi không đọc được ảnh QR mới quay về cách cũ: in đường dẫn ảnh `login-qr.png` (quyền 600, trong thư mục tài khoản, xóa sau khi xong) và tự mở ảnh trên Mac. Số không phải `+84` sẽ để `skipped` cho cột Zalo.

Nếu đăng nhập mãi không xong, hãy mở Zalo trên điện thoại trước: có thể Zalo đang chờ bạn trả lời một câu hỏi bảo mật. Hạn mức mặc định là **30 số mỗi ngày** cho một tài khoản. Đây là con số ước lượng từ phản ánh của một người dùng; Zalo không công bố giới hạn. Khi Zalo báo đã tìm quá nhiều, tài khoản nghỉ 24 giờ.

### 6.4 Viber (tùy chọn, kỹ thuật)

Viber không có cách tra cứu chính thức. Chương trình điều khiển ứng dụng Viber **thật trên máy Android** (máy ảo "Google APIs" hoặc điện thoại đã root) qua `adb`, rồi đọc cơ sở dữ liệu của Viber. Cần:

- Công cụ `adb` cài sẵn trên Mac và gọi được (`adb version`). Nếu `adb` không nằm trong PATH, khai báo đường dẫn đầy đủ ở `apps.viber.options.adbPath`.
- Máy Android có root, Viber đã kích hoạt bằng SIM riêng, đồng bộ danh bạ bật.
- **Ba câu SQL (`registeredQuery`, `syncedQuery`, `authQuery`) phải tự tìm cho đúng phiên bản Viber đang cài**; file mẫu chỉ có chỗ giữ chỗ cố ý không chạy được. Script hỗ trợ tìm: `~/Applications/phone-app-checker/current/app/scripts/viber-discover-schema.sh`.
- Tắt tự cập nhật Viber (cấu trúc dữ liệu đổi giữa các phiên bản).

Đây là việc của người kỹ thuật; đọc `~/Applications/phone-app-checker/current/app/docs/viber-setup.md`. Chỉ đặt `"enabled": true` cho Viber khi đã làm xong. Khi đã bật Viber mà thiếu `adb`, `doctor` báo `FAIL`; bật mà chưa thấy thiết bị Android thì `WARN`. Sau khi cấu hình xong:

```sh
phone-app-checker login viber --account vb1
```

Lệnh này **chỉ kiểm tra** thiết lập máy Android/`adb` có đúng không, không đăng nhập thay bạn.

### 6.5 LINE

> **LINE hiện có thể không dùng được.** Từ tháng 11/2026, cổng mã hóa của LINE từ chối các chương trình không chính thức. Công cụ này vì vậy chuyển sang địa chỉ HTTPS thông thường của LINE, nhưng cách này **chưa** được xác nhận bằng tài khoản thật. Nếu thấy `LINE's own service is failing right now (HTTP 404)`, đừng quét mã lại: việc đó không giúp ích và có thể làm mất phiên đăng nhập còn dùng được.

Số điện thoại chỉ tra cứu có ý nghĩa ở Hồng Kông, Nhật, Hàn Quốc, Đài Loan, Thái Lan (và tài khoản LINE cũ trước phiên bản 13.11); ở nơi khác `not_found` gần như không có thông tin. Đặt `"enabled": true` cho LINE trong file cấu hình, rồi:

```sh
phone-app-checker login line --account l1
```

Mặc định hiện mã QR trong Terminal (cùng bộ vẽ mã với WhatsApp/Zalo/Telegram, xem mục 6.0): quét bằng ứng dụng LINE trên điện thoại của tài khoản, rồi nhập mã PIN hiển thị trong Terminal lên điện thoại. Chế độ thay thế `"loginMode": "password"` (e-mail + mật khẩu) đặt trong `apps.line.options`.

### 6.6 Threema

Threema có dịch vụ tra cứu chính thức, trả phí, tên là **Threema Gateway**. Bạn cần một **Gateway ID** (dấu `*` và 7 chữ cái in hoa hoặc chữ số) cùng **mã bí mật API**, lấy tại <https://gateway.threema.ch>; Threema ID cá nhân không dùng được. Chưa xác minh được mỗi lượt tra cứu có tốn credit hay không. Chỉ tìm được người **đã liên kết số điện thoại** với Threema, nên `not_found` phần lớn chỉ có nghĩa là "chưa liên kết". Mỗi lượt tra cứu gửi một mã băm của số điện thoại tới Threema, và từ mã đó Threema có thể suy ra số.

```sh
phone-app-checker login threema --account th1
```

Chương trình hỏi Gateway ID, rồi mã bí mật (không hiện khi gõ), và kiểm tra cả hai mà không tra cứu số nào. Nếu Threema từ chối thì không có gì được lưu. Muốn Threema được kiểm tra cả khi bạn không nêu tên ứng dụng, đặt `"enabled": true` cho `threema` trong file cấu hình.

### 6.7 Matrix

Tra cứu Matrix đi qua một **máy chủ định danh** (mặc định `https://vector.im`). Chỉ tìm được người đã liên kết số điện thoại với máy chủ đó, mà nhiều máy chủ không còn lưu các liên kết này. Mỗi lượt tra cứu gửi một mã băm của số điện thoại tới máy chủ. Bạn cần một tài khoản Matrix có mật khẩu; tài khoản chỉ dùng đăng nhập một lần (SSO) không dùng được.

```sh
phone-app-checker login matrix --account mx1
```

Chương trình hỏi địa chỉ homeserver (Enter = `https://matrix.org`), tên đăng nhập và mật khẩu (không hiện khi gõ, chỉ dùng một lần, không được lưu). Có thể bạn còn được hỏi có chấp nhận điều khoản của máy chủ định danh hay không. Muốn Matrix được kiểm tra cả khi bạn không nêu tên ứng dụng, đặt `"enabled": true` cho `matrix` trong file cấu hình.

## 7. File danh sách số (Excel hoặc CSV)

Tạo một thư mục làm việc riêng **trong thư mục cá nhân của bạn, không đồng bộ** và để file danh sách ở đó:

```sh
mkdir -p ~/phone-checks
cd ~/phone-checks
```

> **Đừng để file khách hàng trong `Documents`, `Desktop`, iCloud Drive, Dropbox, Google Drive…** Trên nhiều máy, `Desktop` và `Documents` tự đồng bộ lên iCloud (kể cả khi bạn không nhớ đã bật), tức là số điện thoại của khách bị chép lên dịch vụ của bên khác. macOS cũng hỏi quyền riêng khi Terminal đọc các thư mục đó (mục 14, `Operation not permitted`). `~/phone-checks` tránh được cả hai. Nếu chỉ dùng *Downloads* hay *Desktop* để nhận file, hãy chép file sang `~/phone-checks` rồi xóa bản gốc.

Danh sách là file Excel (`.xlsx`) hoặc CSV, mỗi người một dòng, có một dòng tiêu đề:

| Tên | SĐT | Đồng ý |
| --- | --- | --- |
| An | 0901234567 | có |
| Bình | +84 90 765 4321 | 24/12/2026 |
| Chi | +82 10-1234-5678 | không |

- **Excel.** Bạn không cần chuẩn bị gì thêm: chương trình hiểu được cả khi phía trên bảng có dòng tên bảng, và khi số bị mất số `0` ở đầu. Nếu nhiều sheet có số điện thoại, chương trình hỏi dùng sheet nào. File `.xls` cũ, file `.xlsb` và file có mật khẩu thì không đọc được; hãy lưu lại thành *Excel Workbook (.xlsx)* không có mật khẩu.
- **Cột số điện thoại** được nhận ra nhờ tiêu đề: trước hết là tiêu đề chỉ ghi số điện thoại hoặc số của khách (`SĐT`, `Số ĐT`, `SĐT khách hàng`, `phone`…), rồi đến các tiêu đề số điện thoại khác, rồi đến tên app. Tiêu đề chỉ số của người khác (người giới thiệu, cửa hàng, nhân viên, người nhận, liên hệ khẩn cấp) xếp sau cùng. Nếu còn cột khác có số điện thoại, chương trình nêu tên các cột đó. Muốn dùng cột khác, chọn *Đổi cột số điện thoại* trong kế hoạch, hoặc dùng `--column "SĐT"` hay `--column 2` khi gõ lệnh (cột thứ 2, đếm từ 1).
- **Cột đồng ý** ghi ai đã đồng ý. Chọn cột này trong kế hoạch, hoặc dùng `--consent-column "Đồng ý"`. Ghi rõ là có gồm: `có`, `x`, `ok`, `đồng ý`, `1`, ô được đánh dấu hoặc một ngày. Ghi rõ là không thì số đó không được tra, kể cả khi dòng khác của cùng số đó ghi có. Ô trống và câu trả lời chưa rõ đều bị bỏ qua; chương trình cho bạn xem các câu chưa rõ để bạn tự quyết định.
- **CSV.** Chương trình hiểu dấu phân cách `,` `;` hoặc Tab, cách xuống dòng của Windows và Mac cũ, UTF-8 và kiểu *Unicode Text* của Excel. Nếu không phân biệt được các cột, chương trình dừng với `Cannot tell how the columns are separated` thay vì đoán: hãy lưu lại thành *CSV UTF-8*, hoặc dùng luôn file Excel.

- Số không có mã nước (ví dụ `0901234567`) hiểu theo `defaultRegion` (mặc định Việt Nam). Số quốc tế nên viết đầy đủ `+mã_nước…`.
- **Cẩn thận khi Excel lưu ra CSV: đây là nguyên nhân số một khiến số bị sai.** Nếu được, hãy đưa thẳng file `.xlsx` cho chương trình. Nếu cần CSV:
  - **Đặt cột số điện thoại ở dạng *Text* trước khi dán/nhập số** (chọn cột → *Format Cells → Text*; khi mở một file `.csv` bằng *Data → From Text/CSV* thì chọn kiểu *Text* cho cột đó). Nếu không, Excel bỏ số `0` đầu (`0901…` thành `901…`; tool vẫn hiểu `901234567` là số Việt Nam theo `defaultRegion`) và đổi số dài thành dạng khoa học (`8.49E+10`).
  - Xuất bằng **CSV UTF-8 (Comma delimited)**.
  - Chữ số đã mất vì dạng khoa học **không khôi phục được**: chương trình ghi `invalid`, không đoán. Hãy xuất lại từ bản gốc còn đủ số, đừng tự điền lại chữ số thiếu.
  - Viết số dạng `+84…` cũng tránh được phần lớn lỗi.
- Số trùng chỉ kiểm tra một lần. Ô không phải số điện thoại hợp lệ được ghi `invalid`.
- Nếu **không có số hợp lệ nào** (chọn nhầm cột, toàn `invalid`), `check` dừng ngay với mã thoát `1`: `no valid phone numbers (N invalid); check --column …` và **không** tạo báo cáo. Đây là lỗi, không phải "chạy xong".
- File kết quả Excel (`.xlsx`) giữ đủ các dòng và cột của danh sách. File kết quả CSV chỉ có cột `input` (nội dung ô số gốc) và các câu trả lời.

## 8. Chạy kiểm tra, xem báo cáo, xem tài khoản

Luôn đứng trong thư mục làm việc (mục 7). Kéo file vào cửa sổ Terminal cũng điền sẵn đường dẫn.

> Bạn không cần nhớ lệnh nào: mọi việc ở đây, trừ `doctor`, đều có trong menu. Mục này dành cho script và cho người thích gõ lệnh.

**Lần đầu: chạy lô nhỏ, có người ngồi cạnh**, bằng file ~20 số nhân viên mà bạn biết rõ có/không có từng ứng dụng (mục 12) – **không** dùng danh sách khách thật:

```sh
phone-app-checker check staff.csv --apps telegram --out staff-telegram.csv --no-wait
```

- `--no-wait`: nếu mọi tài khoản đều đang nghỉ hoặc hết hạn mức trong ngày thì **dừng** thay vì ngủ chờ nhiều ngày, và cho biết từ mấy giờ có thể kiểm tra tiếp (theo giờ của máy bạn).
- **Cắm điện** và đừng gập máy. **Khi Mac ngủ, tiến trình bị đóng băng** (không kiểm tra gì, nhưng đồng hồ vẫn trôi); nó tiếp tục khi máy thức.
- Muốn dừng: bấm **Ctrl-C đúng một lần rồi đợi** – chương trình hoàn tất lô hiện tại, ghi báo cáo rồi thoát (mã 130); có thể mất từ vài chục giây tới vài phút, chương trình có ghi tối đa khoảng bao lâu. Đóng cửa sổ cũng làm chương trình dừng nhẹ nhàng như vậy, nhưng bạn sẽ không thấy kết quả. Đừng bấm Ctrl-C lần hai hay buộc thoát (Force Quit/`kill -9`): kết quả đã lưu không mất, nhưng lô đang chạy có thể bị hỏi lại và danh bạ tạm trên máy Android chạy Viber có thể còn sót (mục 12 bước C). Chạy lại cùng lệnh để tiếp tục.

Sau khi thử nhỏ đạt (mục 12), chạy danh sách thật:

```sh
phone-app-checker check customers.csv --out report.csv
```

- **Kết quả là file Excel:** đặt tên kết thúc bằng `.xlsx`, ví dụ `phone-app-checker check customers.xlsx --out customers-ket-qua.xlsx --consent-column "Đồng ý"`. Tên khác thì ra file CSV. (Menu ghi cả hai.)
- **Xem trước:** `--dry-run` cho biết sẽ tra những gì và mất bao lâu, không hỏi app nào.
- Giới hạn một số ứng dụng: `--apps telegram,zalo`. Trong báo cáo mới, các cột ứng dụng khác ghi `skipped`; nếu `--out` là một báo cáo cũ, kết quả đã lưu của các ứng dụng đó vẫn được giữ.
- `--max-age 7`: dùng lại kết quả `yes`/`not_found` trẻ hơn 7 ngày; `--max-age 0`: kiểm tra lại tất cả. Mặc định theo `maxAgeDays` trong cấu hình (30 ngày). Riêng các kết quả `not_found` của WhatsApp do bản 0.3.0 trở về trước lưu luôn được kiểm tra lại (mục 10). Kết quả mang ngày ở **tương lai** (đồng hồ máy bị chỉnh lùi) không bao giờ được dùng lại, kể cả khi `--max-age` rất lớn.
- `--out` không được trùng file đầu vào, và thư mục chứa nó phải có sẵn; file báo cáo cũ của chính công cụ này sẽ được cập nhật, file lạ cùng tên sẽ bị từ chối trừ khi có `--force` (đừng dùng `--force` trừ khi chắc chắn).
- Tiến độ và kết quả lưu vào cơ sở dữ liệu sau **mỗi lô**. Chạy lại cùng lệnh sẽ tiếp tục chỗ dừng; số đã có kết quả mới không bị hỏi lại. Một lần kiểm tra lại không có trả lời **không** ghi đè kết quả `yes`/`not_found` cũ – nhưng nó cũng **không** làm kết quả cũ thành mới: xem cột `<app>_checked_at` và `<app>_stale` (mục 9). Các số nằm trong một lô bị lỗi được nhớ lại, lần chạy sau kiểm tra chúng **sau cùng và từng số một** để những số lành lặn đi cùng lô được trả lời. Ngoài ra, số chưa thử lần nào được kiểm tra trước, rồi đến những số có lần thử gần nhất cách đây lâu nhất (số đã gửi đi mà không có trả lời cũng tính là đã thử).
- Mỗi tài khoản có hạn mức ngày (`dailyCap`) và quãng nghỉ giữa các lô (`minIntervalMs`). **Số nào đã gửi đi đều tính vào hạn mức, kể cả khi lượt kiểm bị lỗi.** **Thông lượng mỗi ngày ≈ số tài khoản × `dailyCap`**: 1 tài khoản Telegram với `dailyCap` mặc định 200 mất ~50 ngày cho 10 000 số. Khi mọi tài khoản hết hạn mức mà không có `--no-wait`, lệnh `check` **ngủ chờ**, có thể nhiều ngày. Khi đang kiểm tra, chương trình giữ cho Mac không tự ngủ; hãy cắm điện và đừng gập máy.
- **Đọc kết thúc lệnh, đừng chỉ nhìn mã thoát.** Mã `0` chỉ nghĩa là lệnh chạy xong và ghi được báo cáo – **không** có nghĩa mọi số đã có kết quả mới (`130` nếu bị ngắt, `1` nếu lỗi hoặc không có số hợp lệ). Nếu còn lượt kiểm chưa có kết quả mới, cuối màn hình có cảnh báo **INCOMPLETE** kèm lý do (mục 9). Khi chạy với `--plain`, và trong file nhật ký, mỗi ứng dụng còn có một dòng `needed N, attempted …, conclusive …, inconclusive …`.

Dựng lại báo cáo từ kết quả đã lưu, **không dùng mạng**, không hỏi ứng dụng nào:

```sh
phone-app-checker report customers.csv --out report.csv
```

(`report` hiện câu trả lời gần nhất kể cả khi cũ hơn `maxAgeDays`; ô nào cũ hơn hạn **hoặc mang ngày ở tương lai** (đồng hồ máy sai) bị đánh dấu `<app>_stale` = `yes` và có dòng `STALE:` trong tóm tắt ("older than the max age or dated in the future") – đổi hạn bằng `--max-age <ngày>`. Nếu không có số hợp lệ nào, `report` vẫn ghi file (chỉ có các dòng `invalid`), in `WARNING: no valid phone numbers` và thoát mã `1`.)

Xem tài khoản và hạn mức đã dùng hôm nay:

```sh
phone-app-checker accounts
```

Sau khi bạn đã sửa nguyên nhân (ví dụ cắm lại điện thoại, ghép đôi lại), xóa trạng thái nghỉ/khóa của một tài khoản:

```sh
phone-app-checker account-reset telegram tg1
```

Danh sách đầy đủ lệnh và tùy chọn: `phone-app-checker --help` và `phone-app-checker <lệnh> --help`. Thông tin phiên bản (gửi kèm khi nhờ hỗ trợ): `phone-app-checker --version`.

`report.csv` và file đầu vào nằm trong **thư mục làm việc**, không nằm trong thư mục dữ liệu (mục 10).

## 9. Đọc kết quả trong báo cáo

Cột báo cáo: `input` (ô gốc bạn nhập), `e164` (số chuẩn quốc tế), `country`, `telegram`, `whatsapp`, `zalo`, `viber`, `line`, `threema`, `matrix`, rồi:

- `last_checked_at`: thời điểm UTC **mới nhất** của *bất kỳ* kết quả đã lưu cho số này, kể cả một lần thử không ra kết quả. Nó **không** nói gì riêng về từng ứng dụng; trống với dòng `invalid`.
- `telegram_checked_at`, `whatsapp_checked_at`, `zalo_checked_at`, `viber_checked_at`, `line_checked_at`, `threema_checked_at`, `matrix_checked_at`: thời điểm UTC của **chính câu trả lời `yes`/`not_found`** của ứng dụng đó; trống với `unknown`/`skipped`/`invalid`.
- `telegram_stale`, …, `matrix_stale`: `yes` nếu câu trả lời cũ hơn hạn (`--max-age`/`maxAgeDays`), mang ngày ở tương lai hoặc đã bị đánh dấu cần kiểm tra lại (mục 10); `no` nếu còn mới; trống nếu ô không phải `yes`/`not_found`. Báo cáo của mọi phiên bản trước vẫn được nhận ra và cập nhật bình thường.

| Giá trị | Nghĩa |
| --- | --- |
| `yes` | Ứng dụng trả lời, **tại thời điểm `<app>_checked_at`**, rằng số này có tài khoản. Đó là một quan sát, không phải xác nhận người đó là ai, tài khoản còn hoạt động hay hiện giờ vẫn còn. |
| `not_found` | Ứng dụng **không trả về** tài khoản cho số này. **Không phải bằng chứng người đó không dùng ứng dụng**: người dùng có thể ẩn mình khỏi tìm kiếm bằng số điện thoại (Telegram, Zalo, LINE), và kết quả Viber phụ thuộc đồng bộ danh bạ. Nếu ứng dụng bị giới hạn ngầm, kết quả giả `not_found` có thể xuất hiện mà công cụ không phát hiện được. |
| `unknown` | Chưa kiểm tra, hoặc kiểm tra lỗi / bị giới hạn tốc độ, hoặc ứng dụng chưa có tài khoản đăng nhập. Chạy lại `check` – các số `unknown` được thử lại. |
| `skipped` | Ứng dụng đang tắt hoặc không nằm trong `--apps` và cũng chưa có kết quả đã lưu để giữ lại, hoặc số nằm ngoài phạm vi (Zalo chỉ kiểm tra `+84`). |
| `invalid` | Ô không phải số điện thoại hợp lệ (sau khi chuẩn hóa theo `defaultRegion`; số Excel đã thành dạng khoa học cũng vào đây). Ghi ở mọi cột ứng dụng. |

Nên hiểu: cả `yes` lẫn `not_found` chỉ là kết quả **một lần hỏi tại một thời điểm**; `not_found` còn có thể sai âm tính. Độ chính xác với tài khoản thật **chưa được đo** (mục 12).

### Khung INCOMPLETE

Nếu cuối lần `check` vẫn còn lượt kiểm chưa có câu trả lời `yes`/`not_found` mới, phần cuối cùng trên màn hình sẽ nói rõ điều đó. Trong menu, đó là màn hình kết thúc ở phần đầu tài liệu này. Khi gõ lệnh trong Terminal có màu, đó là khung màu vàng bắt đầu bằng `INCOMPLETE`. Khi chạy với `--plain`, hoặc khi ghi ra file, đó là đoạn sau:

```
========================================================================
INCOMPLETE: 6 of 6 checks have no fresh yes/not_found answer.
The report is NOT final: cells marked unknown are unchecked, and an older yes/not_found may be outdated.
  telegram: 2 inconclusive (0 attempted, 0 conclusive)
    - no_accounts: no usable telegram account (log in, or fix a disabled one: login telegram --account <name>)
Run the same command again to continue (finished numbers are not repeated).
========================================================================
```

Nghĩa: **báo cáo chưa hoàn chỉnh, đừng dùng làm kết quả cuối**. Lý do hay gặp (mỗi dòng `- <lý do>`): `no_accounts` (chưa đăng nhập/tài khoản bị tắt), tài khoản đang nghỉ hoặc hết hạn mức ngày (kèm giờ có thể kiểm tra tiếp, theo giờ của máy bạn: `More numbers can be checked from …` trong khung, `Next resume: …` trong đoạn trên), `adapter_error` (lỗi từ ứng dụng), `aborted` (bạn bấm Ctrl-C), lô bị tạm gạt sang một bên sau nhiều lần lỗi. Xử lý nguyên nhân rồi chạy lại **đúng lệnh cũ**. Chỉ khi không còn khung này (khung màu xanh; với `--plain`, dòng của mỗi ứng dụng kết thúc bằng `(all conclusive)`) mới nói được lần chạy đã hỏi xong mọi số. Ngay cả khi đó vẫn xem `<app>_stale`. Khung này và dòng `STALE:` chỉ hiện trên màn hình, **không** nằm trong file CSV: copy chúng khi gửi báo cáo (mục 12).

## 10. Dữ liệu nằm ở đâu

| Đường dẫn | Nội dung | Tồn tại bao lâu |
| --- | --- | --- |
| `~/Applications/phone-app-checker/<phiên bản>/` | Chương trình (chỉ chép, không ghi dữ liệu vào đây) | Giữ lại các phiên bản cũ để quay lại |
| `~/Applications/phone-app-checker/current` | Liên kết tới phiên bản đang dùng | Đổi khi cài bản khác |
| `~/.local/bin/phone-app-checker` | Lệnh `phone-app-checker` | Xóa khi gỡ cài đặt |
| `~/Applications/Phone App Checker.command` (và trên Desktop, nếu bạn đã chọn) | File bạn bấm đúp để mở chương trình | Xóa khi gỡ cài đặt |
| `~/.zprofile` hoặc `~/.bash_profile` | Đoạn PATH giữa hai dòng `# >>> phone-app-checker >>>` / `# <<< phone-app-checker <<<` (chỉ thêm khi cần) | Đoạn PATH bị xóa khi gỡ cài đặt; file trống do chính trình cài đặt tạo cũng bị xóa |
| `~/Library/Application Support/phone-app-checker/checker.config.json` | Cấu hình của bạn | **Còn lại** sau cập nhật và gỡ thường; chỉ xóa bằng `--purge-data` |
| `~/Library/Application Support/phone-app-checker/data/checker.db` | Mọi số đã kiểm tra, kết quả, thời gian, trạng thái tài khoản | Như trên |
| `~/Library/Application Support/phone-app-checker/data/checker.db.v3.bak` (`.v2.bak` nếu nâng cấp từ 0.1.0) | Bản sao riêng của cơ sở dữ liệu ngay trước khi nâng cấp: **mọi số đã kiểm tra tới lúc đó** | Chương trình không bao giờ tự xóa. Hãy tự xóa khi chắc chắn không quay về bản cũ; `--purge-data` xóa nó cùng các dữ liệu khác |
| `~/Library/Application Support/phone-app-checker/data/sessions/<ứng dụng>/<tài khoản>/` | **Phiên đăng nhập** các tài khoản kiểm tra | Như trên |
| `~/Library/Application Support/phone-app-checker/data/check.lock` | Khóa "đang có lệnh chạy" | Tự xóa khi lệnh kết thúc |
| `~/Library/Application Support/phone-app-checker/data/check.lock.reclaim` | Chỉ tồn tại trong tích tắc lúc thu hồi một khóa cũ | Nếu còn sót → mục 14 ("Lock recovery was interrupted") |
| `~/Library/Application Support/phone-app-checker-lifecycle/` (**ngoài** thư mục dữ liệu và thư mục cài) | `shared/<pid>.…` cho mỗi lệnh đang chạy; `maintenance.lock` khi đang cài/gỡ | Tự dọn; nếu `maintenance.lock` còn sót → mục 14 |
| `~/Applications/phone-app-checker/.incoming.*`, `.replaced.*` | Bản đang chép / bản cũ giữ tạm trong lúc cài | Tự xóa khi cài xong; còn sót → chạy lại `install.sh` |
| Thư mục làm việc của bạn (ví dụ `~/phone-checks`) | Các danh sách và file kết quả của bạn | Do bạn quản lý; **không** đặt trong `Documents`/`Desktop`/thư mục đồng bộ |

Thư mục dữ liệu và `dataDir` phải là thư mục riêng, **không đồng bộ** và nằm **ngoài** `~/Applications/phone-app-checker`: dữ liệu khách hàng và phiên đăng nhập **không được nằm trong thư mục đồng bộ**. Chương trình từ chối (kể cả khi có file đánh dấu) khi `PHONE_APP_CHECKER_HOME` hoặc `dataDir` là `Documents`, `Desktop`, `Downloads`, `Library`, `Applications`, `Movies`, `Music`, `Pictures`, `Public`, `.local`, `.config`, `Library/Application Support`, `.local/bin`, thư mục home hay thư mục cha của nó, hoặc trùng/bao lấy thư mục cài đặt – hãy dùng một thư mục con riêng. Chương trình cũng từ chối **thư mục đồng bộ và mọi thư mục nằm bên trong nó**: iCloud Drive (`~/Library/Mobile Documents`, `~/iCloud Drive`), `~/Library/CloudStorage/*` (Dropbox, Google Drive, OneDrive, Box do macOS quản lý) và các thư mục `~/Dropbox*`, `~/Google Drive*` (`~/GoogleDrive*`), `~/OneDrive*`, `~/Box`, `~/Box Sync`, `~/Box Drive` (kể cả khi là symlink tới ổ khác). Ví dụ nên dùng: `~/phone-checks` hoặc để mặc định. Desktop và Documents có thể tự đồng bộ iCloud mà chương trình không phát hiện được; vì vậy đừng đặt dữ liệu ở đó.

Cơ sở dữ liệu `checker.db` hiện dùng **lược đồ (schema) phiên bản 4**. Nó tự nâng cấp từ các bản cũ trong lần mở đầu tiên (trình cài đặt chạy `doctor` nên việc này xảy ra ngay khi cài), và kết quả của bạn được giữ nguyên. Trước khi nâng cấp, chương trình ghi một bản sao đầy đủ ngay bên cạnh và in một dòng nêu tên bản sao: `checker.db.v3.bak` nếu nâng cấp từ 0.2.0 hoặc 0.3.0, `checker.db.v2.bak` nếu từ 0.1.0 (chỉ bạn đọc được). Bản cũ không mở được cơ sở dữ liệu đã nâng cấp (`Database was written by a newer version`); mục 13 hướng dẫn cách quay lại bằng bản sao này.

**Nâng cấp từ 0.3.0.** File cấu hình không thay đổi. Có hai điều cần biết:

- **Các kết quả `not_found` của WhatsApp được kiểm tra lại.** Bản 0.3.0 trở về trước cũng ghi `not_found` cả khi WhatsApp không hề trả lời. Không thể phân biệt những kết quả đó với kết quả thật, nên lần chạy tới sẽ kiểm tra lại tất cả. Cho tới lúc đó, báo cáo đánh dấu chúng là đã cũ (`stale`). Các lượt này tính vào hạn mức ngày, nên danh sách dài có thể mất vài ngày.
- **Kiểm tra hạn mức Zalo của bạn.** Mặc định mới là 30 số mỗi ngày, nhưng file cấu hình của bạn vẫn giữ giá trị cũ. Nếu `dailyCap` trong khối `zalo` đang là `100`, hãy đổi thành `30`.

**Nâng cấp từ 0.2.0.** Lần đầu bản mới đọc `checker.config.json` của bạn, nó thêm `"theme": "auto"` và nâng `configVersion` lên 3, giữ file cũ ngay cạnh với tên `checker.config.json.v2.bak` (chỉ bạn đọc được; file này có thể chứa `apiHash` nên hãy coi như file cấu hình). Terminal in một dòng nêu tên bản sao lưu. Hai điều ở trên cũng áp dụng cho bạn. Chạy lại không thay đổi gì nữa. **0.2.0 không đọc được cấu hình đã nâng cấp**: nó từ chối `configVersion` mới hơn với thông báo `the config file needs a newer version of this program (configVersion 3, supported 2); upgrade instead of editing it`. Muốn quay lại, khôi phục cả cấu hình lẫn bản sao cơ sở dữ liệu (mục 13). **Nâng cấp từ 0.1.0.** Lần chạy đầu thêm `"configVersion": 2` rồi 3 như trên và giữ `checker.config.json.v1.bak`; bản sao cơ sở dữ liệu là `checker.db.v2.bak`.

Mở thư mục dữ liệu: `open ~/Library/Application\ Support/phone-app-checker`. Thư mục `Library` bị ẩn trong Finder; dùng lệnh trên hoặc Finder → *Go → Go to Folder…* → dán `~/Library/Application Support/phone-app-checker`.

## 11. Quyền riêng tư và an toàn

- Công cụ **không gửi tin nhắn, không gọi, không kết bạn/mời nhóm**, không đọc hay lưu tên, ảnh đại diện, user id, lần truy cập cuối hay hồ sơ người dùng. Nhật ký trên màn hình che số điện thoại (`+8490****567`). Số đầy đủ chỉ nằm trong cơ sở dữ liệu cục bộ và trong `report.csv` bạn yêu cầu. Ngoài các truy vấn mà chính ứng dụng nhắn tin thực hiện, không có gì được gửi tới bên thứ ba.
- **Thư mục `~/Library/Application Support/phone-app-checker` chứa phiên đăng nhập = toàn quyền truy cập các tài khoản kiểm tra**, cùng danh sách số đã kiểm tra (dữ liệu cá nhân của khách); sau khi nâng cấp, danh sách này còn nằm trong bản sao `data/checker.db.v3.bak` (hoặc `.v2.bak`). Không gửi, không chép lên thư mục đồng bộ (iCloud Drive, Dropbox, Google Drive…), không đính kèm khi nhờ hỗ trợ, không đưa vào bản sao lưu bạn không kiểm soát. Thư mục được tạo với quyền chỉ riêng bạn đọc được; đừng đổi quyền. Gỡ cài đặt kèm xóa dữ liệu **không** đăng xuất từ xa các tài khoản và **không** phải xóa an toàn (bản sao lưu, snapshot Time Machine có thể còn dữ liệu). Nếu bạn tự xóa `checker.db` vì không còn cần các số đó, hãy xóa luôn các bản sao `.bak` của nó.
- `report.csv` và file danh sách khách chứa số điện thoại thật. Lưu trong thư mục không đồng bộ, xóa khi không cần nữa. Khi cần gửi bản thử nghiệm cho người khác, chỉ dùng **số của nhân viên đã đồng ý** (mục 12).
- Dùng **SIM/tài khoản riêng, chấp nhận mất**. Mọi ứng dụng ở đây bị truy cập bằng phần mềm không chính thức; tài khoản có thể bị giới hạn hoặc khóa vĩnh viễn. Không dùng số cá nhân hay số đang phục vụ kinh doanh.
- Chỉ kiểm tra số của người đã đồng ý được liên hệ; chương trình không kiểm tra sự đồng ý. Trách nhiệm pháp lý và tuân thủ thuộc về người dùng.
- **Khi có người yêu cầu xóa dữ liệu của họ:** bấm `6` trong menu, hoặc chạy `phone-app-checker erase`. Chương trình xóa người đó khỏi mọi thứ nó lưu trên máy này và nêu tên các file của bạn vẫn còn số đó. Các file đó, cùng những bản chép trong bản sao lưu, trên đám mây hay trong email, bạn phải tự xóa. Các app đã nhận được số này khi tra; việc đó không rút lại được.
- **Dọn kết quả cũ đều đặn:** `6` trong menu, hoặc `phone-app-checker purge --older-than 90`.
- Giữ tốc độ mặc định (chậm) trước; tăng `batchSize`/`dailyCap` từng bước và theo dõi `phone-app-checker accounts`. Giới hạn thật của từng nền tảng **chưa được kiểm chứng**.
- Không chạy hai lệnh `check`/`login` cùng lúc: chương trình tự chặn bằng `check.lock` (kết nối WhatsApp thứ hai có thể làm tài khoản bị vô hiệu). Khóa tin vào một tiến trình trên **máy này**; thư mục dữ liệu phải nằm trên ổ cục bộ không đồng bộ (không iCloud, không ổ mạng). Việc bị buộc dừng giữa chừng không thể bảo đảm "không truy vấn lặp" hay "không sót danh bạ": xem mục 8.

## 12. Cách thử nghiệm đề xuất và gửi kết quả về

Mục tiêu: kiểm tra chương trình chạy đúng trên máy của bạn, và `yes`/`not_found` khớp thực tế. **Chưa có bản chạy thử trên tài khoản thật** (và chưa trên macOS 13.5) nên bước đối chiếu này là bắt buộc trước khi chạy dữ liệu khách hàng.

**Bước A – Nhận file, kiểm tra, cài đặt** (mục 2–5) bằng đúng kênh bạn sẽ dùng thật (AirDrop, tải về…) để dấu "tải từ Internet" được áp dụng. Ghi lại: Gatekeeper có chặn không và thông báo **nguyên văn** là gì ("unidentified developer" hay "is damaged" – hai trường hợp khác nhau, mục 14); Terminal có hỏi quyền truy cập thư mục không; máy có do công ty quản lý (MDM) không. Rồi lưu thông tin hỗ trợ vào thư mục làm việc:

```sh
mkdir -p ~/phone-checks && cd ~/phone-checks
phone-app-checker --version > support.txt 2>&1
phone-app-checker doctor >> support.txt 2>&1
sw_vers >> support.txt 2>&1
uname -m >> support.txt 2>&1
```

Nhắc lại: kết quả `doctor` chỉ nói về độ sẵn sàng offline.

**Bước B – Với từng ứng dụng muốn thử** (mục 6): đăng nhập thành công không? `phone-app-checker accounts` có hiện `ready` không? (Chỉ `login` thật mới chứng minh được tài khoản dùng được.)

**Bước C – Chạy thử với khoảng 20 nhân viên đã đồng ý**, mỗi người bạn biết chắc có hay không có từng app (nếu được, thêm vài người đã tắt quyền "tìm tôi bằng số điện thoại").

Cách dễ nhất là phím `5` trong menu. Chương trình tạo một file Excel trống để bạn điền (`có`, `không`, hoặc để trống nếu không biết), hỏi các app, rồi cho biết bao nhiêu câu đúng, sai hoặc còn thiếu, kèm số dòng của những câu sai. Người đã ẩn số có thể bị báo "không thấy" dù có tài khoản.

Muốn xem từng câu trả lời, hãy tạo `staff.csv` trong `~/phone-checks` (cột `phone`) rồi kiểm tra **từng app một, có `--no-wait`, máy cắm điện**:

```sh
phone-app-checker check staff.csv --apps telegram --out staff-telegram.csv --no-wait
```

Đổi `telegram` thành `whatsapp`, `zalo`, `viber`, `line`, `threema` hoặc `matrix` tùy ứng dụng. Sau mỗi lần chạy hãy ghi lại:

- Có khung `INCOMPLETE` không? Nếu có thì lý do là gì (copy nguyên văn). Báo cáo có khung này **chưa tính là kết quả**: xử lý nguyên nhân rồi chạy lại cho tới khi hết.
- Người biết chắc **có** tài khoản → ra `yes` không? Người biết chắc **không có** → ra `not_found` không? Cột `<app>_stale` có là `no` không? (Người ẩn khỏi tìm kiếm có thể ra `not_found` dù có tài khoản – ghi riêng. Đừng tính một con số "chính xác chung": tách nhóm tìm thấy được / ẩn khỏi tìm kiếm / `unknown`.)
- Có dòng báo `DISABLED`, `cooling down`, `rate limit`, hoặc nhiều số `unknown` không? (`phone-app-checker accounts`.)
- Bấm **Ctrl-C một lần** giữa chừng, **đợi** nó ghi báo cáo xong, rồi chạy lại: các số đã có kết quả không bị hỏi lại? (Đừng thử buộc thoát trên dữ liệu quan trọng.)
- Telegram: danh bạ của tài khoản kiểm tra có giữ nguyên như trước khi chạy không? Viber: trên máy Android có còn danh bạ tên `phone-app-checker` không?
- Thời gian chạy lô bao lâu; mức nghỉ có hợp lý không.

**Bước D – Cập nhật/quay lại/gỡ** (mục 13) trên chính máy đó: không còn dấu vết sau khi gỡ? (Thử `--purge-data` chỉ sau khi đã chép đi những gì cần.)

**Bước E – Gửi về những gì**:

| Gửi | Không gửi |
| --- | --- |
| `~/phone-checks/support.txt` (phiên bản, `doctor`, macOS, chip) | **Thư mục `Application Support/phone-app-checker`** (phiên đăng nhập!) |
| **Nguyên văn** khung `INCOMPLETE`/dòng `STALE:`/thông báo lỗi trong Terminal (Cmd + A, Cmd + C; số điện thoại trong nhật ký đã được che) | `checker.config.json` còn `apiHash` (xóa/che hai giá trị `apiId`/`apiHash` trước khi gửi) |
| Kết quả `phone-app-checker accounts` | Ảnh QR, mã OTP, mật khẩu, mã ghép đôi |
| `staff-*.csv` **chỉ khi** là số nhân viên đã đồng ý và gửi qua kênh an toàn; **hoặc** bản đã che số: mở bằng Excel/Numbers, xóa hai cột `input` và `e164`, lưu thành file **mới** (đừng sửa file gốc) – vẫn đủ để so `country`, kết quả, `*_checked_at`, `*_stale`. Kèm bảng "đáp án đúng" bạn tự ghi | Bất kỳ file chứa số điện thoại **của khách hàng** |
| Ghi chú: ứng dụng nào, tài khoản nào thử, điều gì xảy ra, ảnh chụp màn hình thông báo lỗi (che số điện thoại) | |

Nếu có thể, nói rõ: chip máy (About This Mac), **phiên bản macOS** (đặc biệt nếu là 13.x/14.x), máy có do công ty quản lý (MDM) không, và kênh bạn nhận file (AirDrop, USB, chia sẻ nội bộ…).

**Mở báo cáo trong Excel:** `report.csv` là CSV dấu phẩy, UTF-8, không có BOM. Đừng bấm đúp (Excel Windows có thể hiển thị sai tiếng Việt ở cột `input`); dùng *Data → From Text/CSV*, chọn **UTF-8**, dấu phân cách **Comma**, và đặt các cột `input`, `e164` ở dạng **Text** để Excel không đổi số.

## 13. Cập nhật, quay lại bản cũ, gỡ cài đặt

**Cập nhật:** nhận file mới (làm lại mục 2–3 cho phiên bản mới, tên thư mục có số phiên bản mới), rồi:

```sh
bash ~/Downloads/phone-app-checker-<phiên bản mới>-macos-arm64/install.sh
```

Chương trình mới được chép vào thư mục riêng, `current` đổi sang bản mới. **Cấu hình, phiên đăng nhập và kết quả giữ nguyên.** Bản cũ được giữ lại; trình cài đặt in lệnh `rm -rf` để xóa nếu bạn muốn. Cơ sở dữ liệu kết quả được nâng cấp ngay lần đầu bản mới chạy; nếu nâng cấp từ 0.2.0 hoặc 0.1.0 thì cả file cấu hình cũng vậy. Chương trình giữ lại bản sao của các file cũ (mục 10).

**Quay lại bản cũ** (ví dụ `0.3.0`). Bản cũ không đọc được cơ sở dữ liệu mà bản mới đã nâng cấp, nên trước hết hãy đặt lại bản sao, trong lúc không có lệnh `phone-app-checker` nào đang chạy (với 0.1.0, dùng `checker.db.v2.bak`):

```sh
cd ~/Library/Application\ Support/phone-app-checker/data
cp checker.db.v3.bak restored.db && rm -f checker.db checker.db-wal checker.db-shm && mv restored.db checker.db
```

Nếu không có bản sao, lệnh báo lỗi, dừng lại và không thay đổi gì. Các kết quả có được sau khi nâng cấp không nằm trong bản sao. Với 0.2.0, chép thêm `checker.config.json.v2.bak` đè lên `checker.config.json`; với 0.1.0 thì chép `checker.config.json.v1.bak`; riêng 0.3.0 không cần đổi cấu hình. Sau đó chuyển chương trình về bản cũ:

```sh
bash ~/Applications/phone-app-checker/0.3.0/install.sh
```

**Gỡ cài đặt** (xóa chương trình, lệnh, đoạn PATH; **giữ lại** cấu hình, phiên đăng nhập, kết quả):

```sh
bash ~/Applications/phone-app-checker/current/uninstall.sh
```

**Gỡ và xóa luôn dữ liệu** (không thể khôi phục – mất toàn bộ phiên đăng nhập, kết quả đã lưu cùng các bản sao `checker.db.v….bak`, và cấu hình):

```sh
bash ~/Applications/phone-app-checker/current/uninstall.sh --purge-data
```

Chương trình hỏi lại; gõ đúng `DELETE` (chữ hoa) để xác nhận. **Nếu gõ sai hoặc để trống, chương trình vẫn được gỡ** (lệnh, đoạn PATH block, thư mục cài đặt) và chỉ dữ liệu được giữ lại; lúc đó lệnh `~/Applications/phone-app-checker/current/uninstall.sh` ở trên **không còn nữa**. Muốn xóa dữ liệu sau này, chạy `uninstall.sh` **trong gói đã tải/giải nén** (ví dụ `bash ~/Downloads/phone-app-checker-0.3.0-macos-arm64/uninstall.sh --purge-data`); nó vẫn đọc `dataDir` trong `checker.config.json` **trước** khi xóa và báo thư mục `dataDir` nằm ngoài (sẽ **không** bị xóa). Nếu không xác định chắc chắn được `dataDir`, nó từ chối xóa và giữ nguyên cấu hình – xem `dataDir` trong file đó và tự xóa thư mục ấy. Trước khi xóa nên đăng xuất các thiết bị đã liên kết trên đ…

Khi chương trình đã gỡ, `uninstall.sh` đọc `checker.config.json` bằng **trình phân tích JSON thật** (Node đi kèm trong gói, hoặc `osascript` có sẵn của macOS) – giống hệt cách chương trình đọc, nên khóa viết kiểu `"\u0064ataDir"` vẫn được nhận ra. Nó **không bao giờ** suy ra "không có `dataDir`" từ việc tìm chuỗi văn bản. Nếu không có trình phân tích nào, không đọc được file hoặc file không phải JSON hợp lệ, `--purge-data` từ chối (chưa xóa gì, giữ nguyên cấu hình); gỡ cài đặt không kèm `--purge-data` vẫn chạy và ghi chú rằng `dataDir` không đọc được chắc chắn.

Cài, cài lại và gỡ cài đặt đều **từ chối** khi còn bất kỳ lệnh `phone-app-checker` nào đang chạy (kể cả `report`, `accounts`, `doctor`) sau ~3 giây chờ. Riêng file `check.lock` (mục 14) chỉ làm **cài lại cùng phiên bản** và **gỡ cài đặt** bị từ chối; cài sang một phiên bản **khác** không xét `check.lock` (các lệnh của bản 0.1.0 trở lên vẫn được bảo vệ bằng việc đăng ký lệnh đang chạy ở trên). Gỡ cài đặt cũng từ chối (chưa xóa gì) nếu thư mục dữ liệu hay `dataDir` nằm **bên trong** `~/Applications/phone-app-checker` (sẽ bị xóa theo).

`--purge-data` chỉ xóa nguyên một thư mục khi nó đúng là thư mục **riêng tên `phone-app-checker`** (mặc định `~/Library/Application Support/phone-app-checker`) và chứa `checker.config.json` hoặc `data/checker.db` thật (không phải symlink). Nó **từ chối** – kể cả khi có `--yes` và dù có file đánh dấu – nếu đường dẫn là: thư mục home hay thư mục cha của nó, symlink, không thuộc về bạn, thư mục riêng của bạn (`Documents`, `Desktop`, `Downloads`, `Library`, …), trùng/bao lấy thư mục cài đặt, hoặc một thư mục tùy chọn không tên `phone-app-checker`. Khi bị từ chối không có gì bị xóa: hãy tự xóa những gì bạn đã tạo trong đó (`checker.config.json`, thư mục `data`). Nếu `dataDir` trong cấu hình là đường dẫn tuyệt đối **ngoài** thư mục đó thì nó **không bị xóa**; lệnh in rõ đường dẫn còn lại để bạn tự xử lý.

`--purge-data` cũng từ chối chính thư mục đồng bộ (`~/Library/Mobile Documents`, `~/Library/CloudStorage` và từng thư mục con của nó, `~/Dropbox*`, `~/Google Drive*`, `~/OneDrive*`, `~/Box`, `~/Box Sync`, `~/Box Drive`, `~/iCloud Drive`) để không bao giờ xóa cả kho đồng bộ của bạn. Nếu bạn từng đặt thư mục dữ liệu riêng tên `phone-app-checker` (có file đánh dấu) *bên trong* một thư mục đồng bộ từ bản cũ, chỉ thư mục riêng đó được xóa; hãy chuyển dữ liệu ra ổ cục bộ sau đó.

## 14. Sự cố thường gặp

**`command not found: phone-app-checker`**
Mở **cửa sổ Terminal mới** sau khi cài. Vẫn không được:

```sh
export PATH="$HOME/.local/bin:$PATH"
phone-app-checker --version
```

Nếu chạy được thì PATH chưa được ghi vĩnh viễn (ví dụ shell của bạn không phải zsh/bash); trình cài đặt đã in dòng cần thêm vào file khởi động shell. Hoặc chạy bằng đường dẫn đầy đủ: `~/Applications/phone-app-checker/current/phone-app-checker --version`.

**macOS báo "cannot be opened because the developer cannot be verified" / "Apple cannot check it for malicious software" (nhà phát triển chưa được xác định)**
macOS đánh dấu file tải từ Internet. Trình cài đặt đã gỡ dấu này khỏi bản đã cài; nếu vẫn bị chặn và file **đã qua bước kiểm tra checksum ở mục 2**, chạy:

```sh
xattr -dr com.apple.quarantine ~/Applications/phone-app-checker
xattr -dr com.apple.quarantine ~/Downloads/phone-app-checker-0.3.0-macos-arm64
```

Nếu vẫn bị chặn: *System Settings → Privacy & Security* → kéo xuống phần thông báo về `node` hoặc `phone-app-checker` → **Open Anyway**, rồi chạy lại. Nếu Mac do công ty quản lý (MDM) có thể chặn chương trình chưa được ký/duyệt: báo người quản trị IT hoặc người gửi bản này, kèm nội dung thông báo.

**macOS báo "is damaged and can't be opened" / "will damage your computer" – DỪNG, đây là trường hợp khác**
Đừng chạy `xattr` và đừng bấm **Open Anyway**. Thông báo này nghĩa là file có thể hỏng hoặc bị sửa: xóa thư mục giải nén, nhận lại file từ người gửi, lặp lại mục 2 (`shasum -c` phải ra `OK`), và nếu vẫn lỗi thì báo người gửi kèm nguyên văn thông báo. **Không bao giờ** tắt SIP hay tắt Gatekeeper toàn máy (`spctl --master-disable`) để chạy bản này – không cần thiết và làm Mac kém an toàn.

**Thông báo về Rosetta / máy Intel / "not an Apple Silicon Mac"**
Bản này chỉ chạy trên chip Apple Silicon, trong Terminal **chạy native**. Nếu máy là M1/M2/M3… nhưng báo đang chạy qua Rosetta: Finder → *Applications → Utilities → Terminal* → bấm chuột phải → *Get Info* → bỏ chọn **Open using Rosetta** → mở lại Terminal. Kiểm tra: `uname -m` phải in `arm64`. Nếu in `x86_64` trên máy Apple Silicon, vẫn đang ở Rosetta. Mac Intel thật sự không hỗ trợ bản này.

**"macOS quá cũ" / báo cần 13.5**
Cần macOS 13.5 trở lên. Cập nhật tại *System Settings → General → Software Update*. Không cập nhật được → không chạy được bản này (báo người gửi).

**`Operation not permitted` / "Permission denied" khi đọc file trong *Downloads*, *Documents* hoặc *Desktop* (hoặc cửa sổ hỏi quyền bị lỡ bấm Don't Allow)**
macOS chặn ứng dụng Terminal đọc các thư mục này cho tới khi bạn cho phép. Mở *System Settings → Privacy & Security → Files & Folders*, tìm **đúng ứng dụng Terminal bạn đang dùng** (Terminal, iTerm, …) và bật thư mục cần dùng, rồi mở cửa sổ Terminal mới. Cách sạch hơn: chép file vào `~/phone-checks` (mục 7) rồi chạy ở đó. **Không** cần *Full Disk Access* và **không** dùng `sudo`.

**`check.lock` / "Another check or login is already running" / cài đặt hoặc gỡ từ chối vì đang có lệnh chạy**
Chỉ cho phép một lệnh `check`/`login`/`account-reset` tại một thời điểm (tránh dùng một tài khoản hai lần). Thông báo của chương trình: `Another check or login is already running (pid …, lock …). Wait for it to finish; if nothing is running, delete <đường dẫn file khóa> (the pid may have been reused after a crash or power cut).` Sau khi khởi động lại máy, số pid trong file khóa có thể đã được tiến trình khác dùng lại nên trông như "vẫn đang chạy": kiểm tra bằng `ps aux | grep phone-app-checker` rồi xóa đúng file được nêu. Đợi lệnh kia xong hoặc đóng cửa sổ Terminal đang chạy nó (Ctrl-C trước). Khi chạy lại `check`/`login`, một khóa do tiến trình đã chết để lại (hoặc file khóa hỏng) được tự thu hồi. **Trình cài đặt và gỡ cài đặt thì không tự thu hồi** – chúng chỉ kiểm tra file có tồn tại (`Đang có lệnh chạy … check.lock`). Nếu **chắc chắn** không còn lệnh nào chạy (kiểm tra `ps aux | grep phone-app-checker`) mà vẫn bị chặn, xóa file:

```sh
rm ~/Library/Application\ Support/phone-app-checker/data/check.lock
```

Trình cài đặt/gỡ tìm file khóa ở đúng thư mục dữ liệu mà chương trình đang dùng: thư mục `dataDir` trong `checker.config.json` (mặc định `data/`; có thể là `./store` hay đường dẫn tuyệt đối) và mọi file `check.lock` nằm ngay trong thư mục dữ liệu của chương trình. Thông báo từ chối luôn ghi rõ đường dẫn file khóa cần xóa.

**`Lock recovery was interrupted: … was left by a process that is no longer running … Repair: … delete …check.lock.reclaim`**
Một lệnh bị buộc dừng đúng lúc đang dọn khóa cũ. Chương trình **cố ý không tự sửa** (sửa sai có thể để hai lệnh cùng dùng một tài khoản). Làm theo thứ tự: (1) đóng mọi cửa sổ Terminal đang chạy phone-app-checker và kiểm tra `ps aux | grep phone-app-checker` không còn tiến trình nào; (2) xóa **đúng file mà thông báo nêu** (thường `~/Library/Application Support/phone-app-checker/data/check.lock.reclaim`); (3) chạy lại lệnh – khóa `check.lock` cũ sẽ được thu hồi như bình thường. Thông báo `Could not acquire the run lock …` nói thêm tên file `check.lock.reclaim`: có tiến trình khác đang dọn khóa – đợi vài giây rồi chạy lại; nếu ở lần chạy lại vẫn bị chặn và `ps` không thấy lệnh nào đang chạy, xóa đúng file `check.lock.reclaim` nêu trong thông báo.

**`An earlier install or uninstall of phone-app-checker was interrupted: …maintenance.lock was left by …`** (mọi lệnh đều từ chối, không mở gì)
Lần cài/gỡ trước bị ngắt khi đang giữ khóa bảo trì. Chắc chắn không còn `install.sh`/`uninstall.sh` hay lệnh phone-app-checker nào đang chạy, xóa file `maintenance.lock` được nêu (trong `~/Library/Application Support/phone-app-checker-lifecycle/`), rồi chạy lại `install.sh` của gói đã tải để chắc chắn bản cài còn nguyên. **`An install or uninstall … is in progress (pid …, <file>)`** / **`a phone-app-checker command is running (pid …, file <file>)`**: bên kia có vẻ còn sống – đợi nó xong hoặc đóng cửa sổ Terminal tương ứng, rồi làm lại. Nhưng sau mất điện/khởi động lại, pid trong file có thể đã bị tiến trình khác dùng lại: nếu `ps aux | grep -E 'phone-app-checker|install.sh|uninstall.sh'` cho thấy **không** có gì đang chạy, xóa đúng file mà thông báo ghi (`If nothing is running, delete <file>`). Chương trình không bao giờ tự xóa các file này.

**`… is your Documents folder (hoặc Desktop, …), which holds your own files; refusing to use it …` / `… is, or lies inside, the synced folder …` / `… overlaps the installation folder …`**
`PHONE_APP_CHECKER_HOME` hoặc `dataDir` đang trỏ vào thư mục riêng của bạn, vào thư mục đồng bộ (iCloud Drive, `~/Library/CloudStorage/*`, Dropbox, Google Drive, OneDrive, Box) hoặc vào/bao lấy `~/Applications/phone-app-checker`. Đừng cố vượt qua: dữ liệu khách hàng và phiên đăng nhập không được nằm trong thư mục đồng bộ. Dùng một thư mục con riêng ngoài các nơi đó (thông báo gợi ý tên), hoặc bỏ cấu hình tùy chỉnh để dùng mặc định.

**`Database was written by a newer version (schema 4, supported 3)`**
Bạn đang chạy một bản dựng cũ hơn trên dữ liệu đã được bản mới nâng cấp (mục 10). Hãy cài lại bản mới, hoặc đặt lại bản sao cơ sở dữ liệu (mục 13). Chỉ khi chấp nhận mất kết quả đã lưu mới đổi tên `checker.db` (và `-wal`/`-shm`) để bản cũ tạo lại.

**`no valid phone numbers (N invalid)` / `Cannot find a phone column` / `Cannot tell how the columns are separated`**
Chương trình dừng trước khi hỏi bất kỳ ứng dụng nào. Mở file và xem lại cột số điện thoại. Trong menu, bạn tự chọn được cột; khi gõ lệnh, dùng `--column phone` hoặc `--column 2`. Nếu là CSV, hãy thử đưa file Excel (mục 7). Chú ý Excel có thể đã đổi số thành dạng khoa học. Thông báo cố ý không in số điện thoại trong file.

**`INCOMPLETE`**
Không phải lỗi mà là cảnh báo kết quả chưa đủ: xem "Khung INCOMPLETE" ở mục 9.

**Bị giới hạn tốc độ (throttling) – `cooling down until …`, `rate limit`, `FLOOD_WAIT`, nhiều số `unknown`**
Ứng dụng đã bảo chương trình chậm lại; tài khoản tạm nghỉ vài giờ đến 24 giờ (Telegram/WhatsApp/Matrix 6 giờ, Zalo/LINE 24 giờ, Viber 12 giờ, Threema 1 giờ nếu ứng dụng không nói rõ). Nếu ứng dụng yêu cầu chờ ngắn hơn, tài khoản vẫn nghỉ đủ chừng đó. Đây là cơ chế bảo vệ, không phải lỗi. Xem trạng thái bằng `phone-app-checker accounts`. Cách xử lý: chờ rồi chạy lại `check` (số `unknown` được thử lại); dùng thêm tài khoản; giảm `batchSize`/`dailyCap`/tăng `minIntervalMs` trong file cấu hình; không dùng tài khoản mới tinh. Nếu thấy `DISABLED` (ví dụ `PEER_FLOOD`, WhatsApp bị gỡ liên kết): cần người xử lý – kiểm tra điện thoại/tài khoản, rồi `login <ứng dụng> --account <tên>` lại hoặc `phone-app-checker account-reset <ứng dụng> <tên>` sau khi đã xử lý nguyên nhân. Danh sách lớn có thể chạy nhiều ngày; xem `caffeinate` và `--no-wait` ở mục 8.

**`adb not found` / "no Android device ready" (chỉ Viber)**
Cài Android platform-tools (cung cấp `adb`), bảo đảm `adb version` chạy được; hoặc điền `apps.viber.options.adbPath`. Cắm máy Android/mở máy ảo, `adb devices` phải liệt kê máy ở trạng thái `device`. Chi tiết: `~/Applications/phone-app-checker/current/app/docs/viber-setup.md`. Nếu không dùng Viber, để `"enabled": false`.

**`doctor` báo `FAIL config`**
File `checker.config.json` sai cú pháp JSON hoặc có khóa lạ/giá trị không hợp lệ. Dòng lỗi nói rõ chỗ sai; sửa rồi chạy lại, hoặc đổi tên file để tạo lại bản mẫu (mục 5).

**`Cannot open the results database … The disk is full` / `… cannot be read or written here` / `… Another program is using it`**
Kết quả đã lưu vẫn còn nguyên, kể cả khi lỗi xảy ra lúc nâng cấp: chưa có gì bị thay đổi. Hãy giải phóng dung lượng ổ đĩa (việc nâng cấp cần chỗ cho thêm một bản sao cơ sở dữ liệu), kiểm tra quyền ghi vào thư mục, hoặc đóng các cửa sổ khác của chương trình, rồi chạy lại lệnh. Đừng xóa hay di chuyển `checker.db`.

**`doctor` báo `FAIL data`**
Thư mục dữ liệu bị lỗi quyền, bị thay bằng liên kết tắt (symlink) hoặc thuộc người dùng khác. Không đổi thủ công; gửi nội dung dòng lỗi cho người hỗ trợ (mục 12).

**Hỏi hỗ trợ cần gì:** kết quả `phone-app-checker --version` và `phone-app-checker doctor`, chip và phiên bản macOS, nguyên văn khung `INCOMPLETE` và thông báo lỗi (mục 12, bước E).
