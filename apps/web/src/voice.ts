// Read text aloud in English, Tamil or Malayalam.
// 1) The device's own voice (free, offline on most phones) when one exists for that language.
// 2) Otherwise Saptara's cloud voice (/api/tts, Google Cloud Text-to-Speech) if the site owner set it up.
// 3) Otherwise report "none" so the page can explain how to add a voice. Browsers silently say
//    nothing when asked to speak a language they have no voice for — that was why Tamil/Malayalam
//    "Listen" did nothing on many computers.
import type { Lang } from "./i18n.ts";

export const SPEECH_LANG: Record<Lang, string> = { en: "en-IN", ta: "ta-IN", ml: "ml-IN" };
export type VoiceSource = "device" | "cloud" | "none";

const hasSynth = () => typeof window !== "undefined" && "speechSynthesis" in window;
let voicesP: Promise<SpeechSynthesisVoice[]> | null = null;
function voices(): Promise<SpeechSynthesisVoice[]> {
  if (!hasSynth()) return Promise.resolve([]);
  const now = speechSynthesis.getVoices();
  if (now.length) return Promise.resolve(now);
  voicesP ??= new Promise((res) => {
    const done = () => { const v = speechSynthesis.getVoices(); if (!v.length) voicesP = null; res(v); };
    speechSynthesis.addEventListener?.("voiceschanged", done, { once: true });
    setTimeout(done, 1500);
  });
  return voicesP;
}
export async function deviceVoice(lang: Lang): Promise<SpeechSynthesisVoice | null> {
  const norm = (s: string) => s.toLowerCase().replace("_", "-");
  const vs = await voices();
  return vs.find((v) => norm(v.lang) === `${lang}-in`) ?? vs.find((v) => norm(v.lang).startsWith(lang + "-") || norm(v.lang) === lang) ?? null;
}
let cloudP: Promise<boolean> | null = null;
export const cloudVoice = () => (cloudP ??= fetch("/api/tts/config").then((r) => r.json()).then((j) => !!j.cloud).catch(() => false));

/** What would be used for this language (for showing help before the person taps Listen). */
export async function voiceSource(lang: Lang): Promise<VoiceSource> {
  if (await deviceVoice(lang)) return "device";
  return (await cloudVoice()) ? "cloud" : "none";
}

/** Splits text into sentence-sized pieces: long utterances stop half-way on some Chrome voices. */
export function chunks(text: string, max = 180): string[] {
  const parts = text.replace(/\s+/g, " ").split(/(?<=[.!?।])\s+/);
  const out: string[] = [];
  for (const p of parts) {
    if (!p) continue;
    if (out.length && (out[out.length - 1]! + " " + p).length <= max) out[out.length - 1] += " " + p;
    else if (p.length <= max) out.push(p);
    else for (let i = 0; i < p.length; i += max) out.push(p.slice(i, i + max));
  }
  return out;
}

let current: { stop: () => void } | null = null;
export function stopSpeaking() { current?.stop(); current = null; }

/** Speaks `text`; resolves when finished or stopped. Returns which voice was used. */
export async function speak(text: string, lang: Lang): Promise<VoiceSource> {
  stopSpeaking();
  const v = await deviceVoice(lang);
  if (v) {
    let stopped = false;
    current = { stop: () => { stopped = true; speechSynthesis.cancel(); } };
    for (const part of chunks(text)) {
      if (stopped) break;
      await new Promise<void>((res) => {
        const u = new SpeechSynthesisUtterance(part); u.voice = v; u.lang = v.lang; u.rate = 0.95;
        u.onend = u.onerror = () => res();
        speechSynthesis.speak(u);
      });
    }
    return "device";
  }
  if (!(await cloudVoice())) return "none";
  const csrf = decodeURIComponent(document.cookie.match(/(?:^|; )csrf=([^;]*)/)?.[1] ?? "");
  const audio = new Audio(); let stopped = false;
  current = { stop: () => { stopped = true; audio.pause(); } };
  // Server limit ~1500 characters per request; long readings are fetched piece by piece.
  for (const part of chunks(text, 1200)) {
    if (stopped) break;
    const r = await fetch("/api/tts", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify({ text: part, lang }) });
    if (!r.ok) throw new Error((await r.json().catch(() => null))?.error?.message ?? "Voice unavailable");
    const url = URL.createObjectURL(await r.blob());
    await new Promise<void>((res) => { audio.src = url; audio.onended = audio.onerror = () => res(); audio.play().catch(() => res()); });
    URL.revokeObjectURL(url);
  }
  return "cloud";
}

/** Which kind of device this is, for "how to add a Tamil voice" help. */
export function platform(): "android" | "ios" | "windows" | "mac" | "other" {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return "android";
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Windows/i.test(ua)) return "windows";
  if (/Macintosh/i.test(ua)) return "mac";
  return "other";
}
