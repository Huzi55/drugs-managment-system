import {
  isValidWhatsappRecipient,
  normalizeWhatsappRecipient,
} from "@/lib/phase2-helpers";

export interface WhatsAppSendResult {
  ok: boolean;
  configured: boolean;
  messageId: string | null;
  error: string | null;
}

export function isWhatsAppCloudConfigured(): boolean {
  return Boolean(
    process.env.WHATSAPP_CLOUD_TOKEN?.trim() &&
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  );
}

export async function sendWhatsAppCloudText(params: {
  to: string;
  body: string;
  fetchImpl?: typeof fetch;
}): Promise<WhatsAppSendResult> {
  const token = process.env.WHATSAPP_CLOUD_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();

  if (!token || !phoneNumberId) {
    return {
      ok: false,
      configured: false,
      messageId: null,
      error: "WhatsApp Cloud API credentials are not configured on the server.",
    };
  }

  if (!/^\d{5,25}$/.test(phoneNumberId)) {
    return {
      ok: false,
      configured: false,
      messageId: null,
      error: "Server WhatsApp Phone Number ID format is invalid.",
    };
  }

  if (!isValidWhatsappRecipient(params.to)) {
    return {
      ok: false,
      configured: true,
      messageId: null,
      error: "Invalid WhatsApp recipient phone number.",
    };
  }

  const recipient = normalizeWhatsappRecipient(params.to);
  const endpoint = `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`;
  const fetchFn = params.fetchImpl ?? fetch;

  try {
    const response = await fetchFn(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: recipient,
        type: "text",
        text: {
          preview_url: false,
          body: params.body.slice(0, 4096),
        },
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      let detail = `HTTP ${response.status}`;
      try {
        const errJson = (await response.json()) as {
          error?: { message?: string };
        };
        if (errJson?.error?.message) {
          detail = errJson.error.message.slice(0, 240);
        }
      } catch {
        // Ignore parse error on non-JSON failure body
      }
      return {
        ok: false,
        configured: true,
        messageId: null,
        error: detail,
      };
    }

    const data = (await response.json()) as {
      messages?: Array<{ id?: string }>;
    };
    const messageId = data?.messages?.[0]?.id ?? null;

    return {
      ok: true,
      configured: true,
      messageId,
      error: null,
    };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Network error contacting WhatsApp API";
    return {
      ok: false,
      configured: true,
      messageId: null,
      error: msg.slice(0, 240),
    };
  }
}
