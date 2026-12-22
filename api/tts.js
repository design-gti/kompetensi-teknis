"use strict";
/* Vercel Function: suara pertanyaan yang natural (OpenAI gpt-4o-mini-tts). Key hanya di server.
   Env: OPENAI_API_KEY (atau OPEN_API_KEY), INTERVIEW_ACCESS_CODE (wajib), TTS_MODEL (opsional) */
const crypto = require("crypto");
const KEY = () => process.env.OPENAI_API_KEY || process.env.OPEN_API_KEY || "";
const MODEL = () => process.env.TTS_MODEL || "gpt-4o-mini-tts";
/* Cartesia (opsional): aktif bila CARTESIA_API_KEY ada, kecuali TTS_PROVIDER=openai. Env: CARTESIA_VOICE_ID (wajib), CARTESIA_MODEL, CARTESIA_VERSION */
const CKEY = () => process.env.CARTESIA_API_KEY || "";
const useCartesia = () => !!CKEY() && process.env.TTS_PROVIDER !== "openai";
const VOICES = ["coral", "nova", "sage", "shimmer", "ash", "alloy"];
const WINDOW_MS = 10 * 60 * 1000, MAX_HITS = 150, MAX_TEXT = 500;
const hits = global.__ttsHits || (global.__ttsHits = new Map());
const STYLE = "Berbicara dalam Bahasa Indonesia sebagai pewawancara yang hangat, ramah, dan benar-benar penasaran. " +
  "Nada alami seperti percakapan sungguhan, bukan membaca teks: variasikan intonasi dan tempo, naikkan nada sedikit di akhir pertanyaan, " +
  "beri jeda singkat yang wajar, dan tunjukkan minat tulus. Jangan terdengar seperti robot atau pembaca berita.";

function same(a, b) { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); }
function limited(ip) { const now = Date.now(), arr = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS); arr.push(now); hits.set(ip, arr); return arr.length > MAX_HITS; }

module.exports = async function handler(req, res) {
  const json = (code, obj) => { res.statusCode = code; res.setHeader("content-type", "application/json; charset=utf-8"); res.setHeader("cache-control", "no-store"); res.end(JSON.stringify(obj)); };
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
  if (!process.env.INTERVIEW_ACCESS_CODE || !(useCartesia() ? process.env.CARTESIA_VOICE_ID : KEY())) return json(503, { error: "not_configured" });
  let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || typeof b !== "object") return json(400, { error: "bad_request" });
  if (!same(b.code || "", process.env.INTERVIEW_ACCESS_CODE)) return json(401, { error: "bad_code" });
  const ip = String((req.headers["x-forwarded-for"] || "").split(",")[0] || "x");
  if (limited(ip)) return json(429, { error: "rate_limited" });
  const text = typeof b.text === "string" ? b.text.replace(/\s+/g, " ").trim() : "";
  if (!text || text.length > MAX_TEXT) return json(400, { error: "bad_text" });
  const voice = VOICES.indexOf(b.voice) >= 0 ? b.voice : "coral";
  if (useCartesia()) {
    try {
      const r = await fetch("https://api.cartesia.ai/tts/bytes", {
        method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + CKEY(), "Cartesia-Version": process.env.CARTESIA_VERSION || "2025-04-16" },
        body: JSON.stringify({ model_id: process.env.CARTESIA_MODEL || "sonic-3.6", transcript: text, voice: { mode: "id", id: process.env.CARTESIA_VOICE_ID }, language: "id", output_format: { container: "mp3", sample_rate: 44100, bit_rate: 128000 } })
      });
      if (!r.ok) { let m = ""; try { m = (await r.text()).slice(0, 200); } catch (e) {} console.log("tts cartesia http " + r.status + " " + m); return json(502, { error: "tts_failed" }); }
      const buf = Buffer.from(await r.arrayBuffer());
      res.statusCode = 200; res.setHeader("content-type", "audio/mpeg"); res.setHeader("cache-control", "no-store"); return res.end(buf);
    } catch (e) { console.log("tts cartesia error " + (e.message || e)); return json(502, { error: "tts_failed" }); }
  }
  try {
    const r = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + KEY() },
      body: JSON.stringify({ model: MODEL(), voice, input: text, instructions: STYLE, response_format: "mp3" })
    });
    if (!r.ok) { console.log("tts http " + r.status); return json(502, { error: "tts_failed" }); }
    const buf = Buffer.from(await r.arrayBuffer());
    res.statusCode = 200; res.setHeader("content-type", "audio/mpeg"); res.setHeader("cache-control", "no-store"); res.end(buf);
  } catch (e) { console.log("tts error " + (e.message || e)); json(502, { error: "tts_failed" }); }
};
