import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight, BookOpen, Clock3, Mail, MessageCircle, MessageSquare, Plus, Send, ShieldCheck, Ticket
} from "lucide-react";
import { api } from "../lib/api";
import type { SupportMessage, SupportTicket } from "../types";
import { useAuth } from "../state/AuthContext";
import { useData } from "../state/DataContext";
import { useToast } from "../state/ToastContext";
import { Badge, Button, EmptyState, ErrorState, Field, Input, Segmented, Select, Skeleton, Textarea } from "../components/UI";
import { classNames, dateTime, relative } from "../lib/format";
import { formatWhatsapp, supportContacts } from "../lib/support";

const CATEGORIES = [
  { value: "general", label: "General question" },
  { value: "account", label: "Account & profile" },
  { value: "games", label: "Games & rounds" },
  { value: "sports", label: "Sportsbook" },
  { value: "responsible", label: "Responsible gaming" },
  { value: "security", label: "Security" }
];

export function SupportPage() {
  const { user } = useAuth();
  const { bootstrap } = useData();
  const { push } = useToast();
  const contacts = supportContacts(bootstrap?.settings);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [threadVersion, setThreadVersion] = useState(0);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [composer, setComposer] = useState({ subject: "", category: "general", body: "" });
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"tickets" | "new">("tickets");

  const loadTickets = async () => {
    if (!user) { setTickets([]); setLoading(false); return; }
    setLoading(true);
    try {
      const data = await api.supportTickets();
      setTickets(data.tickets);
      setError(null);
      setSelectedId((current) => current || data.tickets[0]?.id || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your support tickets.");
    } finally { setLoading(false); }
  };

  useEffect(() => { loadTickets(); }, [user?.id]);

  useEffect(() => {
    if (!selectedId) { setMessages([]); setThreadError(null); return; }
    (async () => {
      setMessagesLoading(true);
      try {
        const data = await api.supportTicket(selectedId);
        setMessages(data.messages);
        setThreadError(null);
      } catch (err) {
        setThreadError(err instanceof Error ? err.message : "Could not load this conversation.");
      } finally { setMessagesLoading(false); }
    })();
  }, [selectedId, threadVersion]);

  const createTicket = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const data = await api.createTicket(composer);
      push(data.message, "success", "Ticket opened");
      setComposer({ subject: "", category: "general", body: "" });
      setTab("tickets");
      await loadTickets();
      setSelectedId(data.ticket.id);
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not open a ticket.", "error");
    } finally { setBusy(false); }
  };

  const sendReply = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedId || !reply.trim()) return;
    setBusy(true);
    try {
      await api.replyTicket(selectedId, reply);
      setReply("");
      const data = await api.supportTicket(selectedId);
      setMessages(data.messages);
      push("Reply sent.", "success");
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not send the reply.", "error");
    } finally { setBusy(false); }
  };

  const selected = tickets.find((ticket) => ticket.id === selectedId);

  return (
    <div className="support-page">
      <div className="page-hero compact-hero support-hero">
        <div className="page-shell page-hero-inner">
          <div>
            <span className="eyebrow">Support</span>
            <h1>Contact 19xbet365 support.</h1>
            <p>{contacts.whatsappUrl ? "Questions about an account, deposit, withdrawal, game round or sports bet. Reach us directly on WhatsApp or email, or open a ticket from your account." : "Questions about an account, deposit, withdrawal, game round or sports bet. Email us directly or open a ticket from your account."}</p>
            <div className="support-hero-links">
              {contacts.whatsappUrl
                ? <a href={contacts.whatsappUrl} target="_blank" rel="noreferrer" className="btn btn-lime btn-sm"><MessageCircle size={15} /> Chat on WhatsApp</a>
                : null}
              <a href={`mailto:${contacts.email}`} className="btn btn-secondary btn-sm"><Mail size={15} /> {contacts.email}</a>
              <Link to="/help" className="btn btn-secondary btn-sm"><BookOpen size={15} /> Help centre</Link>
            </div>
          </div>
          <div className="support-response">
            {contacts.whatsappUrl ? <MessageCircle size={22} /> : <Mail size={22} />}
            <strong>{contacts.whatsappUrl ? formatWhatsapp(contacts.whatsapp) : "Email support"}</strong>
            <span>{contacts.whatsappUrl ? "Direct WhatsApp support" : contacts.email}</span>
          </div>
        </div>
      </div>
      <div className="page-shell support-shell">
        {user ? (
          <div className="support-layout">
            <aside className="support-list panel">
              <div className="panel-head"><span><Ticket size={15} /> My tickets</span><Badge tone="outline">{tickets.length}</Badge></div>
              <Segmented size="sm" value={tab} onChange={setTab} options={[{ value: "tickets", label: "Conversations" }, { value: "new", label: "New ticket" }]} />
              {tab === "tickets" ? (
                loading ? <div className="table-loading"><Skeleton className="sk-line" /><Skeleton className="sk-line" /></div> : error ? <ErrorState message={error} onRetry={loadTickets} /> : !tickets.length ? <EmptyState icon={<MessageSquare size={22} />} title="No tickets yet" body="Open a ticket and our team will reply in this centre." /> : (
                  <div className="ticket-list">
                    {tickets.map((ticket) => (
                      <button key={ticket.id} className={classNames("ticket-item", selectedId === ticket.id && "active")} onClick={() => setSelectedId(ticket.id)}>
                        <div><strong>{ticket.subject}</strong><span>{ticket.category} · {relative(ticket.updated_at)}</span></div>
                        <Badge tone={ticket.status === "open" ? "lime" : ticket.status === "pending" ? "amber" : "outline"}>{ticket.status}</Badge>
                      </button>
                    ))}
                  </div>
                )
              ) : (
                <form className="ticket-form" onSubmit={createTicket}>
                  <Field label="Subject" required><Input value={composer.subject} onChange={(event) => setComposer({ ...composer, subject: event.target.value })} placeholder="Short summary" minLength={4} required /></Field>
                  <Field label="Category"><Select value={composer.category} onChange={(event) => setComposer({ ...composer, category: event.target.value })}>{CATEGORIES.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}</Select></Field>
                  <Field label="Message" required><Textarea rows={6} value={composer.body} onChange={(event) => setComposer({ ...composer, body: event.target.value })} placeholder="Describe the issue and include any round or bet reference." minLength={10} required /></Field>
                  <Button variant="lime" loading={busy} type="submit"><Plus size={15} /> Open ticket</Button>
                  <p className="form-note">Never share your password. Support will never ask for it.</p>
                </form>
              )}
            </aside>
            <section className="support-thread panel">
              {!selectedId ? (
                <EmptyState icon={<MessageSquare size={22} />} title="No conversation selected" body="Select a ticket to read the conversation, or open a new ticket on the left." />
              ) : (
                <>
                  <div className="thread-head">
                    <div><span className="eyebrow">{selected?.category || "support"}</span><h2>{selected?.subject || "Support ticket"}</h2><span><Clock3 size={13} /> Opened {dateTime(selected?.created_at)}</span></div>
                    <Badge tone={selected?.status === "open" ? "lime" : "outline"}>{selected?.status || "open"}</Badge>
                  </div>
                  <div className="thread-messages">
                    {messagesLoading ? <Skeleton className="sk-line" /> : threadError ? <ErrorState message={threadError} onRetry={() => setThreadVersion((v) => v + 1)} /> : messages.length === 0 ? <EmptyState title="No messages yet" body="Write the first message below." /> : messages.map((message) => (
                      <div className={classNames("thread-message", message.sender_id === user?.id ? "mine" : "theirs")} key={message.id}>
                        <div className="thread-message-meta"><strong>{message.sender_name || "Support"}</strong><span>{dateTime(message.created_at)}</span></div>
                        <p>{message.body}</p>
                        {message.is_internal && <Badge tone="amber">Internal note</Badge>}
                      </div>
                    ))}
                  </div>
                  <form className="thread-reply" onSubmit={sendReply}>
                    <Textarea rows={3} value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Write a reply to the support team…" />
                    <div><span><ShieldCheck size={13} /> Do not include passwords or full payment details.</span><Button variant="lime" size="sm" loading={busy} type="submit" disabled={!reply.trim()}><Send size={15} /> Send reply</Button></div>
                  </form>
                </>
              )}
            </section>
          </div>
        ) : (
          <div className="panel support-guest">
            <div>
              <span className="eyebrow">Support tickets</span>
              <h2>Sign in to open a ticket</h2>
              <p>{contacts.whatsappUrl ? "Ticket history and replies are tied to your account. You can still reach us directly on WhatsApp or by email without signing in." : "Ticket history and replies are tied to your account. You can still reach us by email without signing in."}</p>
            </div>
            <div className="support-guest-actions">
              <Link to="/login" className="btn btn-lime"><ArrowRight size={15} /> Sign in</Link>
              <Link to="/register" className="btn btn-secondary">Create an account</Link>
            </div>
          </div>
        )}
        <div className="support-help-strip">
          <div className="panel support-help-card">
            {contacts.whatsappUrl
              ? <MessageCircle size={20} />
              : <Mail size={20} />}
            <div>
              <strong>{contacts.whatsappUrl ? "WhatsApp support" : "Email support"}</strong>
              <span>{contacts.whatsappUrl ? "Message us on WhatsApp for account and payment questions." : "Email us and include your account email and any payment or round reference."}</span>
            </div>
            {contacts.whatsappUrl
              ? <a href={contacts.whatsappUrl} target="_blank" rel="noreferrer" className="text-btn">Open WhatsApp <ArrowRight size={13} /></a>
              : <a href={`mailto:${contacts.email}`} className="text-btn">Email support <ArrowRight size={13} /></a>}
          </div>
          <div className="panel support-help-card"><BookOpen size={20} /><div><strong>Help centre</strong><span>Getting started, deposits, 19X Originals, responsible play and account security.</span></div><Link to="/help" className="text-btn">Read articles <ArrowRight size={13} /></Link></div>
        </div>
      </div>
    </div>
  );
}
