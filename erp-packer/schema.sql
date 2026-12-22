-- Modul Alur Gudang + Kode Packer - WMS NaturaNest (PostgreSQL; sesuaikan tipe jika ERP memakai DB lain)
-- Alur: Atur Kirim -> pembagian packer otomatis -> Cetak resi + packing list (admin)
--       -> Picking -> Packing -> Scan Barang Keluar
-- Relasi ke tabel ERP yang sudah ada ditandai "FK ke ...": ganti nama tabel/kolom sesuai skema Anda.

create table packer (
  id          bigserial primary key,
  kode        varchar(4)    not null unique,        -- tercetak di pojok resi, mis. 'A', 'B2'
  nama        varchar(100)  not null,
  gudang_id   bigint,                               -- FK ke gudang (opsional)
  bobot       numeric(4,2)  not null default 1,     -- 1 = beban normal, 0.5 = separuh (mis. packer baru)
  aktif       boolean       not null default true,
  created_at  timestamptz   not null default now()
);

create table picker (
  id          bigserial primary key,
  nama        varchar(100) not null,
  gudang_id   bigint,
  aktif       boolean      not null default true
);

-- Kehadiran harian: hanya packer yang hadir ikut pembagian otomatis
create table packer_hadir (
  tanggal    date   not null,
  packer_id  bigint not null references packer(id),
  primary key (tanggal, packer_id)
);

-- Jalur satuan: satu dus besar berisi satu SKU, resi disusun per SKU
create table dus_satuan (
  id            bigserial primary key,
  kode          varchar(30) not null unique,        -- mis. DUS-0712-01
  produk_id     bigint      not null,               -- FK ke produk
  qty_awal      int         not null check (qty_awal >= 0),
  qty_sisa      int         not null,               -- turun tiap resi selesai dipacking
  resi_total    int         not null check (resi_total >= 0),
  resi_selesai  int         not null default 0,
  status        varchar(10) not null default 'open'
                check (status in ('open','kosong','periksa')),
  created_at    timestamptz not null default now(),
  closed_at     timestamptz
);

-- Satu baris per resi sejak Atur Kirim sampai keluar gudang. Sumber semua rekap dan pantauan.
create table resi_tugas (
  id               bigserial primary key,
  resi_no          varchar(50) not null unique,
  pesanan_id       bigint,                           -- FK ke pesanan
  jalur            varchar(10) not null check (jalur in ('satuan','bundling')),
  dus_id           bigint references dus_satuan(id), -- terisi untuk jalur satuan
  jumlah_item      int         not null default 0,   -- total pcs di resi
  status           varchar(10) not null default 'dibagi'
                   check (status in ('dibagi','dicetak','picked','packed','keluar')),
  -- 1. Atur Kirim: packer ditetapkan otomatis
  packer_id        bigint      not null references packer(id),
  packer_kode      varchar(4)  not null,             -- salinan kode saat dibagi (dicetak di resi)
  dibagi_at        timestamptz not null default now(),
  dibagi_oleh      bigint,                           -- FK ke user admin yang menjalankan Atur Kirim
  pl_no            varchar(24),                      -- Process List (PL-YYYYMMDD-NNNNNN), satu per packer, dibuat saat Atur Kirim
  -- 2. Admin cetak label + lembar ambil
  batch_no         varchar(32),                      -- tugas ambil, dibuat tiap kali admin Cetak: pl_no || '-C' || nn (C01, C02, ...); satu tugas ambil satu picker
  dicetak_at       timestamptz,
  dicetak_oleh     bigint,                           -- FK ke user admin
  -- 3. Picking
  picker_id        bigint references picker(id),
  picked_at        timestamptz,
  -- 4. Packing
  packing_mulai_at timestamptz,
  packed_at        timestamptz,
  -- 5. Scan Barang Keluar
  keluar_at        timestamptz,
  keluar_oleh      bigint                            -- FK ke packer yang scan (harus sama dengan packer_id)
);
create index on resi_tugas (packer_id, status);
create index on resi_tugas (packer_id, packed_at);
create index on resi_tugas (picker_id, picked_at);
create index on resi_tugas (status);

-- Log Kesalahan dari komplain pembeli
create table log_kesalahan (
  id              bigserial primary key,
  tanggal         date        not null,
  resi_no         varchar(50) not null,
  resi_tugas_id   bigint references resi_tugas(id),  -- otomatis terisi bila resi ditemukan
  packer_id       bigint references packer(id),      -- NULL = kode tidak terbaca
  jenis           varchar(10) not null check (jenis in ('salah','kurang','rusak')),
  catatan         text,
  bukti_url       text,                              -- foto resi / paket retur
  dicatat_oleh    bigint,
  created_at      timestamptz not null default now()
);
create index on log_kesalahan (packer_id, tanggal);

