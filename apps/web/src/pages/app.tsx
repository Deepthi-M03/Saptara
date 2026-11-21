import React, { useEffect, useRef, useState } from "react";
import {
  api, useApi, useApp, useRouter, Link, match, Card, Alert, ErrorBox, Spinner, Empty, Field, Badge, statusKind, Tabs, Table, Modal,
  PayButton, PlacePicker, rupees, compressImage, fmtDate, fmtDateTime, fieldErrors, LangSwitch, Logo,
} from "../core.tsx";
import { ChartResult, RasiChart } from "./public.tsx";
import { SpeakButton, TimingsCard, useCurrentPlace, PoruthamButton, Astrologers, AstrologerDetail, Consultations, ConsultationView, AstrologerDesk, AstroConsultation } from "./astro.tsx";
import type { Lang } from "../i18n.ts";

const L = (o: any, lang: Lang) => (o ? o[lang] || o.en : "");
const useRef_ = () => useApi<any>("/api/jathagam/reference");

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ shell â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const NAV: [string, string, ("legacy" | "ai")?][] = [
  ["/app", "dOverview"], ["/app/profile", "dProfile"], ["/app/jathagam", "dJathagam"], ["/app/daily", "dDaily"], ["/app/matching", "dMatching"], ["/app/astrologers", "dAstrologers"],
  ["/app/matrimony", "dMatrimony"], ["/app/search", "dSearch"], ["/app/recommendations", "dRecs"], ["/app/shortlist", "dShortlist"], ["/app/interests", "dMessages"],
  ["/app/subscription", "dSubscription"], ["/app/payments", "dPayments"], ["/app/reports", "dReports"], ["/app/notifications", "dNotifications"],
  ["/app/privacy", "dPrivacy"], ["/app/settings", "dSettings"], ["/app/support", "dHelp"],
];
const ASTRO_NAV: [string, string][] = [["/app/astrologer", "astrologerDesk"], ["/app/profile", "dProfile"], ["/app/notifications", "dNotifications"], ["/app/settings", "dSettings"], ["/app/support", "dHelp"]];
const MATRIMONY_PAGES = new Set(["/app/matrimony", "/app/search", "/app/recommendations", "/app/shortlist", "/app/interests"]);
const isMatrimonyPath = (p: string) => [...MATRIMONY_PAGES].some((m) => p === m || p.startsWith(m + "/")) || p.startsWith("/app/profiles/");
function MatrimonyOff() {
  const { t } = useApp();
  return <Card className="matrimony-off"><div className="off-icon" aria-hidden="true">♥</div><h2>{t("matrimonyOffTitle")}</h2><p className="muted">{t("matrimonyOffBody")}</p>
    <div className="row gap-s center-row"><Link to="/app/jathagam" className="btn btn-primary">{t("dJathagam")}</Link><Link to="/app/support" className="btn btn-ghost">{t("dHelp")}</Link></div></Card>;
}
export function AppShell() {
  const { me, t, loading } = useApp(); const { path, navigate } = useRouter();
  const [menu, setMenu] = useState(false);
  const messagesReceived = useApi<any[]>(me?.matrimonyAccess && me?.matrimonyProfile ? "/api/matrimony/interests?box=received" : null, [path]);
  const messagesSent = useApi<any[]>(me?.matrimonyAccess && me?.matrimonyProfile ? "/api/matrimony/interests?box=sent" : null, [path]);
  const unreadMessages = [...(messagesReceived.data ?? []), ...(messagesSent.data ?? [])]
    .reduce((total, item) => total + (Number(item.interest?.unread) || 0), 0);
  useEffect(() => { if (!loading && !me) navigate(`/login?next=${encodeURIComponent(path)}`, true); }, [loading, me, path, navigate]);
  // An approved astrologer works only from the astrologer desk: no member pages, no search.
  const astroOnly = !!me && me.roles.includes("ASTROLOGER") && !me.roles.some((r) => ["ADMIN", "SUPPORT", "FINANCE", "MODERATOR"].includes(r));
  const astroPathOk = ASTRO_NAV.some(([to]) => path === to) || path.startsWith("/app/astrologer/");
  useEffect(() => { if (astroOnly && !astroPathOk) navigate("/app/astrologer", true); }, [astroOnly, astroPathOk, navigate]);
  if (!me) return <div className="container page"><Spinner /></div>;
  const routes: [string, React.FC<any>][] = [
    ["/app", Overview], ["/app/profile", MyAccount], ["/app/jathagam", MyJathagam], ["/app/daily", Daily], ["/app/daily/:date", DailyView],
    ["/app/matching", MatchingList], ["/app/matching/new", MatchingNew], ["/app/matching/:id", MatchingView], ["/app/matrimony", MatrimonyEdit],
    ["/app/search", Search], ["/app/profiles/:code", ProfileView], ["/app/recommendations", Recommendations], ["/app/shortlist", Shortlist],
    ["/app/interests", Interests], ["/app/interests/:id", Chat], ["/app/subscription", Subscription], ["/app/payments", Payments], ["/app/reports", Reports],
    ["/app/notifications", Notifications], ["/app/privacy", PrivacySettings], ["/app/settings", AccountSettings], ["/app/support", Support], ["/app/support/:id", Ticket],
    ["/app/astrologers", Astrologers], ["/app/astrologers/:id", AstrologerDetail], ["/app/consultations", Consultations], ["/app/consultations/:id", ConsultationView],
    ["/app/astrologer", AstrologerDesk], ["/app/astrologer/consultations/:id", AstroConsultation],
  ];
  let page: React.ReactNode = <Empty title="Not found" />;
  for (const [p, C] of routes) { const m = match(p, path); if (m) { page = <C {...m} key={path} />; break; } }
  if (!me.matrimonyAccess && isMatrimonyPath(path)) page = <MatrimonyOff />;
  const isStaff = me.roles.some((r) => ["ADMIN", "SUPPORT", "FINANCE", "MODERATOR"].includes(r));
  const isAstrologer = me.roles.includes("ASTROLOGER");
  if (astroOnly && !astroPathOk) page = <Spinner />;
  const nav = astroOnly ? ASTRO_NAV : NAV.filter(([to]) => me.matrimonyAccess || !MATRIMONY_PAGES.has(to));
  return <div className="dash">
    <aside className={`dash-nav${menu ? " open" : ""}`} aria-label="Dashboard">
      <div className="dash-nav-head"><Link to="/"><Logo dark /></Link><button className="icon-btn only-mobile" onClick={() => setMenu(false)} aria-label="Close menu">×</button></div>
      <nav>{nav.map(([to, k]) => <Link key={to} to={to} className="dash-link" onClick={() => setMenu(false)}>{t(k)}{to === "/app/notifications" && me.unreadNotifications > 0 && <span className="pill">{me.unreadNotifications}</span>}{to === "/app/interests" && unreadMessages > 0 && <span className="pill">{unreadMessages}</span>}</Link>)}</nav>
      <div className="dash-nav-foot">
        {astroOnly ? null : isAstrologer ? <Link to="/app/astrologer" className="dash-switch astro" data-testid="to-desk">♞ {t("astrologerDesk")} →</Link>
          : <Link to="/app/astrologer" className="dash-link small muted">♞ {t("becomeAstrologer")}</Link>}
        {isStaff && <Link to="/admin" className="dash-switch" data-testid="to-admin">⚙ {t("adminPanel")} →</Link>}
      </div>
    </aside>
    <div className="dash-main">
      <header className="dash-top"><button className="icon-btn only-mobile" onClick={() => setMenu(true)} aria-label="Menu">☰</button><span className="dash-hello">{me.avatarUrl ? <img className="avatar-sm" src={me.avatarUrl} alt="" referrerPolicy="no-referrer" /> : <span className="avatar-sm initials" aria-hidden="true">{me.fullName.trim()[0]?.toUpperCase()}</span>}{t("welcome")}, {me.fullName.split(" ")[0]}{astroOnly && <Badge kind="purple">♞ {t("astrologer")}</Badge>}</span><div className="row gap-s"><LangSwitch /><Link to="/app/notifications" className="icon-btn" >🔔{me.unreadNotifications > 0 && <span className="pill">{me.unreadNotifications}</span>}</Link><LogoutButton /></div></header>
      <main className="dash-content page-anim" key={path}>{page}</main>
    </div>
  </div>;
}
export function LogoutButton() { const { t, setMe } = useApp(); const { navigate } = useRouter(); return <button className="btn btn-ghost btn-sm" onClick={async () => { await api("/api/auth/logout", { body: {} }).catch(() => {}); setMe(null); navigate("/"); }}>{t("logout")}</button>; }
const H = ({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) => <div className="page-head"><h1>{children}</h1>{actions}</div>;

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ overview â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function Overview() {
  const { me, t, lang } = useApp(); const ref = useRef_();
  const { data: j } = useApi<any>("/api/jathagam/birth-details");
  const { data: daily } = useApi<any>("/api/jathagam/daily");
  const { data: inbox } = useApi<any[]>(me!.matrimonyProfile && me!.matrimonyAccess ? "/api/matrimony/interests?box=received" : null);
  const h = j?.horoscope;
  const todayBought = daily?.purchased?.some((p: any) => p.date === daily.today);
  return <>
    <H>{t("dOverview")}</H>
    {!me!.mobileVerifiedAt && me!.mobile && <Alert kind="warn">{t("verifyMobileNow")} — <Link to="/app/profile">{t("dProfile")}</Link></Alert>}
    <div className="grid-3">
      <Card title={t("dJathagam")}>{!j ? <Spinner /> : h && ref.data ? <><p className="big">{ref.data.nakshatras[h.nakshatra - 1][lang]}</p><p className="muted">{ref.data.rasis[h.rasi - 1][lang]} · {t("pada")} {h.pada}</p></> : <p>{t("needBirth")}</p>}<Link to="/app/jathagam" className="btn btn-outline btn-sm">{h ? t("view") : t("getStarted")}</Link></Card>
      <Card title={t("todayPrediction")}>{todayBought ? <Link to={`/app/daily/${daily.today}`} className="btn btn-primary btn-sm">{t("view")}</Link> : <><p className="muted">{t("dailyBody")}</p><Link to="/app/daily" className="btn btn-outline btn-sm">{t("buyFor")} {daily?.pricePaise ? rupees(daily.pricePaise) : "₹1"}</Link></>}</Card>
      <Card title={t("horoscopeMatching")}><p className="muted">{t("matchingBody")}</p><Link to="/app/matching/new" className="btn btn-outline btn-sm">{t("newMatch")}</Link></Card>
      <Card title={<>♞ {t("talkToAstrologer")}</>} className="astro-teaser"><p className="muted">{t("astroTeaser")}</p><div className="row gap-s wrap"><Link to="/app/astrologers" className="btn btn-outline btn-sm" data-testid="overview-astro">{t("viewAstrologers")}</Link><Link to="/app/consultations" className="link small">{t("myConsultations")}</Link></div></Card>
      {me!.matrimonyAccess && <><Card title={t("dSubscription")}>{me!.subscriptions.length ? me!.subscriptions.map((s) => <p key={s.id}><Badge kind="ok">{s.planCode === "AI_MATRIMONY" ? t("aiMatrimony") : t("legacySearch")}</Badge> <span className="muted">{t("expiresOn")} {fmtDate(s.expiresAt, lang)}</span></p>) : <p className="muted">{t("noActivePlan")}</p>}<Link to="/app/subscription" className="btn btn-outline btn-sm">{t("dSubscription")}</Link></Card>
      <Card title={t("dMatrimony")}>{me!.matrimonyProfile ? <p><Badge kind={statusKind(me!.matrimonyProfile.status)}>{t(me!.matrimonyProfile.status)}</Badge> <span className="muted">{me!.matrimonyProfile.publicCode}</span></p> : <p className="muted">{t("createProfile")}</p>}<Link to="/app/matrimony" className="btn btn-outline btn-sm">{me!.matrimonyProfile ? t("edit") : t("getStarted")}</Link></Card>
      <Card title={t("dInterests")}><p className="big">{inbox?.filter((i) => i.interest.status === "PENDING").length ?? 0}</p><p className="muted">{t("received")} · {t("PENDING")}</p><Link to="/app/interests" className="btn btn-outline btn-sm">{t("view")}</Link></Card></>}
    </div>
  </>;
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ account â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function MyAccount() {
  const { me, t, setMe } = useApp();
  const [f, setF] = useState({ fullName: me!.fullName, email: me!.email ?? "", mobile: me!.mobile ?? "" });
  const [msg, setMsg] = useState<any>(null); const [err, setErr] = useState<any>(null); const [sent, setSent] = useState<any>(null);
  const fe = fieldErrors(err, t);
  const save = async (e: React.FormEvent) => { e.preventDefault(); setErr(null); try { setMe(await api("/api/account", { method: "PATCH", body: { fullName: f.fullName, email: f.email || undefined, mobile: f.mobile || undefined } })); setMsg(t("saved")); } catch (x) { setErr(x); } };
  const sendVerify = async () => { setErr(null); try { setSent(await api("/api/account/verify-email/send", { body: {} })); } catch (x) { setErr(x); } };
  return <><H>{t("dProfile")}</H>
    <Card><form className="form" onSubmit={save}>
      <AccountPhoto />
      <Field label={t("fullName")} error={fe.fullName}><input className="input" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
      <Field label={t("email")} error={fe.email} hint={me!.email ? (me!.emailVerifiedAt ? "✓ " + t("verified") : t("notVerified")) : undefined}><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
      {me!.email && !me!.emailVerifiedAt && <button type="button" className="btn btn-ghost btn-sm" onClick={sendVerify}>{t("sendVerifyEmail")}</button>}
      {sent && <Alert kind="success">{t("verifyEmailSent")} {sent.devLink && <a href={sent.devLink}>{t("openResetLink")}</a>}</Alert>}
      <Field label={<>{t("mobile")} <span className="muted">({t("optional")})</span></>} error={fe.mobile} hint={t("mobileOptionalHint")}><input className="input" type="tel" value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} /></Field>
      <Field label={t("preferredLanguage")}><LangSwitch /></Field>
      {err && !Object.keys(fe).length && <ErrorBox error={err} />}{msg && <Alert kind="success">{msg}</Alert>}
      <button className="btn btn-primary">{t("save")}</button>
    </form></Card></>;
}

/** Optional account picture (only you and Saptara staff see it). */
function AccountPhoto() {
  const { me, t, refresh } = useApp(); const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<any>(null);
  const upload = async (file: File) => { setBusy(true); setErr(null); try { await api("/api/me/photo", { raw: await compressImage(file, 1200) }); await refresh(); } catch (x) { setErr(x); } finally { setBusy(false); if (input.current) input.current.value = ""; } };
  const remove = async () => { setBusy(true); try { await api("/api/me/photo", { method: "DELETE" }); await refresh(); } finally { setBusy(false); } };
  return <div className="account-photo">
    {me!.avatarUrl ? <img className="avatar-lg" src={me!.avatarUrl} alt="" referrerPolicy="no-referrer" /> : <span className="avatar-lg initials" aria-hidden="true">{me!.fullName.trim()[0]?.toUpperCase()}</span>}
    <div>
      <p className="small muted">{t("accountPhotoHint")}</p>
      <div className="row gap-s wrap">
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} data-testid="account-photo-input" />
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => input.current?.click()}>📷 {busy ? t("loading") : me!.hasPhoto ? t("changePhoto") : t("addPhoto")}</button>
        {me!.hasPhoto && <button type="button" className="link small danger" disabled={busy} onClick={remove}>{t("removePhoto")}</button>}
        {(me as any).googleLinked && <Badge kind="ok">✓ {t("googleConnected")}</Badge>}
      </div>
      {err && <ErrorBox error={err} />}
    </div>
  </div>;
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ jathagam â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function MyJathagam() {
  const { t, lang, refresh } = useApp();
  const ref = useRef_();

  const { data, loading, error, reload } = useApi<any>(
    "/api/jathagam/birth-details"
  );

  const [f, setF] = useState<any>(null);
  const [err, setErr] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(false);

  useEffect(() => {
    if (data) {
      const b = data.birthDetails;

      setF(
        b
          ? {
              ...b,
              place: {
                name: b.placeName,
                latitude: b.latitude,
                longitude: b.longitude,
                timezone: b.timezone,
                state: b.state,
                district: b.district,
                country: b.country,
              },
            }
          : {
              gender: "",
              dateOfBirth: "",
              birthTime: "",
              birthTimeKnown: true,
              place: null,
            }
      );

      setConsent(data.consent);
    }
  }, [data]);

  const fe = fieldErrors(err, t);

  if (loading || !f) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);

    try {
      const p = f.place ?? {};

      await api("/api/jathagam/birth-details", {
        method: "PUT",
        body: {
          gender: f.gender,
          dateOfBirth: f.dateOfBirth,
          birthTime: f.birthTime || "12:00",
          birthTimeKnown: f.birthTimeKnown,
          placeName: p.name,
          country: p.country ?? "IN",
          state: p.state || "-",
          district: p.district || "-",
          latitude: p.latitude,
          longitude: p.longitude,
          timezone: p.timezone ?? "Asia/Kolkata",
          consent,
        },
      });

      await reload();
      await refresh();
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <H>{t("dJathagam")}</H>

      <div className="grid-2">
        <Card title={t("birthDetails")}>
          <form className="form" onSubmit={save}>
            <Field label={t("gender")} error={fe.gender}>
              <select
                className="input"
                required
                value={f.gender}
                onChange={(e) =>
                  setF({ ...f, gender: e.target.value })
                }
              >
                <option value="">—</option>
                <option value="FEMALE">{t("female")}</option>
                <option value="MALE">{t("male")}</option>
                <option value="OTHER">{t("other")}</option>
              </select>
            </Field>

            <div className="grid-2">
              <Field label={t("dateOfBirth")} error={fe.dateOfBirth}>
                <input
                  className="input"
                  type="date"
                  required
                  value={f.dateOfBirth}
                  onChange={(e) =>
                    setF({ ...f, dateOfBirth: e.target.value })
                  }
                />
              </Field>

              <Field label={t("birthTime")} error={fe.birthTime}>
                <input
                  className="input"
                  type="time"
                  required={f.birthTimeKnown}
                  disabled={!f.birthTimeKnown}
                  value={f.birthTime}
                  onChange={(e) =>
                    setF({ ...f, birthTime: e.target.value })
                  }
                />
              </Field>
            </div>

            <label className="check">
              <input
                type="checkbox"
                checked={!f.birthTimeKnown}
                onChange={(e) =>
                  setF({
                    ...f,
                    birthTimeKnown: !e.target.checked,
                  })
                }
              />
              {t("birthTimeUnknown")}
            </label>

            <PlacePicker
              value={f.place}
              onChange={(p) => setF({ ...f, place: p })}
              error={fe.latitude || fe.placeName}
            />

            {!data.consent && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                {t("consentAstro")}
              </label>
            )}

            {err && !Object.keys(fe).length && (
              <ErrorBox error={err} />
            )}

            <button
              className="btn btn-primary"
              disabled={busy}
            >
              {busy ? t("loading") : t("computeChart")}
            </button>
          </form>
        </Card>

        {data.horoscope && ref.data ? (
          <ChartResult
            chart={data.horoscope.chart}
            reference={ref.data}
            lang={lang}
          />
        ) : (
          <Card>
            <Empty title={t("needBirth")} />
          </Card>
        )}
      </div>
    </>
  );
}


