"use strict";
/* Pemanggil model OpenAI (chat/completions, keluaran JSON). Key dibaca dari env oleh pemanggil. */
function makeAsk({ key, model, maxTokens }) {
  return async function ask(messages) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + key },
      body: JSON.stringify({ model, response_format: { type: "json_object" }, max_completion_tokens: maxTokens || 6000, messages })
    });
    if (!res.ok) { const e = new Error("llm_http_" + res.status); e.status = res.status; throw e; }
    const j = await res.json();
    return { text: j.choices[0].message.content, usage: j.usage || {} };
  };
}
module.exports = { makeAsk };
