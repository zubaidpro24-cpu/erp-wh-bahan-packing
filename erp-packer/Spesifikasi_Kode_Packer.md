# Spesifikasi Alur Gudang + Kode Packer (WMS NaturaNest)

Sumber: Flowchart_Alur_Packing.pdf, ditambah keputusan alur terbaru: pembagian packer otomatis saat Atur Kirim, admin hanya cetak resi dan packing list, scan barang keluar sebagai proses terakhir, dan pantauan kinerja admin, picker, packer.
Prototipe berfungsi ada di artifact terpisah; skema database ada di `schema.sql`.

## 1. Alur lengkap

| # | Tahap | Pelaku | Menu | Hasil di sistem |
|---|---|---|---|---|
| 1 | Atur Kirim | Admin | Atur Kirim (menu lama, diubah) | Tiap resi otomatis dibagi ke satu packer. `resi_tugas` dibuat, status `dibagi` |
| 2 | Cetak label + lembar ambil | Admin | Cetak Label (menu lama, tampilan tetap seperti ERP) | Kode packer tercetak di pojok label. Tiap kali cetak membuat satu tugas ambil (`pl_no-Cnn`) untuk satu picker. Status `dicetak` |
| 3 | Ambil barang | Picker | Ambil Barang (baru) | Picker menyelesaikan satu tugas ambil (satu lembar ambil). Status `picked` |
| 4 | Packing | Packer | Packing (baru) | Packer mengambil resi miliknya, packing dan lakban, tanpa cek ulang. Status `packed` |
| 5 | Scan barang keluar | Packer (resi miliknya sendiri) | Scan (menu lama, diubah) | Hanya resi berstatus `packed` yang boleh keluar. Status `keluar` |

Admin tidak lagi membagi pekerjaan secara manual. Kode packer sudah ada di resi sejak dicetak, jadi tidak perlu ditulis atau distempel tangan.

## 2. Pembagian otomatis saat Atur Kirim
- Dijalankan di dalam transaksi yang sama dengan Atur Kirim.
- Untuk tiap resi, pilih packer aktif yang hadir hari ini dengan nilai terkecil dari `beban / bobot`.
  - `beban` = jumlah resi (atau jumlah pcs, sesuai pengaturan) milik packer itu yang belum selesai packing, termasuk yang baru dibagi.
  - `bobot` default 1. Packer baru atau yang sedang menangani tugas lain bisa diberi bobot lebih kecil.
  - Seri dipecah dengan kode packer terkecil.
- Pengaturan: metode beban (resi atau pcs), hanya packer hadir, bobot per packer.
- Kunci baris packer saat membagi (`select ... for update`) agar dua admin yang bersamaan tidak saling menimpa.
- Packer yang tidak hadir tidak menerima resi baru. Resi yang sudah dibagi bisa dipindahkan lewat tindakan "Pindahkan" oleh supervisor (dicatat di audit).

## 3. Cetak Label (admin) - mengikuti halaman ERP yang sudah ada
- **Process List (PL) dibuat per packer** saat Atur Kirim (format `PL-YYYYMMDD-NNNNNN`). Satu kali Atur Kirim menghasilkan satu PL untuk tiap packer yang kebagian resi, misalnya 4 packer = 4 PL. Kolom baru `pl_no` di `resi_tugas`.
- Halaman Cetak Label tetap: banner "N pesanan belum diatur pengirimannya" dengan tombol Atur Kirim, tab Daftar dan Antrean.
  - **Daftar**: PL dikelompokkan per kali Atur Kirim (waktu, admin, jumlah PL dan pesanan). Tiap PL tampil sebagai satu baris: kode packer besar, nomor PL, nama packer, status, **bar progres cetak** (hijau = sudah dicetak, kuning = belum) dan tanda "belum dicetak N". Filter Semua, Siap Cetak, Sedang Cetak, Selesai Cetak. Status PL dari jumlah label yang sudah dicetak (0 = Siap, sebagian = Sedang, semua = Selesai).
  - **Antrean** (PL terpilih): kode packer, nomor PL, Gudang, jumlah pesanan, pembuat PL, picker, Progres Ambil, dan bar progres cetak. Tombol **Cetak Label** (semua label yang belum dicetak), **Cetak Lembar** (lembar kerja ambil barang A4 milik packer itu), cetak terpilih, dan Cetak Ulang per baris.
  - Tabel: Pesanan & Resi, Status & Sumber, Batas Kirim, Aksi.
