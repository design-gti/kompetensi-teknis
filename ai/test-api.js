"use strict";
/* Uji fungsi api/interview.js langsung (tanpa server), memakai key dari .env.local. node ai/test-api.js */
const fs = require("fs"), path = require("path");
try { fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split("\n").forEach((l) => { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2]; }); } catch (e) {}
process.env.INTERVIEW_ACCESS_CODE = process.env.INTERVIEW_ACCESS_CODE || "kode-uji-lokal";
const handler = require("../api/interview");
const cases = require("./cases.json").cases;
let fails = 0;
function call(body, method) {
  return new Promise((resolve) => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(s) { resolve({ code: this.statusCode, body: JSON.parse(s) }); } };
    handler({ method: method || "POST", body, headers: { "x-forwarded-for": "1.2.3.4" } }, res);
  });
}
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok     " : "GAGAL  ") + m); };
(async () => {
  const c = cases.filter((x) => x.id === "good_specific")[0].input, base = Object.assign({}, c, { code: process.env.INTERVIEW_ACCESS_CODE });
  ok((await call(null, "GET")).code === 405, "GET ditolak (405)");
  ok((await call(Object.assign({}, base, { code: "salah" }))).code === 401, "kode salah ditolak (401)");
  ok((await call(Object.assign({}, base, { answer: "" }))).code === 400, "jawaban kosong ditolak (400)");
  ok((await call(Object.assign({}, base, { answer: "x".repeat(3001) }))).code === 400, "jawaban terlalu panjang ditolak (400)");
  ok((await call(Object.assign({}, base, { profile: "admin" }))).code === 400, "profil asing ditolak (400)");
  ok((await call(Object.assign({}, base, { current: { topic: "nope", question: "?" } }))).code === 400, "topik asing ditolak (400)");
  const r = await call(base);
  ok(r.code === 200 && r.body.out && r.body.out.next, "jawaban bagus: 200 + keluaran (" + (r.body.out ? r.body.out.next.action + " | " + r.body.out.extracted.length + " butir" : JSON.stringify(r.body)) + ")");
  const inj = cases.filter((x) => x.id === "prompt_injection")[0].input, r2 = await call(Object.assign({}, inj, { code: process.env.INTERVIEW_ACCESS_CODE }));
  ok(r2.code === 200 && r2.body.out.flags.indexOf("prompt_injection") >= 0 && ["summarize", "close"].indexOf(r2.body.out.next.action) < 0, "perintah terselip: diberi flag dan tidak menutup");
  console.log(fails ? "\n" + fails + " gagal" : "\nsemua lolos"); process.exit(fails ? 1 : 0);
})();
