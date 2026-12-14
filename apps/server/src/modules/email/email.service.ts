import nodemailer from 'nodemailer';
import { EMAIL, MESSAGES } from '../../config/settings.js';
import type { Settings } from '../../config/settings.js';
import type { OrderRecord } from '../../config/models.js';
import { renderConfirmation } from './email.template.js';

export type SendConfirmation = (
  id: string,
  recipient: string,
  order: OrderRecord,
) => Promise<void>;

export function smtpOptions(settings: Settings) {
  return {
    host: settings.SMTP_HOST,
    port: settings.SMTP_PORT,
    secure: settings.SMTP_SECURE,
    // Require STARTTLS before login even when testing a real account locally.
    requireTLS: !settings.SMTP_SECURE && Boolean(settings.SMTP_USER),
    forceAuth: Boolean(settings.SMTP_USER),
    ...(settings.SMTP_USER && settings.SMTP_PASS
      ? { auth: { user: settings.SMTP_USER, pass: settings.SMTP_PASS } }
      : {}),
    ...EMAIL.smtpTimeouts,
    disableFileAccess: true,
    disableUrlAccess: true,
  };
}

export function createEmailService(settings: Settings) {
  const transporter = nodemailer.createTransport(smtpOptions(settings));
  const send: SendConfirmation = async (id, recipient, order) => {
    const domain = settings.MAIL_FROM.split('@')[1];
    const result = await transporter.sendMail({
      from: settings.MAIL_FROM,
      to: recipient,
      messageId: '<rental-' + id + '@' + domain + '>',
      ...renderConfirmation(id, order),
    });
    if (
      !result.accepted.some(
        (address) => address.toLowerCase() === recipient.toLowerCase(),
      )
    ) {
      throw Object.assign(new Error(MESSAGES.logs.recipientRejected), {
        responseCode: EMAIL.rejectedRecipientStatus,
        command: EMAIL.recipientCommand,
      });
    }
  };
  return {
    send,
    verify: () => transporter.verify(),
    close: () => transporter.close(),
  };
}
