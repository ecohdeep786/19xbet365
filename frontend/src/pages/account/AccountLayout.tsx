import { Suspense, useEffect, useRef } from "react";
import { NavLink, Outlet, Link, useLocation } from "react-router-dom";
import {
  Activity, ArrowDownToLine, ArrowUpFromLine, Bell, ChevronRight, HeartHandshake, MessageCircle, ShieldCheck, Ticket, UserRound,
  WalletCards, Users, ArrowRight, Sparkles
} from "lucide-react";
import { useAuth } from "../../state/AuthContext";
import { useData } from "../../state/DataContext";
import { Avatar, Badge, ProgressBar, Skeleton } from "../../components/UI";
import { classNames, vc } from "../../lib/format";
import { supportContacts } from "../../lib/support";

const LINKS = [
  { to: "/account", label: "Overview", icon: Activity, end: true },
  { to: "/account/profile", label: "Profile", icon: UserRound },
  { to: "/account/wallet", label: "Wallet & history", icon: WalletCards },
  { to: "/account/deposit", label: "Add money", icon: ArrowDownToLine },
  { to: "/account/withdraw", label: "Withdraw", icon: ArrowUpFromLine },
  { to: "/account/bets", label: "My bets", icon: Ticket },
  { to: "/account/activity", label: "Game activity", icon: Sparkles },
  { to: "/account/notifications", label: "Notifications", icon: Bell },
  { to: "/account/security", label: "Security", icon: ShieldCheck },
  { to: "/account/referrals", label: "Referrals", icon: Users },
  { to: "/account/responsible", label: "Responsible gaming", icon: HeartHandshake }
];

export function AccountLayout() {
  const { user } = useAuth();
  const { unreadCount, bootstrap } = useData();
  const contacts = supportContacts(bootstrap?.settings);
  const location = useLocation();
  const navRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const active = navRef.current?.querySelector<HTMLElement>(".account-nav-link.active");
    active?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [location.pathname, user?.id]);
  if (!user) return null;
  const progress = Math.min(100, Math.round(((user.xp % 2400) / 2400) * 100));

  return (
    <div className="account-page">
      <div className="account-hero">
        <div className="page-shell account-hero-inner">
          <div className="account-identity">
            <Avatar name={user.displayName} seed={user.avatarSeed} size={68} />
            <div>
              <span className="eyebrow">Player dashboard</span>
              <h1>{user.displayName}</h1>
              <div className="account-meta">
                <Badge tone="cyan">Level {user.level}</Badge>
                <span>@{user.username}</span>
                <span className="meta-dot" />
                <span>{user.country}</span>
              </div>
            </div>
          </div>
          <div className="account-balance-block">
            <span>Wallet balance</span>
            <strong>{vc(user.balance)}</strong>
            <Link to="/account/wallet" className="text-btn">Wallet history <ArrowRight size={14} /></Link>
          </div>
          <div className="account-xp">
            <div><span>Level {user.level}</span><span>{user.xp.toLocaleString()} XP</span></div>
            <ProgressBar value={progress} tone="lime" />
            <small>{Math.max(0, 2400 - (user.xp % 2400)).toLocaleString()} XP to next level</small>
          </div>
        </div>
      </div>
      <div className="page-shell account-shell">
        <aside className="account-nav">
          <div className="account-nav-card" ref={navRef} role="navigation" aria-label="Account sections">
            {LINKS.map((link) => (
              <NavLink key={link.to} to={link.to} end={link.end} className={({ isActive }) => classNames("account-nav-link", isActive && "active")}>
                <link.icon size={16} />
                <span>{link.label}</span>
                {link.to === "/account/notifications" && unreadCount > 0 && <em>{unreadCount}</em>}
                <ChevronRight size={13} />
              </NavLink>
            ))}
          </div>
          <div className="account-nav-card support-card">
            <div className="support-card-icon"><MessageCircle size={18} /></div>
            <strong>Need help?</strong>
            <span>{contacts.whatsappUrl ? "Message us on WhatsApp or open a support ticket." : "Email us or open a support ticket."}</span>
            {contacts.whatsappUrl
              ? <a href={contacts.whatsappUrl} target="_blank" rel="noreferrer" className="text-btn">Chat on WhatsApp <ArrowRight size={13} /></a>
              : <a href={`mailto:${contacts.email}`} className="text-btn">Email support <ArrowRight size={13} /></a>}
            <Link to="/support" className="text-btn">Support centre <ArrowRight size={13} /></Link>
          </div>
          <div className="account-nav-note"><ShieldCheck size={15} /> UPI QR deposits · bank withdrawals after admin approval.</div>
        </aside>
        <main className="account-main"><Suspense fallback={<div className="route-loading account-route-loading" aria-busy="true"><Skeleton className="sk-title" /><Skeleton className="sk-line w50" /><div className="panel"><Skeleton className="sk-match-block" /></div></div>}><Outlet /></Suspense></main>
      </div>
    </div>
  );
}