- **Cetak dikelompokkan per SKU** (tidak mengubah pembagian packer): di dalam satu PL (satu packer), resi dengan isi sama dijadikan **satu grup cetak**. Kunci grup = daftar `SKU x qty` isi resi (diurutkan). Contoh: 10 resi berisi `NAT-200-GR-5018 x1` milik packer A jadi satu baris "Jumlah resi 10". Bundling dikelompokkan dengan cara yang sama (kunci dari SKU komponen, dengan keterangan "Paket BND-..."). SKU dan qty diambil dari item pesanan, tidak dikarang ulang.
  - Setiap baris grup menampilkan: SKU x qty per resi, jumlah resi, bar progres cetak grup (hijau sudah, kuning belum), tanda "belum dicetak N", status grup (Siap / Sedang / Selesai Cetak), tombol **Cetak N label** (satu klik untuk semua resi grup) dan **Lihat resi** (daftar resi, pesanan, toko, batas kirim, dan Cetak / Cetak ulang per resi). Ada checkbox per grup untuk Cetak terpilih.
  - Label keluar **berurutan per grup** (grup terbesar dulu), sehingga label SKU yang sama menumpuk berdekatan dan memudahkan packer. Label fisik tetap satu per resi, memuat SKU tiap item, nomor pesanan, dan kode packer.
  - Hitungan dan bar progres di tingkat PL dalam satuan label (resi), ditambah jumlah grup SKU. Lembar ambil (A4) sudah mengagregasi per SKU.
- **Tugas ambil per kali cetak**: setiap kali admin menekan Cetak (satu grup, beberapa grup, terpilih, atau semua), sistem membuat satu tugas ambil dengan `batch_no` = `pl_no` + `-C01`, `-C02`, dst. Tiap tugas ambil ditetapkan ke satu picker (antrean paling sedikit) dan memuat hanya resi yang baru dicetak itu. Picker menerima kartu ambil per tugas (SKU dijumlahkan, jumlah grup SKU, jumlah resi), lalu menekan Selesai ambil untuk tugas itu saja. Lembar ambil (A4) juga per tugas ambil. Satu PL tetap satu packer, tapi bisa punya beberapa tugas ambil dan beberapa picker. Cetak ulang tidak membuat tugas ambil baru.
- Perubahan dari ERP lama: PL dipecah per packer, kode packer tercetak di label, dan ada bar progres cetak. Pembagian packer di Atur Kirim tidak berubah.
- Cetak ulang tidak mengubah kode packer atau picker.

### 3.1 Label kolam resi (baru di Cetak Label)
- Tombol "Cetak Label Kolam Resi" di halaman Process List. Satu label dibuat untuk tiap kolam (satu kali cetak, nomor `PL-...-Cnn`), berisi nomor kolam, kode packer besar, nama picker, jumlah resi, pcs, grup SKU, dan barcode nomor kolam.
- Fungsi label: (1) picker scan label saat selesai ambil barang, kolam langsung berstatus `picked`. Picker hanya bisa scan kolam yang ditugaskan padanya. (2) packer scan label untuk packing semua resi di kolam itu. Packer lain yang membantu juga scan label yang sama (pengambilalihan, bagian 5).
- Waktu cetak label kolam dicatat (`batch_pick.label_dicetak_at`). Barcode memakai Code 128 dari `batch_no`.
- Endpoint: GET /wms/kolam/:batch_no/label (data cetak), POST /wms/ambil-kolam {batch_no} untuk scan picker.