function PredictionCard({ p, lang }: { p: any; lang: Lang }) {
  const { t } = useApp(); const x = p.content[lang] ?? p.content.en;
  const level: string | undefined = p.inputs?.level;
  const spoken = [x.headline, x.theme, x.general, x.tara, ...(["career", "finance", "family", "health"] as const).map((k) => `${t(k)}: ${x[k]}`), x.month].filter(Boolean).join(". ");
  return <Card title={<>{fmtDate(p.date + "T12:00:00Z", lang)} — {x.headline}</>} className="prediction" actions={<SpeakButton text={spoken} />}>
    {level && <span className={`day-level ${level.toLowerCase()}`} data-testid="day-level">{t("level_" + level)}</span>}
    {x.theme && <p className="muted">{x.theme}</p>}
    <p className="lead">{x.general}</p>
    {x.tara && <p className="tara-line">✦ {x.tara}</p>}
    <dl className="pred-grid">{(["career", "finance", "family", "health"] as const).map((k) => <div key={k}><dt>{t(k)}</dt><dd>{x[k]}</dd></div>)}
      <div><dt>{t("luckyColour")}</dt><dd>{x.luckyColour}</dd></div><div><dt>{t("luckyNumber")}</dt><dd>{x.luckyNumber}</dd></div></dl>
    {x.month && <p className="month-line">☀ {x.month}</p>}
    <p className="muted small">{x.disclosure}</p>
  </Card>;
}
function Daily() {
  const { t, lang, me } = useApp(); const { navigate } = useRouter();
  const { data, loading, error, reload } = useApi<any>("/api/jathagam/daily");
  const { data: fr } = useApi<any>("/api/billing/free");
  if (loading) return <Spinner />; if (error) return <ErrorBox error={error} onRetry={reload} />;
  const has = (d: string) => data.purchased.some((p: any) => p.date === d);
  return <><H>{t("dDaily")}</H>
    {!me!.hasBirthDetails ? <Alert kind="warn">{t("needBirth")} <Link to="/app/jathagam">{t("dJathagam")}</Link></Alert> :
      <div className="grid-2">{[[data.today, t("todayPrediction"), "dailyCatchToday"], [data.tomorrow, t("tomorrowPrediction"), "dailyCatchTomorrow"]].map(([d, label, catchKey]) => <Card key={d} title={label} className="daily-card">
        <p className="muted">{fmtDate(d + "T12:00:00Z", lang)}</p>
        {has(d) ? <Link to={`/app/daily/${d}`} className="btn btn-primary">{t("view")}</Link>
          : <PayButton product="DAILY_PREDICTION" extra={{ date: d }} label={fr?.free?.DAILY_PREDICTION ? `✦ ${t("getFree")}` : `${t("buyFor")} ${rupees(data.pricePaise)}`} onPaid={() => navigate(`/app/daily/${d}`)} />}
        <p className="daily-catch">✦ {t(catchKey!)}</p>
      </Card>)}</div>}
    {me!.hasBirthDetails && <Link to="/app/notifications" className="daily-alert"><span aria-hidden="true">🔔</span><span><b>{t("dailyAlertTitle")}</b><small>{t("dailyAlertBody")}</small></span><i aria-hidden="true">→</i></Link>}
    <Card title={t("previousPredictions")}>
      <Table cols={[["date", t("date")], ["headline", "—"], ["status", t("status")], ["a", ""]]} rows={data.purchased.map((p: any) => ({ date: fmtDate(p.date + "T12:00:00Z", lang), headline: p.headline, status: <Badge kind="ok">{t("paid")} · {fmtDateTime(p.createdAt)}</Badge>, a: <Link to={`/app/daily/${p.date}`}>{t("view")}</Link> }))} />
    </Card></>;
}
function DailyView({ date }: { date: string }) {
  const { lang, t } = useApp(); const ref = useRef_();
  const { data, loading, error } = useApi<any>(`/api/jathagam/daily/${date}`);
  // Good/bad times for where the member is now (browser location); falls back to the birth place.
  const here = useCurrentPlace();
  const local = useApi<any>(here.query && data ? `/api/jathagam/daily/${date}${here.query}` : null, [!!data]);
  const tm = local.data?.timings ?? data?.timings;
  return <><H actions={<Link to="/app/daily" className="btn btn-ghost">{t("back")}</Link>}>{t("dDaily")}</H>{loading ? <Spinner /> : error ? <ErrorBox error={error} /> : <><PredictionCard p={data} lang={lang} />{tm && <TimingsCard tm={tm} refData={ref.data} here={here} />}
    <Link to="/app/astrologers" className="daily-alert"><span aria-hidden="true">♞</span><span><b>{t("askAnAstrologer")}</b><small>{t("askAnAstrologerBody")}</small></span><i aria-hidden="true">→</i></Link></>}</>;
}

