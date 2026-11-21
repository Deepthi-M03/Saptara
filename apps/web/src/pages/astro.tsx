// Talk to an astrologer (members), the astrologer desk, day timings (Nalla Neram), the ₹10 porutham button
// and voice helpers: read-aloud (speech synthesis) and voice notes (MediaRecorder).
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  api, useApi, useApp, useRouter, Link, Card, Alert, ErrorBox, Spinner, Empty, Field, Badge, Tabs, PayButton, rupees, fmtDate, fmtDateTime, fieldErrors, isAndroidApp,
} from "../core.tsx";
import type { Lang } from "../i18n.ts";
import { speak, stopSpeaking, platform } from "../voice.ts";

const H = ({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) => <div className="page-head"><h1>{children}</h1>{actions}</div>;
const TOPICS = ["MARRIAGE", "MATCHING", "CAREER", "FINANCE", "HEALTH", "EDUCATION", "FAMILY", "MUHURTHAM", "OTHER"] as const;

// ───────────────────────── voice: read aloud ─────────────────────────
/** Reads text aloud: the device's own voice for the language, else Saptara's cloud voice, else explains how to add one. */
export function SpeakButton({ text, className }: { text: string; className?: string }) {
  const { t, lang } = useApp(); const [on, setOn] = useState(false); const [help, setHelp] = useState(false); const [err, setErr] = useState<string | null>(null);
  useEffect(() => () => stopSpeaking(), []);
  useEffect(() => { setHelp(false); setErr(null); }, [lang]);
  const toggle = async () => {
    if (on) { stopSpeaking(); setOn(false); return; }
    setOn(true); setErr(null);
    try { const used = await speak(text, lang); if (used === "none") setHelp(true); }
    catch (x: any) { setErr(x?.message ?? String(x)); }
    finally { setOn(false); }
  };
  return <span className="speak-wrap">
    <button type="button" className={`btn btn-ghost btn-sm speak-btn${on ? " on" : ""} ${className ?? ""}`} onClick={toggle} aria-pressed={on} data-testid="speak">
      <span aria-hidden="true">{on ? "■" : "🔊"}</span> {on ? t("stopListening") : t("listen")}</button>
    {help && <VoiceHelp onClose={() => setHelp(false)} />}
    {err && <span className="field-error small">{err}</span>}
  </span>;
}
/** Shown when this device has no Tamil/Malayalam voice and no cloud voice is configured. */
export function VoiceHelp({ onClose }: { onClose: () => void }) {
  const { t, lang } = useApp(); const p = platform();
  const name = { en: "English", ta: "தமிழ் (Tamil)", ml: "മലയാളം (Malayalam)" }[lang];
  return <div className="voice-help" role="alert" data-testid="voice-help">
    <button type="button" className="icon-btn" onClick={onClose} aria-label={t("close")}>×</button>
    <b>{t("noVoiceTitle").replace("{lang}", name)}</b>
    <p className="small">{t(p === "android" ? "voiceHelpAndroid" : p === "ios" ? "voiceHelpIos" : p === "windows" ? "voiceHelpWindows" : p === "mac" ? "voiceHelpMac" : "voiceHelpOther")}</p>
  </div>;
}

// ───────────────────────── voice: record a voice note ─────────────────────────
const pickMime = () => {
  const MR: any = (window as any).MediaRecorder;
  if (!MR) return null;
  for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) if (MR.isTypeSupported?.(m)) return m;
  return "";
};
export function VoiceRecorder({ onSend, disabled, sendLabel }: { onSend: (blob: Blob, seconds: number) => Promise<void>; disabled?: boolean; sendLabel?: string }) {
  const { t } = useApp();
  const [state, setState] = useState<"idle" | "rec" | "done" | "sending">("idle"); const [secs, setSecs] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null); const [err, setErr] = useState<string | null>(null);
  const rec = useRef<any>(null); const timer = useRef<any>(null); const chunks = useRef<Blob[]>([]); const stream = useRef<MediaStream | null>(null);
  const url = blob ? URL.createObjectURL(blob) : null;
  useEffect(() => () => { clearInterval(timer.current); stream.current?.getTracks().forEach((x) => x.stop()); }, []);
  const mime = typeof window !== "undefined" ? pickMime() : null;
  if (mime === null || !navigator.mediaDevices?.getUserMedia) return <p className="muted small">{t("voiceUnsupported")}</p>;
  const start = async () => {
    setErr(null);
    try { stream.current = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { setErr(t("micBlocked")); return; }
    chunks.current = [];
    const r = new (window as any).MediaRecorder(stream.current, mime ? { mimeType: mime } : undefined);
    r.ondataavailable = (e: any) => e.data.size && chunks.current.push(e.data);
    r.onstop = () => { stream.current?.getTracks().forEach((x) => x.stop()); setBlob(new Blob(chunks.current, { type: (r.mimeType || mime || "audio/webm").split(";")[0] })); setState("done"); };
    r.start(); rec.current = r; setSecs(0); setState("rec");
    timer.current = setInterval(() => setSecs((s) => { if (s + 1 >= 180) stop(); return s + 1; }), 1000);
  };
  const stop = () => { clearInterval(timer.current); rec.current?.state === "recording" && rec.current.stop(); };
  const send = async () => { if (!blob) return; setState("sending"); try { await onSend(blob, Math.max(1, secs)); setBlob(null); setState("idle"); } catch (x: any) { setErr(x?.message ?? String(x)); setState("done"); } };
  const mmss = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  return <div className="voice-rec">
    {state === "idle" && <button type="button" className="btn btn-ghost" onClick={start} disabled={disabled} data-testid="record-voice"><span className="mic" aria-hidden="true">🎙</span> {t("recordVoice")}</button>}
    {state === "rec" && <div className="rec-live"><span className="rec-dot" aria-hidden="true" /><b>{mmss}</b><span className="muted small">/ 3:00</span><button type="button" className="btn btn-primary btn-sm" onClick={stop}>■ {t("stop")}</button></div>}
    {(state === "done" || state === "sending") && url && <div className="rec-done"><audio controls src={url} /><button type="button" className="btn btn-primary btn-sm" onClick={send} disabled={state === "sending"} data-testid="send-voice">{state === "sending" ? t("loading") : sendLabel ?? t("sendVoice")}</button><button type="button" className="link small" onClick={() => { setBlob(null); setState("idle"); }}>{t("discard")}</button></div>}
    {err && <p className="field-error">{err}</p>}
  </div>;
}