## 4. Picking
- Picker memilih namanya dan melihat Process List miliknya.
- Tombol "Selesai ambil" mengubah semua resi di lembar ambil menjadi `picked`. Packer baru bisa packing resi yang sudah `picked`.

## 5. Packing per kolam resi (packer)
- Kolam resi = satu Process List (PL) milik satu packer, hasil pembagian otomatis di Atur Kirim.
- Packer scan nomor PL (atau tekan tombol di kolam). Semua resi di PL itu yang berstatus `picked` menjadi `packed` sekaligus, satu transaksi, dengan log packing per resi (`packer_id`, waktu) untuk rekap dan reward. Tidak ada cek ulang isi.
- Resi yang belum diambil picker tidak ikut dan tetap menunggu.
- Mengambil bagian packer lain: packer lain scan PL itu. Resi yang `picked` pindah ke kode packer yang scan (`resi_tugas.packer_id` berubah, `diambil_dari` terisi) lalu dipacking atas namanya. Perpindahan tercatat di `scan_kolam_log.dari_packer`. Resi yang sudah dipacking tidak berpindah. Kesalahan setelah itu dihitung ke packer yang mengerjakan.
- Endpoint: POST /wms/packing-kolam {pl_no}. Kode packer dari sesi login. Respons: jumlah resi, dan dari packer mana bila diambil alih.
- Halaman Dus Produk Tunggal disembunyikan dari menu. Logika dus (`qty_sisa`, status `periksa`) tetap berjalan di server saat resi dipacking.

## 6. Scan Barang Keluar (packer, per resi)
Tetap per resi. Hanya packer yang mengerjakan packing resi itu (kode di `resi_tugas.packer_id`) yang bisa scan keluar. Resi packer lain, atau yang belum dipacking, ditolak.

## 7. Pantauan Gudang (admin, picker, packer)
Filter: hari ini, 7 hari, bulan ini.
- **Alur saat ini**: jumlah resi per status (dibagi, dicetak, picked, packed, keluar).
- **Admin**: resi diatur kirim dan resi dicetak.
- **Picker**: resi dan pcs diambil, rata-rata menit per resi, antrean sekarang.
- **Packer**: paket dipacking, rata-rata detik per paket, persen kesalahan (bulan ini), antrean sekarang, jumlah sudah scan keluar dan yang masih menunggu scan.
- **Beban kerja**: antrean per packer per tahap, dengan peringatan jika selisih antar packer besar (terbanyak lebih dari 1,5 kali tersedikit).
- **Throughput per jam**: grafik resi per jam per peran untuk hari ini.

