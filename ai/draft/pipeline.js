"use strict";
/* Alur penyusunan draf: tahap 1 (kelompokkan aspek) lalu tahap 2 (level + behaviour per aspek, paralel).
   Dipakai bersama oleh api/draft.js dan run.js. `ask(messages)` mengembalikan {text, usage}. */
const fs = require("fs"), path = require("path");
const R = require("./rules");

function load(file, schemaFile) {
  const md = fs.readFileSync(path.join(__dirname, file), "utf8");
  return md.split("\n## Sistem\n")[1].split("```")[1].trim() + "\n\nSKEMA KELUARAN (JSON Schema):\n" + fs.readFileSync(path.join(__dirname, schemaFile), "utf8");
}
const SYS_GROUP = load("prompt.group.md", "schema.group.json"), SYS_ASPECT = load("prompt.aspect.md", "schema.aspect.json");

function addUsage(t, u) { u = u || {}; t.in += u.prompt_tokens || 0; t.out += u.completion_tokens || 0; t.calls += 1; }

/* satu tahap: panggil, parse, validasi; bila ditolak, ulang satu kali dengan umpan balik */
async function step(ask, system, user, validate, tot) {
  const msgs = [{ role: "system", content: system }, { role: "user", content: JSON.stringify(user) }];
  let r = await ask(msgs); addUsage(tot, r.usage);
  let out = null, errs;
  try { out = JSON.parse(r.text); errs = validate(out); } catch (e) { errs = ["JSON rusak"]; }
  if (errs.length) {
    msgs.push({ role: "assistant", content: r.text }, { role: "user", content: "Keluaranmu ditolak validator: " + errs.slice(0, 6).join("; ") + ". Perbaiki dan balas hanya dengan JSON yang valid." });
    r = await ask(msgs); addUsage(tot, r.usage);
    try { out = JSON.parse(r.text); errs = validate(out); } catch (e) { errs = ["JSON rusak"]; }
  }
  return { out: errs.length ? null : out, errs };
}

/* bundle: { job:{title,context}, evidence:[{id,role,who,topic,kind,text,quote}], uncovered:[string], names:[string] } */
async function generate(bundle, ask, onProgress) {
  const t0 = Date.now(), tot = { in: 0, out: 0, calls: 0 }, ev = bundle.evidence, names = bundle.names || [];
  const say = (m) => { try { onProgress && onProgress(m); } catch (e) { /* abaikan */ } };
  const slim = (e) => ({ id: e.id, role: e.role, who: e.who, topic: e.topic, kind: e.kind, text: e.text, quote: e.quote });
  say("Mengelompokkan aspek…");
  const g = await step(ask, SYS_GROUP, { job: bundle.job, evidence: ev.map(slim) }, (o) => R.validateGroup(o, ev, names), tot);
  if (!g.out) { const e = new Error("group_failed"); e.errs = g.errs; throw e; }
  say("Menyusun level dan behaviour…");
  const outs = await Promise.all(g.out.aspects.map(async (a) => {
    const mine = ev.filter((e) => a.evidence_ids.indexOf(e.id) >= 0);
    const r = await step(ask, SYS_ASPECT, { job: bundle.job, aspect: { name: a.name, definition: a.definition, cluster: a.cluster, freq: a.freq, direction: a.direction, condition: a.condition }, evidence: mine.map(slim), scale: R.SCALE }, (o) => R.validateAspect(o, a.evidence_ids, ev, names), tot).catch((e) => ({ out: null, errs: [String(e.message || e)] }));
    return r.out ? r.out : null;
  }));
  const draft = R.assemble(g.out, outs, ev, { uncovered: bundle.uncovered });
  draft.stats.ms = Date.now() - t0; draft.stats.tokens = { in: tot.in, out: tot.out, calls: tot.calls };
  return draft;
}

module.exports = { generate, step, SYS_GROUP, SYS_ASPECT };
