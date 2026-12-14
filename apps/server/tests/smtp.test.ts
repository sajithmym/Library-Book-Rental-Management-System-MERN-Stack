import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { ConfigurationError, loadSettings } from '../src/config/settings.js';
import { smtpOptions } from '../src/modules/email/email.service.js';

const privateMailbox = {
  PRIVATE_SMTP_HOST: 'mail.example.test',
  PRIVATE_SMTP_USER: 'library@example.test',
  PRIVATE_SMTP_PASS: randomBytes(24).toString('hex'),
};
const gmail = {
  GMAIL_USER: 'reader@example.test',
  GMAIL_APP_PASSWORD: randomBytes(8).toString('hex'),
};

test('Mailpit ignores real account credentials and cannot be used in production', () => {
  const config = {
    MAIL_PROVIDER: 'mailpit',
    ...privateMailbox,
    ...gmail,
    SMTP_USER: 'other',
  };
  const settings = loadSettings(config);
  const options = smtpOptions(settings);
  assert.equal(options.host, '127.0.0.1');
  assert.equal(options.port, 1025);
  assert.equal(options.auth, undefined);
  assert.equal(options.requireTLS, false);
  assert.equal('GMAIL_APP_PASSWORD' in settings, false);
  assert.equal('PRIVATE_SMTP_PASS' in settings, false);
  assert.throws(
    () =>
      loadSettings({
        ...config,
        NODE_ENV: 'production',
        APP_ORIGIN: 'https://example.test',
        JWT_SECRET: randomBytes(32).toString('hex'),
      }),
    /MAIL_PROVIDER/,
  );
});

test('private SMTP supports required STARTTLS and implicit TLS and preserves password characters', () => {
  const source = {
    ...privateMailbox,
    MAIL_PROVIDER: 'private',
    GMAIL_APP_PASSWORD: '',
    PRIVATE_SMTP_PASS: ' ' + privateMailbox.PRIVATE_SMTP_PASS + ' # ',
  };
  const settings = loadSettings(source);
  const starttls = smtpOptions(settings);
  assert.equal(starttls.host, source.PRIVATE_SMTP_HOST);
  assert.equal(starttls.port, 587);
  assert.equal(starttls.secure, false);
  assert.equal(starttls.requireTLS, true);
  assert.equal(starttls.forceAuth, true);
  assert.equal(starttls.auth?.pass, source.PRIVATE_SMTP_PASS);
  assert.equal(settings.MAIL_FROM, source.PRIVATE_SMTP_USER);
  const custom = loadSettings({
    ...source,
    PRIVATE_SMTP_PORT: '465',
    PRIVATE_SMTP_USER: 'account',
    PRIVATE_MAIL_FROM: 'orders@example.test',
  });
  assert.equal(custom.MAIL_FROM, 'orders@example.test');
  assert.equal(smtpOptions(custom).secure, true);
  assert.equal(smtpOptions(custom).requireTLS, false);
});

test('Gmail always uses the Google TLS endpoint and the selected account as sender', () => {
  const settings = loadSettings({
    ...privateMailbox,
    ...gmail,
    MAIL_PROVIDER: 'gmail',
    GMAIL_APP_PASSWORD: gmail.GMAIL_APP_PASSWORD.match(/.{4}/g)?.join(' '),
    SMTP_HOST: 'other.example.test',
    MAIL_FROM: 'other@example.test',
  });
  const options = smtpOptions(settings);
  assert.equal(options.host, 'smtp.gmail.com');
  assert.equal(options.port, 465);
  assert.equal(options.secure, true);
  assert.equal(options.auth?.user, gmail.GMAIL_USER);
  assert.equal(options.auth?.pass, gmail.GMAIL_APP_PASSWORD);
  assert.equal(settings.MAIL_FROM, gmail.GMAIL_USER);
  assert.equal('PRIVATE_SMTP_PASS' in settings, false);
});

test('invalid active profiles fail with variable names and never fall back to another mailbox', () => {
  const source = { ...privateMailbox, ...gmail, MAIL_PROVIDER: 'private' };
  for (const [field, override] of [
    ['MAIL_PROVIDER', { MAIL_PROVIDER: 'unknown' }],
    ['PRIVATE_SMTP_HOST', { PRIVATE_SMTP_HOST: 'https://mail.example.test' }],
    ['PRIVATE_SMTP_PORT', { PRIVATE_SMTP_PORT: '25' }],
    ['PRIVATE_SMTP_USER', { PRIVATE_SMTP_USER: '' }],
    ['PRIVATE_SMTP_PASS', { PRIVATE_SMTP_PASS: '   ' }],
    ['PRIVATE_MAIL_FROM', { PRIVATE_SMTP_USER: 'account' }],
    ['GMAIL_USER', { MAIL_PROVIDER: 'gmail', GMAIL_USER: '' }],
    [
      'GMAIL_APP_PASSWORD',
      { MAIL_PROVIDER: 'gmail', GMAIL_APP_PASSWORD: 'short' },
    ],
  ] as const) {
    assert.throws(
      () => loadSettings({ ...source, ...override }),
      (error) =>
        error instanceof ConfigurationError &&
        error.message.includes(field) &&
        !error.message.includes(privateMailbox.PRIVATE_SMTP_PASS) &&
        !error.message.includes(gmail.GMAIL_APP_PASSWORD),
    );
  }
});

test('existing SMTP variables still work without a provider switch', () => {
  const source = {
    SMTP_HOST: 'mail.example.test',
    SMTP_PORT: '2525',
    SMTP_USER: 'login',
    SMTP_PASS: privateMailbox.PRIVATE_SMTP_PASS,
    MAIL_FROM: 'library@example.test',
  };
  const options = smtpOptions(loadSettings(source));
  assert.equal(options.host, source.SMTP_HOST);
  assert.equal(options.port, 2525);
  assert.equal(options.requireTLS, true);
  assert.throws(() => loadSettings({ ...source, SMTP_PASS: '' }), /SMTP_PASS/);
});
