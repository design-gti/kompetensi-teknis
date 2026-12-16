"use strict";
/* Memuat system prompt dari prompt.id.md (blok kode pertama setelah "## Sistem") + skema keluaran. */
const fs = require("fs"), path = require("path");
const md = fs.readFileSync(path.join(__dirname, "prompt.id.md"), "utf8");
const schema = fs.readFileSync(path.join(__dirname, "schema.json"), "utf8");
module.exports = { system: md.split("## Sistem")[1].split("```")[1].trim() + "\n\nSKEMA KELUARAN (JSON Schema):\n" + schema };
