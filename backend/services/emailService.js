/**
 * Email Delivery Service Abstraction
 * TENZAL Luxury Resort
 *
 * Supported providers via EMAIL_PROVIDER env var:
 * - 'resend'  : Sends via Resend HTTP API (requires RESEND_API_KEY + EMAIL_FROM)
 * - 'webhook' : Sends JSON payload to EMAIL_WEBHOOK_URL (optional EMAIL_WEBHOOK_TOKEN)
 * - 'smtp'    : Sends via optional 'nodemailer' package if installed + SMTP_* env vars
 * - 'memory'  : Test-only in-memory capture outbox (strictly allowed only when NODE_ENV=test)
 *
 * Security Guarantees:
 * - NEVER logs plaintext reset tokens, verification tokens, or sensitive email bodies.
 * - NEVER returns tokens in production API responses.
 * - Fails safely when external email credentials are not provisioned in local dev.
 */

const { getNormalizedNodeEnv } = require('../config/envConfig');

const testOutbox = [];

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getEmailConfig(env = process.env) {
  const provider = String(env.EMAIL_PROVIDER || '').trim().toLowerCase();
  const from = String(env.EMAIL_FROM || 'TENZAL Luxury Resort <no-reply@tenzalresort.com>').trim();
  const webAdminUrl = String(env.WEB_ADMIN_URL || 'http://localhost:5173').trim().replace(/\/+$/, '');
  const mobileResetBaseUrl = String(env.MOBILE_RESET_URL || webAdminUrl).trim().replace(/\/+$/, '');
  return {
    provider,
    from,
    webAdminUrl,
    mobileResetBaseUrl,
    resendApiKey: String(env.RESEND_API_KEY || '').trim(),
    webhookUrl: String(env.EMAIL_WEBHOOK_URL || '').trim(),
    webhookToken: String(env.EMAIL_WEBHOOK_TOKEN || '').trim(),
    smtpHost: String(env.SMTP_HOST || '').trim(),
    smtpPort: Number(env.SMTP_PORT || 587),
    smtpSecure: String(env.SMTP_SECURE || '').trim().toLowerCase() === 'true',
    smtpUser: String(env.SMTP_USER || '').trim(),
    smtpPass: String(env.SMTP_PASS || '').trim(),
  };
}

function isEmailConfigured(env = process.env) {
  const cfg = getEmailConfig(env);
  if (cfg.provider === 'memory' && getNormalizedNodeEnv(env) === 'test') return true;
  if (cfg.provider === 'resend' && cfg.resendApiKey) return true;
  if (cfg.provider === 'webhook' && cfg.webhookUrl) return true;
  if (cfg.provider === 'smtp' && cfg.smtpHost) return true;
  return false;
}

async function sendEmail({ to, subject, text, html, meta = {} }, env = process.env) {
  const cfg = getEmailConfig(env);
  const nodeEnv = getNormalizedNodeEnv(env);

  if (cfg.provider === 'memory') {
    if (nodeEnv !== 'test') {
      return { delivered: false, provider: 'memory', reason: 'MEMORY_TRANSPORT_TEST_ONLY' };
    }
    testOutbox.push({
      to,
      from: cfg.from,
      subject,
      text,
      html,
      meta,
      sentAt: new Date().toISOString(),
    });
    return { delivered: true, provider: 'memory' };
  }

  if (cfg.provider === 'resend' && cfg.resendApiKey) {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: cfg.from,
        to: Array.isArray(to) ? to : [to],
        subject,
        text,
        html,
      }),
    });
    if (!response.ok) {
      throw new Error(`Resend email delivery failed with status ${response.status}.`);
    }
    return { delivered: true, provider: 'resend' };
  }

  if (cfg.provider === 'webhook' && cfg.webhookUrl) {
    const headers = { 'Content-Type': 'application/json' };
    if (cfg.webhookToken) {
      headers.Authorization = `Bearer ${cfg.webhookToken}`;
    }
    const response = await fetch(cfg.webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ from: cfg.from, to, subject, text, html }),
    });
    if (!response.ok) {
      throw new Error(`Email webhook delivery failed with status ${response.status}.`);
    }
    return { delivered: true, provider: 'webhook' };
  }

  if (cfg.provider === 'smtp' && cfg.smtpHost) {
    let nodemailer;
    try {
      nodemailer = require('nodemailer');
    } catch {
      console.warn('[EmailService] EMAIL_PROVIDER=smtp selected, but optional nodemailer package is not installed.');
      return { delivered: false, provider: 'smtp', reason: 'SMTP_DRIVER_NOT_INSTALLED' };
    }
    const transporter = nodemailer.createTransport({
      host: cfg.smtpHost,
      port: cfg.smtpPort,
      secure: cfg.smtpSecure,
      ...(cfg.smtpUser ? { auth: { user: cfg.smtpUser, pass: cfg.smtpPass } } : {}),
    });
    await transporter.sendMail({ from: cfg.from, to, subject, text, html });
    return { delivered: true, provider: 'smtp' };
  }

  // Provider unconfigured: never log tokens or email body content
  console.warn(
    `[EmailService] External email provider is not configured (EMAIL_PROVIDER='${cfg.provider || 'unset'}'). Skipped delivery for template '${meta.template || 'generic'}'.`
  );
  return { delivered: false, provider: 'unconfigured', reason: 'EMAIL_PROVIDER_UNCONFIGURED' };
}

