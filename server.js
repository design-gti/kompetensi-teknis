// Demo server: serves index.html and relays live-room messages between browsers.
// Each session is a "room" (?room=abc123): messages only reach people in the same room.
// Run: node server.js   (PORT=5500 by default). No dependencies.
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");

const PORT = Number(process.env.PORT) || 5500;
const PAGE = path.join(__dirname, "index.html");
const rooms = new Map(); // room id -> Set of open event streams
const live = new Set(); // local previews waiting for "index.html changed"
const isLocal = (req) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || "");
// Baca .env.local (git-ignored) untuk key OpenAI saat dijalankan lokal.
function loadEnv() {
  try {
    fs.readFileSync(path.join(__dirname, ".env.local"), "utf8").split("\n").forEach((l) => {
      const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    });
  } catch (e) { /* tidak ada .env.local */ }
}
const roomOf = (u) => {
  const r = (u.searchParams.get("room") || "").toLowerCase();
  return /^[a-z0-9_-]{1,32}$/.test(r) ? r : "demo";
};

http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const url = u.pathname;
  const room = roomOf(u);

  // Live reload for local previews only: the page reloads itself when index.html is saved.
  if (req.method === "GET" && url === "/__live" && isLocal(req)) {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" });
    res.write(": live\n\n");
    live.add(res);
    req.on("close", () => live.delete(res));
    return;
  }

  // AI interview (uji coba): sama dengan fungsi Vercel api/interview.js, supaya bisa dites lokal.
  if (url === "/api/interview" || url === "/api/tts") {
    loadEnv();
    let raw = "";
    req.on("data", (c) => { raw += c; if (raw.length > 100000) req.destroy(); });
    req.on("end", () => { try { req.body = raw ? JSON.parse(raw) : null; } catch (e) { req.body = null; } require("." + url)(req, res); });
    return;
  }

  if (req.method === "GET" && url === "/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.write(": connected\n\n");
    if (!rooms.has(room)) rooms.set(room, new Set());
    rooms.get(room).add(res);
    req.on("close", () => {
      const s = rooms.get(room);
      if (s) { s.delete(res); if (!s.size) rooms.delete(room); }
    });
    return;
  }

  if (req.method === "POST" && url === "/send") {
    let body = "";
    req.on("data", (c) => {
      body += c;
      if (body.length > 262144) req.destroy();
    });
    req.on("end", () => {
      let msg;
      try { msg = JSON.parse(body); } catch { res.writeHead(400); return res.end(); }
      const line = "data: " + JSON.stringify(msg) + "\n\n";
      for (const c of rooms.get(room) || []) c.write(line);
      res.writeHead(204);
      res.end();
    });
    return;
  }

  // Only the prototype page is served; nothing else in the folder is exposed.
  if (req.method === "GET" && (url === "/" || url === "/index.html")) {
    fs.readFile(PAGE, (err, data) => {
      if (err) { res.writeHead(500); return res.end("index.html not found"); }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      res.end(data);
    });
    return;
  }

  res.writeHead(404);
  res.end("Not found");
}).listen(PORT, "0.0.0.0", () => {
  console.log("Kompetensi Teknis demo on http://localhost:" + PORT);
  for (const list of Object.values(os.networkInterfaces()))
    for (const i of list || [])
      if (i.family === "IPv4" && !i.internal) console.log("  same Wi-Fi: http://" + i.address + ":" + PORT);
  console.log("Open the page, press Share, and copy the link for each role.");
});

let liveT = 0;
fs.watch(PAGE, () => {
  clearTimeout(liveT);
  liveT = setTimeout(() => { for (const c of live) c.write("data: reload\n\n"); }, 200);
});

setInterval(() => {
  for (const c of live) c.write(": ping\n\n");
  for (const s of rooms.values()) for (const c of s) c.write(": ping\n\n");
}, 15000);
