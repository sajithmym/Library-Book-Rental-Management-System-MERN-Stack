import nodemailer from 'nodemailer';
import type { Settings } from '../../config/settings.js';
import type { OrderRecord } from '../../config/models.js';
import { renderConfirmation } from './email.template.js';

export type SendConfirmation = (
  id: string,
  recipient: string,
  order: OrderRecord,
) => Promise<void>;

export function createEmailService(settings: Settings) {
  const transporter = nodemailer.createTransport({
    host: settings.SMTP_HOST,
    port: settings.SMTP_PORT,
    secure: settings.SMTP_SECURE,
    requireTLS: settings.NODE_ENV === 'production' && !settings.SMTP_SECURE,
    ...(settings.SMTP_USER && settings.SMTP_PASS
      ? { auth: { user: settings.SMTP_USER, pass: settings.SMTP_PASS } }
      : {}),
    dnsTimeout: 5000,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 20_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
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
      throw Object.assign(new Error('Recipient rejected'), {
        responseCode: 550,
      });
    }
  };
  return { send, close: () => transporter.close() };
}
