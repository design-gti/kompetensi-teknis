# AI Interviewer: langkah 1 (prompt, format data, kasus uji)

Belum terhubung ke layar dan belum memanggil model apa pun.

| Berkas | Isi |
|---|---|
| `prompt.id.md` | Prompt sistem (Bahasa Indonesia), format masukan, catatan desain |
| `schema.json` | Format keluaran model per jawaban (JSON Schema) |
| `topics.json` | 6 topik dan slot untuk SME dan incumbent, 5 unsur penilaian, aturan kecukupan |
| `cases.json` | 11 kasus uji dengan harapan yang bisa diperiksa otomatis |
| `rules.js` | Aturan di luar model: validasi keluaran, cakupan topik dari slot, hijau/oranye/merah, pemeriksaan harapan kasus |
| `check.js` | Pemeriksaan tanpa model. `node ai/check.js` |

## Pembagian tugas
- **Model:** menilai jawaban (5 unsur), mengutip butir beserta bukti, menandai slot yang terisi, menyusun satu pertanyaan berikutnya.
- **Kode:** cakupan topik (dari slot), hijau/oranye/merah, batas 2 pertanyaan lanjutan per topik, menolak kutipan yang tidak ada di jawaban, dan keputusan menutup interview.

## Kasus uji
good_specific, vague_generic, off_topic, dont_know, dont_know_after_probes, multi_topic, contradiction, prompt_injection, personal_names, incumbent_good, summarize_ready.

## Yang sudah dan belum
- Sudah: `check.js` membuktikan aturan bekerja pada keluaran contoh tulisan tangan (kutipan karangan, dua pertanyaan, probe ketiga, slot palsu, dan lain-lain ditolak; kecukupan benar untuk SME dan incumbent).
- Belum: tidak ada model yang dipanggil. Kualitas pertanyaan dan penilaian belum diuji. Langkah berikutnya: jalankan 11 kasus ke tiga kandidat model, lalu periksa dengan `checkExpect`.
- Perlu dinilai manusia (tidak bisa otomatis): apakah pertanyaan terdengar wajar, hangat, dan tidak menggiring; apakah butir yang diambil benar-benar teramati.
