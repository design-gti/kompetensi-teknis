"use strict";
/* Aturan yang dipegang KODE (bukan model) untuk penyusunan draf:
   validasi keluaran tiap tahap, kekuatan bukti, dan perakitan draf akhir.
   Model hanya mengelompokkan dan menulis; kutipan selalu diambil dari bukti asli lewat ID. */

const CLUSTERS = ["Teknikal", "General"], FREQS = ["daily", "weekly", "monthly", "rare"], DIRS = ["expected", "situational"], PRIS = ["main", "mid", "sup"];
const MAX_ASPECTS = 8, SCALE = 5;

const norm = (s) => String(s == null ? "" : s).toLowerCase().replace(/\s+/g, " ").trim();
const words = (s) => norm(s).split(" ").filter(Boolean);
const isStr = (v) => typeof v === "string";
const asId = (v) => (typeof v === "string" ? v : "");

function hasName(text, names) {
  const t = " " + norm(text).replace(/[^\p{L}\p{N} ]/gu, " ") + " ";
  return (names || []).filter((n) => n && n.length > 2).some((n) => t.indexOf(" " + norm(n) + " ") >= 0);
}

function evIndex(evidence) { const m = {}; (evidence || []).forEach((e) => { m[e.id] = e; }); return m; }

/* ---------- tahap 1: pengelompokan ---------- */
function validateGroup(out, evidence, names) {
  const errs = [], idx = evIndex(evidence);
  if (!out || typeof out !== "object") return ["keluaran bukan objek"];
  if (!Array.isArray(out.aspects) || !out.aspects.length) return ["aspects kosong"];
  if (out.aspects.length > MAX_ASPECTS) errs.push("aspek lebih dari " + MAX_ASPECTS);
  const beh = (evidence || []).filter((e) => e.kind === "behaviour").length;
  if (beh && out.aspects.length > Math.max(1, Math.ceil(beh / 2))) errs.push("terlalu banyak aspek untuk " + beh + " behaviour");
  const seen = {}, use = {};
  out.aspects.forEach((a, i) => {
    const p = "aspek " + (i + 1) + ": ";
    if (!a || typeof a !== "object") { errs.push(p + "bukan objek"); return; }
    if (!isStr(a.name) || words(a.name).length < 2 || words(a.name).length > 8) errs.push(p + "nama harus 2-8 kata");
    else if (seen[norm(a.name)]) errs.push(p + "nama ganda"); else seen[norm(a.name)] = 1;
    if (hasName(a.name + " " + a.definition + " " + a.condition, names)) errs.push(p + "memuat nama orang");
    if (!isStr(a.definition) || words(a.definition).length < 5) errs.push(p + "definisi terlalu pendek");
    if (CLUSTERS.indexOf(a.cluster) < 0) errs.push(p + "cluster tidak valid");
    if (FREQS.indexOf(a.freq) < 0) errs.push(p + "freq tidak valid");
    if (DIRS.indexOf(a.direction) < 0) errs.push(p + "direction tidak valid");
    if (PRIS.indexOf(a.priority) < 0) errs.push(p + "priority tidak valid");
    if (!Array.isArray(a.evidence_ids) || !a.evidence_ids.length) { errs.push(p + "evidence_ids kosong"); return; }
    let nb = 0;
    a.evidence_ids.forEach((id) => {
      const e = idx[asId(id)];
      if (!e) { errs.push(p + "evidence " + id + " tidak ada"); return; }
      use[id] = (use[id] || 0) + 1; if (e.kind === "behaviour") nb++;
    });
    if (!nb) errs.push(p + "tidak punya bukti behaviour");
  });
  Object.keys(use).forEach((id) => { if (use[id] > 2) errs.push("butir " + id + " dipakai di lebih dari dua aspek"); });
  (out.conflicts || []).forEach((c, i) => {
    if (!c || !isStr(c.note) || !Array.isArray(c.evidence_ids)) errs.push("conflict " + (i + 1) + " tidak valid");
    else c.evidence_ids.forEach((id) => { if (!idx[asId(id)]) errs.push("conflict " + (i + 1) + ": evidence " + id + " tidak ada"); });
  });
  if (!Array.isArray(out.gaps)) errs.push("gaps harus array");
  return errs;
}

