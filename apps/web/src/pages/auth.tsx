import React, { useEffect, useState } from "react";
import { api, useApp, useRouter, Link, Field, ErrorBox, Alert, fieldErrors, Logo } from "../core.tsx";

/** Split-screen frame for all sign-in pages: animated sky on the left, form on the right. */
function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  const { t } = useApp();
  return <div className="auth-shell">
    <aside className="auth-art" aria-hidden="true">
      <div className="sky"><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /></div>
      <div className="auth-art-inner">
        <img className="auth-mark" src="/icons/saptara-symbol.svg" alt="" width={150} height={150} />
        <p className="eyebrow">{t("authEyebrow")}</p>
        <h2 className="display">{t("authArtTitle")}</h2>
        <ul className="auth-points">
          <li><span>✦</span>{t("authPoint1")}</li>
          <li><span>✦</span>{t("authPoint2")}</li>
          <li><span>✦</span>{t("authPoint3")}</li>
        </ul>
      </div>
    </aside>
    <section className="auth-panel">
      <div className="auth-card">
        <Link to="/" className="auth-logo"><Logo /></Link>
        <h1>{title}</h1>
        {subtitle && <p className="auth-sub">{subtitle}</p>}
        {children}
      </div>
    </section>
  </div>;
}
const STAFF = ["ADMIN", "SUPPORT", "FINANCE", "MODERATOR"];
const afterLogin = (me: any, next: string | null) => next && next.startsWith("/") && !next.startsWith("//") ? next
  : me?.roles?.some((r: string) => STAFF.includes(r)) ? "/admin" : me?.roles?.includes("ASTROLOGER") ? "/app/astrologer" : "/app";

/** Google's multi-colour "G", as required by Google's sign-in branding guidelines. */
export function GoogleG({ size = 20 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>;
}

/** "Continue with Google": a normal link to the server, which redirects to Google and back. */
export function GoogleButton({ label }: { label?: string }) {
  const { t } = useApp(); const { query } = useRouter();
  const next = query.get("next");
  const href = "/api/auth/google/start" + (next && next.startsWith("/") && !next.startsWith("//") ? `?next=${encodeURIComponent(next)}` : "");
  return <a className="btn-google" href={href} data-testid="google-signin"><GoogleG /><span>{label ?? t("continueGoogle")}</span></a>;
}

function Divider() { const { t } = useApp(); return <div className="or-divider"><span>{t("orWithEmail")}</span></div>; }

function PasswordInput({ value, onChange, autoComplete, id, testId, meter, ...aria }: { value: string; onChange: (v: string) => void; autoComplete: string; id?: string; testId?: string; meter?: boolean }) {
  const { t } = useApp(); const [show, setShow] = useState(false);
  return <div>
    <div className="pw-wrap">
      <input id={id} {...aria} className="input" type={show ? "text" : "password"} autoComplete={autoComplete} required value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId} />
      <button type="button" className="pw-toggle" onClick={() => setShow(!show)} aria-label={show ? t("hidePassword") : t("showPassword")}>{show ? t("hide") : t("show")}</button>
    </div>
    {meter && <Strength pw={value} />}
  </div>;
}
function Strength({ pw }: { pw: string }) {
  const { t } = useApp();
  const score = !pw ? 0 : [pw.length >= 8, /[A-Za-z]/.test(pw) && /\d/.test(pw), pw.length >= 12, /[^A-Za-z0-9]/.test(pw) || /[A-Z]/.test(pw) && /[a-z]/.test(pw)].filter(Boolean).length;
  const label = [t("pwWeak"), t("pwWeak"), t("pwFair"), t("pwGood"), t("pwStrong")][score];
  return <div className={`pw-meter s${score}`} aria-live="polite"><i /><i /><i /><i /><span>{pw ? label : t("passwordHint")}</span></div>;
}

const GOOGLE_ERRORS: Record<string, string> = {
  GOOGLE_NOT_CONFIGURED: "googleNotConfigured", GOOGLE_CANCELLED: "googleCancelled", GOOGLE_STATE: "googleFailed", GOOGLE_FAILED: "googleFailed",
  GOOGLE_EMAIL_UNVERIFIED: "googleUnverified", ACCOUNT_SUSPENDED: "accountSuspended",
};

