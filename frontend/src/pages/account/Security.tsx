import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { KeyRound, Laptop, LockKeyhole, LogOut, ShieldCheck, Smartphone } from "lucide-react";
import { api } from "../../lib/api";
import type { SessionInfo } from "../../types";
import { useAuth } from "../../state/AuthContext";
import { useToast } from "../../state/ToastContext";
import { Badge, Button, EmptyState, ErrorState, Field, Input, Skeleton } from "../../components/UI";
import { classNames, dateTime, relative } from "../../lib/format";

export function AccountSecurity() {
  const { user, updateUser } = useAuth();
  const { push } = useToast();
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [twoFactorSetup, setTwoFactorSetup] = useState<{ secret: string; otpauthUri: string; qrDataUrl: string; account: string; issuer: string } | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [twoFactorRecovery, setTwoFactorRecovery] = useState<string[]>([]);
  const [twoFactorBusy, setTwoFactorBusy] = useState(false);
  const [twoFactorDisable, setTwoFactorDisable] = useState(false);

  const loadSessions = async () => {
    setLoading(true);
    try {
      const data = await api.sessions();
      setSessions(data.sessions);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your active sessions.");
    } finally { setLoading(false); }
  };

  useEffect(() => { loadSessions(); }, []);

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    if (next !== confirm) { push("New passwords do not match.", "error"); return; }
    setBusy(true);
    try {
      const data = await api.changePassword(current, next);
      push(data.message, "success", "Password updated");
      setCurrent(""); setNext(""); setConfirm(""); setShowForm(false);
      loadSessions();
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not update the password.", "error");
    } finally { setBusy(false); }
  };

  const revoke = async (id: string) => {
    try {
      await api.revokeSession(id);
      setSessions((items) => items.filter((session) => session.id !== id));
      push("Session signed out.", "success");
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not revoke that session.", "error");
    }
  };

  const startTwoFactorSetup = async () => {
    setTwoFactorBusy(true);
    try {
      const data = await api.setupTwoFactor();
      setTwoFactorSetup(data);
      setTwoFactorCode("");
      setTwoFactorRecovery([]);
      push("Scan the QR code with your authenticator app, then confirm a code.", "info", "Authenticator setup");
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not start two-factor setup.", "error");
    } finally { setTwoFactorBusy(false); }
  };

  const enableTwoFactor = async (event: FormEvent) => {
    event.preventDefault();
    setTwoFactorBusy(true);
    try {
      const data = await api.enableTwoFactor(twoFactorCode.trim());
      updateUser(data.user);
      setTwoFactorSetup(null);
      setTwoFactorCode("");
      setTwoFactorRecovery(data.recoveryCodes);
      push(data.message, "success", "Two-factor enabled");
      void loadSessions();
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not enable two-factor authentication.", "error");
    } finally { setTwoFactorBusy(false); }
  };

  const disableTwoFactor = async (event: FormEvent) => {
    event.preventDefault();
    setTwoFactorBusy(true);
    try {
      const data = await api.disableTwoFactor(twoFactorCode.trim());
      updateUser(data.user);
      setTwoFactorDisable(false);
      setTwoFactorCode("");
      push(data.message, "success", "Two-factor disabled");
      void loadSessions();
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not disable two-factor authentication.", "error");
    } finally { setTwoFactorBusy(false); }
  };

  return (
    <div className="account-subpage">
      <div className="subpage-head">
        <span className="eyebrow">Protection</span>
        <h2>Security & sessions</h2>
        <p>Manage your password and review every browser signed in to your account.</p>
      </div>
      <div className="security-grid">
        <section className="panel security-card">
          <div className="security-card-head"><span className="security-icon"><KeyRound size={19} /></span><div><h3>Password</h3><span>{user?.authProvider === "firebase" ? "Managed by Firebase secure sign-in." : "Last changed when you set your account password."}</span></div><Badge tone="outline">{user?.authProvider === "firebase" ? "Firebase" : "Protected"}</Badge></div>
          {user?.authProvider === "firebase" ? (
            <div className="security-card-body"><p>Your password is managed by Firebase Authentication. Use the secure email reset flow to choose a new password.</p><Link to="/forgot-password" className="btn btn-secondary btn-sm">Send reset link</Link></div>
          ) : !showForm ? (
            <div className="security-card-body"><p>Use at least 8 characters with a letter and a number. Changing your password signs out other sessions.</p><Button variant="secondary" size="sm" onClick={() => setShowForm(true)}>Change password</Button></div>
          ) : (
            <form className="security-form" onSubmit={changePassword}>
              <Field label="Current password" required><Input type="password" value={current} onChange={(event) => setCurrent(event.target.value)} autoComplete="current-password" required /></Field>
              <div className="form-two-col">
                <Field label="New password" required><Input type="password" value={next} onChange={(event) => setNext(event.target.value)} autoComplete="new-password" minLength={8} required /></Field>
                <Field label="Confirm new password" required><Input type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} autoComplete="new-password" required /></Field>
              </div>
              <div className="form-actions"><Button variant="lime" size="sm" loading={busy} type="submit">Update password</Button><button type="button" className="text-btn" onClick={() => setShowForm(false)}>Cancel</button></div>
            </form>
          )}
        </section>
        <section className="panel security-card twofa-card">
          <div className="security-card-head"><span className="security-icon"><ShieldCheck size={19} /></span><div><h3>Two-factor authentication</h3><span>Authenticator app codes at sign-in.</span></div><Badge tone={user?.twoFactorEnabled ? "lime" : "outline"}>{user?.twoFactorEnabled ? "Enabled" : "Off"}</Badge></div>
          <div className="security-card-body">
            {twoFactorRecovery.length > 0 ? (
              <div className="twofa-recovery">
                <strong>Save these recovery codes now</strong>
                <p>Each code works once if you lose access to your authenticator app. They are not shown again.</p>
                <div className="twofa-code-grid">{twoFactorRecovery.map((item) => <code key={item}>{item}</code>)}</div>
                <Button variant="lime" size="sm" onClick={() => setTwoFactorRecovery([])}>I have saved them</Button>
              </div>
            ) : twoFactorSetup ? (
              <div className="twofa-setup">
                <div className="twofa-setup-grid">
                  <img className="twofa-qr" src={twoFactorSetup.qrDataUrl} alt="Authenticator QR code" />
                  <div>
                    <p>Scan this QR code with Google Authenticator, Authy, Microsoft Authenticator or any TOTP app. You can also enter the setup key manually.</p>
                    <code className="twofa-secret">{twoFactorSetup.secret}</code>
                    <small>Account: {twoFactorSetup.account} · Issuer: {twoFactorSetup.issuer}</small>
                  </div>
                </div>
                <form className="security-form" onSubmit={enableTwoFactor}>
                  <Field label="6-digit code from your app" required>
                    <Input inputMode="numeric" autoComplete="one-time-code" value={twoFactorCode} onChange={(event) => setTwoFactorCode(event.target.value)} placeholder="123456" maxLength={6} required />
                  </Field>
                  <div className="form-actions">
                    <Button variant="lime" size="sm" loading={twoFactorBusy} type="submit">Verify &amp; enable 2FA</Button>
                    <button type="button" className="text-btn" onClick={() => { setTwoFactorSetup(null); setTwoFactorCode(""); }}>Cancel</button>
                  </div>
                </form>
              </div>
            ) : user?.twoFactorEnabled ? (
              twoFactorDisable ? (
                <form className="security-form" onSubmit={disableTwoFactor}>
                  <p>Enter a current authenticator code or one of your recovery codes to turn off two-factor authentication.</p>
                  <Field label="Authenticator or recovery code" required>
                    <Input autoComplete="one-time-code" value={twoFactorCode} onChange={(event) => setTwoFactorCode(event.target.value)} placeholder="123456 or XXXXX-XXXXX" required />
                  </Field>
                  <div className="form-actions">
                    <Button variant="secondary" size="sm" loading={twoFactorBusy} type="submit">Disable 2FA</Button>
                    <button type="button" className="text-btn" onClick={() => { setTwoFactorDisable(false); setTwoFactorCode(""); }}>Cancel</button>
                  </div>
                </form>
              ) : (
                <>
                  <p>Two-factor authentication is on. You will be asked for an authenticator code or recovery code whenever you sign in.</p>
                  <Button variant="secondary" size="sm" onClick={() => { setTwoFactorDisable(true); setTwoFactorCode(""); }}>Disable 2FA</Button>
                </>
              )
            ) : (
              <>
                <p>Add a 6-digit code from an authenticator app to protect your sign-in, account changes and withdrawals.</p>
                <Button variant="lime" size="sm" loading={twoFactorBusy} onClick={startTwoFactorSetup}>Set up authenticator</Button>
              </>
            )}
          </div>
        </section>
        <section className="panel security-card">
          <div className="security-card-head"><span className="security-icon"><ShieldCheck size={19} /></span><div><h3>Sign-in protection</h3><span>How 19xbet365 protects this account.</span></div><Badge tone="lime">Active</Badge></div>
          <div className="security-card-body">
            <p>Passwords are stored as salted scrypt hashes. Sessions use an HttpOnly, SameSite cookie and repeated failed sign-ins are rate limited by account and IP.</p>
            <Badge tone="outline">Email {user?.emailVerified ? "verified" : "not yet verified"}</Badge>
          </div>
        </section>
      </div>
      <section className="panel sessions-panel">
        <div className="panel-head"><span><Laptop size={15} /> Active sessions</span><Badge tone="outline">Signed-in browsers</Badge></div>
        {loading ? <div className="table-loading"><Skeleton className="sk-line" /><Skeleton className="sk-line" /></div> : error ? <ErrorState message={error} onRetry={loadSessions} /> : !sessions.length ? (
          <EmptyState icon={<Laptop size={22} />} title="No active sessions" body="Sign in again to create a new session." />
        ) : (
          <div className="session-list">
            {sessions.map((session) => (
              <div className={classNames("session-row", session.current && "current")} key={session.id}>
                <span className="session-icon">{session.user_agent?.toLowerCase().includes("mobile") ? <Smartphone size={18} /> : <Laptop size={18} />}</span>
                <div className="session-copy">
                  <strong>{session.current ? "This browser" : session.user_agent || "Unknown browser"}</strong>
                  <span>{session.ip || "IP unavailable"} · last active {relative(session.last_seen_at)}</span>
                  <small>Signed in {dateTime(session.created_at)} · expires {dateTime(session.expires_at)}</small>
                </div>
                {session.current ? <Badge tone="lime">Current</Badge> : <Button variant="ghost" size="sm" onClick={() => revoke(session.id)} icon={<LogOut size={14} />}>Sign out</Button>}
              </div>
            ))}
          </div>
        )}
      </section>
      <div className="security-note panel"><LockKeyhole size={18} /><div><strong>Session cookies are HttpOnly</strong><p>19X uses a server session cookie. Session tokens are hashed in PostgreSQL and never stored as plaintext in the browser.</p></div></div>
    </div>
  );
}
