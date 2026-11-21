// Floating Saptara assistant (bottom-right). Understands requests in English, Tamil and Malayalam
// and takes the user to the right page.
import React, { useEffect, useRef, useState } from "react";
import { api, useApp, useRouter } from "./core.tsx";
import { speak as speakText, stopSpeaking, SPEECH_LANG } from "./voice.ts";

const Recognition: any = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;
interface Msg { from: "bot" | "me"; text: string; chips?: { label: string; path: string }[]; go?: { label: string; path: string } }

export function Assistant() {
  const { t, lang, me } = useApp(); const { navigate, path } = useRouter();
  const [open, setOpen] = useState(false); const [msgs, setMsgs] = useState<Msg[]>([]); const [text, setText] = useState(""); const [busy, setBusy] = useState(false);
  const [voiceOn, setVoiceOn] = useState(() => { try { return localStorage.getItem("saptara.voice") === "1"; } catch { return false; } });
  const [listening, setListening] = useState(false); const rec = useRef<any>(null);
  const log = useRef<HTMLDivElement>(null); const input = useRef<HTMLInputElement>(null);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" }); }, [msgs, busy]);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { setMsgs([]); }, [lang, me?.id]); // greet again in the new language / account

  const ask = async (message: string, speak = voiceOn) => {
    if (message) setMsgs((m) => [...m, { from: "me", text: message }]);
    setBusy(true);
    try {
      const r = await api("/api/assistant", { body: { message, lang } });
      if (speak) speakText(r.reply, lang).then((src) => { if (src === "none") setMsgs((m) => [...m, { from: "bot", text: t("noVoiceShort") }]); }).catch(() => {});
      setMsgs((m) => [...m, { from: "bot", text: r.reply, chips: r.chips, go: r.path ? { label: r.label ?? r.path, path: r.path } : undefined }]);
      if (r.path && r.path !== path) setTimeout(() => navigate(r.path), 900);
    } catch { setMsgs((m) => [...m, { from: "bot", text: t("errorGeneric") }]); }
    finally { setBusy(false); }
  };
  const toggle = () => { const n = !open; setOpen(n); if (n && msgs.length === 0) ask(""); };
  const toggleVoice = () => { const n = !voiceOn; setVoiceOn(n); try { localStorage.setItem("saptara.voice", n ? "1" : "0"); } catch { /* private mode */ } if (!n) stopSpeaking(); };
  const listen = () => {
    if (listening) { rec.current?.stop(); return; }
    const r = new Recognition(); r.lang = SPEECH_LANG[lang]; r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = (e: any) => { const res = e.results[e.results.length - 1]; setText(res[0].transcript); if (res.isFinal) { setText(""); ask(res[0].transcript, true); } };
    r.onend = () => setListening(false); r.onerror = () => setListening(false);
    rec.current = r; setListening(true); r.start();
  };
  const send = (e: React.FormEvent) => { e.preventDefault(); const m = text.trim(); if (!m || busy) return; setText(""); ask(m); };

  if (path.startsWith("/login") || path.startsWith("/register") || path.startsWith("/forgot")) return null;
  return <div className={`assistant${open ? " open" : ""}`}>
    {open && <section className="assistant-panel" role="dialog" aria-label={t("assistantTitle")}>
      <header><span className="assistant-avatar" aria-hidden="true">✦</span><div><b>{t("assistantTitle")}</b><small>English · தமிழ் · മലയാളം</small></div>{<button className={`icon-btn voice-toggle${voiceOn ? " on" : ""}`} aria-pressed={voiceOn} aria-label={t("autoSpeak")} title={t("autoSpeak")} onClick={toggleVoice} data-testid="assistant-voice">{voiceOn ? "🔊" : "🔈"}</button>}<button className="icon-btn" aria-label={t("close")} onClick={() => setOpen(false)}>×</button></header>
      <div className="assistant-log" ref={log} aria-live="polite">
        {msgs.map((m, i) => <div key={i} className={`amsg ${m.from}`}>
          <p>{m.text}</p>
          {m.go && <button className="amsg-go" onClick={() => navigate(m.go!.path)}>{t("takingYou")} {m.go.label} →</button>}
          {m.chips && <div className="chips">{m.chips.map((c) => <button key={c.path} onClick={() => ask(c.label)}>{c.label}</button>)}</div>}
        </div>)}
        {busy && <div className="amsg bot typing" aria-label={t("loading")}><span /><span /><span /></div>}
      </div>
      <form onSubmit={send}>{Recognition && <button type="button" className={`mic-btn${listening ? " on" : ""}`} onClick={listen} aria-pressed={listening} aria-label={t("speakToAsk")} title={t("speakToAsk")} data-testid="assistant-mic">🎙</button>}<input ref={input} value={text} onChange={(e) => setText(e.target.value)} placeholder={listening ? t("speakNow") : t("assistantPlaceholder")} maxLength={500} aria-label={t("assistantPlaceholder")} /><button className="btn btn-primary btn-sm" disabled={busy || !text.trim()} aria-label={t("send")}>➤</button></form>
    </section>}
    <button className="assistant-fab" onClick={toggle} aria-label={t("assistantOpen")} aria-expanded={open} data-testid="assistant-fab">{open ? "×" : <><span className="fab-star">✦</span><span className="fab-ring" /></>}</button>
  </div>;
}