export function Register() {
  const { t, lang, setMe } = useApp(); const { navigate, query } = useRouter();
  const [f, setF] = useState({ fullName: "", email: "", password: "", terms: false, astrology: true, marketing: false });
  const [err, setErr] = useState<any>(null); const [busy, setBusy] = useState(false);
  const fe = fieldErrors(err, t);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const me = await api("/api/auth/register", { body: { fullName: f.fullName, email: f.email, password: f.password, language: lang, consents: { terms: f.terms, astrology: f.astrology, marketing: f.marketing } } });
      setMe(me); navigate(afterLogin(me, query.get("next")) === "/admin" ? "/admin" : query.get("next") ?? "/app/jathagam?welcome=1");
    } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  return <AuthShell title={t("createAccount")} subtitle={t("registerSub")}>
    <GoogleButton label={t("signUpGoogle")} />
    <p className="fine center">{t("googleTermsNote")} <a href="/terms" target="_blank">{t("terms")}</a> · <a href="/privacy" target="_blank">{t("privacy")}</a></p>
    <Divider />
    <form className="form" onSubmit={submit} noValidate>
      <Field label={t("fullName")} error={fe.fullName}><input className="input" autoComplete="name" required value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} data-testid="reg-name" /></Field>
      <Field label={t("email")} error={fe.email}><input className="input" type="email" inputMode="email" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="reg-email" /></Field>
      <Field label={t("password")} error={fe.password}><PasswordInput value={f.password} onChange={(v) => setF({ ...f, password: v })} autoComplete="new-password" testId="reg-password" meter /></Field>
      <label className="check"><input type="checkbox" checked={f.terms} onChange={(e) => setF({ ...f, terms: e.target.checked })} data-testid="reg-terms" /> <span>{t("agreeTerms")} (<a href="/terms" target="_blank">{t("terms")}</a>, <a href="/privacy" target="_blank">{t("privacy")}</a>)</span></label>
      {fe.terms && <small className="field-error">{fe.terms}</small>}
      <label className="check"><input type="checkbox" checked={f.astrology} onChange={(e) => setF({ ...f, astrology: e.target.checked })} /> <span>{t("agreeAstrology")}</span></label>
      <label className="check"><input type="checkbox" checked={f.marketing} onChange={(e) => setF({ ...f, marketing: e.target.checked })} /> <span>{t("agreeMarketing")}</span></label>
      {err && !Object.keys(fe).length && <ErrorBox error={err} />}
      <button className="btn btn-primary btn-lg btn-block" disabled={busy} data-testid="reg-submit">{busy ? t("loading") : t("createAccount")}</button>
      <p className="center muted">{t("haveAccount")} <Link to={"/login" + (query.get("next") ? `?next=${encodeURIComponent(query.get("next")!)}` : "")}>{t("login")}</Link></p>
    </form>
  </AuthShell>;
}

export function Login() {
  const { t, setMe } = useApp(); const { navigate, query } = useRouter();
  const [f, setF] = useState({ email: "", password: "" }); const [err, setErr] = useState<any>(null); const [busy, setBusy] = useState(false);
  const gErr = query.get("error"); const reset = query.get("reset");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { const me = await api("/api/auth/login", { body: f }); setMe(me); navigate(afterLogin(me, query.get("next"))); }
    catch (x) { setErr(x); } finally { setBusy(false); }
  };
  return <AuthShell title={t("welcomeBack")} subtitle={t("loginSub")}>
    {gErr && <Alert kind="warn">{t(GOOGLE_ERRORS[gErr] ?? "googleFailed")}</Alert>}
    {reset && <Alert kind="success">{t("passwordChanged")}</Alert>}
    <GoogleButton />
    <Divider />
    <form className="form" onSubmit={submit}>
      <Field label={t("email")}><input className="input" type="email" inputMode="email" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="login-email" /></Field>
      <Field label={<span className="row space">{t("password")}<Link to="/forgot-password" className="small">{t("forgotPassword")}</Link></span>}><PasswordInput value={f.password} onChange={(v) => setF({ ...f, password: v })} autoComplete="current-password" testId="login-password" /></Field>
      {err && <ErrorBox error={err} />}
      <button className="btn btn-primary btn-lg btn-block" disabled={busy} data-testid="login-submit">{busy ? t("loading") : t("login")}</button>
      <p className="center muted">{t("noAccount")} <Link to={"/register" + (query.get("next") ? `?next=${encodeURIComponent(query.get("next")!)}` : "")}>{t("register")}</Link></p>
    </form>
  </AuthShell>;
}

