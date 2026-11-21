// App core: API client, auth + language context, router, Razorpay checkout and shared UI.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { translate, type Lang, type Key } from "./i18n.ts";

// ───────── API ─────────
export class ApiError extends Error {
  status: number; code: string; details: any;
  constructor(status: number, code: string, message: string, details?: any) { super(message); this.status = status; this.code = code; this.details = details; }
}
const csrf = () => decodeURIComponent((document.cookie.match(/(?:^|; )csrf=([^;]+)/) ?? [])[1] ?? "");
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; raw?: Blob } = {}): Promise<T> {
  const method = opts.method ?? (opts.body !== undefined || opts.raw ? "POST" : "GET");
  const headers: Record<string, string> = {};
  if (method !== "GET") { headers["x-csrf-token"] = csrf(); if (!csrf()) await fetch("/api/health"); headers["x-csrf-token"] = csrf(); }
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  if (opts.raw) headers["content-type"] = opts.raw.type || "application/octet-stream";
  const res = await fetch(path, { method, headers, credentials: "same-origin", body: opts.raw ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined) });
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, json?.error?.code ?? "HTTP_" + res.status, json?.error?.message ?? "Request failed", json?.error?.details);
  return json as T;
}
export const rupees = (paise: number) => "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
export const fmtDate = (d: string | Date | null | undefined, lang: Lang = "en") => d ? new Date(d).toLocaleDateString(lang === "en" ? "en-IN" : lang === "ta" ? "ta-IN" : "ml-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "—";
export const fmtDateTime = (d: string | Date | null | undefined) => d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "—";
export const idemKey = () => (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, "");

// ───────── app context ─────────
export interface Me {
  id: string; fullName: string; email: string | null; emailVerifiedAt: string | null; mobile: string | null; mobileVerifiedAt: string | null; status: string; preferredLanguage: Lang; roles: string[];
  subscriptions: any[]; hasBirthDetails: boolean; matrimonyProfile: { id: string; status: string; publicCode: string } | null; unreadNotifications: number; matrimonyAccess: boolean;
  entitlements: { legacySearch: boolean; aiMatrimony: boolean };
  avatarUrl?: string | null; hasPhoto?: boolean;
}

/** Shrinks a phone photo before upload (max side `max` px, JPEG) so uploads are fast on mobile data.
 *  The server re-encodes it again and strips location data. Falls back to the original file. */
export async function compressImage(file: File, max = 1600): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 1_500_000) return file;
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.86));
    return out && out.size < file.size ? out : file;
  } catch { return file; }
}
interface AppCtx { me: Me | null; loading: boolean; refresh: () => Promise<void>; setMe: (m: Me | null) => void; lang: Lang; setLang: (l: Lang) => void; t: (k: Key | string) => string }
const Ctx = createContext<AppCtx>(null as any);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [lang, setLangState] = useState<Lang>(() => { try { return (localStorage.getItem("lang") as Lang) || "en"; } catch { return "en"; } });
  const refresh = useCallback(async () => {
    try { const r = await api("/api/auth/me"); setMe(r.anonymous ? null : r); if (!r.anonymous && r.preferredLanguage) setLangState(r.preferredLanguage); } catch { setMe(null); } finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const setLang = (l: Lang) => { setLangState(l); try { localStorage.setItem("lang", l); } catch { /* storage unavailable */ } if (me) api("/api/account", { method: "PATCH", body: { preferredLanguage: l } }).catch(() => {}); };
  const t = useCallback((k: Key | string) => translate(lang, k), [lang]);
  return <Ctx.Provider value={{ me, loading, refresh, setMe, lang, setLang, t }}>{children}</Ctx.Provider>;
}

// ───────── router ─────────
const RouterCtx = createContext<{ path: string; navigate: (to: string, replace?: boolean) => void; query: URLSearchParams }>(null as any);
export const useRouter = () => useContext(RouterCtx);
export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [loc, setLoc] = useState({ path: location.pathname, search: location.search });
  const [nav, setNav] = useState(0);
  // Animate page changes with the View Transitions API where available (Chrome, Edge, Safari 18+).
  const transition = (update: () => void) => {
    const d = document as any;
    if (d.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) d.startViewTransition(() => flushSync(update));
    else update();
  };
  useEffect(() => { const on = () => transition(() => { setLoc({ path: location.pathname, search: location.search }); setNav((n) => n + 1); }); addEventListener("popstate", on); return () => removeEventListener("popstate", on); }, []);
  const navigate = useCallback((to: string, replace = false) => {
    const u = new URL(to, location.origin);
    const same = u.pathname === location.pathname;
    const go = () => {
      if (replace) history.replaceState(null, "", to); else history.pushState(null, "", to);
      setLoc({ path: u.pathname, search: u.search }); if (!same) { setNav((n) => n + 1); window.scrollTo(0, 0); }
    };
    if (same || replace) go(); else transition(go); // filters on the same page update without a page animation
  }, []);
  const query = useMemo(() => new URLSearchParams(loc.search), [loc.search]);
  return <RouterCtx.Provider value={{ path: loc.path, navigate, query }}>{nav > 0 && <div className="route-bar" key={nav} aria-hidden="true" />}{children}</RouterCtx.Provider>;
}
export function Link({ to, children, className, onClick, ...rest }: { to: string; children: React.ReactNode; className?: string; onClick?: () => void; "data-testid"?: string; "aria-label"?: string }) {
  const { navigate, path } = useRouter();
  const active = to === path || (to !== "/" && to !== "/app" && to !== "/admin" && path.startsWith(to));
  return <a href={to} {...rest} className={`${className ?? ""}${active ? " active" : ""}`} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); onClick?.(); navigate(to); }}>{children}</a>;
}
export function match(pattern: string, path: string): Record<string, string> | null {
  const keys: string[] = [];
  const re = new RegExp("^" + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return "([^/]+)"; }) + "/?$");
  const m = re.exec(path); if (!m) return null;
  return Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1]!)]));
}

