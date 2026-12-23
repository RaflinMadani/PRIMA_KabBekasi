# AppPulse — Bekasi Digital Service Governance & Health Monitor

**Application Inventory, Data Governance & Health Pulse (Prototype Standalone XAMPP)**
Proyek Kerja Praktik — **Dinas Komunikasi, Informatika, Persandian dan Statistik (Diskominfosantik) Kabupaten Bekasi**

---

## 1. Tujuan & Posisi Bisnis dalam Ekosistem SPBE Kabupaten Bekasi

**AppPulse** adalah prototype sistem operasional *back-office* yang dirancang untuk melengkapi ekosistem digital Pemerintah Kabupaten Bekasi tanpa tumpang tindih dengan sistem yang sudah ada:

1. **Pendamping Pemdigi (`pemdigi.bekasikab.go.id`):** Pemdigi berperan sebagai etalase publik layanan digital. AppPulse menjadi ruang kendali internal untuk menjaga kebersihan katalog (mendeteksi duplikasi entri, melengkapi PIC, memperbaiki deskripsi salah *copy-paste*) dan memantau apakah layanan yang ditampilkan benar-benar hidup.
2. **Selaras dengan BABA (`baba.bekasikab.go.id`):** BABA menangani pengajuan subdomain, hosting, dan aplikasi baru. AppPulse mengelola siklus hidup aplikasi pasca-registrasi (*Aktif*, *Perlu Evaluasi*, *Kaji Konsolidasi*, *Diarsipkan*) serta menyediakan analisis rasionalisasi SPBE.
3. **Jembatan Proaktif ke SIMONAS / BEKASIKAB-CSIRT:** AppPulse melakukan pemantauan dini (*early warning*) terhadap *downtime*, *broken link*, sertifikat SSL kritis, dan indikasi anomali keamanan (*cloaking* / *defacement*), lalu meneruskannya melalui modul **Tiket Insiden & Eskalasi** ke PIC OPD, Admin Pemdigi, maupun Tim **BEKASIKAB-CSIRT**.

---

## 2. Modul & Fitur Utama (7 Menu Navigasi)

1. **Executive Dashboard:** 5 kartu KPI utama (Total Aset dengan pecahan Lokal vs Pusat/Non-Web, Web Lokal Sehat, Gangguan & SSL Kritis, Indikasi Anomali, serta **Skor Kualitas Data Katalog %**), grafik batang bertumpuk per OPD, grafik donat komposisi kepemilikan, dan panel **Prioritas Aksi (*Early Warning*)** dengan tombol langsung *Detail* dan *Buat Tiket Eskalasi*.
2. **Katalog Inventaris SPBE:** Pencarian *real-time* & filter multi-kriteria (OPD, Kategori SPBE, Kepemilikan, Kesehatan, Siklus Hidup), CRUD sesuai RBAC, tombol *Cek* satuan (otomatis nonaktif dengan tooltip pada Aplikasi Pusat/Non-Web/Intranet), tombol **Scan Semua Web Lokal** dengan *progress bar*, serta **Modal Detail Teknis** (DNS, bar sisa masa aktif SSL, perbandingan Chrome vs Googlebot, dan riwayat log).
3. **Audit Kualitas Data & Rasionalisasi SPBE (Dinamis dari Database):**
   * **Tab A — Deteksi Duplikasi Katalog:** Menangkap entri ganda berdasarkan nama, URL, maupun akronim (`Banpin`, `SIASN`, `EKIN`, dan entri baru lainnya).
   * **Tab B — Kelengkapan & Kebersihan Metadata:** Menangkap PIC kosong (~10 layanan lokal), URL kosong pada layanan web, dan ketidaksesuaian deskripsi terhadap OPD pemilik (kasus nyata `Sitangguh` BPBD, `Dapobud` Disbudpora, dan `Aplikasi Elegan` BPBD yang terisi deskripsi perpustakaan).
   * **Tab C — Analisis Tumpang Tindih & Rasionalisasi SPBE:** Algoritma perbandingan teks PHP (**Cosine + Jaccard Similarity** dengan pembersihan stopword Bahasa Indonesia) langsung dari tabel `aplikasi` untuk mendeteksi pasangan aplikasi mirip (`ATISISBADA vs SIMBAPE`, `Geoportal vs Satu Peta`, `SLiMS vs Inlislite`, `SIM ANTUN vs SIMTUN GTK`, `SIKAWAN vs EKIN`, `GPP vs KIOSK GPP`, maupun aplikasi baru yang ditambahkan pengguna).
