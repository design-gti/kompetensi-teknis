"use strict";
/* Vercel Function: menyusun draf spesifikasi dari hasil interview (dua tahap model, divalidasi kode).
   Env: OPENAI_API_KEY (atau OPEN_API_KEY), INTERVIEW_ACCESS_CODE (wajib), DRAFT_MODEL (opsional, default gpt-6-luna) */
const crypto = require("crypto");
const { generate } = require("../ai/draft/pipeline");
const { makeAsk } = require("../ai/draft/llm");
const T = require("../ai/topics.json");
const jobOf = require("./interview").jobOf;

const MODEL = () => process.env.DRAFT_MODEL || "gpt-6-luna";
const KEY = () => process.env.OPENAI_API_KEY || process.env.OPEN_API_KEY || "";
const WINDOW_MS = 10 * 60 * 1000, MAX_HITS = 12, MAX_EVIDENCE = 150, MIN_BEHAVIOURS = 3;
const hits = global.__draftHits || (global.__draftHits = new Map());
const TOPIC_IDS = {}; ["sme", "incumbent"].forEach((p) => { TOPIC_IDS[p] = T[p].topics.map((t) => t.id); });
const TOPIC_NAME = {}; ["sme", "incumbent"].forEach((p) => T[p].topics.forEach((t) => { TOPIC_NAME[t.id] = t.name; }));

function same(a, b) { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); }
function limited(ip) { const now = Date.now(), arr = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS); arr.push(now); hits.set(ip, arr); return arr.length > MAX_HITS; }
function clean(v, n) { return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n); }

function evidenceOf(list) {
  if (!Array.isArray(list) || list.length > MAX_EVIDENCE) return null;
  const seen = {}, out = [];
  for (const e of list) {
    if (!e || typeof e !== "object") return null;
    const role = e.role === "incumbent" ? "incumbent" : e.role === "sme" ? "sme" : null;
    if (!role || TOPIC_IDS[role].indexOf(e.topic) < 0 || (e.kind !== "behaviour" && e.kind !== "fact")) return null;
    const id = clean(e.id, 12), text = clean(e.text, 300), quote = clean(e.quote, 600), who = clean(e.who, 40);
    if (!/^e\d{1,4}$/.test(id) || seen[id] || !text || !quote || !who) return null;
    seen[id] = 1; out.push({ id, role, who, topic: e.topic, kind: e.kind, text, quote });
  }
  return out;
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
  const ev = evidenceOf(b.evidence);
  if (!ev) return send(400, { error: "bad_evidence" });
  if (ev.filter((e) => e.kind === "behaviour").length < MIN_BEHAVIOURS) return send(422, { error: "too_little_evidence" });
  const names = Array.from(new Set(ev.map((e) => e.who).concat(Array.isArray(b.names) ? b.names.slice(0, 20).map((n) => clean(n, 40)) : []).filter(Boolean)));
  const uncovered = (Array.isArray(b.uncovered) ? b.uncovered.slice(0, 12) : []).map((t) => clean(TOPIC_NAME[t] || t, 60)).filter(Boolean);
  const t0 = Date.now();
  try {
    const draft = await generate({ job: jobOf(b.job), evidence: ev, uncovered, names }, makeAsk({ key: KEY(), model: MODEL() }));
    console.log("draft aspects=" + draft.aspects.length + " calls=" + draft.stats.tokens.calls + " ms=" + (Date.now() - t0) + " model=" + MODEL());
    return send(200, { draft });
  } catch (e) {
    console.log("draft error " + (e.message || e) + (e.errs ? " | " + e.errs.slice(0, 3).join("; ") : ""));
    return send(502, { error: e.message === "group_failed" ? "invalid_output" : "llm_failed" });
  }
};