// ───────── data hook ─────────
export function useApi<T = any>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(!!path);
  const load = useCallback(async () => {
    if (!path) return; setLoading(true); setError(null);
    try { setData(await api<T>(path)); } catch (e) { setError(e as ApiError); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: load, setData };
}

// ───────── Android app (Trusted Web Activity) ─────────
/** True inside the Play Store app. Google Play's payments policy does not allow selling digital services in a
 *  Play app through Razorpay alone, so paid purchases are not offered there (free trials and grants still work). */
export function isAndroidApp(): boolean {
  try {
    if (new URLSearchParams(location.search).get("source") === "twa") sessionStorage.setItem("saptara.twa", "1");
    return sessionStorage.getItem("saptara.twa") === "1" || document.referrer.startsWith("android-app://");
  } catch { return document.referrer.startsWith("android-app://"); }
}

// ───────── Razorpay checkout ─────────
let rzpScript: Promise<void> | null = null;
function loadRazorpay(): Promise<void> {
  if ((window as any).Razorpay) return Promise.resolve();
  rzpScript ??= new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js"; s.onload = () => res(); s.onerror = () => { rzpScript = null; rej(new Error("Could not load the payment window. Check your connection.")); }; document.head.appendChild(s); });
  return rzpScript;
}
export type PayOutcome = { status: "paid"; order: any } | { status: "pending"; orderId: string } | { status: "dismissed"; reason?: string } | { status: "failed"; message: string };
/** Opens Razorpay Checkout for a server-created order and verifies on the server. Never trusts the browser callback alone. */
export async function payFor(product: string, extra: Record<string, unknown>, key: string): Promise<PayOutcome> {
  const order = await api("/api/checkout", { body: { product, idempotencyKey: key, ...extra } });
  if (order.free) return { status: "paid", order: order.order }; // admin, first-time trial, free credit or 100% coupon
  await loadRazorpay();
  return new Promise<PayOutcome>((resolve) => {
    let settled = false; let lastError: string | undefined;
    const done = (o: PayOutcome) => { if (!settled) { settled = true; resolve(o); } };
    const rzp = new (window as any).Razorpay({
      key: order.keyId, order_id: order.gatewayOrderId, amount: order.amountPaise, currency: "INR", name: order.name, description: order.description,
      image: order.image, prefill: order.prefill, theme: { color: "#5B2C83", backdrop_color: "rgba(14,17,38,.72)" }, notes: { orderId: order.orderId },
      retry: { enabled: true, max_count: 4 }, remember_customer: false,
      handler: async (resp: any) => {
        try { const v = await api("/api/checkout/verify", { body: resp }); done(v.order.status === "PAID" ? { status: "paid", order: v.order } : { status: "pending", orderId: order.orderId }); }
        catch { done({ status: "pending", orderId: order.orderId }); } // the webhook will settle it
      },
      modal: { ondismiss: () => { api("/api/checkout/failed", { body: { orderId: order.orderId } }).catch(() => {}); done({ status: "dismissed", reason: lastError }); }, confirm_close: true, escape: false, backdropclose: false },
    });
    // Razorpay shows the error and lets the customer retry inside the same window; remember why for our own screen.
    rzp.on("payment.failed", (r: any) => { lastError = r?.error?.description; });
    rzp.open();
  });
}
export async function waitForOrder(orderId: string, tries = 20): Promise<any> {
  for (let i = 0; i < tries; i++) { const o = await api(`/api/checkout/orders/${orderId}`); if (o.status === "PAID" || o.status === "FAILED") return o; await new Promise((r) => setTimeout(r, 2000)); }
  return null;
}

// ───────── UI ─────────
export function Spinner({ label }: { label?: string }) { const { t } = useApp(); return <div className="spinner" role="status"><span className="dot" /><span>{label ?? t("loading")}</span></div>; }
export function Alert({ kind = "info", children }: { kind?: "info" | "error" | "success" | "warn"; children: React.ReactNode }) { return <div className={`alert alert-${kind}`} role={kind === "error" ? "alert" : "status"}>{children}</div>; }
export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useApp(); const e = error as ApiError;
  return <Alert kind="error"><span>{e?.message || t("errorGeneric")}</span>{onRetry && <button className="btn btn-ghost btn-sm" onClick={onRetry}>{t("retry")}</button>}</Alert>;
}
export function Empty({ title, children }: { title?: string; children?: React.ReactNode }) { const { t } = useApp(); return <div className="empty"><img src="/icons/saptara-symbol.svg" alt="" width={56} height={56} /><p className="empty-title">{title ?? t("nothingYet")}</p>{children}</div>; }
export function Card({ title, actions, children, className }: { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return <section className={`card ${className ?? ""}`}>{(title || actions) && <header className="card-head">{title && <h2>{title}</h2>}{actions && <div className="card-actions">{actions}</div>}</header>}{children}</section>;
}
export function Badge({ kind = "neutral", children }: { kind?: "neutral" | "ok" | "warn" | "bad" | "gold" | "purple"; children: React.ReactNode }) { return <span className={`badge badge-${kind}`}>{children}</span>; }
export function statusKind(s: string): "ok" | "warn" | "bad" | "neutral" {
  if (["PAID", "ACTIVE", "APPROVED", "ACCEPTED", "CAPTURED", "PROCESSED", "RESOLVED", "UTTAMAM"].includes(s)) return "ok";
  if (["PENDING", "PENDING_REVIEW", "CREATED", "ATTEMPTED", "AWAITING_PAYMENT", "OPEN", "MADHYAMAM", "PARTIALLY_REFUNDED", "WAITING_ON_USER"].includes(s)) return "warn";
  if (["FAILED", "REJECTED", "SUSPENDED", "DECLINED", "EXPIRED", "CANCELLED", "ADHAMAM", "REFUNDED"].includes(s)) return "bad";
  return "neutral";
}

export function Field({ label, error, hint, children, id }: { label: React.ReactNode; error?: string; hint?: React.ReactNode; children: React.ReactElement; id?: string }) {
  const auto = useRef("f" + Math.random().toString(36).slice(2, 8)).current;
  const fid = id ?? auto;
  return <div className={`field${error ? " has-error" : ""}`}>
    <label htmlFor={fid}>{label}</label>
    {React.cloneElement(children as React.ReactElement<any>, { id: fid, "aria-invalid": !!error, "aria-describedby": error || hint ? fid + "-h" : undefined })}
    {(error || hint) && <small id={fid + "-h"} className={error ? "field-error" : "field-hint"}>{error || hint}</small>}
  </div>;
}
const ERR: Record<string, string> = { REQUIRED: "required", INVALID_FORMAT: "Invalid format", TOO_SHORT: "Too short", TOO_LONG: "Too long", INVALID: "Invalid", INVALID_DATE: "Invalid date", INVALID_OPTION: "Choose an option", TOO_SMALL: "Too small", TOO_LARGE: "Too large", BELOW_LEGAL_AGE: "Below the legal marriage age", RASI_NAKSHATRA_MISMATCH: "This star does not fall in the selected rasi", DATE_IN_FUTURE: "Date is in the future", TZ_INVALID: "Unknown time zone", NAKSHATRA_INVALID: "Choose a star", RASI_INVALID: "Choose a rasi" };
export function fieldErrors(e: unknown, t: (k: string) => string): Record<string, string> {
  const d = (e as ApiError)?.details; if (!d || typeof d !== "object") return {};
  return Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v === "REQUIRED" ? t("required") : ERR[String(v)] ?? String(v)]));
}

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", k); ref.current?.querySelector<HTMLElement>("button, input, select, textarea")?.focus(); return () => removeEventListener("keydown", k); }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
      <header className="modal-head"><h3>{title}</h3><button className="icon-btn" aria-label="Close" onClick={onClose}>×</button></header>
      <div className="modal-body">{children}</div>{footer && <footer className="modal-foot">{footer}</footer>}
    </div></div>;
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, React.ReactNode][] }) {
  return <div className="tabs" role="tablist">{items.map(([k, label]) => <button key={k} role="tab" aria-selected={value === k} className={value === k ? "tab active" : "tab"} onClick={() => onChange(k)}>{label}</button>)}</div>;
}

