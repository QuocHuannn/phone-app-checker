import type { Catalog } from './index.ts';

/** Bahasa Indonesia: first draft, needs review by a native speaker. */
export const id = {
  menuCheck: 'Periksa file baru (Excel atau CSV)',
  menuAccounts: 'Akun',
  menuHistory: 'Hasil tersimpan dan riwayat',
  menuGuide: 'Panduan',
  menuSettings: 'Pengaturan: app, batas, bahasa, warna',
  menuQuit: 'Keluar',
  goodbye: 'Sampai jumpa.',

  languageUnknown: ({ input }) => `Tidak dipahami: "${input}". Ketik angka dari daftar, atau kode seperti en atau vi.`,
  languageChanged: ({ language }) => `Bahasa: ${language}.`,
  languageSaveFailed: 'Pilihan bahasa tidak dapat disimpan; hanya berlaku untuk sesi ini.',

  fileNotFound: ({ path }) => `File tidak ditemukan: ${path}`,
  notAFile: ({ path }) => `Ini bukan file: ${path}`,
  fileEmpty: ({ path }) => `File ini kosong: ${path}`,
  fileNoPermission: ({ path }) => `File tidak dapat dibaca (tidak ada izin): ${path}`,
  confirmHintYes: 'Y/t; y = ya, t = tidak',
  confirmHintNo: 'y/T; y = ya, t = tidak',
  confirmRetry: 'Ketik y (ya) atau t (tidak).',
  answerYes: 'y, ya, yes',
  answerNo: 't, tidak, n, no',

  askCsvIntro: 'Seret file CSV dari Finder ke jendela ini (atau ketik lokasinya), lalu tekan Enter.',
  askCsvPrompt: ({ hint }) => `File CSV (${hint}): `,
  askCsvHintBack: 'b = kembali',
  askCsvHintDefault: ({ path }) => `b = kembali · Enter = ${path}`,
  askReportPrompt: ({ path }) => `File laporan (Enter = ${path}; b = kembali): `,
  reportExists: ({ path }) => `File ${path} sudah ada dan bukan laporan sebelumnya untuk daftar ini. Timpa dan hilangkan isinya`,

  appsLoggedInHeader: 'Aplikasi yang sudah masuk:',
  appsChoosePrompt: 'Periksa aplikasi mana? (Enter = semua, atau angka dipisahkan koma; b = kembali): ',
  appSelectionUnknown: ({ token }) => `Tidak dipahami: "${token}". Ketik angka dari daftar di atas (contoh 1,2) atau tekan Enter untuk memilih semua.`,

  commandError: ({ error }) => `Kesalahan: ${error}`,
  commandFailed: ({ code }) => `Perintah gagal (kode ${code}). Anda tetap di menu.`,
  configUnreadable: ({ reason }) => `Konfigurasi tidak dapat dibaca: ${reason}`,
  configFixHint: ({ file }) => `Buka ${file} untuk memperbaikinya, lalu jalankan phone-app-checker doctor untuk memeriksa detailnya.`,

  checkNoAccounts: 'Belum ada akun yang masuk, jadi belum bisa memeriksa.',
  checkLoginNow: 'Masuk ke satu akun sekarang?',
  checkStarting: ({ apps }) => `Memulai pemeriksaan dengan: ${apps}. Bisa memakan waktu lama; tekan Ctrl+C satu kali untuk berhenti dan menyimpan laporan.`,
  reportDone: ({ path }) => `Selesai. Laporan: ${path}`,
  checkSummaryHint: 'Tabel ringkasan tiap aplikasi ada tepat di atas. Buka file laporan dengan Excel atau Numbers.',
  checkInterrupted: ({ path }) =>
    `Dihentikan di tengah jalan. Laporan (belum lengkap): ${path}. Jalankan lagi dengan file CSV yang sama untuk melanjutkan; hasil yang sudah ada tetap tersimpan.`,

  appNotSetUp: 'belum disiapkan',
  appLoggedIn: ({ count, names }) => `sudah masuk: ${count} akun (${names})`,
  loginAppsHeader: 'Aplikasi:',
  loginAppPrompt: ({ max }) => `Masuk ke aplikasi mana? (angka 1-${max}, b = kembali): `,
  loginUnknown: ({ input, max }) => `Tidak dipahami: "${input}". Ketik angka dari 1 sampai ${max}.`,
  askAccountPrompt: ({ name }) => `Nama akun (Enter = ${name}, b = kembali): `,
  accountNameInvalid: 'Gunakan hanya huruf tanpa aksen, angka, "-" atau "_" (maksimal 32 karakter, diawali huruf atau angka).',
  accountExists: ({ account, app }) => `Akun "${account}" untuk ${app} sudah ada. Masuk ulang akan mengganti sesi masuk yang lama.`,
  loginAgainConfirm: 'Tetap masuk ulang?',
  loginDone: ({ app, account }) => `Berhasil masuk ke ${app} (akun ${account}).`,
  loginNextStep: 'Langkah berikutnya: pilih 1 ("Periksa file CSV") untuk memeriksa nomor telepon dengan akun ini.',
  hintTelegram: 'Telegram akan meminta: nomor telepon (+84...), kode masuk (tidak tampil saat diketik), dan kata sandi dua langkah jika ada.',
  hintViber: 'Viber memerlukan ponsel Android yang terhubung dengan kabel USB (lihat docs/viber-setup.md).',
  hintLine: 'LINE akan memandu Anda di layar (lihat docs/line-setup.md).',
  hintThreema: 'Threema akan meminta: Gateway ID (diawali *, 8 karakter) dan rahasianya (tidak tampil saat diketik). Lihat docs/threema-setup.md.',
  hintMatrix: 'Matrix akan meminta: homeserver (Enter = matrix.org), nama pengguna, dan kata sandi (tidak tampil saat diketik). Kata sandi dipakai sekali dan tidak disimpan. Lihat docs/matrix-setup.md.',

  loginMethodPrompt: ({ max }) => `Pilih 1-${max} (Enter = 1; b = kembali): `,
  loginMethodInvalid: ({ max }) => `Ketik angka dari 1 sampai ${max}.`,
  loginFailed: ({ app, account }) => `Login ${app} (akun ${account}) belum selesai dan tidak ada yang disimpan. Anda kembali ke menu: pilih 2 untuk mencoba lagi.`,
  whatsappMethodIntro: 'Bagaimana Anda ingin menautkan WhatsApp?',
  whatsappMethodCode: 'Tautkan dengan nomor telepon: ketik kode 8 karakter di ponsel (disarankan)',
  whatsappMethodQr: 'Pindai kode QR dengan ponsel',
  whatsappMethodCodeDetail: 'Di ponsel: WhatsApp > Pengaturan > Perangkat tertaut > Tautkan dengan nomor telepon',
  whatsappMethodQrDetail: ({ need }) => `Butuh jendela minimal ${need}`,
  whatsappPhonePrompt: 'Nomor telepon akun WhatsApp yang ditautkan, dengan kode negara (contoh +84901234567; b = kembali): ',
  whatsappPhoneInvalid: 'Nomor telepon ini tidak valid. Sertakan kode negara, contoh +84901234567.',
  telegramMethodIntro: 'Bagaimana Anda ingin masuk ke Telegram?',
  telegramMethodQr: 'Pindai kode QR dengan aplikasi Telegram di ponsel (default)',
  telegramMethodCode: 'Ketik kode masuk yang dikirim Telegram, memakai nomor telepon Anda',
  hintTelegramQr:
    'Telegram akan menampilkan kode QR: di ponsel buka Telegram > Pengaturan > Perangkat > Tautkan Perangkat Desktop, lalu pindai. Kata sandi dua langkah, jika ada, ditanyakan setelah memindai (tidak tampil saat diketik).',

  telegramIntro: 'Telegram memerlukan api_id dan api_hash (diambil sekali, gratis):',
  telegramStep1: '1) Buka https://my.telegram.org/apps dan masuk dengan nomor telepon akun yang dipakai untuk memeriksa.',
  telegramStep2: '2) Buat sebuah "application" (nama bebas), lalu salin api_id (berupa angka) dan api_hash (32 huruf dan angka).',
  telegramStep3: 'Ketik keduanya di bawah. Keduanya disimpan di file konfigurasi yang hanya bisa Anda baca.',
  telegramSecretNote: 'api_hash bersifat rahasia: tidak tampil saat diketik maupun di tempat lain; jangan kirim ke siapa pun dan jangan tempel di obrolan.',
  telegramApiIdPrompt: 'api_id (hanya angka; b = kembali): ',
  telegramApiIdInvalid: 'api_id adalah angka yang hanya terdiri dari digit, contoh 1234567.',
  telegramApiHashPrompt: 'api_hash (32 karakter 0-9 dan a-f, tidak tampil saat diketik; b = kembali): ',
  telegramApiHashInvalid: 'api_hash terdiri dari tepat 32 karakter berupa angka 0-9 dan huruf a-f. Salin ulang dari my.telegram.org/apps.',
  telegramApiIdLooksLikeHash: 'Itu tampak seperti api_hash (kode panjang). api_id adalah angka pendek yang ditampilkan di atasnya.',
  telegramApiHashLooksLikeId: 'Itu tampak seperti api_id (angka pendek). api_hash adalah kode panjang 32 karakter yang ditampilkan di bawahnya.',
  telegramApiHashLength: ({ count }) => `api_hash yang Anda ketik memiliki ${count} karakter; harus tepat 32 (0-9 dan a-f). Salin ulang, tanpa ada yang tertinggal di depan atau belakangnya.`,
  telegramHashAccepted: ({ count }) => `api_hash diterima (${count} karakter, disembunyikan).`,
  telegramCredentialsSaved: ({ path }) => `api_id dan api_hash disimpan di ${path} (api_hash tidak ditampilkan).`,
  telegramSaveFailed: ({ reason }) => `Tidak bisa menyimpan api_id / api_hash: ${reason}`,
  stepLabel: ({ n, m }) => `Langkah ${n}/${m}`,
  tgStepKeys: 'Dapatkan kunci API Telegram gratis (sekali saja)',
  tgStepSave: 'Simpan kunci',
  tgStepSignIn: 'Pindai kode QR (atau masukkan nomor ponsel + kode)',
  tgWhyKeys: 'Kenapa perlu kunci? Telegram memintanya dari setiap program yang masuk ke Telegram. Kode QR muncul di Langkah 3, tepat setelah kunci disimpan.',
  tgKeysFound: 'Kunci API ditemukan: langkah 1 dan 2 sudah selesai.',
  tgFormFields: 'Di formulir: "App title" dan "Short name" boleh diisi apa saja (misalnya "Checker" dan "checker1"); "Platform: Other"; kosongkan kolom lain; lalu klik "Create application".',
  tgOpenPrompt: 'Buka https://my.telegram.org/apps di browser sekarang?',
  tgOpened: 'Dibuka di browser. Kembali ke jendela ini saat Anda sudah punya kedua nilainya.',
  tgOpenFailed: 'Tidak bisa membuka browser. Buka alamat di atas secara manual.',
  tgBackHint: 'Ketik b di pertanyaan mana pun untuk kembali.',
  telegramLinked: ({ who }) => `Akun Telegram ditautkan: ${who}.`,
  loginStepAccount: 'Beri nama akun ini',
  loginStepLink: 'Tautkan akun',
  telegramErrFlood: ({ wait }) => `Telegram meminta Anda menunggu ${wait} sebelum mencoba lagi (terlalu banyak percobaan). Akun Anda tidak bermasalah; coba lagi nanti.`,
  telegramErrMigrate: 'Telegram sedang memindahkan nomor ini ke server lain (PHONE_MIGRATE). Jalankan login lagi; biasanya berhasil di percobaan kedua.',
  telegramErrPasswordNeeded: 'Akun ini memakai kata sandi dua langkah (SESSION_PASSWORD_NEEDED). Jalankan login lagi dan ketik kata sandi itu saat diminta; tidak akan ditampilkan.',
  telegramErrPhoneInvalid: 'Telegram tidak menerima nomor telepon ini. Gunakan format internasional, misalnya +84901234567.',
  telegramErrCodeInvalid: 'Kode masuk salah. Periksa pesan terbaru dari Telegram dan coba lagi.',
  telegramErrCodeExpired: 'Kode masuk sudah kedaluwarsa. Jalankan login lagi untuk mendapatkan kode baru.',
  telegramErrPasswordInvalid: 'Kata sandi dua langkah salah. Jalankan login lagi dan ketik ulang.',
  telegramErrApiId: 'Telegram menolak api_id / api_hash (API_ID_INVALID). Salin kedua nilai lagi dari https://my.telegram.org/apps, lalu lihat docs/telegram-setup.md untuk mengganti yang sudah tersimpan.',
  telegramErrBanned: 'Telegram tidak mengizinkan nomor telepon ini untuk masuk (diblokir atau dibatasi oleh Telegram).',
  telegramErrTooMany: 'Telegram memblokir percobaan masuk lebih lanjut untuk nomor ini sementara (terlalu banyak percobaan). Tunggu beberapa jam, lalu coba lagi.',
  telegramErrGeneric: ({ code }) => `Telegram menolak permintaan (${code}). Coba lagi dalam beberapa menit; jika terus terjadi, lihat docs/telegram-setup.md.`,
  telegramErrTimeout: ({ seconds }) => `Telegram tidak menjawab dalam ${seconds} detik. Periksa koneksi internet (sebagian jaringan memblokir Telegram), lalu coba lagi.`,
  telegramErrDropped: 'Koneksi ke Telegram terputus saat pencarian. Ini biasanya sementara; nomor dalam batch ini belum diperiksa untuk saat ini.',
  telegramErrSession: ({ account, code }) => `Telegram mengakhiri login ini (${code}). Login lagi: login telegram --account ${account}`,
  telegramErrLimited: ({ code }) => `Telegram membatasi akun ini karena mencari terlalu banyak orang (${code}). Istirahatkan akun beberapa hari, atau pakai akun lain`,
  telegramErrThrottled: ({ reason }) => `Telegram sedang membatasi pencarian pada akun ini (${reason}).`,
  telegramContactsRetry: ({ count, numbers, reason }) => `tidak dapat menghapus ${count} kontak sementara (${numbers}): ${reason}. Akan dicoba lagi.`,
  telegramContactsLeft: ({ count, numbers, reason }) =>
    `tidak dapat menghapus ${count} kontak sementara (${numbers}): ${reason}. Buka Telegram akun ini dan hapus kontak bernama "chk" yang diikuti angka.`,
  whatsappErrLoggedOut: ({ account }) =>
    `WhatsApp mengeluarkan perangkat tertaut ini: perangkat dihapus di ponsel, atau akun diblokir. Periksa WhatsApp di ponsel, lalu login lagi: login whatsapp --account ${account}`,
  whatsappErrForbidden: 'WhatsApp menolak koneksi (403): akun diblokir atau dibatasi. Periksa WhatsApp di ponsel sebelum memakainya lagi',
  whatsappErrReplaced: ({ account }) => `Program lain mengambil alih login WhatsApp ini (440). Tutup program itu, lalu login lagi: login whatsapp --account ${account}`,
  whatsappErrThrottled: 'WhatsApp sedang membatasi pencarian pada akun ini (rate-overlimit).',
  whatsappErrNoAnswers: ({ count }) =>
    `WhatsApp mengirim balasan kosong untuk semua ${count} nomor dalam kelompok ini. Biasanya itu berarti akun sedang dibatasi, jadi akun diistirahatkan; nomor-nomor itu belum diperiksa.`,
  whatsappErrConnect: 'Koneksi WhatsApp melewati batas waktu. Biasanya ini sementara; periksa koneksi internet.',
  whatsappErrSession: ({ account, code }) => `Login WhatsApp yang tersimpan tidak berfungsi lagi (${code}). Login lagi: login whatsapp --account ${account}`,
  whatsappErrServer: ({ code }) => `Server WhatsApp mengalami kesalahan (${code}). Biasanya ini sementara; login yang tersimpan tidak bermasalah.`,
  whatsappErrGeneric: ({ reason }) => `Koneksi WhatsApp gagal (${reason}). Periksa koneksi internet dan coba lagi; jika terus terjadi, lihat docs/whatsapp-setup.md.`,
  whatsappErrNotLinked: ({ account }) => `WhatsApp belum login: perangkat ini tidak tertaut ke akun mana pun. Login: login whatsapp --account ${account}`,
  whatsappErrPasskey:
    'WhatsApp meminta passkey untuk akun ini sebelum menautkan perangkat, dan alat ini tidak mendukung passkey. Mencoba lagi tidak akan membantu: pakai akun WhatsApp khusus yang lain.',
  whatsappErrLoginTimeout:
    'Waktu login WhatsApp habis sebelum perangkat tertaut. Jalankan login lagi dan siapkan ponsel: WhatsApp > Pengaturan > Perangkat tertaut > Tautkan perangkat, lalu segera pindai kode (atau ketik kode pemasangan).',
  whatsappErrLoginRejected:
    'WhatsApp menolak login (401). Jika memakai kode pemasangan, pastikan nomor telepon (--phone, atau "pairingPhone" di file konfigurasi) adalah nomor ponsel yang ditautkan, lalu jalankan login lagi.',
  whatsappErrPhoneFormat: 'Nomor telepon untuk kode pemasangan WhatsApp harus dalam format internasional: "+", kode negara, lalu nomornya.',
  whatsappErrPhoneMissing: 'Kode pemasangan WhatsApp memerlukan nomor telepon akun yang ditautkan: tambahkan --phone <nomor>.',
  whatsappErrPairingRefused: ({ code }) =>
    `WhatsApp menolak memberikan kode pemasangan (${code}). Pastikan nomor telepon adalah nomor lengkap akun WhatsApp yang ditautkan, dengan kode negara. Jika sudah benar, tunggu beberapa saat sebelum mencoba lagi, atau login dengan kode QR.`,
  whatsappSavedCheck: 'Akun ini sudah memiliki login tersimpan; memeriksa apakah masih berfungsi.',
  whatsappSavedRejected: 'WhatsApp menolak login yang tersimpan (401): perangkat tertaut sudah dihapus. Login lama dihapus; memulai pemasangan baru.',
  whatsappSavedReplaced: ({ dir }) =>
    `Program lain sedang memakai login WhatsApp ini (440). Login yang tersimpan dipertahankan. Tutup program lain itu (atau pemeriksaan yang sedang berjalan) dan jalankan login lagi; untuk memasang dari awal, hapus dulu folder ini: ${dir}`,
  whatsappRestarting: 'WhatsApp meminta koneksi dimulai ulang untuk menyelesaikan pemasangan; menyambung kembali.',
  zaloErrLogin: ({ reason }) =>
    `Login Zalo tidak selesai (${reason}). Buka Zalo di ponsel, jawab permintaan keamanan yang muncul (misalnya konfirmasi kata sandi), lalu jalankan login lagi.`,
  zaloErrTimeout: ({ seconds }) => `Zalo tidak menjawab dalam ${seconds} detik. Periksa koneksi internet, lalu coba lagi.`,
  zaloErrThrottled: ({ reason }) =>
    `Zalo menyatakan akun ini sudah mencari terlalu banyak nomor telepon (${reason}). Istirahatkan akun sampai besok, dan periksa lebih sedikit nomor per hari.`,
  zaloErrSession: ({ account, reason }) =>
    `Zalo menolak login yang tersimpan (${reason}): akun sudah keluar atau diblokir. Buka Zalo di ponsel untuk memeriksa, lalu login lagi: login zalo --account ${account}`,
  lineEmailPrompt: 'E-mail akun LINE (b = kembali): ',
  linePasswordPrompt: 'Kata sandi LINE (tidak tampil saat diketik; b = kembali): ',
  lineErrService:
    'Layanan LINE sendiri sedang bermasalah (HTTP 404); akun dan komputer Anda baik-baik saja. Jangan memindai kode atau login lagi: itu tidak membantu dan bisa mengakhiri login yang masih berfungsi. Coba lagi beberapa jam lagi.',
  lineErrNoScan: 'Tidak ada yang memindai kode LINE tepat waktu. Jalankan login lagi dan segera pindai dengan aplikasi LINE.',
  lineErrPassword: 'LINE tidak menerima e-mail atau kata sandi. Periksa keduanya di aplikasi LINE (Pengaturan > Akun), lalu jalankan login lagi.',
  lineErrThrottled: ({ reason }) => `LINE sedang membatasi akun ini (${reason}). Istirahatkan akun; jangan coba lagi hari ini.`,
  lineErrSession: ({ account, reason }) =>
    `LINE mengeluarkan atau memblokir akun ini (${reason}). Periksa aplikasi LINE di ponsel, lalu login lagi: login line --account ${account}`,
  lineErrOutdated: ({ reason }) =>
    `LINE tidak lagi menerima versi phone-app-checker ini (${reason}). Pasang versi terbaru dulu; login lagi sebelum itu tidak membantu`,
  lineErrLogin: ({ reason }) =>
    `Login LINE tidak selesai (${reason}). Login sebelumnya, jika ada, tetap disimpan. Tunggu beberapa menit dan coba sekali lagi; jika gagal lagi, lihat docs/line-setup.md.`,
  lineSavedUnchecked: ({ reason }) =>
    `LINE menerima login dan sudah disimpan, tetapi langkah berikutnya gagal (${reason}). Jangan memindai lagi; jalankan pemeriksaan kecil untuk melihat apakah berfungsi.`,
  threemaErrNetwork: ({ reason }) => `Tidak dapat menghubungi Threema Gateway (${reason}). Periksa koneksi internet, lalu coba lagi.`,
  threemaErrNoSecret: 'Rahasia tidak diisi; tidak ada yang disimpan. Jalankan login lagi dan tempel rahasia API dari gateway.threema.ch.',
  threemaErrRejected: 'Threema menolak Gateway ID atau rahasianya; tidak ada yang disimpan. Salin lagi keduanya dari gateway.threema.ch, lalu jalankan login lagi.',
  threemaErrHttp: ({ status }) => `Threema Gateway menjawab HTTP ${status} saat memeriksa ID dan rahasia; tidak ada yang disimpan. Coba lagi dalam beberapa menit.`,
  threemaErrSession: ({ account }) => `Threema tidak lagi menerima Gateway ID atau rahasia yang tersimpan. Login lagi: login threema --account ${account}`,
  threemaErrNoCredits: 'Threema menyatakan kredit Gateway ID ini sudah habis. Tambahkan kredit di gateway.threema.ch',
  threemaErrThrottled: 'Threema sedang membatasi pencarian pada Gateway ID ini (HTTP 429).',
  matrixErrNetwork: ({ server, reason }) => `Tidak dapat menghubungi server Matrix ${server} (${reason}). Periksa alamat dan koneksi internet, lalu coba lagi.`,
  matrixErrNoInput: 'Nama pengguna atau kata sandi tidak diisi; tidak ada yang disimpan. Jalankan login lagi.',
  matrixErrCredentials:
    'Matrix menolak nama pengguna atau kata sandi; tidak ada yang disimpan. Periksa keduanya dengan login ke Element, lalu jalankan login lagi. Akun yang hanya memakai single sign-on tidak dapat dipakai di sini.',
  matrixErrTooMany: 'Server Matrix sedang membatasi login (terlalu banyak percobaan); tidak ada yang disimpan. Tunggu satu jam, lalu coba lagi.',
  matrixErrLogin: ({ server, reason }) => `Login di server Matrix ${server} gagal (${reason}); tidak ada yang disimpan. Periksa alamat server, lalu coba lagi nanti.`,
  matrixErrIdentity: ({ server, reason }) =>
    `Server identitas ${server} tidak menyelesaikan login (${reason}); tidak ada yang disimpan. Coba lagi nanti; untuk memakai server identitas lain, lihat docs/matrix-setup.md.`,
  matrixErrTerms: ({ account }) => `Server identitas Matrix memiliki ketentuan baru yang harus diterima. Login lagi untuk membaca dan menerimanya: login matrix --account ${account}`,
  matrixErrSession: ({ account }) => `Server identitas Matrix tidak lagi menerima login yang tersimpan. Login lagi: login matrix --account ${account}`,
  matrixErrLimited: ({ reason }) => `Server identitas Matrix sedang membatasi pencarian pada akun ini (${reason}).`,
  spinConnecting: 'Menghubungkan ke Telegram...',
  spinWaitingScan: 'Menunggu Anda memindai kode...',
  keyHintNavigate: '↑↓ pindah',
  keyHintSelect: 'Enter pilih',
  keyHintBack: 'Esc atau b kembali',
  keyHintQuit: 'q keluar',
  keyHintRowKey: 'atau tekan tombol di awal baris',
  keyHintTick: 'spasi centang',
  keyHintDone: 'Enter selesai',
  keyHintLogInAgain: 'masuk lagi',
  keyHintAddAccount: 'tambah akun',
  keyHintEndRest: 'akhiri istirahat',
  keyPromptPick: 'Ketik angka atau huruf di awal baris',
  keyPromptTick: 'Enter = sesuai centang di atas, atau ketik angka yang diinginkan, dipisahkan koma',
  keyPromptUnknown: ({ input }) => `Tidak ada pilihan "${input}" di sini.`,
  durationSeconds: ({ count }) => `${count} detik`,
  durationMinutes: ({ count }) => `${count} menit`,
  durationHours: ({ count }) => `${count} jam`,
  durationHoursMinutes: ({ hours, minutes }) => `${hours} jam ${minutes} menit`,
  durationDays: ({ count }) => `${count} hari`,
  durationAbout: ({ time }) => `sekitar ${time}`,
  dayAndTime: ({ day, month, time }) => `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')} ${time}`,
  emptyAccounts: 'Belum ada akun yang masuk. Pilih "Masuk ke akun aplikasi" dulu, lalu kembali ke sini.',
  loginPickApp: 'Masuk ke aplikasi mana?',
  reportSavedTo: ({ path }) => `Laporan disimpan di ${path}`,
  finalNextOpen: 'Berikutnya: buka file dengan Excel atau Numbers (klik dua kali file).',
  finalNextFinder: ({ command }) => `Untuk menampilkannya di Finder, ketik: ${command}`,
  finalIncomplete: ({ count }) => `INCOMPLETE: laporan ini BELUM final. Pemeriksaan tanpa jawaban terbaru: ${count}.`,
  finalIncompleteNext: 'Jalankan pemeriksaan yang sama dengan file yang sama untuk melanjutkan; nomor yang sudah selesai tidak diulang.',

  qrPlainNote: 'Kode QR teks biasa (tanpa warna). Jika tidak bisa dipindai, pakai tema terminal terang atau terminal berwarna biasa (tanpa NO_COLOR).',
  qrTooBig: ({ needColumns, needRows, haveColumns, haveRows }) =>
    `Kode QR tidak muat di jendela ini (butuh minimal ${needColumns} kolom x ${needRows} baris; jendela ini ${haveColumns} x ${haveRows}). Perbesar jendela, atau tekan Cmd+minus untuk memperkecil teks: kode digambar ulang begitu muat.`,
  qrRefreshed: ({ count }) =>
    `Kode QR baru (#${count}). Kode sebelumnya tidak berlaku lagi. Kode ini berlaku sekitar 20 detik, lalu kode berikutnya menggantikannya otomatis.`,
  qrFirst: 'Kode ini berlaku sekitar 60 detik, lalu kode baru menggantikannya otomatis.',
  qrRescan: 'WhatsApp meminta kode baru setelah Anda memindai (ponsel mungkin menampilkan kesalahan sekali). Pindai kode baru ini.',
  whatsappQrReconnecting: ({ attempt, max }) => `Koneksi ke WhatsApp terputus sebelum kode dipindai. Mencoba lagi (${attempt}/${max}).`,
  whatsappQrFailedHint:
    'Kode QR tidak berhasil? Pakai kode pemasangan: pilih 2 di menu, lalu WhatsApp, lalu opsi 1 (atau jalankan: login whatsapp --method code --phone +84...).',
  whatsappQrTitle: 'Pindai kode QR ini dengan ponsel pemilik akun WhatsApp.',
  whatsappQrSteps: 'Di ponsel: WhatsApp > Pengaturan > Perangkat tertaut > Tautkan perangkat, lalu arahkan kamera ke kode.',
  whatsappPairingCode: ({ code }) => `Kode pemasangan: ${code}`,
  whatsappPairingSteps:
    'Di ponsel: WhatsApp > Pengaturan > Perangkat tertaut > Tautkan perangkat > Tautkan dengan nomor telepon saja, lalu ketik kode ini.',
  zaloQrTitle: 'Pindai kode QR ini dengan aplikasi Zalo di ponsel.',
  zaloQrSteps: 'Di Zalo ketuk ikon pemindai QR di samping kolom pencarian, pindai kodenya, lalu konfirmasi login di ponsel.',
  zaloQrFile: ({ path }) => `Jendela ini tidak bisa menampilkan kode; pindai gambar ini: ${path}`,
  zaloQrOpened: 'Gambar QR dibuka di Mac ini.',
  zaloQrScanned: 'Kode QR sudah dipindai. Konfirmasi login di ponsel Anda.',
  zaloQrExpired: ({ attempt, max }) => `Kode QR kedaluwarsa. Membuat kode baru (${attempt}/${max}).`,
  zaloQrGaveUp: 'Kode QR terlalu sering kedaluwarsa. Jalankan login lagi.',
  zaloQrDeclined: 'Login Zalo ditolak di ponsel.',
  threemaIdPrompt: 'Gateway ID Threema (8 karakter, diawali *, contoh *ABCDEFG; b = kembali): ',
  threemaSecretPrompt: 'Rahasia API Threema Gateway (tidak tampil saat diketik; b = kembali): ',
  threemaIdInvalid: 'Gateway ID adalah "*" diikuti 7 huruf kapital atau angka, contoh *ABCDEFG. Coba lagi.',
  matrixHomeserverPrompt: ({ url }) => `Alamat homeserver Matrix (Enter = ${url}; b = kembali): `,
  matrixHomeserverInvalid: 'Ketik alamat yang diawali https://, contoh https://matrix.org. Coba lagi.',
  matrixUserPrompt: 'Nama pengguna Matrix (contoh alice, atau @alice:matrix.org; b = kembali): ',
  matrixPasswordPrompt: 'Kata sandi Matrix (tidak tampil saat diketik; dipakai sekali, tidak disimpan; b = kembali): ',
  matrixTermsIntro: ({ server }) => `Server identitas ${server} meminta Anda menerima ketentuannya sebelum menjawab pencarian. Baca di sini:`,
  matrixTermsPrompt: 'Apakah Anda menerima ketentuan ini? (y/t; b = kembali): ',
  matrixTermsDeclined: 'Ketentuan tidak diterima; tidak ada yang disimpan.',
  telegramPhonePrompt: 'Nomor telepon Telegram (format internasional, contoh +84901234567; b = kembali): ',
  telegramCodePrompt: 'Kode masuk yang dikirim Telegram (tidak tampil saat diketik; b = kembali): ',
  telegramPasswordPrompt: 'Kata sandi verifikasi dua langkah (tidak tampil saat diketik; b = kembali): ',
  telegramInvalidCode: 'Kode salah, coba lagi.',
  telegramInvalidPassword: 'Kata sandi salah, coba lagi.',
  telegramQrTitle: 'Pindai kode QR ini dengan aplikasi Telegram di ponsel.',
  telegramQrSteps: 'Di ponsel: Telegram > Pengaturan > Perangkat > Tautkan Perangkat Desktop, lalu pindai kodenya. Kode diperbarui sekitar setiap 30 detik.',
  telegramQrTimeout: 'Tidak ada yang memindai kode QR tepat waktu. Jalankan login lagi.',
  lineQrTitle: 'Pindai kode QR ini dengan aplikasi LINE di ponsel pemilik akun.',
  lineQrUrl: ({ url }) => `(atau buka: ${url})`,
  linePin: ({ pin }) => `Masukkan PIN ${pin} di ponsel untuk mengonfirmasi login.`,

  reportIntro: 'Membuat ulang laporan dari hasil yang tersimpan (tanpa pemeriksaan baru).',

  settingsTitle: 'Pengaturan',
  settingsTheme: ({ mode }) => `Tema: ${mode}`,
  settingsThemeSaved: 'Tema disimpan ke file konfigurasi.',
  settingsSaveFailed: ({ reason }) => `Pengaturan tidak dapat disimpan (${reason}); hanya berlaku untuk sesi ini.`,
  settingsLanguage: ({ language }) => `Bahasa: ${language}`,
  settingsLanguageChoose: 'pilih bahasa',
  settingsRecents: 'Ingat file terbaru',
  settingsRecentsOn: 'aktif',
  settingsRecentsOff: 'nonaktif',
  settingsRecentsClear: 'Enter = hapus daftar dan berhenti mengingat file',
  settingsDataDir: ({ path }) => `Folder data: ${path}`,
  settingsConfigFile: ({ path }) => `File konfigurasi: ${path}`,
  settingsPrompt: ({ max }) => `Pengaturan yang diubah (1-${max}, Enter = kembali): `,

  historyTitle: 'RIWAYAT PEMERIKSAAN',
  historyRow: ({ when, csv, appCount, rows, report }) =>
    `${when} · ${csv} · ${appCount} aplikasi · ${rows} baris · ${report}`,
  historyPrompt: ({ max }) => `Pemeriksaan yang dibuka (1-${max}, Enter = kembali): `,
  historyReportMissing: 'File laporan sudah tidak ada atau tidak dapat dibaca.',
  historyLogMissing: 'Tidak ada log tersisa untuk pemeriksaan ini.',
  historyEmpty: 'Belum ada pemeriksaan yang dijalankan. Riwayat menampilkan 20 pemeriksaan terakhir.',

  // v0.2.0: file terbaru, pratinjau CSV, checklist, gerbang QR, aksi akun, halaman panduan.
  accountsWord: ({ count }) => (count === 1 ? '1 akun' : `${count} akun`),
  pickCsvTitle: 'Pilih daftar nomor telepon (CSV)',
  pickCsvDrag: 'Seret file CSV dari Finder ke jendela ini, atau pilih file yang pernah dipakai.',
  pickCsvType: 'Ketik atau tempel path',
  pickCsvRecentHint: 'angka dari daftar, atau b = kembali',
  recentClear: 'hapus daftar dan berhenti mengingat file',
  recentConfirm: 'Hapus daftar file terbaru dan berhenti mengingatnya?',
  recentCleared: 'File terbaru dihapus; pengingat kini dimatikan.',
  recentMissing: 'hilang',
  recentWhenJustNow: 'baru saja',
  recentWhenMinutes: ({ count }) => `${count} menit lalu`,
  recentWhenHours: ({ count }) => `${count} jam lalu`,
  recentWhenYesterday: 'kemarin',
  previewTitle: ({ name, column }) => `${name} · kolom nomor telepon "${column}"`,
  previewCounts: ({ rows, usable, unusable }) =>
    `${rows} baris · ${usable} nomor bisa dipakai · ${unusable} tidak bisa dipakai`,
  previewUnusable: ({ examples }) => `Tidak bisa dipakai, contoh: ${examples} (tetap dicatat di laporan)`,
  previewCountries: ({ list }) => `Negara: ${list}`,
  previewPrompt: 'Pakai file ini? (Enter = lanjut, b = pilih file lain): ',
  appsTitle: 'Aplikasi mana?',
  appsPickNone: 'Centang minimal satu aplikasi dengan tombol spasi.',
  accountsTitle: 'Akun',
  pressEnterForMenu: 'Tekan Enter untuk menu.',
  qrGateTooSmall: ({ cols, rows, needCols, needRows }) =>
    `Jendela ini ${cols} x ${rows}; kode butuh ${needCols} x ${needRows}.`,
  qrGateEnlarge: 'Perbesar jendela (seret salah satu sudut), atau tekan Cmd+minus satu kali untuk memperkecil teks.',
  qrGateAltWhatsapp: 'pakai kode pemasangan saja',
  qrGateAltTelegram: 'pakai kode lewat nomor telepon saja',
  qrGatePrompt: ({ alt }) =>
    `Perbesar jendela, lalu tekan Enter untuk mencoba lagi${alt === '' ? '' : `, atau ketik c untuk ${alt}`} (b = kembali): `,
  tgLoginTitle: 'Masuk ke Telegram',

  // v0.2.0: live run dashboard, run log, summary, --plain flag.
  dashTitle: ({ file, numbers }) => `Memeriksa ${file} · ${numbers} nomor`,
  dashElapsed: ({ time }) => `sudah berjalan ${time}`,
  dashChecks: ({ done, total }) => `${done} dari ${total} pemeriksaan`,
  dashFinish: ({ clock, left, app }) => `Paling cepat selesai ${clock} (sisa ${left}, menunggu ${app})`,
  dashStopsToday: ({ clock, left, count }) => `Berhenti sekitar ${clock} (sisa ${left}); ${count} pemeriksaan tersisa untuk hari lain`,
  dashFinishUnknown: 'Waktu selesai belum diketahui: tidak ada akun yang bisa memeriksa sisanya',
  dashColApp: 'APLIKASI',
  dashColDone: 'SELESAI',
  dashColYes: 'ADA',
  dashColNotFound: 'TAK KETEMU',
  dashColUnknown: 'TAK JELAS',
  dashColNow: 'SEKARANG',
  dashWorking: 'memeriksa',
  dashWaiting: 'menunggu giliran',
  dashPacing: ({ left }) => `batch berikut: ${left}`,
  dashLimited: ({ clock }) => `batas app s.d. ${clock}`,
  dashCapped: 'batas harian, lanjut besok',
  dashResting: ({ clock }) => `istirahat s.d. ${clock}`,
  dashDisabled: 'tidak bisa dipakai',
  dashDone: 'selesai',
  dashCounts: ({ yes, notFound, unknown }) => `ada ${yes} · tak ketemu ${notFound} · tak jelas ${unknown}`,
  dashRoom: ({ list }) => `Sisa jatah hari ini: ${list}`,
  dashHintStop: 'Ctrl+C berhenti dan menyimpan laporan (jalankan lagi untuk lanjut)',
  dashHintPower: 'biarkan komputer menyala dan tercolok',
  dashStopping: 'Berhenti: menunggu batch saat ini selesai',
  dashDetailsFile: ({ path }) => `Catatan log: ${path}`,
  notifyAccountDisabled: ({ app }) => `Satu akun ${app} tidak bisa dipakai lagi. Akun dan aplikasi lain tetap berjalan; lihat layar Akun.`,
  notifyComplete: ({ done, total }) => `Pemeriksaan selesai: ${done} dari ${total}.`,
  notifyDailyCap: ({ done, total }) => `Batas hari ini tercapai: ${done} dari ${total} selesai. Jalankan lagi besok.`,
  notifyStopped: ({ done, total }) => `Pemeriksaan dihentikan: ${done} dari ${total} selesai. Jalankan lagi untuk melanjutkan.`,
  notifyIncomplete: ({ done, total }) => `Pemeriksaan berakhir lebih awal: ${done} dari ${total} selesai. Laporan menunjukkan yang belum.`,
  progressPercent: ({ percent, done, total }) =>
    `progres ${percent}% ${done}/${total}`,
  progressRestingUntil: ({ clock }) => `istirahat sampai ${clock}`,
  summaryDone: ({ time, numbers, unfinished }) =>
    `Selesai dalam ${time} · ${numbers} nomor · ${unfinished} belum selesai`,
  summaryNumbers: ({ total, valid, invalid }) =>
    `Nomor: ${total} unik (${valid} valid, ${invalid} invalid)`,
  summaryAccountsUsed: ({ list }) => `Akun yang dipakai: ${list}`,
  summaryColApp: 'aplikasi',
  summaryColYes: 'yes',
  summaryColNotFound: 'not_found',
  summaryColUnknown: 'unknown',
  summaryColSkipped: 'skipped',
  summaryColInvalid: 'invalid',
  summaryColCountry: 'negara',
  summaryYesByCountry: 'Terdaftar (yes) per negara:',
  summaryStale: ({ apps, count }) =>
    `STALE: ${apps} — ${count} ${count === 1 ? 'hasil' : 'hasil'} yes/not_found lebih tua dari umur maksimum atau berisi tanggal di masa depan ` +
    '(lihat <app>_checked_at / <app>_stale di laporan): dipertahankan, tidak dikonfirmasi ulang.',
  summaryFootnote:
    '`not_found` juga bisa berarti orang itu menyembunyikan nomornya dari pencarian; `unknown` = belum diperiksa atau sedang di-throttle.',
  cliNoValidNumbers: ({ invalid }) =>
    `tidak ada nomor telepon yang valid (${invalid} invalid); periksa --column serta kolom nomor telepon dan kode negara di file`,
  cliCsvColumn: ({ name }) => `kolom "${name}"`,
  cliCsvColumnIndex: ({ index }) => `kolom ${index} (tanpa baris header)`,
  cliCsvRead: ({ file, labelled, rows, unique, invalid, duplicates }) =>
    `${file}: memakai ${labelled}; ${rows} ${rows === 1 ? 'baris' : 'baris'}, ${unique} unik` +
    `${duplicates === 0 ? '' : `, ${duplicates} ${duplicates === 1 ? 'duplikat' : 'duplikat'} digabung`}, ${invalid} invalid`,
  cliReportWritten: ({ path }) => `Laporan ditulis ke ${path}`,
  cliInterruptOnce: 'Interupsi diterima: menyelesaikan batch yang sedang berjalan, lalu menulis laporan (Ctrl-C lagi untuk keluar paksa)...',
  cliInterruptOnceParallel:
    'Interupsi diterima: menunggu batch yang sedang berjalan, lalu menulis laporan (Ctrl-C lagi untuk keluar paksa)...',
  cliInterruptTwice: 'Interupsi kedua, keluar sekarang.',
  cliWarnNoValid: ({ reason }) => `PERINGATAN: ${reason}. Laporan di atas hanya berisi baris yang tidak valid.`,
  cliColApp: 'aplikasi',
  cliColAccount: 'akun',
  cliColState: 'status',
  cliColUsedToday: 'dipakai hari ini',
  cliColBatchTime: 'waktu batch (rata-rata / terakhir)',
  cliAccountReady: 'siap',
  cliAccountDisabled: ({ reason }) => `DINONAKTIFKAN: ${reason}`,
  cliAccountCooling: ({ time }) => `cooldown sampai ${time}`,
  cliNoAccounts: 'Belum ada akun. Masuk dulu (menu 2, atau jalankan: phone-app-checker login <app> --account <name>).',
  cliNoResetState: ({ app, account }) =>
    `Tidak ada status tercatat untuk akun ${app} "${account}"; tidak ada yang direset.`,
  cliResetDone: ({ app, account }) =>
    `Cooldown dan tanda nonaktif untuk akun ${app} "${account}" sudah dibersihkan.`,
  revealPrompt: 'o = tampilkan di Finder · Enter = menu',
  revealDone: 'Laporan ditampilkan di Finder.',
  revealFailed: 'Finder tidak bisa dibuka; path ada di atas.',
  schNoAccounts: ({ numbers, app }) =>
    `tidak ada akun, ${numbers} ${numbers === 1 ? 'nomor' : 'nomor'} belum diperiksa. Jalankan: login ${app} --account <name>`,
  schToCheck: ({ numbers, accounts }) =>
    `${numbers} ${numbers === 1 ? 'nomor' : 'nomor'} untuk diperiksa dengan ${accounts} ${accounts === 1 ? 'akun' : 'akun'}`,
  schFailedBefore: ({ count }) =>
    `${count} ${count === 1 ? 'nomor' : 'nomor'} gagal di run sebelumnya: diperiksa terakhir, satu per satu`,
  schRateLimited: ({ account, time }) => `${account}: kena rate limit, istirahat sampai ${time}`,
  schBanned: ({ account, reason, app }) =>
    `PERINGATAN ${account}: akun dinonaktifkan (${reason}). Perbaiki dulu, lalu: login ${app} --account ${account}`,
  schBatchError: ({ account, errors, max, reason }) =>
    `${account}: galat (${errors}/${max}): ${reason}`,
  schParked: ({ count, failures }) =>
    `${count} ${count === 1 ? 'nomor' : 'nomor'} gagal ${failures} kali di run yang selain itu berjalan normal; ` +
    'dibiarkan unknown untuk run ini (tidak ada akun yang kena cooldown karenanya)',
  schDropped: ({ account }) => `${account}: dikeluarkan untuk sisa run ini setelah error berulang`,
  schBatchTimeout: ({ account, count }) =>
    `${account}: satu batch berisi ${count} ${count === 1 ? 'nomor' : 'nomor'} tidak kembali tepat waktu; nomornya tetap unknown dan dihitung terhadap batas harian`,
  schNoUsable: ({ count }) =>
    `tidak ada akun yang bisa dipakai (nonaktif atau bermasalah), ${count} ${count === 1 ? 'nomor' : 'nomor'} tidak diperiksa`,
  schAllBlockedNowait: ({ count }) =>
    `semua akun sedang cooldown atau sudah mencapai batas harian, ${count} ${count === 1 ? 'nomor' : 'nomor'} tidak diperiksa (--no-wait)`,
  schAllResting: ({ time, count }) =>
    `semua akun sedang istirahat; lanjut pukul ${time} (sisa ${count})`,
  schChecked: ({ account, count, left }) =>
    `${account}: ${count} diperiksa, sisa ${left}`,
  schCloseError: ({ account, reason }) =>
    `${account}: error saat menutup sesi: ${reason}`,
  schStoppedByError: ({ reason }) => `berhenti karena error tak terduga: ${reason}`,
  runComplete: 'semua konklusif',
  runNotConclusive: 'selesai, TIDAK konklusif',
  runStopDone: 'selesai',
  runStopAborted: 'terputus',
  runStopNoAccounts: 'tidak ada akun yang bisa dipakai',
  runStopBlocked: 'terblokir',
  runStopAdapterError: 'adapter tidak bisa dimuat',
  runKept: ({ count }) => `, ${count} menyimpan hasil lama`,
  runLine: ({ app, needed, attempted, conclusive, inconclusive, kept, remaining, label }) =>
    `${app}: perlu ${needed}, dicoba ${attempted}, konklusif ${conclusive}, ` +
    `tidak konklusif ${inconclusive}${kept}, tanpa jawaban ${remaining} (${label})`,
  runIncomplete: ({ inconclusive, needed }) =>
    `INCOMPLETE: ${inconclusive} dari ${needed} ${needed === 1 ? 'pemeriksaan' : 'pemeriksaan'} belum punya jawaban yes/not_found terbaru.`,
  runNotFinal:
    'Laporan ini BELUM final: sel yang bertanda unknown belum diperiksa, dan yes/not_found yang lama bisa saja sudah kedaluwarsa.',
  runAppLine: ({ app, inconclusive, attempted, conclusive }) =>
    `${app}: ${inconclusive} tidak konklusif (${attempted} dicoba, ${conclusive} konklusif)`,
  runReasonNoAccounts: ({ app }) =>
    `no_accounts: tidak ada akun ${app} yang bisa dipakai (masuk dulu, atau perbaiki yang dinonaktifkan: login ${app} --account <name>)`,
  runReasonAdapterError: ({ app }) => `adapter_error: adapter ${app} tidak bisa dimuat`,
  runReasonAborted: 'aborted: run diinterupsi',
  runReasonCooldown: 'cooldown: semua akun sedang istirahat setelah kena rate limit atau error',
  runReasonDailyCap: 'daily cap: semua akun yang bisa dipakai sudah mencapai batas harian',
  runReasonErrors: ({ count }) => `errors: ${count} ${count === 1 ? 'batch' : 'batch'} gagal`,
  runReasonParked: ({ batches, numbers }) =>
    `batch diparkir: ${batches} ${batches === 1 ? 'batch' : 'batch'}, ${numbers} ${numbers === 1 ? 'nomor' : 'nomor'}, dibiarkan untuk run ini`,
  runReasonUnknown: ({ count }) =>
    `jawaban unknown: ${count} ${count === 1 ? 'nomor' : 'nomor'} kembali unknown`,
  runReasonNotReached: 'not_reached: sebagian nomor tidak diperiksa',
  runResumeHint: 'Jalankan perintah yang sama lagi untuk melanjutkan (nomor yang sudah selesai tidak diulang).',
  runResumeAt: ({ time }) =>
    `Lanjut berikutnya: ${time}. Jalankan perintah yang sama lagi pada waktu itu (nomor yang sudah selesai tidak diulang).`,
  themeAuto: 'Otomatis (deteksi terminal)',
  themeDark: 'Gelap',
  themeLight: 'Terang',
  themeHighContrast: 'Kontras tinggi',

  // v0.4.0: report updates, column choice, history counts, account states.
  previewColumns: ({ list }) => `Kolom: ${list} (ketik angka untuk memakai kolom lain)`,
  previewPromptNone: 'Tidak ada nomor telepon yang dapat dipakai di kolom ini. Ketik angka kolom lain, atau b = pilih file lain: ',
  appsOff: 'dimatikan di konfigurasi',
  appsChoosePromptOn: ({ apps }) => `Periksa aplikasi mana? (Enter = ${apps}, atau angka dipisahkan koma; b = kembali): `,
  appsChooseNumbers: 'Periksa aplikasi mana? (angka dipisahkan koma; b = kembali): ',
  reportPickAnother: 'Tidak ada yang diubah. Pilih nama lain untuk laporan.',
  reportFolderMissing: ({ path }) => `Folder ${path} belum ada. Buat folder ini`,
  reportFolderFailed: ({ path }) => `Folder ${path} tidak dapat dibuat. Pilih tempat lain untuk laporan.`,
  reportFolderReadOnly: ({ path }) => `Tidak dapat menulis di folder ${path}. Pilih tempat lain untuk laporan.`,
  reportIsInput: 'Laporan tidak boleh menimpa daftar nomor itu sendiri. Pilih nama lain.',
  reportInDataFolder: 'Laporan tidak boleh disimpan di folder data program ini. Pilih tempat lain.',
  reportPathUnusable: ({ path }) => `Ini tidak dapat dipakai sebagai file laporan: ${path}`,
  historyReportChanged: 'File laporan sudah berubah sejak pemeriksaan ini. Tabel di atas adalah hasil pemeriksaan itu sendiri.',
  historyFromFile: 'Pemeriksaan ini dicatat oleh versi lama, jadi tabel menampilkan isi file laporan saat ini.',
  cliAccountNoSession: 'sesi tidak ada: masuk lagi',
  cliKeptApps: ({ apps }) => `Tidak diperiksa kali ini, tetapi jawaban tersimpan tetap ada di laporan: ${apps}`,
  cliReportMoved: ({ path, moved }) => `${path} berubah saat pemeriksaan berjalan, jadi dibiarkan. Laporan ada di ${moved}`,
  cliReportNotWritten: ({ reason }) =>
    `Laporan tidak dapat ditulis: ${reason}. Jawaban sudah tersimpan: jalankan pemeriksaan yang sama lagi, atau buat ulang laporan.`,
  finalResumeAt: ({ time }) => `Nomor lain dapat diperiksa mulai ${time}.`,
  resetRestingWhy: ({ app, account, time, left }) =>
    `Akun ${app} "${account}" istirahat sampai ${time} (sisa ${left}): aplikasi meminta untuk melambat, atau pemeriksaan terakhir gagal. Mengakhiri istirahat lebih awal dapat membuat akun diblokir.`,
  resetDisabledWhy: ({ app, account, reason }) =>
    `Akun ${app} "${account}" nonaktif: ${reason}. Menghapus tanda ini tidak membuka blokir akun: periksa aplikasi di ponsel, lalu masuk lagi.`,
  resetLoginInstead: 'Masuk lagi sekarang?',
  resetConfirm: 'Tetap pakai akun ini lagi sekarang?',
  previewOtherPhones: ({ list }) =>
    `File ini punya kolom telepon lain: ${list}. Pastikan ini kolom orang yang sudah setuju; ketik angka untuk beralih.`,
  cliOtherPhones: ({ list }) =>
    `file ini punya kolom telepon lain: ${list}; pastikan kolomnya benar, atau ganti dengan --column <angka>`,
  reportDiffers: ({ path }) =>
    `File ${path} adalah laporan dengan nomor lain, atau dibuat dari file atau kolom telepon lain. Timpa`,
  csvSomeoneElse: ({ name }) =>
    `Kolom "${name}" tampaknya nomor orang lain, bukan pelanggan. Lanjutkan hanya jika orang-orang ini setuju untuk diperiksa.`,
  previewUndecided: ({ list }) =>
    `Tidak jelas kolom mana yang berisi nomor orang yang akan diperiksa: ${list}. Satu kolom berjudul nomor orang lain, kolom lainnya juga berisi nomor telepon.`,
  previewPromptPick: 'Ketik angka kolom yang akan diperiksa, atau b = pilih file lain: ',

  // #region home
  menuSingle: 'Periksa satu nomor',
  menuTrial: 'Uji coba dengan nomor yang jawabannya sudah diketahui',
  menuPrivacy: 'Data pribadi: hapus satu orang, bersihkan hasil lama',

  homeAttention: ({ count }) => `${count} perlu ditangani`,
  homeLeftToday: ({ left, cap }) => `sisa ${left} dari ${cap} nomor hari ini`,
  homeUsedUp: ({ time }) => `batas hari ini habis, bisa lagi mulai ${time}`,
  homeLimited: ({ time }) => `dibatasi sampai ${time}`,
  homeBlocked: 'diblokir atau keluar, tekan 3 untuk menanganinya',
  homeLoggedOut: 'login hilang, tekan 3 untuk masuk lagi',
  homeSomeLimited: ({ count }) => `${count} dibatasi`,
  homeNotSetUp: ({ apps }) => `belum ada akun: ${apps}`,
  homeNoAccount: 'Belum ada akun yang masuk, jadi belum ada nomor yang bisa diperiksa.',
  homeNoAccountNext: 'Tekan 3 untuk masuk ke akun, atau H untuk membaca panduan dulu.',
  homeContinue: ({ file }) => `Lanjutkan ${file}`,
  homeJobLeft: ({ count }) => `sisa ${count} pemeriksaan`,
  homeJobWrite: 'tinggal menulis file hasil',
  homeJobChanged: 'file berubah',
  homeJobChangedMore: 'File ini diubah setelah pemeriksaan terakhir. Anda melihat rencananya lagi sebelum ada nomor yang diperiksa.',
  homeJobReading: 'Lanjutkan pemeriksaan yang belum selesai (membaca daftar...)',
  homeJobMissing: ({ file, folder, left }) =>
    `Pemeriksaan ${file} (${left}) belum bisa dilanjutkan: file tidak ada lagi di ${folder}. Kembalikan file ke sana untuk melanjutkan.`,
  homeConfigProblem: 'File pengaturan tidak dapat dibaca, jadi untuk saat ini belum ada yang bisa diperiksa.',
  homeConfigFix: ({ file }) => `Cara memperbaiki: buka ${file}, betulkan bagian yang disebut di atas, lalu simpan.`,
  homeConfigReset: ({ retry }) =>
    `Atau ganti nama file itu, lalu pilih "${retry}": program membuat file baru. Akun tetap masuk; hanya kunci API Telegram yang harus diketik lagi.`,
  homeConfigRetry: 'Baca pengaturan lagi',
  homeConfigShow: 'Tampilkan file di foldernya',
  homeConfigShowFailed: 'Folder tidak dapat dibuka. Tempat file tertulis di layar ini.',

  languageNow: 'sedang dipakai',
  languageLater: 'Bisa diganti kapan saja: tekan L di menu utama.',
  languageKeep: ({ language }) => `Esc tetap ${language}`,

  welcomeTitle: 'Selamat datang di Phone App Checker',
  welcomeWhat: 'Program ini menunjukkan app pesan mana yang dipakai orang-orang di daftar Anda.',
  welcomeStepLogin: '1. Masuk dengan akun khusus untuk pekerjaan ini (Telegram, WhatsApp, Zalo, dan lainnya).',
  welcomeStepFile: '2. Berikan file Excel berisi nomor orang-orang yang sudah setuju.',
  welcomeStepResult: '3. Terima file Excel baru: semua kolom Anda, ditambah satu kolom untuk setiap app.',
  welcomeOnlyAsks: 'Program hanya mencari nomor, tanpa mengirim pesan, menelepon, atau meminta pertemanan.',
  welcomeLogin: 'Masuk ke akun pertama',
  welcomeGuide: 'Baca panduan dulu',
  welcomeMenu: 'Ke menu utama',
  welcomeKeyMenu: 'Esc menu utama',

  guideTitle: 'Panduan',
  guidePage: ({ n, m }) => `halaman ${n} dari ${m}`,
  guideNext: 'Halaman berikutnya',
  guidePrevious: 'Halaman sebelumnya',
  guideDone: 'Tutup panduan',
  guideStart: 'Cara memakai',
  guideStartWhat: 'Anda memberikan file Excel atau CSV dengan kolom nomor telepon. Program bertanya ke setiap app nomor mana yang punya akun.',
  guideStartLogin: '1. Tekan 3 dan masuk ke setidaknya satu akun.',
  guideStartCheck: '2. Tekan 1 dan seret file Anda ke jendela ini. Lihat rencananya, lalu mulai.',
  guideStartResult: '3. Buka hasilnya: file Excel dengan semua baris dan kolom Anda, ditambah satu kolom untuk setiap app. File asli tidak diubah.',
  guideConsent: 'Hanya orang yang sudah setuju',
  guideConsentText: 'Periksa hanya nomor orang yang sudah setuju. Program tidak bisa tahu siapa yang setuju.',
  guideConsentColumn: 'Jika file Anda punya kolom berisi jawaban mereka, pilih kolom itu sebagai kolom persetujuan: hanya baris dengan jawaban ya yang jelas yang diperiksa.',
  guidePlan: 'Rencana dan batas harian',
  guidePlanText: 'Rencana menunjukkan berapa nomor yang akan diperiksa dan kapan paling cepat selesai. Tidak ada app yang ditanya sebelum Anda mulai.',
  guidePlanLimit: 'Setiap akun hanya memeriksa sejumlah nomor per hari dan beristirahat di antaranya, supaya lebih jarang diblokir.',
  guidePlanContinue: 'Jika batas hari ini habis, program menyimpan hasil lalu berhenti, kecuali Anda memilih menunggu. Tekan C esok harinya untuk melanjutkan.',
  guideAnswers: 'Arti jawabannya',
  guideAnswerYes: ({ answer }) => `"${answer}": menurut app, nomor ini punya akun.`,
  guideAnswerNotFound: ({ answer }) => `"${answer}": app tidak menemukan nomor ini. Orangnya mungkin tetap memakai app itu tetapi menyembunyikan nomornya.`,
  guideAnswerUnknown: ({ answer }) => `"${answer}": belum ada jawaban. Periksa file yang sama sekali lagi untuk bertanya ulang.`,
  guideAnswerScope: 'Zalo hanya ditanya tentang nomor Vietnam (+84). LINE hanya berguna untuk nomor Hong Kong, Jepang, Korea Selatan, Taiwan, dan Thailand.',
  guideAnswerTrial: 'Untuk melihat apakah jawaban app benar, tekan 5 dan coba dengan nomor yang sudah Anda ketahui.',
  guideAccounts: 'Pakai akun cadangan',
  guideAccountsText:
    'Pakai kartu SIM dan akun khusus untuk pekerjaan ini, jangan akun pribadi atau akun yang dihubungi pelanggan. App tidak menyukai pencarian massal: akun bisa dibatasi atau diblokir selamanya.',
  guideBlocked: 'Jika sebuah akun tidak bisa dipakai',
  guideBlockedLimited: 'Dibatasi: biarkan saja. Akun bisa dipakai lagi mulai waktu yang tertulis di layar utama.',
  guideBlockedOut:
    'Diblokir atau keluar: buka app di ponsel untuk melihat alasannya. Jika akun masih berfungsi di sana, tekan 3 dan masuk lagi. Jika tidak, hapus akun dari sini dan pakai akun cadangan lain.',
  guideData: 'Data pribadi',
  guideDataText: 'Hasil dan login hanya disimpan di komputer ini. App tetap menerima nomor yang Anda periksa. Jika seseorang meminta datanya dihapus, tekan 6.',
  // #endregion home

  // #region plan

  planNothingAsked: 'Belum ada nomor yang diperiksa. Jika dijalankan, inilah yang akan dilakukan:',
  planRows: ({ rows, check, duplicate, invalid, noConsent }) =>
    `${rows} baris: ${check} nomor akan diperiksa, ${duplicate} berulang, ${invalid} tidak valid, ${noConsent} tanpa persetujuan`,
  planColAsk: 'diperiksa',
  planColReused: 'tersimpan',
  planColSkipped: 'tidak ditanya',
  planColRoom: 'sisa hari ini',
  planColFinish: 'selesai paling cepat',
  planColDays: 'hari',
  planNoAccount: 'belum ada akun',
  planNothingToAsk: 'tidak ada',
  planNote:
    '"tersimpan": jawaban yang masih baru dan dipakai lagi. "tidak ditanya": nomor yang tidak diperiksa di aplikasi ini. "selesai paling cepat": jika program menunggu melewati masa istirahat dan batas harian tanpa gangguan. "hari": jika berhenti pada batas harian dan dilanjutkan setiap hari.',

  // #endregion plan

  // #region excel

  excelLegacy:
    'Ini file Excel lama (.xls), atau file Excel yang dilindungi kata sandi. Buka di Excel, hapus kata sandinya jika ada, simpan sebagai "Excel Workbook (.xlsx)", lalu gunakan file itu.',
  excelNotWorkbook: 'File ini bukan workbook Excel yang dapat dibaca. Buka di Excel, simpan sebagai "Excel Workbook (.xlsx)", lalu gunakan file itu.',
  excelDamaged: 'File Excel ini rusak atau tidak lengkap. Buka di Excel, simpan dengan nama baru sebagai "Excel Workbook (.xlsx)", lalu gunakan file baru itu.',
  excelTooBig: ({ size, limit }) =>
    `File Excel ini terlalu besar: ${size} MB setelah diekstrak, batasnya ${limit} MB. Salin hanya sheet yang berisi nomor telepon ke file baru, atau simpan sebagai "CSV UTF-8".`,
  excelTooSpread: 'Sheet ini memiliki isi di sel yang jauh di kanan atau di bawah daftar, sehingga terlalu besar untuk dibaca. Salin hanya daftarnya ke file baru.',
  excelSheetEmpty: ({ sheet }) => `Sheet "${sheet}" kosong.`,
  excelSheetMissing: ({ sheet, list }) => `Tidak ada sheet "${sheet}" di file ini. Sheet yang ada: ${list}`,
  excelSeveralSheets: ({ list }) => `Beberapa sheet di file ini berisi nomor telepon: ${list}. Pilih salah satu dengan --sheet <nama atau angka>.`,
  excelHiddenSheets: ({ list }) =>
    `Hanya sheet tersembunyi di file ini yang berisi nomor telepon: ${list}. Jika memang itu daftarnya, pilih dengan --sheet <nama atau angka>.`,
  excelTooManyRows: ({ rows, columns, maxRows, maxColumns }) =>
    `Hasilnya akan memiliki ${rows} baris dan ${columns} kolom, sedangkan satu sheet Excel memuat paling banyak ${maxRows} baris dan ${maxColumns} kolom. Simpan hasilnya sebagai .csv.`,
  excelFileSheet: ({ file, sheet }) => `${file}, pada sheet "${sheet}"`,
  excelCutCells: ({ count }) => `${count} sel berisi teks lebih panjang dari batas Excel (32.767 karakter) dan dipotong di file hasil; file Anda sendiri tidak berubah.`,
  excelOpenBefore: ({ path }) => `${path} sedang terbuka di program lain. Tutup sebelum pemeriksaan selesai; jika tidak, hasilnya disimpan di sebelahnya dengan nama lain.`,
  excelOpenMoved: ({ path, moved }) => `${path} sedang terbuka di program lain, jadi dibiarkan. Hasilnya ada di ${moved}`,
  excelCompanionFailed: ({ path, reason }) => `File CSV tambahan ${path} tidak dapat ditulis (${reason}). Hasil Excel sudah lengkap.`,
  jobGone: 'Pemeriksaan ini sudah tidak ada di riwayat, jadi tidak dapat dilanjutkan. Mulai pemeriksaan baru dengan file yang sama: jawaban tersimpan dipakai lagi.',
  jobContinued: ({ time }) => `Melanjutkan pemeriksaan yang dimulai pada ${time}: jawabannya disimpan sampai seluruh daftar selesai.`,
  jobColumnMoved: ({ title }) =>
    `Kolom "${title}" tidak lagi berada di tempat yang sama seperti saat pemeriksaan ini dimulai. Mulai pemeriksaan baru dan pilih kolomnya lagi; jawaban tersimpan dipakai lagi.`,

  xlsxNumber: 'Nomor standar',
  xlsxConsent: 'Persetujuan',
  xlsxCheckedAt: 'Diperiksa pada',
  xlsxYes: 'Ada',
  xlsxNotFound: 'Tidak ditemukan',
  xlsxUnknown: 'Belum jelas',
  xlsxNotApplicable: 'Tidak berlaku',
  xlsxInvalid: 'Nomor salah',
  xlsxPhone: 'No. telepon',
  xlsxColumn: ({ n }) => `Kolom ${n}`,
  xlsxSheetAll: 'Semua',
  xlsxSheetApp: ({ app }) => `Ada ${app}`,
  xlsxSheetSummary: 'Ringkasan',
  xlsxFile: 'Nama file',
  xlsxSourceSheet: 'Nama sheet',
  xlsxWrittenAt: 'Hasil ditulis pada',
  xlsxRowsTotal: 'Baris dalam daftar',
  xlsxRowsCheck: 'Nomor berbeda yang diperiksa',
  xlsxRowsDuplicate: 'Baris dengan nomor berulang',
  xlsxRowsInvalid: 'Baris dengan nomor salah',
  xlsxRowsNoConsent: 'Baris tanpa persetujuan (tidak diperiksa)',
  xlsxApp: 'Aplikasi',
  xlsxOldAnswers: 'Di antaranya jawaban lama',
  xlsxNoteNotFound: '"Tidak ditemukan" bukan bukti bahwa orang itu tidak punya akun: nomornya mungkin disembunyikan dari pencarian.',
  xlsxNoteUnknown: '"Belum jelas" berarti belum ada jawaban: periksa daftar yang sama lagi untuk menanyakannya.',
  xlsxNoteOld: 'Jawaban lama berasal dari pemeriksaan sebelumnya dan mungkin sudah berubah.',

  resultSuffix: 'hasil',
  // #endregion excel

  // #region consent

  consentSameColumn: 'Kolom telepon dan kolom persetujuan adalah kolom yang sama. Pilih kolom yang menyatakan siapa yang setuju.',
  consentColumnMissing: ({ name, list }) => `Kolom persetujuan "${name}" tidak ditemukan. Kolom yang ada: ${list}`,
  consentYesIsNo: ({ value }) => `"${value}" berarti tidak, jadi tidak dapat dihitung sebagai ya.`,
  consentRead: ({ column, yes, no, empty, unclear }) =>
    `Kolom persetujuan "${column}": ${yes} ya, ${no} tidak, ${empty} kosong, ${unclear} tidak jelas. Hanya nomor dengan ya yang jelas yang dicari.`,
  consentUnclear: ({ list }) => `Jawaban tidak jelas, tidak dicari: ${list}. Jika artinya ya, sebutkan dengan --consent-yes <nilai>.`,
  consentConflicts: ({ count }) => `${count} nomor memiliki ya di satu baris dan tidak di baris lain, jadi tidak dicari.`,
  consentStored: ({ count }) => `${count} orang tanpa persetujuan masih memiliki jawaban tersimpan dari pemeriksaan sebelumnya. Jawaban itu tidak ditampilkan di hasil ini, dan tidak dihapus.`,
  consentNobody: 'Tidak ada nomor valid dengan ya yang jelas di kolom persetujuan, jadi tidak ada yang dicari.',
  consentGiven: 'Setuju',
  consentNotGiven: 'Belum setuju',
  consentConflict: 'Jawaban bertentangan',

  // #endregion consent

  // #region closing

  // #endregion closing

  // #region accounts
  acctRemoveAsk: ({ app, account }) => `Hapus akun ${app} "${account}" dari komputer ini? Untuk memakainya lagi, Anda harus masuk lagi.`,
  acctRemoveNone: ({ app, account }) => `Tidak ada akun ${app} "${account}" di komputer ini.`,
  acctRemoveBusy: ({ app, account }) =>
    `File akun ${app} "${account}" sedang dipakai, jadi tidak ada yang dihapus. Tutup jendela lain program ini lalu coba lagi.`,
  acctRemoved: ({ app, account }) => `Akun ${app} "${account}" sudah dihapus dari komputer ini.`,
  acctRemoveLater: 'Beberapa filenya belum bisa dihapus. File itu tidak dipakai lagi dan akan dihapus saat program dipakai berikutnya.',
  acctRemoveUsage: ({ count }) => `Nomor yang diperiksanya hari ini (${count}) tetap dihitung jika Anda masuk lagi dengan nama yang sama.`,
  acctRemoveUnlink: ({ app }) =>
    `${app} sendiri masih mencatat komputer ini. Buka ${app} di ponsel, cari daftar perangkat tertaut atau sesi aktif, lalu hapus komputer ini di sana.`,
  acctLoginResting: ({ time }) =>
    `Akun ini tetap harus beristirahat sampai ${time}: masuk lagi tidak mengubah bahwa aplikasi memintanya melambat, atau bahwa pemeriksaan terakhirnya gagal.`,
  // #endregion accounts

  // #region settings
  settingsCapInvalid: 'Batas harian harus berupa bilangan bulat, minimal 1.',
  // #endregion settings

  // #region privacy
  privNumberPrompt: 'Nomor telepon orang yang datanya dihapus: ',
  numberInvalid: 'Ini bukan nomor telepon yang valid. Periksa angkanya; nomor luar negeri memerlukan "+" dan kode negaranya.',
  numberNoTerminal: 'Pertanyaan nomornya tidak akan terlihat karena keluaran tidak ditampilkan di layar. Kirim nomornya lewat pipe.',
  privNeedYes: 'Tidak ada yang diubah: tidak ada yang bisa dimintai konfirmasi. Tambahkan --yes untuk mengonfirmasi.',
  privCancelled: 'Tidak ada yang diubah.',
  privFound: ({ number }) => `Yang tersimpan di komputer ini tentang ${number}:`,
  privNothingFound: ({ number }) =>
    `Tidak ditemukan jawaban, log, atau riwayat tentang ${number}. Penghapusan juga membersihkan ruang kosong di file database.`,
  privEraseAsk: ({ number }) => `Hapus ${number} secara permanen?`,
  privRemoved: 'Dihapus:',
  privPeople: ({ count }) => `orang: ${count}`,
  privAnswers: ({ count }) => `jawaban tersimpan: ${count}`,
  privAttempts: ({ count }) => `catatan pencarian tanpa jawaban: ${count}`,
  privBackups: ({ count }) => `salinan database dari pembaruan: ${count} (hanya perlu untuk kembali ke versi lama)`,
  privLogs: ({ count }) => `log dan file sementara: ${count}`,
  privRuns: ({ count }) => `entri riwayat: ${count}`,
  privRecentFiles: ({ count }) => `entri daftar file terbaru: ${count}`,
  privDatabaseProblem: ({ reason }) =>
    `Jawaban sudah dihapus, tetapi file database belum bisa dibersihkan (${reason}), jadi salinannya mungkin masih ada di dalamnya. Tutup jendela lain program ini, lalu jalankan perintah yang sama lagi.`,
  privErased: ({ number }) => `${number} sudah dihapus: folder data sudah diperiksa dan nomor itu tidak ada lagi di dalamnya.`,
  privNotErased: ({ number }) => `${number} BELUM terhapus sepenuhnya. Di folder data masih ada di:`,
  privLeftInLogin: ({ app, account }) =>
    `data masuk akun ${app} "${account}", tempat aplikasi menyimpan kontaknya sendiri; menghapus akun itu akan menghapusnya`,
  privOwnFiles: 'File milik Anda tidak pernah diubah. Hapus sendiri orang ini dari file berikut:',
  privFileContains: ({ path }) => `${path} (berisi nomor ini)`,
  privFileUnsearched: ({ path }) => `${path} (tidak bisa diperiksa: buka dan lihat sendiri)`,
  privFilesClean: ({ count }) => `Daftar dan laporan lain yang diketahui program, tanpa nomor ini: ${count}.`,
  privElsewhere: 'Tidak ikut terhapus: salinan di tempat lain (cadangan, folder cloud, email) dan apa yang sudah diterima aplikasi pesan saat nomor ini dicari.',
  privLookedUpAgain: 'Jika nomor ini masih ada di daftar berikutnya, nomor ini akan diperiksa lagi.',
  privNothingOlder: ({ days }) => `Tidak ada data yang lebih lama dari ${days} hari.`,
  privFoundOlder: ({ days }) => `Lebih lama dari ${days} hari, beserta salinan dari pembaruan:`,
  privPurgeAsk: 'Hapus semua ini secara permanen?',
  privNotDeleted: ({ path }) => `Tidak bisa dihapus, hapus sendiri: ${path}`,
  privForgottenFiles: 'Daftar dan laporan dari pemeriksaan itu adalah file Anda sendiri, jadi masih ada:',
  // #endregion privacy

  // #region trial
  trialColPhone: 'Nomor telepon',
  trialColAsked: 'ditanya',
  trialColJudged: 'dijawab',
  trialColAgree: 'benar',
  trialColWrongYes: 'salah: ada',
  trialColWrongNotFound: 'salah: not_found',
  trialColUnknown: 'tanpa jawaban',
  trialPlace: ({ row, app }) => `baris ${row} (${app})`,
  trialNoColumns: ({ apps }) =>
    `File ini tidak punya kolom bernama aplikasi (${apps}). Tambahkan satu kolom per aplikasi yang ingin dicoba, atau mulai dari file kosong yang dibuat dengan --template.`,
  trialUnclear: ({ places }) => `Belum ada yang diperiksa. Sel berikut bukan ya, tidak, atau kosong: ${places}.`,
  trialConflict: ({ places }) => `Belum ada yang diperiksa. Baris berikut mengulang nomor dengan jawaban yang berbeda: ${places}.`,
  trialNeedsFile: 'Sebutkan file berisi nomor dan jawaban yang Anda ketahui. Untuk membuat file kosong dulu, pakai --template dengan nama file.',
  trialNothingToJudge: 'File ini tidak punya jawaban untuk aplikasi yang aktif. Tulis ya atau tidak di bawah aplikasi, atau pilih aplikasi dengan --apps.',
  trialInvalidRows: ({ rows }) => `Dilewati karena nomor telepon tidak valid: baris ${rows}`,
  trialTemplateWritten: ({ path }) => `File uji kosong ditulis ke ${path}`,
  trialTemplateHow: 'Tulis satu orang per baris. Di bawah tiap aplikasi tulis yes atau no; kosongkan sel jika tidak tahu. Pakai orang yang sudah setuju.',
  trialTemplateExists: ({ path }) => `${path} sudah ada dan tidak diubah. Pilih nama lain untuk file uji kosong.`,
  trialTemplateEnding: ({ endings }) => `Nama file uji kosong harus berakhiran ${endings}`,
  trialVerdictWrong: ({ app, wrong, judged }) =>
    `${app}: ${wrong} dari ${judged} jawaban salah. Cari tahu sebabnya sebelum memakai hasil aplikasi ini.`,
  trialVerdictRight: ({ app, judged }) =>
    `${app}: semua ${judged} jawaban benar. Itu menunjukkan aplikasi ini berfungsi di sini, bukan bahwa ia tidak pernah salah.`,
  trialVerdictTooFew: ({ app, judged, least, each }) =>
    `${app}: sejauh ini tidak ada yang salah, tetapi ${judged} jawaban terlalu sedikit untuk menilai. Pakai minimal ${least} orang, dengan ${each} atau lebih yang punya aplikasi ini dan ${each} atau lebih yang tidak.`,
  trialVerdictNoAnswer: ({ app }) => `${app}: tidak ada jawaban sama sekali, jadi belum ada yang bisa dinilai.`,
  trialRowsWrongNotFound: ({ rows }) => `punya aplikasi, tetapi tidak ditemukan: baris ${rows}`,
  trialRowsWrongYes: ({ rows }) => `tidak punya aplikasi, tetapi dilaporkan ada: baris ${rows}`,
  trialRowsUnknown: ({ rows }) => `tanpa jawaban: baris ${rows}`,
  trialRowsOutOfScope: ({ rows }) => `tidak ditanya, karena aplikasi ini tidak diperiksa untuk nomor negara itu: baris ${rows}`,
  trialSaved: ({ count }) =>
    `Jawaban yang sudah tersimpan dan tidak ditanya lagi: ${count}. Tambahkan --ask-again untuk bertanya sekarang.`,
  trialAppsOff: ({ apps }) =>
    `Tidak aktif, jadi jawabannya tidak dipakai: ${apps}. Sebutkan dengan --apps untuk mencobanya.`,
  // #endregion trial

  // #region single check
  oneNumberPrompt: 'Nomor telepon yang diperiksa: ',
  oneConsentAsk: 'Apakah orang ini setuju Anda mencari tahu aplikasi apa yang dipakainya?',
  oneNeedConsent: 'Belum ada yang diperiksa. Tambahkan --consent untuk mengonfirmasi bahwa orang ini setuju diperiksa.',
  oneNotAsked: 'Belum ada yang diperiksa.',
  oneAsking: ({ number, apps }) =>
    `Memeriksa ${number} di ${apps}. Ini bisa memakan beberapa menit: tiap akun berjeda di antara dua pemeriksaan.`,
  oneYes: 'ya, punya akun',
  oneNotFound: 'tidak ditemukan (bisa juga nomornya disembunyikan)',
  oneSaved: ({ time }) => `jawaban tersimpan dari ${time}`,
  oneOutOfScope: 'tidak ditanya: aplikasi ini tidak diperiksa untuk nomor negara ini',
  oneNoAccount: 'tidak ada jawaban: tidak ada akun yang bisa dipakai, masuk dulu',
  oneResting: ({ time }) => `tidak ada jawaban: akun beristirahat sampai ${time}`,
  oneDailyCap: ({ time }) => `tidak ada jawaban: batas hari ini habis, bisa lagi mulai ${time}`,
  oneStopped: 'tidak ada jawaban: dihentikan sebelum jawaban datang',
  oneFailed: 'tidak ada jawaban: aplikasi tidak memberi tahu, atau pemeriksaan gagal',
  oneOlderYes: ({ time }) => `jawaban lama dari ${time}: ya`,
  oneOlderNotFound: ({ time }) => `jawaban lama dari ${time}: tidak ditemukan`,
  lookupStopping: 'Menghentikan: menunggu pemeriksaan yang sudah dikirim (Ctrl-C lagi untuk langsung keluar)...',
  // #endregion single check

  // #region errors

  // #endregion errors
} satisfies Catalog;