// matching
function MatchingList() {
  const { t, lang } = useApp(); const ref = useRef_();
  const { data, loading, error, reload } = useApi<any[]>("/api/jathagam/matches");
  return <><H actions={<Link to="/app/matching/new" className="btn btn-primary">{t("newMatch")}</Link>}>{t("dMatching")}</H>
    {loading || !ref.data ? <Spinner /> : error ? <ErrorBox error={error} onRetry={reload} /> : data!.length === 0 ? <Empty><Link to="/app/matching/new" className="btn btn-primary">{t("newMatch")}</Link></Empty> :
      <div className="match-list">{data!.map((m) => <Link key={m.id} to={`/app/matching/${m.id}`} className="match-card">
        <div className="mc-score">{m.status === "PAID" ? <div className="score-ring mini" style={{ "--p": Number(m.score) / m.maxScore } as React.CSSProperties}><span>{Number(m.score)}</span></div> : <span className="mc-lock">🔒</span>}</div>
        <div className="mc-body">
          <p className="mc-names"><b>{m.brideName}</b> <span className="couple-sep">♡</span> <b>{m.groomName}</b></p>
          <p className="muted small">{ref.data.nakshatras[m.brideStar - 1]?.[lang]} · {ref.data.nakshatras[m.groomStar - 1]?.[lang]} · {m.tradition === "TAMIL" ? t("tamil") : t("kerala")} · {fmtDate(m.createdAt, lang)}</p>
        </div>
        <div className="mc-status">{m.verdict ? <Badge kind={VERDICT_KIND[m.verdict]}>{m.verdict === "GOOD" ? "✓" : m.verdict === "ACCEPTABLE" ? "~" : "✗"} {m.mandatoryFailed?.length ? `${m.mandatoryFailed.map((c: string) => ref.data.poruthams[c][lang]).join(", ")} ✗` : `${Number(m.score)}/10`}</Badge> : <Badge kind="warn">{t("awaitingPayment")}</Badge>}<span className="mc-arrow">→</span></div>
      </Link>)}</div>}
  </>;
}
function PersonForm({ role, v, set, ref_, errors }: { role: "bride" | "groom"; v: any; set: (v: any) => void; ref_: any; errors: Record<string, string> }) {
  const { t, lang } = useApp(); const e = (k: string) => errors[`${role}.${k}`];
  return <Card title={t(role)}>
    <Field label={t("name")} error={e("name")}><input className="input" required value={v.name} onChange={(x) => set({ ...v, name: x.target.value })} /></Field>
    <div className="grid-2"><Field label={t("dateOfBirth")} error={e("dateOfBirth")}><input className="input" type="date" required value={v.dateOfBirth} onChange={(x) => set({ ...v, dateOfBirth: x.target.value })} /></Field>
      <Field label={t("birthTime")} error={e("birthTime")}><input className="input" type="time" required value={v.birthTime} onChange={(x) => set({ ...v, birthTime: x.target.value })} /></Field></div>
    <PlacePicker value={v.place} onChange={(p) => set({ ...v, place: p })} error={e("birthPlace.latitude") || e("birthPlace.name") || e("birthPlace.timezone")} />
    <div className="grid-3">
      <Field label={t("rasi")} error={e("rasi")} hint={t("starOptional")}><select className="input" value={v.rasi} onChange={(x) => set({ ...v, rasi: x.target.value })}><option value="">—</option>{ref_?.rasis.map((r: any, i: number) => <option key={i} value={i + 1}>{r[lang]}</option>)}</select></Field>
      <Field label={t("nakshatra")} error={e("nakshatra")}><select className="input" value={v.nakshatra} onChange={(x) => set({ ...v, nakshatra: x.target.value })}><option value="">—</option>{ref_?.nakshatras.map((r: any, i: number) => <option key={i} value={i + 1}>{r[lang]}</option>)}</select></Field>
      <Field label={t("pada")} error={e("pada")}><select className="input" value={v.pada} onChange={(x) => set({ ...v, pada: x.target.value })}><option value="">—</option>{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select></Field>
    </div>
  </Card>;
}
function MatchingNew() {
  const { t } = useApp(); const { navigate } = useRouter(); const ref = useRef_();
  const blank = { name: "", dateOfBirth: "", birthTime: "", place: null, rasi: "", nakshatra: "", pada: "" };
  const [tradition, setTradition] = useState("TAMIL"); const [bride, setBride] = useState<any>(blank); const [groom, setGroom] = useState<any>(blank);
  const [err, setErr] = useState<any>(null); const [busy, setBusy] = useState(false); const [created, setCreated] = useState<any>(null);
  const fe = err?.details && typeof err.details === "object" ? Object.fromEntries(Object.entries(err.details).map(([k, v]) => [k, String(v)])) : {};
  const body = (p: any) => ({ name: p.name, dateOfBirth: p.dateOfBirth, birthTime: p.birthTime, birthPlace: p.place ? { name: p.place.name, latitude: p.place.latitude, longitude: p.place.longitude, timezone: p.place.timezone } : {}, ...(p.rasi ? { rasi: +p.rasi } : {}), ...(p.nakshatra ? { nakshatra: +p.nakshatra } : {}), ...(p.pada ? { pada: +p.pada } : {}) });
  const go = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(null); try { setCreated(await api("/api/jathagam/matches", { body: { tradition, bride: body(bride), groom: body(groom) } })); } catch (x) { setErr(x); } finally { setBusy(false); } };
  if (created) return <><H>{t("matchReady")}</H><Card>
    <p>{t("matchReadyBody")}</p>
    <p><b>{created.preview.bride.name}</b> ({ref.data?.nakshatras[created.preview.bride.nakshatra - 1]?.en}) &nbsp;♡&nbsp; <b>{created.preview.groom.name}</b> ({ref.data?.nakshatras[created.preview.groom.nakshatra - 1]?.en})</p>
    {created.warnings?.length > 0 && <Alert kind="warn"><b>{t("warnings")}:</b><ul>{created.warnings.map((w: string) => <li key={w}>{w}</li>)}</ul></Alert>}
    <div className="row gap"><PayButton product="MATCH_ANALYSIS" extra={{ analysisId: created.id }} label={`${t("continueToPayment")} · ${rupees(created.pricePaise)}`} onPaid={() => navigate(`/app/matching/${created.id}`)} /><Link to={`/app/matching/${created.id}`} className="btn btn-ghost">{t("view")}</Link></div>
    <p className="muted small">{t("disclaimerShort")}</p></Card></>;
  return <><H>{t("newMatch")}</H>
    <form onSubmit={go} className="form">
      <Card><Field label={t("tradition")}><select className="input" value={tradition} onChange={(e) => setTradition(e.target.value)}><option value="TAMIL">{t("tamil")}</option><option value="KERALA">{t("kerala")}</option></select></Field></Card>
      <div className="grid-2"><PersonForm role="bride" v={bride} set={setBride} ref_={ref.data} errors={fe} /><PersonForm role="groom" v={groom} set={setGroom} ref_={ref.data} errors={fe} /></div>
      {err && <Alert kind="error">{err.code === "INVALID_BIRTH_DETAILS" ? t("notCharged") : err.message}</Alert>}
      <button className="btn btn-primary btn-lg" disabled={busy}>{busy ? t("loading") : t("checkMatch")}</button>
    </form></>;
}
function MatchingView({ id }: { id: string }) {
  const { t, lang } = useApp(); const ref = useRef_();
  const { data: a, loading, error, reload } = useApi<any>(`/api/jathagam/matches/${id}`);
  if (loading || !ref.data) return <Spinner />; if (error) return <ErrorBox error={error} onRetry={reload} />;
  const nk = (n: number) => ref.data.nakshatras[n - 1]?.[lang], rs = (n: number) => ref.data.rasis[n - 1]?.[lang];
  const head = <div className="couple"><div><span className="muted">{t("bride")}</span><b>{a.bride.name}</b><span>{nk(a.bride.nakshatra)} · {rs(a.bride.rasi)}</span></div><span className="couple-sep">♡</span><div><span className="muted">{t("groom")}</span><b>{a.groom.name}</b><span>{nk(a.groom.nakshatra)} · {rs(a.groom.rasi)}</span></div></div>;
  if (a.status !== "PAID") return <><H actions={<Link to="/app/matching" className="btn btn-ghost">{t("back")}</Link>}>{t("horoscopeMatching")}</H><Card>{head}<p>{t("matchReadyBody")}</p>
    <PayButton product="MATCH_ANALYSIS" extra={{ analysisId: a.id }} label={`${t("continueToPayment")} · ${rupees(a.pricePaise)}`} onPaid={() => reload()} /></Card></>;
  const r = a.result;
  return <><H actions={<div className="row gap-s"><a className="btn btn-outline" href={`/api/jathagam/matches/${id}/report?lang=${lang}&format=pdf`} data-testid="pdf-link">{t("downloadPdf")}</a><a className="btn btn-ghost" href={`/api/jathagam/matches/${id}/report?lang=${lang}`} target="_blank" rel="noopener">{t("viewReport")}</a></div>}>{t("horoscopeMatching")}</H>
    <Card>{head}
      <div className="score-row"><div className="score-ring" data-testid="match-score" style={{ "--p": r.score / r.maxScore } as React.CSSProperties}><span>{r.score}</span><small>/ {r.maxScore}</small></div>
        <div><p>{r.matchedCount}/10 · {r.tradition === "TAMIL" ? t("tamil") : t("kerala")}</p>{r.mandatoryFailed.length > 0 ? <Alert kind="error">{t("essential")}: {r.mandatoryFailed.map((c: string) => ref.data.poruthams[c][lang]).join(", ")} ✗</Alert> : <Alert kind="success">{t("essential")}: {ref.data.poruthams.RAJJU[lang]} · {ref.data.poruthams.VEDHA[lang]} ✓</Alert>}</div></div>
      <h3>{t("summary")}</h3><p>{a.explanation?.[lang] ?? a.explanation?.en}</p>
      {a.verdict && <div className={`verdict verdict-${a.verdict.level} slim`}><div><span className="muted small">{t("verdict")}</span><h3>{a.verdict.title[lang]}</h3><p>{a.verdict.text[lang]}</p></div></div>}
      {a.charts && <div className="chart-pair">
        {a.charts.bride && <div><RasiChart chart={a.charts.bride} reference={ref.data} lang={lang} title={a.bride.name} /><p className="center small muted">{t("bride")}</p></div>}
        <div className="chart-link" aria-hidden="true">♡</div>
        {a.charts.groom && <div><RasiChart chart={a.charts.groom} reference={ref.data} lang={lang} title={a.groom.name} /><p className="center small muted">{t("groom")}</p></div>}
      </div>}
    </Card>
    <Card title={t("porutham")}><Table cols={[["p", t("porutham")], ["g", t("result")], ["d", "—"]]} rows={r.poruthams.map((p: any) => ({ p: <>{ref.data.poruthams[p.code][lang]}{p.mandatory && " ★"}</>, g: <Badge kind={statusKind(p.grade)}>{ref.data.grades[p.grade][lang]}</Badge>, d: <span className="muted">{a.reasons?.[lang]?.[p.code] ?? p.reason}</span> }))} /></Card>
    <div className="grid-2"><Card title={t("positives")}><ul className="ticks">{r.positives.map((c: string) => <li key={c}>{ref.data.poruthams[c][lang]}</li>)}</ul></Card>
      <Card title={t("considerations")}><ul className="crosses">{r.considerations.map((c: string) => <li key={c}>{ref.data.poruthams[c][lang]}</li>)}</ul></Card></div>
    <Card title={t("notes")}><ul>{(a.notes?.[lang] ?? r.notes).map((n: string) => <li key={n} className="muted">{n}</li>)}</ul><p className="muted small">{a.disclaimer?.[lang]}</p></Card></>;
}
function Reports() {
  const { t, lang } = useApp();
  const { data: reps } = useApi<any[]>("/api/jathagam/reports");
  const { data: ms } = useApi<any[]>("/api/jathagam/matches");
  const paid = ms?.filter((m) => m.status === "PAID") ?? [];
  return <><H>{t("dReports")}</H><Card><Table cols={[["d", t("date")], ["c", "—"], ["a", ""]]} rows={paid.map((m) => ({ d: fmtDate(m.paidAt, lang), c: `${m.brideName} ♡ ${m.groomName}`, a: <div className="row gap-s">{(["en", "ta", "ml"] as const).map((l) => <a key={l} className="btn btn-ghost btn-sm" href={`/api/jathagam/matches/${m.id}/report?lang=${l}&format=pdf`}>PDF {l.toUpperCase()}</a>)}</div> }))} /></Card>
    {reps && reps.length > 0 && <p className="muted small">{reps.length} PDF files generated.</p>}</>;
}

