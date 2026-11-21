// Cloud voice for "Listen" when the phone/computer has no Tamil or Malayalam voice installed.
// Uses Google Cloud Text-to-Speech (set GOOGLE_TTS_API_KEY). Without a key the endpoint reports
// "not configured" and the app explains how to install a device voice instead.
import { createHash } from "node:crypto";
import { config } from "./config.ts";
import { Router, HttpError, bad } from "./http.ts";
import { V } from "./v.ts";

const VOICE: Record<string, string> = { en: "en-IN", ta: "ta-IN", ml: "ml-IN" };
const cache = new Map<string, Buffer>(); // small in-memory cache: the same prediction is often played twice

export function makeTts(log: (o: object) => void) {
  async function synthesize(text: string, lang: string): Promise<Buffer> {
    const key = createHash("sha256").update(lang + "|" + text).digest("hex");
    const hit = cache.get(key); if (hit) return hit;
    const res = await fetch(`${config.tts.apiBase}/text:synthesize?key=${encodeURIComponent(config.tts.key)}`, {
      method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({ input: { text }, voice: { languageCode: VOICE[lang] }, audioConfig: { audioEncoding: "MP3", speakingRate: 0.95 } }),
    }).catch((e) => { throw new HttpError(502, "TTS_UNAVAILABLE", "The voice service could not be reached. " + String(e?.message ?? "")); });
    if (!res.ok) { log({ level: "warn", msg: "tts error", status: res.status, body: (await res.text()).slice(0, 300) }); throw new HttpError(502, "TTS_UNAVAILABLE", "The voice service is not available right now."); }
    const j: any = await res.json();
    const audio = Buffer.from(String(j.audioContent ?? ""), "base64");
    if (!audio.length) throw new HttpError(502, "TTS_UNAVAILABLE", "The voice service returned no audio.");
    if (cache.size > 300) cache.delete(cache.keys().next().value!);
    cache.set(key, audio);
    return audio;
  }
  function routes(r: Router) {
    r.get("/api/tts/config", async () => ({ cloud: !!config.tts.key }));
    r.post("/api/tts", async (c) => {
      if (!config.tts.key) throw new HttpError(503, "TTS_NOT_CONFIGURED", "Cloud voice is not set up.");
      const v = new V(c.body); const text = v.str("text", { min: 1, max: 1500 }); const lang = v.oneOf("lang", ["en", "ta", "ml"] as const); v.done();
      if (Buffer.byteLength(text) > 4800) throw bad("TOO_LONG", "Text is too long.");
      const audio = await synthesize(text, lang);
      c.res.setHeader("Content-Type", "audio/mpeg"); c.res.setHeader("Cache-Control", "private, max-age=3600"); c.res.end(audio);
    }, { auth: true, rate: ["tts", 40] });
  }
  return { routes };
}
