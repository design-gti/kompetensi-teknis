"use strict";
/* Pemeriksaan tanpa model: node ai/draft/check.js */
const R = require("./rules"), C = require("./cases.json").cases;
let fail = 0;
const ok = (c, m) => { if (!c) fail++; console.log((c ? "ok     " : "GAGAL  ") + m); };
const rich = C.filter((c) => c.id === "rich")[0].input, ev = rich.evidence, names = rich.names;

ok(ev.every((e) => e.quote && e.text && e.topic && e.role), "data rich: semua butir lengkap");
ok(new Set(ev.map((e) => e.id)).size === ev.length, "data rich: ID unik");

const goodG = { aspects: [
  { name: "Perancangan Alur Berbasis Riset", definition: "Menyusun alur produk dari temuan riset dan data perilaku pengguna lalu memvalidasinya.", cluster: "Teknikal", freq: "weekly", direction: "expected", condition: "", priority: "main", evidence_ids: ["e1", "e2", "e3", "e4"], rationale: "x" },
  { name: "Pengelolaan Design System dan Handoff", definition: "Menjaga konsistensi lewat design system dan menyusun spesifikasi handoff yang jelas.", cluster: "Teknikal", freq: "daily", direction: "expected", condition: "", priority: "main", evidence_ids: ["e6", "e7", "e8", "e14", "e17"], rationale: "x" }
], conflicts: [], gaps: ["Pengujian aksesibilitas"] };
ok(R.validateGroup(goodG, ev, names).length === 0, "grup baik: lolos");
const badG1 = JSON.parse(JSON.stringify(goodG)); badG1.aspects[0].evidence_ids.push("e99");
ok(R.validateGroup(badG1, ev, names).some((m) => /tidak ada/.test(m)), "grup: evidence karangan ditolak");
const badG2 = JSON.parse(JSON.stringify(goodG)); badG2.aspects[0].name = "Alur Riset Iqbal";
ok(R.validateGroup(badG2, ev, names).some((m) => /nama orang/.test(m)), "grup: nama orang ditolak");
const badG3 = JSON.parse(JSON.stringify(goodG)); badG3.aspects[1].evidence_ids = ["e5", "e12"];
ok(R.validateGroup(badG3, ev, names).some((m) => /bukti behaviour/.test(m)), "grup: aspek hanya berisi fakta ditolak");
const badG4 = JSON.parse(JSON.stringify(goodG)); badG4.aspects[1].name = badG4.aspects[0].name;
ok(R.validateGroup(badG4, ev, names).some((m) => /ganda/.test(m)), "grup: nama ganda ditolak");
const many = { aspects: [], conflicts: [], gaps: [] }; for (let i = 0; i < 9; i++) many.aspects.push(Object.assign({}, goodG.aspects[0], { name: "Aspek nomor " + (i + 1) }));
ok(R.validateGroup(many, ev, names).some((m) => /lebih dari 8/.test(m)), "grup: lebih dari 8 aspek ditolak");

const mk = (l, t, ids) => ({ level: l, text: t, core: "Menguji solusi sebelum diterapkan", context: "prototipe", evidence_ids: ids });
const goodA = { standard_level: 3, level_confidence: "high", evidence_specific: true, level_reason: "SME menyebut alur harus divalidasi mandiri.",
  level_texts: ["Mengikuti riset yang ada dengan arahan.", "Menerapkan metode riset standar dengan arahan sesekali.", "Merancang alur dari riset secara mandiri lalu memvalidasinya.", "Menjadi rujukan riset bagi beberapa tim.", "Menetapkan praktik riset di organisasi."],
  low_anchor: "Membuat tampilan dari asumsi tanpa melihat data pengguna.", high_anchor: "Menyusun alur dari riset dan data funnel lalu menguji prototipe ke pengguna.",
  behaviours: [
    mk(1, "Mengikuti sesi usability test yang disiapkan rekan senior", []), mk(2, "Mencatat temuan riset dan menyalinnya ke dokumen tim", []),
    mk(3, "Menyusun user flow dari temuan wawancara pengguna", ["e1"]), mk(3, "Menguji prototipe ke pengguna sebelum diserahkan ke developer", ["e3"]),
    mk(4, "Mengajari junior memvalidasi alur ke pengguna dengan metode yang tepat", []), mk(5, "Menetapkan standar validasi alur yang dipakai semua tim produk", [])
  ] };
