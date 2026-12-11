# Product Requirements Document (PRD) v3: Personal Finance Tracker (Android App + Web + Auto-Notif + Multi-AI)

## 1. Ringkasan Proyek & Arsitektur Teknis
Aplikasi manajemen keuangan pribadi berbasis **Next.js Fullstack** yang dibungkus menjadi **aplikasi Android native (`.apk`) menggunakan Capacitor**, sehingga dapat diakses melalui aplikasi di smartphone Android maupun browser desktop secara sinkron.

- **Database & Hosting Hybrid:** Menggunakan **Prisma ORM** dengan **MySQL** untuk pengembangan lokal di **MySQL Laragon** (PC), dan menggunakan database cloud gratis (TiDB Cloud / Aiven MySQL) serta **Vercel** (HTTPS) untuk produksi 24/7.
- **Arsitektur Hybrid App (Capacitor):** Aplikasi Android memuat antarmuka web produksi dari URL HTTPS Vercel melalui `server.url` Capacitor (sehingga pembaruan UI web otomatis tampil di aplikasi HP tanpa build ulang APK) dan berkomunikasi dengan modul native Android melalui Capacitor Bridge.
- **Aturan Zona Waktu Global (`Asia/Jakarta` / WIB):** Seluruh kalkulasi batas hari, awal/akhir bulan (Dashboard, Budgeting, Laporan), dan transaksi berulang wajib dikonversi ke zona waktu `Asia/Jakarta` (`UTC+7`) melalui helper terpusat (`src/lib/date.ts`).
- **Strategi Eksekusi Bertahap:** Dibangun dalam 4 fase berurutan. Fitur AI ditempatkan pada **Phase 4 (terakhir)** dan dilarang dikerjakan sebelum Phase 1–3 selesai dan teruji.

## 2. Tech Stack
- **Web Framework:** Next.js 14+ (App Router), TypeScript
- **Mobile Native Wrapper:** Capacitor (Android Platform, Kotlin/Java Native Plugin)
- **Styling, Ikon & Grafik:** Tailwind CSS, Lucide React, Recharts
- **Database & ORM:** MySQL (Laragon lokal / Cloud MySQL produksi) + Prisma ORM
- **Autentikasi:** Single-User PIN/Password berbasis HTTP-only Cookie (`APP_ACCESS_PIN` di `.env`)
- **OCR Nota (Phase 2):** Client-side `tesseract.js` (dijalankan langsung di WebView/browser HP) + Regex Parser
- **Penangkap Notifikasi HP (Phase 3):** Android Native `NotificationListenerService` (Kotlin) di dalam proyek Capacitor
- **AI Router & Fallback (Phase 4):** Multi-provider REST client (Gemini API, Groq API, OpenRouter)

---

## 3. Spesifikasi Fitur Lengkap (12 Modul)

### Modul 1: Autentikasi & Keamanan Akses
- **Login PIN:** Pengguna memasukkan PIN/Password yang dicocokkan dengan `APP_ACCESS_PIN` di `.env`. Jika valid, server menyimpan sesi HTTP-only cookie berlaku 30 hari (persisten di dalam aplikasi Android maupun browser).
- **Proteksi Rute:** Middleware melindungi seluruh halaman dan endpoint API (kecuali `/login` dan `/api/webhook/notif`).
- **Keamanan Endpoint Notifikasi:** Endpoint `/api/webhook/notif` wajib memvalidasi header `Authorization: Bearer <WEBHOOK_SECRET>`.

### Modul 2: Manajemen Multi-Dompet & Soft-Archive
- **Jenis Dompet:** Mendukung `cash` (Tunai), `bank` (Rekening Bank), `ewallet` (GoPay, OVO, DANA, ShopeePay), dan `credit` (Kartu Kredit / PayLater).
- **Opsi Hitung ke Total Saldo (`includeInTotal`):** Mengecualikan dompet tertentu (misalnya limit PayLater atau tabungan terkunci) dari perhitungan saldo siap pakai di Dashboard.
- **Soft-Archive (`isArchived`):** Dompet dan kategori lama tidak dihapus permanen jika sudah memiliki transaksi, melainkan diarsipkan agar riwayat masa lalu tetap utuh.
- **Penyesuaian Saldo (Reconcile):** Menyamakan saldo aplikasi dengan saldo fisik/mutasi bank yang otomatis mencatat transaksi penyesuaian selisih.
- **Kata Kunci Notifikasi (`notifKeywords`):** Daftar kata kunci per dompet (misal `["BCA", "m-BCA"]`) untuk pencocokan otomatis di Phase 3.

