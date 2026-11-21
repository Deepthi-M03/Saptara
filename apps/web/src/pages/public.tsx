import React, { useEffect, useState } from "react";
import { api, useApi, useApp, Link, Card, Alert, ErrorBox, Spinner, Field, PlacePicker, rupees, fieldErrors, Badge } from "../core.tsx";
import type { Lang } from "../i18n.ts";

const tr = (o: any, lang: Lang) => (o ? o[lang] || o.en : "");

/** Splits a heading into words that rise in one after another; the closing phrase is set in gold italic. */
function AnimatedTitle({ text, accent }: { text: string; accent?: string }) {
  const hasAccent = !!accent && text.endsWith(accent);
  const head = hasAccent ? text.slice(0, text.length - accent!.length).trim() : text;
  const words = head.split(/\s+/);
  return <h1 aria-label={text}>
    {words.map((w, i) => <React.Fragment key={i}><span className="w" style={{ "--w": i } as React.CSSProperties} aria-hidden="true">{w}</span>{" "}</React.Fragment>)}
    {hasAccent && <span className="w" style={{ "--w": words.length } as React.CSSProperties} aria-hidden="true"><em className="accent">{accent}</em></span>}
  </h1>;
}

function Hero() {
  const { t, me } = useApp();
  return <section className="hero">
    <div className="stars" aria-hidden="true" />
    <div className="hero-inner">
      <div>
        <p className="hero-pill"><b>NEW</b>{t("heroEyebrow")}</p>
        <AnimatedTitle text={t("heroTitle")} accent={t("heroAccent")} />
        <p className="lead">{t("heroSub")}</p>
        <div className="row gap wrap">
          {me ? <Link to="/app" className="btn btn-gold btn-lg">{t("dashboard")} →</Link> : <Link to="/register" className="btn btn-gold btn-lg">{t("register")} →</Link>}
          <Link to="/jathagam/birth-chart" className="btn btn-outline-light btn-lg">{t("tryBirthChart")}</Link>
        </div>
        <div className="hero-trust"><span><i>✦</i>10 poruthams</span><span><i>✦</i>Tamil · Kerala</span><span><i>✦</i>UPI · Cards · NetBanking</span></div>
      </div>
      <div className="hero-art" aria-hidden="true">
        <div className="orbit">
          <div className="ring r3"><span className="planet" /></div>
          <div className="ring"><span className="planet" /></div>
          <div className="ring r2" />
          <div className="glow" />
          <div className="mark"><img src="/icons/saptara-symbol.svg" alt="" width={300} height={300} /></div>
          <div className="glass g1"><span className="g-icon">♥</span><div><small>{t("horoscopeMatching")}</small><b>8 / 10 · Uttamam</b></div></div>
          <div className="glass g2"><span className="g-icon">☾</span><div><small>{t("dailyRasiPalan")}</small><b>{t("rasiPalan12")}</b></div></div>
          <div className="glass g3"><span className="g-icon">✦</span><div><small>{t("matrimonyAnalysis")}</small><b>{t("aiPowered")}</b></div></div>
        </div>
      </div>
    </div>
  </section>;
}

function Marquee() {
  const { t } = useApp();
  const items = [t("horoscopeMatching"), t("dailyHoroscope"), t("birthChart"), t("legacySearch"), t("aiMatrimony"), "English · தமிழ் · മലയാളം", "Razorpay · UPI"];
  return <div className="marquee" aria-hidden="true"><div className="marquee-track">{[...items, ...items].map((x, i) => <span key={i}>{x}</span>)}</div></div>;
}

function Features() {
  const { t } = useApp();
  const items = [
    { to: "/jathagam/matching", icon: "♥", title: t("horoscopeMatching"), body: t("matchingBody") },
    { to: "/jathagam/daily", icon: "☀", title: t("dailyHoroscope"), body: t("dailyBody") },
    { to: "/matrimony", icon: "✦", title: t("navMatrimony"), body: t("legacyBody") },
  ];
  return <section className="container section">
    <div className="section-head"><p className="kicker">Saptara</p><h2>{t("tagline")}</h2><p>{t("heroSub")}</p></div>
    <div className="features">{items.map((it) => <Link key={it.to} to={it.to} className="feature"><span className="f-icon" aria-hidden="true">{it.icon}</span><h3>{it.title}</h3><p>{it.body}</p><span className="f-more">{t("learnMore")} <i>→</i></span></Link>)}</div>
  </section>;
}

