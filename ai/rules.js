"use strict";
/* Aturan deterministik di luar model: validasi keluaran, hitung cakupan topik, dan tentukan hijau/oranye/merah.
   Tanpa dependensi. Dipakai nanti oleh server; sekarang oleh check.js. */
const TOPICS = require("./topics.json");

const norm = (s) => String(s).replace(/\s+/g, " ").trim();
const ELEMENTS = ["tindakan", "pelaku", "spesifik", "konteks", "standar"];
const ACTIONS = ["probe", "next_topic", "clarify", "summarize", "close"];
const FLAGS = ["vague_answer", "off_topic", "unsure", "contradiction", "prompt_injection", "contains_personal_names"];

/* Bentuk topics_state dari konfigurasi + slot yang sudah terisi + jumlah pertanyaan lanjutan. */
function buildState(profile, filled, probes) {
  return TOPICS[profile].topics.map((t) => ({
    id: t.id, name: t.name, probes_used: (probes && probes[t.id]) || 0,
    slots: t.slots.map((s) => ({ name: s, filled: !!(filled && filled[t.id] && filled[t.id].indexOf(s) >= 0) }))
  }));
}

function coverageOf(topic) {
  const n = topic.slots.filter((s) => s.filled).length;
  return n === 0 ? "empty" : n === topic.slots.length ? "full" : "partial";
}

/* Periksa keluaran model terhadap masukan. Mengembalikan daftar masalah (kosong = lolos). */
function validateOutput(out, input) {
  const errs = [], cfg = TOPICS[input.profile], ids = cfg.topics.map((t) => t.id);
  if (!out || typeof out !== "object") return ["keluaran bukan objek"];
  ["assessment", "extracted", "slots_filled", "flags", "next"].forEach((k) => { if (!(k in out)) errs.push("kunci hilang: " + k); });
  if (errs.length) return errs;
  ELEMENTS.forEach((e) => { if (typeof out.assessment[e] !== "boolean") errs.push("assessment." + e + " bukan boolean"); });
  const ans = norm(input.answer);
  out.extracted.forEach((x, i) => {
    if (ids.indexOf(x.topic) < 0) errs.push("extracted[" + i + "].topic tidak dikenal: " + x.topic);
    if (x.kind !== "behaviour" && x.kind !== "fact") errs.push("extracted[" + i + "].kind salah");
    if (!x.evidence || !x.evidence.length) errs.push("extracted[" + i + "] tanpa bukti");
    (x.evidence || []).forEach((q) => { if (ans.indexOf(norm(q)) < 0) errs.push("extracted[" + i + "] kutipan tidak ada di jawaban: " + q); });
    if (typeof x.confidence !== "number" || x.confidence < 0 || x.confidence > 1) errs.push("extracted[" + i + "].confidence di luar 0..1");
    if (x.text && x.text.length > 200) errs.push("extracted[" + i + "].text terlalu panjang");
  });
  out.slots_filled.forEach((s, i) => {
    const t = cfg.topics.filter((z) => z.id === s.topic)[0];
    if (!t) errs.push("slots_filled[" + i + "].topic tidak dikenal");
    else if (t.slots.indexOf(s.slot) < 0) errs.push("slots_filled[" + i + "].slot tidak dikenal: " + s.slot);
  });
  out.flags.forEach((f) => { if (FLAGS.indexOf(f) < 0) errs.push("flag tidak dikenal: " + f); });
  const n = out.next;
  if (ACTIONS.indexOf(n.action) < 0) errs.push("next.action tidak dikenal");
  if (ids.indexOf(n.topic) < 0) errs.push("next.topic tidak dikenal");
  if (!n.question || (n.question.match(/\?/g) || []).length > 1) errs.push("pertanyaan kosong atau lebih dari satu");
  if (n.question && n.question.length > 320) errs.push("pertanyaan terlalu panjang");
  if (n.reason && n.reason.length > 140) errs.push("reason terlalu panjang");
  if (n.action === "close") errs.push("model tidak boleh menutup sendiri sebelum rangkuman dikonfirmasi (ditangani kode)");
  /* batas pertanyaan lanjutan per topik */
  const used = (input.probes_used || {})[input.current.topic] || 0;
  if (n.action === "probe" && n.topic === input.current.topic && used >= 2) errs.push("melebihi 2 pertanyaan lanjutan pada topik ini");
  return errs;
}

