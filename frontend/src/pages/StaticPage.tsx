import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, Check, HeartHandshake, Scale, ShieldCheck, Sparkles } from "lucide-react";
import { api } from "../lib/api";
import { Badge, ErrorState, Skeleton } from "../components/UI";
import { classNames, dateShort } from "../lib/format";

interface ContentPage {
  slug: string;
  title: string;
  category: string;
  body: string;
  status: string;
  updated_at: string;
}

const NAV = [
  { slug: "about", label: "About 19X" },
  { slug: "terms", label: "Terms & conditions" },
  { slug: "privacy", label: "Privacy policy" },
  { slug: "cookies", label: "Cookie policy" },
  { slug: "bonus-terms", label: "Bonus terms" },
  { slug: "aml", label: "AML & KYC" },
  { slug: "affiliates", label: "Affiliate programme" },
  { slug: "responsible-gaming", label: "Responsible gaming" }
];

const KICKERS: Record<string, string> = {
  about: "The platform",
  terms: "Legal",
  privacy: "Legal",
  cookies: "Legal",
  "bonus-terms": "Legal",
  aml: "Compliance",
  affiliates: "Partners",
  "responsible-gaming": "Safety"
};

// Render an accurate heading immediately while the CMS copy loads, so slow
// networks never flash a generic placeholder title for a known page.
const FALLBACK_TITLES: Record<string, string> = {
  about: "About 19xbet365",
  terms: "Terms and Conditions",
  privacy: "Privacy Policy",
  cookies: "Cookie Policy",
  "bonus-terms": "Bonus Terms",
  aml: "AML & KYC Policy",
  affiliates: "Affiliate Programme",
  "responsible-gaming": "Responsible Gaming"
};

export function StaticPage({ slug }: { slug: string }) {
  const [page, setPage] = useState<ContentPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api.contentPage(slug)
      .then((data) => { if (active) setPage(data.page); })
      .catch((err) => { if (active) { setPage(null); setError(err instanceof Error ? err.message : "Could not load this page."); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [slug]);

  useEffect(() => load(), [load]);

  if (!page && !loading) {
    if (error) return <div className="page-shell" style={{ paddingTop: 80 }}><ErrorState message={error} onRetry={load} /></div>;
    return <div className="page-shell"><div className="empty-state" style={{ marginTop: 80 }}><h3>Page not found</h3><p>That content page does not exist.</p><Link to="/help" className="btn btn-secondary btn-sm">Open help centre</Link></div></div>;
  }

  return (
    <div className={classNames("static-page", slug === "responsible-gaming" && "safety-page")}>
      <div className="page-hero compact-hero static-hero">
        <div className="page-shell">
          <span className="eyebrow">{KICKERS[slug] || "19xbet365"}{page?.category && page.category.toLowerCase() !== (KICKERS[slug] || "").toLowerCase() ? ` · ${page.category}` : ""}</span>
          <h1>{page?.title || FALLBACK_TITLES[slug] || "19xbet365"}</h1>
          <p>{slug === "responsible-gaming" ? "Tools, limits, and support for keeping play in its place." : "Clear, plain-language information about how 19xbet365 works and what is enabled."}</p>
          <div className="static-hero-meta"><Badge tone="outline">UPI QR gaming platform</Badge><span><ShieldCheck size={14} /> Indian Rupees (INR)</span>{page?.updated_at && <span>Updated {dateShort(page.updated_at)}</span>}</div>
        </div>
      </div>
      <div className="page-shell static-shell">
        <aside className="static-nav panel">
          <span className="eyebrow">Platform information</span>
          {NAV.map((item) => <Link key={item.slug} to={`/${item.slug}`} className={classNames(item.slug === slug && "active")}>{item.label}<ArrowRight size={13} /></Link>)}
          <div className="static-nav-note"><BookOpen size={15} /><span>Admin edits to this page are recorded in the audit trail.</span></div>
        </aside>
        <main className="static-main">
          {loading && !page ? <div className="panel"><Skeleton className="sk-title" /><Skeleton className="sk-line" /><Skeleton className="sk-line" /></div> : page && (
            <article className="panel static-article">
              <div className="static-article-head"><span className="static-doc-icon">{slug === "responsible-gaming" ? <HeartHandshake size={22} /> : <Scale size={22} />}</span><div><span className="eyebrow">{page.category}</span><h2>{page.title}</h2></div></div>
              <div className="static-prose">
                {page.body.split("\n\n").map((paragraph, index) => <p key={index} className={index === 0 ? "lead" : ""}>{paragraph}</p>)}
              </div>
              {slug === "about" && (
                <div className="about-values">
                  <div><span><ShieldCheck size={18} /></span><strong>Internal QR money flow</strong><p>Payments are credited in INR after verified QR deposits. Bank withdrawals require KYC, 3× wagering and Master Admin approval.</p></div>
                  <div><span><Check size={18} /></span><strong>Server-recorded</strong><p>Every playable round is generated and stored by the game engine, with immutable settlement.</p></div>
                  <div><span><Sparkles size={18} /></span><strong>Honest catalogue</strong><p>Every title is labelled with its real engine and RTP. No title is presented as a certified third-party product.</p></div>
                </div>
              )}
              {slug === "responsible-gaming" && (
                <div className="safety-callout">
                  <span className="safety-callout-icon"><HeartHandshake size={24} /></span>
                  <div><h3>If play stops feeling like entertainment</h3><p>Take a break, use self-exclusion, or contact our support team. Independent gambling-support services can provide confidential help in your region.</p><div className="safety-callout-actions"><Link to="/account/responsible" className="btn btn-lime btn-sm">Open my controls</Link><a href="https://www.begambleaware.org/" target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">Independent support <ArrowRight size={14} /></a></div></div>
                </div>
              )}
              <div className="static-legal-note"><ShieldCheck size={16} /><span>This document explains how the 19xbet365 platform operates. It is not legal advice; operators must complete jurisdiction-specific licensing, KYC/AML and payment compliance reviews.</span></div>
            </article>
          )}
          <div className="static-footer-links">
            {NAV.filter((item) => item.slug !== slug).slice(0, 4).map((item) => <Link key={item.slug} to={`/${item.slug}`}>{item.label} <ArrowRight size={13} /></Link>)}
          </div>
        </main>
      </div>
    </div>
  );
}