function Band() {
  return <section className="container"><div className="band"><div className="stars" aria-hidden="true" />
    <div className="band-grid">
      <div><div className="band-num">10</div><div className="band-label">Poruthams checked</div></div>
      <div><div className="band-num">27</div><div className="band-label">Nakshatras</div></div>
      <div><div className="band-num">3</div><div className="band-label">Languages</div></div>
      <div><div className="band-num">₹1</div><div className="band-label">Daily Rasi Palan</div></div>
    </div></div></section>;
}

export function PriceCards() {
  const { t, lang } = useApp();
  const { data } = useApi<any[]>("/api/plans");
  const price = (code: string) => data?.find((p) => p.code === code)?.pricePaise;
  const items = [
    { code: null, title: t("freeEnrol"), price: t("free"), per: "", body: t("freeEnrolBody"), to: "/register" },
    { code: "DAILY_PREDICTION", title: t("dailyHoroscope"), per: t("perDay"), body: t("dailyBody"), to: "/jathagam/daily" },
    { code: "MATCH_ANALYSIS", title: t("horoscopeMatching"), per: t("perAnalysis"), body: t("matchingBody"), to: "/jathagam/matching", featured: true },
    { code: "LEGACY_SEARCH", title: t("legacySearch"), per: t("perMonth"), body: t("legacyBody"), to: "/matrimony/legacy-search" },
    { code: "AI_MATRIMONY", title: t("aiMatrimony"), per: t("perMonth"), body: t("aiBody"), to: "/matrimony/ai", featured: true },
  ];
  return <div className="price-grid">{items.map((it) => {
    const plan = data?.find((p) => p.code === it.code);
    return <div key={it.title} className={`price-card${it.featured ? " featured" : ""}`}>
      <h3>{it.title}</h3>
      <div className="price"><span className="amount">{it.code ? (price(it.code) !== undefined ? rupees(price(it.code)) : "…") : it.price}</span><span className="per">{it.per}</span></div>
      <p>{it.body}</p>
      {plan?.features?.[lang]?.length || plan?.features?.en?.length ? <ul className="ticks">{(plan.features[lang] ?? plan.features.en).map((f: string) => <li key={f}>{f}</li>)}</ul> : null}
      <Link to={it.to} className="btn btn-outline">{t("learnMore")}</Link>
    </div>;
  })}</div>;
}

export function Home() {
  const { t, me, lang } = useApp();
  const { data: banners } = useApi<any[]>("/api/content?kind=BANNER");
  useEffect(() => { document.title = "Saptara · Jathagam & Matrimony"; }, []);
  return <>
    <Hero />
    <Marquee />
    {banners?.map((b) => <div key={b.key} className="banner container">{tr(b.content, lang)}</div>)}
    <Features />
    <Band />
    <section className="container section">
      <div className="section-head"><p className="kicker">₹1 · ₹10 · ₹100 · ₹300</p><h2>{t("navPricing")}</h2><p>{t("registerSub")}</p></div>
      <PriceCards />
    </section>
    <section className="container section trust">
      {([["trustCalc", "trustCalcBody", "✦"], ["trustPrivacy", "trustPrivacyBody", "◎"], ["trustPay", "trustPayBody", "₹"]] as const).map(([h, b, icon]) =>
        <div key={h} className="trust-item"><span className="trust-icon" aria-hidden="true">{icon}</span><h3>{t(h)}</h3><p>{t(b)}</p></div>)}
    </section>
    <HowSteps />
    <section className="container"><div className="cta"><p className="kicker">Saptara</p><h2>{t("authArtTitle")}</h2><p>{t("registerSub")}</p>
      <div className="row gap center-row wrap">{me ? <Link to="/app" className="btn btn-primary btn-lg">{t("dashboard")} →</Link> : <><Link to="/register" className="btn btn-primary btn-lg">{t("register")} →</Link><Link to="/pricing" className="btn btn-ghost btn-lg">{t("navPricing")}</Link></>}</div></div></section>
    <p className="container disclaimer-line">{t("disclaimerShort")}</p>
  </>;
}