/* ---------- tahap 2: level dan behaviour per aspek ---------- */
function validateAspect(out, aspectEvIds, evidence, names) {
  const errs = [], idx = evIndex(evidence), mine = {};
  aspectEvIds.forEach((id) => { mine[id] = 1; });
  if (!out || typeof out !== "object") return ["keluaran bukan objek"];
  const sl = out.standard_level;
  if (!Number.isInteger(sl) || sl < 1 || sl > SCALE) errs.push("standard_level harus 1-5");
  if (["high", "low"].indexOf(out.level_confidence) < 0) errs.push("level_confidence harus high/low");
  if (typeof out.evidence_specific !== "boolean") errs.push("evidence_specific harus boolean");
  if (!isStr(out.level_reason) || !out.level_reason.trim()) errs.push("level_reason kosong");
  if (!Array.isArray(out.level_texts) || out.level_texts.length !== SCALE || out.level_texts.some((t) => !isStr(t) || words(t).length < 4 || t.length > 260)) errs.push("level_texts harus 5 kalimat (4+ kata, maks 260 karakter)");
  if (!isStr(out.low_anchor) || !out.low_anchor.trim() || !isStr(out.high_anchor) || !out.high_anchor.trim()) errs.push("anchor rendah/tinggi kosong");
  if (!Array.isArray(out.behaviours)) return errs.concat("behaviours bukan array");
  const per = {}, seen = {};
  out.behaviours.forEach((b, i) => {
    const p = "behaviour " + (i + 1) + ": ";
    if (!b || typeof b !== "object") { errs.push(p + "bukan objek"); return; }
    if (!Number.isInteger(b.level) || b.level < 1 || b.level > SCALE) { errs.push(p + "level tidak valid"); return; }
    per[b.level] = (per[b.level] || 0) + 1;
    const n = words(b.text).length;
    if (!isStr(b.text) || n < 6 || n > 32) errs.push(p + "teks harus 6-32 kata");
    else if (seen[norm(b.text)]) errs.push(p + "teks ganda"); else seen[norm(b.text)] = 1;
    if (hasName([b.text, b.core, b.context].join(" "), names)) errs.push(p + "memuat nama orang");
    if (!Array.isArray(b.evidence_ids)) { errs.push(p + "evidence_ids bukan array"); return; }
    b.evidence_ids.forEach((id) => { if (!idx[asId(id)]) errs.push(p + "evidence " + id + " tidak ada"); else if (!mine[id]) errs.push(p + "evidence " + id + " bukan milik aspek ini"); });
    if (b.level === sl) {
      if (!b.evidence_ids.length) errs.push(p + "di level standar wajib punya evidence_ids");
      if (!isStr(b.core) || !b.core.trim()) errs.push(p + "core wajib di level standar");
    }
  });
  for (let l = 1; l <= SCALE; l++) {
    if (!per[l]) errs.push("level " + l + " belum punya behaviour");
    else if (per[l] > 4) errs.push("level " + l + " lebih dari 4 behaviour");
  }
  if (Number.isInteger(sl) && per[sl] && per[sl] < 2 && aspectEvIds.length >= 3) errs.push("level standar sebaiknya 2-4 behaviour");
  if (hasName([out.level_reason, out.low_anchor, out.high_anchor].concat(out.level_texts || []).join(" "), names)) errs.push("teks level memuat nama orang");
  return errs;
}

/* ---------- kekuatan bukti ---------- */
function strength(evIds, evidence) {
  const idx = evIndex(evidence), es = evIds.map((id) => idx[id]).filter((e) => e && e.kind === "behaviour");
  const topics = {}, who = {};
  es.forEach((e) => { topics[e.topic] = 1; who[e.who] = 1; });
  const n = es.length, t = Object.keys(topics).length, s = Object.keys(who).length;
  const ev = n >= 3 && t >= 2 ? "strong" : n >= 2 ? "mod" : "weak";
  const why = n + " butir behaviour dari " + t + " topik interview" + (s > 1 ? " dan " + s + " narasumber" : "") + ".";
  return { ev, why, n, topics: t, sources: s };
}

