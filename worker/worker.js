// Serveur de l'outil CV de Job out : Cloudflare Worker qui appelle Claude.
// La clé reste ici, jamais dans la page. Rien n'est stocké, aucun contenu de CV n'est écrit dans les journaux.
// Secrets à créer dans Cloudflare : ANTHROPIC_API_KEY, et CODES (codes d'accès séparés par des virgules).
import Anthropic from "@anthropic-ai/sdk";
import { build } from "../cv/prompts.js";

const MODEL = "claude-opus-5-6";
const ORIGINS = ["https://lassb9.github.io"];

const reply = (o, status, origin) => new Response(JSON.stringify(o), { status, headers: {
  "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "vary": "Origin",
  "access-control-allow-origin": origin, "access-control-allow-headers": "content-type,x-code", "access-control-allow-methods": "POST" } });

export async function ask(client, q) {
  const r = await client.beta.messages.create({
    model: MODEL, max_tokens: 12000, system: q.system, messages: [{ role: "user", content: q.user }],
    output_config: { effort: "medium", format: { type: "json_schema", schema: q.schema } },
    betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
  });
  if (r.stop_reason !== "end_turn") throw new Error("stop:" + r.stop_reason);
  return JSON.parse(r.content.filter(b => b.type === "text").at(-1).text);
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get("origin") || "";
    if (!ORIGINS.includes(origin)) return new Response("Forbidden", { status: 403 });
    if (req.method === "OPTIONS") return reply({}, 200, origin);
    if (req.method !== "POST") return reply({ error: "method" }, 405, origin);
    if (env.LIMIT) {
      const { success } = await env.LIMIT.limit({ key: req.headers.get("cf-connecting-ip") || "x" });
      if (!success) return reply({ error: "busy" }, 429, origin);
    }
    // Sans code valable, aucun appel payant n'est possible.
    const codes = (env.CODES || "").split(",").map(s => s.trim()).filter(Boolean);
    if (!codes.includes((req.headers.get("x-code") || "").trim())) return reply({ error: "code" }, 401, origin);
    let q = null;
    try {
      const raw = await req.text();
      if (raw.length > 60000) return reply({ error: "size" }, 413, origin);
      q = build(new URL(req.url).pathname.slice(1), JSON.parse(raw));
    } catch { /* demande illisible : q reste null */ }
    if (!q) return reply({ error: "input" }, 400, origin);
    const client = env.CLIENT || new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1 });
    for (let n = 0; n < 2; n++) {
      try { return reply(await ask(client, q), 200, origin) }
      catch (e) {
        if (e instanceof Anthropic.RateLimitError) return reply({ error: "busy" }, 429, origin);
        if (e instanceof Anthropic.APIError) break; // le SDK a déjà réessayé
      }
    }
    return reply({ error: "ai" }, 502, origin);
  },
};