function HowSteps() {
  const { t } = useApp();
  return <section className="container section">
    <div className="section-head"><p className="kicker">1 · 2 · 3 · 4</p><h2>{t("navHow")}</h2></div>
    <ol className="steps">{(["howStep1", "howStep2", "howStep3", "howStep4"] as const).map((k, i) => <li key={k}><span className="step-n">{i + 1}</span>{t(k)}</li>)}</ol>
  </section>;
}

function Page({ title, children, lead }: { title: string; lead?: string; children: React.ReactNode }) {
  useEffect(() => { document.title = `${title} · Saptara`; }, [title]);
  return <div className="container page"><h1>{title}</h1>{lead && <p className="lead">{lead}</p>}{children}</div>;
}

export function About() {
  const { t } = useApp();
  return <Page title={t("navAbout")} lead={t("heroSub")}>
    <div className="prose">
      <p>Saptara brings two family traditions together in one trustworthy place: Jathagam (horoscope) services in the Tamil and Kerala styles, and a private, respectful matrimony service. The name joins <i>sapta</i> (seven) and <i>tara</i> (star): the seven stars, and the seven steps of a wedding.</p>
      <h2>What we stand for</h2>
      <ul><li><b>Calculated, not guessed.</b> Moon, Sun and Lagna positions come from published astronomical algorithms (Meeus), checked against panchangam timings. The ten poruthams follow written rules that our astrologer reviews. AI is only used to explain results in plain language.</li>
        <li><b>Private by default.</b> You choose who sees your profile and photos.</li>
        <li><b>Fair payments.</b> You always see the exact price before paying. Nothing renews without your explicit permission. If we cannot calculate a match from your details, you are not charged.</li>
        <li><b>Respect.</b> Recommendations never rank people by religion, caste, skin colour, income or disability.</li></ul>
      <p className="muted">{t("disclaimerShort")}</p>
    </div>
  </Page>;
}

export function JathagamServices() {
  const { t } = useApp();
  return <Page title={t("navJathagam")} lead={t("trustCalcBody")}>
    <div className="grid-3">
      <Card title={t("birthChart")}><p>{t("chartNote")}</p><Link to="/jathagam/birth-chart" className="btn btn-outline">{t("tryBirthChart")}</Link></Card>
      <Card title={t("dailyHoroscope")}><p>{t("dailyBody")}</p><Link to="/jathagam/daily" className="btn btn-outline">{t("learnMore")}</Link></Card>
      <Card title={t("horoscopeMatching")}><p>{t("matchingBody")}</p><Link to="/jathagam/matching" className="btn btn-outline">{t("learnMore")}</Link></Card>
    </div>
  </Page>;
}

export function DailyInfo() {
  const { t, me } = useApp();
  const { data } = useApi<any[]>("/api/plans");
  const p = data?.find((x) => x.code === "DAILY_PREDICTION");
  return <Page title={t("dailyHoroscope")} lead={t("dailyBody")}>
    <div className="prose">
      <p><b>{p ? rupees(p.pricePaise) : "₹1"} {t("perDay")}.</b> {t("oneDayNote")}</p>
      <p>Your prediction is prepared from your own birth star and Moon sign using two classical methods: <b>Tarabala</b> (the day's star counted from your birth star) and <b>Chandra gochara</b> (the Moon's transit from your Moon sign, including Chandrashtamam days). The same day and star always gives the same prediction. All your purchased predictions stay in your account.</p>
      <ul className="ticks"><li>{t("general")}</li><li>{t("career")}</li><li>{t("finance")}</li><li>{t("family")}</li><li>{t("health")}</li><li>{t("luckyColour")} · {t("luckyNumber")}</li><li>{t("nallaNeram")} · {t("rahuKalam")} · {t("yamagandam")} · {t("chandrashtamam")}</li></ul>
    </div>
    <Link to={me ? "/app/daily" : "/register"} className="btn btn-primary">{t("getStarted")}</Link>
  </Page>;
}

