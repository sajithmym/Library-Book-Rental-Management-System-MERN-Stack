import { loadEnvironmentFile } from '../../config/env.js';
import {
  ConfigurationError,
  loadSettings,
  MESSAGES,
} from '../../config/settings.js';
import { createEmailService } from './email.service.js';

const messages = MESSAGES.smtpCheck;

async function verify() {
  loadEnvironmentFile();
  const settings = loadSettings();
  const mail = createEmailService(settings);
  try {
    await mail.verify();
    console.info(messages.ready(settings.MAIL_PROVIDER));
  } finally {
    mail.close();
  }
}

try {
  await verify();
} catch (error) {
  // SMTP diagnostics may contain the mailbox address or the server's raw reply.
  if (error instanceof ConfigurationError) console.error(error.message);
  else if (error instanceof Error && 'code' in error && error.code === 'EAUTH')
    console.error(messages.login);
  else console.error(messages.failed);
  process.exitCode = 1;
}
