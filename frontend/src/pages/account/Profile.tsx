import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Copy, Download, Mail, ShieldAlert, ShieldCheck, UserRound } from "lucide-react";
import { api } from "../../lib/api";
import { firebaseActionSettings, firebaseErrorMessage, getFirebaseAuth } from "../../lib/firebase";
import { useAuth } from "../../state/AuthContext";
import { useToast } from "../../state/ToastContext";
import { Avatar, Badge, Button, CopyButton, Field, Input, Modal, Select } from "../../components/UI";
import { dateShort } from "../../lib/format";

export function AccountProfile() {
  const { user, updateUser, logout } = useAuth();
  const { push } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    displayName: user?.displayName || "",
    country: user?.country || "Global",
    phone: user?.phone || "",
    marketingOptIn: user?.marketingOptIn || false
  });
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [emailForm, setEmailForm] = useState({ newEmail: "", currentPassword: "" });
  const [emailBusy, setEmailBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [closeConfirm, setCloseConfirm] = useState("");
  const [closeBusy, setCloseBusy] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);

  if (!user) return null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true); setSaved(false);
    try {
      const data = await api.updateProfile(form);
      updateUser(data.user);
      push("Profile saved.", "success");
      setSaved(true);
    } catch (error) {
      push(error instanceof Error ? error.message : "Could not save your profile.", "error");
    } finally { setBusy(false); }
  };

  const submitEmail = async (event: FormEvent) => {
    event.preventDefault();
    const newEmail = emailForm.newEmail.trim().toLowerCase();
    if (!newEmail || !emailForm.currentPassword) {
      push("Enter your new email and current password.", "error");
      return;
    }
    setEmailBusy(true);
    try {
      if (user.authProvider === "firebase") {
        const auth = await getFirebaseAuth();
        if (!auth?.currentUser) throw new Error("Sign in with your secure identity first.");
        const { EmailAuthProvider, reauthenticateWithCredential, verifyBeforeUpdateEmail } = await import("firebase/auth");
        const credential = EmailAuthProvider.credential(auth.currentUser.email || user.email, emailForm.currentPassword);
        await reauthenticateWithCredential(auth.currentUser, credential);
        await verifyBeforeUpdateEmail(auth.currentUser, newEmail, firebaseActionSettings());
        push("Verification link sent to your new email. Open it, then sign in again with the new address.", "success", "Email change pending");
      } else {
        const data = await api.changeEmail(newEmail, emailForm.currentPassword);
        updateUser(data.user);
        push(data.message, "success", "Email updated");
      }
      setEmailForm({ newEmail: "", currentPassword: "" });
    } catch (error) {
      const message = (error as { code?: string })?.code?.startsWith("auth/")
        ? firebaseErrorMessage(error)
        : error instanceof Error ? error.message : "Could not change your email.";
      push(message, "error");
    } finally {
      setEmailBusy(false);
    }
  };

  const downloadData = async () => {
    setExportBusy(true);
    try {
      const data = await api.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `19xbet365-data-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      push("Your account data export has been downloaded.", "success", "Data export ready");
    } catch (error) {
      push(error instanceof Error ? error.message : "Could not export your account data.", "error");
    } finally {
      setExportBusy(false);
    }
  };

  const closeAccount = async () => {
    setCloseBusy(true);
    setCloseError(null);
    try {
      const data = await api.closeAccount(closeConfirm.trim());
      push(data.message, "success", "Account closed");
      setCloseOpen(false);
      await logout();
      navigate("/");
    } catch (error) {
      setCloseError(error instanceof Error ? error.message : "Could not close your account.");
    } finally {
      setCloseBusy(false);
    }
  };

  return (
    <div className="account-subpage">
      <div className="subpage-head">
        <span className="eyebrow">Account</span>
        <h2>Profile & identity</h2>
        <p>Keep your display details current, manage your sign-in email, and download or close your account.</p>
      </div>
      <div className="profile-grid">
        <section className="panel profile-card">
          <div className="profile-avatar-row">
            <Avatar name={user.displayName} seed={user.avatarSeed} size={82} />
            <div>
              <h3>{user.displayName}</h3>
              <span>@{user.username}</span>
              <div className="profile-badges"><Badge tone="cyan">Level {user.level}</Badge><Badge tone="outline">{user.roleName}</Badge></div>
            </div>
          </div>
          <div className="profile-facts">
            <div><span>Email</span><strong>{user.email}</strong></div>
            <div><span>Username</span><strong>@{user.username}</strong></div>
            <div><span>Referral code</span><strong>{user.referralCode} <CopyButton value={user.referralCode} label="" /></strong></div>
            <div><span>Member since</span><strong>{dateShort(user.createdAt)}</strong></div>
            <div><span>Last sign-in</span><strong>{dateShort(user.lastLoginAt)}</strong></div>
            <div><span>Status</span><strong className="lime-text"><Check size={13} /> {user.status}</strong></div>
          </div>
        </section>
        <form className="panel profile-form" onSubmit={submit}>
          <div className="panel-head"><span><UserRound size={15} /> Editable details</span><span className="panel-note">Saved to your account</span></div>
          <Field label="Display name" required>
            <Input value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} minLength={2} maxLength={60} required />
          </Field>
          <div className="form-two-col">
            <Field label="Country">
              <Select value={form.country} onChange={(event) => setForm({ ...form, country: event.target.value })}>
                {["United Kingdom", "Ireland", "Germany", "France", "Spain", "Italy", "Sweden", "Canada", "United States", "Brazil", "Nigeria", "India", "Japan", "Australia", "Global"].map((country) => <option key={country} value={country}>{country}</option>)}
              </Select>
            </Field>
            <Field label="Phone" hint="Optional">
              <Input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="+91 98765 43210" />
            </Field>
          </div>
          <label className="checkline"><input type="checkbox" checked={form.marketingOptIn} onChange={(event) => setForm({ ...form, marketingOptIn: event.target.checked })} /> Send me token promotions and tournament news.</label>
          <div className="form-actions">
            <Button variant="lime" loading={busy} type="submit">{saved ? <><Check size={16} /> Saved</> : "Save changes"}</Button>
            <span className="form-note">Username changes require support verification.</span>
          </div>
        </form>
      </div>
      <section className="panel identity-panel">
        <div className="identity-icon"><ShieldCheck size={20} /></div>
        <div>
          <h3>Identity verification</h3>
          <p>KYC verification is required before a bank withdrawal. Submit your legal name, date of birth, country and document reference from Identity verification; the compliance team reviews it manually. Document uploads and third-party KYC providers are not connected yet.</p>
        </div>
        <Badge tone="amber">Required for withdrawals</Badge>
      </section>
      <section className="panel identity-panel">
        <div className="identity-icon"><Mail size={20} /></div>
        <div>
          <h3>Contact preferences</h3>
          <p>Security alerts are always delivered to your notification centre. Marketing messages are optional and can be turned off at any time.</p>
        </div>
        <CopyButton value={user.email} label="Copy email" />
      </section>

      <form className="panel identity-panel profile-email-panel" onSubmit={submitEmail}>
        <div className="identity-icon"><Mail size={20} /></div>
        <div className="profile-email-fields">
          <h3>Change account email</h3>
          <p>
            {user.authProvider === "firebase"
              ? "Confirm your current password. Firebase sends a verification link to the new address, then your 19xbet365 email updates when you next sign in."
              : "Confirm your current password to change your sign-in email."}
          </p>
          <div className="form-two-col">
            <Field label="New email" required>
              <Input type="email" value={emailForm.newEmail} onChange={(event) => setEmailForm({ ...emailForm, newEmail: event.target.value })} placeholder="new@example.com" required autoComplete="email" />
            </Field>
            <Field label="Current password" required>
              <Input type="password" value={emailForm.currentPassword} onChange={(event) => setEmailForm({ ...emailForm, currentPassword: event.target.value })} required autoComplete="current-password" />
            </Field>
          </div>
          <div className="form-actions">
            <Button variant="secondary" size="sm" type="submit" loading={emailBusy}>Update email</Button>
          </div>
        </div>
      </form>

      <section className="panel identity-panel">
        <div className="identity-icon"><Download size={20} /></div>
        <div>
          <h3>Your data & privacy</h3>
          <p>Download a machine-readable copy of your account profile, ledger, bets, game rounds, deposits, withdrawals (bank details masked), notifications and audit trail. You can close your account once your balance is zero and no bets, rounds, deposits, withdrawals or fantasy entries are open; financial records are retained for legal and audit purposes.</p>
        </div>
        <div className="profile-data-actions">
          <Button variant="secondary" size="sm" loading={exportBusy} onClick={downloadData} icon={<Download size={14} />}>Download my data</Button>
          <Button variant="danger" size="sm" onClick={() => { setCloseConfirm(""); setCloseError(null); setCloseOpen(true); }} icon={<ShieldAlert size={14} />}>Close account</Button>
        </div>
      </section>

      <Modal
        open={closeOpen}
        onClose={() => setCloseOpen(false)}
        title="Close your 19xbet365 account"
        footer={<><Button variant="secondary" onClick={() => setCloseOpen(false)}>Cancel</Button><Button variant="danger" loading={closeBusy} disabled={closeConfirm.trim().toUpperCase() !== "CLOSE MY ACCOUNT"} onClick={closeAccount}>Close account</Button></>}
      >
        <p className="modal-copy">This signs you out everywhere and permanently closes your account. Withdraw any remaining tokens and settle open bets/entries first. Financial ledger and audit records are retained for legal and compliance purposes.</p>
        {closeError && <div className="form-error">{closeError}</div>}
        <Field label='Type "CLOSE MY ACCOUNT" to confirm' required>
          <Input value={closeConfirm} onChange={(event) => setCloseConfirm(event.target.value)} placeholder="CLOSE MY ACCOUNT" autoComplete="off" />
        </Field>
      </Modal>
    </div>
  );
}
