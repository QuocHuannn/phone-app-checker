import type { Catalog } from './index.ts';

/** Bahasa Melayu: first draft, needs review by a native speaker. */
export const ms = {
  menuCheck: 'Semak fail CSV',
  menuLogin: 'Log masuk akaun aplikasi',
  menuAccounts: 'Lihat akaun yang telah log masuk',
  menuReport: 'Bina semula laporan terkini',
  menuHistory: 'Lihat sejarah semakan',
  menuGuide: 'Panduan / amaran',
  menuSettings: 'Tetapan',
  menuQuit: 'Keluar',
  menuPrompt: 'Pilih 0-7 atau L, kemudian Enter: ',
  menuInvalid: ({ choice }) => `Pilihan tidak sah: "${choice}". Taip nombor dari 0 hingga 7, atau L, kemudian tekan Enter.`,
  goodbye: 'Selamat tinggal.',

  languageHeader: 'Pilih bahasa:',
  languagePrompt: ({ max }) => `Bahasa (nombor 1-${max} atau kod, Enter untuk kembali): `,
  languageUnknown: ({ input }) => `Tidak difahami: "${input}". Taip nombor dalam senarai, atau kod seperti en atau vi.`,
  languageChanged: ({ language }) => `Bahasa: ${language}.`,
  languageSaveFailed: 'Pilihan bahasa tidak dapat disimpan; ia hanya terpakai untuk sesi ini.',

  fileNotFound: ({ path }) => `Fail tidak dijumpai: ${path}`,
  notAFile: ({ path }) => `Ini bukan fail: ${path}`,
  fileEmpty: ({ path }) => `Fail ini kosong: ${path}`,
  fileNoPermission: ({ path }) => `Fail tidak dapat dibaca (tiada kebenaran): ${path}`,
  confirmHintYes: 'Y/t; y = ya, t = tidak',
  confirmHintNo: 'y/T; y = ya, t = tidak',
  confirmRetry: 'Sila taip y (ya) atau t (tidak).',
  answerYes: 'y, ya, yes',
  answerNo: 't, tidak, n, no',

  askCsvIntro: 'Seret fail CSV dari Finder ke tetingkap ini (atau taip laluannya), kemudian tekan Enter.',
  askCsvPrompt: ({ hint }) => `Fail CSV (${hint}): `,
  askCsvHintBack: 'b = kembali',
  askCsvHintDefault: ({ path }) => `b = kembali · Enter = ${path}`,
  askReportPrompt: ({ path }) => `Fail laporan (Enter = ${path}; b = kembali): `,
  reportExists: ({ path }) => `Fail ${path} sudah wujud dan bukan laporan terdahulu untuk senarai ini. Timpa dan hilangkan kandungannya`,

  appsLoggedInHeader: 'Aplikasi yang telah log masuk:',
  appsChoosePrompt: 'Semak aplikasi yang mana? (Enter = semua, atau nombor dipisahkan koma; b = kembali): ',
  appSelectionUnknown: ({ token }) => `Tidak difahami: "${token}". Taip nombor dari senarai di atas (contoh 1,2) atau tekan Enter untuk memilih semua.`,

  commandError: ({ error }) => `Ralat: ${error}`,
  commandFailed: ({ code }) => `Arahan gagal (kod ${code}). Anda kekal dalam menu.`,
  configUnreadable: ({ reason }) => `Konfigurasi tidak dapat dibaca: ${reason}`,
  configFixHint: ({ file }) => `Buka fail ${file} untuk membetulkannya, kemudian jalankan phone-app-checker doctor untuk memeriksa butiran.`,

  checkNoAccounts: 'Belum ada akaun yang log masuk, jadi belum boleh menyemak.',
  checkLoginNow: 'Log masuk satu akaun sekarang?',
  checkStarting: ({ apps }) => `Memulakan semakan dengan: ${apps}. Ia mungkin mengambil masa yang lama; tekan Ctrl+C sekali untuk berhenti dan menyimpan laporan.`,
  reportDone: ({ path }) => `Selesai. Laporan: ${path}`,
  checkSummaryHint: 'Jadual ringkasan bagi setiap aplikasi berada tepat di atas. Buka fail laporan dengan Excel atau Numbers.',
  checkInterrupted: ({ path }) =>
    `Dihentikan di tengah jalan. Laporan (belum lengkap): ${path}. Jalankan semula dengan fail CSV yang sama untuk meneruskan; keputusan yang sudah ada disimpan.`,

  appNotSetUp: 'belum disediakan',
  appLoggedIn: ({ count, names }) => `telah log masuk: ${count} akaun (${names})`,
  loginAppsHeader: 'Aplikasi:',
  loginAppPrompt: ({ max }) => `Log masuk ke aplikasi yang mana? (nombor 1-${max}, b = kembali): `,
  loginUnknown: ({ input, max }) => `Tidak difahami: "${input}". Taip nombor dari 1 hingga ${max}.`,
  askAccountPrompt: ({ name }) => `Nama akaun (Enter = ${name}, b = kembali): `,
  accountNameInvalid: 'Gunakan hanya huruf tanpa tanda diakritik, nombor, "-" atau "_" (maksimum 32 aksara, bermula dengan huruf atau nombor).',
  accountExists: ({ account, app }) => `Akaun "${account}" bagi ${app} sudah wujud. Log masuk semula akan menggantikan sesi log masuk yang lama.`,
  loginAgainConfirm: 'Tetap log masuk semula?',
  loginDone: ({ app, account }) => `Berjaya log masuk ke ${app} (akaun ${account}).`,
  loginNextStep: 'Langkah seterusnya: pilih 1 ("Semak fail CSV") untuk menyemak nombor telefon dengan akaun ini.',
  hintTelegram: 'Telegram akan meminta: nombor telefon (+84...), kod log masuk (tidak dipaparkan semasa menaip), dan kata laluan dua langkah jika ada.',
  hintViber: 'Viber memerlukan telefon Android yang disambungkan dengan kabel USB (lihat docs/viber-setup.md).',
  hintLine: 'LINE akan memandu anda pada skrin (lihat docs/line-setup.md).',
  hintThreema: 'Threema akan meminta: Gateway ID (bermula dengan *, 8 aksara) dan rahsianya (tidak dipaparkan semasa menaip). Lihat docs/threema-setup.md.',
  hintMatrix: 'Matrix akan meminta: homeserver (Enter = matrix.org), nama pengguna dan kata laluan (tidak dipaparkan semasa menaip). Kata laluan digunakan sekali dan tidak disimpan. Lihat docs/matrix-setup.md.',

  loginMethodPrompt: ({ max }) => `Pilih 1-${max} (Enter = 1; b = kembali): `,
  loginMethodInvalid: ({ max }) => `Taip nombor dari 1 hingga ${max}.`,
  loginFailed: ({ app, account }) => `Log masuk ${app} (akaun ${account}) belum selesai dan tiada apa yang disimpan. Anda kembali ke menu: pilih 2 untuk cuba lagi.`,
  whatsappMethodIntro: 'Bagaimana anda mahu memautkan WhatsApp?',
  whatsappMethodCode: 'Pautkan dengan nombor telefon: taip kod 8 aksara pada telefon (disyorkan)',
  whatsappMethodQr: 'Imbas kod QR dengan telefon',
  whatsappMethodCodeDetail: 'Pada telefon: WhatsApp > Tetapan > Peranti dipautkan > Pautkan dengan nombor telefon',
  whatsappMethodQrDetail: ({ need }) => `Memerlukan tetingkap sekurang-kurangnya ${need}`,
  whatsappPhonePrompt: 'Nombor telefon akaun WhatsApp yang dipautkan, dengan kod negara (contoh +84901234567; b = kembali): ',
  whatsappPhoneInvalid: 'Nombor telefon ini tidak sah. Sertakan kod negara, contoh +84901234567.',
  telegramMethodIntro: 'Bagaimana anda mahu log masuk ke Telegram?',
  telegramMethodQr: 'Imbas kod QR dengan aplikasi Telegram pada telefon (lalai)',
  telegramMethodCode: 'Taip kod log masuk yang dihantar Telegram, menggunakan nombor telefon anda',
  hintTelegramQr:
    'Telegram akan memaparkan kod QR: pada telefon buka Telegram > Tetapan > Peranti > Pautkan Peranti Desktop, kemudian imbas. Kata laluan dua langkah, jika ada, ditanya selepas mengimbas (tidak dipaparkan semasa menaip).',

  telegramIntro: 'Telegram memerlukan api_id dan api_hash (diperoleh sekali sahaja, percuma):',
  telegramStep1: '1) Buka https://my.telegram.org/apps dan log masuk dengan nombor telefon akaun yang digunakan untuk menyemak.',
  telegramStep2: '2) Cipta satu "application" (sebarang nama), kemudian salin api_id (satu nombor) dan api_hash (32 huruf dan nombor).',
  telegramStep3: 'Taip kedua-duanya di bawah. Ia disimpan dalam fail konfigurasi yang hanya anda boleh baca.',
  telegramSecretNote: 'api_hash ialah rahsia: ia tidak dipaparkan semasa menaip mahupun di tempat lain; jangan hantar kepada sesiapa dan jangan tampal dalam sembang.',
  telegramApiIdPrompt: 'api_id (digit sahaja; b = kembali): ',
  telegramApiIdInvalid: 'api_id ialah nombor yang hanya terdiri daripada digit, contoh 1234567.',
  telegramApiHashPrompt: 'api_hash (32 aksara 0-9 dan a-f, tidak dipaparkan semasa menaip; b = kembali): ',
  telegramApiHashInvalid: 'api_hash terdiri daripada tepat 32 aksara iaitu digit 0-9 dan huruf a-f. Salin semula dari my.telegram.org/apps.',
  telegramApiIdLooksLikeHash: 'Itu nampaknya api_hash (kod panjang). api_id ialah nombor pendek yang dipaparkan di atasnya.',
  telegramApiHashLooksLikeId: 'Itu nampaknya api_id (nombor pendek). api_hash ialah kod panjang 32 aksara yang dipaparkan di bawahnya.',
  telegramApiHashLength: ({ count }) => `api_hash yang anda taip mempunyai ${count} aksara; ia perlu tepat 32 (0-9 dan a-f). Salin semula, tanpa sebarang aksara sebelum atau selepasnya.`,
  telegramHashAccepted: ({ count }) => `api_hash diterima (${count} aksara, disembunyikan).`,
  telegramCredentialsSaved: ({ path }) => `api_id dan api_hash disimpan dalam ${path} (api_hash tidak dipaparkan).`,
  telegramSaveFailed: ({ reason }) => `Tidak dapat menyimpan api_id / api_hash: ${reason}`,
  stepLabel: ({ n, m }) => `Langkah ${n}/${m}`,
  tgStepKeys: 'Dapatkan kunci API Telegram percuma (sekali sahaja)',
  tgStepSave: 'Simpan kunci',
  tgStepSignIn: 'Imbas kod QR (atau masukkan telefon + kod)',
  tgWhyKeys: 'Mengapa perlukan kunci? Telegram memerlukannya daripada setiap program yang log masuk ke Telegram. Kod QR muncul pada Langkah 3, sejurus selepas kunci disimpan.',
  tgKeysFound: 'Kunci API dijumpai: langkah 1 dan 2 sudah selesai.',
  tgFormFields: 'Dalam borang: "App title" dan "Short name" boleh diisi apa-apa (contohnya "Checker" dan "checker1"); "Platform: Other"; kosongkan medan lain; kemudian klik "Create application".',
  tgOpenPrompt: 'Buka https://my.telegram.org/apps dalam pelayar sekarang?',
  tgOpened: 'Dibuka dalam pelayar. Kembali ke tetingkap ini apabila anda sudah ada kedua-dua nilai.',
  tgOpenFailed: 'Tidak dapat membuka pelayar. Buka alamat di atas secara manual.',
  tgBackHint: 'Taip b pada mana-mana soalan untuk kembali.',
  telegramLinked: ({ who }) => `Akaun Telegram dipautkan: ${who}.`,
  loginStepAccount: 'Namakan akaun ini',
  loginStepLink: 'Pautkan akaun',
  telegramErrFlood: ({ wait }) => `Telegram meminta anda menunggu ${wait} sebelum mencuba semula (terlalu banyak cubaan). Tiada masalah dengan akaun anda; cuba lagi kemudian.`,
  telegramErrMigrate: 'Telegram sedang memindahkan nombor ini ke pelayan lain (PHONE_MIGRATE). Jalankan log masuk semula; biasanya ia berjaya pada cubaan kedua.',
  telegramErrPasswordNeeded: 'Akaun ini mempunyai kata laluan dua langkah (SESSION_PASSWORD_NEEDED). Jalankan log masuk semula dan taip kata laluan itu apabila diminta; ia tidak dipaparkan.',
  telegramErrPhoneInvalid: 'Telegram tidak menerima nombor telefon ini. Gunakan format antarabangsa, contohnya +84901234567.',
  telegramErrCodeInvalid: 'Kod log masuk salah. Semak mesej terkini daripada Telegram dan cuba lagi.',
  telegramErrCodeExpired: 'Kod log masuk telah tamat tempoh. Jalankan log masuk semula untuk mendapatkan kod baharu.',
  telegramErrPasswordInvalid: 'Kata laluan dua langkah salah. Jalankan log masuk semula dan taip semula.',
  telegramErrApiId: 'Telegram menolak api_id / api_hash (API_ID_INVALID). Salin kedua-dua nilai semula dari https://my.telegram.org/apps, kemudian lihat docs/telegram-setup.md untuk menggantikan yang telah disimpan.',
  telegramErrBanned: 'Telegram tidak membenarkan nombor telefon ini log masuk (disekat atau dihalang oleh Telegram).',
  telegramErrTooMany: 'Telegram menyekat cubaan log masuk selanjutnya untuk nombor ini buat sementara waktu (terlalu banyak cubaan). Tunggu beberapa jam, kemudian cuba lagi.',
  telegramErrGeneric: ({ code }) => `Telegram menolak permintaan (${code}). Cuba lagi dalam beberapa minit; jika masih berlaku, lihat docs/telegram-setup.md.`,
  telegramErrTimeout: ({ seconds }) => `Telegram tidak menjawab dalam masa ${seconds} saat. Semak sambungan internet (sesetengah rangkaian menyekat Telegram), kemudian cuba lagi.`,
  telegramErrDropped: 'Sambungan ke Telegram terputus semasa carian. Ini biasanya sementara; nombor dalam kelompok ini belum disemak buat masa ini.',
  telegramErrSession: ({ account, code }) => `Telegram menamatkan log masuk ini (${code}). Log masuk semula: login telegram --account ${account}`,
  telegramErrLimited: ({ code }) => `Telegram mengehadkan akaun ini kerana mencari terlalu ramai orang (${code}). Rehatkan akaun beberapa hari, atau gunakan akaun lain`,
  telegramErrThrottled: ({ reason }) => `Telegram sedang mengehadkan carian pada akaun ini (${reason}).`,
  telegramContactsRetry: ({ count, numbers, reason }) => `tidak dapat memadam ${count} kenalan sementara (${numbers}): ${reason}. Ini akan dicuba lagi.`,
  telegramContactsLeft: ({ count, numbers, reason }) =>
    `tidak dapat memadam ${count} kenalan sementara (${numbers}): ${reason}. Buka Telegram akaun ini dan padam kenalan bernama "chk" yang diikuti nombor.`,
  whatsappErrLoggedOut: ({ account }) =>
    `WhatsApp telah melog keluar peranti dipautkan ini: peranti dibuang pada telefon, atau akaun disekat. Semak WhatsApp pada telefon, kemudian log masuk semula: login whatsapp --account ${account}`,
  whatsappErrForbidden: 'WhatsApp menolak sambungan (403): akaun disekat atau dihadkan. Semak WhatsApp pada telefon sebelum menggunakannya semula',
  whatsappErrReplaced: ({ account }) => `Program lain telah mengambil alih log masuk WhatsApp ini (440). Tutup program itu, kemudian log masuk semula: login whatsapp --account ${account}`,
  whatsappErrThrottled: 'WhatsApp sedang mengehadkan carian pada akaun ini (rate-overlimit).',
  whatsappErrNoAnswers: ({ count }) =>
    `WhatsApp menghantar balasan kosong bagi kesemua ${count} nombor dalam kumpulan ini. Biasanya ini bermaksud akaun sedang dihadkan, jadi akaun direhatkan; nombor-nombor itu belum disemak.`,
  whatsappErrConnect: 'Sambungan WhatsApp melebihi had masa. Biasanya ini sementara; semak sambungan internet.',
  whatsappErrSession: ({ account, code }) => `Log masuk WhatsApp yang disimpan tidak lagi berfungsi (${code}). Log masuk semula: login whatsapp --account ${account}`,
  whatsappErrServer: ({ code }) => `Pelayan WhatsApp mengalami ralat (${code}). Biasanya ini sementara; log masuk yang disimpan tidak bermasalah.`,
  whatsappErrGeneric: ({ reason }) => `Sambungan WhatsApp gagal (${reason}). Semak sambungan internet dan cuba lagi; jika masih berlaku, lihat docs/whatsapp-setup.md.`,
  whatsappErrNotLinked: ({ account }) => `WhatsApp belum log masuk: peranti ini tidak dipautkan ke mana-mana akaun. Log masuk: login whatsapp --account ${account}`,
  whatsappErrPasskey:
    'WhatsApp meminta kunci laluan (passkey) bagi akaun ini sebelum memautkan peranti, dan alat ini tidak menyokong passkey. Mencuba lagi tidak akan membantu: gunakan akaun WhatsApp khusus yang lain.',
  whatsappErrLoginTimeout:
    'Log masuk WhatsApp tamat masa sebelum peranti dipautkan. Jalankan log masuk semula dan sediakan telefon: WhatsApp > Tetapan > Peranti dipautkan > Pautkan peranti, kemudian terus imbas kod (atau taip kod pasangan).',
  whatsappErrLoginRejected:
    'WhatsApp menolak log masuk (401). Jika menggunakan kod pasangan, pastikan nombor telefon (--phone, atau "pairingPhone" dalam fail konfigurasi) ialah nombor telefon yang dipautkan, kemudian jalankan log masuk semula.',
  whatsappErrPhoneFormat: 'Nombor telefon untuk kod pasangan WhatsApp mesti dalam format antarabangsa: "+", kod negara, kemudian nombornya.',
  whatsappErrPhoneMissing: 'Kod pasangan WhatsApp memerlukan nombor telefon akaun yang dipautkan: tambah --phone <nombor>.',
  whatsappErrPairingRefused: ({ code }) =>
    `WhatsApp enggan memberikan kod pasangan (${code}). Pastikan nombor telefon ialah nombor penuh akaun WhatsApp yang dipautkan, dengan kod negara. Jika sudah betul, tunggu seketika sebelum mencuba lagi, atau log masuk dengan kod QR.`,
  whatsappSavedCheck: 'Akaun ini sudah mempunyai log masuk yang disimpan; menyemak sama ada ia masih berfungsi.',
  whatsappSavedRejected: 'WhatsApp menolak log masuk yang disimpan (401): peranti dipautkan telah dibuang. Log masuk lama dipadam; memulakan pemasangan baharu.',
  whatsappSavedReplaced: ({ dir }) =>
    `Program lain sedang menggunakan log masuk WhatsApp ini (440). Log masuk yang disimpan dikekalkan. Tutup program lain itu (atau semakan yang sedang berjalan) dan jalankan log masuk semula; untuk memasangkan dari awal, padam folder ini dahulu: ${dir}`,
  whatsappRestarting: 'WhatsApp meminta sambungan dimulakan semula untuk menyelesaikan pemasangan; menyambung semula.',
  zaloErrLogin: ({ reason }) =>
    `Log masuk Zalo tidak selesai (${reason}). Buka Zalo pada telefon, jawab permintaan keselamatan yang dipaparkan (contohnya pengesahan kata laluan), kemudian jalankan log masuk semula.`,
  zaloErrTimeout: ({ seconds }) => `Zalo tidak menjawab dalam masa ${seconds} saat. Semak sambungan internet, kemudian cuba lagi.`,
  zaloErrThrottled: ({ reason }) =>
    `Zalo menyatakan akaun ini telah mencari terlalu banyak nombor telefon (${reason}). Rehatkan akaun hingga esok, dan semak lebih sedikit nombor sehari.`,
  zaloErrSession: ({ account, reason }) =>
    `Zalo menolak log masuk yang disimpan (${reason}): akaun telah log keluar atau disekat. Buka Zalo pada telefon untuk menyemak, kemudian log masuk semula: login zalo --account ${account}`,
  lineEmailPrompt: 'E-mel akaun LINE (b = kembali): ',
  linePasswordPrompt: 'Kata laluan LINE (tidak dipaparkan semasa menaip; b = kembali): ',
  lineErrService:
    'Perkhidmatan LINE sendiri sedang bermasalah (HTTP 404); akaun dan komputer anda tidak bermasalah. Jangan imbas kod atau log masuk semula: itu tidak membantu dan boleh menamatkan log masuk yang masih berfungsi. Cuba lagi beberapa jam kemudian.',
  lineErrNoScan: 'Tiada sesiapa mengimbas kod LINE dalam masa yang diberi. Jalankan log masuk semula dan terus imbas dengan aplikasi LINE.',
  lineErrPassword: 'LINE tidak menerima e-mel atau kata laluan. Semak kedua-duanya dalam aplikasi LINE (Tetapan > Akaun), kemudian jalankan log masuk semula.',
  lineErrThrottled: ({ reason }) => `LINE sedang mengehadkan akaun ini (${reason}). Rehatkan akaun; jangan cuba lagi hari ini.`,
  lineErrSession: ({ account, reason }) =>
    `LINE telah melog keluar atau menyekat akaun ini (${reason}). Semak aplikasi LINE pada telefon, kemudian log masuk semula: login line --account ${account}`,
  lineErrOutdated: ({ reason }) =>
    `LINE tidak lagi menerima versi phone-app-checker ini (${reason}). Pasang versi terkini dahulu; log masuk semula sebelum itu tidak membantu`,
  lineErrLogin: ({ reason }) =>
    `Log masuk LINE tidak selesai (${reason}). Log masuk terdahulu, jika ada, dikekalkan. Tunggu beberapa minit dan cuba sekali lagi; jika gagal lagi, lihat docs/line-setup.md.`,
  lineSavedUnchecked: ({ reason }) =>
    `LINE menerima log masuk dan ia telah disimpan, tetapi langkah seterusnya gagal (${reason}). Jangan imbas lagi; jalankan semakan kecil untuk melihat sama ada ia berfungsi.`,
  threemaErrNetwork: ({ reason }) => `Tidak dapat menghubungi Threema Gateway (${reason}). Semak sambungan internet, kemudian cuba lagi.`,
  threemaErrNoSecret: 'Rahsia tidak dimasukkan; tiada apa yang disimpan. Jalankan log masuk semula dan tampal rahsia API daripada gateway.threema.ch.',
  threemaErrRejected: 'Threema menolak Gateway ID atau rahsianya; tiada apa yang disimpan. Salin semula kedua-duanya daripada gateway.threema.ch, kemudian jalankan log masuk semula.',
  threemaErrHttp: ({ status }) => `Threema Gateway menjawab HTTP ${status} semasa menyemak ID dan rahsia; tiada apa yang disimpan. Cuba lagi dalam beberapa minit.`,
  threemaErrSession: ({ account }) => `Threema tidak lagi menerima Gateway ID atau rahsia yang disimpan. Log masuk semula: login threema --account ${account}`,
  threemaErrNoCredits: 'Threema menyatakan kredit Gateway ID ini telah habis. Tambah kredit di gateway.threema.ch',
  threemaErrThrottled: 'Threema sedang mengehadkan carian pada Gateway ID ini (HTTP 429).',
  matrixErrNetwork: ({ server, reason }) => `Tidak dapat menghubungi pelayan Matrix ${server} (${reason}). Semak alamat dan sambungan internet, kemudian cuba lagi.`,
  matrixErrNoInput: 'Nama pengguna atau kata laluan tidak dimasukkan; tiada apa yang disimpan. Jalankan log masuk semula.',
  matrixErrCredentials:
    'Matrix menolak nama pengguna atau kata laluan; tiada apa yang disimpan. Semak kedua-duanya dengan log masuk ke Element, kemudian jalankan log masuk semula. Akaun yang hanya menggunakan log masuk tunggal (SSO) tidak boleh digunakan di sini.',
  matrixErrTooMany: 'Pelayan Matrix sedang mengehadkan log masuk (terlalu banyak cubaan); tiada apa yang disimpan. Tunggu satu jam, kemudian cuba lagi.',
  matrixErrLogin: ({ server, reason }) => `Log masuk pada pelayan Matrix ${server} gagal (${reason}); tiada apa yang disimpan. Semak alamat pelayan, kemudian cuba lagi nanti.`,
  matrixErrIdentity: ({ server, reason }) =>
    `Pelayan identiti ${server} tidak menyelesaikan log masuk (${reason}); tiada apa yang disimpan. Cuba lagi nanti; untuk menggunakan pelayan identiti lain, lihat docs/matrix-setup.md.`,
  matrixErrTerms: ({ account }) => `Pelayan identiti Matrix mempunyai syarat baharu yang perlu diterima. Log masuk semula untuk membaca dan menerimanya: login matrix --account ${account}`,
  matrixErrSession: ({ account }) => `Pelayan identiti Matrix tidak lagi menerima log masuk yang disimpan. Log masuk semula: login matrix --account ${account}`,
  matrixErrLimited: ({ reason }) => `Pelayan identiti Matrix sedang mengehadkan carian pada akaun ini (${reason}).`,
  spinConnecting: 'Menyambung ke Telegram...',
  spinWaitingScan: 'Menunggu anda mengimbas kod...',
  keyHintNavigate: '↑↓ alih',
  keyHintSelect: 'Enter pilih',
  keyHintBack: 'Esc atau b kembali',
  keyHintQuit: 'q keluar',
  keyHintRowKey: 'atau tekan kekunci di depan baris',
  keyHintTick: 'bar ruang tandakan',
  keyHintDone: 'Enter siap',
  keyHintLogInAgain: 'log masuk semula',
  keyHintAddAccount: 'tambah akaun',
  keyHintEndRest: 'tamatkan rehat',
  keyPromptPick: 'Taip nombor atau huruf di depan baris',
  keyPromptTick: 'Enter = seperti yang ditanda di atas, atau taip nombor yang dikehendaki, dipisahkan koma',
  keyPromptUnknown: ({ input }) => `Tiada pilihan "${input}" di sini.`,
  durationSeconds: ({ count }) => `${count} saat`,
  durationMinutes: ({ count }) => `${count} minit`,
  durationHours: ({ count }) => `${count} jam`,
  durationHoursMinutes: ({ hours, minutes }) => `${hours} jam ${minutes} minit`,
  durationDays: ({ count }) => `${count} hari`,
  durationAbout: ({ time }) => `kira-kira ${time}`,
  dayAndTime: ({ day, month, time }) => `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')} ${time}`,
  bannerAccounts: 'Akaun sedia:',
  emptyAccounts: 'Belum ada akaun yang log masuk. Pilih "Log masuk akaun aplikasi" dahulu, kemudian kembali ke sini.',
  loginPickApp: 'Log masuk ke aplikasi yang mana?',
  reportSavedTo: ({ path }) => `Laporan disimpan ke ${path}`,
  finalNextOpen: 'Seterusnya: buka fail dengan Excel atau Numbers (klik dua kali fail).',
  finalNextFinder: ({ command }) => `Untuk memaparkannya dalam Finder, taip: ${command}`,
  finalIncomplete: ({ count }) => `INCOMPLETE: laporan ini BUKAN muktamad. Semakan tanpa jawapan baharu: ${count}.`,
  finalIncompleteNext: 'Jalankan semakan yang sama dengan fail yang sama untuk meneruskan; nombor yang telah siap tidak diulang.',

  qrPlainNote: 'Kod QR teks biasa (tanpa warna). Jika tidak dapat diimbas, gunakan tema terminal cerah atau terminal berwarna biasa (tanpa NO_COLOR).',
  qrTooBig: ({ needColumns, needRows, haveColumns, haveRows }) =>
    `Kod QR tidak muat dalam tetingkap ini (perlu sekurang-kurangnya ${needColumns} lajur x ${needRows} baris; tetingkap ini ${haveColumns} x ${haveRows}). Besarkan tetingkap, atau tekan Cmd+tolak untuk mengecilkan teks: kod dilukis semula sebaik sahaja muat.`,
  qrRefreshed: ({ count }) =>
    `Kod QR baharu (#${count}). Kod sebelumnya tidak lagi berfungsi. Kod ini sah kira-kira 20 saat, kemudian kod seterusnya menggantikannya secara automatik.`,
  qrFirst: 'Kod ini sah kira-kira 60 saat, kemudian kod baharu menggantikannya secara automatik.',
  qrRescan: 'WhatsApp meminta kod baharu selepas anda mengimbas (telefon mungkin memaparkan ralat sekali). Imbas kod baharu ini.',
  whatsappQrReconnecting: ({ attempt, max }) => `Sambungan ke WhatsApp terputus sebelum kod diimbas. Mencuba semula (${attempt}/${max}).`,
  whatsappQrFailedHint:
    'Kod QR tidak berfungsi? Gunakan kod pasangan: pilih 2 dalam menu, kemudian WhatsApp, kemudian pilihan 1 (atau jalankan: login whatsapp --method code --phone +84...).',
  whatsappQrTitle: 'Imbas kod QR ini dengan telefon pemilik akaun WhatsApp.',
  whatsappQrSteps: 'Pada telefon: WhatsApp > Tetapan > Peranti dipautkan > Pautkan peranti, kemudian halakan kamera ke kod.',
  whatsappPairingCode: ({ code }) => `Kod pasangan: ${code}`,
  whatsappPairingSteps:
    'Pada telefon: WhatsApp > Tetapan > Peranti dipautkan > Pautkan peranti > Pautkan dengan nombor telefon sebaliknya, kemudian taip kod ini.',
  zaloQrTitle: 'Imbas kod QR ini dengan aplikasi Zalo pada telefon.',
  zaloQrSteps: 'Dalam Zalo ketik ikon pengimbas QR di sebelah bar carian, imbas kod, kemudian sahkan log masuk pada telefon.',
  zaloQrFile: ({ path }) => `Tetingkap ini tidak dapat memaparkan kod; imbas gambar ini: ${path}`,
  zaloQrOpened: 'Gambar QR dibuka pada Mac ini.',
  zaloQrScanned: 'Kod QR telah diimbas. Sahkan log masuk pada telefon anda.',
  zaloQrExpired: ({ attempt, max }) => `Kod QR tamat tempoh. Membuat kod baharu (${attempt}/${max}).`,
  zaloQrGaveUp: 'Kod QR terlalu kerap tamat tempoh. Jalankan log masuk sekali lagi.',
  zaloQrDeclined: 'Log masuk Zalo ditolak pada telefon.',
  threemaIdPrompt: 'Gateway ID Threema (8 aksara, bermula dengan *, contoh *ABCDEFG; b = kembali): ',
  threemaSecretPrompt: 'Rahsia API Threema Gateway (tidak dipaparkan semasa menaip; b = kembali): ',
  threemaIdInvalid: 'Gateway ID ialah "*" diikuti 7 huruf besar atau digit, contoh *ABCDEFG. Cuba lagi.',
  matrixHomeserverPrompt: ({ url }) => `Alamat homeserver Matrix (Enter = ${url}; b = kembali): `,
  matrixHomeserverInvalid: 'Taip alamat yang bermula dengan https://, contoh https://matrix.org. Cuba lagi.',
  matrixUserPrompt: 'Nama pengguna Matrix (contoh alice, atau @alice:matrix.org; b = kembali): ',
  matrixPasswordPrompt: 'Kata laluan Matrix (tidak dipaparkan semasa menaip; digunakan sekali, tidak disimpan; b = kembali): ',
  matrixTermsIntro: ({ server }) => `Pelayan identiti ${server} meminta anda menerima syaratnya sebelum menjawab carian. Baca di sini:`,
  matrixTermsPrompt: 'Adakah anda menerima syarat ini? (y/t; b = kembali): ',
  matrixTermsDeclined: 'Syarat tidak diterima; tiada apa yang disimpan.',
  telegramPhonePrompt: 'Nombor telefon Telegram (format antarabangsa, contoh +84901234567; b = kembali): ',
  telegramCodePrompt: 'Kod log masuk yang dihantar Telegram (tidak dipaparkan semasa menaip; b = kembali): ',
  telegramPasswordPrompt: 'Kata laluan pengesahan dua langkah (tidak dipaparkan semasa menaip; b = kembali): ',
  telegramInvalidCode: 'Kod salah, cuba lagi.',
  telegramInvalidPassword: 'Kata laluan salah, cuba lagi.',
  telegramQrTitle: 'Imbas kod QR ini dengan aplikasi Telegram pada telefon.',
  telegramQrSteps: 'Pada telefon: Telegram > Tetapan > Peranti > Pautkan Peranti Desktop, kemudian imbas kod. Kod dibaharui kira-kira setiap 30 saat.',
  telegramQrTimeout: 'Tiada sesiapa mengimbas kod QR tepat pada masanya. Jalankan log masuk sekali lagi.',
  lineQrTitle: 'Imbas kod QR ini dengan aplikasi LINE pada telefon pemilik akaun.',
  lineQrUrl: ({ url }) => `(atau buka: ${url})`,
  linePin: ({ pin }) => `Masukkan PIN ${pin} pada telefon untuk mengesahkan log masuk.`,

  reportIntro: 'Membina semula laporan daripada keputusan yang disimpan (tiada semakan baharu dibuat).',

  settingsTitle: 'Tetapan',
  settingsTheme: 'Tema',
  settingsThemeSaved: 'Tema telah disimpan.',
  settingsSaveFailed: ({ reason }) => `Tidak dapat disimpan, jadi tiada apa-apa berubah. Sebab: ${reason}`,
  settingsLanguage: 'Bahasa',
  settingsLanguageChoose: 'Pilih baris ini untuk menukar bahasa.',
  settingsRecents: 'Ingat fail terkini',
  settingsRecentsOn: 'aktif',
  settingsRecentsOff: 'mati',
  settingsRecentsClear: 'Pilih baris ini untuk mengosongkan senarai dan berhenti mengingat fail.',
  settingsDataDir: ({ path }) => `Folder data: ${path}`,
  settingsConfigFile: ({ path }) => `Fail konfigurasi: ${path}`,

  welcomeTitle: 'SELAMAT DATANG',
  welcomeBody: 'Selamat datang ke Phone App Checker. Belum ada akaun yang log masuk; sekurang-kurangnya satu akaun diperlukan untuk menyemak.',
  welcomeLogin: 'Tekan 2 untuk log masuk ke akaun aplikasi.',
  welcomeGuide: 'Tekan 6 untuk membaca panduan dan amaran dahulu.',


  historyTitle: 'SEJARAH SEMAKAN',
  historyRow: ({ when, csv, appCount, rows, report }) =>
    `${when} · ${csv} · ${appCount} aplikasi · ${rows} baris · ${report}`,
  historyPrompt: ({ max }) => `Semakan untuk dibuka (1-${max}, Enter = kembali): `,
  historyReportMissing: 'Fail laporan sudah tiada atau tidak dapat dibaca.',
  historyLogMissing: 'Tiada log yang tinggal untuk semakan ini.',
  historyEmpty: 'Belum ada semakan yang dijalankan. Sejarah menyenaraikan 20 semakan terakhir.',
  guideTitle: 'PANDUAN DAN AMARAN',
  guideConsent: '- Semak hanya nombor orang yang bersetuju untuk dihubungi. Alat ini tidak menyemak persetujuan untuk anda.',
  guideNotFound: '- "not_found" belum tentu bermaksud tiada akaun: pengguna boleh menyembunyikan nombor telefonnya daripada carian (privasi).',
  guideLine: '- LINE hanya bermakna untuk nombor HK / JP / KR / TW / TH; bagi negara lain hampir tiada maklumat diberikan.',
  guideZalo: '- Zalo hanya menyemak nombor Vietnam (+84).',
  guideBan: '- Gunakan SIM / akaun khas milik syarikat yang boleh dikorbankan: akaun boleh dihadkan atau disekat (ban).',
  guideEvidence: '- Keputusan hanyalah pemerhatian pada masa semakan, bukan bukti.',
  guideDetails: '- Butiran: README.md dan docs/install-macos.md.',

  // v0.2.0: fail terkini, pratonton CSV, checklist, pintu QR, tindakan akaun, halaman panduan.
  accountsWord: ({ count }) => (count === 1 ? '1 akaun' : `${count} akaun`),
  accountsNone: 'tiada',
  pickCsvTitle: 'Pilih senarai nombor telefon (CSV)',
  pickCsvDrag: 'Seret fail CSV dari Finder ke tetingkap ini, atau pilih fail yang pernah digunakan.',
  pickCsvType: 'Taip atau tampal laluan',
  pickCsvRecentHint: 'nombor dalam senarai, atau b = kembali',
  recentClear: 'kosongkan senarai dan berhenti mengingat fail',
  recentConfirm: 'Kosongkan fail terkini dan berhenti mengingatnya?',
  recentCleared: 'Fail terkini dikosongkan; mengingat kini dimatikan.',
  recentMissing: 'tiada',
  recentWhenJustNow: 'sebentar tadi',
  recentWhenMinutes: ({ count }) => `${count} min lalu`,
  recentWhenHours: ({ count }) => `${count} jam lalu`,
  recentWhenYesterday: 'semalam',
  previewTitle: ({ name, column }) => `${name} · lajur nombor telefon "${column}"`,
  previewCounts: ({ rows, usable, unusable }) =>
    `${rows} baris · ${usable} nombor boleh digunakan · ${unusable} tidak boleh digunakan`,
  previewUnusable: ({ examples }) => `Tidak boleh digunakan, contoh: ${examples} (kekal dalam laporan)`,
  previewCountries: ({ list }) => `Negara: ${list}`,
  previewPrompt: 'Guna fail ini? (Enter = teruskan, b = pilih fail lain): ',
  appsTitle: 'Aplikasi yang mana?',
  appsPickNone: 'Tandakan sekurang-kurangnya satu aplikasi dengan baris spasi.',
  accountsTitle: 'Akaun',
  pressEnterForMenu: 'Tekan Enter untuk menu.',
  guidePage: ({ n, m }) => `Panduan dan amaran · halaman ${n} daripada ${m}`,
  guideNext: 'Enter = halaman seterusnya · b kembali',
  qrGateTooSmall: ({ cols, rows, needCols, needRows }) =>
    `Tetingkap ini ${cols} x ${rows}; kod memerlukan ${needCols} x ${needRows}.`,
  qrGateEnlarge: 'Besarkan tetingkap (seret sudut), atau tekan Cmd+tolak sekali untuk mengecilkan teks.',
  qrGateAltWhatsapp: 'guna kod pasangan sebaliknya',
  qrGateAltTelegram: 'guna kod nombor telefon sebaliknya',
  qrGatePrompt: ({ alt }) =>
    `Besarkan tetingkap, kemudian tekan Enter untuk mencuba semula${alt === '' ? '' : `, atau taip c untuk ${alt}`} (b = kembali): `,
  tgLoginTitle: 'Log masuk ke Telegram',

  // v0.2.0: papan pemuka larian langsung, log larian, ringkasan, bendera --plain.
  dashTitle: ({ file, numbers }: { file: string; numbers: number }) => `Menyemak ${file} · ${numbers} nombor`,
  dashElapsed: ({ time }: { time: string }) => `sudah berjalan ${time}`,
  dashChecks: ({ done, total }: { done: number; total: number }) => `${done} daripada ${total} semakan`,
  dashFinish: ({ clock, left, app }: { clock: string; left: string; app: string }) => `Paling awal siap ${clock} (baki ${left}, menunggu ${app})`,
  dashStopsToday: ({ clock, left, count }: { clock: string; left: string; count: number }) => `Berhenti kira-kira ${clock} (baki ${left}); ${count} semakan tinggal untuk hari lain`,
  dashFinishUnknown: 'Masa siap belum diketahui: tiada akaun boleh menyemak bakinya',
  dashColApp: 'APLIKASI',
  dashColDone: 'SIAP',
  dashColYes: 'ADA',
  dashColNotFound: 'TAK JUMPA',
  dashColUnknown: 'TAK PASTI',
  dashColNow: 'SEKARANG',
  dashWorking: 'menyemak',
  dashWaiting: 'menunggu giliran',
  dashPacing: ({ left }: { left: string }) => `kumpulan seterusnya: ${left}`,
  dashLimited: ({ clock }: { clock: string }) => `had app hingga ${clock}`,
  dashCapped: 'had harian, sambung esok',
  dashResting: ({ clock }: { clock: string }) => `berehat hingga ${clock}`,
  dashDisabled: 'tidak boleh digunakan',
  dashDone: 'siap',
  dashCounts: ({ yes, notFound, unknown }: { yes: number; notFound: number; unknown: number }) => `ada ${yes} · tak jumpa ${notFound} · tak pasti ${unknown}`,
  dashRoom: ({ list }: { list: string }) => `Baki had hari ini: ${list}`,
  dashHintStop: 'Ctrl+C berhenti dan menyimpan laporan (jalankan lagi untuk sambung)',
  dashHintPower: 'biarkan komputer hidup dan dicas',
  dashStopping: 'Berhenti: menunggu kumpulan semasa siap',
  dashDetailsFile: ({ path }: { path: string }) => `Log terperinci: ${path}`,
  notifyAccountDisabled: ({ app }: { app: string }) => `Satu akaun ${app} tidak boleh digunakan lagi. Akaun dan aplikasi lain diteruskan; lihat skrin Akaun.`,
  notifyComplete: ({ done, total }: { done: number; total: number }) => `Semakan siap: ${done} daripada ${total}.`,
  notifyDailyCap: ({ done, total }: { done: number; total: number }) => `Had hari ini dicapai: ${done} daripada ${total} siap. Jalankan lagi esok.`,
  notifyStopped: ({ done, total }: { done: number; total: number }) => `Semakan dihentikan: ${done} daripada ${total} siap. Jalankan lagi untuk sambung.`,
  notifyIncomplete: ({ done, total }: { done: number; total: number }) => `Semakan tamat awal: ${done} daripada ${total} siap. Laporan menunjukkan yang belum.`,
  progressPercent: ({ percent, done, total }: { percent: number; done: number; total: number }) =>
    `kemajuan ${percent}% ${done}/${total}`,
  progressRestingUntil: ({ clock }: { clock: string }) => `berehat sehingga ${clock}`,
  summaryDone: ({ time, numbers, unfinished }: { time: string; numbers: number; unfinished: number }) =>
    `Selesai dalam ${time} · ${numbers} nombor · ${unfinished} belum selesai`,
  summaryNumbers: ({ total, valid, invalid }: { total: number; valid: number; invalid: number }) =>
    `Nombor: ${total} unik (${valid} valid, ${invalid} invalid)`,
  summaryAccountsUsed: ({ list }: { list: string }) => `Akaun digunakan: ${list}`,
  summaryColApp: 'aplikasi',
  summaryColYes: 'yes',
  summaryColNotFound: 'not_found',
  summaryColUnknown: 'unknown',
  summaryColSkipped: 'skipped',
  summaryColInvalid: 'invalid',
  summaryColCountry: 'negara',
  summaryYesByCountry: 'Berdaftar (yes) mengikut negara:',
  summaryStale: ({ apps, count }: { apps: string; count: number }) =>
    `USANG: ${apps} — ${count} keputusan yes/not_found ${count === 1 ? 'yang' : 'yang'} melebihi usia maksimum atau bertarikh pada masa hadapan ` +
    '(lihat <app>_checked_at / <app>_stale dalam laporan): dikekalkan, tidak disahkan semula.',
  summaryFootnote:
    '`not_found` juga boleh bermaksud orang itu menyembunyikan nombornya daripada carian; `unknown` = belum disemak atau diperlahankan.',
  cliNoValidNumbers: ({ invalid }: { invalid: number }) =>
    `tiada nombor telefon yang sah (${invalid} invalid); semak --column serta lajur telefon dan kod negara dalam fail`,
  cliCsvColumn: ({ name }: { name: string }) => `lajur "${name}"`,
  cliCsvColumnIndex: ({ index }: { index: string }) => `lajur ${index} (tiada baris pengepala)`,
  cliCsvRead: ({ file, labelled, rows, unique, invalid, duplicates }: { file: string; labelled: string; rows: number; unique: number; invalid: number; duplicates: number }) =>
    `${file}: menggunakan ${labelled}; ${rows} ${rows === 1 ? 'baris' : 'baris'}, ${unique} unik` +
    `${duplicates === 0 ? '' : `, ${duplicates} ${duplicates === 1 ? 'pendua' : 'pendua'} digabungkan`}, ${invalid} invalid`,
  cliReportWritten: ({ path }: { path: string }) => `Laporan disimpan ke ${path}`,
  cliInterruptOnce: 'Gangguan diterima: menyelesaikan kumpulan semasa, kemudian menulis laporan (Ctrl-C sekali lagi untuk paksa keluar)...',
  cliInterruptOnceParallel:
    'Gangguan diterima: menunggu kumpulan yang sedang berjalan, kemudian menulis laporan (Ctrl-C sekali lagi untuk paksa keluar)...',
  cliInterruptTwice: 'Gangguan kedua, keluar sekarang.',
  cliWarnNoValid: ({ reason }: { reason: string }) => `AMARAN: ${reason}. Laporan di atas hanya menyenaraikan baris invalid.`,
  cliColApp: 'aplikasi',
  cliColAccount: 'akaun',
  cliColState: 'status',
  cliColUsedToday: 'digunakan hari ini',
  cliColBatchTime: 'masa kumpulan (purata / terakhir)',
  cliAccountReady: 'sedia',
  cliAccountDisabled: ({ reason }: { reason: string }) => `DINYAHAKTIFKAN: ${reason}`,
  cliAccountCooling: ({ time }: { time: string }) => `cooldown sehingga ${time}`,
  cliNoAccounts: 'Belum ada akaun. Log masuk dahulu (item menu 2, atau jalankan: phone-app-checker login <app> --account <name>).',
  cliNoResetState: ({ app, account }: { app: string; account: string }) =>
    `Tiada status direkodkan untuk akaun "${account}" bagi ${app}; tiada apa untuk diset semula.`,
  cliResetDone: ({ app, account }: { app: string; account: string }) =>
    `Cooldown dan penanda dinyahaktifkan untuk akaun "${account}" bagi ${app} telah dikosongkan.`,
  revealPrompt: 'o = tunjuk dalam Finder · Enter = menu',
  revealDone: 'Laporan ditunjukkan dalam Finder.',
  revealFailed: 'Tidak dapat membuka Finder; laluan ada di atas.',
  schNoAccounts: ({ numbers, app }: { numbers: number; app: string }) =>
    `tiada akaun, ${numbers} ${numbers === 1 ? 'nombor' : 'nombor'} belum disemak. Jalankan: login ${app} --account <name>`,
  schToCheck: ({ numbers, accounts }: { numbers: number; accounts: number }) =>
    `${numbers} ${numbers === 1 ? 'nombor' : 'nombor'} untuk disemak dengan ${accounts} ${accounts === 1 ? 'akaun' : 'akaun'}`,
  schFailedBefore: ({ count }: { count: number }) =>
    `${count} ${count === 1 ? 'nombor' : 'nombor'} gagal dalam larian terdahulu: menyemaknya paling akhir, satu demi satu`,
  schRateLimited: ({ account, time }: { account: string; time: string }) => `${account}: terhad kadar, berehat sehingga ${time}`,
  schBanned: ({ account, reason, app }: { account: string; reason: string; app: string }) =>
    `AMARAN ${account}: akaun dinyahaktifkan (${reason}). Baikinya, kemudian: login ${app} --account ${account}`,
  schBatchError: ({ account, errors, max, reason }: { account: string; errors: number; max: number; reason: string }) =>
    `${account}: ralat (${errors}/${max}): ${reason}`,
  schParked: ({ count, failures }: { count: number; failures: number }) =>
    `${count} ${count === 1 ? 'nombor' : 'nombor'} gagal ${failures} kali dalam larian yang sebaliknya berfungsi; ` +
    'dibiarkan unknown untuk larian ini (tiada akaun diletakkan pada cooldown untuknya)',
  schDropped: ({ account }: { account: string }) => `${account}: digugurkan untuk baki larian ini selepas ralat berulang`,
  schBatchTimeout: ({ account, count }: { account: string; count: number }) =>
    `${account}: satu kumpulan ${count} ${count === 1 ? 'nombor' : 'nombor'} tidak kembali tepat pada masanya; nombornya kekal unknown dan dikira dalam had hari ini`,
  schNoUsable: ({ count }: { count: number }) =>
    `tiada akaun boleh guna lagi (dinyahaktifkan atau gagal), ${count} ${count === 1 ? 'nombor' : 'nombor'} tidak disemak`,
  schAllBlockedNowait: ({ count }: { count: number }) =>
    `semua akaun sedang cooldown atau mencapai had harian, ${count} ${count === 1 ? 'nombor' : 'nombor'} tidak disemak (--no-wait)`,
  schAllResting: ({ time, count }: { time: string; count: number }) =>
    `semua akaun sedang berehat; sambung semula pada ${time} (baki ${count})`,
  schChecked: ({ account, count, left }: { account: string; count: number; left: number }) =>
    `${account}: ${count} disemak, baki ${left}`,
  schCloseError: ({ account, reason }: { account: string; reason: string }) =>
    `${account}: ralat semasa menutup sesi: ${reason}`,
  schStoppedByError: ({ reason }: { reason: string }) => `dihentikan oleh ralat tidak dijangka: ${reason}`,
  runComplete: 'semua muktamad',
  runNotConclusive: 'selesai, TIDAK muktamad',
  runStopDone: 'selesai',
  runStopAborted: 'dihentikan',
  runStopNoAccounts: 'tiada akaun boleh guna',
  runStopBlocked: 'disekat',
  runStopAdapterError: 'adapter tidak dapat dimuatkan',
  runKept: ({ count }: { count: number }) => `, ${count} mengekalkan keputusan lama`,
  runLine: ({ app, needed, attempted, conclusive, inconclusive, kept, remaining, label }: { app: string; needed: number; attempted: number; conclusive: number; inconclusive: number; kept: string; remaining: number; label: string }) =>
    `${app}: perlu ${needed}, dicuba ${attempted}, muktamad ${conclusive}, ` +
    `tidak muktamad ${inconclusive}${kept}, tiada jawapan ${remaining} (${label})`,
  runIncomplete: ({ inconclusive, needed }: { inconclusive: number; needed: number }) =>
    `INCOMPLETE: ${inconclusive} daripada ${needed} ${needed === 1 ? 'semakan' : 'semakan'} tiada jawapan yes/not_found baharu.`,
  runNotFinal:
    'Laporan ini BUKAN muktamad: sel bertanda unknown belum disemak, dan yes/not_found yang lebih lama mungkin usang.',
  runAppLine: ({ app, inconclusive, attempted, conclusive }: { app: string; inconclusive: number; attempted: number; conclusive: number }) =>
    `${app}: ${inconclusive} tidak muktamad (${attempted} dicuba, ${conclusive} muktamad)`,
  runReasonNoAccounts: ({ app }: { app: string }) =>
    `no_accounts: tiada akaun ${app} boleh guna (log masuk, atau baiki yang dinyahaktifkan: login ${app} --account <name>)`,
  runReasonAdapterError: ({ app }: { app: string }) => `adapter_error: adapter ${app} tidak dapat dimuatkan`,
  runReasonAborted: 'aborted: larian dihentikan',
  runReasonCooldown: 'cooldown: setiap akaun berehat selepas had kadar atau ralat',
  runReasonDailyCap: 'daily cap: setiap akaun boleh guna telah mencapai had hariannya',
  runReasonErrors: ({ count }: { count: number }) => `errors: ${count} ${count === 1 ? 'kumpulan' : 'kumpulan'} gagal`,
  runReasonParked: ({ batches, numbers }: { batches: number; numbers: number }) =>
    `parked batches: ${batches} ${batches === 1 ? 'kumpulan' : 'kumpulan'}, ${numbers} ${numbers === 1 ? 'nombor' : 'nombor'}, diketepikan untuk larian ini`,
  runReasonUnknown: ({ count }: { count: number }) =>
    `unknown answers: ${count} ${count === 1 ? 'nombor' : 'nombor'} kembali sebagai unknown`,
  runReasonNotReached: 'not_reached: sesetengah nombor tidak disemak',
  runResumeHint: 'Jalankan arahan yang sama sekali lagi untuk meneruskan (nombor yang selesai tidak diulang).',
  runResumeAt: ({ time }: { time: string }) =>
    `Sambungan semula seterusnya: ${time}. Jalankan arahan yang sama pada masa itu (nombor yang selesai tidak diulang).`,
  themeAuto: 'Automatik (ikut tetingkap)',
  themeDark: 'Gelap',
  themeLight: 'Cerah',
  themeHighContrast: 'Kontras tinggi',

  // v0.4.0: report updates, column choice, history counts, account states.
  homeRestingCount: ({ count }) => `${count} berehat`,
  homeDisabledCount: ({ count }) => `${count} dinyahaktifkan`,
  homeConfigProblem: ({ reason }) => `Fail konfigurasi tidak dapat digunakan, jadi semakan dan log masuk belum boleh dijalankan: ${reason}`,
  previewColumns: ({ list }) => `Lajur: ${list} (taip nombor untuk guna lajur lain)`,
  previewPromptNone: 'Tiada nombor telefon yang boleh digunakan dalam lajur ini. Taip nombor lajur lain, atau b = pilih fail lain: ',
  appsOff: 'dimatikan dalam konfigurasi',
  appsChoosePromptOn: ({ apps }) => `Semak aplikasi yang mana? (Enter = ${apps}, atau nombor dipisahkan koma; b = kembali): `,
  appsChooseNumbers: 'Semak aplikasi yang mana? (nombor dipisahkan koma; b = kembali): ',
  reportPickAnother: 'Tiada apa-apa yang diubah. Pilih nama lain untuk laporan.',
  reportFolderMissing: ({ path }) => `Folder ${path} belum wujud. Cipta folder ini`,
  reportFolderFailed: ({ path }) => `Folder ${path} tidak dapat dicipta. Pilih tempat lain untuk laporan.`,
  reportFolderReadOnly: ({ path }) => `Tidak dapat menulis dalam folder ${path}. Pilih tempat lain untuk laporan.`,
  reportIsInput: 'Laporan tidak boleh menggantikan senarai nombor itu sendiri. Pilih nama lain.',
  reportInDataFolder: 'Laporan tidak boleh disimpan dalam folder data program ini. Pilih tempat lain.',
  reportPathUnusable: ({ path }) => `Ini tidak boleh digunakan sebagai fail laporan: ${path}`,
  historyReportChanged: 'Fail laporan telah berubah sejak semakan ini. Jadual di atas ialah hasil semakan itu sendiri.',
  historyFromFile: 'Semakan ini direkodkan oleh versi lama, jadi jadual menunjukkan kandungan fail laporan sekarang.',
  cliAccountNoSession: 'tiada sesi: log masuk semula',
  cliKeptApps: ({ apps }) => `Tidak disemak kali ini, tetapi jawapan yang disimpan kekal dalam laporan: ${apps}`,
  cliReportMoved: ({ path, moved }) => `${path} berubah semasa semakan berjalan, jadi ia dibiarkan. Laporan berada di ${moved}`,
  cliReportNotWritten: ({ reason }) =>
    `Laporan tidak dapat ditulis: ${reason}. Jawapan telah disimpan: jalankan semakan yang sama sekali lagi, atau bina semula laporan.`,
  finalResumeAt: ({ time }) => `Lebih banyak nombor boleh disemak mulai ${time}.`,
  resetRestingWhy: ({ app, account, time, left }) =>
    `Akaun ${app} "${account}" sedang berehat sehingga ${time} (baki ${left}): aplikasi memintanya perlahan, atau semakan terakhir gagal. Menamatkan rehat lebih awal boleh menyebabkan akaun disekat.`,
  resetDisabledWhy: ({ app, account, reason }) =>
    `Akaun ${app} "${account}" dinyahaktifkan: ${reason}. Memadam tanda ini tidak membuka sekatan akaun: semak aplikasi pada telefon, kemudian log masuk semula.`,
  resetLoginInstead: 'Log masuk semula sekarang?',
  resetConfirm: 'Tetap guna akaun ini semula sekarang?',
  previewOtherPhones: ({ list }) =>
    `Fail ini mempunyai lajur telefon lain: ${list}. Pastikan ini lajur orang yang telah bersetuju; taip nombor untuk menukar.`,
  cliOtherPhones: ({ list }) =>
    `fail ini mempunyai lajur telefon lain: ${list}; pastikan lajurnya betul, atau tukar dengan --column <nombor>`,
  reportDiffers: ({ path }) =>
    `Fail ${path} ialah laporan dengan nombor lain, atau dibuat daripada fail atau lajur telefon lain. Timpa`,
  csvSomeoneElse: ({ name }) =>
    `Lajur "${name}" kelihatan seperti nombor orang lain, bukan pelanggan. Teruskan hanya jika mereka bersetuju untuk disemak.`,
  previewUndecided: ({ list }) =>
    `Tidak jelas lajur mana mengandungi nombor orang yang hendak disemak: ${list}. Satu lajur bertajuk nombor orang lain, lajur yang lain juga mengandungi nombor telefon.`,
  previewPromptPick: 'Taip nombor lajur yang hendak disemak, atau b = pilih fail lain: ',

  // #region home

  // #endregion home

  // #region plan

  planNothingAsked: 'Tiada nombor disemak. Jika dijalankan, inilah yang akan dilakukan:',
  planRows: ({ rows, check, duplicate, invalid, noConsent }: { rows: number; check: number; duplicate: number; invalid: number; noConsent: number }) =>
    `${rows} baris: ${check} nombor akan disemak, ${duplicate} berulang, ${invalid} tidak sah, ${noConsent} tanpa persetujuan`,
  planColAsk: 'disemak',
  planColReused: 'tersimpan',
  planColSkipped: 'tidak ditanya',
  planColRoom: 'baki hari ini',
  planColFinish: 'paling awal siap',
  planColDays: 'hari',
  planNoAccount: 'tiada akaun',
  planNothingToAsk: 'tiada',
  planNote:
    '"tersimpan": jawapan yang masih baharu dan digunakan semula. "tidak ditanya": nombor yang tidak disemak pada aplikasi ini. "paling awal siap": jika program menunggu melepasi waktu rehat dan had harian tanpa masalah. "hari": jika berhenti pada had harian dan disambung setiap hari.',

  // #endregion plan

  // #region excel

  excelLegacy:
    'Ini fail Excel lama (.xls), atau fail Excel yang dilindungi kata laluan. Buka dalam Excel, buang kata laluannya jika ada, simpan sebagai "Excel Workbook (.xlsx)", kemudian gunakan fail itu.',
  excelNotWorkbook: 'Fail ini bukan buku kerja Excel yang boleh dibaca. Buka dalam Excel, simpan sebagai "Excel Workbook (.xlsx)", kemudian gunakan fail itu.',
  excelDamaged: 'Fail Excel ini rosak atau tidak lengkap. Buka dalam Excel, simpan dengan nama baharu sebagai "Excel Workbook (.xlsx)", kemudian gunakan fail baharu itu.',
  excelTooBig: ({ size, limit }) =>
    `Fail Excel ini terlalu besar: ${size} MB selepas dinyahmampat, hadnya ${limit} MB. Salin hanya helaian yang ada nombor telefon ke fail baharu, atau simpan sebagai "CSV UTF-8".`,
  excelTooSpread: 'Helaian ini mempunyai isi dalam sel yang jauh di kanan atau di bawah senarai, jadi terlalu besar untuk dibaca. Salin hanya senarainya ke fail baharu.',
  excelSheetEmpty: ({ sheet }) => `Helaian "${sheet}" kosong.`,
  excelSheetMissing: ({ sheet, list }) => `Tiada helaian "${sheet}" dalam fail ini. Helaian yang ada: ${list}`,
  excelSeveralSheets: ({ list }) => `Beberapa helaian dalam fail ini mempunyai nombor telefon: ${list}. Pilih satu dengan --sheet <nama atau nombor>.`,
  excelHiddenSheets: ({ list }) =>
    `Hanya helaian tersembunyi dalam fail ini mempunyai nombor telefon: ${list}. Jika itulah senarainya, pilih dengan --sheet <nama atau nombor>.`,
  excelTooManyRows: ({ rows, columns, maxRows, maxColumns }) =>
    `Keputusan akan mempunyai ${rows} baris dan ${columns} lajur, sedangkan satu helaian Excel memuatkan paling banyak ${maxRows} baris dan ${maxColumns} lajur. Simpan keputusan sebagai .csv.`,
  excelFileSheet: ({ file, sheet }) => `${file}, helaian "${sheet}"`,
  excelCutCells: ({ count }) => `${count} sel mempunyai teks melebihi had Excel (32,767 aksara) dan dipendekkan dalam fail keputusan; fail anda sendiri tidak berubah.`,
  excelOpenBefore: ({ path }) => `${path} sedang dibuka dalam program lain. Tutupnya sebelum semakan tamat; jika tidak, keputusan disimpan di sebelahnya dengan nama lain.`,
  excelOpenMoved: ({ path, moved }) => `${path} sedang dibuka dalam program lain, jadi ia dibiarkan. Keputusan berada di ${moved}`,
  excelCompanionFailed: ({ path, reason }) => `Fail CSV tambahan ${path} tidak dapat ditulis (${reason}). Keputusan Excel sudah lengkap.`,
  jobGone: 'Semakan ini tiada lagi dalam sejarah, jadi tidak boleh disambung. Mulakan semakan baharu dengan fail yang sama: jawapan yang disimpan digunakan semula.',
  jobContinued: ({ time }) => `Menyambung semakan yang bermula pada ${time}: jawapannya disimpan sehingga seluruh senarai selesai.`,
  jobColumnMoved: ({ title }) =>
    `Lajur "${title}" tidak lagi berada di tempat yang sama seperti semasa semakan ini bermula. Mulakan semakan baharu dan pilih lajurnya semula; jawapan yang disimpan digunakan semula.`,

  xlsxNumber: 'Nombor piawai',
  xlsxConsent: 'Persetujuan',
  xlsxCheckedAt: 'Disemak pada',
  xlsxYes: 'Ada',
  xlsxNotFound: 'Tidak dijumpai',
  xlsxUnknown: 'Belum jelas',
  xlsxNotApplicable: 'Tidak berkenaan',
  xlsxInvalid: 'Nombor salah',
  xlsxPhone: 'No. telefon',
  xlsxColumn: ({ n }) => `Lajur ${n}`,
  xlsxSheetAll: 'Semua',
  xlsxSheetApp: ({ app }) => `Ada ${app}`,
  xlsxSheetSummary: 'Ringkasan',
  xlsxFile: 'Nama fail',
  xlsxSourceSheet: 'Nama helaian',
  xlsxWrittenAt: 'Keputusan ditulis pada',
  xlsxRowsTotal: 'Baris dalam senarai',
  xlsxRowsCheck: 'Nombor berbeza yang disemak',
  xlsxRowsDuplicate: 'Baris dengan nombor berulang',
  xlsxRowsInvalid: 'Baris dengan nombor salah',
  xlsxRowsNoConsent: 'Baris tanpa persetujuan (tidak disemak)',
  xlsxApp: 'Aplikasi',
  xlsxOldAnswers: 'Antaranya jawapan lama',
  xlsxNoteNotFound: '"Tidak dijumpai" bukan bukti bahawa orang itu tiada akaun: nombornya mungkin disembunyikan daripada carian.',
  xlsxNoteUnknown: '"Belum jelas" bermaksud belum ada jawapan: semak senarai yang sama sekali lagi untuk bertanya.',
  xlsxNoteOld: 'Jawapan lama datang daripada semakan terdahulu dan mungkin sudah berubah.',

  resultSuffix: 'keputusan',
  // #endregion excel

  // #region consent

  consentSameColumn: 'Lajur telefon dan lajur persetujuan ialah lajur yang sama. Pilih lajur yang menyatakan siapa yang bersetuju.',
  consentColumnMissing: ({ name, list }) => `Lajur persetujuan "${name}" tidak dijumpai. Lajur yang ada: ${list}`,
  consentYesIsNo: ({ value }) => `"${value}" bermaksud tidak, jadi tidak boleh dikira sebagai ya.`,
  consentRead: ({ column, yes, no, empty, unclear }) =>
    `Lajur persetujuan "${column}": ${yes} ya, ${no} tidak, ${empty} kosong, ${unclear} tidak jelas. Hanya nombor dengan ya yang jelas dicari.`,
  consentUnclear: ({ list }) => `Jawapan tidak jelas, tidak dicari: ${list}. Jika maksudnya ya, namakan dengan --consent-yes <nilai>.`,
  consentConflicts: ({ count }) => `${count} nombor mempunyai ya pada satu baris dan tidak pada baris lain, jadi tidak dicari.`,
  consentStored: ({ count }) => `${count} orang tanpa persetujuan masih mempunyai jawapan tersimpan daripada semakan terdahulu. Jawapan itu tidak ditunjukkan dalam keputusan ini, dan tidak dipadam.`,
  consentNobody: 'Tiada nombor sah dengan ya yang jelas dalam lajur persetujuan, jadi tiada apa yang dicari.',
  consentGiven: 'Bersetuju',
  consentNotGiven: 'Belum bersetuju',
  consentConflict: 'Jawapan bercanggah',

  // #endregion consent

  // #region closing

  // #endregion closing

  // #region accounts
  acctRemoveAsk: ({ app, account }) =>
    `Buang akaun ${app} "${account}" daripada komputer ini? Untuk menggunakannya semula, anda perlu log masuk semula.`,
  acctRemoveNone: ({ app, account }) => `Tiada akaun ${app} "${account}" pada komputer ini.`,
  acctRemoveBusy: ({ app, account }) =>
    `Fail akaun ${app} "${account}" sedang digunakan, jadi tiada apa-apa dibuang. Tutup tetingkap lain program ini dan cuba lagi.`,
  acctRemoved: ({ app, account }) => `Akaun ${app} "${account}" telah dibuang daripada komputer ini.`,
  acctRemoveLater: 'Sebahagian failnya belum dapat dipadam. Fail itu tidak digunakan lagi dan akan dipadam apabila program digunakan lagi.',
  acctRemoveUsage: ({ count }) =>
    `Nombor yang disemaknya hari ini (${count}) masih dikira jika anda log masuk semula dengan nama yang sama.`,
  acctRemoveUnlink: ({ app }) =>
    `${app} sendiri masih menyenaraikan komputer ini. Buka ${app} pada telefon, cari senarai peranti terpaut atau sesi aktif, dan buang komputer ini di situ.`,
  acctLoginResting: ({ time }) =>
    `Akaun ini masih perlu berehat hingga ${time}: log masuk semula tidak mengubah hakikat bahawa aplikasi memintanya perlahan, atau semakan terakhirnya gagal.`,
  // #endregion accounts

  // #region settings
  settingsCapInvalid: 'Had harian mestilah nombor bulat, sekurang-kurangnya 1.',
  settingsApps: 'Aplikasi dan had harian',
  settingsAppsNone: 'tiada aplikasi dihidupkan',
  settingsAppsChoose: 'Aplikasi yang digunakan semasa semakan, dan bilangan orang yang boleh dicari setiap akaun dalam sehari.',
  settingsThemeNext: ({ mode }) => `Pilih baris ini untuk menukarnya kepada: ${mode}`,
  settingsSessionOnly: 'Ditukar sehingga program ditutup. Salinan program ini tiada tempat untuk menyimpan pilihan.',
  settingsRecentsStart: 'Pilih baris ini untuk mengingat fail yang anda gunakan mulai sekarang.',
  settingsRecentsStarted: 'Fail yang anda gunakan mulai sekarang akan diingat.',
  settingsAppsIntro: 'Had ialah bilangan orang yang boleh dicari setiap akaun dalam sehari. Perubahan berkuat kuasa mulai semakan seterusnya.',
  settingsLimitRisk: 'Semakin tinggi had, semakin mungkin aplikasi mengehadkan atau menyekat akaun anda.',
  settingsColUse: 'guna',
  settingsColLimit: 'had harian',
  settingsColStandard: 'disyorkan',
  settingsColAccounts: 'akaun',
  settingsUseOn: 'hidup',
  settingsUseOff: 'mati',
  settingsToggle: 'hidup/mati',
  settingsEditLimit: 'tukar had',
  settingsLimitAbove: ({ app, standard }) => `Melebihi ${standard} sehari yang disyorkan: ${app} mungkin mengehadkan atau menyekat akaun.`,
  settingsNoAccount: ({ app }) => `Belum ada akaun ${app} yang log masuk, jadi aplikasi ini belum boleh digunakan.`,
  settingsLimitField: ({ app, standard }) => `Had harian setiap akaun ${app}, disyorkan ${standard}`,
  settingsLimitRaise: ({ app, limit, standard }) => `${limit} sehari melebihi yang disyorkan (${standard}). ${app} mungkin mengehadkan akaun atau menyekatnya selama-lamanya.`,
  settingsLimitRaiseAsk: 'Tetap gunakan had yang lebih tinggi ini?',
  settingsNowOn: ({ app }) => `Disimpan: ${app} dihidupkan.`,
  settingsNowOff: ({ app }) => `Disimpan: ${app} dimatikan.`,
  settingsNowLimit: ({ app, limit }) => `Disimpan: setiap akaun ${app} mencari paling banyak ${limit} orang sehari.`,
  // #endregion settings

  // #region privacy
  privNumberPrompt: 'Nombor telefon orang yang datanya hendak dipadam: ',
  numberInvalid: 'Ini bukan nombor telefon yang sah. Semak digitnya; nombor luar negara memerlukan "+" dan kod negaranya.',
  numberNoTerminal: 'Soalan tentang nombor tidak akan kelihatan kerana output tidak dipaparkan pada skrin. Hantar nombor melalui pipe.',
  privNeedYes: 'Tiada apa-apa diubah: tiada sesiapa untuk ditanya pengesahan. Tambah --yes untuk mengesahkan.',
  privCancelled: 'Tiada apa-apa diubah.',
  privFound: ({ number }) => `Yang disimpan pada komputer ini tentang ${number}:`,
  privNothingFound: ({ number }) =>
    `Tiada jawapan, log atau sejarah tentang ${number} ditemui. Pemadaman juga membersihkan ruang kosong dalam fail pangkalan data.`,
  privEraseAsk: ({ number }) => `Padam ${number} secara kekal?`,
  privRemoved: 'Dipadam:',
  privPeople: ({ count }) => `bilangan orang: ${count}`,
  privAnswers: ({ count }) => `jawapan disimpan: ${count}`,
  privAttempts: ({ count }) => `nota carian tanpa jawapan: ${count}`,
  privBackups: ({ count }) => `salinan pangkalan data daripada naik taraf: ${count} (hanya perlu untuk kembali ke versi lama)`,
  privLogs: ({ count }) => `log dan fail sementara: ${count}`,
  privRuns: ({ count }) => `entri sejarah: ${count}`,
  privRecentFiles: ({ count }) => `entri senarai fail terkini: ${count}`,
  privDatabaseProblem: ({ reason }) =>
    `Jawapan telah dipadam, tetapi fail pangkalan data belum dapat dibersihkan (${reason}), jadi salinannya mungkin masih ada di dalamnya. Tutup tetingkap lain program ini, kemudian jalankan arahan yang sama sekali lagi.`,
  privErased: ({ number }) => `${number} telah dipadam: folder data telah diperiksa dan nombor itu tiada lagi di dalamnya.`,
  privNotErased: ({ number }) => `${number} BELUM dipadam sepenuhnya. Dalam folder data ia masih ada di:`,
  privLeftInLogin: ({ app, account }) =>
    `data log masuk akaun ${app} "${account}", tempat aplikasi menyimpan kenalannya sendiri; membuang akaun itu akan memadamnya`,
  privOwnFiles: 'Fail anda sendiri tidak pernah diubah. Buang sendiri orang ini daripada fail berikut:',
  privFileContains: ({ path }) => `${path} (mengandungi nombor ini)`,
  privFileUnsearched: ({ path }) => `${path} (tidak dapat diperiksa: buka dan lihat sendiri)`,
  privFilesClean: ({ count }) => `Senarai dan laporan lain yang diketahui program, tanpa nombor ini: ${count}.`,
  privElsewhere: 'Tidak dipadam: salinan di tempat lain (sandaran, folder awan, e-mel) dan apa yang telah diterima oleh aplikasi mesej semasa nombor ini dicari.',
  privLookedUpAgain: 'Jika nombor ini masih ada dalam senarai seterusnya, ia akan disemak lagi.',
  privNothingOlder: ({ days }) => `Tiada data yang lebih lama daripada ${days} hari.`,
  privFoundOlder: ({ days }) => `Lebih lama daripada ${days} hari, berserta salinan daripada naik taraf:`,
  privPurgeAsk: 'Padam semua ini secara kekal?',
  privNotDeleted: ({ path }) => `Tidak dapat dipadam, padam sendiri: ${path}`,
  privForgottenFiles: 'Senarai dan laporan semakan tersebut ialah fail anda sendiri, jadi ia masih ada:',
  privTitle: 'Data peribadi',
  privKeeps: ({ path }) =>
    `Yang disimpan program pada komputer ini: nombor dengan jawapannya, log dan sejarah, fail terkini, dan log masuk akaun anda. Folder: ${path}`,
  privEraseOne: 'Padam data seorang',
  privEraseOneWhy: 'Apabila seseorang meminta anda memadam data tentang dirinya.',
  privTidy: 'Bersihkan jawapan lama',
  privTidyWhy: 'Memadam jawapan, log dan sejarah yang lebih lama daripada bilangan hari pilihan anda.',
  privNumberField: 'Nombor telefon orang yang datanya hendak dipadam, contohnya +84901234567',
  privNothingHere: ({ number }) =>
    `Tiada jawapan, log atau sejarah tentang ${number} ditemui. Jika diteruskan, seluruh folder data diperiksa untuk memastikannya.`,
  privCheckedOn: ({ apps }) => `jawapan daripada: ${apps}`,
  privForGood: 'Semua ini dipadam secara kekal dan tidak boleh dikembalikan.',
  privOwnFilesLater: 'Senarai dan hasil anda sendiri tidak diubah. Selepas itu anda melihat fail mana yang masih mengandungi nombor ini.',
  privWorking: 'Ini mungkin mengambil masa. Jangan tutup tetingkap ini.',
  privStep: ({ n, m, what }) => `Langkah ${n} daripada ${m}: ${what}`,
  privStepAnswers: 'memadam jawapan yang disimpan',
  privStepDatabase: 'membersihkan fail data supaya tiada salinan tertinggal',
  privStepBackups: 'memadam salinan daripada naik taraf',
  privStepLogs: 'memadam log',
  privStepHistory: 'membersihkan sejarah dan fail terkini',
  privStepSearch: 'memeriksa folder data sekali lagi',
  privErasedTitle: ({ number }) => `${number} telah dipadam`,
  privNotErasedTitle: ({ number }) => `${number} belum dipadam sepenuhnya`,
  privErasedProof: 'Folder data telah diperiksa dan nombor itu tiada lagi di dalamnya.',
  privStillIn: 'Dalam folder data nombor ini masih ada di:',
  privLeftFilesHow: 'Tutup tetingkap lain program ini, kemudian cuba lagi. Jika masih ada, minta bantuan orang yang menjaga komputer ini.',
  privDatabaseLeft: ({ reason }) =>
    `Jawapan telah dipadam, tetapi fail data belum dapat dibersihkan, jadi salinannya mungkin masih ada di dalamnya. Tutup tetingkap lain program ini, kemudian cuba lagi. (Butiran: ${reason})`,
  privTryAgain: 'Cuba lagi',
  privOpenAccounts: 'Buka bahagian akaun untuk membuang akaun',
  privDone: 'Siap',
  privAgeWhat: 'Memadam yang lebih lama daripada bilangan hari pilihan anda: jawapan, log dan sejarah. Salinan daripada naik taraf sentiasa dipadam sekali.',
  privAgeAgain: 'Orang yang masih ada dalam senarai seterusnya akan dicari lagi, dan itu dikira dalam had harian.',
  privAgeOption: ({ days }) => `Lebih lama daripada ${days} hari`,
  privAgeOther: 'Bilangan hari lain',
  privAgeField: 'Lebih lama daripada berapa hari',
  privAgeInvalid: 'Taip bilangan hari sebagai nombor bulat, sekurang-kurangnya 1.',
  privFilesStay: 'Senarai dan hasil anda sendiri tidak diubah.',
  privTidiedTitle: 'Jawapan lama telah dibersihkan',
  privNotTidiedTitle: 'Belum semuanya dapat dibersihkan',
  privBusyTitle: 'Tetingkap lain sedang bekerja',
  privFailedTitle: 'Belum berjaya',
  privAgainIsSafe: 'Selamat untuk dicuba lagi: yang sudah dipadam tetap terpadam.',
  // #endregion privacy

  // #region trial
  trialColPhone: 'Nombor telefon',
  trialColAsked: 'ditanya',
  trialColJudged: 'dijawab',
  trialColAgree: 'betul',
  trialColWrongYes: 'salah: ada',
  trialColWrongNotFound: 'salah: tiada',
  trialColUnknown: 'tiada jawapan',
  trialPlace: ({ row, app }) => `baris ${row} (${app})`,
  trialNoColumns: ({ apps }) =>
    `Fail ini tiada lajur bernama aplikasi (${apps}). Tambah satu lajur bagi setiap aplikasi yang hendak dicuba, atau mulakan dengan fail kosong yang dibuat dengan --template.`,
  trialUnclear: ({ places }) => `Belum ada yang disemak. Sel berikut bukan ya, tidak atau kosong: ${places}.`,
  trialConflict: ({ places }) => `Belum ada yang disemak. Baris berikut mengulang nombor dengan jawapan berbeza: ${places}.`,
  trialNeedsFile: 'Nyatakan fail yang mengandungi nombor dan jawapan yang anda tahu. Untuk membuat fail kosong dahulu, guna --template dengan nama fail.',
  trialNothingToJudge: 'Fail ini tiada jawapan bagi aplikasi yang dihidupkan. Tulis yes atau no di bawah aplikasi, atau pilih aplikasi dengan --apps.',
  trialInvalidRows: ({ rows }) => `Diketepikan kerana nombor telefon tidak sah: baris ${rows}`,
  trialTemplateWritten: ({ path }) => `Fail percubaan kosong ditulis ke ${path}`,
  trialTemplateHow: 'Tulis seorang bagi setiap baris. Di bawah setiap aplikasi tulis yes atau no; biarkan sel kosong jika tidak tahu. Gunakan orang yang telah bersetuju.',
  trialTemplateExists: ({ path }) => `${path} sudah wujud dan tidak diubah. Pilih nama lain untuk fail percubaan kosong.`,
  trialTemplateEnding: ({ endings }) => `Nama fail percubaan kosong mesti berakhir dengan ${endings}`,
  trialVerdictWrong: ({ app, wrong, judged }) =>
    `${app}: ${wrong} daripada ${judged} jawapan salah. Cari puncanya sebelum menggunakan hasil aplikasi ini.`,
  trialVerdictRight: ({ app, judged }) =>
    `${app}: semua ${judged} jawapan betul. Itu menunjukkan aplikasi ini berfungsi di sini, bukan bahawa ia tidak pernah salah.`,
  trialVerdictTooFew: ({ app, judged, least, each }) =>
    `${app}: setakat ini tiada yang salah, tetapi ${judged} jawapan terlalu sedikit untuk menilai. Gunakan sekurang-kurangnya ${least} orang, dengan ${each} atau lebih yang ada aplikasi ini dan ${each} atau lebih yang tiada.`,
  trialVerdictNoAnswer: ({ app }) => `${app}: tiada jawapan langsung, jadi belum ada apa-apa untuk dinilai.`,
  trialRowsWrongNotFound: ({ rows }) => `ada aplikasi, tetapi tidak ditemui: baris ${rows}`,
  trialRowsWrongYes: ({ rows }) => `tiada aplikasi, tetapi dilaporkan ada: baris ${rows}`,
  trialRowsUnknown: ({ rows }) => `tiada jawapan: baris ${rows}`,
  trialRowsOutOfScope: ({ rows }) => `tidak ditanya, kerana aplikasi ini tidak disemak bagi nombor negara itu: baris ${rows}`,
  trialSaved: ({ count }) => `Jawapan yang sudah disimpan dan tidak ditanya lagi: ${count}. Tambah --ask-again untuk bertanya sekarang.`,
  trialAppsOff: ({ apps }) =>
    `Dimatikan, jadi jawapannya tidak digunakan: ${apps}. Nyatakan dengan --apps untuk mencubanya.`,
  // #endregion trial

  // #region single check
  oneNumberPrompt: 'Nombor telefon untuk disemak: ',
  oneConsentAsk: 'Adakah orang ini bersetuju anda mencari aplikasi yang digunakannya?',
  oneNeedConsent: 'Belum ada yang disemak. Tambah --consent untuk mengesahkan orang ini bersetuju disemak.',
  oneNotAsked: 'Belum ada yang disemak.',
  oneAsking: ({ number, apps }) =>
    `Menyemak ${number} pada ${apps}. Ini mungkin mengambil beberapa minit: setiap akaun berhenti seketika antara dua semakan.`,
  oneYes: 'ya, ada akaun',
  oneNotFound: 'tidak ditemui (mungkin juga nombornya disembunyikan)',
  oneSaved: ({ time }) => `jawapan disimpan pada ${time}`,
  oneOutOfScope: 'tidak ditanya: aplikasi ini tidak disemak bagi nombor negara ini',
  oneNoAccount: 'tiada jawapan: tiada akaun boleh digunakan, log masuk dahulu',
  oneResting: ({ time }) => `tiada jawapan: akaun berehat hingga ${time}`,
  oneDailyCap: ({ time }) => `tiada jawapan: had hari ini telah habis, boleh lagi mulai ${time}`,
  oneStopped: 'tiada jawapan: dihentikan sebelum jawapan diterima',
  oneFailed: 'tiada jawapan: aplikasi tidak memberitahu, atau semakan gagal',
  oneOlderYes: ({ time }) => `jawapan lama pada ${time}: ya`,
  oneOlderNotFound: ({ time }) => `jawapan lama pada ${time}: tidak ditemui`,
  lookupStopping: 'Menghentikan: menunggu semakan yang telah dihantar (Ctrl-C sekali lagi untuk terus keluar)...',
  // #endregion single check

  // #region errors
  lockBusy: ({ pid, path }) =>
    `Tetingkap lain sedang menyemak atau log masuk. Tunggu sehingga selesai atau hentikan di sana, kemudian cuba lagi. Jika pasti tiada apa-apa sedang berjalan, contohnya selepas bekalan elektrik terputus, padam fail ${path} (proses ${pid}).`,

  // #endregion errors
} satisfies Catalog;