export function Table({ cols, rows, empty }: { cols: [string, React.ReactNode][]; rows: Record<string, React.ReactNode>[]; empty?: React.ReactNode }) {
  if (!rows.length) return <>{empty ?? <Empty />}</>;
  return <div className="table-wrap"><table className="table"><thead><tr>{cols.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{cols.map(([k, l]) => <td key={k} data-label={typeof l === "string" ? l : ""}>{r[k]}</td>)}</tr>)}</tbody></table></div>;
}

const PRODUCT_ICON: Record<string, string> = { DAILY_PREDICTION: "☀", MATCH_ANALYSIS: "♥", LEGACY_SEARCH: "⌕", AI_MATRIMONY: "✦", CONSULTATION: "☾" };

/** Checkout sheet: order summary with the exact amount (credits, offers, free reasons), then Razorpay; clear success / failure states. */
export function PayButton({ product, extra = {}, label, className, onPaid, disabled, prepare, testId }: { product: string; extra?: Record<string, unknown>; label: React.ReactNode; className?: string; onPaid: (order: any) => void; disabled?: boolean;
  /** Runs when the button is pressed, before the price is shown (e.g. to create the item being paid for). Returns extra fields for checkout. */
  prepare?: () => Promise<Record<string, unknown>>; testId?: string }) {
  const ext = useRef<Record<string, unknown>>(extra);
  const { t, me, lang } = useApp(); const { navigate } = useRouter();
  const [open, setOpen] = useState(false); const [quote, setQuote] = useState<any>(null); const [err, setErr] = useState<any>(null);
  const [busy, setBusy] = useState(false); const [code, setCode] = useState(""); const [showCode, setShowCode] = useState(false);
  const [phase, setPhase] = useState<"summary" | "confirming" | "success" | "failed">("summary"); const [failReason, setFailReason] = useState<string | undefined>();
  const key = useRef(idemKey()); const paidOrder = useRef<any>(null);
  const loadQuote = async (discountCode?: string) => {
    setErr(null);
    try {
      const q = await api("/api/billing/quote", { body: { product, ...ext.current, discountCode: discountCode || undefined } });
      if (q.amountPaise > 0 && isAndroidApp()) { setErr(new ApiError(409, "APP_PURCHASES_OFF", t("appPurchasesOff"))); return; }
      if (q.amountPaise > 0) {
        const cfg = await api("/api/billing/config");
        if (!cfg.paymentsEnabled) { setErr(new ApiError(503, "PAYMENTS_NOT_CONFIGURED", t("paymentsOff"))); return; }
      }
      setQuote(q);
    } catch (e) { setErr(e); }
  };
  const start = async () => {
    if (!me) return navigate(`/login?next=${encodeURIComponent(location.pathname)}`);
    setOpen(true); setQuote(null); setPhase("summary"); setFailReason(undefined); setErr(null); ext.current = extra;
    if (prepare) { try { ext.current = { ...extra, ...(await prepare()) }; } catch (x) { setErr(x); return; } }
    await loadQuote();
  };
  const finish = (order: any) => { key.current = idemKey(); paidOrder.current = order; setPhase("success"); setTimeout(() => { setOpen(false); onPaid(order); }, quote?.amountPaise === 0 ? 900 : 1600); };
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      const out = await payFor(product, { ...ext.current, discountCode: quote?.discountCode ?? undefined }, key.current);
      if (out.status === "paid") finish(out.order);
      else if (out.status === "pending") {
        setPhase("confirming");
        const o = await waitForOrder(out.orderId);
        if (o?.status === "PAID") finish(o);
        else { key.current = idemKey(); setPhase("failed"); }
      } else if (out.status === "dismissed") { key.current = idemKey(); if (out.reason) { setFailReason(out.reason); setPhase("failed"); } }
    } catch (e) { key.current = idemKey(); setErr(e); } finally { setBusy(false); }
  };
  const close = () => { if (busy || phase === "confirming") return; if (phase === "success" && paidOrder.current) onPaid(paidOrder.current); setOpen(false); };
  const title = quote ? (quote.label?.[lang] ?? quote.label?.en) : t("secureCheckout");
  return <>
    <button className={className ?? "btn btn-primary"} onClick={start} disabled={disabled} data-testid={testId}>{label}</button>
    {open && <Modal title={phase === "summary" ? t("secureCheckout") : title} onClose={close}
      footer={quote && phase === "summary" && <><button className="btn btn-ghost" onClick={close} disabled={busy}>{t("cancel")}</button><button className="btn btn-primary btn-pay" onClick={go} disabled={busy} data-testid="pay-continue">{busy ? <><span className="btn-spin" />{t("loading")}</> : quote.amountPaise === 0 ? `✦ ${t("getFree")}` : <>🔒 {t("pay")} {rupees(quote.amountPaise)}</>}</button></>}>
      {err && <ErrorBox error={err} />}
      {!quote && !err && <Spinner />}
      {quote && phase === "summary" && <div className="checkout">
        <div className="co-item">
          <div className="co-icon" aria-hidden="true">{PRODUCT_ICON[product] ?? "✦"}</div>
          <div><p className="co-name">{title}</p><p className="muted small">{quote.description}</p></div>
        </div>
        <div className="quote">
          <div className="quote-row"><span>{t("listPrice")}</span><span>{rupees(quote.listPricePaise)}</span></div>
          {quote.creditPaise > 0 && <div className="quote-row saving"><span>{t("credit")}</span><span>−{rupees(quote.creditPaise)}</span></div>}
          {quote.listPricePaise - quote.creditPaise > quote.amountPaise && <div className="quote-row saving"><span>{quote.discountCode ? `${t("offerCode")} ${quote.discountCode}` : t("free")}</span><span>−{rupees(quote.listPricePaise - quote.creditPaise - quote.amountPaise)}</span></div>}
          {quote.freeReason && <div className="free-banner" data-testid="free-reason">✦ {t("free_" + quote.freeReason)}{quote.grantDays ? ` · ${quote.grantDays} ${t("trialDays")}` : ""}</div>}
          <div className="quote-row quote-total"><span>{t("youPay")}</span><span data-testid="quote-amount">{quote.amountPaise === 0 ? t("freeLabel") : rupees(quote.amountPaise)}</span></div>
          {quote.amountPaise > 0 && <p className="muted small right">{t("gstIncluded")}</p>}
        </div>
        {quote.amountPaise > 0 && !quote.freeReason && (!showCode
          ? <button className="link small" onClick={() => setShowCode(true)}>{t("haveOfferCode")}</button>
          : <div className="row gap-s offer-row"><input className="input" placeholder={t("offerCode")} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} aria-label={t("offerCode")} autoFocus /><button className="btn btn-ghost" onClick={() => loadQuote(code)} disabled={!code}>{t("apply")}</button></div>)}
        {quote.amountPaise > 0 && <>
          <div className="pay-methods" aria-label={t("payMethods")}><span>UPI</span><span>GPay</span><span>PhonePe</span><span>Paytm</span><span>Cards</span><span>NetBanking</span><span>Wallets</span></div>
          <p className="secure-note"><span aria-hidden="true">🔒</span> {t("securedBy")}</p>
        </>}
        {product === "DAILY_PREDICTION" && <p className="muted small">{t("oneDayNote")}</p>}
      </div>}
      {phase === "confirming" && <div className="pay-state"><span className="pay-spinner" aria-hidden="true" /><p>{t("confirmingPayment")}</p></div>}
      {phase === "success" && <div className="pay-state ok" data-testid="pay-success">
        <svg className="check-anim" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24" /><path d="M14 27l8 8 16-17" /></svg>
        <h3>{quote?.amountPaise === 0 ? t("freeLabel") + " ✦" : t("paySuccessTitle")}</h3><p className="muted">{t("paySuccessBody")}</p></div>}
      {phase === "failed" && <div className="pay-state bad" data-testid="pay-failed">
        <div className="x-anim" aria-hidden="true">!</div>
        <h3>{t("payFailedTitle")}</h3>{failReason && <p><b>{failReason}</b></p>}<p className="muted">{t("payFailedBody")}</p>
        <button className="btn btn-primary" onClick={() => { setPhase("summary"); setFailReason(undefined); }}>{t("tryAgain")}</button></div>}
    </Modal>}
  </>;
}