### Modul 3: Pencatatan Transaksi Lengkap & Split Item
- **Tiga Jenis Transaksi:**
  1. **Pemasukan (`income`):** Menambah saldo dompet tujuan.
  2. **Pengeluaran (`expense`):** Mengurangi saldo dompet asal.
  3. **Transfer Antar-Dompet (`transfer`):** Mengurangi saldo dompet asal sebesar `(amount + adminFee)` dan menambah saldo dompet tujuan sebesar `amount`.
- **Mutasi Saldo Atomik:** Setiap aksi **Tambah**, **Edit**, atau **Hapus** transaksi menghitung ulang selisih nominal dan memperbarui saldo `Wallet` terkait di dalam `prisma.$transaction`.
- **Dukungan Multi-Item / Split Kategori (`itemsJson`):** Satu transaksi dapat menyimpan rincian item atau dipecah ke lebih dari satu kategori.
- **Pencarian & Filter:** Filter riwayat berdasarkan rentang tanggal/bulan (WIB), dompet, kategori, jenis transaksi, serta sumber input (`manual`, `receipt_scan`, `notification`, `recurring`).

### Modul 4: Anggaran Bulanan (Budgeting)
- **Batas Pengeluaran per Kategori:** Menetapkan batas bulanan (`monthlyBudget`) pada kategori pengeluaran tertentu.
- **Indikator Visual Real-Time (WIB):**
  - **Hijau (Aman):** Pemakaian di bawah 80%.
  - **Kuning (Waspada):** Pemakaian 80% hingga 99%.
  - **Merah (Melebihi Batas):** Pemakaian 100% atau lebih, disertai nominal kelebihan pengeluaran.

### Modul 5: Catatan Hutang & Piutang + Riwayat Cicilan
- **Dua Jenis Catatan:** `payable` (Hutang pengguna) dan `receivable` (Piutang / orang lain pinjam ke pengguna).
- **Riwayat Cicilan (`DebtPayment`):** Setiap pembayaran cicilan atau pelunasan dicatat ke tabel `DebtPayment` dan otomatis memperbarui `paidAmount` serta status (`unpaid` -> `partial` -> `paid`).
- **Sinkronisasi Saldo Dompet:** Saat mencatat cicilan/pelunasan, pengguna dapat memilih dompet sehingga otomatis tercatat sebagai transaksi keluar atau masuk.

### Modul 6: Transaksi Berulang & Tagihan Rutin (Recurring)
- **Jadwal Rutin:** Mendukung frekuensi `daily`, `weekly`, `monthly`, dan `yearly`.
- **Anti-Duplikasi Eksekusi:** Menggunakan `lastProcessedKey` di dalam transaksi database atomik agar tidak membuat transaksi ganda meskipun dibuka bersamaan di aplikasi HP dan desktop.

### Modul 7: Target Tabungan & Alokasi Saldo (Savings Goals)
- **Target Dana & Tenggat Waktu:** Membuat target tabungan dengan progres nominal terkumpul dan estimasi setoran bulanan.
- **Tautan Dompet (`walletId` opsional):** Menautkan target tabungan ke dompet penyimpanan tertentu sehingga Dashboard dapat memisahkan **Total Saldo**, **Saldo Dialokasikan ke Target**, dan **Saldo Bebas Pakai**.

### Modul 8: Dashboard & Laporan Analitik Visual
- **Dashboard Utama (`/`):** Kartu Total Saldo, Saldo Bebas Pakai, Pemasukan Bulan Ini, Pengeluaran Bulan Ini, daftar dompet, serta 5 transaksi terbaru.
- **Halaman Laporan (`/reports`):** Donut Chart pengeluaran per kategori, Bar Chart perbandingan Pemasukan vs. Pengeluaran 6 bulan terakhir, dan selisih persentase pengeluaran dibanding bulan lalu.

### Modul 9: Backup, Restore & Export Data
- **Export CSV:** Mengunduh daftar transaksi terfilter untuk dibuka di Excel/Google Sheets.
- **Full JSON Backup & Restore (`/settings/backup`):** Mengunduh dan memulihkan seluruh data database (`wallets`, `categories`, `transactions`, `debts`, `debtPayments`, `recurring`, `goals`) dalam satu file `.json` tanpa merusak relasi ID.

