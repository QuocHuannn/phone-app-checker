# phone-app-checker – Hướng dẫn cài đặt và dùng thử trên Windows (bản beta)

> Dùng máy Mac? Xem [install-macos.vi.md](install-macos.vi.md). Phần mềm theo giấy phép GPL-3.0-or-later; xem thêm [responsible-use.md](responsible-use.md) (tiếng Anh) về việc dùng có trách nhiệm.

Tài liệu này dành cho người **không cần biết lập trình**. Không cần cài Node.js hay phần mềm nào khác: mọi thứ đã nằm sẵn trong file zip. Không cần quyền quản trị viên.

> **Đây là bản beta.** Chương trình **chưa được thử trên máy Windows 10 hay Windows 11 thật**. Những điều chưa ai kiểm chứng: cảnh báo của Windows khi mở file tải về, chữ và biểu tượng trong cửa sổ cũ của Windows 10, quét mã QR trên màn hình, gõ tiếng Việt bằng UniKey, phần mềm diệt virus. Những gì đã và chưa kiểm tra: [windows-checks.md](windows-checks.md#state) (tiếng Anh). Nếu gặp lỗi, hãy làm theo mục 9.
>
> **Đọc trước khi dùng.** Telegram, WhatsApp, Zalo, LINE và Viber được tra cứu bằng các cách *không chính thức*. Cách dùng này **vi phạm điều khoản sử dụng** của các ứng dụng đó, và tài khoản dùng để kiểm tra có thể bị giới hạn hoặc bị khóa. Chỉ dùng **SIM/tài khoản riêng, chấp nhận mất**, và chỉ kiểm tra số của những người đã đồng ý. Với tài khoản thật, mới chỉ WhatsApp được thử một lần, trên máy Mac và với bản 0.1.0.

## Bắt đầu nhanh

1. **Tải** file `phone-app-checker-<phiên bản>-windows-x64.zip` từ [trang phát hành](https://github.com/QuocHuannn/phone-app-checker/releases).
2. **Bỏ chặn** file zip (mục 2), rồi **giải nén** (mục 3).
3. **Bấm đúp** *Phone App Checker* trong thư mục `phone-app-checker`. Lần đầu, chương trình hỏi bạn dùng ngôn ngữ nào.
4. **Đăng nhập một tài khoản** dành riêng cho việc này: bấm `3`.
5. **Chạy thử với những người bạn đã biết đáp án**: bấm `5`. Chỉ có cách đó mới cho biết app trả lời có đáng tin không.
6. **Kiểm tra danh sách**: bấm `1`, kéo file Excel hoặc CSV thả vào cửa sổ **đang mở** (đừng thả lên biểu tượng), nhấn Enter, xem kế hoạch rồi bắt đầu.

## Mục lục

1. [Bạn cần gì](#1-bạn-cần-gì)
2. [Bỏ chặn file zip](#2-bỏ-chặn-file-zip)
3. [Giải nén](#3-giải-nén)
4. [Mở chương trình](#4-mở-chương-trình)
5. [Biểu tượng trên Desktop](#5-biểu-tượng-trên-desktop)
6. [Dùng hằng ngày: những điểm khác máy Mac](#6-dùng-hằng-ngày-những-điểm-khác-máy-mac)
7. [Dữ liệu và quyền riêng tư](#7-dữ-liệu-và-quyền-riêng-tư)
8. [Cập nhật và gỡ cài đặt](#8-cập-nhật-và-gỡ-cài-đặt)
9. [Sự cố thường gặp](#9-sự-cố-thường-gặp)

## 1. Bạn cần gì

- **Windows 10 hoặc Windows 11, loại 64-bit (x64).** Kiểm tra: *Settings (Cài đặt) → System (Hệ thống) → About (Giới thiệu)*, dòng *System type* phải ghi `x64-based processor`. Máy dùng chip ARM chưa được hỗ trợ.
- Khoảng 600 MB dung lượng trống nếu bạn cài vào máy (file zip khoảng 50 MB). Cài xong có thể xóa file zip và thư mục đã giải nén.
- Mỗi app cần kiểm tra cần có **tài khoản riêng**, và điện thoại của tài khoản đó ở bên cạnh lúc đăng nhập lần đầu.
- Chỉ Viber: thêm một máy Android và công cụ `adb`. Phần này khó, cần người biết kỹ thuật, và chưa được thử trên Windows.

## 2. Bỏ chặn file zip

Windows đánh dấu mọi file tải từ Internet. Khi giải nén, dấu này được chép sang từng file, và Windows có thể cảnh báo hoặc không cho mở chương trình. Vì vậy hãy làm bước này **trước khi giải nén**:

1. Bấm chuột phải vào file zip, chọn **Properties (Thuộc tính)**.
2. Ở cuối thẻ *General (Chung)*, đánh dấu ô **Unblock (Bỏ chặn)**. Không thấy ô này thì bỏ qua cả mục 2.
3. Bấm **OK**.

> **Chỉ bỏ chặn khi bạn chắc file đến từ [trang phát hành chính thức](https://github.com/QuocHuannn/phone-app-checker/releases).** Muốn chắc chắn hơn, hãy so mã SHA-256: bấm nút Start, gõ `powershell`, nhấn Enter, rồi chạy lệnh dưới đây (thay tên file cho đúng). Dãy chữ số hiện ra phải giống dãy ghi ở cuối trang phát hành, không kể chữ hoa hay chữ thường.
>
> ```powershell
> Get-FileHash "$HOME\Downloads\phone-app-checker-0.4.0-windows-x64.zip"
> ```

Chương trình **chưa có chữ ký số**. File `node.exe` đi kèm là bản chính thức của Node.js, không bị sửa.

## 3. Giải nén

Bấm chuột phải vào file zip, chọn **Extract All… (Giải nén tất cả…)**, rồi bấm **Extract (Giải nén)**.

**Đừng mở chương trình ngay trong file zip.** Khi đó Windows chỉ lấy ra một file, và cửa sổ hiện dòng `Hay giai nen file zip truoc`.

Nên giải nén vào thư mục có đường dẫn ngắn, ví dụ *Downloads*. Windows không chịu các đường dẫn dài hơn 260 ký tự.

Trong thư mục `phone-app-checker` có:

| File | Để làm gì |
| --- | --- |
| `Phone App Checker` | Mở chương trình |
| `Tao bieu tuong Desktop` | Cài vào máy và đặt biểu tượng trên Desktop (không bắt buộc) |
| `Go cai dat` | Gỡ chương trình |
| `HUONG DAN` | Tóm tắt của trang này |
| `app`, `runtime` | Chương trình và Node.js. Đừng sửa hay xóa. |

## 4. Mở chương trình

Bấm đúp **Phone App Checker**. Một cửa sổ đen hiện ra với chương trình ở trong.

- **Nếu Windows hiện khung xanh "Windows protected your PC"** thì file còn dấu tải từ Internet. Tốt nhất là xóa thư mục đã giải nén và làm lại từ mục 2.
- **Nếu Windows nói Smart App Control đã chặn** (chỉ có ở Windows 11): khung này không có nút cho qua. Hãy xóa thư mục đã giải nén và làm lại từ mục 2. Nếu vẫn bị chặn, **đừng tắt Smart App Control** chỉ để chạy bản beta này: tắt rồi có thể không bật lại được. Hãy báo cho chúng tôi (mục 9).
- **Máy của công ty** có thể cấm chương trình lạ. Hãy hỏi người phụ trách máy tính.

Lần đầu, chương trình đề nghị *Tiếng Việt*; nhấn Enter để đồng ý, hoặc chọn ngôn ngữ khác. Muốn đổi sau này: bấm `L`.

Các màn hình (màn hình chính, kế hoạch, màn hình kết thúc) và cách đăng nhập từng app giống hệt bản cho máy Mac. Xem [Bắt đầu nhanh](install-macos.vi.md#bắt-đầu-nhanh), [Đăng nhập tài khoản](install-macos.vi.md#6-đăng-nhập-tài-khoản-cho-từng-ứng-dụng) và [File danh sách số](install-macos.vi.md#7-file-danh-sách-số-excel-hoặc-csv) trong hướng dẫn đó, cùng mục 6 dưới đây.

## 5. Biểu tượng trên Desktop

Không bắt buộc. Bấm đúp **Tao bieu tuong Desktop**. Chương trình được chép vào máy cho riêng bạn, và một biểu tượng *Phone App Checker* hiện trên Desktop. Sau đó bạn có thể xóa file zip và thư mục đã giải nén.

Nếu Windows không cho tạo biểu tượng, chương trình đặt một file nhỏ cùng tên trên Desktop, cũng mở bằng cách bấm đúp. Nếu cả việc đó cũng không được, cửa sổ cho biết phải mở file nào.

## 6. Dùng hằng ngày: những điểm khác máy Mac

- **Thả file vào cửa sổ:** kéo file từ thư mục thả vào cửa sổ đang mở, rồi nhấn Enter. **Đừng thả file lên biểu tượng** hay lên file *Phone App Checker*: Windows đưa tên file vào dòng lệnh, và một tên file lạ có thể bị hiểu thành lệnh. Bạn cũng có thể bấm chuột phải vào file, chọn *Copy as path (Sao chép dưới dạng đường dẫn)*, rồi dán vào.
- **Cửa sổ tự mở rộng** để đủ chỗ cho mã QR. Nếu mã vẫn không vừa, chương trình báo cần bao nhiêu dòng và cột: hãy kéo góc cửa sổ cho to ra, hoặc giữ Ctrl và lăn chuột để thu nhỏ chữ.
- **Đừng bấm chuột vào trong cửa sổ khi đang kiểm tra.** Ở cửa sổ cũ của Windows 10, bấm chuột là bắt đầu chọn chữ và chương trình bị **tạm dừng**. Tiêu đề cửa sổ khi đó có chữ *Select* (hoặc *Chọn*). Nhấn `Esc` để chạy tiếp.
- **Dừng:** nhấn Ctrl+C **một lần**. Chương trình làm nốt những số vừa gửi và lưu kết quả. Đừng đóng cửa sổ bằng dấu X: Windows chỉ cho chương trình vài giây. Các câu trả lời đã nhận vẫn được lưu, nhưng file kết quả có thể chưa có; mở lại rồi bấm `C` để làm tiếp.
- **File kết quả đang mở trong Excel** thì Windows không cho thay. Chương trình giữ nguyên file đó và lưu kết quả mới bên cạnh, với số 2 ở cuối tên.
- **Máy không tự ngủ khi đang kiểm tra:** chương trình có đề nghị Windows như vậy, nhưng **không bảo đảm**; công ty có thể cấm. Hãy cắm điện và để máy mở nắp. Với danh sách dài, hãy xem *Settings → System → Power (Nguồn)*. Màn hình vẫn có thể tắt.
- **Thông báo khi xong:** Windows có thể hiện một thông báo nhỏ, ghi tên *Windows PowerShell* phía trên. Nếu bạn tắt thông báo hoặc bật chế độ không làm phiền thì sẽ không thấy; màn hình kết thúc vẫn chờ bạn.

Nếu cần gõ lệnh, hãy cài vào máy trước (mục 5), rồi mở *Command Prompt* trong **thư mục chứa danh sách của bạn** (gõ `cmd` vào thanh địa chỉ của thư mục, nhấn Enter). Luôn đặt đường dẫn và tên file trong dấu nháy kép:

```bat
"%LOCALAPPDATA%\Programs\phone-app-checker\Phone App Checker.cmd" doctor
"%LOCALAPPDATA%\Programs\phone-app-checker\Phone App Checker.cmd" check "khach hang.xlsx" --out "ket qua.xlsx"
```

Đừng làm việc trong thư mục của chương trình: chương trình không lưu kết quả ở đó, vì khi cập nhật hoặc gỡ cài đặt thư mục này bị xóa. Các lệnh giống như trong [tài liệu tham khảo](reference.md) (tiếng Anh); ở đó viết `phone-app-checker`, bạn thay bằng dòng trong dấu nháy ở trên.

## 7. Dữ liệu và quyền riêng tư

| Thư mục | Nội dung | Khi gỡ cài đặt |
| --- | --- | --- |
| `%LOCALAPPDATA%\phone-app-checker` | Cài đặt, các tài khoản đã đăng nhập, mọi số đã kiểm tra | **Được giữ**, trừ khi bạn gõ `XOA` |
| `%LOCALAPPDATA%\Programs\phone-app-checker` | Chương trình, nếu bạn đã cài (mục 5) | Bị xóa |
| `%LOCALAPPDATA%\phone-app-checker-lifecycle` | Dấu hiệu cho biết có lệnh nào đang chạy | Bị xóa |

Muốn mở một thư mục: chép dòng `%LOCALAPPDATA%\…` vào thanh địa chỉ của một cửa sổ thư mục, rồi nhấn Enter.

- Dữ liệu chỉ nằm trên máy này. Các tài khoản Windows thông thường khác trên máy không đọc được; **quản trị viên của máy thì đọc được**.
- Dữ liệu **không được mã hóa**. Nếu máy có thể bị mất, hãy bật BitLocker hoặc *Device encryption (Mã hóa thiết bị)*.
- File kết quả có quyền truy cập của thư mục bạn lưu, vì vậy đừng lưu vào thư mục dùng chung.
- **OneDrive:** Desktop và Documents thường được tự động đồng bộ. File kết quả lưu ở đó cũng được tải lên OneDrive. Màn hình kế hoạch báo trước khi thư mục kết quả đang được đồng bộ. Riêng thư mục dữ liệu thì chương trình không cho đặt trong OneDrive, Dropbox hay Google Drive.
- **Ổ đĩa riêng của Google Drive** (ví dụ `G:`): chương trình cố nhận ra ổ này, nhưng không bảo đảm. Nếu bạn tự đổi chỗ đặt thư mục dữ liệu, đừng bao giờ chọn ổ đó: các tài khoản đã đăng nhập sẽ bị chép lên mạng. Thư mục mặc định thì an toàn.
- Xóa một người, dọn kết quả cũ: bấm `6`.

## 8. Cập nhật và gỡ cài đặt

**Cập nhật.** Tải file zip mới, bỏ chặn và giải nén (mục 2 và 3).

- Nếu bạn có biểu tượng trên Desktop: đợi mọi lần kiểm tra kết thúc, rồi bấm đúp *Tao bieu tuong Desktop* trong thư mục **mới**. Biểu tượng từ đó mở bản mới, dữ liệu được giữ.
- Nếu không: xóa thư mục cũ và dùng thư mục mới. Dữ liệu không nằm trong đó, nhưng hãy xem bạn có để danh sách nào của mình ở đó không.

Lần đầu bản mới mở dữ liệu của bạn, nó có thể nâng cấp dữ liệu và giữ lại một bản sao. Bản cũ khi đó không mở được dữ liệu nữa.

**Gỡ cài đặt.**

1. Đóng mọi cửa sổ của chương trình.
2. Trong từng app trên điện thoại, gỡ máy tính này khỏi danh sách thiết bị. Việc gỡ cài đặt không đăng xuất giúp bạn.
3. Bấm đúp **Go cai dat** trong thư mục đã giải nén. Nếu đã xóa thư mục đó, hãy mở `%LOCALAPPDATA%\Programs\phone-app-checker`; ở đó cũng có file này.
4. Chương trình hỏi có xóa luôn dữ liệu không. Gõ `XOA` rồi nhấn Enter để xóa; chỉ nhấn Enter để giữ lại.

File của bạn, như danh sách và kết quả, không bị xóa, kể cả khi bạn để nhầm ngay trong thư mục của chương trình hay thư mục dữ liệu: chương trình cho biết chúng nằm ở đâu.

**Trừ các file nằm trong những thư mục con của riêng chương trình**: `app` và `runtime` (bị xóa khi cập nhật hoặc gỡ cài đặt), và `data\sessions` (bị xóa khi bạn gõ `XOA`). Đừng để file của bạn ở đó.

## 9. Sự cố thường gặp

**Cửa sổ hiện `Hay giai nen file zip truoc`**
Bạn đã mở chương trình ngay trong file zip, hoặc thư mục giải nén bị thiếu file. Hãy giải nén lại toàn bộ (mục 3). Phần mềm diệt virus cũng có thể đã xóa mất file `node.exe`: xem lịch sử của phần mềm đó.

**Cửa sổ hiện `Phone App Checker da dung vi co loi`**
Đọc dòng phía trên: nó cho biết lý do và cách sửa. Nhấn một phím bất kỳ để đóng cửa sổ.

**Cửa sổ hiện ra rồi biến mất ngay**
Windows hoặc phần mềm diệt virus đã chặn. Hãy làm lại từ mục 2.

**Có ô vuông thay cho biểu tượng, hoặc khung bị lệch**
Hãy chụp màn hình và gửi cho chúng tôi, kèm phiên bản Windows. Trong lúc chờ, bạn có thể dùng ứng dụng *Windows Terminal* (miễn phí trong Microsoft Store).

**`Phone App Checker đang mở, chưa gỡ gì`** hoặc **`Phone App Checker đang chạy`**
Đóng mọi cửa sổ của chương trình, đóng cả cửa sổ thư mục của chương trình, rồi thử lại.

**Máy tắt hoặc bạn đóng cửa sổ trong lúc đang cài**
Bản đang dùng không bị ảnh hưởng. Hãy bấm đúp *Tao bieu tuong Desktop* lần nữa.

**`File zip đã được giải nén đúng vào chỗ dành cho bản cài đặt`**
Chuyển thư mục đã giải nén sang *Downloads*, rồi thử lại.

**`… is, or lies inside, the synced folder …`**
Thư mục dữ liệu đang nằm trong OneDrive hoặc một thư mục đồng bộ khác. Hãy dùng thư mục mặc định, hoặc một thư mục không đồng bộ.

**Các sự cố khác** (app chặn tài khoản, kết quả chưa đủ, file danh sách không đọc được) giống trên máy Mac: xem [mục 14 của hướng dẫn cho Mac](install-macos.vi.md#14-sự-cố-thường-gặp).

**Báo lỗi:** mở một [issue](https://github.com/QuocHuannn/phone-app-checker/issues) và ghi rõ phiên bản Windows (nhấn phím Windows + R, gõ `winver`, nhấn Enter), kết quả của `"Phone App Checker.cmd" doctor`, và nguyên văn thông báo. **Không gửi** số điện thoại, file trong thư mục dữ liệu hay file kết quả.