export function ForgotPassword() {
  const { t } = useApp();
  const [email, setEmail] = useState(""); const [sent, setSent] = useState<any>(null);
  const [err, setErr] = useState<any>(null); const [busy, setBusy] = useState(false);
  const send = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(null); try { setSent(await api("/api/auth/password/forgot", { body: { email } })); } catch (x) { setErr(x); } finally { setBusy(false); } };
  return <AuthShell title={t("resetPassword")} subtitle={t("forgotSub")}>
    {!sent ? <form className="form" onSubmit={send}>
      <Field label={t("email")}><input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="forgot-email" /></Field>
      {err && <ErrorBox error={err} />}
      <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? t("loading") : t("sendResetLink")}</button>
      <p className="center"><Link to="/login">← {t("backToLogin")}</Link></p>
    </form> : <div className="form sent-state">
      <div className="sent-icon" aria-hidden="true">✉</div>
      <p>{t("resetSentTo")} <b>{email}</b>. {t("resetCheckInbox")}</p>
      {sent.devLink && <Alert kind="warn">{t("devLinkNote")} <a href={sent.devLink} data-testid="dev-reset-link">{t("openResetLink")}</a></Alert>}
      <p className="center"><Link to="/login">← {t("backToLogin")}</Link></p>
    </div>}
  </AuthShell>;
}

export function ResetPassword() {
  const { t } = useApp(); const { navigate, query } = useRouter();
  const [password, setPw] = useState(""); const [confirm, setConfirm] = useState(""); const [err, setErr] = useState<any>(null); const [busy, setBusy] = useState(false); const fe = fieldErrors(err, t);
  const token = query.get("token") ?? "";
  const mismatch = confirm.length > 0 && confirm !== password;
  const reset = async (e: React.FormEvent) => { e.preventDefault(); if (password !== confirm) return; setBusy(true); setErr(null); try { await api("/api/auth/password/reset", { body: { token, password } }); navigate("/login?reset=1"); } catch (x) { setErr(x); } finally { setBusy(false); } };
  return <AuthShell title={t("chooseNewPassword")} subtitle={t("chooseNewPasswordSub")}>
    <form className="form" onSubmit={reset}>
      <Field label={t("newPassword")} error={fe.password}><PasswordInput value={password} onChange={setPw} autoComplete="new-password" testId="reset-password" meter /></Field>
      <Field label={t("confirmNewPassword")} error={mismatch ? t("passwordsDontMatch") : undefined}><PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" testId="reset-confirm" /></Field>
      {err && !fe.password && <ErrorBox error={err} />}
      <button className="btn btn-primary btn-lg btn-block" disabled={busy || !token || !password || password !== confirm} data-testid="reset-submit">{t("savePassword")}</button>
      {err?.code?.startsWith("LINK_") && <p className="center"><Link to="/forgot-password">{t("requestNewLink")}</Link></p>}
    </form>
  </AuthShell>;
}

export function VerifyEmail() {
  const { t, me, refresh } = useApp(); const { query } = useRouter();
  const [state, setState] = useState<"busy" | "ok" | any>("busy");
  useEffect(() => { api("/api/auth/email/verify", { body: { token: query.get("token") ?? "" } }).then(() => { setState("ok"); refresh(); }, (e) => setState(e)); }, []);
  return <AuthShell title={t("verifyEmailTitle")}>
    {state === "busy" ? <p className="muted">{t("loading")}</p>
      : state === "ok" ? <div className="sent-state"><div className="sent-icon ok" aria-hidden="true">✓</div><p>{t("emailVerified")}</p><Link className="btn btn-primary btn-lg btn-block" to={me ? "/app" : "/login"}>{t("continue")}</Link></div>
      : <><ErrorBox error={state} /><p className="center"><Link to={me ? "/app/profile" : "/login"}>{t("continue")}</Link></p></>}
  </AuthShell>;
}
