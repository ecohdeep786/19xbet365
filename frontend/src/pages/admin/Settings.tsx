import { useEffect, useState, type ChangeEvent } from "react";
import { Check, LockKeyhole, QrCode, RefreshCcw, Save, Settings, ShieldAlert, ShieldCheck, Upload } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../state/ToastContext";
import { Badge, Button, ErrorState, Input, Select, Skeleton } from "../../components/UI";
import { AdminHeader } from "./AdminLayout";
import { classNames, dateTime } from "../../lib/format";

interface Setting { key: string; value: unknown; description: string; updated_at: string }

const GROUPS: { title: string; description: string; keys: string[] }[] = [
  { title: "Platform identity", description: "Brand copy, support contacts and licence status shown on the public site.", keys: ["platformName", "platformTagline", "supportEmail", "supportWhatsapp", "licenseStatus"] },
  { title: "Operations", description: "Availability, gameplay and deposit controls.", keys: ["maintenanceMode", "registrationsEnabled", "liveUpdates", "responsibleGaming", "depositMode", "depositMin", "depositMax"] },
  { title: "Deposit QR & payment collection", description: "Upload your collection QR image (preferred), or configure collection UPI details, expiry and instructions.", keys: ["depositQrImageData", "depositUpiId", "depositPayeeName", "depositQrImageUrl", "depositQrExpiryMinutes", "depositInstructions"] },
  { title: "Withdrawals", description: "Bank withdrawal range and availability. Every request is paid after admin approval.", keys: ["withdrawalsEnabled", "withdrawalMin", "withdrawalMax"] },
  { title: "Risk controls", description: "Stake and payout caps that protect the platform and its players.", keys: ["maxSportsStake", "maxSportsPayout", "maxGameStake"] },
  { title: "Governance", description: "Operational log retention window (365-3,650 days). The audit ledger is immutable and preserved permanently.", keys: ["auditRetentionDays"] }
];

const LOCKED = new Set(["responsibleGaming"]);
const HIDDEN_KEYS = new Set(["realMoneyEnabled", "thirdPartyIntegrations", "kycRequired", "withdrawalWagerMultiplier"]);