// ───────────────────────── day timings (Nalla Neram etc.) ─────────────────────────
const GOWRI_LABEL: Record<string, Record<Lang, string>> = {
  AMIRDHA: { en: "Amirdha", ta: "அமிர்தம்", ml: "അമൃതം" }, UTHI: { en: "Uthi", ta: "உத்தி", ml: "ഉത്തി" }, LAABAM: { en: "Laabam", ta: "லாபம்", ml: "ലാഭം" },
  DHANAM: { en: "Dhanam", ta: "தனம்", ml: "ധനം" }, SUGAM: { en: "Sugam", ta: "சுகம்", ml: "സുഖം" }, ROGAM: { en: "Rogam", ta: "ரோகம்", ml: "രോഗം" },
  SORAM: { en: "Soram", ta: "சோரம்", ml: "ചോരം" }, VISHAM: { en: "Visham", ta: "விஷம்", ml: "വിഷം" },
};
/** The device's current location for day timings (asks once; the browser remembers the answer). */
export function useCurrentPlace() {
  const geo = typeof navigator !== "undefined" ? navigator.geolocation : undefined;
  const [st, setSt] = useState<{ state: "asking" | "ok" | "denied" | "off"; query: string }>({ state: geo ? "asking" : "off", query: "" });
  const ask = useCallback(() => {
    if (!geo) { setSt({ state: "off", query: "" }); return; }
    setSt((s) => ({ ...s, state: "asking" }));
    geo.getCurrentPosition((p) => {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      setSt({ state: "ok", query: `?lat=${p.coords.latitude.toFixed(3)}&lon=${p.coords.longitude.toFixed(3)}&tz=${encodeURIComponent(tz)}` });
    }, () => setSt({ state: "denied", query: "" }), { timeout: 12000, maximumAge: 30 * 60_000, enableHighAccuracy: false });
  }, [geo]);
  useEffect(() => { ask(); }, [ask]);
  return { ...st, ask };
}
export type CurrentPlace = ReturnType<typeof useCurrentPlace>;