export function MatchingInfo() {
  const { t, me } = useApp();
  return <Page title={t("horoscopeMatching")} lead={t("matchingBody")}>
    <div className="prose">
      <p>Enter the bride's and groom's birth details, or their Rasi and Nakshatra if you already know them. Choose the Tamil or Kerala tradition. We check the details first: <b>if a match cannot be calculated, you are not charged</b>. Each completed analysis is paid for only once, and you can open or download it again at any time.</p>
      <table className="table"><thead><tr><th>{t("porutham")}</th><th>What it looks at</th></tr></thead><tbody>
        {[["Dina", "Day-to-day harmony, from the count between the two stars"], ["Gana", "Temperament (Deva, Manushya, Rakshasa)"], ["Mahendra", "Prosperity and family growth"], ["Sthree Deergha", "Well-being of the bride"], ["Yoni", "Physical compatibility (animal symbolism)"], ["Rasi", "Relationship of the two Moon signs"], ["Rasi Adhipathi", "Friendship of the sign lords"], ["Vasya", "Mutual attraction"], ["Rajju ★", "Considered essential: longevity of the marriage"], ["Vedha ★", "Considered essential: mutually obstructing stars"]].map(([a, b]) => <tr key={a}><td>{a}</td><td>{b}</td></tr>)}
      </tbody></table>
      <p className="muted">{t("disclaimerShort")}</p>
    </div>
    <Link to={me ? "/app/matching/new" : "/register"} className="btn btn-primary">{t("checkMatch")}</Link>
  </Page>;
}

export function BirthChartTool() {
  const { t, lang } = useApp();
  const [f, setF] = useState<any>({ dateOfBirth: "", birthTime: "", place: null });
  const [res, setRes] = useState<any>(null); const [err, setErr] = useState<any>(null); const [busy, setBusy] = useState(false);
  const { data: ref } = useApi<any>("/api/jathagam/reference");
  const fe = fieldErrors(err, t);
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null); setRes(null);
    try { setRes(await api("/api/jathagam/compute", { body: { dateOfBirth: f.dateOfBirth, birthTime: f.birthTime, birthPlace: f.place ? { name: f.place.name, latitude: f.place.latitude, longitude: f.place.longitude, timezone: f.place.timezone } : {} } })); }
    catch (x) { setErr(x); } finally { setBusy(false); }
  };
  return <Page title={t("tryBirthChart")} lead={t("chartNote")}>
    <form className="card form" onSubmit={go}>
      <div className="grid-2">
        <Field label={t("dateOfBirth")} error={fe["bride.dateOfBirth"]}><input className="input" type="date" required value={f.dateOfBirth} onChange={(e) => setF({ ...f, dateOfBirth: e.target.value })} /></Field>
        <Field label={t("birthTime")} error={fe["bride.birthTime"]}><input className="input" type="time" required value={f.birthTime} onChange={(e) => setF({ ...f, birthTime: e.target.value })} /></Field>
      </div>
      <PlacePicker value={f.place} onChange={(p) => setF({ ...f, place: p })} error={fe["bride.birthPlace.latitude"] || fe["bride.birthPlace.name"]} />
      {err && !Object.keys(fe).length && <ErrorBox error={err} />}
      <button className="btn btn-primary" disabled={busy}>{busy ? t("loading") : t("computeChart")}</button>
    </form>
    {res && ref && <ChartResult chart={res} reference={ref} lang={lang} />}
  </Page>;
}