### Modul 10: Scan Nota Pembayaran — Client-Side OCR (Phase 2)
- **Input Kamera & Kompresi (`/scan`):** Mengambil foto langsung dari kamera belakang HP atau galeri, disertai kompresi resolusi dan peningkatan kontras lewat HTML5 Canvas sebelum OCR berjalan.
- **Client-Side Tesseract.js:** Ekstraksi teks bahasa Indonesia & Inggris (`ind+eng`) dilakukan di sisi klien agar ringan dan tidak membebani memori server.
- **Parser Struk Indonesia:** Mendeteksi nominal total pembayaran (`TOTAL`, `GRAND TOTAL`, `TOTAL BAYAR`, `QRIS`), tanggal struk, daftar item, dan nama merchant ke dalam form konfirmasi siap edit (`source: "receipt_scan"`).

### Modul 11: Native Android Notification Listener & Webhook Tester (Phase 3)
- **Native Service di dalam Aplikasi Android (`FinanceNotificationService.kt`):**
  - Menggunakan Android `NotificationListenerService` yang berjalan di latar belakang tanpa memerlukan aplikasi pihak ketiga.
  - Menyimpan konfigurasi `API_ENDPOINT_URL` dan `WEBHOOK_SECRET` di `SharedPreferences` Android (diatur melalui halaman pengaturan di dalam aplikasi).
  - Menyaring notifikasi dari paket aplikasi bank & e-Wallet yang diizinkan (BCA, Mandiri, BRI, BNI, SeaBank, GoPay, OVO, DANA, ShopeePay, dll.) dan mengirim HTTP `POST` JSON ke `/api/webhook/notif` menggunakan `OkHttp` secara asinkron.
  - Menyediakan tombol pintasan di aplikasi untuk membuka halaman izin **Notification Access** Android (`Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS`) serta instruksi mematikan pembatasan baterai (Autostart & No Restrictions) agar layanan tidak dimatikan sistem.
- **Endpoint & Parser Cerdas (`/api/webhook/notif`):**
  - Mengabaikan notifikasi promo tanpa nominal Rupiah (`Rp` / `IDR`).
  - Memisahkan nominal transaksi dari teks saldo dengan mengabaikan angka setelah frasa *"Saldo akhir"*, *"Sisa saldo"*, atau *"Saldo tersedia"*.
  - Menentukan arah transaksi (`income` vs `expense`), mencocokkan dompet via `notifKeywords`, dan menolak duplikasi via `idempotencyHash` (jendela waktu 5 menit).
- **Inbox Review (`/inbox`) & Webhook Inspector:** Tab khusus transaksi berstatus `needs_review` untuk konfirmasi kategori sekali tap, ditambah halaman **Webhook Log & Simulator** untuk menguji parsing notifikasi bank tanpa transfer uang sungguhan.

### Modul 12: Asisten AI & Multi-Model Auto-Fallback (Phase 4 — Tahap Akhir)
- **Dikerjakan hanya setelah Phase 1–3 stabil.**
- **Router Multi-Provider (`/api/ai/process`):** Mengeksekusi daftar provider aktif berdasarkan `priorityOrder` (misal: `1. Gemini` -> `2. Groq` -> `3. OpenRouter`).
- **Auto-Switch Saat Limit:** Jika provider utama merespons HTTP `429` (rate limit), kuota habis, atau timeout lebih dari 15 detik, backend otomatis beralih ke provider cadangan berikutnya dan mencatat error.
- **Panel Kontrol AI (`/settings/ai`):** UI untuk mengelola API key, mengganti model ID, mengatur urutan fallback, tes koneksi, serta sakelar utama on/off fitur AI.
- **Fitur AI:** Perapihan nama merchant/item dari hasil OCR nota, saran kategori otomatis untuk notifikasi bank, serta chat ringkas analisis pengeluaran pribadi.

---

## 4. Skema Database (`prisma/schema.prisma` — MySQL)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "mysql"
  url      = env("DATABASE_URL")
}

model Wallet {
  id                    String                 @id @default(uuid())
  name                  String
  type                  String                 // "cash" | "bank" | "ewallet" | "credit"
  balance               Decimal                @default(0) @db.Decimal(15, 2)
  notifKeywords         String?                @db.Text // JSON array string, misal: '["BCA","m-BCA"]'
  includeInTotal        Boolean                @default(true)
  isArchived            Boolean                @default(false)
  createdAt             DateTime               @default(now())
  updatedAt             DateTime               @updatedAt
  transactions          Transaction[]          @relation("SourceWallet")
  incomingTransfers     Transaction[]          @relation("TargetWallet")
  recurringTransactions RecurringTransaction[]
  savingsGoals          SavingsGoal[]
}