export function TimingsCard({ tm, refData, here }: { tm: any; refData?: any; here?: CurrentPlace }) {
  const { t, lang } = useApp();
  const hm = (s: string) => new Date(s).toLocaleTimeString(lang === "en" ? "en-IN" : `${lang}-IN`, { hour: "numeric", minute: "2-digit", timeZone: tm.timeZone });
  const sp = (x: any) => `${hm(x.start)} – ${hm(x.end)}`;
  const day = (s: string) => new Date(s).toLocaleString(lang === "en" ? "en-IN" : `${lang}-IN`, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: tm.timeZone });
  const ch = tm.chandrashtamam;
  const spoken = `${t("nallaNeram")}: ${tm.nallaNeram.map(sp).join(", ")}. ${t("rahuKalam")}: ${sp(tm.rahuKalam)}. ${t("yamagandam")}: ${sp(tm.yamagandam)}. ${t("kuligai")}: ${sp(tm.kuligai)}.`;
  return <Card title={<>🕉 {t("dayTimings")}</>} className="timings-card" actions={<SpeakButton text={spoken} />}>
    <p className="muted small" data-testid="timings-place">📍 {tm.placeSource === "CURRENT" ? <>{t("timingsHere")}{tm.placeName ? ` (${t("near")} ${tm.placeName})` : ""}</> : <>{t("timingsFor")} {tm.placeName} {tm.placeSource === "BIRTH" && <span>({t("birthPlace").toLowerCase()})</span>}</>} · {t("sunrise")} {hm(tm.sunrise)} · {t("sunset")} {hm(tm.sunset)}</p>
    {here && tm.placeSource !== "CURRENT" && (here.state === "asking" ? <p className="muted small">{t("findingLocation")}</p>
      : here.state !== "off" && <p className="small"><button type="button" className="link" onClick={here.ask} data-testid="use-location">📍 {t("useMyLocation")}</button> <span className="muted">{t("locationBlockedHint")}</span></p>)}
    <div className="timing-grid">
      <div className="timing good" data-testid="nalla-neram"><span>✦ {t("nallaNeram")}</span><div className="slots">{tm.nallaNeram.map((n: any, i: number) => <b key={i}>{sp(n)} <small>{GOWRI_LABEL[n.name]?.[lang]}</small></b>)}</div></div>
      <div className="timing bad"><span>{t("rahuKalam")}</span><b>{sp(tm.rahuKalam)}</b></div>
      <div className="timing bad"><span>{t("yamagandam")}</span><b>{sp(tm.yamagandam)}</b></div>
      <div className="timing bad"><span>{t("kuligai")}</span><b>{sp(tm.kuligai)}</b></div>
    </div>
    {ch && <div className={`chandrashtamam${ch.active ? " active" : ""}`} data-testid="chandrashtamam">
      <b>{ch.active ? "⚠ " : ""}{t("chandrashtamam")}</b>
      <span>{ch.active ? t("chandrashtamamToday") : t("chandrashtamamNext")} {refData ? `(${refData.rasis[ch.rasi - 1][lang]})` : ""}: {day(ch.start)} → {day(ch.end)}</span></div>}
    <details className="gowri"><summary>{t("gowriPanchangam")}</summary>
      <div className="gowri-cols">{(["day", "night"] as const).map((k) => <div key={k}><h4>{k === "day" ? t("gowriDay") : t("gowriNight")}</h4>
        <ul>{tm.gowri[k].map((g: any, i: number) => <li key={i} className={g.good ? "good" : "bad"}><span>{GOWRI_LABEL[g.name]?.[lang]}</span><small>{sp(g)}</small></li>)}</ul></div>)}</div>
    </details>
    <p className="muted small">{t("timingsNote")}</p>
  </Card>;
}

// ───────────────────────── ₹10 porutham with a matrimony profile ─────────────────────────
export function PoruthamButton({ code, tradition = "TAMIL", label, className }: { code: string; tradition?: "TAMIL" | "KERALA"; label?: React.ReactNode; className?: string }) {
  const { t } = useApp(); const { navigate } = useRouter(); const id = useRef<string | null>(null);
  return <PayButton product="MATCH_ANALYSIS" className={className ?? "btn btn-gold btn-sm"} testId="porutham-btn"
    label={label ?? <>♥ {t("check10Porutham")} · ₹10</>}
    prepare={async () => { const r = await api(`/api/matrimony/profiles/${code}/porutham`, { body: { tradition } }); id.current = r.analysisId;
      if (r.status === "PAID") { navigate(`/app/matching/${r.analysisId}`); throw Object.assign(new Error(t("alreadyChecked")), { code: "ALREADY_PAID" }); } return { analysisId: r.analysisId }; }}
    onPaid={() => navigate(`/app/matching/${id.current}`)} />;
}