const VERDICT_KIND: Record<string, "ok" | "warn" | "bad"> = { GOOD: "ok", ACCEPTABLE: "warn", WEAK: "bad", NOT_RECOMMENDED: "bad" };
/** Verdict + both rasi charts + all ten poruthams, used on profile pages and matching results. */
function CompatBlock({ result, verdict, reasons, notes, charts, names, refData }: { result: any; verdict: any; reasons: any; notes?: any; charts?: { a: any; b: any }; names: [string, string]; refData: any }) {
  const { t, lang } = useApp();
  return <div className="compat">
    <div className={`verdict verdict-${verdict.level}`} data-testid="verdict">
      <div className="score-ring" style={{ "--p": result.score / result.maxScore } as React.CSSProperties}><span>{result.score}</span><small>/ {result.maxScore}</small></div>
      <div><span className="muted small">{t("verdict")}</span><h3>{verdict.title[lang]}</h3><p>{verdict.text[lang]}</p></div>
    </div>
    {charts && <div className="chart-pair">
      {charts.a && <div><RasiChart chart={charts.a} reference={refData} lang={lang} title={names[0]} /><p className="center small muted">{refData.nakshatras[charts.a.moon.nakshatra - 1][lang]} · {refData.rasis[charts.a.moon.rasi - 1][lang]}</p></div>}
      <div className="chart-link" aria-hidden="true">♡</div>
      {charts.b && <div><RasiChart chart={charts.b} reference={refData} lang={lang} title={names[1]} /><p className="center small muted">{refData.nakshatras[charts.b.moon.nakshatra - 1][lang]} · {refData.rasis[charts.b.moon.rasi - 1][lang]}</p></div>}
    </div>}
    <Table cols={[["p", t("porutham")], ["g", t("result")], ["d", "—"]]} rows={result.poruthams.map((p: any) => ({ p: <>{refData.poruthams[p.code][lang]}{p.mandatory && " ★"}</>, g: <Badge kind={statusKind(p.grade)}>{refData.grades[p.grade][lang]}</Badge>, d: <span className="muted">{reasons?.[lang]?.[p.code] ?? p.reason}</span> }))} />
    {notes?.[lang] && <ul className="small muted">{notes[lang].map((n: string) => <li key={n}>{n}</li>)}</ul>}
    <p className="muted small">★ {t("essential")} · {t("disclaimerShort")}</p>
  </div>;
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ matrimony â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const MARITAL = ["NEVER_MARRIED", "DIVORCED", "WIDOWED", "AWAITING_DIVORCE", "ANNULLED"];
const VIS = [["EVERYONE_SIGNED_IN", "visEveryone"], ["SUBSCRIBERS", "visSubscribers"], ["ACCEPTED_INTERESTS", "visAccepted"], ["ONLY_ME", "visHidden"]];
const csv = (a?: string[]) => (a ?? []).join(", "); const arr = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
/** Multi-select as tappable chips. */
function ChipMulti({ options, value, onChange, testId }: { options: string[]; value: string[]; onChange: (v: string[]) => void; testId?: string }) {
  const [q, setQ] = useState(""); const { t } = useApp();
  const shown = options.filter((o) => o.toLowerCase().includes(q.toLowerCase()));
  return <div className="chip-multi" data-testid={testId}>
    {options.length > 12 && <input className="input chip-search" placeholder={t("searchList")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("searchList")} />}
    <div className="chips-wrap">{shown.map((o) => { const on = value.includes(o); return <button type="button" key={o} className={`chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}>{on ? "✓ " : ""}{o}</button>; })}</div>
    {value.length > 0 && <p className="muted small">{value.length} {t("selected")} · <button type="button" className="link small" onClick={() => onChange([])}>{t("clear")}</button></p>}
  </div>;
}
const RELIGION_LABEL: Record<string, Record<Lang, string>> = {
  Hindu: { en: "Hindu", ta: "à®‡à®¨à¯à®¤à¯", ml: "à´¹à´¿à´¨àµà´¦àµ" }, Christian: { en: "Christian", ta: "à®•à®¿à®±à®¿à®¸à¯à®¤à®µà®°à¯", ml: "à´•àµà´°à´¿à´¸àµà´¤àµà´¯àµ»" }, Muslim: { en: "Muslim", ta: "à®®à¯à®¸à¯à®²à®¿à®®à¯", ml: "à´®àµà´¸àµà´²à´¿à´‚" },
  Jain: { en: "Jain", ta: "à®œà¯ˆà®©à®°à¯", ml: "à´œàµˆà´¨" }, Sikh: { en: "Sikh", ta: "à®šà¯€à®•à¯à®•à®¿à®¯à®°à¯", ml: "à´¸à´¿à´–àµ" }, Buddhist: { en: "Buddhist", ta: "à®ªà¯Œà®¤à¯à®¤à®°à¯", ml: "à´¬àµà´¦àµà´§à´®à´¤à´‚" },
  "No religion": { en: "No religion", ta: "à®®à®¤à®®à¯ à®‡à®²à¯à®²à¯ˆ", ml: "à´®à´¤à´®à´¿à´²àµà´²" }, Other: { en: "Other", ta: "à®ªà®¿à®±", ml: "à´®à´±àµà´±àµà´³àµà´³à´µ" },
};
type Tree = Record<string, Record<string, Record<string, string[]>>>;
const communityList = (tree: Tree | undefined, tongue: string, religion?: string) => Object.keys(tree?.[tongue]?.[religion ?? ""] ?? {});
const allCommunities = (tree: Tree | undefined, tongues: string[], religion?: string) =>
  [...new Set(tongues.flatMap((tg) => Object.entries(tree?.[tg] ?? {}).filter(([r]) => !religion || r === religion).flatMap(([, c]) => Object.keys(c))))].filter((c) => c !== "Other");

function MatrimonyEdit() {
  const { t, refresh, lang } = useApp();
  const { data, loading, error, reload } = useApi<any>("/api/matrimony/profile");
  const { data: lists } = useApi<any>("/api/matrimony/communities");
  const [otherCommunity, setOtherCommunity] = useState(""); const [otherSub, setOtherSub] = useState("");
  const [f, setF] = useState<any>(null); const [pref, setPref] = useState<any>(null); const [err, setErr] = useState<any>(null); const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const [sensConsent, setSensConsent] = useState(false); const [deleting, setDeleting] = useState(false); const [pauseBusy, setPauseBusy] = useState(false); const [visConsent, setVisConsent] = useState(false);
  const [pending, setPending] = useState<File[]>([]); // photos chosen before the profile exists; uploaded right after the first save
const p = data?.profile;
  useEffect(() => { if (!data) return; const p = data.profile;
    setF(p ? { ...p, lifestyle: p.lifestyle ?? {} } : { displayName: "", createdBy: "SELF", gender: "", dateOfBirth: "", heightCm: "", maritalStatus: "NEVER_MARRIED", motherTongue: "Tamil", country: "IN", state: "Tamil Nadu", district: "", currentCity: "", qualification: "", occupation: "", profileVisibility: "EVERYONE_SIGNED_IN", photoVisibility: "SUBSCRIBERS", showSensitive: false, lifestyle: {} });
    const pr = data.preferences; setPref(pr ? { ...pr, qualifications: csv(pr.qualifications), occupations: csv(pr.occupations), states: csv(pr.states), districts: csv(pr.districts), motherTongues: pr.motherTongues ?? [], casteNoBar: pr.casteNoBar !== false, communities: pr.communities ?? [] } : { ageMin: 21, ageMax: 35, heightMinCm: "", heightMaxCm: "", qualifications: "", occupations: "", states: "", districts: "", motherTongues: [], maritalStatuses: [], casteNoBar: true, communities: [] }); }, [data]);
  // A saved community / sub-caste that is not in the list is shown as "Other" with the typed value.
  useEffect(() => {
    if (!f || !lists) return;
    const known = communityList(lists.communities, f.motherTongue, f.religion);
    if (f.community && f.community !== "Other" && !known.includes(f.community)) { setOtherCommunity(f.community); setF((x: any) => ({ ...x, community: "Other" })); }
    const subs = lists.communities?.[f.motherTongue]?.[f.religion]?.[f.community] ?? [];
    if (f.subCaste && subs.length && !subs.includes(f.subCaste) && f.subCaste !== "Other") { setOtherSub(f.subCaste); setF((x: any) => ({ ...x, subCaste: "Other" })); }
  }, [lists, data]);
  if (loading || !f) return <Spinner />; if (error) return <ErrorBox error={error} onRetry={reload} />;
  const fe = fieldErrors(err, t); const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const num = (v: any) => (v === "" || v === null || v === undefined ? undefined : Number(v));
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null); setMsg("");
    const keys = ["displayName", "createdBy", "gender", "dateOfBirth", "maritalStatus", "religion", "community", "subCaste", "motherTongue", "country", "state", "district", "currentCity", "qualification", "institution", "fieldOfStudy", "occupation", "employer", "fatherOccupation", "motherOccupation", "siblings", "familyBackground", "aboutMe", "profileVisibility", "photoVisibility", "showSensitive", "lifestyle"];
    const body: any = Object.fromEntries(keys.map((k) => [k, f[k] === "" ? undefined : f[k]]));
    body.heightCm = num(f.heightCm); body.annualIncomeLakh = num(f.annualIncomeLakh); body.sensitiveConsent = sensConsent;
    if (f.community === "Other" && otherCommunity.trim()) body.community = otherCommunity.trim();
    if (f.subCaste === "Other" && otherSub.trim()) body.subCaste = otherSub.trim();
    body.preferences = { ageMin: num(pref.ageMin), ageMax: num(pref.ageMax), heightMinCm: num(pref.heightMinCm), heightMaxCm: num(pref.heightMaxCm), qualifications: arr(pref.qualifications), occupations: arr(pref.occupations), states: arr(pref.states), districts: arr(pref.districts), motherTongues: pref.motherTongues ?? [], maritalStatuses: pref.maritalStatuses ?? [], casteNoBar: pref.casteNoBar !== false, communities: pref.casteNoBar !== false ? [] : pref.communities ?? [] };
    try {
      await api("/api/matrimony/profile", { method: "PUT", body });
      for (const file of pending) await api("/api/matrimony/photos", { raw: await compressImage(file) });
      setPending([]); await reload(); await refresh(); setMsg(t("saved"));
    } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  const submitReview = async () => { setErr(null); try { await api("/api/matrimony/profile/submit", { body: { visibilityConsent: visConsent } }); await reload(); await refresh(); } catch (x) { setErr(x); } };
const deleteMatrimonyProfile = async () => {
  if (!confirm(t("deleteMatrimonyConfirm"))) return;

  setDeleting(true);
  setErr(null);
  setMsg("");

  try {
    await api("/api/matrimony/profile", { method: "DELETE" });
    setPending([]);
    await reload();
    await refresh();
    setMsg(t("matrimonyDeleted"));
  } catch (x) {
    setErr(x);
  } finally {
    setDeleting(false);
  }
};
  const toggleMatrimonyPause = async () => {
    const isPaused = !!p?.pausedAt;
    if (!confirm(t(isPaused ? "reactivateMatrimonyConfirm" : "pauseMatrimonyConfirm"))) return;
    setPauseBusy(true);
    setErr(null);
    setMsg("");
    try {
      await api(isPaused ? "/api/matrimony/profile/reactivate" : "/api/matrimony/profile/pause", { method: "POST" });
      await reload();
      await refresh();
      setMsg(t(isPaused ? "matrimonyReactivated" : "matrimonyPaused"));
    } catch (x) {
      setErr(x);
    } finally {
      setPauseBusy(false);
    }
  };
  return <><H>{p ? t("dMatrimony") : t("createProfile")}</H>
    {p && <Card><div className="row space wrap"><div><span className="muted">{t("profileStatus")}</span> <Badge kind={statusKind(p.status)}>{t(p.status)}</Badge> <span className="muted">· {p.publicCode}</span>{p.verifiedAt && <Badge kind="gold">✓ {t("verified")}</Badge>}</div>
      <div className="progress" title={t("completeness")}><div style={{ width: `${data.completeness.score}%` }} /><span>{t("completeness")}: {data.completeness.score}%</span></div></div>
      {p.rejectionReason && <Alert kind="error">{p.rejectionReason}</Alert>}
      {(p.status === "DRAFT" || p.status === "REJECTED") && <div className="form"><label className="check"><input type="checkbox" checked={visConsent} onChange={(e) => setVisConsent(e.target.checked)} /> {t("visibilityConsent")}</label><button className="btn btn-gold" onClick={submitReview} disabled={!visConsent} data-testid="submit-review">{t("submitForReview")}</button></div>}
      {data.completeness.missing.length > 0 && <ul className="tips">{data.completeness.missing.map((m: any) => <li key={m.key}>{L(m.tip, lang)}</li>)}</ul>}
    </Card>}
    <Photos photos={data.photos} reload={reload} gender={f.gender} pending={p ? undefined : pending} setPending={p ? undefined : setPending} />
    <form className="form" onSubmit={save}>
      <Card title={t("personal")}><div className="grid-3">
        <Field label={t("displayName")} error={fe.displayName}><input className="input" required value={f.displayName ?? ""} onChange={set("displayName")} /></Field>
        <Field label={t("profileCreatedBy")}><select className="input" required value={f.createdBy ?? "SELF"} onChange={set("createdBy")}>
          <option value="SELF">{t("creatorSelf")}</option>
          <option value="FATHER">{t("creatorFather")}</option>
          <option value="MOTHER">{t("creatorMother")}</option>
          <option value="BROTHER">{t("creatorBrother")}</option>
          <option value="SISTER">{t("creatorSister")}</option>
          <option value="UNCLE">{t("creatorUncle")}</option>
          <option value="AUNT">{t("creatorAunt")}</option>
          <option value="GUARDIAN">{t("creatorGuardian")}</option>
          <option value="OTHER_RELATIVE">{t("creatorRelative")}</option>
          <option value="FRIEND">{t("creatorFriend")}</option>
        </select></Field>
        <Field label={t("gender")} error={fe.gender}><select className="input" required value={f.gender} onChange={set("gender")}><option value="">—</option><option value="FEMALE">{t("female")} ({t("bride")})</option><option value="MALE">{t("male")} ({t("groom")})</option></select></Field>
        <Field label={t("dateOfBirth")} error={fe.dateOfBirth}><input className="input" type="date" required value={f.dateOfBirth ?? ""} onChange={set("dateOfBirth")} /></Field>
        <Field label={t("height")} error={fe.heightCm}><input className="input" type="number" min={120} max={230} required value={f.heightCm ?? ""} onChange={set("heightCm")} /></Field>
        <Field label={t("maritalStatus")} error={fe.maritalStatus}><select className="input" value={f.maritalStatus} onChange={set("maritalStatus")}>{MARITAL.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></Field>
        <Field label={t("motherTongue")} error={fe.motherTongue}><select className="input" required value={f.motherTongue ?? ""} onChange={(e) => setF({ ...f, motherTongue: e.target.value, community: "", subCaste: "" })} data-testid="mother-tongue"><option value="">—</option><option value="Tamil">{t("langTamil")}</option><option value="Malayalam">{t("langMalayalam")}</option></select></Field>
        <Field label={t("state")} error={fe.state}><input className="input" required value={f.state ?? ""} onChange={set("state")} /></Field>
        <Field label={t("district")} error={fe.district}><input className="input" required value={f.district ?? ""} onChange={set("district")} /></Field>
        <Field label={t("currentCity")} error={fe.currentCity}><input className="input" required value={f.currentCity ?? ""} onChange={set("currentCity")} /></Field>
      </div></Card>
      <Card title={t("religionCommunity")}><div className="grid-3">
        <Field label={t("religion")}><select className="input" value={f.religion ?? ""} onChange={(e) => setF({ ...f, religion: e.target.value, community: "", subCaste: "" })} data-testid="religion"><option value="">—</option>{(lists?.religions ?? []).map((r: string) => <option key={r} value={r}>{RELIGION_LABEL[r]?.[lang] ?? r}</option>)}</select></Field>
        {(() => {
          const comms = communityList(lists?.communities, f.motherTongue, f.religion);
          const subs: string[] = lists?.communities?.[f.motherTongue]?.[f.religion]?.[f.community] ?? [];
          return <>
            <Field label={t("community")} hint={!f.motherTongue || !f.religion ? t("chooseTongueReligion") : undefined}>
              {comms.length ? <select className="input" value={f.community ?? ""} onChange={(e) => setF({ ...f, community: e.target.value, subCaste: "" })} data-testid="community"><option value="">—</option>{comms.map((c) => <option key={c} value={c}>{c === "Other" ? t("otherType") : c}</option>)}</select>
                : <input className="input" value={f.community ?? ""} onChange={set("community")} disabled={!f.religion} placeholder={f.religion ? t("typeYourCommunity") : ""} />}
            </Field>
            <Field label={<>{t("subCaste")} <span className="muted">({t("ifAny")})</span></>}>
              {subs.length ? <select className="input" value={f.subCaste ?? ""} onChange={set("subCaste")} data-testid="sub-caste"><option value="">—</option>{subs.map((x) => <option key={x} value={x}>{x}</option>)}<option value="Other">{t("otherType")}</option></select>
                : <input className="input" value={f.subCaste ?? ""} onChange={set("subCaste")} disabled={!f.community} />}
            </Field>
            {f.community === "Other" && <Field label={t("typeYourCommunity")}><input className="input" value={otherCommunity} onChange={(e) => setOtherCommunity(e.target.value)} maxLength={80} /></Field>}
            {f.subCaste === "Other" && subs.length > 0 && <Field label={t("typeYourSubCaste")}><input className="input" value={otherSub} onChange={(e) => setOtherSub(e.target.value)} maxLength={80} /></Field>}
          </>;
        })()}
      </div></Card>
      <Card title={t("education")}><div className="grid-3">
        <Field label={t("qualification")} error={fe.qualification}><input className="input" required value={f.qualification ?? ""} onChange={set("qualification")} placeholder="B.E., MBBS, M.Com…" /></Field>
        <Field label={t("institution")}><input className="input" value={f.institution ?? ""} onChange={set("institution")} /></Field>
        <Field label={t("fieldOfStudy")}><input className="input" value={f.fieldOfStudy ?? ""} onChange={set("fieldOfStudy")} /></Field>
        <Field label={t("occupation")} error={fe.occupation}><input className="input" required value={f.occupation ?? ""} onChange={set("occupation")} /></Field>
        <Field label={t("employer")}><input className="input" value={f.employer ?? ""} onChange={set("employer")} /></Field>
        <Field label={<>{t("income")} <span className="muted">({t("optional")})</span></>}><input className="input" type="number" min={0} value={f.annualIncomeLakh ?? ""} onChange={set("annualIncomeLakh")} /></Field>
      </div></Card>
      <Card title={t("familyInfo")}><div className="grid-3">
        <Field label={t("fatherOcc")}><input className="input" value={f.fatherOccupation ?? ""} onChange={set("fatherOccupation")} /></Field>
        <Field label={t("motherOcc")}><input className="input" value={f.motherOccupation ?? ""} onChange={set("motherOccupation")} /></Field>
        <Field label={t("siblings")}><input className="input" value={f.siblings ?? ""} onChange={set("siblings")} /></Field></div>
        <Field label={t("familyBackground")}><textarea className="input" rows={2} value={f.familyBackground ?? ""} onChange={set("familyBackground")} /></Field>
        <Field label={t("aboutMe")} hint={`${(f.aboutMe ?? "").length}/2000`}><textarea className="input" rows={4} maxLength={2000} value={f.aboutMe ?? ""} onChange={set("aboutMe")} /></Field>
        <div className="grid-2"><Field label={t("diet")}><input className="input" value={f.lifestyle?.diet ?? ""} onChange={(e) => setF({ ...f, lifestyle: { ...f.lifestyle, diet: e.target.value } })} /></Field>
          <Field label={t("hobbies")}><input className="input" value={f.lifestyle?.hobbies ?? ""} onChange={(e) => setF({ ...f, lifestyle: { ...f.lifestyle, hobbies: e.target.value } })} /></Field></div>
      </Card>
      <Card title={t("partnerPrefs")}><div className="grid-3">
        <Field label={t("ageRange")} error={fe.ageMax || fe.ageMin}><div className="row gap-s"><input className="input" type="number" min={18} max={99} value={pref.ageMin} onChange={(e) => setPref({ ...pref, ageMin: e.target.value })} aria-label="min" /><span>–</span><input className="input" type="number" min={18} max={99} value={pref.ageMax} onChange={(e) => setPref({ ...pref, ageMax: e.target.value })} aria-label="max" /></div></Field>
        <Field label={t("heightRange")}><div className="row gap-s"><input className="input" type="number" value={pref.heightMinCm ?? ""} onChange={(e) => setPref({ ...pref, heightMinCm: e.target.value })} aria-label="min" /><span>–</span><input className="input" type="number" value={pref.heightMaxCm ?? ""} onChange={(e) => setPref({ ...pref, heightMaxCm: e.target.value })} aria-label="max" /></div></Field>
        <Field label={t("qualification")} hint={t("commaList")}><input className="input" value={pref.qualifications} onChange={(e) => setPref({ ...pref, qualifications: e.target.value })} /></Field>
        <Field label={t("occupation")} hint={t("commaList")}><input className="input" value={pref.occupations} onChange={(e) => setPref({ ...pref, occupations: e.target.value })} /></Field>
        <Field label={t("state")} hint={t("commaList")}><input className="input" value={pref.states} onChange={(e) => setPref({ ...pref, states: e.target.value })} /></Field>
        <Field label={t("district")} hint={t("commaList")}><input className="input" value={pref.districts} onChange={(e) => setPref({ ...pref, districts: e.target.value })} /></Field>
      </div>
        <fieldset className="checks"><legend>{t("motherTongue")}</legend>{["Tamil", "Malayalam"].map((m) => <label key={m} className="check"><input type="checkbox" checked={pref.motherTongues?.includes(m)} onChange={(e) => setPref({ ...pref, motherTongues: e.target.checked ? [...(pref.motherTongues ?? []), m] : pref.motherTongues.filter((x: string) => x !== m) })} /> {m === "Tamil" ? t("langTamil") : t("langMalayalam")}</label>)}</fieldset>
        <fieldset className="checks caste-pref"><legend>{t("casteCommunity")}</legend>
          <label className="check"><input type="radio" name="caste" checked={pref.casteNoBar !== false} onChange={() => setPref({ ...pref, casteNoBar: true })} data-testid="caste-no-bar" /> <span><b>{t("casteNoBar")}</b></span></label>
          <label className="check"><input type="radio" name="caste" checked={pref.casteNoBar === false} onChange={() => setPref({ ...pref, casteNoBar: false })} data-testid="caste-select" /> <span><b>{t("selectCastes")}</b></span></label>
        </fieldset>
        {pref.casteNoBar === false && <><ChipMulti testId="caste-chips" options={allCommunities(lists?.communities, pref.motherTongues?.length ? pref.motherTongues : [f.motherTongue || "Tamil"], f.religion || undefined)} value={pref.communities ?? []} onChange={(v) => setPref({ ...pref, communities: v })} />
          {fe.communities && <small className="field-error">{t("chooseOneCaste")}</small>}</>}
        <fieldset className="checks"><legend>{t("maritalStatus")}</legend>{MARITAL.map((m) => <label key={m} className="check"><input type="checkbox" checked={pref.maritalStatuses?.includes(m)} onChange={(e) => setPref({ ...pref, maritalStatuses: e.target.checked ? [...(pref.maritalStatuses ?? []), m] : pref.maritalStatuses.filter((x: string) => x !== m) })} /> {t(m)}</label>)}</fieldset>
      </Card>
      <Card title={t("privacyControls")}><div className="grid-2">
        <Field label={t("whoSeesProfile")}><select className="input" value={f.profileVisibility} onChange={set("profileVisibility")}>{VIS.map(([v, k]) => <option key={v} value={v}>{t(k!)}</option>)}</select></Field>
        <Field label={t("whoSeesPhotos")}><select className="input" value={f.photoVisibility} onChange={set("photoVisibility")}>{VIS.map(([v, k]) => <option key={v} value={v}>{t(k!)}</option>)}</select></Field></div>
        <label className="check"><input type="checkbox" checked={f.lifestyle?.shareHoroscope !== false} onChange={(e) => setF({ ...f, lifestyle: { ...f.lifestyle, shareHoroscope: e.target.checked } })} /> {t("shareHoroscope")}</label>
        <label className="check"><input type="checkbox" checked={!!f.showSensitive} onChange={set("showSensitive")} /> {t("showSensitive")}</label>
        {f.showSensitive && !p?.showSensitive && <label className="check"><input type="checkbox" checked={sensConsent} onChange={(e) => setSensConsent(e.target.checked)} /> {t("sensitiveConsent")}</label>}
      </Card>
      {err && <ErrorBox error={err} />}{msg && <Alert kind="success">{msg}</Alert>}
      <button className="btn btn-primary btn-lg" disabled={busy}>{busy ? t("loading") : t("save")}</button>
    </form>
    {p && p.status === "APPROVED" && <Card title={t(p.pausedAt ? "reactivateMatrimonyProfile" : "pauseMatrimonyProfile")}>
      <p className="muted">{t(p.pausedAt ? "reactivateMatrimonyWarning" : "pauseMatrimonyWarning")}</p>
      <button type="button" className="btn btn-gold" disabled={pauseBusy || busy || deleting} onClick={toggleMatrimonyPause}>
        {pauseBusy ? t("loading") : t(p.pausedAt ? "reactivateMatrimonyProfile" : "pauseMatrimonyProfile")}
      </button>
    </Card>}
    {p && <Card title={t("deleteMatrimonyProfile")}>
      <p className="muted">{t("deleteMatrimonyWarning")}</p>
      <button type="button" className="btn btn-ghost danger" disabled={deleting || busy} onClick={deleteMatrimonyProfile}>
        {deleting ? t("loading") : t("deleteMatrimonyProfile")}
      </button>
    </Card>}
  </>;
}
/** Bride's / groom's photos: up to 8, the first is the main photo; each is checked by our team before others see it.
 *  Before the profile is first saved, chosen photos wait in `pending` and are uploaded on save. */
function Photos({ photos, reload, gender, pending, setPending }: { photos: any[]; reload: () => void; gender?: string; pending?: File[]; setPending?: (f: File[]) => void }) {
  const { t } = useApp(); const input = useRef<HTMLInputElement>(null); const [err, setErr] = useState<any>(null); const [busy, setBusy] = useState(false);
  const draft = !!setPending; const count = draft ? pending!.length : photos.length;
  const upload = async (files: File[]) => {
    setErr(null);
    const room = 8 - count; const list = files.slice(0, room);
    if (draft) { setPending!([...(pending ?? []), ...list]); if (input.current) input.current.value = ""; return; }
    setBusy(true);
    try { for (const file of list) await api("/api/matrimony/photos", { raw: await compressImage(file) }); reload(); } catch (x) { setErr(x); } finally { setBusy(false); if (input.current) input.current.value = ""; }
  };
  const title = gender === "FEMALE" ? t("bridePhotos") : gender === "MALE" ? t("groomPhotos") : t("photos");
  const previews = draft ? pending!.map((f) => ({ id: f.name + f.size, url: URL.createObjectURL(f), file: f })) : [];
  return <Card title={<>📷 {title}</>} className="photos-card" actions={<><input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => e.target.files && upload([...e.target.files])} data-testid="photo-input" /><button type="button" className="btn btn-outline btn-sm" onClick={() => input.current?.click()} disabled={busy || count >= 8}>{busy ? t("loading") : t("uploadPhoto")}</button></>}>
    <p className="muted small">{t("photosHint")}</p>
    {err && <ErrorBox error={err} />}
    {count === 0 ? <button type="button" className="photo-drop" onClick={() => input.current?.click()} data-testid="photo-drop"><span aria-hidden="true">+</span>{title}<small>{t("photoDropHint")}</small></button>
      : <div className="photo-grid">
        {draft ? previews.map((p, i) => <figure key={p.id} className={i === 0 ? "primary" : ""}><img src={p.url} alt="" /><figcaption><Badge kind="warn">{t("savesWithProfile")}</Badge>
          <button type="button" className="link small danger" onClick={() => setPending!(pending!.filter((x) => x !== p.file))}>{t("delete")}</button></figcaption></figure>)
        : photos.map((p) => <figure key={p.id} className={p.isPrimary ? "primary" : ""}>
          <img src={p.url} alt="" loading="lazy" /><figcaption><Badge kind={statusKind(p.status)}>{t(p.status)}</Badge>
            {!p.isPrimary && <button type="button" className="link small" onClick={async () => { await api(`/api/matrimony/photos/${p.id}/primary`, { body: {} }); reload(); }}>{t("makePrimary")}</button>}
            <button type="button" className="link small danger" onClick={async () => { if (confirm(t("delete") + "?")) { await api(`/api/matrimony/photos/${p.id}`, { method: "DELETE" }); reload(); } }}>{t("delete")}</button></figcaption></figure>)}
        {count < 8 && <button type="button" className="photo-add" onClick={() => input.current?.click()} aria-label={t("uploadPhoto")}>ï¼‹</button>}
      </div>}
  </Card>;
}

export function ProfileCard({ p, extra }: { p: any; extra?: React.ReactNode }) {
  const { t } = useApp();
  return <article className="profile-card">
    <Link to={`/app/profiles/${p.publicCode}`} className="profile-photo">{p.photo ? <img src={p.photo} alt="" loading="lazy" /> : <div className="photo-placeholder">{p.photosHidden ? "🔒" : p.displayName?.[0]}</div>}</Link>
    <div className="profile-body">
      <h3><Link to={`/app/profiles/${p.publicCode}`}>{p.displayName}</Link> {p.verified && <Badge kind="gold">✓</Badge>}</h3>
      <p className="muted">{p.age} {t("years")} · {p.heightCm} {t("cm")} · {t(p.maritalStatus)}</p>
      <p>{p.qualification} · {p.occupation}</p>
      <p className="muted">{p.currentCity}, {p.district}, {p.state} · {p.motherTongue}</p>
      <p className="muted small">{p.publicCode}</p>
      {extra}
    </div>
  </article>;
}
function PlanGate({ error }: { error: any }) {
  const { t } = useApp();
  if (error?.status === 402) return <Card><Alert kind="warn">{error.code === "AI_PLAN_REQUIRED" ? t("aiRequired") : t("planRequired")}</Alert><Link to="/app/subscription" className="btn btn-primary">{t("buyPlan")}</Link></Card>;
  if (error?.code === "NO_PROFILE") return <Card><Alert kind="warn">{error.message}</Alert><Link to="/app/matrimony" className="btn btn-primary">{t("createProfile")}</Link></Card>;
  return <ErrorBox error={error} />;
}
const REFINE_KEYS = ["heightMin", "heightMax", "qualification", "occupation", "motherTongue", "community", "state", "district"];
function Search() {
  const { t } = useApp(); const { query, navigate } = useRouter();
  const [f, setF] = useState<Record<string, string>>(() => Object.fromEntries(query.entries()));
  const [tab, setTab] = useState<"results" | "SHORTLIST" | "ignored">("results");
  const { data, loading, error, reload } = useApi<any>(`/api/matrimony/search?${query.toString()}`, [query.toString()]);
  const short = useApi<any[]>(tab === "SHORTLIST" ? "/api/matrimony/shortlist" : null, [tab]);
  const ign = useApi<any[]>(tab === "ignored" ? "/api/matrimony/ignored" : null, [tab]);
  const { data: lists } = useApi<any>("/api/matrimony/communities");
  const [hidden, setHidden] = useState<Set<string>>(new Set()); const [listed, setListed] = useState<Record<string, boolean>>({});
  const [refine, setRefine] = useState(() => REFINE_KEYS.some((k) => query.get(k)));
  const go = (vals: Record<string, string>, page = 1) => navigate(`/app/search?${new URLSearchParams(Object.entries({ ...vals, page: String(page) }).filter(([, v]) => v && !(v === "1" && false))).toString()}`);
  const apply = (e?: React.FormEvent, page = 1) => { e?.preventDefault(); setHidden(new Set()); go(f, page); };
  const refineCount = REFINE_KEYS.filter((k) => query.get(k)).length;
  const isListed = (p: any) => listed[p.id] ?? p.lists?.includes("SHORTLIST");
  const toggleShort = async (p: any) => {
    const on = isListed(p);
    if (on) await api(`/api/matrimony/shortlist/${p.id}/SHORTLIST`, { method: "DELETE" }); else await api("/api/matrimony/shortlist", { body: { profileId: p.id, kind: "SHORTLIST" } });
    setListed({ ...listed, [p.id]: !on }); if (tab === "SHORTLIST") short.reload();
  };
  const ignore = async (p: any) => { await api("/api/matrimony/ignored", { body: { profileId: p.id } }); setHidden(new Set(hidden).add(p.id)); setListed({ ...listed, [p.id]: false }); if (tab === "SHORTLIST") short.reload(); };
  const restore = async (p: any) => { await api(`/api/matrimony/ignored/${p.id}`, { method: "DELETE" }); ign.reload(); reload(); };
  const Bucket = ({ p }: { p: any }) => <div className="bucket">
    <button type="button" className={`bucket-btn short${isListed(p) ? " on" : ""}`} onClick={() => toggleShort(p)} data-testid="bucket-shortlist">{isListed(p) ? "★ " + t("shortlisted") : "☆ " + t("shortlist")}</button>
    <button type="button" className="bucket-btn ignore" onClick={() => ignore(p)} data-testid="bucket-ignore">✕ {t("ignoreProfile")}</button></div>;
  const allComms = allCommunities(lists?.communities, ["Tamil", "Malayalam"]);
  return <><H>{t("dSearch")}</H>
    <form className="card filters search-main" onSubmit={apply}>
      <Field label={t("lookingFor")}><select className="input" value={f.gender ?? ""} onChange={(e) => setF({ ...f, gender: e.target.value })}><option value="">{t("auto")}</option><option value="FEMALE">{t("brides")}</option><option value="MALE">{t("grooms")}</option></select></Field>
      <Field label={t("ageRange")}><div className="row gap-s"><input className="input" type="number" min={18} max={99} placeholder="21" value={f.ageMin ?? ""} onChange={(e) => setF({ ...f, ageMin: e.target.value })} aria-label="min age" /><span>–</span><input className="input" type="number" min={18} max={99} placeholder="35" value={f.ageMax ?? ""} onChange={(e) => setF({ ...f, ageMax: e.target.value })} aria-label="max age" /></div></Field>
      <Field label={t("maritalStatus")}><select className="input" value={f.maritalStatus ?? ""} onChange={(e) => setF({ ...f, maritalStatus: e.target.value })}><option value="">{t("any")}</option>{MARITAL.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></Field>
      <div className="search-checks"><label className="check"><input type="checkbox" checked={f.withPhoto === "1"} onChange={(e) => setF({ ...f, withPhoto: e.target.checked ? "1" : "" })} /> {t("withPhoto")}</label>
        <label className="check"><input type="checkbox" checked={f.matchMyPreferences === "1"} onChange={(e) => setF({ ...f, matchMyPreferences: e.target.checked ? "1" : "" })} /> {t("matchMyPrefs")}</label></div>
      <button className="btn btn-primary">{t("search")}</button>
    </form>
    <Tabs value={tab} onChange={setTab} items={[["results", `${t("resultsTab")}${data ? ` (${data.total - hidden.size})` : ""}`], ["SHORTLIST", t("shortlisted")], ["ignored", t("ignoredProfiles")]]} />
    {tab === "results" && <>
      {!error && <div className="refine-bar">
        <button type="button" className={`btn btn-ghost btn-sm${refine ? " on" : ""}`} onClick={() => setRefine(!refine)} aria-expanded={refine} data-testid="refine-toggle">⚒ {t("refineResults")}{refineCount > 0 && <span className="pill">{refineCount}</span>}</button>
        {refineCount > 0 && <button type="button" className="link small" onClick={() => { const n = { ...f }; REFINE_KEYS.forEach((k) => delete n[k]); setF(n); go(n); }}>{t("clearFilters")}</button>}
      </div>}
      {refine && !error && <form className="card filters refine-panel" onSubmit={apply}>
        <Field label={t("heightRange")}><div className="row gap-s"><input className="input" type="number" placeholder="150" value={f.heightMin ?? ""} onChange={(e) => setF({ ...f, heightMin: e.target.value })} aria-label="min height" /><span>–</span><input className="input" type="number" placeholder="185" value={f.heightMax ?? ""} onChange={(e) => setF({ ...f, heightMax: e.target.value })} aria-label="max height" /></div></Field>
        <Field label={t("qualification")}><input className="input" value={f.qualification ?? ""} onChange={(e) => setF({ ...f, qualification: e.target.value })} placeholder="B.E., MBBS…" /></Field>
        <Field label={t("occupation")}><input className="input" value={f.occupation ?? ""} onChange={(e) => setF({ ...f, occupation: e.target.value })} /></Field>
        <Field label={t("motherTongue")}><select className="input" value={f.motherTongue ?? ""} onChange={(e) => setF({ ...f, motherTongue: e.target.value })} data-testid="refine-tongue"><option value="">{t("any")}</option><option value="Tamil">{t("langTamil")}</option><option value="Malayalam">{t("langMalayalam")}</option></select></Field>
        <Field label={t("community")}><select className="input" value={f.community ?? ""} onChange={(e) => setF({ ...f, community: e.target.value })}><option value="">{t("any")}</option>{allComms.map((c) => <option key={c} value={c}>{c}</option>)}</select></Field>
        <Field label={t("state")}><input className="input" value={f.state ?? ""} onChange={(e) => setF({ ...f, state: e.target.value })} /></Field>
        <Field label={t("district")}><input className="input" value={f.district ?? ""} onChange={(e) => setF({ ...f, district: e.target.value })} /></Field>
        <button className="btn btn-primary">{t("applyFilters")}</button>
      </form>}
      {loading ? <Spinner /> : error ? <PlanGate error={error} /> : <>
        <p className="muted" data-testid="result-count">{data.total - hidden.size} {t("results")}</p>
        {data.results.filter((p: any) => !hidden.has(p.id)).length === 0 ? <Empty /> : <div className="profile-grid">{data.results.filter((p: any) => !hidden.has(p.id)).map((p: any) => <ProfileCard key={p.id} p={p} extra={<Bucket p={p} />} />)}</div>}
        {data.total > 20 && <div className="row gap center-row"><button className="btn btn-ghost" disabled={data.page <= 1} onClick={() => apply(undefined, data.page - 1)}>{t("prev")}</button><span>{t("page")} {data.page}</span><button className="btn btn-ghost" disabled={data.page * 20 >= data.total} onClick={() => apply(undefined, data.page + 1)}>{t("next")}</button></div>}
      </>}</>}
    {tab === "SHORTLIST" && (short.loading ? <Spinner /> : short.error ? <PlanGate error={short.error} /> : (short.data ?? []).filter((p) => p.kind === "SHORTLIST").length === 0 ? <Empty title={t("noShortlisted")} /> :
      <div className="profile-grid">{(short.data ?? []).filter((p) => p.kind === "SHORTLIST").map((p) => <ProfileCard key={p.id} p={{ ...p, lists: ["SHORTLIST"] }} extra={<><Bucket p={{ ...p, lists: ["SHORTLIST"] }} /><PoruthamButton code={p.publicCode} /></>} />)}</div>)}
    {tab === "ignored" && (ign.loading ? <Spinner /> : ign.error ? <ErrorBox error={ign.error} /> : (ign.data ?? []).length === 0 ? <Empty title={t("noIgnored")} /> :
      <><p className="muted small">{t("ignoredNote")}</p><div className="profile-grid">{(ign.data ?? []).map((p) => <ProfileCard key={p.id} p={p} extra={<div className="bucket"><button type="button" className="bucket-btn" onClick={() => restore(p)} data-testid="bucket-restore">↩ {t("restoreProfile")}</button></div>} />)}</div></>)}
  </>;
}
function ProfileView({ code }: { code: string }) {
  const { t, lang } = useApp(); const { navigate } = useRouter(); const ref = useRef_();
  const [trad, setTrad] = useState<"TAMIL" | "KERALA">("TAMIL");
  const { data: p, loading, error, reload } = useApi<any>(`/api/matrimony/profiles/${code}?tradition=${trad}`, [trad]);
  const [msg, setMsg] = useState<any>(null); const [report, setReport] = useState(false); const [interest, setInterest] = useState(false); const [note, setNote] = useState("");
  if (loading) return <Spinner />; if (error) return <PlanGate error={error} />;
  const act = async (fn: () => Promise<any>, ok: string) => { setMsg(null); try { await fn(); setMsg(<Alert kind="success">{ok}</Alert>); reload(); } catch (x) { setMsg(<ErrorBox error={x} />); } };
  const own = !p.myInterest && p.lists === undefined;
  const row = (label: string, v: any) => v ? <div><dt>{label}</dt><dd>{v}</dd></div> : null;
  return <><H actions={<button className="btn btn-ghost" onClick={() => history.back()}>{t("back")}</button>}>{p.displayName} {p.verified && <Badge kind="gold">✓ {t("verified")}</Badge>}</H>
    <div className="profile-view">
      <div className="pv-photos">{p.photos?.length ? p.photos.map((u: string, i: number) => <img key={i} src={u} alt="" />) : <div className="photo-placeholder big">{p.photosHidden ? "🔒" : p.displayName[0]}</div>}</div>
      <div>
        <Card><p className="big">{p.age} {t("years")} · {p.heightCm} {t("cm")} · {t(p.maritalStatus)}</p><p>{p.currentCity}, {p.district}, {p.state}</p><p className="muted">{p.publicCode}</p>
          {!own && <div className="row gap-s wrap">
            {p.myInterest ? <Badge kind={statusKind(p.myInterest.status)}>{p.myInterest.sentByMe ? t("sent") : t("received")}: {t(p.myInterest.status)}</Badge> : <button className="btn btn-primary" onClick={() => setInterest(true)} data-testid="send-interest">{t("sendInterest")}</button>}
            {p.myInterest?.status === "ACCEPTED" && <Link to={`/app/interests/${p.myInterest.id}`} className="btn btn-gold">{t("message")}</Link>}
            {(["SHORTLIST", "FAVOURITE"] as const).map((k) => p.lists?.includes(k)
              ? <button key={k} className="btn btn-ghost" onClick={() => act(() => api(`/api/matrimony/shortlist/${p.id}/${k}`, { method: "DELETE" }), t("saved"))}>✓ {k === "SHORTLIST" ? t("shortlist") : t("favourite")}</button>
              : <button key={k} className="btn btn-outline" onClick={() => act(() => api("/api/matrimony/shortlist", { body: { profileId: p.id, kind: k } }), t("saved"))}>{k === "SHORTLIST" ? t("shortlist") : "♡ " + t("favourite")}</button>)}
            <button className="btn btn-ghost" onClick={() => setReport(true)}>{t("report")}</button>
            <button className="btn btn-ghost danger" onClick={() => confirm(t("block") + "?") && act(() => api("/api/matrimony/blocks", { body: { profileId: p.id } }).then(() => navigate("/app/search")), t("saved"))}>{t("block")}</button>
          </div>}{msg}
        </Card>
        {p.jathagam && <Card title={t("jathagamCompat")} className="compat-card" actions={p.jathagam.available && <Tabs value={trad} onChange={setTrad} items={[["TAMIL", t("tamil")], ["KERALA", t("kerala")]]} />}>
          {!p.jathagam.available ? <Alert kind="info">{t("compat_" + p.jathagam.reason)} {p.jathagam.reason === "NO_MY_BIRTH" && <Link to="/app/jathagam" className="btn btn-sm btn-primary">{t("addBirthDetails")}</Link>}</Alert>
            : ref.data && p.jathagam.locked ? <div className="compat-locked">
              <div className="chart-pair">
                <div><RasiChart chart={p.jathagam.charts.mine} reference={ref.data} lang={lang} title={t("yourChart")} /></div>
                <div className="chart-link" aria-hidden="true">♡</div>
                <div><RasiChart chart={p.jathagam.charts.theirs} reference={ref.data} lang={lang} title={p.displayName} /></div>
              </div>
              <div className="porutham-cta"><p><b>{t("tenPoruthamTitle")}</b><br /><span className="muted small">{t("tenPoruthamBody")}</span></p>
                <PoruthamButton code={p.publicCode} tradition={trad} className="btn btn-gold" /></div>
            </div>
            : ref.data && <CompatBlock result={p.jathagam.result} verdict={p.jathagam.verdict} reasons={p.jathagam.reasons} notes={p.jathagam.notes} refData={ref.data}
              charts={{ a: p.jathagam.charts.mine, b: p.jathagam.charts.theirs }} names={[t("yourChart"), p.displayName]} />}
        </Card>}
        {p.compatibility && <Card title={t("compatibility")}><p className="big">{Math.round(p.compatibility.score)}%</p><p>{p.compatibility.explanation[lang]}</p><ul className="factor-list">{p.compatibility.factors.map((f: any) => <li key={f.factor} className={f.matched >= 0.67 ? "ok" : f.matched > 0 ? "mid" : "no"}>{f.factor}: {f.detail}</li>)}</ul><p className="muted small">{t("aiNoCertainty")}</p></Card>}
        <Card><dl className="dl-grid">
          {row(t("profileCreatedBy"), t("creator" + ({ SELF: "Self", FATHER: "Father", MOTHER: "Mother", BROTHER: "Brother", SISTER: "Sister", UNCLE: "Uncle", AUNT: "Aunt", GUARDIAN: "Guardian", OTHER_RELATIVE: "Relative", FRIEND: "Friend" }[p.createdBy] ?? "Self")))}
          {row(t("qualification"), p.qualification)}{row(t("institution"), p.institution)}{row(t("fieldOfStudy"), p.fieldOfStudy)}{row(t("occupation"), p.occupation)}{row(t("employer"), p.employer)}
          {row(t("motherTongue"), p.motherTongue)}{row(t("religion"), p.religion)}{row(t("community"), p.community)}{row(t("income"), p.annualIncomeLakh)}
          {row(t("fatherOcc"), p.fatherOccupation)}{row(t("motherOcc"), p.motherOccupation)}{row(t("siblings"), p.siblings)}{row(t("diet"), p.lifestyle?.diet)}{row(t("hobbies"), p.lifestyle?.hobbies)}
          {p.horoscope && row(t("nakshatra"), `${p.horoscope.nakshatraName[lang]} · ${p.horoscope.rasiName[lang]}`)}
        </dl>{p.aboutMe && <><h3>{t("aboutMe")}</h3><p className="pre">{p.aboutMe}</p></>}{p.familyBackground && <><h3>{t("familyBackground")}</h3><p className="pre">{p.familyBackground}</p></>}</Card>
      </div>
    </div>
    {interest && <Modal title={t("sendInterest")} onClose={() => setInterest(false)} footer={<button className="btn btn-primary" data-testid="confirm-interest" onClick={async () => { setInterest(false); await act(() => api("/api/matrimony/interests", { body: { profileId: p.id, message: note || undefined } }), t("interestSent")); }}>{t("send")}</button>}>
      <Field label={`${t("message")} (${t("optional")})`}><textarea className="input" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field></Modal>}
    {report && <ReportModal profileId={p.id} onClose={() => setReport(false)} onDone={() => { setReport(false); setMsg(<Alert kind="success">{t("reported")}</Alert>); }} />}
  </>;
}
function ReportModal({ profileId, onClose, onDone }: { profileId: string; onClose: () => void; onDone: () => void }) {
  const { t } = useApp(); const [reason, setReason] = useState("FAKE"); const [details, setDetails] = useState(""); const [err, setErr] = useState<any>(null);
  return <Modal title={t("report")} onClose={onClose} footer={<button className="btn btn-primary" onClick={async () => { try { await api("/api/matrimony/reports", { body: { profileId, reason, details: details || undefined } }); onDone(); } catch (x) { setErr(x); } }}>{t("submit")}</button>}>
    <Field label={t("reportReason")}><select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>{[["FAKE", "Fake profile"], ["MARRIED", "Already married"], ["SCAM", "Asking for money / scam"], ["HARASSMENT", "Harassment"], ["INAPPROPRIATE_PHOTO", "Inappropriate photo"], ["UNDERAGE", "Appears under legal age"], ["OTHER", "Other"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
    <Field label={t("reportDetails")}><textarea className="input" rows={3} value={details} onChange={(e) => setDetails(e.target.value)} /></Field>{err && <ErrorBox error={err} />}
  </Modal>;
}
function Recommendations() {
  const { t, lang } = useApp();
  const { data, loading, error, reload } = useApi<any[]>("/api/matrimony/ai/recommendations");
  const ins = useApi<any>("/api/matrimony/ai/insights");
  if (loading) return <Spinner />; if (error) return <><H>{t("dRecs")}</H><PlanGate error={error} /></>;
  return <><H>{t("dRecs")}</H>
    <Alert>{t("aiNoCertainty")}</Alert>
    {ins.data && <Card title={t("insights")}><div className="row gap wrap"><div className="progress"><div style={{ width: `${ins.data.completeness.score}%` }} /><span>{t("completeness")}: {ins.data.completeness.score}%</span></div><span className="muted">{ins.data.preferenceAnalysis.matchingAll} / {ins.data.preferenceAnalysis.poolSize}</span></div>
      <p>{ins.data.summary[lang]}</p>
      {ins.data.completeness.missing.length > 0 && <><h3>{t("improveTips")}</h3><ul className="tips">{ins.data.completeness.missing.map((m: any) => <li key={m.key}>{m.tip[lang]}</li>)}</ul></>}</Card>}
    {data!.length === 0 ? <Empty /> : <div className="profile-grid">{data!.map((r) => <ProfileCard key={r.id} p={r.profile} extra={<div className="rec-why"><b>{t("whyRecommended")}:</b> {r.explanation[lang]} <span className="muted">({Math.round(r.score)}%)</span><br /><button className="link small" onClick={async () => { await api(`/api/matrimony/ai/recommendations/${r.id}/dismiss`, { body: {} }); reload(); }}>{t("dismiss")}</button></div>} />)}</div>}
  </>;
}
function ShortlistMessageButton({ profileId }: { profileId: string }) {
  const { t } = useApp();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<any>(null);

  const send = async () => {
    setError(null);
    try {
      await api("/api/matrimony/interests", { body: { profileId } });
      setSent(true);
    } catch (e) {
      setError(e);
    }
  };

  return <div>
    <button type="button" className="btn btn-outline btn-sm" disabled={sent} onClick={send}>
      {sent ? t("interestSent") : t("sendInterest")}
    </button>
    {error && <ErrorBox error={error} />}
  </div>;
}
function Shortlist() {
  const { t, lang } = useApp(); const [tab, setTab] = useState<"SHORTLIST" | "FAVOURITE" | "RECENT">("SHORTLIST");
  const { data, loading, error, reload } = useApi<any[]>("/api/matrimony/shortlist");
  const recent = useApi<any[]>(tab === "RECENT" ? "/api/matrimony/recently-viewed" : null, [tab]);
  if (loading) return <Spinner />; if (error) return <><H>{t("dShortlist")}</H><PlanGate error={error} /></>;
  const rows = data!.filter((p) => p.kind === tab);
  return <><H>{t("dShortlist")}</H><Tabs value={tab} onChange={setTab} items={[["SHORTLIST", t("shortlist")], ["FAVOURITE", t("favourite")], ["RECENT", t("recentlyViewed")]]} />
    {tab === "RECENT" ? (recent.loading ? <Spinner /> : (recent.data ?? []).length === 0 ? <Empty title={t("noRecentViews")} /> :
      <div className="profile-grid">{recent.data!.map((p) => <ProfileCard key={p.id} p={p} extra={<div className="row gap-s wrap"><span className="muted small">{t("viewedOn")} {fmtDate(p.viewedOn, lang)}</span><PoruthamButton code={p.publicCode} /></div>} />)}</div>)
    : rows.length === 0 ? <Empty /> : <div className="profile-grid">{rows.map((p) => <ProfileCard key={p.id + p.kind} p={p} extra={<div className="row gap-s wrap"><ShortlistMessageButton profileId={p.id} /><PoruthamButton code={p.publicCode} /><button className="link small" onClick={async () => { await api(`/api/matrimony/shortlist/${p.id}/${p.kind}`, { method: "DELETE" }); reload(); }}>{t("delete")}</button></div>} />)}</div>}</>;
}
function Interests() {
  const { t, lang } = useApp();
  const [box, setBox] = useState<"received" | "sent" | "accepted">("received");

  const received = useApi<any[]>("/api/matrimony/interests?box=received");
  const sent = useApi<any[]>("/api/matrimony/interests?box=sent");

  const reload = () => {
    received.reload();
    sent.reload();
  };

  const active = box === "received" ? received : sent;
  const rows = box === "accepted"
    ? [...(received.data ?? []), ...(sent.data ?? [])].filter(({ interest }) => interest.status === "ACCEPTED")
    : (active.data ?? []);

  const loading = box === "accepted"
    ? received.loading || sent.loading
    : active.loading;

  const error = box === "accepted"
    ? received.error || sent.error
    : active.error;

  const respond = async (id: string, accept: boolean) => {
    await api(`/api/matrimony/interests/${id}/respond`, { body: { accept } });
    reload();
  };

  return <>
    <H>{t("dMessages")}</H>
    <Tabs
      value={box}
      onChange={setBox}
      items={[
        ["received", t("received")],
        ["sent", t("sent")],
        ["accepted", t("ACCEPTED")]
      ]}
    />

    {loading ? <Spinner /> : error ? <ErrorBox error={error} /> : rows.length === 0 ? <Empty /> :
      <div className="profile-grid">
        {rows.map(({ interest: i, profile: p }) =>
          <ProfileCard key={i.id} p={p} extra={
            <div className="interest-box">
              <Badge kind={statusKind(i.status)}>{t(i.status)}</Badge>
              <span className="muted small">{fmtDate(i.createdAt, lang)}</span>
              {i.message && <p className="quote-msg">“{i.message}”</p>}

              <div className="row gap-s wrap">
                {box === "received" && i.status === "PENDING" && <>
                  <button className="btn btn-primary btn-sm" onClick={() => respond(i.id, true)} data-testid="accept-interest">{t("accept")}</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => respond(i.id, false)}>{t("decline")}</button>
                </>}

                {i.status === "ACCEPTED" &&
                  <Link to={`/app/interests/${i.id}`} className="btn btn-gold btn-sm">
                    {t("message")}{i.unread > 0 && ` (${i.unread})`}
                  </Link>
                }

                {box === "sent" && (i.status === "PENDING" || i.status === "ACCEPTED") &&
                  <button className="btn btn-ghost btn-sm" onClick={async () => {
                    await api(`/api/matrimony/interests/${i.id}/withdraw`, { body: {} });
                    reload();
                  }}>{t("withdraw")}</button>
                }
              </div>
            </div>
          } />
        )}
      </div>
    }
  </>;
}
function Chat({ id }: { id: string }) {
  const { t } = useApp(); const { data, error, reload } = useApi<any>(`/api/matrimony/interests/${id}/messages`);
  const [body, setBody] = useState(""); const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView(); }, [data]);
  useEffect(() => { const h = setInterval(reload, 15000); return () => clearInterval(h); }, [reload]);
  if (error) return <ErrorBox error={error} />; if (!data) return <Spinner />;
  const send = async (e: React.FormEvent) => { e.preventDefault(); if (!body.trim()) return; await api(`/api/matrimony/interests/${id}/messages`, { body: { body } }); setBody(""); reload(); };
  return <><H actions={<Link to="/app/interests" className="btn btn-ghost">{t("back")}</Link>}>{t("messages")}: {data.with.displayName}</H>
    <Card className="chat"><div className="chat-log">{data.messages.length === 0 && <p className="muted center">{t("nothingYet")}</p>}{data.messages.map((m: any) => <div key={m.id} className={`msg${m.mine ? " mine" : ""}`}><p>{m.body}</p><small>{fmtDateTime(m.createdAt)}</small></div>)}<div ref={end} /></div>
      <form className="row gap-s" onSubmit={send}><input className="input" value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("typeMessage")} maxLength={2000} aria-label={t("typeMessage")} /><button className="btn btn-primary">{t("send")}</button></form>
      <p className="muted small">Never share bank details or send money to anyone you meet online. Report anyone who asks.</p></Card></>;
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ billing â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function Subscription() {
  const { t, lang, refresh, me } = useApp();
  const { data: coupons } = useApi<any[]>("/api/billing/coupons");
  const { data: subs, reload } = useApi<any[]>("/api/billing/subscriptions");
  const { data: plans } = useApi<any[]>("/api/plans");
  const { data: cfg } = useApi<any>("/api/billing/config");
  const { data: fr } = useApi<any>("/api/billing/free");
  const active = subs?.filter((s) => s.status === "ACTIVE" && new Date(s.expiresAt) > new Date()) ?? [];
  const has = (c: string) => active.some((s) => s.planCode === c);
  const done = async () => { await reload(); await refresh(); };
  const [msg, setMsg] = useState<any>(null);
  return <><H>{t("dSubscription")}</H>
    {fr && (fr.credits.length > 0 || Object.values(fr.free).some(Boolean)) && <Card title={t("freeCredits")} className="free-card">
      <ul className="ticks">{Object.entries(fr.free).filter(([, v]) => v).map(([k, v]: [string, any]) => <li key={k}><b>{{ DAILY_PREDICTION: t("dailyHoroscope"), MATCH_ANALYSIS: t("horoscopeMatching"), LEGACY_SEARCH: t("legacySearch"), AI_MATRIMONY: t("aiMatrimony") }[k]}</b>: {t("free_" + v.reason)}{v.days ? ` · ${v.days} ${t("trialDays")}` : ""}</li>)}
        {fr.credits.map((c: any, i: number) => <li key={i}>{c.remaining >= 10000 ? t("unlimited") : `${c.remaining} ${t("usesLeft")}`} · {c.productCode === "DAILY_PREDICTION" ? t("dailyHoroscope") : t("horoscopeMatching")}{c.expiresAt ? ` · ${t("expiresOn")} ${fmtDate(c.expiresAt, lang)}` : ""}</li>)}</ul></Card>}
    {coupons && coupons.length > 0 && <Card title={"🎟 " + t("myCoupons")} className="coupon-card">
      <div className="coupon-list">{coupons.map((c) => <div key={c.code} className="coupon"><span className="coupon-amt">{c.amountOffPaise ? rupees(c.amountOffPaise) : `${c.percentOff}%`}</span>
        <span><b>{c.code}</b><small>{c.appliesTo?.length ? c.appliesTo.map((x: string) => ({ DAILY_PREDICTION: t("dailyHoroscope"), MATCH_ANALYSIS: t("horoscopeMatching"), LEGACY_SEARCH: t("legacySearch"), AI_MATRIMONY: t("aiMatrimony") } as any)[x]).join(", ") : t("anyService")} · {t("validTill")} {fmtDate(c.validUntil, lang)}</small></span></div>)}</div>
      <p className="muted small">{t("couponAutoNote")}</p></Card>}
    {me!.matrimonyAccess && <><Card title={t("activePlans")}>{active.length === 0 ? <p className="muted">{t("noActivePlan")}</p> : active.map((s) => <div key={s.id} className="sub-row">
      <div><b>{L(s.names, lang)}</b> <Badge kind="ok">ACTIVE</Badge><p className="muted">{rupees(s.pricePaise)} {t("perMonth")} · {t("startsOn")} {fmtDate(s.startsAt, lang)} · {t("expiresOn")} <b data-testid={`expiry-${s.planCode}`}>{fmtDate(s.expiresAt, lang)}</b> · {t("autoRenew")}: {s.autoRenew ? t("on") : t("off")}</p></div>
      <div className="row gap-s wrap">
        <PayButton product={s.planCode} label={t("renew")} className="btn btn-outline btn-sm" onPaid={done} />
        {s.planCode === "LEGACY_SEARCH" && <PayButton product="AI_MATRIMONY" label={t("upgrade")} className="btn btn-gold btn-sm" onPaid={done} />}
        {s.autoRenew ? <button className="btn btn-ghost btn-sm" onClick={async () => { await api(`/api/billing/subscriptions/${s.id}/cancel-autorenew`, { body: {} }); done(); }}>{t("cancelAutoRenew")}</button>
          : cfg?.autoRenewAvailable && <button className="btn btn-ghost btn-sm" onClick={() => setMsg(<AutoRenew plan={s.planCode} onDone={done} />)}>{t("enableAutoRenew")}</button>}
      </div></div>)}<p className="muted small">{t("manualRenewNote")}</p>{msg}</Card>
    <div className="grid-2">{plans?.filter((p) => p.billingType === "MONTHLY").map((p) => <Card key={p.code} title={L(p.names, lang)} className={p.code === "AI_MATRIMONY" ? "featured" : ""}>
      <p className="price"><span className="amount">{rupees(p.pricePaise)}</span> <span className="per">{t("perMonth")}</span></p>
      <ul className="ticks">{(p.features[lang] ?? p.features.en).map((f: string) => <li key={f}>{f}</li>)}</ul>
      {has(p.code) ? <Badge kind="ok">ACTIVE</Badge> : p.code === "LEGACY_SEARCH" && has("AI_MATRIMONY") ? <Badge>{t("includedFeatures")}</Badge> : <PayButton product={p.code} label={p.code === "AI_MATRIMONY" && has("LEGACY_SEARCH") ? t("upgrade") : t("buyPlan")} onPaid={done} />}
    </Card>)}</div>
    </>}
    <Card title={t("planHistory")}><Table cols={[["p", "—"], ["s", t("status")], ["a", t("startsOn")], ["e", t("expiresOn")]]} rows={(subs ?? []).map((s) => ({ p: L(s.names, lang), s: <Badge kind={statusKind(s.status)}>{s.status}</Badge>, a: fmtDate(s.startsAt, lang), e: fmtDate(s.expiresAt, lang) }))} /></Card></>;
}
function AutoRenew({ plan, onDone }: { plan: string; onDone: () => void }) {
  const [err, setErr] = useState<any>(null);
  useEffect(() => { (async () => {
    try {
      const r = await api("/api/billing/autorenew", { body: { plan } });
      const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js"; document.head.appendChild(s);
      s.onload = () => new (window as any).Razorpay({ key: r.keyId, subscription_id: r.subscriptionId, name: "Saptara", description: `Auto-renew from ${r.firstChargeOn}`, theme: { color: "#4B2A7B" },
        handler: async (resp: any) => { await api("/api/billing/autorenew/verify", { body: resp }); onDone(); } }).open();
    } catch (x) { setErr(x); }
  })(); }, [plan, onDone]);
  return err ? <ErrorBox error={err} /> : null;
}
function Payments() {
  const { t, lang } = useApp(); const { data, loading, error, reload } = useApi<any[]>("/api/billing/payments");
  const label: Record<string, string> = { DAILY_PREDICTION: t("dailyHoroscope"), MATCH_ANALYSIS: t("horoscopeMatching"), LEGACY_SEARCH: t("legacySearch"), AI_MATRIMONY: t("aiMatrimony") };
  const retryLink = (o: any) => o.productCode === "MATCH_ANALYSIS" ? `/app/matching/${o.analysisId}` : o.productCode === "DAILY_PREDICTION" ? "/app/daily" : "/app/subscription";
  if (loading) return <Spinner />; if (error) return <ErrorBox error={error} onRetry={reload} />;
  return <><H>{t("dPayments")}</H><Card><Table cols={[["d", t("date")], ["p", "—"], ["a", t("amount")], ["s", t("status")], ["m", t("attempts")], ["i", t("invoice")]]}
    rows={data!.map((o) => ({ d: fmtDateTime(o.createdAt), p: label[o.productCode], a: o.amountPaise === 0 && o.freeReason ? <Badge kind="gold">✦ {t("freeLabel")}</Badge> : rupees(o.amountPaise), s: <Badge kind={statusKind(o.status)}>{o.status}</Badge>,
      m: <span className="small">{(o.attempts ?? []).map((x: any) => `${x.method ?? "—"} ${x.status}${x.error ? ` (${x.error})` : ""}`).join("; ") || "—"}{o.refunds?.length ? <><br />{t("refunded")}: {o.refunds.map((r: any) => `${rupees(r.amountPaise)} ${r.status}`).join(", ")}</> : null}</span>,
      i: o.invoice ? <div className="row gap-s"><a href={`/api/billing/invoices/${o.invoice.id}`} target="_blank" rel="noopener">{o.invoice.number}</a><a href={`/api/billing/invoices/${o.invoice.id}?format=pdf`}>PDF</a></div> : (o.status === "FAILED" || o.status === "EXPIRED") ? <Link to={retryLink(o)}>{t("retry")}</Link> : "—" }))} /></Card>
    <p className="muted small">{fmtDate(new Date(), lang)}</p></>;
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ notifications / privacy / settings / support â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function Notifications() {
  const { t, lang, refresh } = useApp();
  const { data, reload } = useApi<any[]>("/api/notifications");
  const prefs = useApi<any[]>("/api/notifications/preferences");
  const [push, setPush] = useState<string>("");
  const readAll = async () => { await api("/api/notifications/read-all", { body: {} }); reload(); refresh(); };
  const enablePush = async () => {
    try {
      const { publicKey } = await api("/api/push/public-key"); if (!publicKey || !("serviceWorker" in navigator)) return setPush("Push notifications are not available on this device.");
      const reg = await navigator.serviceWorker.ready; const perm = await Notification.requestPermission(); if (perm !== "granted") return setPush("Permission was not granted.");
      const key = Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(publicKey.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      await api("/api/push/subscribe", { body: sub.toJSON() }); setPush(t("pushOn"));
    } catch (e: any) { setPush(e.message); }
  };
  const toggle = async (type: string, channel: string, enabled: boolean) => { await api("/api/notifications/preferences", { method: "PUT", body: [{ type, channel, enabled }] }); prefs.reload(); };
  return <><H actions={<button className="btn btn-ghost" onClick={readAll}>{t("markAllRead")}</button>}>{t("dNotifications")}</H>
    <Card>{!data ? <Spinner /> : data.length === 0 ? <Empty /> : <ul className="notif-list">{data.map((n) => <li key={n.id} className={n.readAt ? "" : "unread"} onClick={async () => { if (!n.readAt) { await api(`/api/notifications/${n.id}/read`, { body: {} }); reload(); refresh(); } }}>
      <b>{L(n.title, lang)}</b><p>{L(n.body, lang)}</p><small className="muted">{fmtDateTime(n.createdAt)}</small>{n.data?.link && <> · <Link to={n.data.link}>{t("view")}</Link></>}</li>)}</ul>}</Card>
    <Card title={t("notifPrefs")} actions={<button className="btn btn-outline btn-sm" onClick={enablePush}>{t("enablePush")}</button>}>{push && <Alert>{push}</Alert>}
      {prefs.data && <Table cols={[["type", "—"], ["EMAIL", "Email"], ["SMS", "SMS"], ["PUSH", "Push"]]} rows={prefs.data.map((p) => ({ type: p.type.replaceAll("_", " ").toLowerCase(), ...Object.fromEntries(["EMAIL", "SMS", "PUSH"].map((ch) => [ch, <input key={ch} type="checkbox" aria-label={`${p.type} ${ch}`} checked={p.channels[ch]} onChange={(e) => toggle(p.type, ch, e.target.checked)} />])) }))} />}</Card></>;
}
function PrivacySettings() {
  const { t, setMe } = useApp(); const { navigate } = useRouter();
  const { data: consents, reload } = useApi<any[]>("/api/account/consents");
  const { data: blocks, reload: reloadBlocks } = useApi<any[]>("/api/matrimony/blocks");
  const { me } = useApp(); const [pw, setPw] = useState(""); const [err, setErr] = useState<any>(null);
  const val = (p: string) => consents?.find((c) => c.purpose === p)?.granted ?? false;
  const set = async (p: string, g: boolean) => { await api("/api/account/consents", { method: "PUT", body: { [p]: g } }); reload(); };
  return <><H>{t("dPrivacy")}</H>
    <Card title={t("consents")}>{["ASTROLOGY_PROCESSING", "MATRIMONY_PROFILE_VISIBILITY", "SENSITIVE_FIELDS_DISPLAY", "AI_ANALYSIS", "MARKETING"].map((p) => <label key={p} className="check switch"><input type="checkbox" checked={val(p)} onChange={(e) => set(p, e.target.checked)} /> {t(p)}</label>)}
      <p className="muted small"><Link to="/app/matrimony">{t("privacyControls")}</Link> · <Link to="/privacy">{t("privacy")}</Link></p></Card>
    <Card title={t("blockedMembers")}><Table cols={[["n", t("name")], ["c", "—"], ["a", ""]]} rows={(blocks ?? []).map((b) => ({ n: b.displayName ?? "—", c: b.publicCode, a: <button className="link" onClick={async () => { await api(`/api/matrimony/blocks/${b.userId}`, { method: "DELETE" }); reloadBlocks(); }}>{t("unblock")}</button> }))} /></Card>
    <Card title={t("deleteAccount")} className="danger-zone"><p>{t("deleteWarning")}</p>
      <form className="row gap-s wrap" onSubmit={async (e) => { e.preventDefault(); setErr(null); try { await api("/api/account/delete", { body: (me as any)?.hasPassword === false ? { confirm: pw } : { password: pw } }); setMe(null); navigate("/"); } catch (x) { setErr(x); } }}>
        <input className="input grow" type={(me as any)?.hasPassword === false ? "text" : "password"} autoComplete="current-password" placeholder={(me as any)?.hasPassword === false ? t("deleteConfirmWord") : t("deleteConfirmPassword")} aria-label={t("deleteConfirmPassword")} value={pw} onChange={(e) => setPw(e.target.value)} />
        <button className="btn btn-danger" disabled={!pw}>{t("deleteAccount")}</button></form>
      {err && <ErrorBox error={err} />}</Card></>;
}
function AccountSettings() {
  const { t, setMe, me, refresh } = useApp(); const { navigate } = useRouter();
  const [f, setF] = useState({ current: "", password: "", confirm: "" }); const [msg, setMsg] = useState<any>(null);
  const noPw = (me as any)?.hasPassword === false;
  const mismatch = f.confirm.length > 0 && f.confirm !== f.password;
  return <><H>{t("dSettings")}</H>
    <Card title={noPw ? t("setPassword") : t("changePassword")}><form className="form" onSubmit={async (e) => { e.preventDefault(); if (f.password !== f.confirm) { setMsg(<Alert kind="error">{t("passwordsDontMatch")}</Alert>); return; } try { await api("/api/account/password", { body: noPw ? { password: f.password } : { current: f.current, password: f.password } }); setMsg(<Alert kind="success">{t("passwordUpdated")}</Alert>); setF({ current: "", password: "", confirm: "" }); refresh(); } catch (x) { setMsg(<ErrorBox error={x} />); } }}>
      {noPw ? <p className="muted">{t("setPasswordNote")}</p> : <Field label={t("currentPassword")}><input className="input" type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></Field>}
      <Field label={t("newPassword")} hint={t("passwordHint")}><input className="input" type="password" autoComplete="new-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} data-testid="new-password" /></Field>
      <Field label={t("confirmNewPassword")} error={mismatch ? t("passwordsDontMatch") : undefined} hint={!mismatch && f.confirm && f.confirm === f.password ? "✓ " + t("passwordsMatch") : undefined}><input className="input" type="password" autoComplete="new-password" required value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} data-testid="confirm-password" /></Field>
      {msg}<button className="btn btn-primary" disabled={!f.password || f.password !== f.confirm}>{t("save")}</button></form></Card>
    <Card title={t("language")}><LangSwitch /></Card>
    <Card><button className="btn btn-outline" onClick={async () => { await api("/api/auth/logout-all", { body: {} }); setMe(null); navigate("/login"); }}>{t("logoutAll")}</button></Card></>;
}
function Support() {
  const { t, lang } = useApp(); const { data, reload } = useApi<any[]>("/api/support/tickets"); const { navigate } = useRouter();
  const [f, setF] = useState({ subject: "", category: "PAYMENT", body: "" }); const [err, setErr] = useState<any>(null);
  return <><H>{t("dHelp")}</H><div className="grid-2">
    <Card title={t("newTicket")}><form className="form" onSubmit={async (e) => { e.preventDefault(); try { const r = await api("/api/support/tickets", { body: f }); navigate(`/app/support/${r.id}`); } catch (x) { setErr(x); } }}>
      <Field label={t("category")}><select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{["PAYMENT", "ACCOUNT", "MATRIMONY", "JATHAGAM", "GRIEVANCE", "OTHER"].map((c) => <option key={c}>{c}</option>)}</select></Field>
      <Field label={t("subject")}><input className="input" required value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></Field>
      <Field label={t("yourMessage")}><textarea className="input" rows={4} required value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>{err && <ErrorBox error={err} />}<button className="btn btn-primary">{t("submit")}</button></form></Card>
    <Card title={t("dHelp")}><Table cols={[["s", t("subject")], ["st", t("status")], ["d", t("date")]]} rows={(data ?? []).map((x) => ({ s: <Link to={`/app/support/${x.id}`}>{x.subject}</Link>, st: <Badge kind={statusKind(x.status)}>{x.status}</Badge>, d: fmtDate(x.updatedAt, lang) }))} /><Link to="/faq">{t("navFaq")}</Link></Card>
  </div><button hidden onClick={reload} /></>;
}
function Ticket({ id }: { id: string }) {
  const { t } = useApp(); const { data, reload } = useApi<any>(`/api/support/tickets/${id}`); const [body, setBody] = useState("");
  if (!data) return <Spinner />;
  return <><H actions={<Link to="/app/support" className="btn btn-ghost">{t("back")}</Link>}>{data.ticket.subject}</H><Card className="chat"><div className="chat-log">{data.messages.map((m: any) => <div key={m.id} className={`msg${m.isStaff ? "" : " mine"}`}><p className="pre">{m.body}</p><small>{m.isStaff ? "Saptara support · " : ""}{fmtDateTime(m.createdAt)}</small></div>)}</div>
    {data.ticket.status !== "CLOSED" && <form className="row gap-s" onSubmit={async (e) => { e.preventDefault(); await api(`/api/support/tickets/${id}/messages`, { body: { body } }); setBody(""); reload(); }}><input className="input" value={body} onChange={(e) => setBody(e.target.value)} aria-label={t("yourMessage")} /><button className="btn btn-primary">{t("send")}</button></form>}</Card></>;
}