const mine = ["e1", "e2", "e3", "e4"];
ok(R.validateAspect(goodA, mine, ev, names).length === 0, "aspek baik: lolos");
const bad0 = (f) => { const o = JSON.parse(JSON.stringify(goodA)); f(o); return R.validateAspect(o, mine, ev, names); };
ok(bad0((o) => { delete o.evidence_specific; }).some((m) => /evidence_specific/.test(m)), "aspek: evidence_specific wajib");
const bad = (f) => { const o = JSON.parse(JSON.stringify(goodA)); f(o); return R.validateAspect(o, mine, ev, names); };
ok(bad((o) => { o.behaviours[2].evidence_ids = []; }).some((m) => /level standar wajib/.test(m)), "aspek: level standar tanpa bukti ditolak");
ok(bad((o) => { o.behaviours[2].evidence_ids = ["e6"]; }).some((m) => /bukan milik aspek/.test(m)), "aspek: bukti milik aspek lain ditolak");
ok(bad((o) => { o.behaviours[2].evidence_ids = ["e77"]; }).some((m) => /tidak ada/.test(m)), "aspek: bukti karangan ditolak");
ok(bad((o) => { o.behaviours = o.behaviours.filter((b) => b.level !== 4); }).some((m) => /level 4 belum/.test(m)), "aspek: level tanpa behaviour ditolak");
ok(bad((o) => { o.behaviours[0].text = "Membantu Iqbal menyiapkan sesi usability test"; }).some((m) => /nama orang/.test(m)), "aspek: nama orang ditolak");
ok(bad((o) => { o.standard_level = 7; }).some((m) => /1-5/.test(m)), "aspek: level 7 ditolak");
ok(bad((o) => { o.level_texts.pop(); }).some((m) => /5 kalimat/.test(m)), "aspek: level_texts kurang ditolak");
ok(bad((o) => { o.behaviours[3].text = o.behaviours[2].text; }).some((m) => /ganda/.test(m)), "aspek: teks ganda ditolak");
ok(bad((o) => { o.behaviours[0].text = "Membantu"; }).some((m) => /6-32 kata/.test(m)), "aspek: teks terlalu pendek ditolak");

const st = R.strength(["e1", "e2", "e3", "e4"], ev);
ok(st.ev === "strong", "kekuatan: 4 butir dari 3 topik = strong");
ok(R.strength(["e1"], ev).ev === "weak" && R.strength(["e1", "e3"], ev).ev === "mod", "kekuatan: 1 butir weak, 2 butir mod");
ok(R.strength(["e5", "e12"], ev).ev === "weak", "kekuatan: butir fact tidak dihitung");

const draft = R.assemble(goodG, [goodA, null], ev, { uncovered: ["Kedalaman dan frekuensi"] });
const a1 = draft.aspects[0];
ok(a1.behaviours[3].length === 2 && a1.behaviours[3][0].kind === "i" && /wawancara/.test(a1.behaviours[3][0].quote), "rakit: behaviour bukti membawa kutipan asli dan kind i");
ok(a1.behaviours[1][0].kind === "ai" && a1.behaviours[1][0].quote === null, "rakit: tanpa bukti = disusun AI, tanpa kutipan");
ok(draft.aspects[1].failed === true, "rakit: aspek gagal ditandai");
ok(draft.flags.some((f) => f.type === "failed") && draft.flags.some((f) => f.type === "gap") && draft.flags.some((f) => f.type === "topic"), "rakit: flag gagal, gap, dan topik belum tergali");
ok(draft.flags.some((f) => f.type === "unused"), "rakit: butir yang belum masuk aspek dilaporkan");
const g2 = JSON.parse(JSON.stringify(goodG)); g2.conflicts = [{ note: "level berbeda", evidence_ids: ["e3"] }];
ok(R.assemble(g2, [goodA, null], ev, {}).aspects[0].flags.some((f) => /Pertentangan/.test(f)), "rakit: pertentangan menempel ke aspek terkait");
const vague = JSON.parse(JSON.stringify(goodA)); vague.evidence_specific = false;
ok(R.assemble(goodG, [vague, null], ev, {}).aspects[0].ev === "weak", "rakit: bukti kabur menurunkan ke lemah");
const low = JSON.parse(JSON.stringify(goodA)); low.level_confidence = "low";
ok(R.assemble(goodG, [low, null], ev, {}).aspects[0].flags.some((f) => /Level standar belum jelas/.test(f)), "rakit: level tidak pasti ditandai");

console.log(fail ? "\n" + fail + " gagal" : "\nsemua lolos"); process.exit(fail ? 1 : 0);
