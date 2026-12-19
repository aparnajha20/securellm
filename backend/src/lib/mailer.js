import nodemailer from 'nodemailer';
import { config } from '../config.js';

let transport = null;
if (config.smtp) {
  transport = nodemailer.createTransport({
    host: config.smtp.host, port: config.smtp.port, secure: config.smtp.port === 465,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  });
}

export async function sendMail({ to, subject, text }) {
  if (!transport) {
    // No SMTP configured: in development print to the server console only (never to the client).
    if (!config.isProd) console.log(`\n[mail:dev] To: ${to}\nSubject: ${subject}\n${text}\n`);
    else console.warn('[mail] SMTP not configured; email to %s not sent', to);
    return;
  }
  await transport.sendMail({ from: config.smtp.from, to, subject, text });
}
