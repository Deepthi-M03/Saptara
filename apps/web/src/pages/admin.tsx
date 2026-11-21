// Administrator panel (staff-facing; English UI). Every mutating action is audit-logged on the server.
import React, { useEffect, useState } from "react";
import { api, useApi, useApp, useRouter, Link, match, Card, Alert, ErrorBox, Spinner, Empty, Field, Badge, statusKind, Table, Modal, rupees, fmtDate, fmtDateTime, Logo } from "../core.tsx";
import { LogoutButton } from "./app.tsx";

const DESK = ["ADMIN", "SUPPORT", "MODERATOR"], MONEY = ["ADMIN", "FINANCE"];
const NAV: [string, string, string[]][] = [
  ["/admin", "Overview", MONEY], ["/admin/mail", "Mailbox", ["ADMIN", "SUPPORT"]], ["/admin/review", "Consultation review", ["ADMIN", "SUPPORT"]], ["/admin/users", "Users", DESK], ["/admin/profiles", "Profile moderation", ["ADMIN", "MODERATOR"]], ["/admin/reports", "Reported accounts", ["ADMIN", "MODERATOR"]],
  ["/admin/payments", "Payments & refunds", ["ADMIN", "FINANCE"]], ["/admin/subscriptions", "Subscriptions", ["ADMIN", "FINANCE"]], ["/admin/plans", "Plans & offers", ["ADMIN", "FINANCE"]],
  ["/admin/finance", "Reconciliation & payouts", MONEY], ["/admin/consultations", "Consultations", ["ADMIN", "SUPPORT", "FINANCE"]], ["/admin/astrologers", "Astrologers", ["ADMIN"]],
  ["/admin/jathagam", "Jathagam", DESK], ["/admin/content", "Content", ["ADMIN"]], ["/admin/announcements", "Announcements", ["ADMIN"]], ["/admin/ai", "AI settings", ["ADMIN"]],
  ["/admin/support", "Support & contact", DESK], ["/admin/audit", "Audit log", ["ADMIN"]],
];
export function AdminShell() {
  const { me, loading } = useApp(); const { path, navigate } = useRouter();
  useEffect(() => { if (!loading && !me) navigate(`/login?next=${encodeURIComponent(path)}`, true); }, [loading, me, path, navigate]);
  if (!me) return <Spinner />;
  const STAFF = ["ADMIN", "SUPPORT", "FINANCE", "MODERATOR"];
  if (!me.roles.some((r) => STAFF.includes(r))) return <div className="container page"><Alert kind="error">Administrators only.</Alert><Link to="/app">Back to dashboard</Link></div>;
  const canSee = (to: string) => { const n = NAV.find(([p]) => p === to); return !n || n[2].some((r) => me.roles.includes(r)); };
  const home = NAV.find(([, , roles]) => roles.some((r) => me.roles.includes(r)))?.[0] ?? "/admin/support";
  const routes: [string, React.FC<any>][] = [["/admin/mail", Mailbox], ["/admin/mail/:id", MailThreadView], ["/admin/review", ConsultReview], ["/admin/consultations", ConsultList], ["/admin/consultations/:id", ConsultDetail], ["/admin/astrologers", AstrologersAdmin], ["/admin/finance", Finance],
    ["/admin", canSee("/admin") ? Overview : () => <Redirect to={home} />], ["/admin/users", Users], ["/admin/users/:id", UserDetail], ["/admin/profiles", Profiles], ["/admin/reports", Reports], ["/admin/payments", Payments],
    ["/admin/subscriptions", Subs], ["/admin/plans", Plans], ["/admin/jathagam", Jathagam], ["/admin/content", Content], ["/admin/announcements", Announce], ["/admin/ai", AiSettings], ["/admin/support", Support], ["/admin/audit", Audit]];
  let page: React.ReactNode = <Empty title="Not found" />;
  for (const [p, C] of routes) { const m = match(p, path); if (m) { page = <C {...m} key={path} />; break; } }
  return <div className="dash admin">
    <aside className="dash-nav"><div className="dash-nav-head"><Link to="/admin"><Logo dark /></Link></div><p className="admin-tag">{me.roles.includes("ADMIN") ? "Administrator" : ["SUPPORT", "FINANCE", "MODERATOR"].filter((r) => me.roles.includes(r)).map((r) => r[0] + r.slice(1).toLowerCase()).join(" · ")}</p>
      <nav>{NAV.filter(([, , roles]) => !roles.length || roles.some((r) => me.roles.includes(r))).map(([to, l]) => <Link key={to} to={to} className="dash-link">{l}</Link>)}</nav>
      <div className="dash-nav-foot"><Link to="/app" className="dash-switch" data-testid="to-user-dashboard">← User dashboard</Link></div></aside>
    <div className="dash-main"><header className="dash-top"><span className="dash-hello">Saptara admin</span><LogoutButton /></header><main className="dash-content page-anim" key={path}>{page}</main></div>
  </div>;
}
function Redirect({ to }: { to: string }) { const { navigate } = useRouter(); useEffect(() => navigate(to, true), [to, navigate]); return <Spinner />; }
const H = ({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) => <div className="page-head"><h1>{children}</h1>{actions}</div>;
const Loader = ({ q, children }: { q: { data: any; loading: boolean; error: any; reload: () => void }; children: (d: any) => React.ReactNode }) => q.loading && !q.data ? <Spinner /> : q.error ? <ErrorBox error={q.error} onRetry={q.reload} /> : <>{children(q.data)}</>;
const PRODUCT: Record<string, string> = { DAILY_PREDICTION: "Daily ₹1", MATCH_ANALYSIS: "Matching ₹10", LEGACY_SEARCH: "Legacy ₹100", AI_MATRIMONY: "AI ₹300", CONSULTATION: "Astrologer consultation" };
const FREE_TAG = (o: any) => o.freeReason ? <Badge kind="gold">free · {o.freeReason.toLowerCase()}</Badge> : null;

function Bars({ data, x, y }: { data: any[]; x: string; y: string }) {
  const max = Math.max(1, ...data.map((d) => Number(d[y])));
  return <div className="bars" role="img" aria-label="chart">{data.map((d) => <div key={d[x]} className="bar" title={`${d[x]}: ${rupees(Number(d[y]))}`}><div style={{ height: `${(Number(d[y]) / max) * 100}%` }} /><span>{String(d[x]).slice(-2)}</span></div>)}</div>;
}
function Overview() {
  const q = useApi<any>("/api/admin/stats");
  return <><H>Overview</H><Loader q={q}>{(s) => <>
    <div className="stat-grid">
      <div className="stat"><span className="stat-label">Revenue today</span><span className="stat-value">{rupees(s.revenue.today)}</span></div>
      <div className="stat"><span className="stat-label">Revenue this month</span><span className="stat-value">{rupees(s.revenue.month)}</span></div>
      <div className="stat"><span className="stat-label">Total revenue</span><span className="stat-value">{rupees(s.revenue.total)}</span></div>
      <div className="stat"><span className="stat-label">Refunded</span><span className="stat-value">{rupees(s.refunds.total)}</span><span className="muted">{s.refunds.pending} pending</span></div>
      <div className="stat"><span className="stat-label">Failed orders</span><span className="stat-value">{s.revenue.failed}</span></div>
      <div className="stat"><span className="stat-label">Users</span><span className="stat-value">{s.users.total}</span><span className="muted">{s.users.active} active · {s.users.new7d} new (7d) · {s.users.suspended} suspended · {s.users.verified} verified</span></div>
      <div className="stat"><span className="stat-label">Active subscriptions</span><span className="stat-value">{s.subs.active}</span><span className="muted">Legacy {s.subs.legacy} · AI {s.subs.ai} · expired {s.subs.expired} · cancelled {s.subs.cancelled}</span></div>
      <div className="stat"><span className="stat-label">Moderation queue</span><span className="stat-value">{s.moderation.profilesPending}</span><span className="muted">{s.moderation.photosPending} photos · {s.moderation.reportsOpen} reports · {s.moderation.ticketsOpen + s.moderation.contactOpen} support</span></div>
    </div>
    <div className="grid-2"><Card title="Daily revenue (30 days)">{s.daily.length ? <Bars data={s.daily} x="day" y="paise" /> : <Empty />}</Card>
      <Card title="Revenue by service"><Table cols={[["p", "Service"], ["o", "Orders"], ["r", "Revenue"]]} rows={s.byProduct.map((b: any) => ({ p: PRODUCT[b.productCode], o: b.orders, r: rupees(b.paise) }))} /></Card></div>
    <Card title="Monthly revenue"><Table cols={[["m", "Month"], ["r", "Revenue"]]} rows={s.monthly.map((m: any) => ({ m: m.month, r: rupees(m.paise) }))} /></Card>
    <Card title="Jathagam"><p>{s.jathagam.paidAnalyses} paid analyses · {s.jathagam.predictions} daily predictions sold · {s.jathagam.invalidAttempts} invalid attempts (not charged)</p></Card>
  </>}</Loader></>;
}

function Users() {
  const [q, setQ] = useState(""); const [status, setStatus] = useState(""); const [search, setSearch] = useState("");
  const r = useApi<any[]>(`/api/admin/users?q=${encodeURIComponent(search)}${status ? `&status=${status}` : ""}`, [search, status]);
  return <><H>Users</H><form className="card filters" onSubmit={(e) => { e.preventDefault(); setSearch(q); }}>
    <Field label="Search name, email or mobile"><input className="input" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
    <Field label="Status"><select className="input" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option>{["ACTIVE", "PENDING_VERIFICATION", "SUSPENDED", "DELETION_REQUESTED"].map((s) => <option key={s}>{s}</option>)}</select></Field>
    <button className="btn btn-primary">Search</button></form>
    <Loader q={r}>{(rows) => <Card><p className="muted">{rows[0]?.total ?? 0} users</p><Table cols={[["n", "Name"], ["c", "Contact"], ["s", "Status"], ["r", "Access"], ["p", "Profile"], ["d", "Joined"], ["l", "Last login"]]}
      rows={rows.map((u: any) => ({ n: <Link to={`/admin/users/${u.id}`}>{u.fullName}</Link>, c: <span className="small">{u.email}{u.emailVerified ? " ✓" : ""}{u.mobile && <><br />{u.mobile}</>}</span>, s: <Badge kind={statusKind(u.status)}>{u.status}</Badge>, r: <AccessBadge roles={u.roles} matrimony={u.matrimonyAccess} />, p: u.profileCode ?? "—", d: fmtDate(u.createdAt), l: fmtDateTime(u.lastLoginAt) }))} /></Card>}</Loader></>;
}
function UserDetail({ id }: { id: string }) {
  const { me } = useApp(); const q = useApi<any>(`/api/admin/users/${id}`); const [reason, setReason] = useState(""); const [msg, setMsg] = useState<any>(null);
  const setStatus = async (status: string) => { try { await api(`/api/admin/users/${id}`, { method: "PATCH", body: { status, reason } }); q.reload(); setMsg(<Alert kind="success">Updated</Alert>); } catch (x) { setMsg(<ErrorBox error={x} />); } };
  return <Loader q={q}>{(d) => <><H actions={<Link to="/admin/users" className="btn btn-ghost">Back</Link>}><span className="row gap-s">{d.user.photoUrl && <img className="avatar-sm" src={d.user.photoUrl} alt="" />}{d.user.fullName}</span></H>
    <div className="grid-2"><Card title="Account"><dl className="dl-grid"><div><dt>Status</dt><dd><Badge kind={statusKind(d.user.status)}>{d.user.status}</Badge></dd></div><div><dt>Mobile</dt><dd>{d.user.mobile} {d.user.mobileVerifiedAt && "✓"}</dd></div><div><dt>Email</dt><dd>{d.user.email} {d.user.emailVerifiedAt && "✓"}</dd></div><div><dt>Joined</dt><dd>{fmtDateTime(d.user.createdAt)}</dd></div><div><dt>Profile</dt><dd>{d.profile ? `${d.profile.publicCode} (${d.profile.status})` : "—"}</dd></div></dl>
      {me!.roles.some((r) => r === "ADMIN" || r === "MODERATOR") && <><Field label="Reason (required, saved in audit log)"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <div className="row gap-s">{d.user.status !== "SUSPENDED" ? <button className="btn btn-danger" disabled={reason.length < 3} onClick={() => setStatus("SUSPENDED")}>Suspend</button> : <button className="btn btn-primary" disabled={reason.length < 3} onClick={() => setStatus("ACTIVE")}>Reactivate</button>}</div></>}{msg}</Card>
      {me!.roles.includes("ADMIN") && (d.roles.includes("ASTROLOGER") && d.astrologer ? <Card title="Access" className="access-card astro-access">
        <div className="access-option on"><span aria-hidden="true">☾</span><span><b>Astrologer</b><small>Uses only the astrologer desk: sees questions assigned to them (member shown by alias) and replies. No Jathagam, matrimony, search or other member pages.</small></span></div>
        <p className="small">{d.astrologer.displayName} · <Badge kind={statusKind(d.astrologer.status)}>{d.astrologer.status}</Badge> · fee {rupees(d.astrologer.feePaise)} · {d.astrologer.ratingCount ? `${(d.astrologer.ratingSum / d.astrologer.ratingCount).toFixed(1)}★ (${d.astrologer.ratingCount})` : "no ratings yet"}</p>
        <p className="muted small">To end this, suspend the astrologer on the <Link to="/admin/astrologers">Astrologers</Link> page — the account then becomes a normal member again.</p>
      </Card> : <AccessCard userId={id} self={id === me!.id} matrimony={d.user.matrimonyAccess} roles={d.roles} onDone={q.reload} />)}</div>
    {me!.roles.includes("ADMIN") && <div className="grid-2"><GrantCard userId={id} credits={d.credits} onDone={q.reload} /><CouponCard userId={id} coupons={d.coupons ?? []} onDone={q.reload} /></div>}
    <Card title="Subscriptions"><Table cols={[["p", "Plan"], ["s", "Status"], ["e", "Expires"], ["a", "Auto-renew"]]} rows={d.subscriptions.map((s: any) => ({ p: s.planCode, s: s.status, e: fmtDate(s.expiresAt), a: s.autoRenew ? "on" : "off" }))} /></Card>
    <Card title="Orders"><Table cols={[["d", "Date"], ["p", "Product"], ["a", "Amount"], ["s", "Status"]]} rows={d.orders.map((o: any) => ({ d: fmtDateTime(o.createdAt), p: PRODUCT[o.productCode], a: rupees(o.amountPaise), s: <Badge kind={statusKind(o.status)}>{o.status}</Badge> }))} /></Card>
    <Card title="Recent sessions (activity)"><Table cols={[["d", "Signed in"], ["ip", "IP"], ["p", "Platform"], ["r", "Revoked"]]} rows={d.sessions.map((s: any) => ({ d: fmtDateTime(s.createdAt), ip: s.ip, p: s.platform, r: s.revokedAt ? fmtDateTime(s.revokedAt) : "—" }))} /></Card>
    {d.reportsAgainst.length > 0 && <Card title="Reports against this member"><Table cols={[["r", "Reason"], ["s", "Status"], ["d", "Date"]]} rows={d.reportsAgainst.map((r: any) => ({ r: r.reason, s: r.status, d: fmtDate(r.createdAt) }))} /></Card>}
  </>}</Loader>;
}

function AccessBadge({ roles, matrimony }: { roles: string[]; matrimony: boolean }) {
  const staff = ["ADMIN", "SUPPORT", "FINANCE", "MODERATOR"].filter((r) => roles.includes(r));
  if (roles.includes("ASTROLOGER") && !staff.length) return <Badge kind="purple">☾ Astrologer</Badge>;
  return <span className="row gap-s wrap">{matrimony || roles.includes("ADMIN") ? <Badge kind="purple">General + Matrimony</Badge> : <Badge>General</Badge>}{staff.map((r) => <Badge key={r} kind="gold">{r === "ADMIN" ? "Admin" : r[0] + r.slice(1).toLowerCase()}</Badge>)}</span>;
}

/** Access level: General user (Jathagam only, no matrimony pages) or General + Matrimony; plus administrator. */
const STAFF_ROLES: [string, string, string][] = [
  ["SUPPORT", "Support", "Answers member queries and tickets, reviews astrologer conversations. No payments or settings."],
  ["FINANCE", "Finance", "Views payments, cash transactions, reconciliation and astrologer payouts. Cannot refund or change settings."],
  ["ADMIN", "Administrator", "Full access to everything, including refunds, roles and settings. Give only to trusted people; uses services free."],
];
function AccessCard({ userId, self, matrimony, roles, onDone }: { userId: string; self: boolean; matrimony: boolean; roles: string[]; onDone: () => void }) {
  const init = () => ({ matrimony, staff: STAFF_ROLES.map(([r]) => r).filter((r) => roles.includes(r)) });
  const [f, setF] = useState(init); const [msg, setMsg] = useState<any>(null); const [busy, setBusy] = useState(false);
  useEffect(() => setF(init()), [matrimony, roles.join()]);
  const changed = f.matrimony !== matrimony || f.staff.slice().sort().join() !== init().staff.slice().sort().join();
  const save = async () => {
    setBusy(true); setMsg(null);
    try { await api(`/api/admin/users/${userId}/access`, { method: "PUT", body: { matrimony: f.matrimony, roles: f.staff } }); setMsg(<Alert kind="success">Access updated.</Alert>); onDone(); }
    catch (x) { setMsg(<ErrorBox error={x} />); } finally { setBusy(false); }
  };
  const toggle = (r: string, on: boolean) => setF({ ...f, staff: on ? [...f.staff, r] : f.staff.filter((x) => x !== r) });
  return <Card title="Access" className="access-card">
    <div className="access-options" role="radiogroup" aria-label="Access level">
      <label className={`access-option${!f.matrimony ? " on" : ""}`}><input type="radio" name="access" checked={!f.matrimony} onChange={() => setF({ ...f, matrimony: false })} data-testid="access-general" />
        <span><b>General user</b><small>Jathagam, daily predictions, matching and astrologers. No matrimony pages.</small></span></label>
      <label className={`access-option${f.matrimony ? " on" : ""}`}><input type="radio" name="access" checked={f.matrimony} onChange={() => setF({ ...f, matrimony: true })} data-testid="access-matrimony" />
        <span><b>General + Matrimony</b><small>Everything above, plus matrimony profile, search, interests and plans.</small></span></label>
    </div>
    <h3 className="small-head">Staff roles</h3>
    <div className="role-checks">{STAFF_ROLES.map(([r, label, help]) => <label key={r} className={`role-check${f.staff.includes(r) ? " on" : ""}`}>
      <input type="checkbox" checked={f.staff.includes(r)} disabled={self && r === "ADMIN"} onChange={(e) => toggle(r, e.target.checked)} data-testid={`role-${r.toLowerCase()}`} />
      <span><b>{label}</b><small>{help}</small></span></label>)}</div>
    {roles.includes("ASTROLOGER") && <p className="small"><Badge kind="purple">☾ Approved astrologer</Badge> <Link to="/admin/astrologers">manage on the Astrologers page</Link></p>}
    {self && <p className="muted small">You cannot remove your own administrator access.</p>}
    <button className="btn btn-primary" disabled={!changed || busy} onClick={save} data-testid="access-save">{busy ? "Saving…" : "Save access"}</button>{msg}
  </Card>;
}

/** Give a member free access: N free uses, or free for a number of days and/or hours. */
function GrantCard({ userId, credits, onDone }: { userId: string; credits: any[]; onDone: () => void }) {
  const [f, setF] = useState({ product: "LEGACY_SEARCH", mode: "days", uses: "1", days: "7", hours: "0", reason: "" }); const [msg, setMsg] = useState<any>(null); const [busy, setBusy] = useState(false);
  const monthly = f.product === "LEGACY_SEARCH" || f.product === "AI_MATRIMONY";
  const mode = monthly && f.mode === "uses" ? "days" : f.mode;
  const give = async () => {
    setBusy(true); setMsg(null);
    const body: any = { product: f.product, reason: f.reason };
    if (mode === "uses") body.uses = +f.uses; else { if (+f.days > 0) body.days = +f.days; if (+f.hours > 0) body.hours = +f.hours; }
    try { await api(`/api/admin/users/${userId}/grant`, { body }); setMsg(<Alert kind="success">Free access given. The member has been notified.</Alert>); onDone(); }
    catch (x) { setMsg(<ErrorBox error={x} />); } finally { setBusy(false); }
  };
  return <Card title="✦ Give free access" className="grant-card">
    <Field label="Service"><select className="input" value={f.product} onChange={(e) => setF({ ...f, product: e.target.value })}>{Object.entries(PRODUCT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
    <div className="seg" role="radiogroup" aria-label="Free for">
      {!monthly && <button type="button" className={mode === "uses" ? "on" : ""} onClick={() => setF({ ...f, mode: "uses" })}>Number of uses</button>}
      <button type="button" className={mode !== "uses" ? "on" : ""} onClick={() => setF({ ...f, mode: "days" })}>Days / hours</button>
    </div>
    {mode === "uses" ? <Field label="Free uses"><input className="input" type="number" min={1} value={f.uses} onChange={(e) => setF({ ...f, uses: e.target.value })} /></Field>
      : <div className="grid-2"><Field label="Days"><input className="input" type="number" min={0} value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} data-testid="grant-days" /></Field>
        <Field label="Hours"><input className="input" type="number" min={0} max={8760} value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} data-testid="grant-hours" /></Field></div>}
    {mode !== "uses" && !monthly && <p className="muted small">The member can use this service as often as they like until the time runs out.</p>}
    <Field label="Reason (saved in audit log)"><input className="input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="Loyal member for 1 year" /></Field>
    <button className="btn btn-gold" disabled={busy || f.reason.length < 3} onClick={give} data-testid="grant-free">Give free access</button>{msg}
    {credits?.length > 0 && <Table cols={[["p", "Service"], ["r", "Uses left"], ["e", "Until"], ["w", "Why"]]} rows={credits.map((c: any) => ({ p: PRODUCT[c.productCode], r: c.remaining >= 10000 ? "Unlimited" : c.remaining, e: c.expiresAt ? fmtDateTime(c.expiresAt) : "—", w: c.reason }))} />}
  </Card>;
}

/** Gift coupon worth a fixed ₹ amount for this member only; applied automatically at their next payment. */
function CouponCard({ userId, coupons, onDone }: { userId: string; coupons: any[]; onDone: () => void }) {
  const [f, setF] = useState({ amount: "10", product: "ANY", validDays: "90", note: "" }); const [msg, setMsg] = useState<any>(null); const [busy, setBusy] = useState(false);
  const give = async () => {
    setBusy(true); setMsg(null);
    try { const r = await api(`/api/admin/users/${userId}/coupon`, { body: { amountRupees: +f.amount, product: f.product, validDays: +f.validDays, note: f.note || undefined } }); setMsg(<Alert kind="success">Coupon {r.code} worth ₹{f.amount} given. The member has been notified.</Alert>); onDone(); }
    catch (x) { setMsg(<ErrorBox error={x} />); } finally { setBusy(false); }
  };
  const cancel = async (code: string) => { try { await api(`/api/admin/coupons/${code}`, { method: "DELETE" }); onDone(); } catch (x) { setMsg(<ErrorBox error={x} />); } };
  const state = (c: any) => !c.isActive ? <Badge>cancelled</Badge> : c.redeemed >= (c.maxRedemptions ?? 1) ? <Badge kind="ok">used</Badge> : new Date(c.validUntil) < new Date() ? <Badge>expired</Badge> : <Badge kind="gold">available</Badge>;
  return <Card title="🎁 Give a coupon (₹)" className="grant-card">
    <div className="amount-chips">{["10", "20", "50", "100"].map((a) => <button key={a} type="button" className={f.amount === a ? "on" : ""} onClick={() => setF({ ...f, amount: a })}>₹{a}</button>)}
      <label className="amount-other">₹<input className="input" type="number" min={1} max={5000} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} aria-label="Coupon amount in rupees" data-testid="coupon-amount" /></label></div>
    <div className="grid-2">
      <Field label="Can be used for"><select className="input" value={f.product} onChange={(e) => setF({ ...f, product: e.target.value })}><option value="ANY">Any service</option>{Object.entries(PRODUCT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Valid for (days)"><input className="input" type="number" min={1} value={f.validDays} onChange={(e) => setF({ ...f, validDays: e.target.value })} /></Field></div>
    <Field label="Note (optional, shown to admins)"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Festival gift" /></Field>
    <p className="muted small">Single use. Taken off the member's next payment automatically; if the coupon covers the whole price, it's free.</p>
    <button className="btn btn-gold" disabled={busy || !(+f.amount >= 1)} onClick={give} data-testid="give-coupon">Give ₹{f.amount || 0} coupon</button>{msg}
    {coupons.length > 0 && <Table cols={[["c", "Code"], ["a", "Value"], ["p", "For"], ["u", "Valid until"], ["s", "Status"], ["x", ""]]} rows={coupons.map((c: any) => ({ c: <code>{c.code}</code>, a: c.amountOffPaise ? rupees(c.amountOffPaise) : `${c.percentOff}%`, p: c.appliesTo?.length ? c.appliesTo.map((x: string) => PRODUCT[x]).join(", ") : "Any", u: fmtDate(c.validUntil), s: state(c), x: c.isActive && c.redeemed < (c.maxRedemptions ?? 1) ? <button className="link small danger" onClick={() => cancel(c.code)}>Cancel</button> : null }))} />}
  </Card>;
}

function Profiles() {
  const [status, setStatus] = useState("PENDING_REVIEW"); const q = useApi<any[]>(`/api/admin/profiles?status=${status}`, [status]);
  const [reason, setReason] = useState<Record<string, string>>({}); const [err, setErr] = useState<any>(null);
  const act = async (id: string, action: string) => { setErr(null); try { await api(`/api/admin/profiles/${id}/moderate`, { body: { action, reason: reason[id] || undefined } }); q.reload(); } catch (x) { setErr(x); } };
  const photo = async (id: string, action: string) => { await api(`/api/admin/photos/${id}`, { body: { action } }); q.reload(); };
  return <><H>Profile moderation</H><div className="row gap-s wrap">{["PENDING_REVIEW", "APPROVED", "REJECTED", "SUSPENDED"].map((s) => <button key={s} className={`btn btn-sm ${s === status ? "btn-primary" : "btn-ghost"}`} onClick={() => setStatus(s)}>{s}</button>)}</div>{err && <ErrorBox error={err} />}
    <Loader q={q}>{(rows) => rows.length === 0 ? <Empty title="Queue is empty" /> : rows.map((p: any) => <Card key={p.id} title={<>{p.displayName} <span className="muted">{p.publicCode}</span></>}>
      <div className="grid-2"><dl className="dl-grid"><div><dt>Account name</dt><dd>{p.fullName}</dd></div><div><dt>Gender / DOB</dt><dd>{p.gender} · {p.dateOfBirth}</dd></div><div><dt>Mobile</dt><dd>{p.mobile} {p.mobileVerified ? "✓ verified" : "not verified"}</dd></div><div><dt>Location</dt><dd>{p.district}, {p.state}</dd></div><div><dt>Education / work</dt><dd>{p.qualification} · {p.occupation}</dd></div><div><dt>Open reports</dt><dd>{p.openReports}</dd></div></dl>
        <div><p className="pre small">{p.aboutMe}</p><div className="photo-grid small">{p.photos.map((ph: any) => <figure key={ph.id}><img src={ph.url} alt="" /><figcaption><Badge kind={statusKind(ph.status)}>{ph.status}</Badge>{ph.status !== "APPROVED" && <button className="link small" onClick={() => photo(ph.id, "APPROVE")}>approve</button>}<button className="link small danger" onClick={() => photo(ph.id, "REJECT")}>reject</button></figcaption></figure>)}</div></div></div>
      <div className="row gap-s wrap"><input className="input" placeholder="Reason (for reject / suspend / remove)" value={reason[p.id] ?? ""} onChange={(e) => setReason({ ...reason, [p.id]: e.target.value })} />
        <button className="btn btn-primary btn-sm" onClick={() => act(p.id, "APPROVE")} data-testid={`approve-${p.publicCode}`}>Approve</button><button className="btn btn-gold btn-sm" onClick={() => act(p.id, "VERIFY")}>Approve + verify</button>
        <button className="btn btn-ghost btn-sm" onClick={() => act(p.id, "REJECT")}>Reject</button><button className="btn btn-ghost btn-sm" onClick={() => act(p.id, "SUSPEND")}>Suspend</button><button className="btn btn-danger btn-sm" onClick={() => act(p.id, "REMOVE")}>Remove (fraud)</button></div>
    </Card>)}</Loader></>;
}
function Reports() {
  const q = useApi<any[]>("/api/admin/reports"); const [res, setRes] = useState<Record<string, string>>({});
  const set = async (id: string, status: string) => { await api(`/api/admin/reports/${id}`, { body: { status, resolution: res[id] || undefined } }); q.reload(); };
  return <><H>Reported accounts & complaints</H><Loader q={q}>{(rows) => <Card><Table cols={[["d", "Date"], ["p", "Profile"], ["r", "Reason"], ["by", "Reporter"], ["s", "Status"], ["a", "Action"]]} rows={rows.map((r: any) => ({ d: fmtDate(r.createdAt), p: <>{r.displayName} <span className="muted">{r.publicCode} ({r.profileStatus})</span></>, r: <><b>{r.reason}</b><br /><span className="small">{r.details}</span></>, by: r.reporterName, s: <Badge kind={statusKind(r.status)}>{r.status}</Badge>,
    a: <div className="row gap-s wrap"><input className="input" placeholder="Resolution note" value={res[r.id] ?? ""} onChange={(e) => setRes({ ...res, [r.id]: e.target.value })} /><button className="btn btn-sm btn-ghost" onClick={() => set(r.id, "UNDER_REVIEW")}>Review</button><button className="btn btn-sm btn-primary" onClick={() => set(r.id, "ACTION_TAKEN")}>Action taken</button><button className="btn btn-sm btn-ghost" onClick={() => set(r.id, "DISMISSED")}>Dismiss</button></div> }))} /><p className="muted small">To suspend or remove a profile use Profile moderation (status SUSPENDED).</p></Card>}</Loader></>;
}

function Payments() {
  const [f, setF] = useState({ q: "", status: "", product: "", method: "", from: "", to: "" }); const [applied, setApplied] = useState(f);
  const qs = new URLSearchParams(Object.entries(applied).filter(([, v]) => v)).toString();
  const q = useApi<any[]>(`/api/admin/payments?${qs}`, [qs]); const [open, setOpen] = useState<string | null>(null);
  return <><H actions={<a className="btn btn-outline" href={`/api/admin/payments.csv?${qs}`}>Export CSV</a>}>Payments</H>
    <form className="card filters" onSubmit={(e) => { e.preventDefault(); setApplied(f); }}>
      <Field label="Search (order/payment ID, email, mobile)"><input className="input" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></Field>
      <Field label="Status"><select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">All</option>{["PAID", "FAILED", "CREATED", "ATTEMPTED", "EXPIRED", "REFUNDED", "PARTIALLY_REFUNDED"].map((s) => <option key={s}>{s}</option>)}</select></Field>
      <Field label="Service"><select className="input" value={f.product} onChange={(e) => setF({ ...f, product: e.target.value })}><option value="">All</option>{Object.entries(PRODUCT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Method"><select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option value="">All</option>{["upi", "card", "netbanking", "wallet"].map((s) => <option key={s}>{s}</option>)}</select></Field>
      <Field label="From"><input className="input" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
      <Field label="To"><input className="input" type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
      <button className="btn btn-primary">Filter</button></form>
    <Loader q={q}>{(rows) => <Card><Table cols={[["d", "Date"], ["u", "Customer"], ["p", "Service"], ["a", "Amount"], ["m", "Method"], ["s", "Status"], ["x", ""]]} rows={rows.map((o: any) => ({ d: fmtDateTime(o.createdAt), u: <span className="small">{o.fullName}<br />{o.mobile ?? o.email}</span>, p: <>{PRODUCT[o.productCode]} {FREE_TAG(o)}</>, a: <>{rupees(o.amountPaise)}{o.refundedPaise > 0 && <><br /><span className="small">−{rupees(o.refundedPaise)} refunded</span></>}</>, m: o.method ?? "—", s: <Badge kind={statusKind(o.status)}>{o.status}</Badge>, x: <button className="link" onClick={() => setOpen(o.id)} data-testid="payment-details">Details</button> }))} /></Card>}</Loader>
    {open && <PaymentDetail id={open} onClose={() => { setOpen(null); q.reload(); }} />}</>;
}
function PaymentDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const isAdmin = useApp().me!.roles.includes("ADMIN");
  const q = useApi<any>(`/api/admin/payments/${id}`); const [amt, setAmt] = useState(""); const [reason, setReason] = useState(""); const [msg, setMsg] = useState<any>(null); const [busy, setBusy] = useState(false);
  const refund = async () => { setBusy(true); setMsg(null); try { await api(`/api/admin/payments/${id}/refund`, { body: { amountPaise: Math.round(Number(amt) * 100), reason } }); setMsg(<Alert kind="success">Refund requested</Alert>); q.reload(); } catch (x) { setMsg(<ErrorBox error={x} />); } finally { setBusy(false); } };
  return <Modal title="Payment details" onClose={onClose}><Loader q={q}>{(d) => <>
    <dl className="dl-grid"><div><dt>Order</dt><dd className="small">{d.order.id}<br />{d.order.gatewayOrderId}</dd></div><div><dt>Customer</dt><dd>{d.order.fullName}</dd></div><div><dt>Amount</dt><dd>{rupees(d.order.amountPaise)} (list {rupees(d.order.listPricePaise)}, credit {rupees(d.order.creditPaise)})</dd></div><div><dt>Status</dt><dd>{d.order.status}</dd></div><div><dt>Invoice</dt><dd>{d.invoice ? <a href={`/api/admin/invoices/${d.invoice.id}`} target="_blank" rel="noopener">{d.invoice.number}</a> : "—"}</dd></div></dl>
    <h3>Transactions</h3><Table cols={[["id", "Payment ID"], ["s", "Status"], ["m", "Method"], ["a", "Amount"], ["v", "Sig."], ["e", "Error"]]} rows={d.transactions.map((t: any) => ({ id: <span className="small">{t.gatewayPaymentId}</span>, s: t.status, m: `${t.method ?? ""} ${t.vpaMasked ?? ""}${t.cardLast4 ? " ••" + t.cardLast4 : ""}`, a: rupees(t.amountPaise), v: t.signatureVerified ? "✓" : "—", e: t.errorDescription ?? "" }))} />
    <h3>Refunds</h3><Table cols={[["a", "Amount"], ["s", "Status"], ["r", "Reason"], ["d", "Date"]]} rows={d.refunds.map((r: any) => ({ a: rupees(r.amountPaise), s: r.status, r: r.reason, d: fmtDateTime(r.createdAt) }))} empty={<p className="muted">None</p>} />
    <h3>Webhooks</h3><Table cols={[["t", "Event"], ["v", "Signature"], ["p", "Processed"]]} rows={d.webhooks.map((w: any) => ({ t: w.eventType, v: w.signatureOk ? "✓" : "✗", p: w.processedAt ? fmtDateTime(w.processedAt) : w.error ?? "—" }))} empty={<p className="muted">None</p>} />
    {isAdmin && d.transactions.some((t: any) => t.status === "CAPTURED") && <><h3>Issue refund</h3><div className="row gap-s wrap"><input className="input" type="number" step="0.01" placeholder="Amount ₹" value={amt} onChange={(e) => setAmt(e.target.value)} aria-label="Refund amount" /><input className="input" placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Refund reason" /><button className="btn btn-danger" disabled={busy || !amt || reason.length < 3} onClick={refund} data-testid="issue-refund">Refund via Razorpay</button></div></>}
    {msg}</>}</Loader></Modal>;
}
function Subs() {
  const [status, setStatus] = useState(""); const q = useApi<any[]>(`/api/admin/subscriptions${status ? `?status=${status}` : ""}`, [status]);
  return <><H>Subscriptions</H><div className="row gap-s">{["", "ACTIVE", "EXPIRED", "CANCELLED", "UPGRADED"].map((s) => <button key={s} className={`btn btn-sm ${s === status ? "btn-primary" : "btn-ghost"}`} onClick={() => setStatus(s)}>{s || "All"}</button>)}</div>
    <Loader q={q}>{(rows) => <Card><Table cols={[["u", "Member"], ["p", "Plan"], ["s", "Status"], ["a", "Start"], ["e", "Expiry"], ["r", "Auto-renew"]]} rows={rows.map((s: any) => ({ u: <span className="small">{s.fullName}<br />{s.mobile ?? s.email}</span>, p: PRODUCT[s.planCode], s: <Badge kind={statusKind(s.status)}>{s.status}</Badge>, a: fmtDate(s.startsAt), e: fmtDate(s.expiresAt), r: s.autoRenew ? "on" : "off" }))} /></Card>}</Loader></>;
}
function Plans() {
  const plans = useApi<any[]>("/api/admin/plans"); const discounts = useApi<any[]>("/api/admin/discounts");
  const [prices, setPrices] = useState<Record<string, string>>({}); const [msg, setMsg] = useState<any>(null);
  const [d, setD] = useState({ code: "", percentOff: "", amountOff: "", appliesTo: [] as string[], maxRedemptions: "", validFrom: "", validUntil: "" });
  const savePrice = async (code: string, isActive?: boolean) => { try { await api(`/api/admin/plans/${code}`, { method: "PUT", body: { pricePaise: Math.round(Number(prices[code] ?? plans.data!.find((p) => p.code === code).pricePaise / 100) * 100), ...(isActive !== undefined ? { isActive } : {}) } }); plans.reload(); setMsg(<Alert kind="success">Saved</Alert>); } catch (x) { setMsg(<ErrorBox error={x} />); } };
  const addCode = async (e: React.FormEvent) => { e.preventDefault(); try { await api("/api/admin/discounts", { body: { code: d.code, percentOff: d.percentOff ? +d.percentOff : undefined, amountOffPaise: d.amountOff ? Math.round(+d.amountOff * 100) : undefined, appliesTo: d.appliesTo, maxRedemptions: d.maxRedemptions ? +d.maxRedemptions : undefined, validFrom: d.validFrom, validUntil: d.validUntil } }); discounts.reload(); } catch (x) { setMsg(<ErrorBox error={x} />); } };
  return <><H>Plans, pricing & offers</H>{msg}
    <Loader q={plans}>{(rows) => <Card title="Pricing"><Table cols={[["c", "Plan"], ["b", "Billing"], ["p", "Price (₹)"], ["a", "Active"], ["x", ""]]} rows={rows.map((p: any) => ({ c: PRODUCT[p.code], b: p.billingType + (p.periodDays ? ` · ${p.periodDays}d` : ""), p: <input className="input" type="number" min={1} step="1" style={{ width: 100 }} value={prices[p.code] ?? p.pricePaise / 100} onChange={(e) => setPrices({ ...prices, [p.code]: e.target.value })} aria-label={`${p.code} price`} />, a: <input type="checkbox" checked={p.isActive} onChange={(e) => savePrice(p.code, e.target.checked)} aria-label="active" />, x: <button className="btn btn-sm btn-primary" onClick={() => savePrice(p.code)}>Save</button> }))} /><p className="muted small">Price changes apply to new orders only and are audit-logged.</p></Card>}</Loader>
    <Card title="Offer codes"><form className="filters" onSubmit={addCode}>
      <Field label="Code"><input className="input" required value={d.code} onChange={(e) => setD({ ...d, code: e.target.value.toUpperCase() })} /></Field>
      <Field label="% off (100 = free)"><input className="input" type="number" min={1} max={100} value={d.percentOff} onChange={(e) => setD({ ...d, percentOff: e.target.value, amountOff: "" })} /></Field>
      <Field label="or ₹ off"><input className="input" type="number" min={1} value={d.amountOff} onChange={(e) => setD({ ...d, amountOff: e.target.value, percentOff: "" })} /></Field>
      <Field label="Max uses"><input className="input" type="number" min={1} value={d.maxRedemptions} onChange={(e) => setD({ ...d, maxRedemptions: e.target.value })} /></Field>
      <Field label="Valid from"><input className="input" type="date" required value={d.validFrom} onChange={(e) => setD({ ...d, validFrom: e.target.value })} /></Field>
      <Field label="Valid until"><input className="input" type="date" required value={d.validUntil} onChange={(e) => setD({ ...d, validUntil: e.target.value })} /></Field>
      <fieldset className="checks"><legend>Applies to (none = all)</legend>{Object.entries(PRODUCT).map(([k, v]) => <label key={k} className="check"><input type="checkbox" checked={d.appliesTo.includes(k)} onChange={(e) => setD({ ...d, appliesTo: e.target.checked ? [...d.appliesTo, k] : d.appliesTo.filter((x) => x !== k) })} /> {v}</label>)}</fieldset>
      <button className="btn btn-primary">Create</button></form>
      <Loader q={discounts}>{(rows) => <Table cols={[["c", "Code"], ["o", "Offer"], ["a", "Applies to"], ["u", "Used"], ["v", "Valid"], ["s", "Active"]]} rows={rows.map((x: any) => ({ c: x.code, o: x.percentOff ? `${x.percentOff}%` : rupees(x.amountOffPaise), a: x.appliesTo?.length ? x.appliesTo.map((k: string) => PRODUCT[k]).join(", ") : "All", u: `${x.redeemed}${x.maxRedemptions ? " / " + x.maxRedemptions : ""}`, v: `${fmtDate(x.validFrom)} – ${fmtDate(x.validUntil)}`, s: <input type="checkbox" checked={x.isActive} onChange={async (e) => { await api(`/api/admin/discounts/${x.code}`, { method: "PATCH", body: { isActive: e.target.checked } }); discounts.reload(); }} aria-label="active" /> }))} />}</Loader></Card></>;
}
function Jathagam() {
  const [status, setStatus] = useState(""); const q = useApi<any[]>(`/api/admin/analyses${status ? `?status=${status}` : ""}`, [status]); const p = useApi<any[]>("/api/admin/predictions");
  return <><H>Jathagam</H><div className="row gap-s">{["", "PAID", "AWAITING_PAYMENT", "INVALID_INPUT"].map((s) => <button key={s} className={`btn btn-sm ${s === status ? "btn-primary" : "btn-ghost"}`} onClick={() => setStatus(s)}>{s || "All"}</button>)}</div>
    <Loader q={q}>{(rows) => <Card title="Matching analyses"><Table cols={[["d", "Date"], ["u", "Member"], ["c", "Couple"], ["t", "Tradition"], ["s", "Status"], ["sc", "Score"]]} rows={rows.map((a: any) => ({ d: fmtDateTime(a.createdAt), u: a.fullName, c: `${a.bride ?? "—"} ♡ ${a.groom ?? "—"}`, t: a.tradition, s: <Badge kind={statusKind(a.status)}>{a.status}{a.errorCode ? ` (${a.errorCode})` : ""}</Badge>, sc: a.score ?? "—" }))} /></Card>}</Loader>
    <Loader q={p}>{(rows) => <Card title="Daily predictions sold"><Table cols={[["d", "Day"], ["n", "Sold"]]} rows={rows.map((r: any) => ({ d: r.day, n: r.sold }))} /></Card>}</Loader>
    <Card title="Rules & templates"><p className="muted">Porutham rules live in <code>packages/astro-engine/src/rules.ts</code> and are documented in <code>docs/ASTROLOGY_RULES.md</code>; every analysis stores the engine version used. Daily prediction texts are templates in <code>packages/astro-engine/src/daily.ts</code> (en/ta/ml). Changes go through code review so results stay reproducible.</p></Card></>;
}
function Content() {
  const q = useApi<any[]>("/api/admin/content"); const [edit, setEdit] = useState<any>(null); const [err, setErr] = useState<any>(null);
  const save = async () => { setErr(null); try { await api(`/api/admin/content/${edit.key}`, { method: "PUT", body: { kind: edit.kind, published: edit.published, sortOrder: +edit.sortOrder || 0, content: edit.content } }); setEdit(null); q.reload(); } catch (x) { setErr(x); } };
  const isFaq = edit?.kind === "FAQ";
  return <><H actions={<div className="row gap-s"><button className="btn btn-primary" onClick={() => setEdit({ key: "", kind: "FAQ", published: true, sortOrder: 0, content: { en: { q: "", a: "" }, ta: { q: "", a: "" }, ml: { q: "", a: "" } } })}>New FAQ</button><button className="btn btn-outline" onClick={() => setEdit({ key: "", kind: "BANNER", published: true, sortOrder: 0, content: { en: "", ta: "", ml: "" } })}>New banner</button></div>}>Content</H>
    <Loader q={q}>{(rows) => <Card><Table cols={[["k", "Key"], ["t", "Type"], ["p", "Published"], ["x", ""]]} rows={rows.map((c: any) => ({ k: c.key, t: c.kind, p: c.published ? "yes" : "no", x: <div className="row gap-s"><button className="link" onClick={() => setEdit(c)}>Edit</button><button className="link danger" onClick={async () => { if (confirm("Delete?")) { await api(`/api/admin/content/${c.key}`, { method: "DELETE" }); q.reload(); } }}>Delete</button></div> }))} /></Card>}</Loader>
    {edit && <Modal title={`${edit.kind} ${edit.key}`} onClose={() => setEdit(null)} footer={<button className="btn btn-primary" onClick={save}>Save</button>}>
      <div className="grid-3"><Field label="Key"><input className="input" value={edit.key} onChange={(e) => setEdit({ ...edit, key: e.target.value })} placeholder="faq.payments.1" /></Field><Field label="Order"><input className="input" type="number" value={edit.sortOrder} onChange={(e) => setEdit({ ...edit, sortOrder: e.target.value })} /></Field><label className="check"><input type="checkbox" checked={edit.published} onChange={(e) => setEdit({ ...edit, published: e.target.checked })} /> Published</label></div>
      {(["en", "ta", "ml"] as const).map((l) => isFaq ? <div key={l} className="grid-2"><Field label={`Question (${l})`}><input className="input" value={edit.content[l]?.q ?? ""} onChange={(e) => setEdit({ ...edit, content: { ...edit.content, [l]: { ...edit.content[l], q: e.target.value } } })} /></Field><Field label={`Answer (${l})`}><textarea className="input" rows={2} value={edit.content[l]?.a ?? ""} onChange={(e) => setEdit({ ...edit, content: { ...edit.content, [l]: { ...edit.content[l], a: e.target.value } } })} /></Field></div>
        : <Field key={l} label={`Text (${l})`}><textarea className="input" rows={2} value={edit.content[l] ?? ""} onChange={(e) => setEdit({ ...edit, content: { ...edit.content, [l]: e.target.value } })} /></Field>)}
      {err && <ErrorBox error={err} />}</Modal>}</>;
}
function Announce() {
  const [f, setF] = useState({ en: ["", ""], ta: ["", ""], ml: ["", ""] }); const [msg, setMsg] = useState<any>(null);
  const send = async () => { if (!confirm("Send to all active members?")) return; try { const r = await api("/api/admin/announcements", { body: { title: { en: f.en[0], ta: f.ta[0], ml: f.ml[0] }, body: { en: f.en[1], ta: f.ta[1], ml: f.ml[1] } } }); setMsg(<Alert kind="success">Sent to {r.sent} members</Alert>); } catch (x) { setMsg(<ErrorBox error={x} />); } };
  return <><H>Announcements</H><Card>{(["en", "ta", "ml"] as const).map((l) => <div key={l} className="grid-2"><Field label={`Title (${l})`}><input className="input" value={f[l][0]} onChange={(e) => setF({ ...f, [l]: [e.target.value, f[l][1]] })} /></Field><Field label={`Message (${l})`}><textarea className="input" rows={2} value={f[l][1]} onChange={(e) => setF({ ...f, [l]: [f[l][0], e.target.value] })} /></Field></div>)}
    <button className="btn btn-primary" onClick={send} disabled={!f.en[0] || !f.en[1]}>Send in-app + push</button>{msg}</Card></>;
}
const SETTING_LABEL: Record<string, string> = {
  "access.matrimonyByDefault": "New members get Matrimony access automatically (untick: new members start as General users)",
  "trial.DAILY_PREDICTION.freeUses": "Free daily predictions for new members", "trial.MATCH_ANALYSIS.freeUses": "Free matchings for new members",
  "trial.LEGACY_SEARCH.days": "Free trial days: Legacy Search", "trial.AI_MATRIMONY.days": "Free trial days: AI Matrimony",
};
function AiSettings() {
  const s = useApi<any[]>("/api/admin/settings"); const u = useApi<any>("/api/admin/ai-usage"); const [msg, setMsg] = useState<any>(null);
  const save = async (key: string, value: any) => { try { await api(`/api/admin/settings/${key}`, { method: "PUT", body: { value } }); s.reload(); setMsg(<Alert kind="success">Saved {key}</Alert>); } catch (x) { setMsg(<ErrorBox error={x} />); } };
  return <><H>AI & platform settings</H>{msg}
    <Loader q={s}>{(rows) => <Card title="Settings"><Table cols={[["k", "Setting"], ["v", "Value"]]} rows={rows.map((r: any) => ({ k: SETTING_LABEL[r.key] ?? r.key, v: typeof r.value === "boolean" ? <input type="checkbox" checked={r.value} onChange={(e) => save(r.key, e.target.checked)} aria-label={r.key} /> : <input className="input" type="number" defaultValue={r.value} onBlur={(e) => Number(e.target.value) !== r.value && save(r.key, Number(e.target.value))} style={{ width: 120 }} aria-label={r.key} /> }))} />
      <p className="muted small">The AI provider, model and API key are set via environment variables (AI_PROVIDER, AI_MODEL, AI_API_KEY). When AI is off, over budget or failing, users get deterministic template text instead.</p></Card>}</Loader>
    <Loader q={u}>{(d) => <Card title="This month"><div className="stat-grid"><div className="stat"><span className="stat-label">Calls</span><span className="stat-value">{d.month.calls}</span><span className="muted">{d.month.failures} failed</span></div><div className="stat"><span className="stat-label">Tokens</span><span className="stat-value">{Number(d.month.inputTokens) + Number(d.month.outputTokens)}</span></div><div className="stat"><span className="stat-label">Est. cost</span><span className="stat-value">${(Number(d.month.costMicroUsd) / 1e6).toFixed(2)}</span></div><div className="stat"><span className="stat-label">Rejected outputs</span><span className="stat-value">{d.invalidOutputs.n}</span></div></div>
      <Table cols={[["f", "Feature"], ["c", "Calls"], ["$", "Cost"]]} rows={d.byFeature.map((x: any) => ({ f: x.feature, c: x.calls, $: `$${(Number(x.costMicroUsd) / 1e6).toFixed(3)}` }))} /></Card>}</Loader></>;
}
function Support() {
  const tickets = useApi<any[]>("/api/admin/tickets"); const contact = useApi<any[]>("/api/admin/contact"); const [open, setOpen] = useState<string | null>(null);
  return <><H>Support & contact</H>
    <Loader q={tickets}>{(rows) => <Card title="Tickets"><Table cols={[["d", "Updated"], ["u", "Member"], ["s", "Subject"], ["c", "Category"], ["st", "Status"], ["x", ""]]} rows={rows.map((t: any) => ({ d: fmtDateTime(t.updatedAt), u: t.fullName, s: t.subject, c: t.category, st: <Badge kind={statusKind(t.status)}>{t.status}</Badge>, x: <button className="link" onClick={() => setOpen(t.id)}>Open</button> }))} /></Card>}</Loader>
    <Loader q={contact}>{(rows) => <Card title="Contact form"><Table cols={[["d", "Date"], ["n", "From"], ["s", "Subject"], ["b", "Message"], ["st", "Status"]]} rows={rows.map((m: any) => ({ d: fmtDateTime(m.createdAt), n: <span className="small">{m.name}<br />{m.email ?? m.mobile}</span>, s: m.subject, b: <span className="small pre">{m.body}</span>, st: <button className="link" onClick={async () => { await api(`/api/admin/contact/${m.id}`, { body: { status: m.status === "OPEN" ? "RESOLVED" : "OPEN" } }); contact.reload(); }}>{m.status}</button> }))} /></Card>}</Loader>
    {open && <TicketModal id={open} onClose={() => { setOpen(null); tickets.reload(); }} />}</>;
}
function TicketModal({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useApi<any>(`/api/admin/tickets/${id}`); const [body, setBody] = useState(""); const [status, setStatus] = useState("WAITING_ON_USER");
  return <Modal title="Ticket" onClose={onClose} footer={<><select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>{["WAITING_ON_USER", "RESOLVED", "CLOSED", "OPEN"].map((s) => <option key={s}>{s}</option>)}</select><button className="btn btn-primary" onClick={async () => { await api(`/api/admin/tickets/${id}/reply`, { body: { body, status } }); onClose(); }} disabled={!body}>Reply</button></>}>
    <Loader q={q}>{(d) => <><p><b>{d.ticket.subject}</b> · {d.ticket.fullName} · {d.ticket.category}</p><div className="chat-log">{d.messages.map((m: any) => <div key={m.id} className={`msg${m.isStaff ? " mine" : ""}`}><p className="pre">{m.body}</p><small>{m.fullName} · {fmtDateTime(m.createdAt)}</small></div>)}</div><Field label="Reply"><textarea className="input" rows={3} value={body} onChange={(e) => setBody(e.target.value)} /></Field></>}</Loader></Modal>;
}
function Audit() {
  const q = useApi<any[]>("/api/admin/audit");
  return <><H>Audit log</H><Loader q={q}>{(rows) => <Card><Table cols={[["d", "When"], ["a", "Who"], ["x", "Action"], ["t", "Target"], ["c", "Change"]]} rows={rows.map((r: any) => ({ d: fmtDateTime(r.createdAt), a: r.actor, x: r.action, t: <span className="small">{r.targetType} {r.targetId}</span>, c: <code className="small">{JSON.stringify(r.after)?.slice(0, 120)}</code> }))} /><p className="muted small">The audit log is append-only: the database rejects edits and deletions.</p></Card>}</Loader></>;
}

// ───────────────────────── astrologer consultations ─────────────────────────
const AudioOrText = ({ m }: { m: any }) => <>{m.body && <p className="pre">{m.body}</p>}{m.audio && <audio controls preload="none" src={m.audio} />}{m.audioSeconds ? <span className="muted small"> {m.audioSeconds}s voice note</span> : null}</>;
function ConsultReview() {
  const [status, setStatus] = useState("PENDING"); const q = useApi<any[]>(`/api/admin/consultation-review?status=${status}`, [status]);
  const [reasons, setReasons] = useState<Record<string, string>>({}); const [err, setErr] = useState<any>(null);
  const act = async (id: string, action: "APPROVE" | "REJECT") => { setErr(null); try { await api(`/api/admin/consultation-messages/${id}`, { body: { action, reason: reasons[id] || undefined } }); q.reload(); } catch (x) { setErr(x); } };
  return <><H actions={<select className="input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option>PENDING</option><option>APPROVED</option><option>REJECTED</option></select>}>Consultation review</H>
    <Alert>Every question and reply is held here until checked. Approve only what is respectful, on-topic and free of contact details, payment requests, medical/legal guarantees or fear-selling. Astrologers never see the member's name.</Alert>
    {err && <ErrorBox error={err} />}
    <Loader q={q}>{(rows) => rows.length === 0 ? <Empty title="Nothing waiting" /> : <div className="review-list">{rows.map((m: any) => <Card key={m.id} className={`review-item from-${m.sender.toLowerCase()}`}>
      <p className="small"><Badge kind={m.sender === "MEMBER" ? "neutral" : "purple"}>{m.sender === "MEMBER" ? `Member → astrologer` : `Astrologer → member`}</Badge> <b>{m.memberName}</b> <span className="muted">(shown as {m.memberAlias})</span> · {m.astrologer} · {m.topic} · {fmtDateTime(m.createdAt)} · <Link to={`/admin/consultations/${m.consultationId}`}>whole conversation</Link></p>
      <AudioOrText m={m} />
      {m.status === "PENDING" ? <div className="row gap-s wrap"><button className="btn btn-primary btn-sm" onClick={() => act(m.id, "APPROVE")} data-testid="review-approve">✓ Approve & deliver</button>
        <input className="input" placeholder="Reason if not delivering (sent to sender)" value={reasons[m.id] ?? ""} onChange={(e) => setReasons({ ...reasons, [m.id]: e.target.value })} aria-label="Reject reason" />
        <button className="btn btn-danger btn-sm" disabled={(reasons[m.id] ?? "").length < 3} onClick={() => act(m.id, "REJECT")} data-testid="review-reject">✕ Don't deliver</button></div>
        : <p className="small"><Badge kind={m.status === "APPROVED" ? "ok" : "bad"}>{m.status}</Badge> {m.rejectReason} {m.reviewedAt && <span className="muted">· {fmtDateTime(m.reviewedAt)}</span>}</p>}
    </Card>)}</div>}</Loader></>;
}
function ConsultList() {
  const q = useApi<any[]>("/api/admin/consultations");
  return <><H>Consultations</H><Loader q={q}>{(rows) => <Card><Table cols={[["d", "Paid"], ["m", "Member"], ["a", "Astrologer"], ["t", "Topic"], ["f", "Fee + web"], ["s", "Status"], ["r", "Rating"], ["p", "Waiting"]]}
    rows={rows.map((c: any) => ({ d: fmtDateTime(c.paidAt), m: <Link to={`/admin/consultations/${c.id}`}>{c.memberName}</Link>, a: c.astrologer, t: c.topic, f: `${rupees(c.astrologerFeePaise)} + ${rupees(c.platformFeePaise)}`, s: <Badge kind={statusKind(c.status)}>{c.status}</Badge>, r: c.rating ? `${c.rating}★` : "—", p: c.pending ? <Badge kind="warn">{c.pending}</Badge> : "" }))} /></Card>}</Loader></>;
}
function ConsultDetail({ id }: { id: string }) {
  const q = useApi<any>(`/api/admin/consultations/${id}`);
  return <Loader q={q}>{(d) => <><H actions={<Link to="/admin/consultations" className="btn btn-ghost">Back</Link>}>{d.consultation.memberName} ↔ {d.consultation.astrologer}</H>
    <p className="muted">{d.consultation.topic} · alias {d.consultation.memberAlias} · {d.consultation.status} · birth details {d.consultation.shareBirth ? "shared" : "not shared"}{d.consultation.feedback && <> · feedback: “{d.consultation.feedback}”</>}</p>
    <Card className="chat"><div className="chat-log">{d.messages.map((m: any) => <div key={m.id} className={`msg${m.sender === "ASTROLOGER" ? "" : " mine"}`}><AudioOrText m={m} /><small>{m.sender} · {fmtDateTime(m.createdAt)} · <Badge kind={m.status === "APPROVED" ? "ok" : m.status === "PENDING" ? "warn" : "bad"}>{m.status}</Badge> {m.rejectReason}</small></div>)}</div></Card></>}</Loader>;
}
function AstrologersAdmin() {
  const [status, setStatus] = useState(""); const q = useApi<any[]>(`/api/admin/astrologers${status ? `?status=${status}` : ""}`, [status]);
  const [notes, setNotes] = useState<Record<string, string>>({}); const [err, setErr] = useState<any>(null);
  const act = async (id: string, action: string) => { setErr(null); try { await api(`/api/admin/astrologers/${id}/review`, { body: { action, note: notes[id] || undefined } }); q.reload(); } catch (x) { setErr(x); } };
  return <><H actions={<select className="input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All</option>{["PENDING", "APPROVED", "REJECTED", "SUSPENDED"].map((s) => <option key={s}>{s}</option>)}</select>}>Astrologers</H>
    <Alert>Check identity, experience and a sample answer before approving. Approved astrologers appear to members ranked by their ratings. Members pay the astrologer's fee plus the web fee (Plans & offers → Consultation).</Alert>
    {err && <ErrorBox error={err} />}
    <Loader q={q}>{(rows) => rows.length === 0 ? <Empty /> : <div className="review-list">{rows.map((a: any) => <Card key={a.id}>
      <div className="row gap wrap between"><div><h3>{a.displayName} <Badge kind={statusKind(a.status)}>{a.status}</Badge></h3><p className="muted small">{a.fullName} · {a.email} · {a.experienceYears} yrs · {a.languages.join(", ")} · fee {rupees(a.feePaise)} · {a.ratingCount ? `${(a.ratingSum / a.ratingCount).toFixed(1)}★ (${a.ratingCount})` : "no ratings"} · {a.consultations} consultations</p></div></div>
      <p className="pre small">{a.bio}</p>{a.specialties.length > 0 && <p className="small">Specialties: {a.specialties.join(", ")}</p>}
      <div className="row gap-s wrap"><input className="input" placeholder="Note to astrologer (optional)" value={notes[a.id] ?? ""} onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} aria-label="Note" />
        {a.status === "PENDING" && <><button className="btn btn-primary btn-sm" onClick={() => act(a.id, "APPROVE")} data-testid="astro-approve">Approve</button><button className="btn btn-danger btn-sm" onClick={() => act(a.id, "REJECT")}>Reject</button></>}
        {a.status === "APPROVED" && <button className="btn btn-danger btn-sm" onClick={() => act(a.id, "SUSPEND")}>Suspend</button>}
        {(a.status === "SUSPENDED" || a.status === "REJECTED") && <button className="btn btn-primary btn-sm" onClick={() => act(a.id, a.status === "SUSPENDED" ? "REINSTATE" : "APPROVE")}>{a.status === "SUSPENDED" ? "Reinstate" : "Approve"}</button>}
      </div></Card>)}</div>}</Loader></>;
}
function Finance() {
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const rec = useApi<any[]>(`/api/admin/reconciliation?${new URLSearchParams({ ...(from && { from }), ...(to && { to }) })}`, [from, to]);
  const pay = useApi<any>("/api/admin/astrologer-payouts"); const [ref, setRef] = useState<Record<string, string>>({}); const [msg, setMsg] = useState<any>(null);
  const payout = async (id: string) => { setMsg(null); try { const p = await api("/api/admin/astrologer-payouts", { body: { astrologerId: id, reference: ref[id] } }); setMsg(<Alert kind="success">Payout of {rupees(p.amountPaise)} recorded.</Alert>); pay.reload(); } catch (x) { setMsg(<ErrorBox error={x} />); } };
  return <><H actions={<a className="btn btn-ghost" href="/api/admin/payments.csv">Export payments CSV</a>}>Reconciliation & payouts</H>
    <Card title="Daily cash reconciliation (IST)">
      <div className="row gap-s wrap"><Field label="From"><input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field label="To"><input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field></div>
      <p className="muted small">“Orders” is what the app marked as paid; “Captured” is what Razorpay confirmed. Any difference is highlighted — match it against the Razorpay settlement report.</p>
      <Loader q={rec}>{(rows) => <Table cols={[["d", "Day"], ["o", "Paid orders"], ["v", "Orders value"], ["c", "Captured"], ["r", "Refunded"], ["n", "Net"], ["k", "Consultations"], ["f", "Free"], ["m", "Mismatch"]]}
        rows={rows.map((r: any) => ({ d: r.day, o: r.paidOrders, v: rupees(r.ordersPaise), c: rupees(r.capturedPaise), r: r.refundedPaise ? "−" + rupees(r.refundedPaise) : "—", n: rupees(r.capturedPaise - r.refundedPaise), k: r.consultationPaise ? rupees(r.consultationPaise) : "—", f: r.freeOrders, m: r.mismatchPaise ? <Badge kind="bad">{rupees(r.mismatchPaise)}</Badge> : <Badge kind="ok">✓</Badge> }))} />}</Loader>
    </Card>
    <Card title="Astrologer payouts">
      <p className="muted small">Due = astrologer fees for answered consultations not yet paid out. Pay by bank transfer/UPI first, then record the payment reference here.</p>{msg}
      <Loader q={pay}>{(d) => <>{d.due.length === 0 ? <Empty title="Nothing due" /> : <Table cols={[["a", "Astrologer"], ["c", "Consultations"], ["d", "Due"], ["x", ""]]}
        rows={d.due.map((a: any) => ({ a: <>{a.displayName}<br /><span className="small muted">{a.email}</span></>, c: a.consultations, d: <b>{rupees(a.duePaise)}</b>,
          x: <div className="row gap-s"><input className="input" placeholder="UTR / reference" value={ref[a.id] ?? ""} onChange={(e) => setRef({ ...ref, [a.id]: e.target.value })} aria-label="Reference" /><button className="btn btn-primary btn-sm" disabled={(ref[a.id] ?? "").length < 3} onClick={() => payout(a.id)}>Record payout</button></div> }))} />}
        <h3>History</h3><Table cols={[["d", "Date"], ["a", "Astrologer"], ["n", "Consultations"], ["v", "Amount"], ["r", "Reference"]]} rows={d.history.map((p: any) => ({ d: fmtDateTime(p.createdAt), a: p.displayName, n: p.consultations, v: rupees(p.amountPaise), r: p.reference }))} empty={<p className="muted">None yet</p>} /></>}</Loader>
    </Card></>;
}

// ───────────────────────── shared mailbox (Admin + Support) ─────────────────────────
function MailStatus({ onSynced }: { onSynced: () => void }) {
  const st = useApi<any>("/api/admin/mail/status"); const [busy, setBusy] = useState(false); const [err, setErr] = useState<any>(null);
  const sync = async () => { setBusy(true); setErr(null); try { await api("/api/admin/mail/sync", { body: {} }); st.reload(); onSynced(); } catch (x) { setErr(x); st.reload(); } finally { setBusy(false); } };
  if (!st.data) return null;
  const d = st.data;
  return <div className="mail-status">
    <span>✉ <b>{d.address}</b></span>
    {d.configured ? <><span className="muted small">{d.lastSyncAt ? `checked ${fmtDateTime(d.lastSyncAt)}` : "not checked yet"}</span><button className="btn btn-ghost btn-sm" onClick={sync} disabled={busy} data-testid="mail-refresh">{busy ? "Checking…" : "↻ Check for new mail"}</button></>
      : <Alert kind="warn">The mailbox is not connected yet. Create a Gmail App Password for {d.address} and set <code>MAILBOX_APP_PASSWORD</code> in the server's .env (see docs/MAILBOX.md), then restart.</Alert>}
    {d.lastError && <Alert kind="error">Last check failed: {d.lastError}</Alert>}
    {err && <ErrorBox error={err} />}
  </div>;
}
function Compose({ onClose, onSent }: { onClose: () => void; onSent: (threadId: string) => void }) {
  const [f, setF] = useState({ to: "", cc: "", subject: "", body: "" }); const [err, setErr] = useState<any>(null); const [busy, setBusy] = useState(false);
  const send = async () => { setBusy(true); setErr(null); try { const r = await api("/api/admin/mail/send", { body: f }); onSent(r.threadId); } catch (x) { setErr(x); } finally { setBusy(false); } };
  return <Modal title="New e-mail" onClose={onClose} footer={<button className="btn btn-primary" onClick={send} disabled={busy || !f.to || !f.subject || !f.body}>{busy ? "Sending…" : "Send"}</button>}>
    <div className="form">
      <Field label="To (comma-separated)"><input className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
      <Field label="Cc (optional)"><input className="input" value={f.cc} onChange={(e) => setF({ ...f, cc: e.target.value })} /></Field>
      <Field label="Subject"><input className="input" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></Field>
      <Field label="Message"><textarea className="input" rows={10} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
      {err && <ErrorBox error={err} />}
    </div>
  </Modal>;
}
function Mailbox() {
  const { navigate } = useRouter();
  const [status, setStatus] = useState("OPEN"); const [q, setQ] = useState(""); const [search, setSearch] = useState(""); const [compose, setCompose] = useState(false);
  const list = useApi<any[]>(`/api/admin/mail/threads?status=${status}&q=${encodeURIComponent(search)}`, [status, search]);
  return <><H actions={<button className="btn btn-primary" onClick={() => setCompose(true)}>✎ New e-mail</button>}>Mailbox</H>
    <MailStatus onSynced={list.reload} />
    <div className="row gap-s wrap mail-filters">
      <div className="seg">{[["OPEN", "Open"], ["DONE", "Done"], ["", "All"]].map(([v, l]) => <button key={v} className={status === v ? "on" : ""} onClick={() => setStatus(v!)}>{l}</button>)}</div>
      <form onSubmit={(e) => { e.preventDefault(); setSearch(q); }} className="row gap-s"><input className="input" placeholder="Search sender, subject or text" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search mail" /><button className="btn btn-ghost btn-sm">Search</button></form>
    </div>
    <Loader q={list}>{(rows) => rows.length === 0 ? <Empty title="No e-mail here" /> : <div className="mail-list">{rows.map((t: any) => <Link key={t.id} to={`/admin/mail/${t.id}`} className={`mail-row${t.unread ? " unread" : ""}`} data-testid="mail-row">
      <span className="mail-from">{t.latest?.direction === "OUT" ? <>↩ You</> : t.latest?.fromName || t.latest?.from}{t.messages > 1 && <small> ({t.messages})</small>}</span>
      <span className="mail-subject"><b>{t.subject || "(no subject)"}</b> <span className="muted">— {t.latest?.snippet}</span></span>
      <span className="mail-date small muted">{fmtDateTime(t.lastMessageAt)}{t.status === "DONE" && <> · <Badge kind="ok">Done</Badge></>}</span>
    </Link>)}</div>}</Loader>
    {compose && <Compose onClose={() => setCompose(false)} onSent={(id) => navigate(`/admin/mail/${id}`)} />}
  </>;
}
function MailBody({ m }: { m: any }) {
  const [html, setHtml] = useState(!m.text && !!m.html);
  return <>{m.html && m.text && <button className="link small" onClick={() => setHtml(!html)}>{html ? "Show plain text" : "Show formatted"}</button>}
    {html ? <iframe className="mail-html" sandbox="" referrerPolicy="no-referrer" title="E-mail" srcDoc={`<base target="_blank"><style>body{font:14px/1.5 sans-serif;margin:8px;color:#222}img{max-width:100%}</style>${m.html}`} />
      : <p className="pre mail-text">{m.text}</p>}</>;
}
function MailThreadView({ id }: { id: string }) {
  const q = useApi<any>(`/api/admin/mail/threads/${id}`);
  const [mode, setMode] = useState<"reply" | "replyAll" | null>(null); const [body, setBody] = useState(""); const [cc, setCc] = useState("");
  const [err, setErr] = useState<any>(null); const [busy, setBusy] = useState(false); const [sent, setSent] = useState(false);
  const send = async () => { setBusy(true); setErr(null); try { await api(`/api/admin/mail/threads/${id}/reply`, { body: { mode, body, cc: cc || undefined } }); setBody(""); setCc(""); setMode(null); setSent(true); q.reload(); } catch (x) { setErr(x); } finally { setBusy(false); } };
  const setStatus = async (status: string) => { await api(`/api/admin/mail/threads/${id}`, { method: "PATCH", body: { status } }); q.reload(); };
  return <Loader q={q}>{(d) => {
    const lastIn = [...d.messages].reverse().find((m: any) => m.direction === "IN") ?? d.messages[d.messages.length - 1];
    const own = String(d.address).toLowerCase();
    const replyTo = lastIn ? (lastIn.direction === "IN" ? lastIn.replyTo || lastIn.from : lastIn.to[0]) : "";
    const allCc = lastIn ? [...new Set([...(lastIn.direction === "IN" ? [lastIn.from] : []), ...lastIn.to, ...lastIn.cc])].filter((a: any) => a && a !== own && a !== replyTo) : [];
    return <><H actions={<div className="row gap-s"><Link to="/admin/mail" className="btn btn-ghost">Back</Link>{d.thread.status === "OPEN" ? <button className="btn btn-ghost" onClick={() => setStatus("DONE")} data-testid="mail-done">✓ Mark done</button> : <button className="btn btn-ghost" onClick={() => setStatus("OPEN")}>Reopen</button>}</div>}>{d.thread.subject || "(no subject)"}</H>
      {sent && <Alert kind="success">Sent from {d.address}.</Alert>}
      <div className="mail-thread">{d.messages.map((m: any) => <Card key={m.id} className={`mail-msg ${m.direction === "OUT" ? "out" : "in"}`}>
        <div className="mail-head"><div><b>{m.direction === "OUT" ? `${d.address}${m.sentBy ? ` (sent by ${m.sentBy})` : ""}` : `${m.fromName ? m.fromName + " " : ""}<${m.from}>`}</b>
          <div className="small muted">To: {m.to.join(", ")}{m.cc.length > 0 && <> · Cc: {m.cc.join(", ")}</>}</div></div><span className="small muted">{fmtDateTime(m.sentAt)}</span></div>
        <MailBody m={m} />
        {m.attachments.length > 0 && <div className="mail-atts">{m.attachments.map((a: any, i: number) => a.url ? <a key={i} className="chip" href={a.url} download>📎 {a.filename} <small>({Math.ceil(a.size / 1024)} KB)</small></a> : <span key={i} className="chip">📎 {a.filename} (too large — open in Gmail)</span>)}</div>}
      </Card>)}</div>
      {!mode ? <div className="row gap-s"><button className="btn btn-primary" onClick={() => setMode("reply")} data-testid="mail-reply">↩ Reply</button><button className="btn btn-outline" onClick={() => setMode("replyAll")} disabled={!allCc.length} data-testid="mail-reply-all">↩↩ Reply all</button></div>
        : <Card title={mode === "reply" ? "Reply" : "Reply all"} className="mail-compose">
          <p className="small"><b>To:</b> {replyTo}{mode === "replyAll" && allCc.length > 0 && <><br /><b>Cc:</b> {allCc.join(", ")}</>}</p>
          <Field label="Add Cc (optional)"><input className="input" value={cc} onChange={(e) => setCc(e.target.value)} placeholder="name@example.com" /></Field>
          <Field label="Message"><textarea className="input" rows={8} value={body} onChange={(e) => setBody(e.target.value)} data-testid="mail-body" /></Field>
          {err && <ErrorBox error={err} />}
          <div className="row gap-s"><button className="btn btn-primary" onClick={send} disabled={busy || !body.trim()} data-testid="mail-send">{busy ? "Sending…" : "Send"}</button><button className="btn btn-ghost" onClick={() => setMode(null)}>Cancel</button></div>
        </Card>}
    </>;
  }}</Loader>;
}
