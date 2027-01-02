export interface SupportContacts {
  email: string;
  whatsapp: string;
  whatsappUrl: string | null;
}

const DEFAULT_MESSAGE = "Hello 19xbet365 support, I need help with my account.";

export function supportContacts(settings?: Record<string, unknown> | null): SupportContacts {
  const rawEmail = typeof settings?.supportEmail === "string" ? settings.supportEmail.trim() : "";
  const email = rawEmail || "support@19xbet365.com";
  const rawNumber = settings?.supportWhatsapp == null ? "" : String(settings.supportWhatsapp);
  const whatsapp = rawNumber.replace(/\D/g, "").slice(0, 15);
  const whatsappUrl = /^\d{8,15}$/.test(whatsapp)
    ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(DEFAULT_MESSAGE)}`
    : null;
  return { email, whatsapp, whatsappUrl };
}

export function formatWhatsapp(number: string) {
  if (!/^\d{8,15}$/.test(number)) return number;
  return `+${number}`;
}