async function sendPasswordResetEmail({ to, name, resetToken, expiresMinutes = 30 }) {
  const cfg = getEmailConfig();
  const safeName = escapeHtml(name || 'Guest');
  const resetUrl = `${cfg.webAdminUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;

  const subject = 'TENZAL Luxury Resort — Password Reset Instructions';
  const text = [
    `Hello ${name || 'Guest'},`,
    '',
    'We received a request to reset the password for your TENZAL Luxury Resort account.',
    `Use the single-use reset link below (valid for ${expiresMinutes} minutes):`,
    resetUrl,
    '',
    `If using the TENZAL mobile app, enter your reset code in the Reset Password screen: ${resetToken}`,
    '',
    'If you did not request this password reset, you can safely ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: Georgia, serif; color: #183642; max-width: 560px; margin: 0 auto; padding: 24px; background: #FAF9F4;">
      <h2 style="margin-top: 0; color: #275965;">TENZAL Luxury Resort</h2>
      <p>Hello ${safeName},</p>
      <p>We received a request to reset your account password. This single-use link expires in <strong>${Number(expiresMinutes)} minutes</strong>.</p>
      <p style="margin: 24px 0;">
        <a href="${escapeHtml(resetUrl)}" style="background: #275965; color: #ffffff; padding: 12px 20px; text-decoration: none; border-radius: 8px; display: inline-block;">
          Reset Password
        </a>
      </p>
      <p style="font-size: 13px; color: #475569;">If you are resetting from the mobile app, paste your single-use code into the Reset Password screen:</p>
      <p style="font-family: monospace; background: #ffffff; padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 6px; word-break: break-all;">${escapeHtml(resetToken)}</p>
      <p style="font-size: 12px; color: #64748b;">If you did not request this change, no action is required.</p>
    </div>
  `;

  return sendEmail({
    to,
    subject,
    text,
    html,
    meta: { template: 'password_reset', token: resetToken },
  });
}

async function sendEmailVerificationEmail({ to, name, verificationToken, expiresHours = 24 }) {
  const cfg = getEmailConfig();
  const safeName = escapeHtml(name || 'Guest');
  const verifyUrl = `${cfg.webAdminUrl}/verify-email?token=${encodeURIComponent(verificationToken)}`;

  const subject = 'TENZAL Luxury Resort — Verify Your Email Address';
  const text = [
    `Hello ${name || 'Guest'},`,
    '',
    'Welcome to TENZAL Luxury Resort in Haputale.',
    `Please verify your email address within ${expiresHours} hours using the link below:`,
    verifyUrl,
    '',
    `Verification code: ${verificationToken}`,
  ].join('\n');

  const html = `
    <div style="font-family: Georgia, serif; color: #183642; max-width: 560px; margin: 0 auto; padding: 24px; background: #FAF9F4;">
      <h2 style="margin-top: 0; color: #275965;">Welcome to TENZAL Luxury Resort</h2>
      <p>Hello ${safeName},</p>
      <p>Please verify your email address within ${Number(expiresHours)} hours to secure your account and manage resort reservations.</p>
      <p style="margin: 24px 0;">
        <a href="${escapeHtml(verifyUrl)}" style="background: #275965; color: #ffffff; padding: 12px 20px; text-decoration: none; border-radius: 8px; display: inline-block;">
          Verify Email Address
        </a>
      </p>
    </div>
  `;

  return sendEmail({
    to,
    subject,
    text,
    html,
    meta: { template: 'email_verification', token: verificationToken },
  });
}