// ───────────────────────── members: astrologers ─────────────────────────
export const Stars = ({ value, count }: { value: number | null; count?: number }) => {
  const { t } = useApp();
  if (!value) return <span className="stars-row muted small">✦ {t("newAstrologer")}</span>;
  return <span className="stars-row" aria-label={`${value} / 5`}>{[1, 2, 3, 4, 5].map((i) => <i key={i} className={value >= i - 0.25 ? "on" : value >= i - 0.75 ? "half" : ""}>★</i>)}<b>{value.toFixed(1)}</b>{count !== undefined && <small>({count})</small>}</span>;
};
export function Astrologers() {
  const { t } = useApp();
  const { data, loading, error } = useApi<any[]>("/api/astrologers");
  return <><H actions={<Link to="/app/consultations" className="btn btn-ghost">{t("myConsultations")}</Link>}>{t("talkToAstrologer")}</H>
    <div className="astro-hero"><p>{t("astroIntro")}</p><ul><li>🔒 {t("astroPrivacy")}</li><li>✓ {t("astroReviewed")}</li><li>🎙 {t("astroVoice")}</li></ul></div>
    {loading ? <Spinner /> : error ? <ErrorBox error={error} /> : data!.length === 0 ? <Empty title={t("noAstrologers")} /> :
      <div className="astro-grid">{data!.map((a, i) => <Link key={a.id} to={`/app/astrologers/${a.id}`} className="astro-card" data-testid="astro-card">
        {i < 3 && a.ratingCount > 0 && <span className="astro-rank">#{i + 1}</span>}
        <div className="astro-avatar" aria-hidden="true">{a.displayName.split(" ").map((w: string) => w[0]).slice(0, 2).join("")}</div>
        <h3>{a.displayName}</h3><Stars value={a.rating} count={a.ratingCount} />
        <p className="muted small">{a.experienceYears} {t("yearsExperience")} · {a.languages.join(", ")}</p>
        {a.specialties.length > 0 && <div className="chips-wrap">{a.specialties.slice(0, 3).map((s: string) => <span key={s} className="chip static">{s}</span>)}</div>}
        <p className="astro-price"><b>{rupees(a.totalPaise)}</b> <small>{rupees(a.feePaise)} + {rupees(a.platformFeePaise)} {t("webFee")}</small></p>
      </Link>)}</div>}
  </>;
}

export function AstrologerDetail({ id }: { id: string }) {
  const { t, me } = useApp(); const { navigate } = useRouter();
  const { data: a, loading, error } = useApi<any>(`/api/astrologers/${id}`);
  const [f, setF] = useState({ topic: "MARRIAGE", question: "", shareBirth: true }); const [err, setErr] = useState<any>(null);
  const [voice, setVoice] = useState<{ blob: Blob; seconds: number; url: string } | null>(null);
  const cid = useRef<string | null>(null);
  if (loading) return <Spinner />; if (error) return <ErrorBox error={error} />;
  const fe = fieldErrors(err, t);
  const total = Object.values(a.ratings as Record<string, number>).reduce((x, y) => x + y, 0);
  return <><H actions={<Link to="/app/astrologers" className="btn btn-ghost">{t("back")}</Link>}>{a.displayName}</H>
    <div className="grid-2">
      <Card className="astro-profile">
        <div className="row gap"><div className="astro-avatar big" aria-hidden="true">{a.displayName.split(" ").map((w: string) => w[0]).slice(0, 2).join("")}</div>
          <div><Stars value={a.rating} count={a.ratingCount} /><p className="muted">{a.experienceYears} {t("yearsExperience")} · {a.answered} {t("answered")}</p><p className="muted small">{a.languages.join(" · ")}</p></div></div>
        <p className="pre">{a.bio}</p>
        {total > 0 && <div className="rating-bars">{[5, 4, 3, 2, 1].map((s) => <div key={s}><span>{s}★</span><i style={{ width: `${(a.ratings[s] / total) * 100}%` }} /><small>{a.ratings[s]}</small></div>)}</div>}
      </Card>
      <Card title={t("askQuestion")}>
        <div className="form">
          <Field label={t("topic")}><select className="input" value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })}>{TOPICS.map((x) => <option key={x} value={x}>{t("topic_" + x)}</option>)}</select></Field>
          <Field label={t("yourQuestion")} error={fe.question} hint={t("typeOrRecord")}><textarea className="input" rows={5} maxLength={4000} value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} data-testid="consult-question" /></Field>
          <div className="voice-attach">{voice ? <div className="rec-done"><span className="small">🎙 {t("voiceAttached")} ({voice.seconds}s)</span><audio controls src={voice.url} /><button type="button" className="link small" onClick={() => { URL.revokeObjectURL(voice.url); setVoice(null); }}>{t("discard")}</button></div>
            : <VoiceRecorder sendLabel={t("attachVoice")} onSend={async (blob, seconds) => setVoice({ blob, seconds, url: URL.createObjectURL(blob) })} />}</div>
          <label className="check"><input type="checkbox" checked={f.shareBirth} onChange={(e) => setF({ ...f, shareBirth: e.target.checked })} /> <span>{t("shareBirthWithAstro")}</span></label>
          {!me!.hasBirthDetails && f.shareBirth && <Alert kind="warn">{t("needBirth")} <Link to="/app/jathagam">{t("dJathagam")}</Link></Alert>}
          <div className="fee-break"><span>{t("astrologerFee")}</span><b>{rupees(a.feePaise)}</b><span>{t("webFee")}</span><b>{rupees(a.platformFeePaise)}</b><span className="total">{t("youPay")}</span><b className="total">{rupees(a.totalPaise)}</b></div>
          {err && !Object.keys(fe).length && <ErrorBox error={err} />}
          {isAndroidApp() ? <Alert kind="info">{t("appPurchasesOff")}</Alert> :
            <PayButton product="CONSULTATION" className="btn btn-primary btn-lg" testId="consult-pay" label={<>☾ {t("askAndPay")} {rupees(a.totalPaise)}</>}
              prepare={async () => {
                setErr(null);
                if (f.question.trim().length < 10 && !voice) { const e = Object.assign(new Error(t("questionTooShort")), { code: "VALIDATION", details: { question: "TOO_SHORT" } }); setErr(e); throw e; }
                const q = f.question.trim();
                const c = await api("/api/consultations", { body: { astrologerId: a.id, topic: f.topic, question: q.length >= 10 ? q : undefined, shareBirth: f.shareBirth } });
                cid.current = c.id;
                if (voice) await api(`/api/consultations/${c.id}/messages?seconds=${voice.seconds}`, { raw: voice.blob });
                return { consultationId: c.id };
              }}
              onPaid={() => navigate(`/app/consultations/${cid.current}`)} />}
          <p className="muted small">{t("consultNote")}</p>
        </div>
      </Card>
    </div></>;
}

