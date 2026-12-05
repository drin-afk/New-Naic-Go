const nodemailer = require('nodemailer');
const env = require('../../config/env');

let transporter = null;
if (env.smtp.host) {
  transporter = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    requireTLS: !env.smtp.secure && env.isProd,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.password } : undefined,
  });
}

const isConfigured = () => Boolean(transporter);

/**
 * Send an email. When SMTP is not configured:
 *  - development: the message (including links) is printed to the server console;
 *  - production: nothing is sent and a warning is logged.
 */
async function sendMail({ to, subject, text, html }) {
  if (transporter) {
    try {
      await transporter.sendMail({ from: env.smtp.from, to, subject, text, ...(html ? { html } : {}) });
      return true;
    } catch (err) {
      const code = /^[A-Z0-9_]{1,30}$/.test(err.code || '') ? err.code : 'SMTP_FAILURE';
      console.error('[mail] delivery_failed', { code, responseCode: Number(err.responseCode) || undefined });
      if (env.isProd) throw new Error('Email delivery failed.');
      return false;
    }
  }
  if (!env.isProd) {
    console.warn('[mail] delivery_skipped: SMTP is not configured.');
    return false;
  }
  console.error('[mail] delivery_failed: SMTP is not configured.');
  throw new Error('Email delivery service is not configured on this server.');
}

module.exports = { sendMail, isConfigured };