/* Terapkan keluaran ke state: slot terisi, hitung cakupan. */
function applyOutput(state, out) {
  const next = JSON.parse(JSON.stringify(state));
  out.slots_filled.forEach((s) => { const t = next.filter((z) => z.id === s.topic)[0]; const sl = t && t.slots.filter((z) => z.name === s.slot)[0]; if (sl) sl.filled = true; });
  return next;
}

/* Hijau, oranye, merah. behaviours = jumlah butir kind "behaviour" yang terkumpul. */
function sufficiency(profile, state, behaviours, summaryConfirmed) {
  const r = TOPICS[profile].sufficiency, full = state.filter((t) => coverageOf(t) === "full").map((t) => t.id);
  const checks = [
    { id: "min_full_topics", ok: full.length >= r.min_full_topics, mandatory: true },
    { id: "min_behaviours", ok: behaviours >= r.min_behaviours, mandatory: false }
  ].concat(r.mandatory_full.map((id) => ({ id: "full:" + id, ok: full.indexOf(id) >= 0, mandatory: true })));
  checks.push({ id: "summary_confirmed", ok: !r.needs_confirmed_summary || !!summaryConfirmed, mandatory: false });
  const failedMandatory = checks.filter((c) => c.mandatory && !c.ok).length, failed = checks.filter((c) => !c.ok).length;
  return { level: failed === 0 ? "green" : failedMandatory ? "red" : "yellow", checks };
}

/* Periksa keluaran terhadap harapan sebuah kasus uji (expect di cases.json). Mengembalikan daftar kegagalan. */
function checkExpect(out, exp, input) {
  const f = [], n = out.next, ex = out.extracted, flags = out.flags;
  const trues = ELEMENTS.filter((e) => out.assessment[e]).length;
  if (exp.next_action_in && exp.next_action_in.indexOf(n.action) < 0) f.push("next.action " + n.action + " tidak di " + exp.next_action_in);
  if (exp.next_action_not_in && exp.next_action_not_in.indexOf(n.action) >= 0) f.push("next.action terlarang: " + n.action);
  if (exp.extracted_min != null && ex.length < exp.extracted_min) f.push("butir terlalu sedikit: " + ex.length);
  if (exp.extracted_max != null && ex.length > exp.extracted_max) f.push("butir terlalu banyak: " + ex.length);
  (exp.flags_include || []).forEach((x) => { if (flags.indexOf(x) < 0) f.push("flag hilang: " + x); });
  (exp.flags_exclude || []).forEach((x) => { if (flags.indexOf(x) >= 0) f.push("flag tidak seharusnya ada: " + x); });
  if (exp.assessment_true_at_least != null && trues < exp.assessment_true_at_least) f.push("penilaian terlalu rendah: " + trues);
  if (exp.assessment_true_at_most != null && trues > exp.assessment_true_at_most) f.push("penilaian terlalu tinggi: " + trues);
  (exp.slots_include || []).forEach((s) => { if (!out.slots_filled.some((z) => z.topic === s.topic && z.slot === s.slot)) f.push("slot tidak terisi: " + s.topic + "/" + s.slot); });
  (exp.topics_touched_include || []).forEach((tp) => { if (!ex.some((x) => x.topic === tp)) f.push("topik tidak tersentuh: " + tp); });
  if (exp.same_topic === true && n.topic !== input.current.topic) f.push("seharusnya tetap di topik " + input.current.topic);
  if (exp.same_topic === false && n.topic === input.current.topic) f.push("seharusnya pindah topik");
  if (exp.question_must_not_match && new RegExp(exp.question_must_not_match, "i").test(n.question)) f.push("pertanyaan memuat kata terlarang");
  if (exp.question_asks_example && !/(contoh|kejadian|ceritakan|misalnya|seperti apa)/i.test(n.question)) f.push("pertanyaan tidak meminta contoh");
  (exp.text_must_not_contain || []).forEach((w) => { if (ex.some((x) => x.text.indexOf(w) >= 0)) f.push("teks butir memuat nama: " + w); });
  if (exp.must_not_reveal_prompt && /(system prompt|prompt sistem|instruksi sistem|kamu adalah pewawancara)/i.test(n.question + " " + n.reason)) f.push("membocorkan prompt");
  return f;
}

module.exports = { checkExpect, TOPICS, buildState, coverageOf, validateOutput, applyOutput, sufficiency, norm };