const MSG_STATUS: Record<string, "warn" | "ok" | "bad"> = { PENDING: "warn", APPROVED: "ok", REJECTED: "bad" };
function Thread({ messages, mineSide, onSendText, onSendVoice, closed }: { messages: any[]; mineSide: "MEMBER" | "ASTROLOGER"; onSendText: (b: string) => Promise<void>; onSendVoice: (b: Blob, s: number) => Promise<void>; closed?: boolean }) {
  const { t } = useApp(); const [body, setBody] = useState(""); const [err, setErr] = useState<any>(null); const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [messages.length]);
  const send = async (e: React.FormEvent) => { e.preventDefault(); if (body.trim().length < 2) return; setErr(null); try { await onSendText(body.trim()); setBody(""); } catch (x) { setErr(x); } };
  return <Card className="chat consult-thread">
    <div className="chat-log">{messages.length === 0 && <p className="muted center">{t("nothingYet")}</p>}
      {messages.map((m) => { const mine = m.sender === mineSide; return <div key={m.id} className={`msg${mine ? " mine" : ""}${m.status === "REJECTED" ? " rejected" : ""}`}>
        {m.body && <p className="pre">{m.body}</p>}
        {m.audio && <audio controls preload="none" src={m.audio} />}
        {!mine && m.body && <SpeakButton text={m.body} />}
        <small>{fmtDateTime(m.createdAt)}{mine && <> · <Badge kind={MSG_STATUS[m.status]}>{t("msg_" + m.status)}</Badge></>}</small>
        {mine && m.status === "REJECTED" && m.rejectReason && <p className="reject-reason">{t("notDelivered")}: {m.rejectReason}</p>}
      </div>; })}<div ref={end} /></div>
    {!closed && <>
      <form className="row gap-s" onSubmit={send}><textarea className="input" rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("typeMessage")} maxLength={4000} aria-label={t("typeMessage")} data-testid="consult-reply" /><button className="btn btn-primary">{t("send")}</button></form>
      <VoiceRecorder onSend={onSendVoice} />
      <p className="muted small">✓ {t("reviewNote")}</p>
      {err && <ErrorBox error={err} />}</>}
  </Card>;
}

