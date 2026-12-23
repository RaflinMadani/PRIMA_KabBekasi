-- ============================================================================
-- AppPulse — Application Inventory, Data Governance & Health Pulse
-- Diskominfosantik Kabupaten Bekasi (Prototype Standalone XAMPP)
-- Database: apppulse_bekasi (6 Tabel Berelasi + 102 Layanan Lengkap Pemdigi)
-- 47 Layanan Publik + 55 Layanan Administrasi Pemerintahan lintas 21 OPD
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `apppulse_bekasi`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `apppulse_bekasi`;

SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS `audit_logs`;
DROP TABLE IF EXISTS `tiket_insiden`;
DROP TABLE IF EXISTS `log_pemantauan`;
DROP TABLE IF EXISTS `aplikasi`;
DROP TABLE IF EXISTS `users`;
DROP TABLE IF EXISTS `opd`;

SET FOREIGN_KEY_CHECKS = 1;

-- ----------------------------------------------------------------------------
-- 1. Tabel opd (21 Perangkat Daerah Kabupaten Bekasi)
-- ----------------------------------------------------------------------------
CREATE TABLE `opd` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `kode_opd` VARCHAR(20) NOT NULL,
  `nama_opd` VARCHAR(160) NOT NULL,
  `singkatan` VARCHAR(50) NOT NULL,
  `kontak_pic` VARCHAR(120) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_opd_kode` (`kode_opd`),
  UNIQUE KEY `uq_opd_singkatan` (`singkatan`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `opd` (`id`, `kode_opd`, `nama_opd`, `singkatan`, `kontak_pic`) VALUES
(1, 'OPD-01', 'Dinas Komunikasi, Informatika, Persandian dan Statistik', 'Diskominfosantik', 'diskominfosantik@bekasikab.go.id / 021-89970011'),
(2, 'OPD-02', 'Dinas Penanaman Modal dan Pelayanan Terpadu Satu Pintu', 'DPMPTSP', 'dpmptsp@bekasikab.go.id / 021-89970022'),
(3, 'OPD-03', 'Dinas Kependudukan dan Pencatatan Sipil', 'Disdukcapil', 'disdukcapil@bekasikab.go.id / 021-89970033'),
(4, 'OPD-04', 'Badan Pendapatan Daerah', 'Bapenda', 'bappenda@bekasikab.go.id / 021-89970044'),
(5, 'OPD-05', 'Badan Kepegawaian dan Pengembangan Sumber Daya Manusia', 'BKPSDM', 'bkpsdm@bekasikab.go.id / 021-89970055'),
(6, 'OPD-06', 'Dinas Pendidikan', 'Disdik', 'disdik@bekasikab.go.id / 021-89970066'),
(7, 'OPD-07', 'Dinas Kesehatan', 'Dinkes', 'dinkes@bekasikab.go.id / 021-89970077'),
(8, 'OPD-08', 'RSUD Cabangbungin Kabupaten Bekasi', 'RSUD Cabangbungin', 'rsud.cabangbungin@bekasikab.go.id / 021-89970078'),
(9, 'OPD-09', 'Dinas Ketenagakerjaan', 'Disnaker', 'disnaker@bekasikab.go.id / 021-89970088'),
(10, 'OPD-10', 'Dinas Arsip dan Perpustakaan', 'Disarpus', 'disarpus@bekasikab.go.id / 021-89970099'),
(11, 'OPD-11', 'Badan Pengelolaan Keuangan dan Aset Daerah', 'BPKAD', 'bpkad@bekasikab.go.id / 021-89970100'),
(12, 'OPD-12', 'Badan Penanggulangan Bencana Daerah', 'BPBD', 'bpbd@bekasikab.go.id / 021-89970111'),
(13, 'OPD-13', 'Dinas Koperasi dan Usaha Kecil Menengah', 'DiskopUKM', 'diskopukm@bekasikab.go.id / 021-89970122'),
(14, 'OPD-14', 'Dinas Pemadam Kebakaran', 'Disdamkar', 'disdamkar@bekasikab.go.id / 021-89970125'),
(15, 'OPD-15', 'Dinas Perhubungan', 'Dishub', 'dishub@bekasikab.go.id / 021-89970130'),
(16, 'OPD-16', 'Dinas Perikanan', 'Dinas Perikanan', 'perikanan@bekasikab.go.id / 021-89970135'),
(17, 'OPD-17', 'Dinas Kebudayaan, Pemuda dan Olahraga', 'Disbudpora', 'disbudpora@bekasikab.go.id / 021-89970140'),
(18, 'OPD-18', 'Dinas Perdagangan dan Perindustrian', 'Disperindag', 'disperindag@bekasikab.go.id / 021-89970145'),
(19, 'OPD-19', 'Dinas Ketahanan Pangan', 'Dinas Ketahanan Pangan', 'ketapang@bekasikab.go.id / 021-89970150'),
(20, 'OPD-20', 'Dinas Pemberdayaan Perempuan dan Perlindungan Anak', 'DP3A', 'dp3a@bekasikab.go.id / 021-89970155'),
(21, 'OPD-21', 'Bappeda & Sekretariat Daerah Kabupaten Bekasi', 'Bappeda/Setda', 'bappeda@bekasikab.go.id / 021-89970160');

-- ----------------------------------------------------------------------------
-- 2. Tabel users (RBAC 3 Role: admin_kominfo, tim_csirt, operator_opd)
-- ----------------------------------------------------------------------------
CREATE TABLE `users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(50) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `nama_lengkap` VARCHAR(100) NOT NULL,
  `role` ENUM('admin_kominfo', 'tim_csirt', 'operator_opd') NOT NULL DEFAULT 'operator_opd',
  `opd_id` INT UNSIGNED NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`),
  KEY `idx_users_opd_id` (`opd_id`),
  CONSTRAINT `fk_users_opd` FOREIGN KEY (`opd_id`) REFERENCES `opd` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed 3 Akun Demo (Bcrypt PHP 8.2 verified):
-- admin / admin123
-- csirt / csirt123
-- opd_dpmptsp / opd123 (opd_id = 2 DPMPTSP)
INSERT INTO `users` (`id`, `username`, `password_hash`, `nama_lengkap`, `role`, `opd_id`) VALUES
(1, 'admin', '$2y$10$LH1OOnvXdnTE3NbhPX7HpOjUOeCm/iJ.Y.L5JZoA2i748cgCes76O', 'Super Admin Diskominfosantik', 'admin_kominfo', NULL),
(2, 'csirt', '$2y$10$ddKqrZ7rL1xyguCa0FYJwukK.uW/9dsTod9doFwRvwfIMr7eqB62u', 'Tim BEKASIKAB-CSIRT', 'tim_csirt', NULL),
(3, 'opd_dpmptsp', '$2y$10$nSKluAwG3zYL9HbrJdkIAeUocS.hlgqgOwliDHLQNK.SHhS67pRti', 'Operator DPMPTSP', 'operator_opd', 2);

-- ----------------------------------------------------------------------------
-- 3. Tabel aplikasi (102 Layanan Lengkap Katalog Pemdigi Kabupaten Bekasi)
-- ----------------------------------------------------------------------------
CREATE TABLE `aplikasi` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `opd_id` INT UNSIGNED NOT NULL,
  `nama_aplikasi` VARCHAR(160) NOT NULL,
  `url` VARCHAR(255) NULL,
  `deskripsi` TEXT NOT NULL,
  `kategori_spbe` ENUM('Layanan Publik', 'Administrasi Pemerintahan') NOT NULL DEFAULT 'Layanan Publik',
  `kepemilikan` ENUM('Lokal Pemkab', 'Aplikasi Pusat', 'Non-Web') NOT NULL DEFAULT 'Lokal Pemkab',
  `lingkup_akses` ENUM('Publik', 'Intranet', 'Desktop/Mobile') NOT NULL DEFAULT 'Publik',
  `status_siklus` ENUM('Aktif', 'Perlu Evaluasi', 'Kaji Konsolidasi', 'Diarsipkan') NOT NULL DEFAULT 'Aktif',
  `pic_nama` VARCHAR(100) NULL,
  `pic_kontak` VARCHAR(100) NULL,
  `tahun_rilis` YEAR NOT NULL,
  `sumber_katalog` ENUM('Pemdigi', 'Inventaris Internal') NOT NULL DEFAULT 'Pemdigi',
  `status_kesehatan` ENUM('Online', 'Offline', 'Anomali', 'SSL Kritis', 'Dikecualikan') NOT NULL DEFAULT 'Online',
  `http_code` VARCHAR(20) NULL DEFAULT '200',
  `latensi_ms` INT UNSIGNED NOT NULL DEFAULT 0,
  `dns_status` ENUM('Valid', 'NXDOMAIN', 'N/A') NOT NULL DEFAULT 'Valid',
  `ssl_status` ENUM('Valid', 'Hampir Habis', 'Kedaluwarsa', 'Tidak Ada', 'N/A') NOT NULL DEFAULT 'Valid',
  `ssl_sisa_hari` INT NULL,
  `user_agent_diff` TINYINT(1) NOT NULL DEFAULT 0,
  `catatan_terakhir` TEXT NULL,
  `mode_simulasi` ENUM('normal', 'down_503', 'broken_link', 'ssl_expiring', 'ssl_expired', 'anomali_cloaking', 'anomali_defacement', 'excluded') NOT NULL DEFAULT 'normal',
  `terakhir_dicek` DATETIME NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_aplikasi_opd_id` (`opd_id`),
  KEY `idx_aplikasi_status_kesehatan` (`status_kesehatan`),
  KEY `idx_aplikasi_kepemilikan` (`kepemilikan`),
  KEY `idx_aplikasi_siklus` (`status_siklus`),
  CONSTRAINT `fk_aplikasi_opd` FOREIGN KEY (`opd_id`) REFERENCES `opd` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `aplikasi` (
  `id`, `opd_id`, `nama_aplikasi`, `url`, `deskripsi`, `kategori_spbe`, `kepemilikan`,
  `lingkup_akses`, `status_siklus`, `pic_nama`, `pic_kontak`, `tahun_rilis`, `sumber_katalog`,
  `status_kesehatan`, `http_code`, `latensi_ms`, `dns_status`, `ssl_status`, `ssl_sisa_hari`,
  `user_agent_diff`, `catatan_terakhir`, `mode_simulasi`, `terakhir_dicek`
) VALUES
(1, 6, 'Banpin', 'https://banpin.bekasikab.go.id', 'Sistem informasi pemberian Bantuan Pendidikan bagi Pemuda Pemudi Berprestasi di Kabupaten Bekasi.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Perlu Evaluasi', NULL, NULL, 2022, 'Pemdigi', 'Online', '200', 142, 'Valid', 'Valid', 79, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(2, 20, 'SAPA 129', 'https://sapakemenpppa.go.id', 'Layanan pengaduan Kemen PPPA untuk menangani kasus kekerasan terhadap perempuan dan anak agar korban maupun saksi dapat melapor dengan cepat, aman, dan nyaman.', 'Layanan Publik', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Ratna Sari, S.Psi', '0812-8900-0002', 2021, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(3, 1, 'CSIRT', 'https://csirt.bekasikab.go.id', 'Tim Tanggap Insiden Siber (BEKASIKAB-CSIRT) Pemerintah Kabupaten Bekasi yang mendeteksi, menanggapi, dan memulihkan sistem atau layanan terdampak serangan siber.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Nadia Kusuma, S.T', '0812-8900-0003', 2023, 'Pemdigi', 'Online', '200', 176, 'Valid', 'Valid', 117, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(4, 21, 'Geoportal', 'https://geoportal.bekasikab.go.id', 'Layanan akses data dan peta digital wilayah Kabupaten Bekasi untuk informasi spasial, ekspor data, dan pengelolaan geospasial nasional.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Kaji Konsolidasi', 'Dimas Saputra, S.T', '0812-8900-0004', 2021, 'Pemdigi', 'Online', '200', 193, 'Valid', 'Valid', 136, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(5, 1, 'WMTV', 'https://wmtv.bekasikab.go.id', 'Wibawa Mukti TV, platform digital milik Pemkab Bekasi sebagai portal video streaming berita dan program informasi publik.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Perlu Evaluasi', 'Taufik Rahman, S.I.Kom', '0812-8900-0005', 2020, 'Pemdigi', 'Offline', '503', 0, 'Valid', 'Valid', 78, 0, '[SIMULASI DOWNTIME] HTTP 503 Service Unavailable: backend server WMTV sedang tidak tersedia atau kelebihan beban.', 'down_503', '2026-12-23 08:09:00'),
(6, 1, 'Sidamentel', 'https://sidamentel.bekasikab.go.id', 'Sistem Informasi Pengendalian Menara Telekomunikasi.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Perlu Evaluasi', 'Wahyu Hidayat, S.T', NULL, 2021, 'Pemdigi', 'SSL Kritis', '200', 214, 'Valid', 'Hampir Habis', 9, 0, '[SIMULASI SSL EXPIRING] Layanan aktif (HTTP 200), namun sertifikat SSL/TLS akan kedaluwarsa dalam 9 hari.', 'ssl_expiring', '2026-12-23 08:12:00'),
(7, 2, 'KIOSK GPP', 'https://kiosk-gpp.bekasikab.go.id', 'Sistem antrian Gerai Pelayanan Publik Kabupaten Bekasi yang memuat informasi pendaftaran antrian Gerai Pelayanan Publik secara online maupun offline.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Kaji Konsolidasi', 'Rina Marlina, S.E', '0812-8900-0007', 2022, 'Pemdigi', 'Online', '200', 244, 'Valid', 'Valid', 193, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(8, 2, 'GPP', 'https://gpp.bekasikab.go.id', 'Gerai Pelayanan Publik Kabupaten Bekasi untuk layanan informasi dan antrian Gerai Pelayanan Publik bagi masyarakat.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Kaji Konsolidasi', 'Rina Marlina, S.E', '0812-8900-0008', 2021, 'Pemdigi', 'Online', '200', 261, 'Valid', 'Valid', 62, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(9, 2, 'IKM MPP', 'https://ikm-mpp.bekasikab.go.id', 'Aplikasi Indeks Kepuasan Masyarakat Mall Pelayanan Publik Kabupaten Bekasi.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Fajar Pratama, S.Kom', '0812-8900-0009', 2023, 'Pemdigi', 'Online', '200', 278, 'Valid', 'Valid', 81, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(10, 2, 'MPP', 'https://mpp.bekasikab.go.id', 'Platform multifungsi Mall Pelayanan Publik untuk booking layanan online terintegrasi, menampung keluhan masyarakat, dan menyajikan data real-time evaluasi layanan.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Rina Marlina, S.E', '0812-8900-0010', 2023, 'Pemdigi', 'Online', '200', 135, 'Valid', 'Valid', 100, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(11, 2, 'SIRAME', 'https://sirame.bekasikab.go.id', 'SIRAME PKKPR untuk pelaporan, pemetaan, evaluasi, dan monitoring Persetujuan Kesesuaian Kegiatan Pemanfaatan Ruang (PKKPR) di Kabupaten Bekasi.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Andi Wijaya, S.T', '0812-8900-0011', 2022, 'Pemdigi', 'Online', '200', 152, 'Valid', 'Valid', 119, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(12, 2, 'BOSS', 'https://boss.bekasikab.go.id', 'Bekasi One Stop Service, sistem informasi perizinan Non-OSS yang dioperasikan DPMPTSP Kabupaten Bekasi.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Fajar Pratama, S.Kom', '0812-8900-0012', 2021, 'Pemdigi', 'Online', '200', 169, 'Valid', 'Valid', 138, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(13, 2, 'PMD DPMPTSP', 'https://pmd.dpmptsp.bekasikab.go.id', 'Portal DPMPTSP Kabupaten Bekasi yang berfokus pada penyajian statistik laporan penanaman modal.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Perlu Evaluasi', 'Andi Wijaya, S.T', '0812-8900-0013', 2021, 'Pemdigi', 'SSL Kritis', '200', 224, 'Valid', 'Hampir Habis', 12, 0, '[SIMULASI SSL EXPIRING] Layanan aktif (HTTP 200), namun sertifikat SSL/TLS PMD DPMPTSP tersisa 12 hari lagi.', 'ssl_expiring', '2026-12-23 08:11:00'),
(14, 1, 'Bebunge', 'https://bebunge.bekasikab.go.id', 'Bekasi Nyambung Bae V2, super apps layanan publik dan pengaduan masyarakat Kabupaten Bekasi yang terintegrasi dengan Sitepak, Bebeli, PPDB, SP4N Lapor, BOSS, dan IPBB.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Rizal Fauzi, S.Kom', '0812-8900-0014', 2023, 'Pemdigi', 'Online', '200', 203, 'Valid', 'Valid', 176, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(15, 13, 'Bebeli', 'https://bebeli.bekasikab.go.id', 'Platform e-commerce resmi Pemkab Bekasi untuk mendukung UMKM lokal memasarkan produk secara digital.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Siti Nurhaliza, S.E', '0812-8900-0015', 2022, 'Pemdigi', 'Online', '200', 220, 'Valid', 'Valid', 195, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(16, 21, 'Satu Peta', 'https://satupeta.bekasikab.go.id', 'Sistem Informasi tentang peta digital wilayah Kabupaten Bekasi yang kredibel dan mudah diakses untuk informasi spasial daerah.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Kaji Konsolidasi', 'Dimas Saputra, S.T', '0812-8900-0016', 2022, 'Pemdigi', 'Online', '200', 237, 'Valid', 'Valid', 64, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(17, 1, 'Satu Data', 'https://opendata.bekasikab.go.id', 'Sistem Informasi tentang data daerah yang kredibel dan mudah diakses.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Bagas Pratama, S.Si', '0812-8900-0017', 2021, 'Pemdigi', 'Online', '200', 254, 'Valid', 'Valid', 83, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(18, 1, 'PPID Menyala', 'https://ppid.bekasikab.go.id/ppidmenyala', 'Platform digital resmi Pemkab Bekasi untuk keterbukaan informasi publik secara transparan dan akuntabel sesuai UU No. 14 Tahun 2008.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Arief Budiman, S.Kom', '0812-8900-0018', 2022, 'Pemdigi', 'Online', '200', 271, 'Valid', 'Valid', 102, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(19, 3, 'SItepak', 'https://sitepak.bekasikab.go.id', 'Sistem informasi berbasis web untuk mempermudah masyarakat mengajukan pelayanan administrasi kependudukan secara online.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Hendra Wijaya, S.Kom', '0812-8900-0019', 2021, 'Pemdigi', 'Online', '200', 128, 'Valid', 'Valid', 121, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(20, 17, 'Banpin', 'https://banpin.bekasikab.go.id', 'Sistem informasi pemberian Bantuan Pendidikan bagi Pemuda Pemudi Berprestasi di Kabupaten Bekasi.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Perlu Evaluasi', 'M. Iqbal, S.Pd', '0812-8900-0020', 2022, 'Pemdigi', 'Online', '200', 145, 'Valid', 'Valid', 140, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(21, 9, 'Sistem Pencatatan Kontrak Perjanjian Kerja Waktu Tertentu (PKWT)', 'https://pkwt.disnaker.bekasikab.go.id', 'Solusi praktis dan transparan bagi perusahaan dalam pelaporan dan pengelolaan data ketenagakerjaan Perjanjian Kerja Waktu Tertentu (PKWT) untuk perlindungan pekerja.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Eko Prasetyo, S.Kom', '0812-8900-0021', 2022, 'Pemdigi', 'Online', '200', 162, 'Valid', 'Valid', 159, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(22, 9, 'Layanan Pendaftaran Kartu Pencari Kerja', 'https://ak1.disnaker.bekasikab.go.id', 'Layanan pendaftaran kartu pencari kerja bagi pencari kerja di Kabupaten Bekasi.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', NULL, NULL, 2021, 'Pemdigi', 'Online', '200', 179, 'Valid', 'Valid', 178, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(23, 13, 'Simpum', 'https://simpum.bekasikab.go.id', 'Platform digital berbasis web dan mobile layanan terintegrasi bagi pelaku usaha mikro (pendataan terpadu, akses layanan pemerintah, pemantauan, evaluasi, dan dashboard analitik).', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Perlu Evaluasi', 'Siti Nurhaliza, S.E', '0812-8900-0023', 2021, 'Pemdigi', 'SSL Kritis', '200', 246, 'Valid', 'Kedaluwarsa', -14, 0, '[SIMULASI SSL EXPIRED] Sertifikat SSL/TLS telah kedaluwarsa 14 hari lalu (NET::ERR_CERT_DATE_INVALID).', 'ssl_expired', '2026-12-23 08:13:00'),
(24, 13, 'Sibijak', 'https://sibijak.bekasikab.go.id', 'Sarana informasi terkait koperasi di Kabupaten Bekasi dan sarana pelaporan Rapat Anggota Tahunan (RAT) koperasi.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Agung Wibowo, S.E', '0812-8900-0024', 2021, 'Pemdigi', 'Online', '200', 213, 'Valid', 'Valid', 66, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(25, 14, 'Aplikasi Panic Button', 'https://panicbutton.disdamkar.bekasikab.go.id', 'Aplikasi pelaporan kejadian kebakaran pada Dinas Pemadam Kebakaran Kabupaten Bekasi serta informasi tugas, fungsi, dan penyelamatan.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Hadi Kusuma, S.T', '0812-8900-0025', 2022, 'Pemdigi', 'Online', '200', 230, 'Valid', 'Valid', 85, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(26, 14, 'Aplikasi Pemeriksaan dan Penilaian Alat Pemadam Kebakaran', 'https://apk.disdamkar.bekasikab.go.id', 'Aplikasi pembuatan surat rekomendasi APK dan surat keterangan laik pakai alat pemadam kebakaran.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', NULL, NULL, 2022, 'Pemdigi', 'Online', '200', 247, 'Valid', 'Valid', 104, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(27, 6, 'SIP ENAK (Sistem Penetapan Nilai Angka Kredit)', 'https://sipenak.disdik.bekasikab.go.id', 'Sistem informasi untuk penilaian angka kredit jabatan fungsional guru.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Perlu Evaluasi', 'Rahmat Hidayat, M.Pd', '0812-8900-0027', 2020, 'Pemdigi', 'Anomali', '200', 368, 'Valid', 'Valid', 95, 1, '[SIMULASI ANOMALI CLOAKING] User-Agent Diff terdeteksi! Chrome menampilkan halaman SIP ENAK normal, sedangkan Googlebot menerima sisipan kata kunci judi online ("slot gacor maxwin 2026"). Segera eskalasi ke BEKASIKAB-CSIRT.', 'anomali_cloaking', '2026-12-23 08:14:00'),
(28, 6, 'SPMB (Sistem Penerimaan Murid Baru) / PPDB Online', 'https://spmb.bekasikab.go.id', 'Sistem informasi untuk pendaftaran dan penerimaan peserta didik baru secara online.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Rahmat Hidayat, M.Pd', '0812-8900-0028', 2021, 'Pemdigi', 'Online', '200', 281, 'Valid', 'Valid', 142, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(29, 6, 'Rapor Pendidikan', 'https://raporpendidikan.kemdikbud.go.id', 'Sistem Informasi satuan pendidikan berdasarkan asesmen dan survei nasional untuk pembenahan kualitas pendidikan.', 'Layanan Publik', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Rahmat Hidayat, M.Pd', '0812-8900-0029', 2022, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(30, 6, 'PIP (Program Indonesia Pintar) Sipintar', 'https://pip.kemdikbud.go.id', 'Sistem Informasi monitoring dan diseminasi penetapan serta penyaluran Program Indonesia Pintar (PIP).', 'Layanan Publik', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Rahmat Hidayat, M.Pd', '0812-8900-0030', 2020, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(31, 6, 'Dapodik (Data Pokok Pendidikan)', 'https://dapo.kemdikbud.go.id', 'Sistem Informasi manajemen Data Pokok Pendidikan mencakup sekolah, sarpras, siswa, pendidik, dan tenaga kependidikan.', 'Layanan Publik', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Rahmat Hidayat, M.Pd', '0812-8900-0031', 2018, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(32, 6, 'GETAK (CeGah Tangani Kekerasan)', 'https://getak.disdik.bekasikab.go.id', 'Sistem Informasi pelaporan dan penanganan kasus kekerasan terhadap peserta didik di lingkungan sekolah oleh TPPKSP dan Satgas PPKSP.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Nurmala Dewi, S.Pd', '0812-8900-0032', 2024, 'Pemdigi', 'Online', '200', 189, 'Valid', 'Valid', 68, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(33, 15, 'Ekir', NULL, 'Aplikasi mobile pelayanan uji berkala kendaraan secara online yang terintegrasi dengan Kementerian Perhubungan.', 'Layanan Publik', 'Non-Web', 'Desktop/Mobile', 'Aktif', 'Bambang Sutrisno', '0812-8900-0033', 2021, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi Non-Web (Desktop/Mobile). Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(34, 16, 'PENDAFTARAN KAPAL PERIKANAN ONLINE', 'https://kapalperikanan.kkp.go.id', 'Layanan pengajuan penerbitan buku kepemilikan perahu perikanan secara online.', 'Layanan Publik', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Yusuf Maulana, S.Pi', '0812-8900-0034', 2020, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(35, 16, 'e-pas kecil', 'https://epaskecil.dephub.go.id', 'Layanan pengajuan penerbitan dokumen pas perahu nelayan.', 'Layanan Publik', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Yusuf Maulana, S.Pi', '0812-8900-0035', 2020, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(36, 16, 'Portal Satu Data (Perikanan)', 'https://satudata.kkp.go.id', 'Portal data produksi budidaya, data produksi tangkap, dan pengolahan hasil perikanan.', 'Layanan Publik', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Yusuf Maulana, S.Pi', '0812-8900-0036', 2021, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(37, 16, 'SKP - ONLINE', 'https://skp-pdspkp.kkp.go.id', 'Layanan Kementerian Kelautan dan Perikanan untuk Sertifikat Kelayakan Pengolahan (SKP).', 'Layanan Publik', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Yusuf Maulana, S.Pi', '0812-8900-0037', 2021, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(38, 16, 'SIPKALI', 'https://sipkali.bekasikab.go.id', 'Penyedia informasi produksi perikanan Kabupaten Bekasi (budidaya, penangkapan, pengolahan), data UKM perikanan, uji kualitas air, dan pendampingan legalitas.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Yusuf Maulana, S.Pi', '0812-8900-0038', 2023, 'Pemdigi', 'Online', '200', 131, 'Valid', 'Valid', 182, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(39, 4, 'SIMPAD', 'https://simpad.bekasikab.go.id', 'Sistem aplikasi berbasis web sarana Wajib Pajak mendaftarkan, membayar, dan melaporkan kewajiban pajak daerah secara online.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Firdaus Hakim, S.E', '0812-8900-0039', 2020, 'Pemdigi', 'Online', '200', 148, 'Valid', 'Valid', 201, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(40, 2, 'OSS', 'https://oss.go.id', 'Sistem Perizinan Usaha Terintegrasi Secara Elektronik (Online Single Submission).', 'Layanan Publik', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Rina Marlina, S.E', '0812-8900-0040', 2019, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(41, 18, 'SIINas', 'https://siinas.kemenperin.go.id', 'Sistem Informasi Industri Nasional Kemenperin untuk pengelolaan dan penyebarluasan data informasi industri terintegrasi.', 'Layanan Publik', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Darmawan, S.T', '0812-8900-0041', 2019, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(42, 12, 'Sitangguh', 'https://sitangguh.bekasikab.go.id', 'Berfungsi sebagai perpustakaan digital yang menyediakan koleksi bacaan dalam bentuk digital/elektronik dan dapat diakses melalui perangkat komputer, tablet dan smartphone. iBekasiKab juga dapat memberikan akses peminjaman kepada pemustaka dan memiliki fitur review bagi buku yang telah dibaca.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Perlu Evaluasi', NULL, NULL, 2022, 'Pemdigi', 'Online', '200', 199, 'Valid', 'Valid', 108, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(43, 7, 'HFIS BPJS KESEHATAN', 'https://hfis.bpjs-kesehatan.go.id', 'Health Facilities Information System BPJS Kesehatan untuk pendaftaran, pelaporan, dan monitoring fasilitas kesehatan.', 'Layanan Publik', 'Aplikasi Pusat', 'Publik', 'Aktif', 'dr. Sinta Wulandari', '0812-8900-0043', 2019, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(44, 8, 'SIMRS KHANZA', NULL, 'Sistem Informasi Manajemen Rumah Sakit berbasis Desktop open source untuk operasional rumah sakit.', 'Layanan Publik', 'Non-Web', 'Desktop/Mobile', 'Aktif', 'dr. Rudi Hartono', '0812-8900-0044', 2019, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi Non-Web (Desktop/Mobile). Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(45, 10, 'SLiMS', 'https://slims.bekasikab.go.id', 'Sistem otomatisasi perpustakaan berbasis web untuk membantu mengelola koleksi bahan perpustakaan, layanan, dan administrasi secara efisien.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Kaji Konsolidasi', 'Lestari Putri, S.Sos', '0812-8900-0045', 2019, 'Pemdigi', 'Online', '200', 250, 'Valid', 'Valid', 165, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(46, 10, 'Inlislite', 'https://inlislite.bekasikab.go.id', 'Sistem otomatisasi perpustakaan berbasis web yang digunakan untuk membantu mengelola koleksi bahan perpustakaan, layanan, dan administrasi secara lebih efisien.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Kaji Konsolidasi', 'Lestari Putri, S.Sos', '0812-8900-0046', 2020, 'Pemdigi', 'Online', '200', 267, 'Valid', 'Valid', 184, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(47, 10, 'iBekasiKab', 'https://ibekasikab.bekasikab.go.id', 'Perpustakaan digital yang menyediakan koleksi bacaan elektronik melalui komputer, tablet, dan smartphone lengkap dengan fitur peminjaman dan review buku.', 'Layanan Publik', 'Lokal Pemkab', 'Publik', 'Aktif', 'Lestari Putri, S.Sos', '0812-8900-0047', 2021, 'Pemdigi', 'Online', '200', 284, 'Valid', 'Valid', 203, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(48, 19, 'SIPSAT BADAN PANGAN', 'https://sipsat.badanpangan.go.id', 'Portal Data Keamanan Pangan Segar Badan Pangan Nasional.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Sri Wahyuni, S.P', '0812-8900-0048', 2022, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(49, 19, 'PROYEKSI NERACA PANGAN BADAN PANGAN', 'https://neracapangan.badanpangan.go.id', 'Penginputan data proyeksi pangan untuk mengetahui kondisi ketahanan pangan nasional dan daerah.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Sri Wahyuni, S.P', '0812-8900-0049', 2022, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(50, 19, 'FSVA BADAN PANGAN', 'https://fsva.badanpangan.go.id', 'Peta Kerentanan dan Ketahanan Pangan Indonesia.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Sri Wahyuni, S.P', '0812-8900-0050', 2021, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(51, 19, 'SKPG BADAN PANGAN', 'https://skpg.badanpangan.go.id', 'Sistem Peringatan Dini Kerawanan Pangan dan Gizi (SKPG).', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Sri Wahyuni, S.P', '0812-8900-0051', 2021, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(52, 20, 'SIMFONI PPA', 'https://kekerasan.kemenpppa.go.id', 'Sistem Informasi Online Perlindungan Perempuan dan Anak Kemen PPPA untuk pencatatan, monitoring, dan evaluasi kasus kekerasan.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Ratna Sari, S.Psi', '0812-8900-0052', 2020, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(53, 20, 'Kabupaten Layak Anak (KLA)', 'https://kla.bekasikab.go.id', 'Sistem daring penginputan dan pengelolaan data dukung indikator Kabupaten Layak Anak dari setiap perangkat daerah Kabupaten Bekasi.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Aktif', 'Ratna Sari, S.Psi', '0812-8900-0053', 2022, 'Pemdigi', 'Online', '200', 226, 'Valid', 'Valid', 167, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(54, 1, 'MAIL BEKASIKAB', 'https://mail.bekasikab.go.id', 'Aplikasi E-Mail resmi Pemerintah Kabupaten Bekasi.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Aktif', 'Rendra Saputra, S.T', '0812-8900-0054', 2019, 'Pemdigi', 'Online', '200', 243, 'Valid', 'Valid', 186, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(55, 1, 'SPLP', 'https://splp.bekasikab.go.id', 'Sistem Penghubung Layanan Pemerintah Kabupaten Bekasi untuk mendaftarkan dan mengintegrasikan API setiap aplikasi daerah.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Aktif', 'Budi Santoso, M.Kom', '0812-8900-0055', 2024, 'Pemdigi', 'Online', '200', 260, 'Valid', 'Valid', 205, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(56, 1, 'BABA', 'https://baba.bekasikab.go.id', 'Platform resmi Diskominfosantik Kabupaten Bekasi untuk layanan pengajuan perangkat digital seperti aplikasi, email, cloud, dan sub-domain pemerintah daerah.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Aktif', 'Nadia Kusuma, S.T', '0812-8900-0056', 2023, 'Pemdigi', 'Online', '200', 277, 'Valid', 'Valid', 74, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(57, 1, 'SIMONAS', 'https://simonas.bekasikab.go.id', 'Sistem Informasi Keamanan Siber (portal informasi layanan keamanan siber dan BEKASIKAB-CSIRT).', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Perlu Evaluasi', 'Nadia Kusuma, S.T', '0812-8900-0057', 2022, 'Pemdigi', 'Offline', '404', 178, 'Valid', 'Valid', 110, 0, '[SIMULASI BROKEN LINK] HTTP 404 Not Found pada beberapa tab layanan utama SIMONAS. Perlu pembaruan routing & tautan Pemdigi.', 'broken_link', '2026-12-23 08:08:00'),
(58, 1, 'GITLAB', 'https://gitlab.bekasikab.go.id', 'Repositori kode sumber aplikasi internal Pemerintah Kabupaten Bekasi.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Intranet', 'Aktif', 'Budi Santoso, M.Kom', '0812-8900-0058', 2021, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi internal Intranet Pemda. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(59, 1, 'Monitoring JIPD', 'https://dashboard-jipd.bekasikab.go.id/', 'Dashboard monitoring Jaringan Intra Pemerintah Daerah (JIPD) Kabupaten Bekasi.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Perlu Evaluasi', 'Rendra Saputra, S.T', '0812-8900-0059', 2022, 'Pemdigi', 'Offline', '504', 0, 'Valid', 'Valid', 84, 0, '[SIMULASI DOWNTIME] HTTP 504 Gateway Timeout: dashboard Monitoring JIPD tidak merespons dalam batas waktu 10 detik.', 'down_503', '2026-12-23 08:10:00'),
(60, 21, 'AMI', 'https://ami.bekasikab.go.id', 'Aplikasi Manajemen Inovasi Kabupaten Bekasi untuk menghimpun data inovasi dari seluruh SKPD.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Perlu Evaluasi', 'Agus Pranoto, M.Si', '0812-8900-0060', 2021, 'Pemdigi', 'Anomali', '200', 412, 'Valid', 'Valid', 62, 1, '[SIMULASI ANOMALI DEFACEMENT] Perubahan tak sah pada judul halaman (<title>) & hash DOM Portal AMI disertai skrip redirect eksternal mencurigakan. Eskalasi ke BEKASIKAB-CSIRT.', 'anomali_defacement', '2026-12-23 08:15:00'),
(61, 1, 'GIS FIBEROPTIK', 'https://gis-fo.bekasikab.go.id', 'Sistem Informasi geografis pemantauan jaringan fiber optik Pemerintah Kabupaten Bekasi.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Aktif', 'Rendra Saputra, S.T', '0812-8900-0061', 2022, 'Pemdigi', 'Online', '200', 202, 'Valid', 'Valid', 169, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(62, 1, 'EKIN', 'https://ekin.bekasikab.go.id', 'E-Kinerja sistem evaluasi target kerja harian dan evaluasi hasil kerja harian pegawai non ASN pada Diskominfosantik Kabupaten Bekasi.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Perlu Evaluasi', 'Rizal Fauzi, S.Kom', '0812-8900-0062', 2021, 'Pemdigi', 'Online', '200', 219, 'Valid', 'Valid', 188, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(63, 1, 'Bekasikab Cloud', 'https://files.bekasikab.go.id', 'Layanan penyimpanan dan berbagi dokumen berbasis OwnCloud on-premise di server lokal Pemkab Bekasi.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Aktif', 'Rendra Saputra, S.T', '0812-8900-0063', 2022, 'Pemdigi', 'Online', '200', 236, 'Valid', 'Valid', 207, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(64, 2, 'MAIL BOSS', 'https://mail-boss.bekasikab.go.id', 'Layanan Email terintegrasi untuk operasional Aplikasi BOSS DPMPTSP.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Aktif', 'Fajar Pratama, S.Kom', '0812-8900-0064', 2021, 'Pemdigi', 'Online', '200', 253, 'Valid', 'Valid', 76, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(65, 21, 'SPSE', 'https://spse.inaproc.id/bekasikab', 'Sistem Pengadaan Secara Elektronik (SPSE) LPSE Kabupaten Bekasi untuk transparansi pengadaan barang dan jasa.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Wahyu Ramadhan, S.Kom', '0812-8900-0065', 2018, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(66, 5, 'SIKAKA', 'https://sikaka2.bekasikab.go.id/', 'Platform manajemen administrasi kepegawaian penyusunan Anjab (Analisis Jabatan), ABK (Analisis Beban Kerja), dan EVJAB (Evaluasi Jabatan) ASN.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Aktif', 'Dedi Kurniawan, S.Kom', '0812-8900-0066', 2021, 'Pemdigi', 'Online', '200', 127, 'Valid', 'Valid', 114, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(67, 1, 'SP4N LAPOR', 'https://www.lapor.go.id', 'Sistem Pengelolaan Pengaduan Pelayanan Publik Nasional - Layanan Aspirasi dan Pengaduan Online Rakyat.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Arief Budiman, S.Kom', '0812-8900-0067', 2019, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(68, 1, 'SATTE', 'https://tte.bekasikab.go.id/', 'Sistem Aplikasi Tandatangan Elektronik (SATTE) Pemkab Bekasi untuk penandatanganan dokumen digital resmi.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Aktif', 'Ilham Maulana, S.Kom', '0812-8900-0068', 2022, 'Pemdigi', 'Online', '200', 161, 'Valid', 'Valid', 152, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(69, 11, 'Siren', 'https://siren.bekasikab.go.id', 'Sistem Informasi Perencanaan Barang Milik Daerah (BMD) Kabupaten Bekasi.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Aktif', 'Heri Susanto, S.E', '0812-8900-0069', 2021, 'Pemdigi', 'Online', '200', 178, 'Valid', 'Valid', 171, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(70, 11, 'ATISISBADA', 'https://atisisbada.bekasikab.go.id', 'Sistem Aplikasi Persediaan Pemerintah Kabupaten Bekasi untuk pencatatan barang modal berupa mutasi masuk dan keluar serta pelaporan persediaan.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Kaji Konsolidasi', 'Heri Susanto, S.E', '0812-8900-0070', 2020, 'Pemdigi', 'Online', '200', 195, 'Valid', 'Valid', 190, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(71, 11, 'SIMBAPE', 'https://simbape.bekasikab.go.id', 'Sistem Aplikasi Persediaan Pemerintah Kabupaten Bekasi untuk pengelolaan barang persediaan berupa mutasi masuk dan keluar serta pelaporan persediaan.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Kaji Konsolidasi', 'Heri Susanto, S.E', NULL, 2021, 'Pemdigi', 'Online', '200', 212, 'Valid', 'Valid', 209, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(72, 21, 'SIPD', 'https://sipd-ri.kemendagri.go.id', 'Sistem Informasi Pemerintahan Daerah untuk pengelolaan informasi pembangunan daerah dan keuangan daerah.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Agus Pranoto, M.Si', '0812-8900-0072', 2020, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(73, 5, 'Sistem Informasi Aparatur Sipil Negara (SIASN)', 'https://siasn-instansi.bkn.go.id', 'Aplikasi BKN yang bertujuan mengintegrasikan data Perencanaan Kebutuhan ASN.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Perlu Evaluasi', 'Dedi Kurniawan, S.Kom', '0812-8900-0073', 2022, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(74, 5, 'SIASN', 'https://siasn-instansi.bkn.go.id', 'Aplikasi berbasis web yang dikembangkan BKN untuk mengelola data dan informasi Aparatur Sipil Negara (ASN) di Indonesia.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Perlu Evaluasi', 'Dedi Kurniawan, S.Kom', '0812-8900-0074', 2022, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(75, 5, 'BISMA', 'https://bisma.bekasikab.go.id', 'Bekasi Integrated System Management ASN, sistem manajemen kepegawaian digital ASN di lingkungan Pemkab Bekasi.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Aktif', 'Dedi Kurniawan, S.Kom', '0812-8900-0075', 2023, 'Pemdigi', 'Online', '200', 280, 'Valid', 'Valid', 135, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(76, 5, 'SIKAWAN', 'https://sikawan.bekasikab.go.id', 'Aplikasi pegawai ASN Kabupaten Bekasi untuk menentukan target kerja harian dan penginputan hasil kerja yang dipantau dan dievaluasi pimpinan.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Kaji Konsolidasi', 'Dedi Kurniawan, S.Kom', '0812-8900-0076', 2022, 'Pemdigi', 'Online', '200', 137, 'Valid', 'Valid', 154, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(77, 17, 'Dapobud', 'https://dapobud.bekasikab.go.id', 'Berfungsi sebagai sistem otomatisasi perpustakaan dan berbasis web yang digunakan untuk membantu dalam mengelola koleksi bahan perpustakaan, layanan dan administrasi secara lebih efisien.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Perlu Evaluasi', NULL, NULL, 2022, 'Pemdigi', 'Online', '200', 154, 'Valid', 'Valid', 173, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(78, 17, 'Perbud dalam Angka', 'https://perbud.bekasikab.go.id', 'Sistem informasi dan inventarisasi data kebudayaan pada daerah kabupaten/kota.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Aktif', 'M. Iqbal, S.Pd', NULL, 2023, 'Pemdigi', 'Online', '200', 171, 'Valid', 'Valid', 192, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(79, 6, 'Akun belajar.id', 'https://belajar.id', 'Sistem informasi pengajuan/pembuatan akun belajar.id bagi Dinas, pendidik, tenaga kependidikan, dan peserta didik Kemdikbudristek.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Rahmat Hidayat, M.Pd', '0812-8900-0079', 2021, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(80, 6, 'Portal Layanan Program GTK Kemendikdasmen', 'https://gtk.belajar.kemdikbud.go.id', 'Portal SIMPKB, Uji Kompetensi, PPG, Guru Penggerak, Sekolah Penggerak, dan Diklat GTK Kemendikdasmen.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Rahmat Hidayat, M.Pd', '0812-8900-0080', 2020, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(81, 6, 'SIM ANTUN (Sistem Informasi Manajemen Aneka Tunjangan)', 'https://simantun.kemdikbud.go.id', 'Sistem informasi yang memuat informasi manajemen aneka tunjangan guru dan tenaga kependidikan.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Kaji Konsolidasi', 'Rahmat Hidayat, M.Pd', '0812-8900-0081', 2020, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(82, 6, 'SIMTUN GTK (Sistem Informasi Manajemen Tunjangan Guru dan Tenaga Kependidikan)', 'https://simtun.kemdikbud.go.id', 'Sistem informasi manajemen tunjangan guru dan tenaga kependidikan.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Kaji Konsolidasi', 'Rahmat Hidayat, M.Pd', '0812-8900-0082', 2020, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(83, 6, 'Dashboard Sulingjar (Survei Lingkungan Belajar)', 'https://dashboardslb.kemdikbud.go.id', 'Sistem Informasi Survei Lingkungan Belajar (Sulingjar) bagi kepala sekolah dan guru.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Rahmat Hidayat, M.Pd', '0812-8900-0083', 2022, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(84, 6, 'Dashboard Ijazah', 'https://ijazah.data.kemdikbud.go.id', 'Sistem Informasi pengelolaan, verifikasi, dan validasi data induk ijazah jenjang pendidikan dasar dan menengah.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Rahmat Hidayat, M.Pd', '0812-8900-0084', 2022, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(85, 6, 'ARKAS BOS (Aplikasi Rencana Kegiatan dan Anggaran Sekolah)', 'https://arkas.kemdikbud.go.id', 'Sistem Informasi perencanaan, penganggaran, pelaksanaan, dan pertanggungjawaban dana BOS satuan pendidikan.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Rahmat Hidayat, M.Pd', '0812-8900-0085', 2020, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(86, 6, 'Pusdatin Kemdikbudristek', 'https://vervalpd.data.kemdikbud.go.id', 'Sistem Informasi verifikasi dan validasi data satuan pendidikan, peserta didik, PTK, serta Anak Tidak Sekolah (ATS).', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Rahmat Hidayat, M.Pd', '0812-8900-0086', 2020, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(87, 21, 'SIMAK', 'https://simak.bekasikab.go.id', 'Sistem Informasi penyusunan, pelaporan, dan evaluasi Laporan Keterangan Pertanggungjawaban (LKPJ).', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Aktif', 'Agus Pranoto, M.Si', '0812-8900-0087', 2021, 'Pemdigi', 'Online', '200', 164, 'Valid', 'Valid', 63, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(88, 12, 'Aplikasi Elegan (Elektronik Logistik dan Peralatan)', 'https://elegan.bpbd.bekasikab.go.id', 'Berfungsi sebagai sistem otomatisasi perpustakaan berbasis web yang digunakan untuk membantu mengelola koleksi bahan perpustakaan, layanan dan administrasi secara lebih efisien.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Perlu Evaluasi', NULL, NULL, 2022, 'Pemdigi', 'Online', '200', 181, 'Valid', 'Valid', 82, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(89, 7, 'PELITA KESMAS', 'https://pelitakesmas.kemkes.go.id', 'Sistem pemantauan dan pelaporan kasus gizi buruk pada balita rawat jalan maupun rawat inap di Puskesmas dan Rumah Sakit.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'dr. Sinta Wulandari', '0812-8900-0089', 2021, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(90, 7, 'eBLUD', 'https://eblud.kemendagri.go.id', 'Aplikasi web input penatausahaan dan laporan keuangan Badan Layanan Umum Daerah (BLUD).', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'dr. Sinta Wulandari', '0812-8900-0090', 2021, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(91, 8, 'RS ONLINE & SIRS ONLINE', 'https://sirs.kemkes.go.id', 'Sistem pelaporan berbasis web rumah sakit untuk melaporkan data dan informasi kepada Kementerian Kesehatan.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'dr. Rudi Hartono', '0812-8900-0091', 2019, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(92, 7, 'SIHEPI', 'https://sihepi.kemkes.go.id', 'Aplikasi web pencatatan dan pelaporan kasus penyakit hepatitis dan infeksi saluran pencernaan.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'dr. Sinta Wulandari', '0812-8900-0092', 2021, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(93, 7, 'SITB', 'https://sitb.id', 'Sistem Informasi Tuberkulosis untuk pencatatan dan pelaporan kasus TB.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'dr. Sinta Wulandari', '0812-8900-0093', 2020, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(94, 8, 'VCLAIM BPJS', 'https://vclaim.bpjs-kesehatan.go.id', 'Aplikasi web BPJS Kesehatan untuk pembuatan Surat Eligibilitas Peserta (SEP) pasien BPJS di rumah sakit.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'dr. Rudi Hartono', '0812-8900-0094', 2019, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(95, 7, 'SIHA', 'https://siha.kemkes.go.id', 'Sistem Informasi HIV/AIDS, database pasien HIV mulai dari skrining hingga pengobatan.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'dr. Sinta Wulandari', '0812-8900-0095', 2019, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(96, 8, 'APOTEK-BPJS', 'https://apotek.bpjs-kesehatan.go.id', 'Aplikasi berbasis web untuk proses penagihan klaim obat BPJS Kesehatan.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'dr. Rudi Hartono', '0812-8900-0096', 2020, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(97, 7, 'E-MONEV OBAT', 'https://monevkatalogobat.kemkes.go.id', 'Sistem Pelaporan Rencana Kebutuhan Obat (RKO) Tahunan.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'dr. Sinta Wulandari', '0812-8900-0097', 2020, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(98, 7, 'SIPNAP', 'https://sipnap.kemkes.go.id', 'Sistem Pelaporan Narkotika dan Psikotropika.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'dr. Sinta Wulandari', '0812-8900-0098', 2019, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(99, 7, 'SISDMK', 'https://sisdmk.kemkes.go.id', 'Sistem Informasi Sumber Daya Manusia Kesehatan Kemenkes untuk mengelola data tenaga kesehatan dan faskes.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'dr. Sinta Wulandari', '0812-8900-0099', 2020, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL),
(100, 8, 'EKIN', 'https://ekin-rsud.bekasikab.go.id', 'Aplikasi pegawai Non ASN RSUD Cabangbungin untuk menentukan target kerja harian dan evaluasi hasil kerja oleh pimpinan.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Perlu Evaluasi', 'dr. Rudi Hartono', NULL, 2022, 'Pemdigi', 'Online', '200', 225, 'Valid', 'Valid', 160, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(101, 10, 'Silat', 'https://silat.bekasikab.go.id', 'Sistem Informasi Layanan Arsip Terpadu yang dikembangkan Pemerintah Kabupaten Bekasi untuk akses digital arsip daerah.', 'Administrasi Pemerintahan', 'Lokal Pemkab', 'Publik', 'Aktif', 'Lestari Putri, S.Sos', '0812-8900-0101', 2022, 'Pemdigi', 'Online', '200', 242, 'Valid', 'Valid', 179, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, respons Chrome dan Googlebot identik.', 'normal', '2026-12-23 08:00:00'),
(102, 10, 'Srikandi', 'https://srikandi.arsip.go.id', 'Sistem Informasi Kearsipan Dinamis Terintegrasi (SRIKANDI) dari ANRI untuk digitalisasi pengelolaan arsip dinamis pemerintahan.', 'Administrasi Pemerintahan', 'Aplikasi Pusat', 'Publik', 'Aktif', 'Lestari Putri, S.Sos', '0812-8900-0102', 2022, 'Pemdigi', 'Dikecualikan', NULL, 0, 'N/A', 'N/A', NULL, 0, 'Aplikasi dikelola pemerintah pusat/kementerian. Dikecualikan dari pemindaian HTTP eksternal AppPulse.', 'excluded', NULL);

-- ----------------------------------------------------------------------------
-- 4. Tabel log_pemantauan (24 Riwayat Pemindaian Multi-Lapis)
-- ----------------------------------------------------------------------------
CREATE TABLE `log_pemantauan` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `aplikasi_id` INT UNSIGNED NOT NULL,
  `waktu_cek` DATETIME NOT NULL,
  `status_hasil` ENUM('Online', 'Offline', 'Anomali', 'SSL Kritis', 'Dikecualikan') NOT NULL,
  `http_code` VARCHAR(20) NULL,
  `latensi_ms` INT UNSIGNED NOT NULL DEFAULT 0,
  `dns_status` ENUM('Valid', 'NXDOMAIN', 'N/A') NOT NULL DEFAULT 'Valid',
  `ssl_sisa_hari` INT NULL,
  `user_agent_diff` TINYINT(1) NOT NULL DEFAULT 0,
  `catatan_teknis` TEXT NOT NULL,
  `dipicu_oleh` VARCHAR(80) NOT NULL DEFAULT 'Sistem Otomatis',
  PRIMARY KEY (`id`),
  KEY `idx_log_aplikasi_waktu` (`aplikasi_id`, `waktu_cek`),
  KEY `idx_log_status` (`status_hasil`),
  CONSTRAINT `fk_log_aplikasi` FOREIGN KEY (`aplikasi_id`) REFERENCES `aplikasi` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `log_pemantauan` (`aplikasi_id`, `waktu_cek`, `status_hasil`, `http_code`, `latensi_ms`, `dns_status`, `ssl_sisa_hari`, `user_agent_diff`, `catatan_teknis`, `dipicu_oleh`) VALUES
(14, '2026-12-21 08:00:00', 'Online',     '200', 142, 'Valid', 165, 0, 'HTTP 200 OK. Bebunge V2 respons normal, DNS valid, Chrome vs Googlebot identik.', 'Penjadwalan Berkala'),
(14, '2026-12-23 08:00:00', 'Online',     '200', 136, 'Valid', 163, 0, 'HTTP 200 OK. DNS valid, sertifikat SSL aktif, layanan publik stabil.', 'Penjadwalan Berkala'),

(10, '2026-12-22 09:00:00', 'Online',     '200', 180, 'Valid', 100, 0, 'HTTP 200 OK. Portal MPP Kabupaten Bekasi berjalan normal.', 'Operator DPMPTSP'),
(10, '2026-12-23 08:00:00', 'Online',     '200', 172, 'Valid', 99,  0, 'HTTP 200 OK. Booking layanan MPP aktif tanpa anomali.', 'Penjadwalan Berkala'),

(12, '2026-12-22 10:15:00', 'Online',     '200', 214, 'Valid', 88,  0, 'HTTP 200 OK. BOSS DPMPTSP stabil.', 'Operator DPMPTSP'),
(12, '2026-12-23 08:00:00', 'Online',     '200', 208, 'Valid', 87,  0, 'HTTP 200 OK. Layanan perizinan Non-OSS responsif.', 'Penjadwalan Berkala'),

(5,  '2026-12-22 13:10:00', 'Online',     '200', 298, 'Valid', 79,  0, 'HTTP 200 OK. Latensi WMTV meningkat saat siaran langsung.', 'Penjadwalan Berkala'),
(5,  '2026-12-23 08:09:00', 'Offline',    '503', 0,   'Valid', 78,  0, '[SIMULASI DOWNTIME] HTTP 503 Service Unavailable: backend server WMTV tidak tersedia.', 'Penjadwalan Berkala'),

(6,  '2026-12-22 08:00:00', 'SSL Kritis', '200', 220, 'Valid', 10,  0, '[SIMULASI SSL EXPIRING] Masa aktif SSL Sidamentel tersisa 10 hari.', 'Penjadwalan Berkala'),
(6,  '2026-12-23 08:12:00', 'SSL Kritis', '200', 214, 'Valid', 9,   0, '[SIMULASI SSL EXPIRING] Layanan aktif (HTTP 200), namun sertifikat SSL/TLS tersisa 9 hari.', 'Penjadwalan Berkala'),

(13, '2026-12-23 08:11:00', 'SSL Kritis', '200', 224, 'Valid', 12,  0, '[SIMULASI SSL EXPIRING] Sertifikat SSL/TLS PMD DPMPTSP akan kedaluwarsa dalam 12 hari.', 'Operator DPMPTSP'),

(23, '2026-12-22 09:30:00', 'SSL Kritis', '200', 252, 'Valid', -13, 0, '[SIMULASI SSL EXPIRED] Sertifikat SSL Simpum kedaluwarsa (-13 hari).', 'Penjadwalan Berkala'),
(23, '2026-12-23 08:13:00', 'SSL Kritis', '200', 246, 'Valid', -14, 0, '[SIMULASI SSL EXPIRED] Sertifikat SSL/TLS telah kedaluwarsa 14 hari lalu (NET::ERR_CERT_DATE_INVALID).', 'Penjadwalan Berkala'),

(27, '2026-12-21 10:00:00', 'Online',     '200', 215, 'Valid', 97,  0, 'HTTP 200 OK. SIP ENAK masih normal, Chrome vs Googlebot identik.', 'Penjadwalan Berkala'),
(27, '2026-12-22 20:15:00', 'Anomali',    '200', 380, 'Valid', 96,  1, '[SIMULASI ANOMALI CLOAKING] Googlebot menerima payload SEO poisoning judi online pada SIP ENAK.', 'Tim BEKASIKAB-CSIRT'),
(27, '2026-12-23 08:14:00', 'Anomali',    '200', 368, 'Valid', 95,  1, '[SIMULASI ANOMALI CLOAKING] User-Agent Diff terdeteksi antara Chrome vs Googlebot ("slot gacor maxwin 2026").', 'Penjadwalan Berkala'),

(57, '2026-12-21 15:20:00', 'Online',     '200', 190, 'Valid', 112, 0, 'HTTP 200 OK. Portal SIMONAS normal sebelum pembaruan rute.', 'Penjadwalan Berkala'),
(57, '2026-12-22 16:40:00', 'Offline',    '404', 174, 'Valid', 111, 0, '[SIMULASI BROKEN LINK] Beberapa tab layanan SIMONAS mengembalikan HTTP 404 Not Found.', 'Super Admin Diskominfosantik'),
(57, '2026-12-23 08:08:00', 'Offline',    '404', 178, 'Valid', 110, 0, '[SIMULASI BROKEN LINK] HTTP 404 Not Found pada endpoint layanan utama SIMONAS.', 'Penjadwalan Berkala'),

(59, '2026-12-22 14:00:00', 'Online',     '200', 245, 'Valid', 85,  0, 'HTTP 200 OK. Dashboard Monitoring JIPD masih merespons.', 'Penjadwalan Berkala'),
(59, '2026-12-23 08:10:00', 'Offline',    '504', 0,   'Valid', 84,  0, '[SIMULASI DOWNTIME] HTTP 504 Gateway Timeout pada Monitoring JIPD.', 'Penjadwalan Berkala'),

(60, '2026-12-22 11:45:00', 'Online',     '200', 255, 'Valid', 63,  0, 'HTTP 200 OK. Portal AMI dalam kondisi wajar.', 'Penjadwalan Berkala'),
(60, '2026-12-23 08:15:00', 'Anomali',    '200', 412, 'Valid', 62,  1, '[SIMULASI ANOMALI DEFACEMENT] Perubahan judul halaman & skrip redirect eksternal pada AMI.', 'Tim BEKASIKAB-CSIRT'),

(70, '2026-12-23 08:00:00', 'Online',     '200', 226, 'Valid', 118, 0, 'HTTP 200 OK. ATISISBADA normal; masuk kajian konsolidasi SPBE bersama SIMBAPE.', 'Super Admin Diskominfosantik');

-- ----------------------------------------------------------------------------
-- 5. Tabel tiket_insiden (7 Tiket Eskalasi Awal merujuk ID tepat 102 layanan)
-- ----------------------------------------------------------------------------
CREATE TABLE `tiket_insiden` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `kode_tiket` VARCHAR(30) NOT NULL,
  `aplikasi_id` INT UNSIGNED NOT NULL,
  `jenis_insiden` ENUM('Downtime', 'SSL Kedaluwarsa', 'Anomali Keamanan', 'Broken Link', 'Audit Data') NOT NULL,
  `prioritas` ENUM('Tinggi', 'Sedang', 'Rendah') NOT NULL DEFAULT 'Sedang',
  `tujuan_eskalasi` ENUM('PIC OPD', 'BEKASIKAB-CSIRT', 'Admin Pemdigi') NOT NULL DEFAULT 'PIC OPD',
  `status_tiket` ENUM('Terbuka', 'Ditindaklanjuti', 'Selesai') NOT NULL DEFAULT 'Terbuka',
  `ringkasan_temuan` TEXT NOT NULL,
  `catatan_tindak_lanjut` TEXT NULL,
  `dibuat_oleh` INT UNSIGNED NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_tiket_kode` (`kode_tiket`),
  KEY `idx_tiket_aplikasi` (`aplikasi_id`),
  KEY `idx_tiket_status` (`status_tiket`),
  KEY `idx_tiket_eskalasi` (`tujuan_eskalasi`),
  CONSTRAINT `fk_tiket_aplikasi` FOREIGN KEY (`aplikasi_id`) REFERENCES `aplikasi` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_tiket_user` FOREIGN KEY (`dibuat_oleh`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `tiket_insiden` (
  `kode_tiket`, `aplikasi_id`, `jenis_insiden`, `prioritas`, `tujuan_eskalasi`,
  `status_tiket`, `ringkasan_temuan`, `catatan_tindak_lanjut`, `dibuat_oleh`
) VALUES
('INC-2026-001', 27, 'Anomali Keamanan', 'Tinggi', 'BEKASIKAB-CSIRT', 'Ditindaklanjuti',
 'Terdeteksi anomali cloaking pada SIP ENAK (Disdik): User-Agent Googlebot menampilkan kata kunci judi online tersembunyi.',
 'Tim BEKASIKAB-CSIRT sedang melakukan audit file .htaccess dan direktori publik bersama admin server Disdik.', 1),

('INC-2026-002', 60, 'Anomali Keamanan', 'Tinggi', 'BEKASIKAB-CSIRT', 'Terbuka',
 'Perubahan judul halaman (<title>) & skrip redirect eksternal mencurigakan pada Portal AMI (Bappeda/Diskominfosantik).',
 NULL, 2),

('INC-2026-003', 13, 'SSL Kedaluwarsa', 'Tinggi', 'PIC OPD', 'Ditindaklanjuti',
 'Sertifikat SSL/TLS portal PMD DPMPTSP akan kedaluwarsa dalam 12 hari lagi.',
 'Operator DPMPTSP telah mengajukan pembaruan sertifikat SSL melalui layanan BABA Diskominfosantik.', 3),

('INC-2026-004', 5, 'Downtime', 'Tinggi', 'PIC OPD', 'Terbuka',
 'Portal streaming WMTV mengembalikan HTTP 503 Service Unavailable sejak pemindaian pagi.',
 NULL, 1),

('INC-2026-005', 59, 'Downtime', 'Tinggi', 'PIC OPD', 'Terbuka',
 'Dashboard Monitoring JIPD mengalami HTTP 504 Gateway Timeout saat pemindaian berkala.',
 NULL, 1),

('INC-2026-006', 57, 'Broken Link', 'Sedang', 'Admin Pemdigi', 'Terbuka',
 'Beberapa tab layanan pada SIMONAS mengembalikan HTTP 404 Not Found. Perlu sinkronisasi URL di katalog Pemdigi.',
 NULL, 1),

('INC-2026-007', 42, 'Audit Data', 'Sedang', 'Admin Pemdigi', 'Terbuka',
 'Deskripsi aplikasi Sitangguh (BPBD) di katalog Pemdigi salah copy-paste teks perpustakaan digital iBekasiKab (serta temuan serupa pada Dapobud & Aplikasi Elegan).',
 NULL, 1);

-- ----------------------------------------------------------------------------
-- 6. Tabel audit_logs (Jejak Aktivitas Tata Kelola)
-- ----------------------------------------------------------------------------
CREATE TABLE `audit_logs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NULL,
  `aksi` VARCHAR(80) NOT NULL,
  `entitas` VARCHAR(80) NOT NULL,
  `keterangan` TEXT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_audit_user` (`user_id`),
  KEY `idx_audit_created` (`created_at`),
  CONSTRAINT `fk_audit_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `audit_logs` (`user_id`, `aksi`, `entitas`, `keterangan`) VALUES
(1, 'INIT_KATALOG', 'aplikasi', 'Sinkronisasi lengkap 102 layanan katalog Pemdigi (47 Layanan Publik + 55 Administrasi Pemerintahan) lintas 21 OPD Kabupaten Bekasi.'),
(1, 'RUN_SCAN', 'log_pemantauan', 'Pemindaian massal web lokal Pemkab selesai: terdeteksi 2 Anomali, 3 Offline/Broken Link, dan 3 SSL Kritis.'),
(1, 'CREATE_TICKET', 'tiket_insiden', 'Membuat tiket eskalasi INC-2026-001 (Anomali Keamanan) ke BEKASIKAB-CSIRT untuk SIP ENAK.'),
(2, 'UPDATE_TICKET', 'tiket_insiden', 'Tim BEKASIKAB-CSIRT mengubah status tiket INC-2026-001 menjadi Ditindaklanjuti.'),
(3, 'UPDATE_TICKET', 'tiket_insiden', 'Operator DPMPTSP menindaklanjuti tiket INC-2026-003 (SSL PMD DPMPTSP sisa 12 hari).'),
(1, 'CREATE_TICKET', 'tiket_insiden', 'Membuat tiket INC-2026-007 (Audit Data) ke Admin Pemdigi terkait salah deskripsi Sitangguh, Dapobud, dan Aplikasi Elegan.');