/* ---------- perakitan draf ---------- */
function assemble(group, aspectOuts, evidence, ctx) {
  const idx = evIndex(evidence), flags = [], aspects = [];
  group.aspects.forEach((a, i) => {
    const out = aspectOuts[i], id = "d" + (i + 1), me = { id, name: a.name.trim(), def: a.definition.trim(), cluster: a.cluster, freq: a.freq, dir: a.direction, cond: a.direction === "situational" ? (a.condition || "").trim() : "", pri: a.priority, evIds: a.evidence_ids.slice(), link: "new", flags: [] };
    if (!out) { me.failed = true; me.flags.push("Level dan behaviour belum bisa disusun. Coba buat ulang draf."); aspects.push(me); flags.push({ aspect: id, type: "failed", note: me.name + ": belum bisa disusun" }); return; }
    me.level = out.standard_level; me.scale = SCALE; me.levelReason = out.level_reason.trim(); me.levelConf = out.level_confidence;
    me.levelTexts = out.level_texts.map((t) => t.trim()); me.low = out.low_anchor.trim(); me.high = out.high_anchor.trim();
    me.behaviours = {};
    for (let l = 1; l <= SCALE; l++) me.behaviours[l] = [];
    const used = {};
    out.behaviours.forEach((b) => {
      const ev = b.evidence_ids.map((id2) => idx[id2]).filter(Boolean), first = ev.filter((e) => e.kind === "behaviour")[0] || ev[0];
      b.evidence_ids.forEach((x) => { used[x] = 1; });
      me.behaviours[b.level].push({ t: b.text.trim(), core: (b.core || "").trim(), ctx: (b.context || "").trim(), kind: ev.length ? "i" : "ai", who: first ? first.who : null, role: first ? first.role : null, quote: first ? first.quote : null, evIds: b.evidence_ids.slice() });
    });
    const st = strength(Object.keys(used), evidence); me.ev = st.ev; me.evWhy = st.why;
    if (out.evidence_specific === false && st.ev !== "weak") { me.ev = "weak"; me.evWhy = st.why + " Isinya masih umum, belum ada contoh konkret."; }
    me.src = Array.from(new Set(Object.keys(used).map((x) => idx[x] && idx[x].who).filter(Boolean)));
    if (me.ev === "weak") me.flags.push("Bukti lemah: " + me.evWhy);
    if (out.level_confidence === "low") me.flags.push("Level standar belum jelas dari bukti (dipilih 3). Mohon konfirmasi SME.");
    const mine = {}; a.evidence_ids.forEach((x) => { mine[x] = 1; });
    (group.conflicts || []).forEach((c) => { if (c.evidence_ids.some((x) => mine[x])) me.flags.push("Pertentangan antar narasumber: " + c.note); });
    me.flags.forEach((f) => flags.push({ aspect: id, type: "check", note: me.name + ": " + f }));
    aspects.push(me);
  });
  (group.gaps || []).forEach((g) => flags.push({ aspect: null, type: "gap", note: "Belum tercakup bukti: " + g }));
  ((ctx && ctx.uncovered) || []).forEach((t) => flags.push({ aspect: null, type: "topic", note: "Topik interview belum tergali penuh: " + t }));
  const unused = evidence.filter((e) => e.kind === "behaviour" && !group.aspects.some((a) => a.evidence_ids.indexOf(e.id) >= 0));
  if (unused.length) flags.push({ aspect: null, type: "unused", note: unused.length + " butir behaviour belum masuk aspek mana pun." });
  return { aspects, flags, stats: { evidence: evidence.length, behaviours: evidence.filter((e) => e.kind === "behaviour").length, unused: unused.length } };
}

module.exports = { validateGroup, validateAspect, strength, assemble, hasName, norm, words, SCALE, MAX_ASPECTS };
