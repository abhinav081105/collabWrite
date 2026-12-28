import nodemailer from 'nodemailer';
import type { Env } from '../config/env.js';

export interface MailConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export interface PasswordResetMailer {
  readonly configured: boolean;
  sendPasswordReset(to: string, resetUrl: string): Promise<void>;
}

export interface MailTransport {
  sendMail(message: {
    from: string;
    to: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<unknown>;
}

export function resolveMailConfig(
  source: Pick<
    Partial<Env>,
    'SMTP_HOST' | 'SMTP_PORT' | 'SMTP_USER' | 'SMTP_PASS' | 'GMAIL_USER' | 'GMAIL_APP_PASSWORD' | 'MAIL_FROM'
  >,
): MailConfig | null {
  const user = (source.SMTP_USER ?? source.GMAIL_USER ?? '').trim();
  const pass = (source.SMTP_PASS ?? source.GMAIL_APP_PASSWORD ?? '').trim();
  if (!user || !pass) return null;
  const host = (source.SMTP_HOST ?? '').trim() || 'smtp.gmail.com';
  const port = source.SMTP_PORT ?? 465;
  return {
    host,
    port,
    secure: port === 465,
    user,
    pass,
    from: (source.MAIL_FROM ?? '').trim() || `CollabWrite <${user}>`,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildPasswordResetEmail(
  resetUrl: string,
  expiresInMinutes = 30,
): { subject: string; text: string; html: string } {
  const subject = 'Reset your CollabWrite password';
  const text = [
    'We received a request to reset your CollabWrite password.',
    '',
    `Open this link to choose a new password (valid for ${expiresInMinutes} minutes):`,
    resetUrl,
    '',
    'If you did not request this, you can safely ignore this email.',
  ].join('\n');
  const safeUrl = escapeHtml(resetUrl);
  const html = [
    '<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#0f172a">',
    '<h2 style="font-size:20px">Reset your CollabWrite password</h2>',
    '<p>We received a request to reset your CollabWrite password.</p>',
    `<p><a href="${safeUrl}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px">Choose a new password</a></p>`,
    `<p style="color:#475569;font-size:13px">This link is valid for ${expiresInMinutes} minutes. If the button does not work, paste this URL into your browser:<br><span style="word-break:break-all">${safeUrl}</span></p>`,
    '<p style="color:#475569;font-size:13px">If you did not request this, you can safely ignore this email.</p>',
    '</div>',
  ].join('');
  return { subject, text, html };
}

export function createPasswordResetMailer(
  config: MailConfig | null,
  options: { transporter?: MailTransport; expiresInMinutes?: number } = {},
): PasswordResetMailer {
  if (!config) {
    return {
      configured: false,
      async sendPasswordReset() {
        throw new Error('Email delivery is not configured');
      },
    };
  }

  const transporter =
    options.transporter ??
    nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: { user: config.user, pass: config.pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  const expiresInMinutes = options.expiresInMinutes ?? 30;

  return {
    configured: true,
    async sendPasswordReset(to, resetUrl) {
      const email = buildPasswordResetEmail(resetUrl, expiresInMinutes);
      await transporter.sendMail({
        from: config.from,
        to,
        subject: email.subject,
        text: email.text,
        html: email.html,
      });
    },
  };
}

export function createPasswordResetMailerFromEnv(source: Env): PasswordResetMailer {
  const config = resolveMailConfig(source);
  const expiresInMinutes = Math.max(1, Math.round(source.PASSWORD_RESET_TTL_MS / 60000));
  return createPasswordResetMailer(config, { expiresInMinutes });
}