4. **Tiket Insiden & Eskalasi (`Insiden & CSIRT`):** Pembuatan tiket otomatis/manual dengan kode unik (`INC-2026-xxx`), filter tujuan eskalasi (`BEKASIKAB-CSIRT`, `PIC OPD`, `Admin Pemdigi`), dan modal pembaruan progres serta catatan penyelesaian.
5. **Log Pemantauan:** Riwayat lengkap hasil pemindaian multi-lapis (HTTP, latensi, DNS, sisa SSL, indikasi *User-Agent diff*, dan pemicu scan).
6. **Audit Trail:** Jejak aktivitas otomatis seluruh pengguna (login, CRUD katalog, perubahan siklus, scan, pembuatan/update tiket, hingga ekspor laporan).
7. **Laporan Eksekutif:** Ekspor **CSV/Excel** (UTF-8 BOM, 24 kolom lengkap) dan halaman **Laporan Eksekutif Resmi** (`cetak_laporan.php`) berkop Diskominfosantik Kabupaten Bekasi siap cetak / *Save as PDF*.

---

## 3. Stack Teknologi (Zero-Friction XAMPP)

* **Backend:** PHP 8.x Native (`config/`, `includes/`, `api/`) + **PDO MySQL** (*Prepared Statements*), tanpa Composer/framework.
* **Database:** MySQL / MariaDB (`apppulse_bekasi` — 6 tabel berelasi: `opd`, `users`, `aplikasi`, `log_pemantauan`, `tiket_insiden`, `audit_logs`).
* **Frontend:** Tailwind CSS (CDN), Lucide Icons (CDN), Chart.js (CDN), Google Fonts (*Plus Jakarta Sans*), dan Vanilla JavaScript ES6+ (`fetch()` API).

---

## 4. Struktur Direktori

```text
/
├── config/
│   └── database.php              # Koneksi PDO, session auth, helper RBAC, & pencatat audit_logs
├── includes/
│   └── governance.php            # Mesin deteksi duplikat, metadata hygiene, & Cosine/Jaccard Similarity
├── api/
│   ├── get_dashboard.php         # KPI, skor kualitas data, grafik Chart.js, & early warning
│   ├── get_aplikasi.php          # Daftar aplikasi + filter multi-kriteria (RBAC)
│   ├── save_aplikasi.php         # Tambah/edit aplikasi & ubah status siklus hidup + audit log
│   ├── delete_aplikasi.php       # Hapus aplikasi + audit log
│   ├── check_status.php          # Mesin simulasi scan multi-lapis (HTTP, DNS, SSL, Cloaking)
│   ├── get_audit_konsolidasi.php # Endpoint dinamis audit duplikasi, metadata, & kemiripan teks
│   ├── insiden.php               # GET/POST/PUT tiket insiden & eskalasi CSIRT/OPD/Pemdigi
│   ├── get_logs.php              # GET log pemantauan (global / per aplikasi)
│   └── get_audit_trail.php       # GET jejak aktivitas pengguna
├── assets/
│   └── app.js                    # Controller SPA-like, Chart.js, modal, scan queue, & filter
├── database.sql                  # Skrip SQL siap impor (6 tabel + 102 layanan lengkap Pemdigi lintas 21 OPD)
├── login.php                     # Halaman login dengan tombol Isi Cepat 3 role RBAC
├── logout.php                    # Proses keluar sesi + catat audit log
├── index.php                     # Shell utama AppPulse (7 menu navigasi)
├── export_csv.php                # Ekspor katalog SPBE ke CSV/Excel
├── cetak_laporan.php             # Laporan eksekutif resmi siap cetak / PDF
└── README.md                     # Dokumentasi lengkap proyek
```

---

## 5. Panduan Instalasi di XAMPP

1. **Salin Folder Proyek:** Salin seluruh isi folder ini ke `C:\xampp\htdocs\apppulse\`.
2. **Aktifkan XAMPP:** Jalankan modul **Apache** dan **MySQL** di XAMPP Control Panel.
3. **Impor Database:**
   * Buka `http://localhost/phpmyadmin`.
   * Pilih tab **Import** &rarr; pilih file `database.sql` &rarr; klik **Import / Go**.
   * Database `apppulse_bekasi` beserta 6 tabel dan seluruh *seed data* (21 OPD, 102 layanan lengkap Pemdigi — 47 Layanan Publik + 55 Administrasi Pemerintahan, 24 log pemantauan, 7 tiket insiden, dan 6 audit trail) otomatis terbuat.
