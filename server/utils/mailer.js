import nodemailer from 'nodemailer';

let transport = null;
function getTransport() {
  if (transport || !process.env.SMTP_HOST) return transport;
  transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  return transport;
}

export const emailEnabled = () => !!process.env.SMTP_HOST;

/** Sends a plain email. Returns true if sent, false if SMTP is not configured or sending failed. */
export async function sendMail(to, subject, text) {
  const t = getTransport();
  if (!t) return false;
  try {
    await t.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject, text });
    return true;
  } catch (err) {
    console.error('Email send failed:', err.message);
    return false;
  }
}