export function ChartResult({ chart, reference, lang }: { chart: any; reference: any; lang: Lang }) {
  const { t } = useApp();
  const nk = (n: number) => reference.nakshatras[n - 1]?.[lang], rs = (n: number) => reference.rasis[n - 1]?.[lang];
  return <Card title={t("birthChart")} className="chart-result">
    <div className="stat-grid">
      <div className="stat"><span className="stat-label">{t("nakshatra")}</span><span className="stat-value" data-testid="chart-nakshatra">{nk(chart.moon.nakshatra)}</span><span className="muted">{t("pada")} {chart.moon.pada}</span></div>
      <div className="stat"><span className="stat-label">{t("rasi")}</span><span className="stat-value">{rs(chart.moon.rasi)}</span></div>
      <div className="stat"><span className="stat-label">{t("lagna")}</span><span className="stat-value">{rs(chart.lagna.rasi)}</span></div>
      <div className="stat"><span className="stat-label">{t("sunSign")}</span><span className="stat-value">{rs(chart.sun.rasi)}</span></div>
    </div>
    <RasiChart chart={chart} reference={reference} lang={lang} />
    {chart.nearBoundary && <Alert kind="warn">{t("nearBoundary")}</Alert>}
    <p className="muted small">Moon {chart.moon.longitude.toFixed(2)}° · Sun {chart.sun.longitude.toFixed(2)}° · Lagna {chart.lagna.longitude.toFixed(2)}° (sidereal, Lahiri {chart.ayanamsa.degrees.toFixed(3)}°)</p>
  </Card>;
}

/** South-Indian style square rasi chart: fixed sign positions, planets placed by sign. */
export function RasiChart({ chart, reference, lang, title }: { chart: any; reference: any; lang: Lang; title?: string }) {
  // grid cells (row, col) for signs 1..12 in the South Indian layout (Meena top-left)
  const pos: Record<number, [number, number]> = { 12: [0, 0], 1: [0, 1], 2: [0, 2], 3: [0, 3], 4: [1, 3], 5: [2, 3], 6: [3, 3], 7: [3, 2], 8: [3, 1], 9: [3, 0], 10: [2, 0], 11: [1, 0] };
  const occupants: Record<number, string[]> = {};
  const add = (r: number, s: string) => (occupants[r] ??= []).push(s);
  if (chart.lagna) add(chart.lagna.rasi, lang === "ta" ? "லக்" : lang === "ml" ? "ലഗ്" : "Asc"); add(chart.moon.rasi, lang === "ta" ? "சந்" : lang === "ml" ? "ചന്ദ്ര" : "Moon"); add(chart.sun.rasi, lang === "ta" ? "சூரி" : lang === "ml" ? "സൂര്യ" : "Sun");
  return <div className="rasi-chart" role="img" aria-label="Rasi chart">
    {Object.entries(pos).map(([sign, [r, c]]) => <div key={sign} className="rasi-cell" style={{ gridRow: r + 1, gridColumn: c + 1 }}>
      <span className="rasi-name">{reference.rasis[Number(sign) - 1][lang].replace(/ \(.*\)/, "")}</span>
      <span className="rasi-occ">{(occupants[Number(sign)] ?? []).join(" · ")}</span></div>)}
    <div className="rasi-center">{title ? <span className="rasi-title">{title}</span> : <img src="/icons/saptara-symbol.svg" alt="" width={60} height={60} />}</div>
  </div>;
}

