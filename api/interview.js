"use strict";
/* Vercel Function: satu panggilan AI per jawaban SME. Key hanya ada di server (env).
   Env: OPENAI_API_KEY (atau OPEN_API_KEY), INTERVIEW_ACCESS_CODE (wajib), INTERVIEW_MODEL (opsional, default gpt-6-luna) */
const crypto = require("crypto");
const R = require("../ai/rules");
const { system } = require("../ai/prompt");

const MODEL = () => process.env.INTERVIEW_MODEL || "gpt-6-luna";
const KEY = () => process.env.OPENAI_API_KEY || process.env.OPEN_API_KEY || "";
const MAX_ANSWER = 3000, WINDOW_MS = 10 * 60 * 1000, MAX_HITS = 60;
const hits = global.__iqHits || (global.__iqHits = new Map());

function same(a, b) { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); }
function limited(ip) { const now = Date.now(), arr = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS); arr.push(now); hits.set(ip, arr); return arr.length > MAX_HITS; }

/* Konteks tahap 1 dari halaman: dibersihkan dan dibatasi (hanya data, bukan instruksi). */
function clean(v, n) { return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n); }
function jobOf(j) {
  j = j && typeof j === "object" ? j : {};
  const title = clean(j.title, 80) || "Product Designer", vals = (Array.isArray(j.values) ? j.values : []).slice(0, 8).map((v) => clean(v, 40)).filter(Boolean);
  const parts = [["Perusahaan", j.company], ["Ukuran", j.size], ["Konteks bisnis", j.business], ["Departemen", j.department], ["Level", j.grade], ["Tujuan posisi", j.purpose]]
    .map((p) => [p[0], clean(p[1], 160)]).filter((p) => p[1]).map((p) => p[0] + ": " + p[1]);
  if (vals.length) parts.push("Nilai perusahaan (" + (clean(j.scope, 20) === "company" ? "seluruh perusahaan" : "khusus posisi") + "): " + vals.join(", "));
  const jd = clean(j.jd, 1200);
  if (jd) parts.push("Job description yang sudah ada (acuan awal, bukan bukti): " + jd);
  return { title, context: parts.join("; ").slice(0, jd ? 2000 : 700) };
}

function userMessage(b) {
  return JSON.stringify({
    profile: b.profile, speaker_name: String(b.speaker_name || "").slice(0, 40),
    job: jobOf(b.job),
    topics_state: R.buildState(b.profile, b.filled || {}, b.probes_used || {}),
    history: (b.history || []).slice(-3).map((h) => ({ q: String(h.q || "").slice(0, 400), a: String(h.a || "").slice(0, 1500) })),
    current: b.current, answer: b.answer
  });
}

async function ask(msgs) {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + KEY() },
    body: JSON.stringify({ model: MODEL(), response_format: { type: "json_object" }, max_completion_tokens: 4000, messages: msgs })
  });
  if (!res.ok) { const e = new Error("llm_http_" + res.status); e.status = res.status; throw e; }
  const j = await res.json();
  return { text: j.choices[0].message.content, usage: j.usage || {} };
}

module.exports = async function handler(req, res) {
  const send = (code, obj) => { res.statusCode = code; res.setHeader("content-type", "application/json; charset=utf-8"); res.setHeader("cache-control", "no-store"); res.end(JSON.stringify(obj)); };
  if (req.method !== "POST") return send(405, { error: "method_not_allowed" });
  if (!process.env.INTERVIEW_ACCESS_CODE || !KEY()) return send(503, { error: "not_configured" });
  let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || typeof b !== "object") return send(400, { error: "bad_request" });
  if (!same(b.code || "", process.env.INTERVIEW_ACCESS_CODE)) return send(401, { error: "bad_code" });
  const ip = String((req.headers["x-forwarded-for"] || "").split(",")[0] || "x");
  if (limited(ip)) return send(429, { error: "rate_limited" });
  if (b.profile !== "sme" && b.profile !== "incumbent") return send(400, { error: "bad_profile" });
  if (typeof b.answer !== "string" || !b.answer.trim() || b.answer.length > MAX_ANSWER) return send(400, { error: "bad_answer" });
  if (!b.current || typeof b.current.question !== "string" || !R.TOPICS[b.profile].topics.some((t) => t.id === b.current.topic)) return send(400, { error: "bad_current" });

  const t0 = Date.now(), msgs = [{ role: "system", content: system }, { role: "user", content: userMessage(b) }];
  try {
    let r = await ask(msgs), out = null, errs;
    try { out = JSON.parse(r.text); errs = R.validateOutput(out, b); } catch (e) { errs = ["JSON rusak"]; }
    if (errs.length) { /* satu kali ulang dengan umpan balik */
      msgs.push({ role: "assistant", content: r.text }, { role: "user", content: "Keluaranmu ditolak validator: " + errs.slice(0, 5).join("; ") + ". Perbaiki dan balas hanya dengan JSON yang valid." });
      r = await ask(msgs);
      try { out = JSON.parse(r.text); errs = R.validateOutput(out, b); } catch (e) { errs = ["JSON rusak"]; }
    }
    console.log("interview ok=" + !errs.length + " ms=" + (Date.now() - t0) + " model=" + MODEL());
    if (errs.length) return send(502, { error: "invalid_output" });
    return send(200, { out });
  } catch (e) {
    console.log("interview error " + (e.message || e));
    return send(502, { error: "llm_failed" });
  }
};
module.exports.jobOf = jobOf;
