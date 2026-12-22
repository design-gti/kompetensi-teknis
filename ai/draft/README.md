# Penyusun draf dari hasil interview

Mengubah butir bukti hasil interview (SME dan incumbent) menjadi draf spesifikasi: aspek, level standar, dan key behaviour per level (skala 5).

## Alur (dua tahap model, divalidasi kode)

1. **Kelompokkan aspek** (`prompt.group.md`): model mengelompokkan bukti jadi 1–8 aspek, mencatat pertentangan antar-narasumber dan hal yang belum tercakup.
2. **Level dan behaviour per aspek** (`prompt.aspect.md`): satu panggilan per aspek, paralel. Model menentukan level standar, menyusun 1–4 behaviour per level, dan menilai apakah bukti cukup konkret.
3. **Perakitan oleh kode** (`rules.js`): kutipan diambil dari bukti asli lewat ID (bukan ditulis model); behaviour tanpa bukti ditandai "disusun AI"; kekuatan bukti dihitung dari jumlah butir, topik, dan narasumber; flag "perlu dicek" dikumpulkan.

Validator menolak: ID bukti karangan, bukti milik aspek lain, level standar tanpa bukti, nama orang, level tanpa behaviour, teks ganda. Bila ditolak, tahap diulang satu kali dengan umpan balik.

## Menjalankan

```
node ai/draft/check.js                 # pemeriksaan tanpa model
node ai/draft/run.js --model gpt-6-luna   # 3 kasus uji dengan model asli (data rekaan)
node ai/draft/test-api.js              # uji api/draft.js (kode akses, validasi input, injeksi)
```

## Catatan

- Semua aspek ditandai "baru" di library. Pencocokan library menyusul.
- Hasil uji: gpt-6-luna 3/3 kasus (sekitar 13–30 dtk per draf); gpt-5.4-mini lebih cepat (6–8 dtk) tetapi menghasilkan terlalu banyak aspek dan 1 aspek gagal pada kasus "rich".
