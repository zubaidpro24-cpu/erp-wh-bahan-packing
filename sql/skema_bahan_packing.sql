-- =====================================================================
-- Fitur Bahan Packing (Station Packing dan Bahan Pakai) - PostgreSQL
-- Modul TERPISAH dari produk jual: bahan, supplier, harga, PO, penerimaan,
-- QC, dan stok bahan punya tabel sendiri. Satu-satunya tautan ke WMS ERP
-- adalah membaca pesanan, pesanan_item, dan toko (asumsi nama tabel ERP,
-- sesuaikan) serta pemicu saat label dicetak.
-- Prinsip: Buku Stok adalah ledger (hanya tambah), stok bahan diubah
-- hanya lewat fungsi mutasi_stok_bahan() dalam transaksi yang sama.
-- =====================================================================

BEGIN;

-- ---------- 1. MASTER ------------------------------------------------
CREATE TABLE bahan_pakai (
  id                  bigserial PRIMARY KEY,
  kode                text NOT NULL UNIQUE CHECK (kode ~ '^[A-Z0-9][A-Z0-9-]*$'),  -- tetap, tidak diubah; aturan memakai bahan_id
  nama                text NOT NULL,
  jenis               text NOT NULL,                 -- box, brosur, lakban, thermal, dll
  satuan_pakai        text NOT NULL,                 -- meter, lembar, pcs
  satuan_stok         text NOT NULL,                 -- roll, pcs
  isi_per_satuan_stok numeric(14,4) NOT NULL DEFAULT 1 CHECK (isi_per_satuan_stok > 0),
  stok                numeric(18,4) NOT NULL DEFAULT 0,      -- dalam satuan_pakai, boleh minus
  biaya_rata          numeric(18,4) NOT NULL DEFAULT 0,      -- per satuan_pakai
  titik_pesan_ulang   numeric(18,4) NOT NULL DEFAULT 0,
  jumlah_pesan_ulang  numeric(18,4) NOT NULL DEFAULT 0,
  brand               text,                                  -- untuk brosur per toko/brand
  cara_hitung         text NOT NULL DEFAULT 'PER_PAKET'
                      CHECK (cara_hitung IN ('PER_PAKET','PER_SKU','PER_LABEL','PENANDA','MANUAL')),
  aktif               boolean NOT NULL DEFAULT true,
  dibuat_at           timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE supplier_bahan (               -- supplier khusus bahan operasional
  id        bigserial PRIMARY KEY,
  nama      text NOT NULL UNIQUE,
  kontak    text,
  aktif     boolean NOT NULL DEFAULT true
);

CREATE TABLE bahan_supplier (
  bahan_id     bigint NOT NULL REFERENCES bahan_pakai(id),
  supplier_id  bigint NOT NULL REFERENCES supplier_bahan(id),
  harga_beli   numeric(18,4) NOT NULL CHECK (harga_beli >= 0),  -- per satuan_beli
  satuan_beli  text NOT NULL,
  konversi     numeric(14,4) NOT NULL DEFAULT 1 CHECK (konversi > 0), -- satuan_pakai per satuan_beli
  PRIMARY KEY (bahan_id, supplier_id)
);

-- Resep Packing: klasifikasi dasar (per paket) dan penanda (ditambahkan)
CREATE TABLE resep_packing (
  id        bigserial PRIMARY KEY,
  kelompok  text NOT NULL CHECK (kelompok IN ('KLASIFIKASI','PENANDA')),
  nama      text NOT NULL,        -- Marketplace, Non-MP, Reseller | Gift, Sampel, Pre-order
  bahan_id  bigint NOT NULL REFERENCES bahan_pakai(id),
  jumlah    numeric(14,4) NOT NULL CHECK (jumlah >= 0),
  UNIQUE (kelompok, nama, bahan_id)
);

-- Bahan per SKU (otomatis mengikuti SKU yang terjual) dan penanda otomatis per SKU
CREATE TABLE bahan_per_sku (
  sku       text   NOT NULL,
  bahan_id  bigint NOT NULL REFERENCES bahan_pakai(id),
  jumlah    numeric(14,4) NOT NULL CHECK (jumlah >= 0),   -- per 1 barang
  PRIMARY KEY (sku, bahan_id)
);
CREATE TABLE sku_penanda (
  sku       text PRIMARY KEY,
  gift      boolean NOT NULL DEFAULT false,
  sampel    boolean NOT NULL DEFAULT false,
  preorder  boolean NOT NULL DEFAULT false
);

-- Aturan khusus: mengalahkan aturan otomatis
CREATE TABLE aturan_khusus (
  id        bigserial PRIMARY KEY,
  cakupan   text NOT NULL CHECK (cakupan IN ('TOKO','SKU','PESANAN')),
  target    text NOT NULL,                 -- nama/brand toko, SKU, atau nomor pesanan
  bahan_id  bigint REFERENCES bahan_pakai(id),   -- NULL = semua bahan (hanya untuk TANPA_BAHAN)
  aksi      text NOT NULL CHECK (aksi IN ('TAMBAH','GANTI','TANPA_BAHAN')),
  jumlah    numeric(14,4) NOT NULL DEFAULT 0 CHECK (jumlah >= 0),
  aktif     boolean NOT NULL DEFAULT true,
  dibuat_oleh bigint,
  dibuat_at timestamptz NOT NULL DEFAULT now(),
  CHECK (bahan_id IS NOT NULL OR aksi = 'TANPA_BAHAN')
);
CREATE INDEX ON aturan_khusus (cakupan, lower(target)) WHERE aktif;

-- ---------- 2. CATATAN PACKING ---------------------------------------
CREATE TABLE catatan_packing (
  id                bigserial PRIMARY KEY,
  pesanan_id        bigint NOT NULL REFERENCES pesanan(id),
  paket_ke          int    NOT NULL DEFAULT 1,
  klasifikasi       text   NOT NULL,
  penanda           text[] NOT NULL DEFAULT '{}',
  status            text   NOT NULL DEFAULT 'BAHAN_KELUAR'
                    CHECK (status IN ('BAHAN_KELUAR','DIKONFIRMASI','DISERAHKAN','BATAL')),
  label_dicetak_at  timestamptz NOT NULL DEFAULT now(),
  packer_id         bigint,
  dikonfirmasi_at   timestamptz,
  batal_at          timestamptz,
  UNIQUE (pesanan_id, paket_ke)            -- cetak ulang label tidak menggandakan pengurangan
);

CREATE TABLE catatan_packing_item (
  id               bigserial PRIMARY KEY,
  catatan_id       bigint NOT NULL REFERENCES catatan_packing(id) ON DELETE CASCADE,
  bahan_id         bigint NOT NULL REFERENCES bahan_pakai(id),
  jumlah_standar   numeric(14,4) NOT NULL CHECK (jumlah_standar >= 0),
  jumlah_akhir     numeric(14,4) NOT NULL CHECK (jumlah_akhir >= 0),
  alasan           text,
  UNIQUE (catatan_id, bahan_id),
  CHECK (jumlah_akhir = jumlah_standar OR alasan IS NOT NULL)
);

-- ---------- 3. BUKU STOK (ledger) ------------------------------------
CREATE TABLE buku_stok_bahan (
  id            bigserial PRIMARY KEY,
  bahan_id      bigint NOT NULL REFERENCES bahan_pakai(id),
  jenis         text NOT NULL CHECK (jenis IN (
                  'STOK_AWAL','PEMAKAIAN','PENYESUAIAN','CETAK_ULANG','PENERIMAAN_QC',
                  'TAMBAH_MANUAL','KURANGI_MANUAL','PAKAI_ADMIN','PAKAI_GIFT','OPNAME')),
  jumlah        numeric(18,4) NOT NULL,            -- plus masuk, minus keluar (satuan_pakai)
  biaya_unit    numeric(18,4) NOT NULL DEFAULT 0,
  ref_tipe      text,                              -- PESANAN, PO, OPNAME, MANUAL
  ref_id        text,
  keterangan    text,
  dibuat_oleh   bigint,
  dibuat_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON buku_stok_bahan (bahan_id, dibuat_at);
CREATE INDEX ON buku_stok_bahan (ref_tipe, ref_id);
-- ledger tidak boleh diubah atau dihapus
CREATE FUNCTION trg_ledger_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'buku_stok_bahan hanya boleh ditambah'; END $$;
CREATE TRIGGER ledger_no_update BEFORE UPDATE OR DELETE ON buku_stok_bahan
  FOR EACH ROW EXECUTE FUNCTION trg_ledger_immutable();

-- ---------- 4. PO, PENERIMAAN, QC, OPNAME ----------------------------
-- PO bahan punya tabel sendiri, tidak menyentuh purchase_orders produk jual
CREATE SEQUENCE po_bahan_seq;
CREATE TABLE po_bahan (
  id          bigserial PRIMARY KEY,
  nomor       text NOT NULL UNIQUE DEFAULT ('PO-B-' || lpad(nextval('po_bahan_seq')::text,4,'0')),
  supplier_id bigint NOT NULL REFERENCES supplier_bahan(id),
  status      text NOT NULL DEFAULT 'TERBUKA'
              CHECK (status IN ('TERBUKA','TERBUKA_SEBAGIAN','SELESAI','BATAL')),
  dibuat_oleh bigint,
  dibuat_at   timestamptz NOT NULL DEFAULT now()
);

-- Riwayat harga beli bahan (harga terakhir dipakai saat membuat PO)
CREATE TABLE harga_bahan (
  id          bigserial PRIMARY KEY,
  bahan_id    bigint NOT NULL REFERENCES bahan_pakai(id),
  supplier_id bigint REFERENCES supplier_bahan(id),
  harga_beli  numeric(18,4) NOT NULL CHECK (harga_beli >= 0),  -- per satuan_pakai
  berlaku_at  timestamptz NOT NULL DEFAULT now(),
  diubah_oleh bigint
);
CREATE VIEW v_harga_terakhir AS
  SELECT DISTINCT ON (bahan_id) bahan_id, harga_beli, berlaku_at
  FROM harga_bahan ORDER BY bahan_id, berlaku_at DESC, id DESC;

CREATE TABLE po_bahan_item (
  id          bigserial PRIMARY KEY,
  po_id       bigint NOT NULL REFERENCES po_bahan(id),
  bahan_id    bigint NOT NULL REFERENCES bahan_pakai(id),
  jumlah_pesan numeric(18,4) NOT NULL CHECK (jumlah_pesan > 0),   -- satuan_pakai
  harga_unit  numeric(18,4) NOT NULL CHECK (harga_unit >= 0),
  jumlah_lolos numeric(18,4) NOT NULL DEFAULT 0,
  UNIQUE (po_id, bahan_id)
);

CREATE TABLE penerimaan_bahan (            -- masuk Karantina, belum menambah stok
  id             bigserial PRIMARY KEY,
  po_item_id     bigint NOT NULL REFERENCES po_bahan_item(id),
  jumlah_diterima numeric(18,4) NOT NULL CHECK (jumlah_diterima > 0),
  surat_jalan    text,
  diterima_oleh  bigint,
  diterima_at    timestamptz NOT NULL DEFAULT now(),
  qc_selesai     boolean NOT NULL DEFAULT false
);

CREATE TABLE qc_bahan (
  id               bigserial PRIMARY KEY,
  penerimaan_id    bigint NOT NULL UNIQUE REFERENCES penerimaan_bahan(id),
  jumlah_lolos     numeric(18,4) NOT NULL CHECK (jumlah_lolos >= 0),
  jumlah_ditolak   numeric(18,4) NOT NULL CHECK (jumlah_ditolak >= 0),
  petugas_qc       bigint NOT NULL,
  catatan          text,
  qc_at            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE opname_bahan (
  id            bigserial PRIMARY KEY,
  periode       date NOT NULL,                       -- tanggal awal bulan
  bahan_id      bigint NOT NULL REFERENCES bahan_pakai(id),
  jumlah_sistem numeric(18,4) NOT NULL,
  jumlah_fisik  numeric(18,4) NOT NULL,
  selisih       numeric(18,4) GENERATED ALWAYS AS (jumlah_fisik - jumlah_sistem) STORED,
  dibuat_oleh   bigint,
  dibuat_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (periode, bahan_id)
);

CREATE TABLE ekspor_finance_log (
  id         bigserial PRIMARY KEY,
  periode    date NOT NULL,
  nama_file  text NOT NULL,
  dibuat_oleh bigint,
  dibuat_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------- 5. FUNGSI INTI -------------------------------------------

-- Satu-satunya jalan mengubah stok bahan. Mencatat ke ledger.
CREATE FUNCTION mutasi_stok_bahan(
  p_bahan bigint, p_jenis text, p_jumlah numeric,
  p_ref_tipe text, p_ref_id text, p_ket text, p_user bigint
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_biaya numeric;
BEGIN
  UPDATE bahan_pakai SET stok = stok + p_jumlah WHERE id = p_bahan
  RETURNING biaya_rata INTO v_biaya;
  IF NOT FOUND THEN RAISE EXCEPTION 'bahan % tidak ada', p_bahan; END IF;
  INSERT INTO buku_stok_bahan(bahan_id,jenis,jumlah,biaya_unit,ref_tipe,ref_id,keterangan,dibuat_oleh)
  VALUES (p_bahan,p_jenis,p_jumlah,v_biaya,p_ref_tipe,p_ref_id,p_ket,p_user);
END $$;

-- Klasifikasi otomatis dari toko/sumber pesanan (sesuaikan dengan kolom ERP)
CREATE FUNCTION klasifikasi_otomatis(p_pesanan bigint) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN t.nama ~* '(tiktok|shopee|lazada|tokopedia)' THEN 'Marketplace' ELSE 'Non-MP' END
  FROM pesanan p JOIN toko t ON t.id = p.toko_id WHERE p.id = p_pesanan
$$;

-- Hitung bahan: Resep per paket + penanda + bahan per SKU x qty, lalu aturan khusus
CREATE FUNCTION hitung_bahan(p_pesanan bigint, p_klasifikasi text DEFAULT NULL,
                             p_penanda text[] DEFAULT NULL)
RETURNS TABLE (bahan_id bigint, jumlah numeric) LANGUAGE plpgsql AS $$
#variable_conflict use_column
DECLARE v_kl text; v_pn text[]; v_toko text; rec record;
BEGIN
  SELECT t.nama INTO v_toko FROM pesanan p JOIN toko t ON t.id=p.toko_id WHERE p.id=p_pesanan;
  v_kl := COALESCE(p_klasifikasi, klasifikasi_otomatis(p_pesanan));
  v_pn := COALESCE(p_penanda, ARRAY(
      SELECT x FROM (
        SELECT 'Gift' x    WHERE EXISTS (SELECT 1 FROM pesanan_item i JOIN sku_penanda s USING (sku) WHERE i.pesanan_id=p_pesanan AND s.gift)
        UNION ALL SELECT 'Sampel'   WHERE EXISTS (SELECT 1 FROM pesanan_item i JOIN sku_penanda s USING (sku) WHERE i.pesanan_id=p_pesanan AND s.sampel)
        UNION ALL SELECT 'Pre-order' WHERE EXISTS (SELECT 1 FROM pesanan_item i JOIN sku_penanda s USING (sku) WHERE i.pesanan_id=p_pesanan AND s.preorder)
      ) q));

  CREATE TEMP TABLE IF NOT EXISTS _hb(bahan_id bigint PRIMARY KEY, jumlah numeric) ON COMMIT DROP;
  DELETE FROM _hb;

  -- a) Resep klasifikasi dasar + penanda (brosur hanya untuk brand toko yang cocok)
  INSERT INTO _hb
  SELECT r.bahan_id, SUM(r.jumlah)
  FROM resep_packing r JOIN bahan_pakai b ON b.id = r.bahan_id
  WHERE ((r.kelompok='KLASIFIKASI' AND r.nama = v_kl) OR (r.kelompok='PENANDA' AND r.nama = ANY(v_pn)))
    AND (b.brand IS NULL OR lower(v_toko) LIKE lower(b.brand) || '%')
    AND r.jumlah > 0
  GROUP BY r.bahan_id
  ON CONFLICT (bahan_id) DO UPDATE SET jumlah = _hb.jumlah + EXCLUDED.jumlah;

  -- b) Bahan per SKU x jumlah barang
  INSERT INTO _hb
  SELECT s.bahan_id, SUM(s.jumlah * i.qty)
  FROM pesanan_item i JOIN bahan_per_sku s ON s.sku = i.sku
  WHERE i.pesanan_id = p_pesanan AND s.jumlah > 0
  GROUP BY s.bahan_id
  ON CONFLICT (bahan_id) DO UPDATE SET jumlah = _hb.jumlah + EXCLUDED.jumlah;

  -- c) Aturan khusus (dievaluasi berurutan menurut id)
  FOR rec IN
    SELECT a.* FROM aturan_khusus a
    WHERE a.aktif AND (
         (a.cakupan='TOKO'    AND lower(v_toko) LIKE lower(a.target) || '%')
      OR (a.cakupan='SKU'     AND EXISTS (SELECT 1 FROM pesanan_item i WHERE i.pesanan_id=p_pesanan AND i.sku=a.target))
      OR (a.cakupan='PESANAN' AND a.target = (SELECT nomor FROM pesanan WHERE id=p_pesanan)))
    ORDER BY a.id
  LOOP
    IF rec.aksi = 'TAMBAH' THEN
      INSERT INTO _hb VALUES (rec.bahan_id, rec.jumlah)
      ON CONFLICT (bahan_id) DO UPDATE SET jumlah = _hb.jumlah + rec.jumlah;
    ELSIF rec.aksi = 'GANTI' THEN
      INSERT INTO _hb VALUES (rec.bahan_id, rec.jumlah)
      ON CONFLICT (bahan_id) DO UPDATE SET jumlah = rec.jumlah;
    ELSIF rec.bahan_id IS NULL THEN
      DELETE FROM _hb;
    ELSE
      DELETE FROM _hb WHERE _hb.bahan_id = rec.bahan_id;
    END IF;
  END LOOP;

  RETURN QUERY SELECT h.bahan_id, h.jumlah FROM _hb h WHERE h.jumlah > 0;
END $$;

-- Dipanggil saat label dicetak dan pesanan diproses. Idempotent per pesanan dan paket.
CREATE FUNCTION keluarkan_bahan(p_pesanan bigint, p_paket int DEFAULT 1,
                                p_klasifikasi text DEFAULT NULL, p_penanda text[] DEFAULT NULL,
                                p_user bigint DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_id bigint; v_kl text; v_pn text[]; r record; v_nomor text;
BEGIN
  v_kl := COALESCE(p_klasifikasi, klasifikasi_otomatis(p_pesanan));
  v_pn := COALESCE(p_penanda, '{}');
  INSERT INTO catatan_packing(pesanan_id,paket_ke,klasifikasi,penanda)
  VALUES (p_pesanan,p_paket,v_kl,v_pn)
  ON CONFLICT (pesanan_id,paket_ke) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN                       -- sudah pernah: cetak ulang tidak mengurangi bahan
    SELECT id INTO v_id FROM catatan_packing WHERE pesanan_id=p_pesanan AND paket_ke=p_paket;
    RETURN v_id;
  END IF;
  SELECT nomor INTO v_nomor FROM pesanan WHERE id = p_pesanan;
  FOR r IN SELECT * FROM hitung_bahan(p_pesanan, p_klasifikasi, p_penanda) LOOP
    INSERT INTO catatan_packing_item(catatan_id,bahan_id,jumlah_standar,jumlah_akhir)
    VALUES (v_id, r.bahan_id, r.jumlah, r.jumlah);
    PERFORM mutasi_stok_bahan(r.bahan_id,'PEMAKAIAN',-r.jumlah,'PESANAN',v_nomor,
                              'Bahan keluar otomatis saat label dicetak',p_user);
  END LOOP;
  RETURN v_id;
END $$;

-- Konfirmasi packer. Selisih terhadap standar menjadi penyesuaian.
CREATE FUNCTION konfirmasi_packing(p_catatan bigint, p_packer bigint,
                                   p_koreksi jsonb DEFAULT '[]')   -- [{"bahan_id":1,"jumlah":2,"alasan":"..."}]
RETURNS void LANGUAGE plpgsql AS $$
DECLARE k jsonb; v_std numeric; v_nomor text; v_status text;
BEGIN
  SELECT c.status, p.nomor INTO v_status, v_nomor
  FROM catatan_packing c JOIN pesanan p ON p.id = c.pesanan_id WHERE c.id = p_catatan FOR UPDATE OF c;
  IF v_status <> 'BAHAN_KELUAR' THEN RAISE EXCEPTION 'catatan % sudah % ', p_catatan, v_status; END IF;
  FOR k IN SELECT * FROM jsonb_array_elements(p_koreksi) LOOP
    SELECT jumlah_standar INTO v_std FROM catatan_packing_item
     WHERE catatan_id=p_catatan AND bahan_id=(k->>'bahan_id')::bigint;
    IF (k->>'jumlah')::numeric <> v_std THEN
      IF COALESCE(k->>'alasan','') = '' THEN RAISE EXCEPTION 'alasan wajib bila jumlah diubah'; END IF;
      UPDATE catatan_packing_item SET jumlah_akhir=(k->>'jumlah')::numeric, alasan=k->>'alasan'
       WHERE catatan_id=p_catatan AND bahan_id=(k->>'bahan_id')::bigint;
      PERFORM mutasi_stok_bahan((k->>'bahan_id')::bigint,'PENYESUAIAN',
              v_std-(k->>'jumlah')::numeric,'PESANAN',v_nomor,k->>'alasan',p_packer);
    END IF;
  END LOOP;
  UPDATE catatan_packing SET status='DIKONFIRMASI', packer_id=p_packer, dikonfirmasi_at=now()
   WHERE id=p_catatan;
END $$;

-- Pembatalan: setelah label dicetak bahan tetap keluar (tidak ada mutasi balik).
CREATE FUNCTION batalkan_catatan(p_pesanan bigint) RETURNS void LANGUAGE sql AS $$
  UPDATE catatan_packing SET status='BATAL', batal_at=now() WHERE pesanan_id=p_pesanan AND status<>'BATAL';
$$;

-- Cetak ulang label: 1 lembar thermal, masuk kebutuhan admin
CREATE FUNCTION cetak_ulang_label(p_pesanan bigint, p_user bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_thermal bigint; v_nomor text;
BEGIN
  SELECT id INTO v_thermal FROM bahan_pakai WHERE jenis='thermal' AND aktif ORDER BY id LIMIT 1;
  SELECT nomor INTO v_nomor FROM pesanan WHERE id=p_pesanan;
  IF v_thermal IS NOT NULL THEN
    PERFORM mutasi_stok_bahan(v_thermal,'CETAK_ULANG',-1,'PESANAN',v_nomor,'Cetak ulang label',p_user);
  END IF;
END $$;

-- Pemakaian internal dan manual (admin, gift di luar pesanan, rusak, hilang, dst)
CREATE FUNCTION catat_pemakaian_manual(p_bahan bigint, p_jenis text, p_jumlah numeric,
                                       p_alasan text, p_user bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_jenis NOT IN ('PAKAI_ADMIN','PAKAI_GIFT','TAMBAH_MANUAL','KURANGI_MANUAL','STOK_AWAL') THEN
    RAISE EXCEPTION 'jenis tidak dikenal: %', p_jenis; END IF;
  IF p_jumlah = 0 OR COALESCE(p_alasan,'') = '' THEN RAISE EXCEPTION 'jumlah dan alasan wajib'; END IF;
  PERFORM mutasi_stok_bahan(p_bahan,p_jenis,
    CASE WHEN p_jenis IN ('TAMBAH_MANUAL','STOK_AWAL') THEN abs(p_jumlah) ELSE -abs(p_jumlah) END,
    'MANUAL',NULL,p_alasan,p_user);
END $$;

-- QC bahan: hanya jumlah lolos yang menambah stok, biaya rata-rata tertimbang
CREATE FUNCTION simpan_qc_bahan(p_penerimaan bigint, p_lolos numeric, p_petugas bigint, p_catatan text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_terima numeric; v_bahan bigint; v_harga numeric; v_po_item bigint; v_po bigint;
        v_stok numeric; v_biaya numeric; v_po_no text;
BEGIN
  SELECT pb.jumlah_diterima, pi.bahan_id, pi.harga_unit, pi.id, pi.po_id
    INTO v_terima, v_bahan, v_harga, v_po_item, v_po
  FROM penerimaan_bahan pb JOIN po_bahan_item pi ON pi.id=pb.po_item_id
  WHERE pb.id=p_penerimaan AND NOT pb.qc_selesai FOR UPDATE OF pb;
  IF NOT FOUND THEN RAISE EXCEPTION 'penerimaan % tidak ada atau QC sudah selesai', p_penerimaan; END IF;
  IF p_lolos < 0 OR p_lolos > v_terima THEN RAISE EXCEPTION 'jumlah lolos di luar jumlah diterima'; END IF;

  INSERT INTO qc_bahan(penerimaan_id,jumlah_lolos,jumlah_ditolak,petugas_qc,catatan)
  VALUES (p_penerimaan,p_lolos,v_terima-p_lolos,p_petugas,p_catatan);
  UPDATE penerimaan_bahan SET qc_selesai=true WHERE id=p_penerimaan;

  IF p_lolos > 0 THEN
    SELECT stok, biaya_rata INTO v_stok, v_biaya FROM bahan_pakai WHERE id=v_bahan FOR UPDATE;
    UPDATE bahan_pakai
       SET biaya_rata = (GREATEST(v_stok,0)*v_biaya + p_lolos*v_harga) / (GREATEST(v_stok,0)+p_lolos)
     WHERE id=v_bahan;
    SELECT nomor INTO v_po_no FROM po_bahan WHERE id=v_po;
    PERFORM mutasi_stok_bahan(v_bahan,'PENERIMAAN_QC',p_lolos,'PO',v_po_no,'Lolos QC',p_petugas);
    UPDATE po_bahan_item SET jumlah_lolos = jumlah_lolos + p_lolos WHERE id=v_po_item;
  END IF;
  UPDATE po_bahan SET status = CASE WHEN NOT EXISTS
      (SELECT 1 FROM po_bahan_item WHERE po_id=v_po AND jumlah_lolos < jumlah_pesan)
      THEN 'SELESAI' ELSE 'TERBUKA_SEBAGIAN' END WHERE id=v_po;
END $$;

-- Opname: selisih dicatat sebagai koreksi di Buku Stok
CREATE FUNCTION catat_opname(p_periode date, p_bahan bigint, p_fisik numeric, p_user bigint)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_sistem numeric;
BEGIN
  SELECT stok INTO v_sistem FROM bahan_pakai WHERE id=p_bahan FOR UPDATE;
  INSERT INTO opname_bahan(periode,bahan_id,jumlah_sistem,jumlah_fisik,dibuat_oleh)
  VALUES (date_trunc('month',p_periode)::date,p_bahan,v_sistem,p_fisik,p_user);
  IF p_fisik <> v_sistem THEN
    PERFORM mutasi_stok_bahan(p_bahan,'OPNAME',p_fisik-v_sistem,'OPNAME',to_char(p_periode,'YYYY-MM'),'Selisih opname',p_user);
  END IF;
END $$;

-- ---------- 6. VIEW LAPORAN -----------------------------------------
-- Kategori pemakaian: pesanan / gift / admin
CREATE VIEW v_pemakaian_bahan AS
SELECT l.id, l.bahan_id, (l.dibuat_at AT TIME ZONE 'Asia/Jakarta')::date AS tanggal,
       -l.jumlah AS jumlah_pakai,
       -l.jumlah * l.biaya_unit AS nilai,
       CASE
         WHEN l.jenis IN ('PAKAI_ADMIN','CETAK_ULANG') THEN 'ADMIN'
         WHEN l.jenis = 'PAKAI_GIFT' THEN 'GIFT'
         WHEN l.jenis IN ('PEMAKAIAN','PENYESUAIAN') AND EXISTS (
               SELECT 1 FROM catatan_packing c JOIN pesanan p ON p.id=c.pesanan_id
               WHERE p.nomor = l.ref_id AND 'Gift' = ANY(c.penanda)) THEN 'GIFT'
         WHEN l.jenis IN ('PEMAKAIAN','PENYESUAIAN') THEN 'PESANAN'
       END AS kategori,
       l.ref_tipe, l.ref_id
FROM buku_stok_bahan l
WHERE l.jenis IN ('PEMAKAIAN','PENYESUAIAN','CETAK_ULANG','PAKAI_ADMIN','PAKAI_GIFT');

CREATE VIEW v_laporan_harian AS
SELECT tanggal, bahan_id,
       SUM(jumlah_pakai) FILTER (WHERE kategori='PESANAN') AS pesanan,
       SUM(jumlah_pakai) FILTER (WHERE kategori='GIFT')    AS gift,
       SUM(jumlah_pakai) FILTER (WHERE kategori='ADMIN')   AS admin,
       SUM(jumlah_pakai) AS total, SUM(nilai) AS nilai
FROM v_pemakaian_bahan GROUP BY tanggal, bahan_id;

CREATE VIEW v_laporan_bulanan AS
SELECT date_trunc('month', tanggal)::date AS bulan, bahan_id,
       SUM(jumlah_pakai) FILTER (WHERE kategori='PESANAN') AS pesanan,
       SUM(jumlah_pakai) FILTER (WHERE kategori='GIFT')    AS gift,
       SUM(jumlah_pakai) FILTER (WHERE kategori='ADMIN')   AS admin,
       SUM(jumlah_pakai) AS total, SUM(nilai) AS nilai
FROM v_pemakaian_bahan GROUP BY 1, 2;

-- Barang keluar per toko beserta bahan packing
CREATE VIEW v_barang_keluar_per_toko AS
SELECT t.nama AS toko, date_trunc('month', c.label_dicetak_at)::date AS bulan,
       b.id AS bahan_id, b.nama AS bahan,
       COUNT(DISTINCT c.pesanan_id) AS pesanan_keluar,
       SUM(i.jumlah_akhir) AS jumlah_bahan,
       SUM(i.jumlah_akhir * b.biaya_rata) AS nilai_bahan
FROM catatan_packing c
JOIN pesanan p ON p.id = c.pesanan_id JOIN toko t ON t.id = p.toko_id
JOIN catatan_packing_item i ON i.catatan_id = c.id JOIN bahan_pakai b ON b.id = i.bahan_id
GROUP BY t.nama, 2, b.id, b.nama;

-- Dashboard: status stok dan kecukupan
CREATE VIEW v_dashboard_bahan AS
WITH pakai30 AS (
  SELECT bahan_id, COALESCE(SUM(jumlah_pakai),0) AS pakai
  FROM v_pemakaian_bahan WHERE tanggal >= current_date - 30 GROUP BY bahan_id)
SELECT b.id, b.nama, b.stok, b.satuan_pakai, b.stok / b.isi_per_satuan_stok AS stok_dalam_satuan_stok,
       COALESCE(p.pakai,0) AS pakai_30_hari,
       CASE WHEN COALESCE(p.pakai,0) > 0 THEN GREATEST(b.stok,0) / (p.pakai/30.0) END AS cukup_hari,
       CASE WHEN b.stok < 0 THEN 'Minus'
            WHEN COALESCE(p.pakai,0) > 0 AND b.stok / (p.pakai/30.0) <= 2 THEN 'Harus Dibeli'
            WHEN b.stok < b.titik_pesan_ulang / 2 THEN 'Harus Dibeli'
            WHEN b.stok < b.titik_pesan_ulang THEN 'Menipis'
            ELSE 'Cukup' END AS status
FROM bahan_pakai b LEFT JOIN pakai30 p ON p.bahan_id = b.id WHERE b.aktif;

-- Pemicu: pesanan menjadi 'label dicetak' di ERP -> keluarkan bahan (sesuaikan tabel/kolom ERP)
-- CREATE TRIGGER trg_label_dicetak AFTER UPDATE OF status_gudang ON pesanan
--   FOR EACH ROW WHEN (NEW.status_gudang = 'LABEL_DICETAK' AND OLD.status_gudang IS DISTINCT FROM NEW.status_gudang)
--   EXECUTE FUNCTION fn_pemicu_label();   -- fungsi ini memanggil keluarkan_bahan(NEW.id)


-- Peringatan: SKU terjual tetapi belum punya aturan bahan per SKU
-- (resep per klasifikasi tetap jalan; hanya bahan khusus SKU yang tertinggal)
CREATE VIEW v_sku_tanpa_aturan AS
SELECT i.sku, count(DISTINCT i.pesanan_id) AS jumlah_pesanan
FROM pesanan_item i
WHERE NOT EXISTS (SELECT 1 FROM bahan_per_sku b WHERE b.sku=i.sku)
  AND NOT EXISTS (SELECT 1 FROM sku_penanda p WHERE p.sku=i.sku)
GROUP BY i.sku;

COMMIT;
