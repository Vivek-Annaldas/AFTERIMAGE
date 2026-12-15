import nodemailer from 'nodemailer';

export function createMailer(smtp) {
  if (!smtp) return null;
  const t = nodemailer.createTransport({ host: smtp.host, port: smtp.port, secure: smtp.port === 465, auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined });
  return { send: ({ to, subject, text }) => t.sendMail({ from: smtp.from, to, subject, text }) };
}
