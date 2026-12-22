"use strict";
/* Daftar suara Cartesia berbahasa Indonesia. Kunci dibaca dari .env.local / env proses, tidak pernah dicetak.
   Pakai: node ai/cartesia-voices.js */
const fs = require("fs"), path = require("path");
try { const m = fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").match(/^CARTESIA_API_KEY\s*=\s*"?([^"\r\n]+)"?/m); if (m && !process.env.CARTESIA_API_KEY) process.env.CARTESIA_API_KEY = m[1]; } catch (e) {}
const K = process.env.CARTESIA_API_KEY;
if (!K) { console.log("blocked: CARTESIA_API_KEY belum ada di .env.local"); process.exit(1); }
(async () => {
  let url = "https://api.cartesia.ai/voices?limit=100", out = [];
  for (let i = 0; i < 10 && url; i++) {
    const r = await fetch(url, { headers: { authorization: "Bearer " + K, "Cartesia-Version": process.env.CARTESIA_VERSION || "2025-04-16" } });
    if (!r.ok) { console.log("http " + r.status + " " + (await r.text()).slice(0, 200)); process.exit(1); }
    const j = await r.json(); out = out.concat(j.data || []);
    url = j.has_more && j.next_page ? "https://api.cartesia.ai/voices?limit=100&starting_after=" + j.next_page : null;
  }
  const id = out.filter((v) => (v.language || "") === "id" || (v.languages || []).indexOf("id") >= 0);
  console.log("total " + out.length + ", Indonesia " + id.length);
  (id.length ? id : out.slice(0, 15)).forEach((v) => console.log(v.id + "  " + v.name + "  " + (v.language || "") + "  " + String(v.description || "").slice(0, 70)));
})();