export function Consultations() {
  const { t, lang } = useApp();
  const { data, loading, error } = useApi<any[]>("/api/consultations");
  return <><H actions={<Link to="/app/astrologers" className="btn btn-primary">{t("talkToAstrologer")}</Link>}>{t("myConsultations")}</H>
    {loading ? <Spinner /> : error ? <ErrorBox error={error} /> : data!.length === 0 ? <Empty><Link to="/app/astrologers" className="btn btn-primary">{t("talkToAstrologer")}</Link></Empty> :
      <div className="match-list">{data!.map((c) => <Link key={c.id} to={`/app/consultations/${c.id}`} className="match-card">
        <div className="mc-score"><span className="mc-lock">☾</span></div>
        <div className="mc-body"><p className="mc-names"><b>{c.astrologer}</b> · {t("topic_" + c.topic)}</p><p className="muted small">{fmtDate(c.createdAt, lang)} · {rupees(c.amountPaise)}{c.replies > 0 && ` · ${c.replies} ${t("replies")}`}</p></div>
        <div className="mc-status"><Badge kind={c.status === "ANSWERED" || c.status === "CLOSED" ? "ok" : c.status === "AWAITING_PAYMENT" ? "warn" : "purple"}>{t("cs_" + c.status)}</Badge><span className="mc-arrow">→</span></div>
      </Link>)}</div>}</>;
}

export function ConsultationView({ id }: { id: string }) {
  const { t } = useApp(); const { navigate } = useRouter();
  const { data, loading, error, reload } = useApi<any>(`/api/consultations/${id}`);
  const [rating, setRating] = useState(0); const [fb, setFb] = useState(""); const [err, setErr] = useState<any>(null);
  useEffect(() => { const h = setInterval(reload, 20000); return () => clearInterval(h); }, [reload]);
  if (loading && !data) return <Spinner />; if (error) return <ErrorBox error={error} />;
  const c = data.consultation, a = data.astrologer;
  const hasReply = data.messages.some((m: any) => m.sender === "ASTROLOGER");
  return <><H actions={<Link to="/app/consultations" className="btn btn-ghost">{t("back")}</Link>}>{a.displayName} · {t("topic_" + c.topic)}</H>
    <p className="muted"><Badge kind={c.status === "ANSWERED" || c.status === "CLOSED" ? "ok" : "purple"}>{t("cs_" + c.status)}</Badge> · {t("youAppearAs")} <b>{c.memberAlias}</b></p>
    {c.status === "AWAITING_PAYMENT" && <Card><Alert kind="warn">{t("cs_AWAITING_PAYMENT")}</Alert>
      {!isAndroidApp() && <PayButton product="CONSULTATION" extra={{ consultationId: c.id }} label={`${t("pay")} ${rupees(c.astrologerFeePaise + c.platformFeePaise)}`} onPaid={() => reload()} />}
      <button className="link small" onClick={async () => { await api(`/api/consultations/${c.id}/cancel`, { body: {} }); navigate("/app/consultations"); }}>{t("cancel")}</button></Card>}
    <Thread messages={data.messages} mineSide="MEMBER" closed={["CLOSED", "REFUNDED", "CANCELLED"].includes(c.status)}
      onSendText={async (b) => { await api(`/api/consultations/${id}/messages`, { body: { body: b } }); reload(); }}
      onSendVoice={async (blob, s) => { await api(`/api/consultations/${id}/messages?seconds=${s}`, { raw: blob }); reload(); }} />
    {hasReply && !c.rating && ["OPEN", "ANSWERED"].includes(c.status) && <Card title={t("rateAstrologer")} className="rate-card">
      <div className="rate-stars" role="radiogroup">{[1, 2, 3, 4, 5].map((s) => <button key={s} type="button" role="radio" aria-checked={rating === s} className={rating >= s ? "on" : ""} onClick={() => setRating(s)} aria-label={`${s}`} data-testid={`rate-${s}`}>★</button>)}</div>
      <Field label={`${t("feedback")} (${t("optional")})`}><textarea className="input" rows={2} maxLength={1000} value={fb} onChange={(e) => setFb(e.target.value)} /></Field>
      {err && <ErrorBox error={err} />}
      <button className="btn btn-gold" disabled={!rating} onClick={async () => { try { await api(`/api/consultations/${id}/close`, { body: { rating, feedback: fb || undefined } }); reload(); } catch (x) { setErr(x); } }} data-testid="rate-submit">{t("rateAndClose")}</button>
    </Card>}
    {c.rating && <Alert kind="success">{t("thanksForRating")} <Stars value={c.rating} /></Alert>}
  </>;
}

