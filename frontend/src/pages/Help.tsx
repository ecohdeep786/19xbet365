import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, BookOpen, ChevronRight, HelpCircle, Mail, MessageCircle, Search, ShieldCheck } from "lucide-react";
import { useData } from "../state/DataContext";
import { Badge, Input, Skeleton } from "../components/UI";
import { classNames } from "../lib/format";
import { supportContacts } from "../lib/support";

export function HelpPage() {
  const { slug } = useParams();
  const { bootstrap, loading } = useData();
  const contacts = supportContacts(bootstrap?.settings);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const articles = bootstrap?.helpArticles || [];
  const categories = ["All", ...new Set(articles.map((article) => article.category))];
  const filtered = useMemo(() => articles.filter((article) => {
    if (category !== "All" && article.category !== category) return false;
    if (query.trim() && ![article.title, article.body, article.category].some((value) => value.toLowerCase().includes(query.toLowerCase()))) return false;
    return true;
  }), [articles, category, query]);
  const active = articles.find((article) => article.slug === slug);

  return (
    <div className="help-page">
      <div className="page-hero compact-hero help-hero">
        <div className="page-shell page-hero-inner">
          <div>
            <span className="eyebrow"><HelpCircle size={13} /> Help centre</span>
            <h1>Help centre</h1>
            <p>How deposits, withdrawals, the 59 playable 19X Originals, game records, account security and responsible play work.</p>
            <div className="support-hero-links">
              {contacts.whatsappUrl
                ? <a href={contacts.whatsappUrl} target="_blank" rel="noreferrer" className="btn btn-lime btn-sm"><MessageCircle size={15} /> Chat on WhatsApp</a>
                : null}
              <a href={`mailto:${contacts.email}`} className="btn btn-secondary btn-sm"><Mail size={15} /> {contacts.email}</a>
            </div>
          </div>
          <div className="help-hero-card"><BookOpen size={24} /><strong>{articles.length} articles</strong><span>Deposits, withdrawals and play</span></div>
        </div>
      </div>
      <div className="page-shell help-shell">
        <div className="help-layout">
          <aside className="help-sidebar panel">
            <div className="sports-search"><Search size={16} /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search help articles" aria-label="Search help" /></div>
            <div className="help-categories">
              {categories.map((item) => <button key={item} className={classNames(category === item && "active")} onClick={() => setCategory(item)}>{item}</button>)}
            </div>
            <div className="help-list">
              {loading ? Array.from({ length: 5 }).map((_, index) => <Skeleton key={index} className="sk-line" />) : filtered.map((article) => (
                <Link key={article.slug} to={`/help/${article.slug}`} className={classNames("help-list-item", slug === article.slug && "active")}>
                  <span>{article.category}</span><strong>{article.title}</strong><ChevronRight size={13} />
                </Link>
              ))}
              {!loading && !filtered.length && <p className="muted-small">No articles match that search.</p>}
            </div>
          </aside>
          <main className="help-main">
            {loading ? <div className="panel"><Skeleton className="sk-title" /><Skeleton className="sk-line" /><Skeleton className="sk-line" /></div> : active ? (
              <article className="panel help-article">
                <div className="help-article-meta"><Badge tone="cyan">{active.category}</Badge></div>
                <h2>{active.title}</h2>
                {active.body.split("\n\n").map((paragraph, index) => <p key={index}>{paragraph}</p>)}
                <div className="help-article-note"><ShieldCheck size={17} /><div><strong>Need more help?</strong><span>{contacts.whatsappUrl ? "Open a support ticket from your account, or message us on WhatsApp or email and include any game or bet reference." : "Open a support ticket from your account, or email us and include any game or bet reference."}</span></div><Link to="/support" className="text-btn">Support <ArrowRight size={13} /></Link></div>
                <div className="help-related">
                  <h3>Related articles</h3>
                  {articles.filter((article) => article.slug !== active.slug).slice(0, 3).map((article) => <Link key={article.slug} to={`/help/${article.slug}`}>{article.title} <ArrowRight size={13} /></Link>)}
                </div>
              </article>
            ) : (
              <div className="panel">
                <div className="help-welcome">
                  <span className="help-welcome-icon"><BookOpen size={28} /></span>
                  <h2>Browse help articles</h2>
                  <p>Search the articles or choose a category. For an account-specific question or a game/bet review, contact support.</p>
                  <div className="help-quick-grid">
                    {articles.slice(0, 4).map((article) => <Link key={article.slug} to={`/help/${article.slug}`}><span>{article.category}</span><strong>{article.title}</strong><ArrowRight size={14} /></Link>)}
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
