import { describe, expect, it, vi } from 'vitest';
import {
  buildPasswordResetEmail,
  createPasswordResetMailer,
  resolveMailConfig,
} from '../src/email/mailer.js';

describe('mail configuration', () => {
  it('uses Gmail App Password settings with sensible defaults', () => {
    const config = resolveMailConfig({
      GMAIL_USER: 'sender@gmail.com',
      GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop',
    });
    expect(config).toEqual({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      user: 'sender@gmail.com',
      pass: 'abcd efgh ijkl mnop',
      from: 'CollabWrite <sender@gmail.com>',
    });
  });

  it('lets explicit SMTP_* variables override the Gmail shortcuts', () => {
    const config = resolveMailConfig({
      GMAIL_USER: 'gmail@gmail.com',
      GMAIL_APP_PASSWORD: 'gmail-pass',
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: 587,
      SMTP_USER: 'smtp-user',
      SMTP_PASS: 'smtp-pass',
      MAIL_FROM: 'CollabWrite <noreply@example.com>',
    });
    expect(config).toMatchObject({
      host: 'smtp.example.com',
      port: 587,
      secure: false,
      user: 'smtp-user',
      pass: 'smtp-pass',
      from: 'CollabWrite <noreply@example.com>',
    });
  });

  it('returns null unless both user and password are present', () => {
    expect(resolveMailConfig({})).toBeNull();
    expect(resolveMailConfig({ GMAIL_USER: 'sender@gmail.com' })).toBeNull();
    expect(resolveMailConfig({ GMAIL_APP_PASSWORD: 'secret' })).toBeNull();
  });
});

describe('password reset mailer', () => {
  it('builds a reset email with the link in text and html', () => {
    const email = buildPasswordResetEmail('https://app.example.com/reset-password?token=abc', 15);
    expect(email.subject).toMatch(/reset your collabwrite password/i);
    expect(email.text).toContain('https://app.example.com/reset-password?token=abc');
    expect(email.text).toContain('15 minutes');
    expect(email.html).toContain('href="https://app.example.com/reset-password?token=abc"');
  });

  it('sends through the configured transport', async () => {
    const sendMail = vi.fn(async (_message: Record<string, unknown>) => undefined);
    const transporter = { sendMail };
    const config = resolveMailConfig({
      GMAIL_USER: 'sender@gmail.com',
      GMAIL_APP_PASSWORD: 'app-password',
    });
    const mailer = createPasswordResetMailer(config, { transporter });
    expect(mailer.configured).toBe(true);

    await mailer.sendPasswordReset('user@example.com', 'https://app.example.com/reset-password?token=t');
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0]?.[0]).toMatchObject({
      from: 'CollabWrite <sender@gmail.com>',
      to: 'user@example.com',
      subject: 'Reset your CollabWrite password',
    });
  });

  it('marks an unconfigured mailer as disabled', async () => {
    const mailer = createPasswordResetMailer(null);
    expect(mailer.configured).toBe(false);
    await expect(mailer.sendPasswordReset('user@example.com', 'https://example.com')).rejects.toThrow(
      /not configured/i,
    );
  });
});