### 7.1 Tab Laporan (harian dan bulanan)
Tab baru di Aktivitas Petugas Gudang. Pilih jenis laporan (Harian atau Bulanan), tanggal atau bulan (dengan tombol sebelumnya dan berikutnya), dan peran (Packer, Picker, Admin). Isinya, berurutan:
1. **Ringkasan kalimat dan tile**: total, rata-rata, kecepatan, kesalahan, masing-masing dengan badge naik atau turun terhadap periode sebelumnya (hari sebelumnya, atau bulan lalu pada rentang tanggal yang sama). Arah baik atau buruk ditandai warna dan teks.
2. **Gauge (speedometer) tim**: Capaian target tim (zona merah di bawah 70%, kuning 70 sampai 90%, hijau di atas 90%). Packer: Kecepatan rata-rata (detik per paket dibanding target) dan Tingkat kesalahan (zona dari ambang Baik, Perhatian, Peringatan, Evaluasi). Picker: Kecepatan (menit per resi). Admin: Resi sudah dicetak. Picker dan admin juga punya gauge Pemerataan beban (nilai terkecil dibanding terbesar).
3. **Capaian target per orang**: satu gauge kecil per orang. Target bulanan = target harian x jumlah hari kerja (Minggu libur). Untuk hari yang masih berjalan, target dan pembanding dihitung sebanding dengan jam yang sudah lewat (jam kerja 08.00 sampai 17.00).
4. **Bar chart perbandingan beban kerja**: batang per orang untuk periode ini dan periode sebelumnya, plus garis target.
5. **Tren**: bar per jam (laporan harian) atau per tanggal (laporan bulanan) untuk seluruh tim.
6. **Leaderboard**: peringkat berdasarkan skor 0 sampai 100. Packer = 40% capaian target + 40% ketepatan (100 dikurangi persen kesalahan dibagi ambang Evaluasi) + 20% kecepatan. Picker = 60% capaian + 40% kecepatan. Admin = capaian. Ada penanda Teratas (peringkat atas) dan Perlu pendampingan (peringkat bawah dengan skor di bawah 80), serta kartu Terbanyak, Tercepat, Paling akurat.
7. **Heatmap jam sibuk (peak hour)**: baris = hari (7 hari terakhir untuk laporan harian, satu bulan penuh untuk laporan bulanan), kolom = jam 07 sampai 16, isi = jumlah paket atau resi. Warna hijau makin pekat makin sibuk. Ada total per hari, rata-rata per jam, serta kesimpulan jam tersibuk dan tersepi.
Target kinerja disimpan di `gudang_setting` kunci `target_kinerja` dan diubah di Pengaturan Packer.

Semua angka dihitung dari `resi_tugas` lewat view `v_kinerja_*`, `v_beban_packer`, dan `v_jam_sibuk`. Pantauan ditujukan untuk memahami beban kerja dan kinerja, bukan satu-satunya dasar penilaian orang.


## 7.2 Reward Packer (menu baru di Pantauan Gudang)
Mengikuti dokumen Sistem Reward Packer Gudang Ramajaya. Menu Reward Packer punya empat tab dan pemilih periode (bulan lalu final, bulan ini sementara, minggu lalu, minggu ini).
- **Peringkat**: kartu Juara 1 (Packer of the Month, hadiah, sertifikat), tile total resi valid, resi salah, denda ongkir, anggaran, tabel peringkat, dan tabel syarat peserta. Packer yang gugur tetap tampil dengan alasannya. Leaderboard mingguan tampil tanpa hadiah. Skor bulan berjalan ditandai Sementara karena skor final baru dihitung setelah retur dan komplain akhir bulan masuk.
- **Resi salah**: daftar resi salah per periode dari Log Kesalahan (satu resi dihitung satu kali, hanya kesalahan packing), dengan tombol Ajukan keberatan.
- **Keberatan**: packer mengajukan ke supervisor (maksimal 2 hari setelah rekap mingguan), supervisor Terima atau Tolak. Jika diterima, resi tidak lagi dihitung salah dan skor dihitung ulang (juga di Rekap Packer dan Laporan).
- **Aturan dan pengaturan**: ringkasan aturan, tabel skor akurasi, rumus, dan parameter yang bisa diubah: bobot volume (50%), batas resi salah (4), hadiah Juara 1 (Rp 200.000), ongkir per resi (contoh Rp 15.000, ditetapkan kepala gudang), minimal hari masuk (20), minimal volume (70% dari tertinggi), dan penanda surat peringatan per packer.

