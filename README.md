# Apotek Vitaria

Aplikasi operasional apotek dan layanan kesehatan digital berbasis **React 18**, **TypeScript**, **Tailwind CSS**, **Express.js**, dan **Supabase PostgreSQL**. Aplikasi menyediakan portal pelanggan serta back office farmasi berbasis role.

---

## Fitur Utama

### 1. Portal Pasien / Pelanggan (*Customer Mobile App*)
- **Katalog & Pembelian Obat**: Pencarian obat bebas, bebas terbatas, dan obat resep dengan filter kategori.
- **Tebus Resep Dokter**: Pengunggahan foto resep dokter untuk diverifikasi oleh apoteker berlisensi (*APJ*).
- **Pengingat Minum Obat Pintar (*Smart Reminders*)**:
  - Rekomendasi otomatis dari riwayat pembelian obat.
  - Notifikasi jadwal minum obat harian (*pagi, siang, malam*).
- **Konsultasi Farmasi Real-time**: Layanan pesan dua arah (*live chat*) antara pasien dan apoteker untuk edukasi obat.
- **Manajemen Profil**: Pembaruan profil dengan fitur *avatar cropper* berbasis HTML5 Canvas.
- **Autentikasi**: Login berbasis email/password melalui API aplikasi.

### 2. Portal Apoteker & Staf (*Staff Operations & Inventory Hub*)
- **Dashboard Operasional**: Pemantauan metrik penjualan, katalog aktif, stok fisik, konsultasi pasien, dan peringatan inventaris kritis.
- **Katalog Obat & Penyesuaian Stok**:
  - CRUD katalog obat (nama, sediaan, dosis, satuan, harga modal, harga jual, nomor batch, masa kedaluwarsa).
  - Modal penyesuaian stok (*Stock Adjust Modal*) dengan audit log (masuk, keluar, penyesuaian/opname).
- **Laporan Stok & Peringatan Dini (*Early Warning Low-Stock Report*)**:
  - Banner peringatan dini otomatis saat stok mencapai ambang minimum ($\le \text{minStock}$) atau habis total.
  - Kartu metrik: Total SKU, Total Fisik Unit, Valuasi Aset Modal Farmasi (Rp), Item Kritis.
  - Indikator progres visual level stok dengan kode warna (Hijau, Kuning/Oranye, Merah).
  - Ekspor laporan inventaris ke Microsoft Excel (`.xlsx`) lengkap dengan kalkulasi nilai aset.
  - Format instan pembuatan Surat Pesanan (*Purchase Order*) untuk PBF / distributor via WhatsApp.
- **Laporan Penjualan & Kasir**:
  - Verifikasi bukti transfer dan validasi resep dokter.
  - Pelacakan status pengiriman (*Processing, Shipped, Completed*).
  - Cetak struk faktur resmi apotek dan ekspor laporan transaksi ke Excel.
- **Manajemen Pelanggan**: Direktori data pelanggan dengan akses cepat ke saluran konsultasi.

---

## Teknologi yang Digunakan

- **Frontend**: [React 18](https://react.dev/), [TypeScript](https://www.typescriptlang.org/), [Tailwind CSS](https://tailwindcss.com/), [Vite](https://vitejs.dev/)
- **Icons**: [FontAwesome SVG Icons](https://fontawesome.com/)
- **Backend**: [Express.js](https://expressjs.com/) (Node.js)
- **Database & Auth**: Supabase PostgreSQL, `pg`, dan JWT aplikasi
- **Spreadsheet Engine**: [SheetJS (xlsx)](https://docs.sheetjs.com/)

---

## Panduan Instalasi & Menjalankan Proyek

### 1. Kloning Repositori
```bash
git clone https://github.com/JzEncrypted/Apotek-Vitaria.git
cd Apotek-Vitaria
```

### 2. Pasang Dependensi
```bash
npm install
```

### 3. Konfigurasi Lingkungan (*Environment Variables*)
Buat `.env` di root project:
```env
DATABASE_URL=postgresql://postgres.<project-ref>:<DATABASE_PASSWORD>@<supabase-pooler-host>:6543/postgres
SUPABASE_URL=https://<project-ref>.supabase.co
PORT=5000
JWT_SECRET=ganti-dengan-secret-acak-yang-kuat
```
Jangan commit `.env` atau membagikan secret. Untuk deployment Vercel, masukkan variabel yang sama di **Project Settings → Environment Variables**. Gunakan password database yang sudah di-URL-encode dan `JWT_SECRET` baru yang panjang.

### 4. Menjalankan Aplikasi (Development Server)
```bash
npm run dev:full
```
Aplikasi akan aktif di `http://localhost:5173`. API lokal berjalan pada port `5000` dan diakses frontend melalui prefix `/api`.

### 5. Membangun Proyek untuk Produksi
```bash
npm run build
```

### 6. Deploy ke Vercel

1. Push repository ini ke GitHub.
2. Di Vercel pilih **Add New → Project**, lalu import repository GitHub.
3. Gunakan build command `npm run build` dan output directory `dist`.
4. Tambahkan `DATABASE_URL`, `SUPABASE_URL`, `JWT_SECRET`, `DATABASE_SSL=true`, dan `DATABASE_POOL_MAX=1` sebagai environment variables.
5. Deploy. File `api/index.js` menjadi entry point API serverless dan `vercel.json` menangani rewrite `/api/*`.

Backup SQLite lama di folder `backups/` dan file export `migration_data*.sql` sengaja tidak diikutkan ke repository. Database aktif aplikasi adalah Supabase PostgreSQL.

---

## Struktur Direktori Utama

```
Apotek-Vitaria/
├── api/                  # Serverless function handlers
├── database/             # Skema SQL & script inisialisasi tabel
├── public/               # Asset statis publik
├── scripts/              # Skrip migrasi & pengisian data (seed)
├── server/               # Backend Express.js API & database pool
├── src/
│   ├── components/       # Komponen UI (Navbar, Modal, Chat, dll.)
│   ├── context/          # State management (Auth, Medication, Pharmacy, Order, Chat)
│   ├── pages/
│   │   ├── auth/         # Login, Register, Lupa Password
│   │   ├── customer/     # Halaman Pelanggan (Home, Reminder, Store, Orders)
│   │   └── staff/        # Halaman Staf (Dashboard, Catalog, StockReport, SalesReport)
│   ├── types/            # TypeScript interface & types
│   └── App.tsx           # Komponen akar & navigasi
├── package.json
└── vite.config.ts
```

---

## Lisensi & Hak Cipta
Hak Cipta © 2026 Apotek Vitaria Magelang. Seluruh hak cipta dilindungi undang-undang.
