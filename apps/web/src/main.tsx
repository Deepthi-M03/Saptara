import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AppProvider, RouterProvider, useApp, useRouter, Link, LangSwitch, Logo, match, Spinner } from "./core.tsx";
import * as P from "./pages/public.tsx";
import { Register, Login, ForgotPassword, ResetPassword, VerifyEmail } from "./pages/auth.tsx";
import { AppShell } from "./pages/app.tsx";
import { AdminShell } from "./pages/admin.tsx";
import { Assistant } from "./assistant.tsx";
import "./styles.css";
import "./motion.css";
import "./theme.css";

function Header() {
  const { t, me } = useApp(); const [open, setOpen] = useState(false); const [scrolled, setScrolled] = useState(false);
  useEffect(() => { const on = () => setScrolled(scrollY > 8); on(); addEventListener("scroll", on, { passive: true }); return () => removeEventListener("scroll", on); }, []);
  return <header className={`site-header${scrolled ? " scrolled" : ""}`}>
    <div className="container header-inner">
      <Link to="/" className="brand-link"><Logo /></Link>
      <button className="icon-btn only-mobile" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>☰</button>
      <nav className={`main-nav${open ? " open" : ""}`} onClick={() => setOpen(false)}>
        <Link to="/jathagam">{t("navJathagam")}</Link><Link to="/matrimony">{t("navMatrimony")}</Link><Link to="/pricing">{t("navPricing")}</Link>
        <Link to="/how-it-works">{t("navHow")}</Link><Link to="/faq">{t("navFaq")}</Link>
        <LangSwitch />
        {me ? <Link to="/app" className="btn btn-primary btn-sm">{t("dashboard")}</Link> : <><Link to="/login" className="btn btn-ghost btn-sm">{t("login")}</Link><Link to="/register" className="btn btn-primary btn-sm">{t("register")}</Link></>}
      </nav>
    </div>
  </header>;
}
function Footer() {
  const { t } = useApp();
  return <footer className="site-footer"><div className="container footer-grid">
    <div className="footer-brand"><Logo dark /><p className="muted">{t("authArtTitle")}</p><p className="small">{t("disclaimerShort")}</p></div>
    <div><h4>{t("navJathagam")}</h4><Link to="/jathagam/daily">{t("dailyHoroscope")}</Link><Link to="/jathagam/matching">{t("horoscopeMatching")}</Link><Link to="/jathagam/birth-chart">{t("birthChart")}</Link></div>
    <div><h4>{t("navMatrimony")}</h4><Link to="/matrimony/legacy-search">{t("legacySearch")}</Link><Link to="/matrimony/ai">{t("aiMatrimony")}</Link><Link to="/pricing">{t("navPricing")}</Link></div>
    <div><h4>Saptara</h4><Link to="/about">{t("navAbout")}</Link><Link to="/contact">{t("navContact")}</Link><Link to="/privacy">{t("privacy")}</Link><Link to="/terms">{t("terms")}</Link><Link to="/refunds">{t("refunds")}</Link><Link to="/delete-account">{t("deleteAccount")}</Link></div>
  </div><p className="container small muted copyright">© {new Date().getFullYear()} Saptara</p></footer>;
}

const PUBLIC: [string, React.FC<any>][] = [
  ["/", P.Home], ["/about", P.About], ["/jathagam", P.JathagamServices], ["/jathagam/daily", P.DailyInfo], ["/jathagam/matching", P.MatchingInfo], ["/jathagam/birth-chart", P.BirthChartTool],
  ["/matrimony", P.MatrimonyInfo], ["/matrimony/legacy-search", P.LegacyInfo], ["/matrimony/ai", P.AiInfo], ["/pricing", P.Pricing], ["/how-it-works", P.HowItWorks],
  ["/contact", P.Contact], ["/delete-account", P.DeleteAccountInfo], ["/faq", P.FAQ], ["/privacy", P.Privacy], ["/terms", P.Terms], ["/refunds", P.Refunds],
  ["/register", Register], ["/login", Login], ["/forgot-password", ForgotPassword], ["/reset-password", ResetPassword], ["/verify-email", VerifyEmail],
];

function Routes() {
  const { path } = useRouter(); const { loading } = useApp();
  if (path.startsWith("/app")) return loading ? <Spinner /> : <AppShell />;
  if (path.startsWith("/admin")) return loading ? <Spinner /> : <AdminShell />;
  let page: React.ReactNode = <P.NotFound />;
  for (const [p, C] of PUBLIC) { const m = match(p, path); if (m) { page = <C {...m} />; break; } }
  const bare = ["/register", "/login", "/forgot-password", "/reset-password", "/verify-email"].includes(path);
  return <>{!bare && <Header />}<main id="main" key={path} className="page-anim">{page}</main>{!bare && <Footer />}</>;
}

/** Fades and lifts cards, sections and lists into view as they scroll on screen (staggered). */
function useReveal() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      const el = e.target as HTMLElement; el.classList.add("in"); io.unobserve(el);
      setTimeout(() => el.classList.remove("reveal", "in"), 1600); // hand back to normal hover transitions
    }), { rootMargin: "0px 0px -6% 0px" });
    const SEL = ".section-title, .price-card, .trust-item, .steps li, .card, .profile-card, .stat, .faq details, .prose > *, .banner";
    const scan = () => document.querySelectorAll<HTMLElement>(SEL).forEach((el) => {
      if (el.dataset.rv || el.closest(".modal")) return;
      el.dataset.rv = "1";
      const i = el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0;
      el.style.setProperty("--i", String(Math.min(i, 6)));
      el.classList.add("reveal"); io.observe(el);
    });
    scan();
    const mo = new MutationObserver(scan); mo.observe(document.getElementById("root")!, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); };
  }, []);
}

function Boot() {
  useReveal();
  useEffect(() => { if ("serviceWorker" in navigator && location.protocol === "https:" || location.hostname === "localhost") navigator.serviceWorker?.register("/sw.js").catch(() => {}); }, []);
  return <AppProvider><RouterProvider><a href="#main" className="skip">Skip to content</a><Routes /><Assistant /></RouterProvider></AppProvider>;
}
createRoot(document.getElementById("root")!).render(<Boot />);
