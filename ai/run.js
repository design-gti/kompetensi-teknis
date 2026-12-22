"use strict";
/* Jalankan kasus uji ke satu model lewat API yang kompatibel dengan OpenAI.
   node ai/run.js [--model gpt-5-nano] [--case id] [--effort minimal] [--dry]
   Key dibaca dari .env.local (OPENAI_API_KEY atau OPEN_API_KEY). Key tidak pernah dicetak. */
const fs = require("fs"), path = require("path");
const R = require("./rules");
const schema = fs.readFileSync(path.join(__dirname, "schema.json"), "utf8");
const cases = require("./cases.json").cases;

const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : true); };
const model = arg("model", "gpt-5-nano"), only = arg("case", null), effort = arg("effort", null), dry = !!arg("dry", false);

/* .env.local */
const env = {};
try { fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split("\n").forEach((l) => { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/); if (m) env[m[1]] = m[2]; }); } catch (e) { /* tidak ada */ }
const key = process.env.OPENAI_API_KEY || env.OPENAI_API_KEY || process.env.OPEN_API_KEY || env.OPEN_API_KEY || "";
const base = key.indexOf("sk-or-") === 0 ? "https://openrouter.ai/api/v1" : "https://api.openai.com/v1";

/* system prompt = blok kode pertama setelah "## Sistem" */
const md = fs.readFileSync(path.join(__dirname, "prompt.id.md"), "utf8");
const sys = md.split("## Sistem")[1].split("```")[1].trim() + "\n\nSKEMA KELUARAN (JSON Schema):\n" + schema;

function userMessage(c) {
  const i = c.input;
  return JSON.stringify({
    profile: i.profile, speaker_name: i.speaker_name,
    job: { title: "Product Designer", context: "Perusahaan e-commerce; tim desain 6 orang; produk utama aplikasi belanja." },
    topics_state: R.buildState(i.profile, i.filled, i.probes_used),
    history: i.history.slice(-3), current: i.current, answer: i.answer
  });
}

async function call(c) {
  const body = { model, response_format: { type: "json_object" }, max_completion_tokens: 4000, messages: [{ role: "system", content: sys }, { role: "user", content: userMessage(c) }] };
  if (effort) body.reasoning_effort = effort;
  const t0 = Date.now();
  const res = await fetch(base + "/chat/completions", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + key }, body: JSON.stringify(body) });
  const txt = await res.text();
  if (!res.ok) throw new Error("HTTP " + res.status + " " + txt.slice(0, 300).replace(key, "***"));
  const j = JSON.parse(txt);
  return { text: j.choices[0].message.content, ms: Date.now() - t0, usage: j.usage || {} };
}

(async () => {
  const list = cases.filter((c) => !only || c.id === only);
  if (!list.length) { console.log("kasus tidak ditemukan: " + only); process.exit(1); }
  if (dry) { console.log("[dry] model=" + model + " base=" + base + " key=" + (key ? "ada" : "TIDAK ADA") + " kasus=" + list.length + "\n--- pesan pengguna (kasus pertama) ---\n" + JSON.stringify(JSON.parse(userMessage(list[0])), null, 1).slice(0, 900) + "\n..."); return; }
  if (!key) { console.log("Key tidak ditemukan di .env.local (OPENAI_API_KEY atau OPEN_API_KEY)."); process.exit(1); }
  let pass = 0, tin = 0, tout = 0; const results = [];
  for (const c of list) {
    let line = "", rec = { id: c.id };
    try {
      const r = await call(c); let out; rec.raw = r.text; rec.ms = r.ms; rec.usage = r.usage;
      tin += r.usage.prompt_tokens || 0; tout += r.usage.completion_tokens || 0;
      try { out = JSON.parse(r.text); } catch (e) { out = null; }
      const errs = out ? R.validateOutput(out, c.input) : ["JSON rusak"];
      const fails = out && !errs.length ? R.checkExpect(out, c.expect, c.input) : [];
      rec.validation = errs; rec.expect = fails; rec.ok = !errs.length && !fails.length;
      if (rec.ok) pass++;
      line = (rec.ok ? "LOLOS  " : "GAGAL  ") + c.id + "  (" + r.ms + " ms)" + (out ? "  -> " + out.next.action + ": " + out.next.question : "");
      errs.concat(fails).forEach((e) => { line += "\n          - " + e; });
    } catch (e) { rec.ok = false; rec.error = String(e.message); line = "ERROR  " + c.id + "  " + rec.error; }
    results.push(rec); console.log(line);
  }
  console.log("\n" + pass + "/" + list.length + " lolos  model=" + model + "  token masuk=" + tin + " keluar=" + tout);
  fs.mkdirSync(path.join(__dirname, "results"), { recursive: true });
  const f = path.join(__dirname, "results", model.replace(/[^\w.-]/g, "_") + "-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json");
  fs.writeFileSync(f, JSON.stringify({ model, effort, pass, total: list.length, results }, null, 2)); console.log("hasil: " + path.relative(process.cwd(), f));
})();
