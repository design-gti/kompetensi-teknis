"use strict";
/* Uji penyusunan draf dengan model asli (data uji rekaan, bukan data nyata).
   node ai/draft/run.js [--model gpt-6-luna] [--case rich] */
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");
try { fs.readFileSync(path.join(root, ".env.local"), "utf8").split("\n").forEach((l) => { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2]; }); } catch (e) { /* tidak ada */ }
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
const model = arg("model", "gpt-6-luna"), only = arg("case", null), key = process.env.OPENAI_API_KEY || process.env.OPEN_API_KEY;
if (!key) { console.error("Key tidak ditemukan di .env.local"); process.exit(1); }
const { generate } = require("./pipeline"), { makeAsk } = require("./llm"), cases = require("./cases.json").cases.filter((c) => !only || c.id === only);

function check(c, d) {
  const e = c.expect, errs = [], A = d.aspects;
  if (e.aspects_min && A.length < e.aspects_min) errs.push("aspek " + A.length + " < " + e.aspects_min);
  if (e.aspects_max && A.length > e.aspects_max) errs.push("aspek " + A.length + " > " + e.aspects_max);
  if (e.no_failed && A.some((a) => a.failed)) errs.push("ada aspek gagal disusun");
  if (e.min_strong_or_mod && A.filter((a) => a.ev === "strong" || a.ev === "mod").length < e.min_strong_or_mod) errs.push("bukti kuat/sedang kurang dari " + e.min_strong_or_mod);
  if (e.weak_flagged && !A.some((a) => a.ev === "weak")) errs.push("tidak ada aspek ditandai lemah");
  if (e.conflict_flagged && !d.aspects.some((a) => a.flags.some((f) => /Pertentangan/.test(f)))) errs.push("pertentangan tidak ditandai");
  return errs;
}

(async () => {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-"), all = []; let pass = 0;
  console.log("Model: " + model + "\n");
  for (const c of cases) {
    const t0 = Date.now();
    try {
      const d = await generate(JSON.parse(JSON.stringify(c.input)), makeAsk({ key, model }));
      const errs = check(c, d); if (!errs.length) pass++;
      console.log((errs.length ? "GAGAL  " : "LOLOS  ") + c.id + "  " + d.aspects.length + " aspek, " + d.stats.tokens.calls + " panggilan, " + d.stats.tokens.in + "/" + d.stats.tokens.out + " token, " + ((Date.now() - t0) / 1000).toFixed(1) + " dtk");
      errs.forEach((m) => console.log("        - " + m));
      d.aspects.forEach((a) => console.log("        · " + a.name + " [" + a.cluster + ", L" + (a.level || "-") + ", " + (a.ev || "-") + (a.levelConf === "low" ? ", level ragu" : "") + "]" + (a.failed ? " GAGAL" : "")));
      d.flags.forEach((f) => console.log("        ! " + f.note));
      all.push({ id: c.id, errs, draft: d });
    } catch (e) { console.log("ERROR  " + c.id + ": " + (e.message || e) + (e.errs ? " | " + e.errs.slice(0, 4).join("; ") : "")); all.push({ id: c.id, error: String(e.message || e), errs: e.errs || [] }); }
  }
  fs.mkdirSync(path.join(__dirname, "results"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "results", model + "-" + stamp + ".json"), JSON.stringify(all, null, 1));
  console.log("\n" + pass + "/" + cases.length + " lolos");
})();