async function fileToQrDataUrl(file: File): Promise<string> {
  if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) throw new Error("Upload a PNG, JPG or WebP QR image.");
  if (file.size > 2_000_000) throw new Error("Image is too large (max 2 MB).");
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read the image file."));
    reader.readAsDataURL(file);
  });
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error("Could not load the image."));
    element.src = dataUrl;
  });
  const maxDim = 720;
  const scale = Math.min(1, maxDim / Math.max(image.width || 1, image.height || 1));
  const width = Math.max(1, Math.round((image.width || 1) * scale));
  const height = Math.max(1, Math.round((image.height || 1) * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return dataUrl;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  const png = canvas.toDataURL("image/png");
  if (png.length <= 700_000) return png;
  const jpeg = canvas.toDataURL("image/jpeg", 0.9);
  if (jpeg.length <= 700_000) return jpeg;
  throw new Error("QR image is too large after compression. Use a smaller image.");
}

export function AdminSettingsPage() {
  const { push } = useToast();
  const [settings, setSettings] = useState<Setting[]>([]);
  const [drafts, setDrafts] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try { const data = await api.adminSettings(); setSettings(data.settings); setDrafts({}); setError(null); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not load configuration."); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const save = async (key: string) => {
    if (!(key in drafts)) return;
    setBusyKey(key);
    try {
      const data = await api.adminUpdateSetting(key, drafts[key]);
      push(data.message, "success", "Configuration saved");
      setSettings((current) => current.map((item) => item.key === key ? { ...item, value: drafts[key], updated_at: new Date().toISOString() } : item));
      setDrafts((current) => { const next = { ...current }; delete next[key]; return next; });
    } catch (err) { push(err instanceof Error ? err.message : "Could not save the setting.", "error"); }
    finally { setBusyKey(null); }
  };

  const setDraft = (key: string, value: unknown) => setDrafts((current) => ({ ...current, [key]: value }));
  const handleQrUpload = async (event: ChangeEvent<HTMLInputElement>, key: string) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await fileToQrDataUrl(file);
      setDraft(key, dataUrl);
      push("QR image ready. Press Save to publish it on the deposit page.", "info");
    } catch (err) {
      push(err instanceof Error ? err.message : "Could not read the QR image.", "error");
    }
  };
  const valueOf = (setting: Setting) => (setting.key in drafts ? drafts[setting.key] : setting.value);

  return (
    <div className="admin-page">
      <AdminHeader kicker="Governance" title="Platform configuration" body="Master-only controls for platform identity, operations, integrations, and audit retention. Every change is audited." actions={<><Badge tone="outline"><LockKeyhole size={12} /> Master-only</Badge><Button variant="secondary" size="sm" icon={<RefreshCcw size={15} />} onClick={load}>Refresh</Button></>} />
      <div className="settings-warning"><ShieldAlert size={18} /><div><strong>Upload your payment collection QR image here.</strong><span>Players see the uploaded QR on the deposit page, pay with any UPI app and submit the UTR. An admin verifies each payment against the collection account statement in Deposit review; an optional signed webhook can credit matching payments automatically. If no QR image is uploaded, a UPI ID configured here can generate a dynamic amount QR. Bank withdrawal requests are reviewed and paid after admin approval.</span></div></div>
      {loading ? <div className="settings-groups">{Array.from({ length: 3 }).map((_, index) => <div className="panel" key={index}><Skeleton className="sk-line" /><Skeleton className="sk-line" /></div>)}</div> : error ? <ErrorState message={error} onRetry={load} /> : (
        <div className="settings-groups">
          {GROUPS.map((group) => {
            const items = group.keys.map((key) => settings.find((setting) => setting.key === key)).filter(Boolean) as Setting[];
            const extra = settings.filter((setting) => !HIDDEN_KEYS.has(setting.key) && !GROUPS.some((item) => item.keys.includes(setting.key)));
            return (
              <section className="panel settings-group" key={group.title}>
                <div className="panel-head"><span><Settings size={15} /> {group.title}</span><span className="panel-note">{group.description}</span></div>
                {(group.title === "Governance" ? [...items, ...extra] : items).map((setting) => {
                  const locked = LOCKED.has(setting.key);
                  const value = valueOf(setting);
                  const changed = setting.key in drafts;
                  return (
                    <div className={classNames("setting-row", locked && "locked")} key={setting.key}>
                      <div className="setting-copy"><div><strong>{setting.key}</strong>{locked && <Badge tone="coral">HARD-LOCKED</Badge>}{changed && <Badge tone="amber">Unsaved</Badge>}</div><span>{setting.description}</span><small>Updated {dateTime(setting.updated_at)}</small></div>
                      <div className="setting-control">
                        {typeof setting.value === "boolean" ? (
                          <label className="admin-toggle"><input type="checkbox" aria-label={`${setting.key} toggle`} checked={!!value} disabled={locked} onChange={(event) => setDraft(setting.key, event.target.checked)} /><span /> {value ? "Enabled" : "Disabled"}</label>
                        ) : typeof setting.value === "number" ? (
                          <Input type="number" aria-label={setting.key} value={Number(value)} disabled={locked} onChange={(event) => setDraft(setting.key, Number(event.target.value))} />
                        ) : setting.key === "thirdPartyIntegrations" ? (
                          <Select aria-label={setting.key} value={String(value)} disabled={locked} onChange={(event) => setDraft(setting.key, event.target.value)}><option value="disabled">disabled</option><option value="simulation">simulation</option></Select>
                        ) : setting.key === "depositMode" ? (
                          <Select aria-label={setting.key} value={String(value)} disabled={locked} onChange={(event) => setDraft(setting.key, event.target.value)}><option value="qr">qr</option><option value="manual_review">manual_review</option><option value="sandbox">sandbox</option><option value="disabled">disabled</option></Select>
                        ) : setting.key === "depositQrImageData" ? (
                          <div className="qr-upload-control">
                            {(value as string) ? <img className="qr-upload-preview" src={String(value)} alt="Uploaded collection QR preview" /> : <div className="qr-upload-empty"><QrCode size={22} /><span>No QR uploaded</span></div>}
                            <div className="qr-upload-actions">
                              <label className="btn btn-secondary btn-sm qr-upload-btn">
                                <Upload size={14} /> Upload QR
                                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Upload payment QR image" onChange={(event) => handleQrUpload(event, setting.key)} />
                              </label>
                              {(value as string) && <Button variant="ghost" size="sm" onClick={() => setDraft(setting.key, "")}>Remove</Button>}
                            </div>
                            <small>PNG, JPG or WebP under 650 KB. This image is shown on the player deposit page as the payment QR.</small>
                          </div>
                        ) : setting.key === "supportWhatsapp" ? (
                          <Input aria-label={setting.key} inputMode="tel" value={String(value ?? "")} placeholder="e.g. 919876543210" disabled={locked} onChange={(event) => setDraft(setting.key, event.target.value.replace(/\D/g, "").slice(0, 15))} />
                        ) : setting.key === "depositInstructions" ? (
                          <Input aria-label={setting.key} value={String(value ?? "")} disabled={locked} onChange={(event) => setDraft(setting.key, event.target.value)} />
                        ) : (
                          <Input aria-label={setting.key} value={String(value ?? "")} disabled={locked} onChange={(event) => setDraft(setting.key, event.target.value)} />
                        )}
                        {changed && !locked && <Button variant="lime" size="sm" loading={busyKey === setting.key} onClick={() => save(setting.key)} icon={<Save size={14} />}>Save</Button>}
                      </div>
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}
      <div className="admin-fineprint"><ShieldCheck size={14} /> Every setting change records before/after values in the hash-chained audit trail.</div>
    </div>
  );
}