Rumus:
- Skor volume = resi valid packer / resi valid tertinggi x 100.
- Skor akurasi = 100 dikurangi 10 per resi salah (0 resi 100, 4 resi 60); lebih dari batas = 0.
- Skor akhir = bobot volume x skor volume + (1 - bobot) x skor akurasi.
- Denda ongkir = maks(0, resi salah - batas) x ongkir per resi.
- Juara 1 = skor akhir tertinggi di antara yang lolos semua syarat (resi salah maks 4, masuk min 20 hari, volume min 70%, tanpa surat peringatan). Seri: resi salah lebih sedikit, lalu resi lebih banyak.
- Si Cepat = resi valid terbanyak yang lolos batas. Si Teliti = nol resi salah. Keduanya tanpa hadiah uang.
- 1 sampai 2 packer dengan skor terendah ditandai Dipantau untuk kepala gudang dan HR.
Resi valid diambil dari scan packing (`resi_tugas` status packed ke atas), resi salah dari `log_kesalahan` yang jenisnya dihitung dan tidak dibatalkan lewat keberatan.

## 7.0 Aktivitas Petugas: data sendiri vs semua petugas
- Semua petugas (admin gudang, admin marketplace, picker, packer) membuka menu Aktivitas Petugas dan hanya melihat aktivitas dirinya sendiri, diambil dari akun login: jumlah yang diproses hari ini, 7 hari, atau bulan ini, target harian, grafik per jam atau per hari, dan daftar pekerjaan terakhir. Tidak ada peringkat dan tidak ada data orang lain.
- Admin marketplace dihitung dari komplain yang ia catat (`log_kesalahan.dicatat_oleh`).
- Laporan harian dan bulanan, dashboard semua petugas, perbandingan beban, leaderboard, dan heatmap hanya bisa dibuka Kepala Gudang, Supervisor, dan root.
- Endpoint: GET /wms/aktivitas/saya dengan user dari sesi login, parameter user diabaikan. GET /wms/laporan dan /wms/aktivitas?semua=1 ditolak (403) untuk peran selain supervisor dan root.

## 8.0 Siapa yang mengisi Log Kesalahan
Log Kesalahan diisi oleh peran **Admin Marketplace**, bukan admin gudang. Admin Marketplace menerima komplain pembeli, membaca kode packer di foto resi atau paket retur, lalu mencatat resi, kode, jenis, catatan, dan bukti foto. Setiap entri menyimpan `dicatat_oleh` (user login). Supervisor dan Kepala Gudang hanya melihat log, memakainya untuk Rekap, Reward, dan tindak lanjut, dan tidak mengisi atau menghapus. Hapus entri hanya untuk Admin Marketplace dan root.

## 8. Alur Komplain (dari flowchart)
1. Pembeli komplain: salah, kurang, rusak.
2. Admin melihat kode di foto resi atau paket retur.
3. Admin mengisi Log Kesalahan: tanggal, resi, kode, jenis (+ catatan, bukti). Kode terisi otomatis dari `resi_tugas.packer_kode` bila resi ditemukan. Kode tidak terbaca dicatat "Tidak terbaca" dan tidak dibebankan ke packer.
4. Rekap otomatis per packer: persen = (salah + kurang + rusak) / paket dipacking x 100, per bulan (mengikuti tanggal packing).
5. Tindak lanjut sesuai status.

| Status | Persen kesalahan | Tindak lanjut yang disarankan |
|---|---|---|
| Baik | < 0,5% | Pertahankan |
| Perhatian | 0,5% - < 1% | Ingatkan, pantau pekan berikutnya |
| Peringatan | 1% - < 2% | Pembinaan dan surat peringatan |
| Evaluasi | >= 2% | Evaluasi kerja dan penempatan |
| Data kurang | paket < minimum (default 50) | Belum dinilai |

Ambang bisa diubah di Pengaturan Packer. Komplain "rusak" bisa dikeluarkan dari perhitungan bila sering disebabkan kurir.

## 9. Menu di sidebar WMS > Barang Keluar
| Menu | Status |
|---|---|
| Atur Kirim | Diubah: setelah proses, resi otomatis dibagi ke packer |
| Cetak Label | Diubah: cetak resi + packing list per packer, kode packer tercetak |
| Scan | Diubah: dilakukan packer; hanya resi packed milik packer itu yang boleh keluar |
| Picking | Baru |
| Packing | Baru |
| Dus Satuan | Baru |
| Pantauan Gudang | Baru |
| Log Kesalahan | Baru |
| Rekap Packer | Baru |
| Pengaturan Packer | Baru: master packer/picker, kehadiran, bobot, aturan pembagian, ambang status |