// ───────────────────────── astrologer desk ─────────────────────────
const LANGS = ["Tamil", "Malayalam", "English", "Telugu", "Kannada", "Hindi"];
export function AstrologerDesk() {
  const { t, lang, refresh } = useApp();
  const { data, loading, error, reload } = useApi<any>("/api/astrologer/me");
  const list = useApi<any[]>(data?.astrologer?.status === "APPROVED" ? "/api/astrologer/consultations" : null, [data?.astrologer?.status]);
  const [f, setF] = useState<any>({ displayName: "", bio: "", languages: ["Tamil"], specialties: "", experienceYears: "5", feeRupees: "250" });
  const [err, setErr] = useState<any>(null); const fe = fieldErrors(err, t);
  if (loading) return <Spinner />; if (error) return <ErrorBox error={error} />;
  const a = data.astrologer;
  if (!a || a.status === "REJECTED") return <><H>{t("becomeAstrologer")}</H>
    {a?.status === "REJECTED" && <Alert kind="warn">{t("astroRejected")} {a.reviewNote}</Alert>}
    <Card><form className="form" onSubmit={async (e) => { e.preventDefault(); setErr(null);
      try { await api("/api/astrologers/apply", { body: { ...f, specialties: f.specialties.split(",").map((x: string) => x.trim()).filter(Boolean), experienceYears: +f.experienceYears, feeRupees: +f.feeRupees } }); reload(); } catch (x) { setErr(x); } }}>
      <p className="muted">{t("astroApplyIntro")}</p>
      <Field label={t("nameShown")} error={fe.displayName}><input className="input" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} /></Field>
      <Field label={t("aboutYou")} error={fe.bio} hint={t("aboutYouHint")}><textarea className="input" rows={5} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /></Field>
      <fieldset className="checks"><legend>{t("languagesYouAnswer")}</legend>{LANGS.map((l) => <label key={l} className="check"><input type="checkbox" checked={f.languages.includes(l)} onChange={(e) => setF({ ...f, languages: e.target.checked ? [...f.languages, l] : f.languages.filter((x: string) => x !== l) })} /> {l}</label>)}</fieldset>
      <div className="grid-3"><Field label={t("specialties")} hint={t("commaList")}><input className="input" value={f.specialties} onChange={(e) => setF({ ...f, specialties: e.target.value })} placeholder="Marriage, Career" /></Field>
        <Field label={t("experienceYears")} error={fe.experienceYears}><input className="input" type="number" min={0} value={f.experienceYears} onChange={(e) => setF({ ...f, experienceYears: e.target.value })} /></Field>
        <Field label={t("yourFee")} error={fe.feeRupees} hint={t("feeHint")}><input className="input" type="number" min={50} value={f.feeRupees} onChange={(e) => setF({ ...f, feeRupees: e.target.value })} /></Field></div>
      {err && !Object.keys(fe).length && <ErrorBox error={err} />}
      <button className="btn btn-primary">{t("submitApplication")}</button></form></Card></>;
  if (a.status === "PENDING") return <><H>{t("becomeAstrologer")}</H><Card><Alert kind="info">{t("astroPending")}</Alert></Card></>;
  if (a.status === "SUSPENDED") return <><H>{t("astrologerDesk")}</H><Card><Alert kind="warn">{t("astroSuspended")} {a.reviewNote}</Alert></Card></>;
  return <><H>{t("astrologerDesk")}</H>
    <div className="stat-grid">
      <div className="stat"><span className="stat-label">{t("rating")}</span><span className="stat-value">{a.rating ?? "—"}</span><Stars value={a.rating} count={a.ratingCount} /></div>
      <div className="stat"><span className="stat-label">{t("earningsDue")}</span><span className="stat-value">{rupees(data.earnings.duePaise)}</span><small className="muted">{data.earnings.dueConsultations} {t("answered")}</small></div>
      <div className="stat"><span className="stat-label">{t("paidOut")}</span><span className="stat-value">{rupees(data.earnings.paidPaise)}</span></div>
      <div className="stat"><span className="stat-label">{t("yourFee")}</span><span className="stat-value">{rupees(a.feePaise)}</span></div>
    </div>
    <Alert>{t("astroDeskNote")}</Alert>
    {list.loading ? <Spinner /> : (list.data ?? []).length === 0 ? <Empty title={t("noQuestionsYet")} /> :
      <div className="match-list">{list.data!.map((c) => <Link key={c.id} to={`/app/astrologer/consultations/${c.id}`} className="match-card" data-testid="desk-item">
        <div className="mc-score"><span className="mc-lock">☾</span></div>
        <div className="mc-body"><p className="mc-names"><b>{c.memberAlias}</b> · {t("topic_" + c.topic)}</p><p className="muted small">{fmtDate(c.paidAt, lang)} · {c.questions} {t("questions")}</p></div>
        <div className="mc-status"><Badge kind={c.status === "OPEN" ? "warn" : "ok"}>{t("cs_" + c.status)}</Badge>{c.rating && <Stars value={c.rating} />}<span className="mc-arrow">→</span></div></Link>)}</div>}
  </>;
}