model Category {
  id                    String                 @id @default(uuid())
  name                  String
  type                  String                 // "income" | "expense"
  icon                  String                 @default("wallet")
  color                 String                 @default("#3b82f6")
  monthlyBudget         Decimal?               @db.Decimal(15, 2)
  isArchived            Boolean                @default(false)
  createdAt             DateTime               @default(now())
  transactions          Transaction[]
  recurringTransactions RecurringTransaction[]
}

model Transaction {
  id              String       @id @default(uuid())
  walletId        String
  wallet          Wallet       @relation("SourceWallet", fields: [walletId], references: [id], onDelete: Restrict)
  targetWalletId  String?
  targetWallet    Wallet?      @relation("TargetWallet", fields: [targetWalletId], references: [id], onDelete: SetNull)
  categoryId      String?
  category        Category?    @relation(fields: [categoryId], references: [id], onDelete: SetNull)
  type            String       // "income" | "expense" | "transfer"
  amount          Decimal      @db.Decimal(15, 2)
  adminFee        Decimal      @default(0) @db.Decimal(15, 2)
  title           String
  notes           String?      @db.Text
  itemsJson       String?      @db.Text
  source          String       @default("manual") // "manual" | "receipt_scan" | "notification" | "recurring"
  status          String       @default("confirmed") // "confirmed" | "needs_review"
  rawText         String?      @db.Text
  idempotencyHash String?      @unique
  transactionDate DateTime     @default(now())
  createdAt       DateTime     @default(now())
  updatedAt       DateTime     @updatedAt
  debtPayment     DebtPayment?
}

model RecurringTransaction {
  id               String    @id @default(uuid())
  walletId         String
  wallet           Wallet    @relation(fields: [walletId], references: [id], onDelete: Restrict)
  categoryId       String?
  category         Category? @relation(fields: [categoryId], references: [id], onDelete: SetNull)
  type             String    // "income" | "expense"
  amount           Decimal   @db.Decimal(15, 2)
  title            String
  frequency        String    // "daily" | "weekly" | "monthly" | "yearly"
  nextRunDate      DateTime
  lastProcessedKey String?
  isActive         Boolean   @default(true)
  createdAt        DateTime  @default(now())
  updatedAt        DateTime  @updatedAt
}

model DebtRecord {
  id          String        @id @default(uuid())
  personName  String
  type        String        // "payable" | "receivable"
  totalAmount Decimal       @db.Decimal(15, 2)
  paidAmount  Decimal       @default(0) @db.Decimal(15, 2)
  dueDate     DateTime?
  notes       String?       @db.Text
  status      String        @default("unpaid") // "unpaid" | "partial" | "paid"
  createdAt   DateTime      @default(now())
  updatedAt   DateTime      @updatedAt
  payments    DebtPayment[]
}

model DebtPayment {
  id            String       @id @default(uuid())
  debtId        String
  debt          DebtRecord   @relation(fields: [debtId], references: [id], onDelete: Cascade)
  transactionId String?      @unique
  transaction   Transaction? @relation(fields: [transactionId], references: [id], onDelete: SetNull)
  amount        Decimal      @db.Decimal(15, 2)
  paymentDate   DateTime     @default(now())
  notes         String?      @db.Text
  createdAt     DateTime     @default(now())
}

model SavingsGoal {
  id            String    @id @default(uuid())
  walletId      String?
  wallet        Wallet?   @relation(fields: [walletId], references: [id], onDelete: SetNull)
  name          String
  targetAmount  Decimal   @db.Decimal(15, 2)
  currentAmount Decimal   @default(0) @db.Decimal(15, 2)
  deadline      DateTime?
  icon          String    @default("target")
  color         String    @default("#10b981")
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt
}

model WebhookLog {
  id          String   @id @default(uuid())
  appName     String?
  title       String?
  rawText     String   @db.Text
  status      String   // "parsed" | "ignored" | "duplicate" | "error"
  parsedInfo  String?  @db.Text
  createdAt   DateTime @default(now())
}

model AiProvider {
  id            String    @id @default(uuid())
  providerName  String    // "gemini" | "groq" | "openrouter" | "custom"
  modelId       String
  apiKey        String    @db.Text
  baseUrl       String?
  priorityOrder Int       @default(1)
  isActive      Boolean   @default(true)
  lastError     String?   @db.Text
  lastErrorAt   DateTime?
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt
}