## 10. Endpoint yang disarankan (REST)
| Method | Path | Fungsi |
|---|---|---|
| POST | /wms/atur-kirim | Proses Atur Kirim + pembagian otomatis (satu transaksi) |
| POST | /wms/resi/:id/pindah-packer | Pindahkan resi ke packer lain (supervisor) |
| GET | /wms/cetak/antrean | Resi berstatus dibagi, per packer |
| POST | /wms/cetak | Cetak: `{pl_no, resi_ids[]}` (satu grup, beberapa grup, atau semua) -> satu tugas ambil per PL: `batch_no` (`pl_no-Cnn`), picker, status dicetak |
| GET | /wms/picking?picker_id= | Packing list milik picker |
| POST | /wms/picking/:batchNo/selesai | Selesai ambil satu tugas ambil -> resi di dalamnya picked |
| GET | /wms/packing/antrean?packer_id= | Antrean packer (picked) |
| GET | /wms/packing/resi/:resiNo | Detail resi + validasi pemilik dan status |
| POST | /wms/packing | Selesai packing: `{resi_no, packer_id}` |
| POST | /wms/scan-keluar | `{resi_no}` -> keluar |
| GET | /wms/dus-satuan | Progres dan status dus |
| POST | /wms/log-kesalahan | Catat komplain |
| GET | /wms/rekap-packer?periode=YYYY-MM | Rekap + status |
| PUT | /wms/rekap-packer/:packerId/tindak-lanjut | Simpan tindak lanjut |
| GET | /wms/pantauan?dari=&sampai= | Data pantauan admin, picker, packer, beban |
| GET | /wms/laporan?mode=hari&tanggal=YYYY-MM-DD&peran=packer | Laporan harian: tile, gauge, perbandingan, tren per jam, leaderboard, heatmap |
| GET | /wms/reward?periode=bulan:YYYY-MM | Peringkat reward bulanan (skor, syarat, denda) |
| POST | /wms/keberatan | Ajukan keberatan atas resi salah |
| POST | /wms/keberatan/:id/putus | Supervisor terima atau tolak keberatan |
| GET | /wms/laporan?mode=bulan&bulan=YYYY-MM&peran=packer | Laporan bulanan, pembanding bulan lalu pada rentang tanggal yang sama |
| GET/PUT | /wms/pengaturan-gudang | Ambang, aturan pembagian |
| GET/POST/PATCH | /wms/packer, /wms/picker | Master |
| PUT | /wms/packer-hadir | Kehadiran harian |

## 11. Login, peran, dan hak akses (ditentukan root)
Prinsip: identitas petugas diambil dari akun login ERP, bukan dipilih manual di layar.

- Root membuat akun dan menentukan tugas tiap orang di menu Administrasi > Pengguna dan Tugas. Tugas: root, supervisor, admin gudang, admin marketplace, picker, packer. Admin Marketplace hanya membuka Log Kesalahan (mengisi dan melihat).
- Kode packer (A, B, C, D, ...) diikat ke akun packer oleh root. Satu kode hanya boleh dipakai satu akun aktif. Saat packer login, kode otomatis terisi dan tidak bisa diganti. Packer tidak bisa memproses resi kode lain.
- Nama admin pada Atur Kirim dan Cetak Label diambil dari akun admin yang login, dan tercatat di log. Nama picker pada Ambil Barang diambil dari akun picker.
- Akun yang dinonaktifkan tidak dapat login dan keluar dari kandidat pembagian resi (packer) atau pembagian tugas ambil (picker).
- Supervisor dan root masih bisa memilih packer atau picker secara manual untuk keperluan bantuan dan koreksi. Setiap tindakan itu mencatat user login yang melakukannya.