4. **Cek Konfigurasi:** Pastikan kredensial pada `config/database.php` sesuai XAMPP Anda (`host: localhost`, `db: apppulse_bekasi`, `user: root`, `pass: ""`).
5. **Buka Aplikasi:** Kunjungi `http://localhost/apppulse/` di browser.

---

## 6. Akun Demo & Hak Akses RBAC

Halaman `login.php` menyediakan tombol **Isi Cepat** untuk 3 peran berikut:

| Peran (Role) | Username | Password | Cakupan Hak Akses |
| :--- | :--- | :--- | :--- |
| **Super Admin Diskominfosantik** (`admin_kominfo`) | `admin` | `admin123` | Akses penuh seluruh 21 OPD (102 layanan), CRUD katalog, scan, audit & konsolidasi, tiket insiden, audit trail, dan laporan. |
| **Tim BEKASIKAB-CSIRT** (`tim_csirt`) | `csirt` | `csirt123` | Pantau seluruh OPD, jalankan pemindaian keamanan, inspeksi anomali cloaking/defacement, dan tangani tiket eskalasi CSIRT (katalog master *read-only*). |
| **Operator DPMPTSP** (`operator_opd`) | `opd_dpmptsp` | `opd123` | Terbatas hanya pada 9 layanan milik **DPMPTSP** (`KIOSK GPP`, `GPP`, `IKM MPP`, `MPP`, `SIRAME`, `BOSS`, `PMD DPMPTSP`, `OSS`, `MAIL BOSS`) beserta log, audit, laporan, dan tiketnya. |

---

## 7. Skenario Demonstrasi Presentasi

1. **Dashboard Eksekutif & Early Warning:** Login sebagai `admin`. Tunjukkan 5 KPI, skor kualitas data katalog, grafik per OPD, komposisi kepemilikan (Lokal vs Pusat/Non-Web), dan panel Early Warning (`SIP ENAK`, `Portal AMI`, `SIMONAS`, `WMTV`, `Sidamentel`, `Simpum`).
2. **Pemindaian Multi-Lapis & Pengecualian:** Buka **Katalog Aplikasi**, tunjukkan bahwa `Dapodik`, `Srikandi ANRI`, dan `SIMRS KHANZA` otomatis berstatus `Dikecualikan` (tombol Cek nonaktif). Klik **Cek** pada `SIP ENAK` lalu buka **Detail** untuk melihat perbedaan *Chrome vs Googlebot* dan bar SSL, lalu klik **Eskalasi Tiket**.
3. **Demo Unggulan — Audit & Rasionalisasi SPBE Dinamis:**
   * Buka **Audit & Konsolidasi** &rarr; tunjukkan Tab A (`Banpin` & `EKIN` ganda), Tab B (`Sitangguh` BPBD dengan deskripsi `iBekasiKab` & PIC kosong), dan Tab C (`ATISISBADA vs SIMBAPE`, `Geoportal vs Satu Peta`, `SLiMS vs Inlislite`).
   * Uji keaslian algoritma: tambahkan 1 aplikasi baru lewat **Katalog Aplikasi** dengan deskripsi mirip pencatatan barang persediaan/perpustakaan, lalu kembali ke Tab C — aplikasi baru tersebut langsung terdeteksi otomatis!
4. **Demo RBAC Multi-Role:** Logout lalu masuk sebagai `csirt` untuk menindaklanjuti tiket `INC-2026-002` menjadi `Ditindaklanjuti`/`Selesai`, kemudian masuk sebagai `opd_dpmptsp` untuk memperlihatkan isolasi data khusus DPMPTSP.
5. **Laporan Eksekutif:** Buka menu **Laporan Eksekutif**, unduh CSV, dan buka pratinjau **Laporan Siap Cetak / PDF** berkop Diskominfosantik Kabupaten Bekasi.

---

## 8. Batasan Mode Simulasi
Seluruh proses pemindaian pada `api/check_status.php` berjalan secara lokal menggunakan **Mode Simulasi Aman** berbasis skenario `mode_simulasi` di database sehingga tidak mengirim permintaan HTTP langsung ke server *production* `bekasikab.go.id`.