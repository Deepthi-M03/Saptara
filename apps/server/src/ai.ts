// AI text generation behind one function. The model only ever writes prose from facts we computed;
// outputs are validated, and any failure, missing key, kill-switch or budget cap falls back to
// deterministic template text. Usage and estimated cost are recorded in "AiUsage".
import { config } from "./config.ts";
import type { Db } from "./db/pg.ts";

export interface AiRequest { feature: string; userId: string | null; system: string; prompt: string; maxTokens?: number }

async function setting<T>(db: Db, key: string, dflt: T): Promise<T> {
  const r = await db.one(`SELECT value FROM "AppSetting" WHERE key=$1`, [key]);
  return (r?.value ?? dflt) as T;
}

/** Words a valid output must never contain (certainty claims, guarantees, medical/financial directives). */
const FORBIDDEN = /\b(guarantee[sd]?|100\s?%|certain(ly)? (will|to)|definitely will|never fail|cure|invest in|buy shares)\b/i;

export function makeAi(db: Db, log: (o: object) => void) {
  async function available(userId: string | null): Promise<boolean> {
    if (config.ai.provider === "none" || !config.ai.apiKey) return false;
    if (!(await setting(db, "ai.enabled", true))) return false;
    const budget = Number(await setting(db, "ai.monthlyBudgetUsd", 50));
    const spent = await db.one(`SELECT coalesce(sum("costMicroUsd"),0)::bigint AS s FROM "AiUsage" WHERE "createdAt" >= date_trunc('month', now())`);
    if (Number(spent!.s) / 1e6 >= budget) return false;
    if (userId) {
      const cap = Number(await setting(db, "ai.perUserDailyCalls", 30));
      const n = await db.one(`SELECT count(*)::int AS n FROM "AiUsage" WHERE "userId"=$1 AND "createdAt" > now() - interval '1 day'`, [userId]);
      if (n!.n >= cap) return false;
    }
    return true;
  }

  async function call(req: AiRequest): Promise<string | null> {
    const started = Date.now();
    let inTok = 0, outTok = 0, ok = false;

    try {
      let res: Response;
      let j: any;

      if (config.ai.provider === "gemini") {
        const base = config.ai.apiBase.replace(/\/+$/, "");
        const model = encodeURIComponent(config.ai.model);

        res = await fetch(`${base}/models/${model}:generateContent`, {
          method: "POST",
          headers: {
            "x-goog-api-key": config.ai.apiKey,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: req.system }],
            },
            contents: [{
              role: "user",
              parts: [{ text: req.prompt }],
            }],
            generationConfig: {
              maxOutputTokens: req.maxTokens ?? 600,
            },
          }),
          signal: AbortSignal.timeout(20_000),
        });

        j = await res.json();

        if (!res.ok) {
          throw new Error(`Gemini API ${res.status}: ${j?.error?.message ?? ""}`);
        }

        inTok = j.usageMetadata?.promptTokenCount ?? 0;
        outTok = j.usageMetadata?.candidatesTokenCount ?? 0;

        const text = (j.candidates?.[0]?.content?.parts ?? [])
          .filter((part: any) => part.text && !part.thought)
          .map((part: any) => part.text)
          .join("")
          .trim();

        if (!text) throw new Error("Gemini returned no text");
        ok = true;
        return text;

      } else if (config.ai.provider === "anthropic") {
        res = await fetch(`${config.ai.apiBase}/messages`, {
          method: "POST",
          headers: {
            "x-api-key": config.ai.apiKey,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: config.ai.model,
            max_tokens: req.maxTokens ?? 600,
            system: req.system,
            messages: [{ role: "user", content: req.prompt }],
          }),
          signal: AbortSignal.timeout(20_000),
        });

        j = await res.json();

        if (!res.ok) {
          throw new Error(`Anthropic API ${res.status}: ${j?.error?.message ?? ""}`);
        }

        inTok = j.usage?.input_tokens ?? 0;
        outTok = j.usage?.output_tokens ?? 0;

        const text = (j.content ?? [])
          .filter((part: any) => part.type === "text")
          .map((part: any) => part.text)
          .join("")
          .trim();

        if (!text) throw new Error("Anthropic returned no text");
        ok = true;
        return text;

      } else {
        throw new Error("Unsupported AI_PROVIDER: " + config.ai.provider);
      }

    } catch (e) {
      log({
        level: "warn",
        msg: "AI call failed; using template",
        feature: req.feature,
        err: String(e),
      });
      return null;

    } finally {
      const inCost = Number(await setting(db, "ai.usdPerMTokIn", 1));
      const outCost = Number(await setting(db, "ai.usdPerMTokOut", 5));

      await db.query(
        `INSERT INTO "AiUsage"("userId",provider,model,feature,"inputTokens","outputTokens","costMicroUsd","latencyMs",ok) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          req.userId,
          config.ai.provider,
          config.ai.model,
          req.feature,
          inTok,
          outTok,
          Math.round(inTok * inCost + outTok * outCost),
          Date.now() - started,
          ok,
        ],
      ).catch(() => {});
    }
  }
  /** Ask for JSON {en,ta,ml}; validate; else return fallback. */
  async function multilingual(req: AiRequest, fallback: Record<"en" | "ta" | "ml", string>, maxLen = 900): Promise<{ text: Record<"en" | "ta" | "ml", string>; ai: boolean }> {
    if (!(await available(req.userId))) return { text: fallback, ai: false };
    const raw = await call({ ...req, prompt: req.prompt + `\n\nReply with ONLY a JSON object {"en": "...", "ta": "...", "ml": "..."} (English, Tamil, Malayalam). Each value under ${maxLen} characters.` });
    try {
      const j = JSON.parse((raw ?? "").replace(/^```(json)?|```$/g, "").trim());
      const okLang = (s: unknown, re?: RegExp) => typeof s === "string" && s.length > 10 && s.length <= maxLen && !FORBIDDEN.test(s) && (!re || re.test(s));
      if (okLang(j.en) && okLang(j.ta, /[஀-௿]/) && okLang(j.ml, /[ഀ-ൿ]/)) {
        await db.query(`INSERT INTO "AiAnalysis"("userId",kind,input,output,valid) VALUES ($1,$2,$3,$4,true)`, [req.userId ?? "00000000-0000-0000-0000-000000000000", req.feature, { prompt: req.prompt.slice(0, 4000) }, j]).catch(() => {});
        return { text: { en: j.en, ta: j.ta, ml: j.ml }, ai: true };
      }
    } catch { /* fall through */ }
    if (raw) await db.query(`INSERT INTO "AiAnalysis"("userId",kind,input,output,valid) VALUES ($1,$2,$3,$4,false)`, [req.userId ?? "00000000-0000-0000-0000-000000000000", req.feature, { prompt: req.prompt.slice(0, 4000) }, { raw: raw.slice(0, 4000) }]).catch(() => {});
    return { text: fallback, ai: false };
  }

  return { available, multilingual, call };
}
export type Ai = ReturnType<typeof makeAi>;
