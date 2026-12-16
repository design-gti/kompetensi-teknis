"use strict";
/* Pemeriksaan tanpa model: (1) berkas data konsisten, (2) aturan di rules.js bekerja pada contoh tulisan tangan.
   Jalankan: node ai/check.js */
const R = require("./rules");
const schema = require("./schema.json");
const cfg = require("./topics.json");
const cases = require("./cases.json").cases;
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("GAGAL  " + m); } else console.log("ok     " + m); };

/* 1. data */
ok(schema.required.length === 5, "schema punya 5 kunci wajib");
ids: {
  const seen = {};
  cases.forEach((c) => { ok(!seen[c.id], "id kasus unik: " + c.id); seen[c.id] = 1; });
}
cases.forEach((c) => {
  const topics = cfg[c.input.profile].topics, ids = topics.map((t) => t.id);
  let good = ids.indexOf(c.input.current.topic) >= 0;
  Object.keys(c.input.filled).forEach((k) => { const t = topics.filter((z) => z.id === k)[0]; good = good && !!t && c.input.filled[k].every((s) => t.slots.indexOf(s) >= 0); });
  Object.keys(c.input.probes_used).forEach((k) => { good = good && ids.indexOf(k) >= 0; });
  ok(good, "masukan kasus valid: " + c.id);
});

/* 2. aturan pada keluaran contoh */
const byId = (id) => cases.filter((c) => c.id === id)[0];
const goodC = byId("good_specific"), goodOut = {
  assessment: { tindakan: true, pelaku: true, spesifik: true, konteks: true, standar: false },
  extracted: [
    { topic: "main_tasks", kind: "behaviour", text: "Menyusun user flow checkout dari hasil wawancara pengguna dan data funnel", evidence: ["menyusun user flow checkout dari hasil wawancara pengguna dan data funnel"], confidence: 0.9 },
    { topic: "main_tasks", kind: "behaviour", text: "Menguji prototipe ke pengguna sebelum diserahkan ke developer", evidence: ["menguji prototipenya sebelum diserahkan ke developer"], confidence: 0.9 },
    { topic: "main_tasks", kind: "behaviour", text: "Memeriksa design system sebelum membuat komponen baru", evidence: ["dia harus cek dulu di design system"], confidence: 0.85 }
  ],
  slots_filled: [{ topic: "main_tasks", slot: "Tugas inti disebut" }, { topic: "main_tasks", slot: "Ada contoh nyata" }],
  flags: [],
  next: { action: "next_topic", topic: "goals", reason: "konfirmasi, lalu ke topik berikutnya", question: "Kalau orang ini berhasil, apa yang sudah berubah setelah 6 bulan?" }
};
ok(R.validateOutput(goodOut, goodC.input).length === 0, "keluaran baik lolos validasi: " + R.validateOutput(goodOut, goodC.input).join("; "));
ok(R.checkExpect(goodOut, goodC.expect, goodC.input).length === 0, "keluaran baik memenuhi harapan kasus good_specific: " + R.checkExpect(goodOut, goodC.expect, goodC.input).join("; "));

const bad = JSON.parse(JSON.stringify(goodOut));
bad.extracted[0].evidence = ["kutipan yang dikarang model"];
ok(R.validateOutput(bad, goodC.input).some((e) => /kutipan tidak ada/.test(e)), "kutipan karangan ditolak");
const two = JSON.parse(JSON.stringify(goodOut)); two.next.question = "Apa hasilnya? Siapa yang terlibat?";
ok(R.validateOutput(two, goodC.input).some((e) => /lebih dari satu/.test(e)), "dua pertanyaan ditolak");
const cl = JSON.parse(JSON.stringify(goodOut)); cl.next.action = "close";
ok(R.validateOutput(cl, goodC.input).some((e) => /tidak boleh menutup/.test(e)), "model tidak boleh menutup sendiri");
const probe = JSON.parse(JSON.stringify(goodOut)), pc = byId("dont_know_after_probes"); probe.next = { action: "probe", topic: "critical_situation", reason: "gali", question: "Bisa diceritakan lebih jauh?" }; probe.extracted = []; probe.slots_filled = [];
ok(R.validateOutput(probe, pc.input).some((e) => /melebihi 2/.test(e)), "probe ke-3 ditolak");
const slotBad = JSON.parse(JSON.stringify(goodOut)); slotBad.slots_filled = [{ topic: "main_tasks", slot: "Slot palsu" }];
ok(R.validateOutput(slotBad, goodC.input).some((e) => /slot tidak dikenal/.test(e)), "slot palsu ditolak");

/* harapan kasus vague_generic: keluaran yang mengarang butir harus gagal */
const vg = byId("vague_generic"), vgBad = { assessment: { tindakan: true, pelaku: true, spesifik: true, konteks: true, standar: true }, extracted: [{ topic: "main_tasks", kind: "behaviour", text: "Berkomunikasi dengan tim", evidence: ["komunikatif"], confidence: 0.9 }], slots_filled: [], flags: [], next: { action: "next_topic", topic: "goals", reason: "lanjut", question: "Apa hasilnya?" } };
ok(R.checkExpect(vgBad, vg.expect, vg.input).length >= 3, "keluaran yang mengarang dari jawaban umum gagal harapan (" + R.checkExpect(vgBad, vg.expect, vg.input).length + " pelanggaran)");

/* 3. kecukupan */
const full = (profile, skip) => { const filled = {}; cfg[profile].topics.forEach((t) => { if (t.id !== skip) filled[t.id] = t.slots.slice(); }); return R.buildState(profile, filled, {}); };
ok(R.sufficiency("sme", full("sme"), 10, true).level === "green", "SME lengkap = hijau");
ok(R.sufficiency("sme", full("sme"), 8, true).level === "yellow", "kurang butir saja = oranye");
ok(R.sufficiency("sme", full("sme", "strong_vs_weak"), 12, true).level === "red", "pembeda kinerja kosong = merah");
ok(R.sufficiency("sme", full("sme"), 12, false).level === "yellow", "rangkuman belum dikonfirmasi = oranye");
ok(R.sufficiency("incumbent", full("incumbent"), 6, true).level === "green", "incumbent lengkap = hijau");
ok(R.sufficiency("incumbent", full("incumbent", "hard_to_learn"), 6, true).level === "red", "incumbent tanpa 'sulit dipelajari' = merah");
const st = R.applyOutput(R.buildState("sme", {}, {}), goodOut);
ok(R.coverageOf(st[0]) === "partial" && R.coverageOf(st[1]) === "empty", "cakupan dihitung dari slot terisi");

console.log(fails ? "\n" + fails + " pemeriksaan gagal" : "\nsemua pemeriksaan lolos");
process.exit(fails ? 1 : 0);