Matriks menu:

| Menu | Root | Supervisor | Admin Gudang | Picker | Packer |
|---|---|---|---|---|---|
| Atur Kirim, Cetak Label | ya | - | ya (Admin Gudang) | - | - |
| Ambil Barang | ya | - | - | ya | - |
| Packing per Kolam, Scan Barang Keluar | ya | - | - | - | ya |
| Dus Produk Tunggal (disembunyikan) | - | - | - | - | - |
| Aktivitas Petugas (semua petugas dan Laporan) | ya | ya | - | - | - |
| Aktivitas Petugas (data sendiri) | ya | ya | ya | ya | ya |
| Rekap, Pengaturan, Simulasi | ya | ya | - | - | - |
| Log Kesalahan | ya (isi) | lihat saja | - | - | - |
| Reward Packer | ya | ya (terima/tolak keberatan, pengaturan) | - | - | lihat peringkat, ajukan keberatan resi sendiri |
| Pengguna dan Tugas | ya | - | - | - | - |

Reward Packer per peran: packer hanya melihat reward dirinya sendiri (peringkat, skor, syarat, resi salah, keberatan) berdasarkan kode di akun login, tanpa data packer lain. Supervisor dan root melihat semua packer. Endpoint /wms/reward memfilter di server: untuk role packer, parameter kode diabaikan dan diganti kode dari sesi.

Pembatasan harus dicek di server (middleware per endpoint), bukan hanya menyembunyikan menu.

### 11.1 Tambah dan hapus packer atau picker (Pengaturan Packer)
- Tambah packer: isi kode dan nama. Sistem ikut membuat akun login dengan peran packer yang terikat kode itu. Tambah picker: isi nama, sistem ikut membuat akun login picker.
- Hapus: ada konfirmasi dua langkah. Hapus ditolak bila packer masih memegang resi yang belum keluar, atau picker masih punya resi yang belum diambil, atau tinggal satu orang. Dalam kasus itu pakai Nonaktifkan, supaya tidak menerima pembagian baru.
- Hapus ikut menghapus akun login terkait. Di database sebaiknya soft delete (kolom aktif=false dan deleted_at) agar riwayat resi, log kesalahan, dan reward lama tetap utuh.

## 12. Uji penerimaan
1. Atur Kirim 20 resi dengan 4 packer hadir: tiap packer menerima 5 resi, tanpa campur tangan admin.
2. Packer yang tidak hadir tidak menerima resi. Bobot 0,5 menerima setengah dari yang lain.
3. Cetak: kode packer tampil di label, nomor Process List (satu per packer) dan picker terisi.
4. Packer mencoba resi milik packer lain atau yang belum picking: ditolak dengan alasan.
5. Packing tidak meminta cek kode label atau cek isi: packer langsung menekan selesai packing dan lakban, status `packed`.
6. Scan keluar resi yang belum packed: ditolak. Scan dua kali: ditolak. Packer scan resi milik packer lain: ditolak.
7. Dus dengan resi habis tetapi sisa lebih dari 0: status `periksa`.
8. Komplain dengan resi yang ada: kode terisi otomatis, rekap bertambah satu.
9. Pantauan: angka per orang sama dengan jumlah baris `resi_tugas` pada periode yang sama.
10. Beban tidak seimbang (selisih lebih dari 1,5 kali): peringatan tampil di Pantauan.

## 13. Catatan penerapan
- Terapkan bertahap: (1) Log Kesalahan + Rekap, (2) pembagian otomatis + cetak + scan keluar, (3) picking + packing + pantauan, (4) dus satuan.
- Jaga kecepatan di meja packing: scanner barcode, tampilan besar untuk layar sentuh, satu ketukan untuk selesai packing, tanpa langkah cek ulang.
- Jalankan pilot di satu kelompok kerja selama 1-2 minggu sebelum diterapkan penuh.