-- Tindak lanjut per packer per bulan
create table tindak_lanjut_packer (
  id          bigserial primary key,
  periode     char(7)     not null,                  -- 'YYYY-MM'
  packer_id   bigint      not null references packer(id),
  status      varchar(12) not null check (status in ('baik','perhatian','peringatan','evaluasi','data_kurang')),
  catatan     text,
  dibuat_oleh bigint,
  created_at  timestamptz not null default now(),
  unique (periode, packer_id)
);

create table gudang_setting (
  key    varchar(40) primary key,
  value  jsonb       not null
);
insert into gudang_setting(key, value) values
  ('ambang_persen',  '{"perhatian":0.5,"peringatan":1,"evaluasi":2}'),
  ('min_paket',      '50'),
  ('jenis_dihitung', '["salah","kurang","rusak"]'),
  ('alokasi',        '{"metode":"resi","hanya_hadir":true}'),
  ('reward',         '{"bobot_volume":50,"batas_salah":4,"hadiah":200000,"ongkir_per_resi":15000,"min_hari":20,"min_volume_pct":70}'),
  ('target_kinerja', '{"packer_per_hari":40,"picker_per_hari":50,"admin_per_hari":150,"detik_per_paket":90,"menit_per_resi":4}');   -- metode: "resi" (jumlah resi) atau "pcs" (jumlah item)

-- Pembagian otomatis (dipanggil di dalam transaksi Atur Kirim), logika:
--   untuk tiap resi baru, urut sesuai Atur Kirim:
--     pilih packer aktif (dan hadir hari ini) dengan nilai terkecil dari  beban / bobot
--     beban = jumlah resi (atau pcs) berstatus dibagi/dicetak/picked milik packer itu, termasuk yang baru saja dibagi
--     seri: kode packer terkecil
--   insert resi_tugas (status 'dibagi', packer_id, packer_kode, dibagi_oleh)
-- Kunci baris packer (select ... for update) agar dua admin yang menjalankan Atur Kirim bersamaan tidak saling menimpa.

-- Rekap kesalahan per packer per bulan (bulan mengikuti tanggal packing resi, bukan tanggal komplain)
create or replace view v_rekap_packer as
with pk as (
  select to_char(packed_at,'YYYY-MM') periode, packer_id, count(*) total_paket
  from resi_tugas where packed_at is not null group by 1,2
), er as (
  select to_char(coalesce(r.packed_at, k.tanggal::timestamp),'YYYY-MM') periode,
         k.packer_id,
         count(*) filter (where k.jenis='salah')  salah,
         count(*) filter (where k.jenis='kurang') kurang,
         count(*) filter (where k.jenis='rusak')  rusak
  from log_kesalahan k left join resi_tugas r on r.id = k.resi_tugas_id
  where k.packer_id is not null
  group by 1,2
)
select pk.periode, pk.packer_id, pk.total_paket,
       coalesce(er.salah,0) salah, coalesce(er.kurang,0) kurang, coalesce(er.rusak,0) rusak,
       round(100.0 * (coalesce(er.salah,0)+coalesce(er.kurang,0)+coalesce(er.rusak,0)) / pk.total_paket, 2) persen_salah
from pk left join er using (periode, packer_id);

-- Pantauan gudang: kinerja per hari
create or replace view v_kinerja_packer as
select packed_at::date tanggal, packer_id,
       count(*) paket,
       round(avg(extract(epoch from packed_at - packing_mulai_at))) rata_detik
from resi_tugas where packed_at is not null and packing_mulai_at is not null
group by 1,2;

create or replace view v_kinerja_picker as
select picked_at::date tanggal, picker_id,
       count(*) resi, sum(jumlah_item) pcs,
       round(avg(extract(epoch from picked_at - dicetak_at)) / 60, 1) rata_menit_per_resi
from resi_tugas where picked_at is not null and dicetak_at is not null
group by 1,2;

create or replace view v_kinerja_admin as
select tanggal, admin_id, sum(atur_kirim) atur_kirim, sum(cetak) cetak
from (
  select dibagi_at::date tanggal, dibagi_oleh admin_id, count(*) atur_kirim, 0 cetak from resi_tugas group by 1,2
  union all
  select dicetak_at::date, dicetak_oleh, 0, count(*) from resi_tugas where dicetak_at is not null group by 1,2
) x group by 1,2;

-- Scan keluar dilakukan packer: hitung per packer
create or replace view v_scan_keluar_packer as
select keluar_at::date tanggal, packer_id, count(*) scan_keluar
from resi_tugas where keluar_at is not null group by 1,2;

-- Beban kerja saat ini per packer (antrean belum selesai)
create or replace view v_beban_packer as
select packer_id,
       count(*) filter (where status = 'dibagi')  belum_cetak,
       count(*) filter (where status = 'dicetak') di_picking,
       count(*) filter (where status = 'picked')  siap_packing,
       count(*) total_antrean