async function sendBookingConfirmationEmail({ to, name, booking }) {
  if (!to || !booking) return { delivered: false, reason: 'MISSING_RECIPIENT' };
  const subject = `TENZAL Luxury Resort — Reservation ${booking.reference}`;
  const text = [
    `Hello ${name || booking.guest_name || 'Guest'},`,
    '',
    `Your reservation request (${booking.reference}) has been received.`,
    `Room: ${booking.room_name || booking.room_number}`,
    `Check-in: ${booking.check_in}`,
    `Check-out: ${booking.check_out}`,
    `Status: ${booking.status}`,
    `Total: LKR ${Number(booking.total_amount || 0).toLocaleString()}`,
  ].join('\n');

  const html = `
    <div style="font-family: Georgia, serif; color: #183642; max-width: 560px; margin: 0 auto; padding: 24px; background: #FAF9F4;">
      <h2 style="margin-top: 0; color: #275965;">TENZAL Reservation Received</h2>
      <p>Hello ${escapeHtml(name || booking.guest_name || 'Guest')},</p>
      <p>Reference: <strong>${escapeHtml(booking.reference)}</strong></p>
      <p>Room: ${escapeHtml(booking.room_name || booking.room_number)}<br/>
      Dates: ${escapeHtml(booking.check_in)} to ${escapeHtml(booking.check_out)}<br/>
      Total: LKR ${escapeHtml(Number(booking.total_amount || 0).toLocaleString())}</p>
    </div>
  `;

  return sendEmail({
    to,
    subject,
    text,
    html,
    meta: { template: 'booking_confirmation', reference: booking.reference },
  });
}

async function sendBookingCancellationEmail({ to, name, booking, reason = '' }) {
  if (!to || !booking) return { delivered: false, reason: 'MISSING_RECIPIENT' };
  const subject = `TENZAL Luxury Resort — Reservation ${booking.reference} Cancelled`;
  const text = [
    `Hello ${name || booking.guest_name || 'Guest'},`,
    '',
    `Your reservation (${booking.reference}) for ${booking.check_in} to ${booking.check_out} has been cancelled.`,
    reason ? `Reason: ${reason}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const html = `
    <div style="font-family: Georgia, serif; color: #183642; max-width: 560px; margin: 0 auto; padding: 24px; background: #FAF9F4;">
      <h2 style="margin-top: 0; color: #275965;">TENZAL Reservation Cancelled</h2>
      <p>Hello ${escapeHtml(name || booking.guest_name || 'Guest')},</p>
      <p>Your reservation <strong>${escapeHtml(booking.reference)}</strong> (${escapeHtml(booking.check_in)} to ${escapeHtml(booking.check_out)}) has been cancelled.</p>
      ${reason ? `<p>Reason: ${escapeHtml(reason)}</p>` : ''}
    </div>
  `;

  return sendEmail({
    to,
    subject,
    text,
    html,
    meta: { template: 'booking_cancellation', reference: booking.reference },
  });
}

function getTestOutbox() {
  if (getNormalizedNodeEnv(process.env) !== 'test') {
    return [];
  }
  return testOutbox.slice();
}

function clearTestOutbox() {
  testOutbox.length = 0;
}

module.exports = {
  getEmailConfig,
  isEmailConfigured,
  sendEmail,
  sendPasswordResetEmail,
  sendEmailVerificationEmail,
  sendBookingConfirmationEmail,
  sendBookingCancellationEmail,
  getTestOutbox,
  clearTestOutbox,
};
