import type { EmailConfig } from "../../config/env";
import { escapeHtml } from "../../utils/slug";

export interface SendEmailInput {
  enquiryId: string;
  attemptNumber?: number;
  replyTo: string;
  subject: string;
  bodyText: string;
}

export interface SendEmailResult {
  providerMessageId: string;
}

export class EmailDeliveryError extends Error {
  readonly errorCode: string;
  readonly retryable: boolean;

  constructor(message: string, errorCode: string, retryable: boolean) {
    super(message);
    this.errorCode = errorCode;
    this.retryable = retryable;
  }
}

export async function sendViaResend(
  config: EmailConfig,
  input: SendEmailInput,
): Promise<SendEmailResult> {
  const html = `<div style="font-family:sans-serif;line-height:1.6;color:#173d32">
    <h2 style="margin-bottom:8px;">${escapeHtml(input.subject)}</h2>
    <pre style="white-space:pre-wrap;font-family:inherit;background:#f5f6f2;padding:16px;border-radius:8px;">${escapeHtml(input.bodyText)}</pre>
    <p style="font-size:12px;color:#52665e;">Enquiry ID: ${escapeHtml(input.enquiryId)}</p>
  </div>`;

  const attemptSuffix = input.attemptNumber ? `-a${input.attemptNumber}` : "";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `solace-enquiry-${input.enquiryId}${attemptSuffix}`,
    },
    body: JSON.stringify({
      from: config.from,
      to: config.to,
      reply_to: input.replyTo,
      subject: input.subject,
      text: input.bodyText,
      html,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const retryable =
      response.status === 429 || response.status >= 500 || response.status === 408;
    let errorCode = `RESEND_HTTP_${response.status}`;
    try {
      const body = (await response.json()) as { name?: string };
      if (body.name) errorCode = `RESEND_${body.name.toUpperCase()}`;
    } catch {
      /* ignore non-JSON body */
    }
    throw new EmailDeliveryError(
      `Resend failed with status ${response.status}.`,
      errorCode,
      retryable,
    );
  }

  const result = (await response.json()) as { id?: string };
  if (!result.id) {
    throw new EmailDeliveryError(
      "Resend accepted request without returning an ID.",
      "RESEND_MISSING_ID",
      false,
    );
  }

  return { providerMessageId: result.id };
}