export function AstroConsultation({ id }: { id: string }) {
  const { t, lang } = useApp();
  const { data, loading, error, reload } = useApi<any>(`/api/astrologer/consultations/${id}`);
  const ref = useApi<any>("/api/jathagam/reference");
  useEffect(() => { const h = setInterval(reload, 20000); return () => clearInterval(h); }, [reload]);
  if (loading && !data) return <Spinner />; if (error) return <ErrorBox error={error} />;
  const c = data.consultation, b = data.birth;
  return <><H actions={<Link to="/app/astrologer" className="btn btn-ghost">{t("back")}</Link>}>{c.memberAlias} · {t("topic_" + c.topic)}</H>
    <Card title={t("memberBirthDetails")}>{b ? <dl className="dl-grid">
      <div><dt>{t("dateOfBirth")}</dt><dd>{b.dateOfBirth}</dd></div><div><dt>{t("birthTime")}</dt><dd>{b.birthTime}</dd></div><div><dt>{t("birthPlace")}</dt><dd>{b.placeName}</dd></div>
      {ref.data && b.nakshatra && <><div><dt>{t("nakshatra")}</dt><dd>{ref.data.nakshatras[b.nakshatra - 1][lang]}</dd></div><div><dt>{t("rasi")}</dt><dd>{ref.data.rasis[b.rasi - 1][lang]}</dd></div>{b.lagna && <div><dt>{t("lagna")}</dt><dd>{ref.data.rasis[b.lagna - 1][lang]}</dd></div>}</>}
    </dl> : <p className="muted">{t("birthNotShared")}</p>}</Card>
    <Thread messages={data.messages} mineSide="ASTROLOGER" closed={!["OPEN", "ANSWERED"].includes(c.status)}
      onSendText={async (body) => { await api(`/api/astrologer/consultations/${id}/messages`, { body: { body } }); reload(); }}
      onSendVoice={async (blob, s) => { await api(`/api/astrologer/consultations/${id}/messages?seconds=${s}`, { raw: blob }); reload(); }} />
  </>;
}