/** Searchable birthplace with coordinates and time zone (offline list + optional Google). */
export function PlacePicker({ value, onChange, label, error }: { value: any; onChange: (p: any) => void; label?: string; error?: string }) {
  const { t } = useApp(); const [q, setQ] = useState(value?.name ?? value?.placeName ?? ""); const [opts, setOpts] = useState<any[]>([]); const [open, setOpen] = useState(false); const [manual, setManual] = useState(false);
  useEffect(() => { if (q.length < 2 || !open) { setOpts([]); return; } const h = setTimeout(() => api(`/api/places?q=${encodeURIComponent(q)}`).then(setOpts).catch(() => setOpts([])), 200); return () => clearTimeout(h); }, [q, open]);
  return <div className="place-picker">
    <Field label={label ?? t("birthPlace")} error={error} hint={value?.latitude !== undefined ? `${value.district ? value.district + ", " : ""}${value.state ?? ""} · ${Number(value.latitude).toFixed(2)}°, ${Number(value.longitude).toFixed(2)}° · ${value.timezone}` : undefined}>
      <input className="input" value={q} placeholder={t("searchPlace")} autoComplete="off" onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} role="combobox" aria-expanded={open && opts.length > 0} />
    </Field>
    {open && opts.length > 0 && <ul className="place-options" role="listbox">{opts.map((p, i) => <li key={i} role="option" aria-selected={false} onMouseDown={() => { onChange(p); setQ(p.name); setOpen(false); }}><b>{p.name}</b> <span className="muted">{p.district !== p.name ? p.district + ", " : ""}{p.state}, {p.country}</span></li>)}</ul>}
    <button type="button" className="link small" onClick={() => setManual(!manual)}>{manual ? "Hide coordinates" : "Not in the list? Enter coordinates"}</button>
    {manual && <div className="grid-3">
      <Field label="Latitude"><input className="input" inputMode="decimal" value={value?.latitude ?? ""} onChange={(e) => onChange({ ...value, name: q, latitude: Number(e.target.value), country: value?.country ?? "IN", state: value?.state ?? "", district: value?.district ?? "", timezone: value?.timezone ?? "Asia/Kolkata" })} /></Field>
      <Field label="Longitude"><input className="input" inputMode="decimal" value={value?.longitude ?? ""} onChange={(e) => onChange({ ...value, name: q, longitude: Number(e.target.value) })} /></Field>
      <Field label="Time zone"><input className="input" value={value?.timezone ?? "Asia/Kolkata"} onChange={(e) => onChange({ ...value, name: q, timezone: e.target.value })} /></Field>
    </div>}
  </div>;
}

export function LangSwitch() {
  const { lang, setLang, t } = useApp();
  return <select className="lang-switch" aria-label={t("language")} value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
    <option value="en">English</option><option value="ta">தமிழ்</option><option value="ml">മലയാളം</option></select>;
}

export function Logo({ dark }: { dark?: boolean }) { return <img src={dark ? "/icons/saptara-logo-dark.svg" : "/icons/saptara-logo-light.svg"} alt="Saptara" className="logo" width={190} height={55} />; }