from resi_tugas where status in ('dibagi','dicetak','picked')
group by packer_id;

-- Kelompok cetak per SKU (dihitung saat tampil, tidak perlu tabel baru).
-- Kunci grup = isi resi: daftar 'sku x qty' diurutkan. Dipakai untuk layar Cetak Label dan urutan cetak.
-- pesanan_item = tabel item pesanan ERP yang sudah ada (nama disesuaikan dengan ERP).
create or replace view v_cetak_grup as
select r.pl_no, r.packer_kode,
       i.isi_key,
       count(*)                                          jumlah_resi,
       count(*) filter (where r.status <> 'dibagi')      sudah_dicetak,
       count(*) filter (where r.status =  'dibagi')      belum_dicetak
from resi_tugas r
join lateral (select string_agg(it.sku || 'x' || it.qty, '+' order by it.sku, it.qty) isi_key
              from pesanan_item it where it.pesanan_id = r.pesanan_id) i on true
group by r.pl_no, r.packer_kode, i.isi_key;

-- Heatmap jam sibuk: jumlah paket dipacking per tanggal dan jam (peran lain memakai kolom waktu masing-masing:
-- dibagi_at/dicetak_at untuk admin, picked_at untuk picker).
create or replace view v_jam_sibuk as
select packed_at::date tanggal, extract(hour from packed_at)::int jam, packer_id, count(*) paket
from resi_tugas where packed_at is not null
group by 1,2,3;

-- Reward packer: keberatan atas catatan resi salah, dan penanda surat peringatan.
create table if not exists keberatan_resi (
  id          bigserial primary key,
  komplain_id bigint not null references log_kesalahan(id),
  packer_id   bigint not null references packer(id),
  alasan      text not null,
  status      text not null default 'diajukan' check (status in ('diajukan','diterima','ditolak')),
  diajukan_at timestamptz not null default now(),
  diputus_oleh text, diputus_at timestamptz
);
alter table log_kesalahan add column if not exists batal boolean not null default false; -- true jika keberatan diterima
alter table packer add column if not exists sedang_sp boolean not null default false;

-- Skor reward bulanan (parameter dari gudang_setting 'reward'); denda dan peringkat dihitung di aplikasi.
create or replace view v_reward_bulanan as
select date_trunc('month', r.packed_at)::date bulan, r.packer_id,
       count(*) resi_valid,
       count(distinct r.packed_at::date) hari_masuk,
       (select count(*) from log_kesalahan k
          where k.packer_id = r.packer_id and not k.batal
            and date_trunc('month', k.tanggal) = date_trunc('month', r.packed_at)) resi_salah
from resi_tugas r where r.packed_at is not null
group by 1,2;


-- Login, peran, dan kode packer (ditentukan root)
-- Catatan: bila ERP sudah punya tabel user/role, cukup tambahkan kolom wms_role dan kode_packer.
create table if not exists wms_user (
  user_id      text primary key,              -- ID login ERP
  nama         text not null,
  wms_role     text not null check (wms_role in ('root','supervisor','admin','marketplace','picker','packer')),
  kode_packer  text references packer(kode),  -- hanya untuk role packer
  aktif        boolean not null default true,
  diubah_oleh  text,
  diubah_at    timestamptz default now(),
  constraint packer_wajib_kode check ((wms_role='packer') = (kode_packer is not null))
);
-- satu kode hanya untuk satu akun aktif
create unique index if not exists uq_kode_packer_aktif on wms_user(kode_packer) where aktif and kode_packer is not null;
-- Endpoint: GET/POST /wms/users, PATCH /wms/users/:id (role, kode_packer, aktif) - hanya root.
-- Semua endpoint WMS: ambil packer/admin/picker dari sesi (user_id), bukan dari parameter request.

-- Scan barang keluar per kolam resi (Process List)
create table if not exists scan_kolam_log (
  id        bigserial primary key,
  pl_no     text not null,
  packer_id text not null references packer(kode),
  jumlah    int  not null,
  waktu     timestamptz not null default now(),
  oleh      text not null                 -- user_id login
);

alter table scan_kolam_log add column if not exists dari_packer text references packer(kode); -- terisi jika kolam diambil alih
alter table resi_tugas add column if not exists diambil_dari text references packer(kode);
-- scan_kolam_log sekarang mencatat aksi packing per kolam (bukan barang keluar); barang keluar tetap per resi.

-- Label kolam resi
alter table batch_pick add column if not exists label_dicetak_at timestamptz;
alter table batch_pick add column if not exists diambil_scan_at  timestamptz; -- scan picker

-- Log kesalahan diisi Admin Marketplace
alter table log_kesalahan add column if not exists dicatat_oleh text;  -- user_id login (role marketplace)