export function MatrimonyInfo() {
  const { t } = useApp();
  return <Page title={t("navMatrimony")} lead={t("trustPrivacyBody")}>
    <div className="grid-2">
      <Card title={t("legacySearch")}><p>{t("legacyBody")}</p><Link to="/matrimony/legacy-search" className="btn btn-outline">{t("learnMore")}</Link></Card>
      <Card title={t("aiMatrimony")}><p>{t("aiBody")}</p><Link to="/matrimony/ai" className="btn btn-outline">{t("learnMore")}</Link></Card>
    </div>
    <div className="prose"><h2>{t("navHow")}</h2><ol><li>Create a free account and your matrimony profile (bride or groom).</li><li>Our team reviews every profile before it goes live. Verified profiles carry a badge.</li><li>Choose a plan to search, view profiles, shortlist and send interests.</li><li>When an interest is accepted you can message each other on Saptara. Phone numbers are never revealed automatically.</li></ol></div>
  </Page>;
}
export function LegacyInfo() {
  const { t, me } = useApp();
  return <Page title={t("legacySearch")} lead={t("legacyBody")}>
    <ul className="ticks prose"><li>Search bride and groom profiles</li><li>Filter by age, location, education, occupation, height, marital status, mother tongue</li><li>“Match my partner preferences” in one click</li><li>View full profiles (within your privacy rights)</li><li>Save favourites and shortlist profiles</li><li>Send, accept and decline interests, and see sent and received interests</li><li>Message members who accept your interest</li></ul>
    <Link to={me ? "/app/subscription" : "/register"} className="btn btn-primary">{t("buyPlan")}</Link>
  </Page>;
}
export function AiInfo() {
  const { t, me } = useApp();
  return <Page title={t("aiMatrimony")} lead={t("aiBody")}>
    <ul className="ticks prose"><li>Everything in Legacy Search</li><li>Daily personalised recommendations, each with a written reason (“Recommended because of preferred location and matching education preference”)</li><li>Compatibility breakdown on every profile you open</li><li>Profile completeness score and improvement suggestions</li><li>Partner-preference analysis: which preference is narrowing your results the most</li></ul>
    <Alert>{t("aiNoCertainty")}</Alert>
    <Link to={me ? "/app/subscription" : "/register"} className="btn btn-primary">{t("buyPlan")}</Link>
  </Page>;
}
export function Pricing() { const { t } = useApp(); return <Page title={t("navPricing")}><PriceCards /><p className="muted">{t("manualRenewNote")}</p><p className="muted small">Prices include GST. {t("payMethods")}</p></Page>; }
export function HowItWorks() { const { t } = useApp(); return <Page title={t("navHow")}><HowSteps /><div className="prose"><h2>{t("navPricing")}</h2><PriceCards /></div></Page>; }

export function FAQ() {
  const { t, lang } = useApp();
  const { data, loading, error, reload } = useApi<any[]>("/api/content?kind=FAQ");
  return <Page title={t("navFaq")}>
    {loading && <Spinner />}{error && <ErrorBox error={error} onRetry={reload} />}
    <div className="faq">{data?.map((f) => <details key={f.key}><summary>{f.content?.[lang]?.q ?? f.content?.en?.q}</summary><p>{f.content?.[lang]?.a ?? f.content?.en?.a}</p></details>)}</div>
  </Page>;
}

export function Contact() {
  const { t, me } = useApp();
  const [f, setF] = useState({ name: me?.fullName ?? "", email: me?.email ?? "", mobile: me?.mobile ?? "", subject: "", body: "", website: "" });
  const [done, setDone] = useState(false); const [err, setErr] = useState<any>(null); const fe = fieldErrors(err, t);
  const { data: legal } = useApi<any>("/api/legal");
  const send = async (e: React.FormEvent) => { e.preventDefault(); setErr(null); try { await api("/api/contact", { body: { ...f, email: f.email || undefined, mobile: f.mobile || undefined } }); setDone(true); } catch (x) { setErr(x); } };
  return <Page title={t("navContact")}>
    <div className="grid-2">
      {done ? <Alert kind="success">{t("contactThanks")}</Alert> : <form className="card form" onSubmit={send}>
        <Field label={t("name")} error={fe.name}><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid-2"><Field label={t("email")} error={fe.email}><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label={t("mobile")} error={fe.mobile}><input className="input" type="tel" value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} /></Field></div>
        <Field label={t("subject")} error={fe.subject}><input className="input" required value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></Field>
        <Field label={t("yourMessage")} error={fe.body}><textarea className="input" rows={5} required value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
        <input className="hp" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} aria-hidden="true" />
        {err && !Object.keys(fe).length && <ErrorBox error={err} />}
        <button className="btn btn-primary">{t("send")}</button>
      </form>}
      <div className="stack">
      <Card title={t("emailUs")} className="contact-email"><p>{t("emailUsBody")}</p><p><a className="email-link" href={`mailto:${legal?.supportEmail ?? "adminsaptara@gmail.com"}`} data-testid="support-email">✉ {legal?.supportEmail ?? "adminsaptara@gmail.com"}</a></p></Card>
      <Card title={t("grievance")}><p>Under the Digital Personal Data Protection Act, 2023 you can contact our Grievance Officer about how your personal data is handled. We respond within the timelines set by law.</p><p><b>{legal?.grievanceEmail}</b></p><p className="muted">{legal?.company}<br />{legal?.address}</p></Card>
      </div>
    </div>
  </Page>;
}

// ───────── legal (drafts: must be reviewed by Indian counsel before launch) ─────────
function Legal({ title, sections }: { title: string; sections: [string, string][] }) {
  const { t, lang } = useApp();
  const { data: legal } = useApi<any>("/api/legal");
  return <Page title={title}>
    {lang !== "en" && <Alert>{t("legalBinding")}</Alert>}
    <div className="prose legal">{sections.map(([h, b]) => <section key={h}><h2>{h}</h2>{b.split("\n").map((p, i) => <p key={i}>{p.replaceAll("{company}", legal?.company ?? "Saptara").replaceAll("{grievance}", legal?.grievanceEmail ?? "")}</p>)}</section>)}
      <p className="muted">Last updated: November 2026.</p></div>
  </Page>;
}
export const Privacy = () => <Legal title={useApp().t("privacy")} sections={[
  ["Who we are", "{company} (“Saptara”, “we”) operates the Saptara website and app and is the Data Fiduciary for your personal data under the Digital Personal Data Protection Act, 2023 (DPDP Act)."],
  ["What we collect", "Account data: name, e-mail, password (stored only as a one-way hash) or your Google account ID if you sign in with Google, and an optional mobile number.\nAstrology data: gender, date, time and place of birth, and the chart we calculate from them.\nMatrimony data: the profile details and photos you choose to add. Religion, community, income and lifestyle are optional.\nPayment data: order and transaction references, payment method type and status. Card numbers, CVV, UPI PIN and bank passwords are handled by Razorpay and never reach us.\nTechnical data: IP address, device type and security logs."],
  ["Why we use it (purposes)", "To provide the services you ask for: calculating charts, predictions and matching; showing your matrimony profile to members according to your settings; processing payments and issuing invoices; preventing fraud and abuse; and sending service notifications. Marketing messages are sent only if you opt in. Each purpose is recorded separately with your consent, and you can withdraw consent at any time in Privacy settings. Withdrawal is as easy as giving consent."],
  ["Who can see your profile", "You choose who can see your profile and photos: all signed-in members, members with an active plan, only people whose interest you accept, or no one. Optional sensitive details are shown only if you turn them on."],
  ["AI processing", "If you use AI Matrimony Analysis, your structured profile and preference data is used to generate recommendations and suggestions. We do not use religion, caste or community, skin colour, income or disability to rank people. AI outputs are suggestions only."],
  ["Sharing", "We share data only with service providers who process it for us under contract: payment gateway (Razorpay), Google (only if you choose “Continue with Google”), e-mail providers, cloud hosting and AI providers. We do not sell personal data."],
  ["Retention and deletion", "You can delete your account at any time. Your profile is hidden immediately and your personal data is erased 30 days later. Invoices and payment records are kept for the period required by tax law, linked to a pseudonymised identifier."],
  ["Your rights", "You can access, correct and erase your data, withdraw consent, nominate a person to exercise your rights, and raise a grievance. Contact our Grievance Officer at {grievance}. We aim to resolve grievances within the period required by law (at most 90 days). You may also approach the Data Protection Board of India."],
  ["Security", "We use encryption in transit (HTTPS), hashed passwords, access controls with audit logs, and rate limiting against scraping. In the event of a personal data breach we will notify you and the Data Protection Board as required by law."],
  ["Children", "Our services are for adults. Matrimony profiles must meet the legal marriage age (18 for women, 21 for men)."],
]} />;
export const Terms = () => <Legal title={useApp().t("terms")} sections={[
  ["Agreement", "By creating an account you agree to these Terms and our Privacy Policy. You must be at least 18 years old."],
  ["Services", "Saptara provides (a) Jathagam services: birth chart calculation, daily predictions and horoscope matching; and (b) Matrimony services: profiles, search, recommendations and member messaging. Horoscope services are based on traditional beliefs and are not a scientific assessment. They are for general guidance and do not replace professional advice on health, finance, legal or personal matters. Matching scores do not guarantee or predict marital compatibility."],
  ["Prices and payment", "Free enrollment: ₹0. Daily prediction: ₹1 for one calendar day (IST). Horoscope matching: ₹10 per completed analysis. Legacy Search: ₹100 for 30 days. AI Matrimony Analysis: ₹300 for 30 days. Prices include GST and are shown before you pay. Payments are processed by Razorpay. Subscriptions do not renew automatically unless you set up an auto-pay mandate, which you can cancel at any time."],
  ["Member conduct", "Provide true information about yourself; profiles for someone else require their consent. Do not harass, defraud, solicit money, share others' contact details, or scrape the service. We review profiles and may reject, suspend or remove accounts that break these rules. Report concerns using the Report button."],
  ["Content", "You keep ownership of what you upload and give us permission to display it according to your privacy settings. Do not upload photos of other people without their consent."],
  ["Liability", "We take care to calculate results accurately and to verify profiles, but we cannot guarantee the truth of information provided by members. To the extent permitted by law, our liability is limited to the amount you paid for the service in question."],
  ["Governing law", "These Terms are governed by the laws of India. Courts at the operator's registered city have jurisdiction, subject to consumer protection law."],
]} />;
export const Refunds = () => <Legal title={useApp().t("refunds")} sections={[
  ["Matching (₹10)", "You are charged only after the calculation succeeds, and only once per analysis. If birth details are invalid, the calculation is refused before payment. If you were charged but cannot see your result, contact support and we will fix it or refund you in full."],
  ["Daily prediction (₹1)", "A prediction is a one-day digital purchase and is delivered immediately, so it is not refundable once viewed, except for duplicate or erroneous charges."],
  ["Subscriptions (₹100 / ₹300)", "You can cancel automatic renewal at any time; your plan stays active until its end date. If you upgrade from Legacy Search to AI Matrimony, the unused value of Legacy Search is credited against the upgrade. Refund requests for a subscription made within 48 hours of purchase, when the paid features have not been used, will be refunded in full."],
  ["Duplicate or failed payments", "If you are charged twice for the same purchase, the extra payment is refunded automatically. If money left your account but the payment failed, your bank or Razorpay normally reverses it within 5–7 working days."],
  ["How refunds are paid", "Refunds go back to the original payment method through Razorpay. They usually reach you within 5–7 working days, depending on your bank."],
]} />;

export function NotFound() { const { t } = useApp(); return <Page title="404"><p>Page not found.</p><Link to="/" className="btn btn-primary">{t("navHome")}</Link></Page>; }
export { Badge };

/** Public page required by Google Play: how to delete your account and what happens to your data. */
export function DeleteAccountInfo() {
  const { t, me } = useApp();
  return <Page title={t("deleteAccount")}>
    <div className="prose">
      <p>You can delete your Saptara account at any time, from the website or the Android app.</p>
      <ol>
        <li>Log in and open <b>Privacy settings</b>.</li>
        <li>Under <b>Delete account</b>, enter your password (or type DELETE if you joined with Google) and confirm.</li>
      </ol>
      <p>Your matrimony profile is hidden immediately and you are signed out everywhere. Your personal data (profile, photos, birth details, messages, notifications) is permanently erased after 30 days. Payment records and invoices are kept for the period required by Indian tax law, without your name or contact details.</p>
      <p>Cannot log in? Write to us from the <Link to="/contact">Contact</Link> page with the e-mail address on your account and we will delete it for you.</p>
      <p><Link to={me ? "/app/privacy" : "/login?next=/app/privacy"} className="btn btn-primary">{t("deleteAccount")}</Link></p>
    </div>
  </Page>;
}
