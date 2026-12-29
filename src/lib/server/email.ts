import "server-only";

import { after } from "next/server";
import nodemailer from "nodemailer";
import { WELCOME_PATH } from "@/config/auth-paths";
import { env } from "@/config/env";
import { reportError } from "./report-error";
import { getEmailSettings, readAppName, type EmailSettings } from "./settings";

const NOT_SET_UP = "Email not sent: email is not set up. Do that in Site settings, or with SMTP_* in the environment.";

/** False while a deployed site cannot send: do not tell people that an email is on its way. */
export async function isEmailReady(): Promise<boolean> {
  // While developing without email, it is printed in the terminal instead.
  return !env.isProduction || (await getEmailSettings()) !== null;
}

/**
 * Keeps the server awake until an email is sent, without making the visitor
 * wait. How long an answer takes must not tell whether an account exists.
 */
export function sendInBackground(sending: Promise<unknown>): void {
  try {
    after(() => sending);
  } catch {
    // Outside a request nothing is about to stop, so there is nothing to keep awake.
  }
}

/**
 * Sends with Nodemailer, or prints to the terminal while developing. Returns
 * whether it was sent. A failure is in the error log and is never thrown.
 */
export async function sendEmail({
  to,
  subject,
  text,
  html,
}: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<boolean> {
  const settings = await getEmailSettings();
  if (!settings && !env.isProduction) {
    // The link on a line of its own, so that a terminal lets you click it.
    const body = text.replace(/\s*(https?:\/\/\S+)/g, "\n\n  $1\n");
    console.log(`\n--- Email, not sent: email is not set up ---\nTo: ${to}\nSubject: ${subject}\n\n${body}\n---\n`);
    return true;
  }
  if (!settings) {
    await reportError(new Error(NOT_SET_UP), "email");
    return false;
  }

  try {
    await connect(settings).sendMail({ from: settings.from, to, subject, text, html });
    return true;
  } catch (error) {
    await reportError(error, "email");
    return false;
  }
}

function connect({ host, port, user, password }: EmailSettings, limits?: { connectionTimeout: number; greetingTimeout: number; socketTimeout: number }) {
  return nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass: password }, ...limits });
}

const TEST_LIMIT_MS = 10_000;

/** Null when it was sent, else why not, for the person who is setting up email. */
export async function sendTestEmail(to: string, settings: EmailSettings): Promise<string | null> {
  const name = await readAppName();
  const limits = { connectionTimeout: TEST_LIMIT_MS, greetingTimeout: TEST_LIMIT_MS, socketTimeout: TEST_LIMIT_MS };
  try {
    await connect(settings, limits).sendMail({ from: settings.from, to, subject: `Email works at ${name}`, text: `This is a test. ${name} can send email.` });
    return null;
  } catch (error) {
    // Shown to the person, so not in the error log. Our own words: the answer of the server can hold the user name.
    const code = error instanceof Error && "code" in error ? error.code : undefined;
    if (code === "EAUTH") return "The mail server refused the user or password.";
    if (code === "EENVELOPE" || code === "EMESSAGE") return "The mail server did not accept the sender.";
    return "The mail server could not be reached. Check the host and port.";
  }
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** Has no secret link: the invitation waits in the account with this email address. */
export async function sendTenantInviteEmail(email: string, tenant: string, invitedBy: string) {
  const link = `${env.APP_URL}${WELCOME_PATH}`;
  await sendEmail({
    to: email,
    subject: `Invitation to ${tenant}`,
    text: `${invitedBy} invites you to ${tenant}. Sign in or sign up with ${email} to accept within 7 days: ${link}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px;">
        <h2 style="color: #111827; margin-top: 0;">Invitation to ${escapeHtml(tenant)}</h2>
        <p style="color: #4b5563; line-height: 1.5;">${escapeHtml(invitedBy)} invites you to work together. Sign in or sign up with this email address to accept.</p>
        <div style="margin: 32px 0;">
          <a href="${link}" style="background-color: #111827; color: #ffffff; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 500; display: inline-block;">View invitation</a>
        </div>
        <p style="color: #9ca3af; font-size: 12px;">The invitation ends after 7 days. If you do not know the sender, you can ignore this email.</p>
      </div>
    `,
  });
}

/** For someone whose account was made by an admin. */
export async function sendWelcomeEmail(email: string, passwordLink: string): Promise<boolean> {
  const name = await readAppName();
  return sendEmail({
    to: email,
    subject: `Your account at ${name}`,
    text: `An account was made for you at ${name}. Choose your password within 7 days: ${passwordLink}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px;">
        <h2 style="color: #111827; margin-top: 0;">Your account at ${escapeHtml(name)}</h2>
        <p style="color: #4b5563; line-height: 1.5;">An account was made for you with this email address. Choose a password to start.</p>
        <div style="margin: 32px 0;">
          <a href="${passwordLink}" style="background-color: #111827; color: #ffffff; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 500; display: inline-block;">Choose password</a>
        </div>
        <p style="color: #9ca3af; font-size: 12px;">This link works for 7 days. After that, ask for a new one on the sign-in page. If you did not expect this, you can ignore this email.</p>
      </div>
    `,
  });
}

/** Password reset link as sent by Better Auth (`sendResetPassword` callback). */
export async function sendPasswordResetEmail(email: string, resetLink: string): Promise<boolean> {
  return sendEmail({
    to: email,
    subject: "Reset your password",
    text: `Reset your password by clicking this link: ${resetLink}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px;">
        <h2 style="color: #111827; margin-top: 0;">Reset your password</h2>
        <p style="color: #4b5563; line-height: 1.5;">Someone asked to reset your password. Click the button below to choose a new password.</p>
        <div style="margin: 32px 0;">
          <a href="${resetLink}" style="background-color: #111827; color: #ffffff; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 500; display: inline-block;">Reset password</a>
        </div>
        <p style="color: #6b7280; font-size: 14px;">If the button doesn't work, copy and paste this link into your browser:</p>
        <p style="color: #6b7280; font-size: 14px; word-break: break-all;">${resetLink}</p>
        <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 32px 0;" />
        <p style="color: #9ca3af; font-size: 12px;">This link works for one hour. Your password stays the same until you choose a new one.</p>
      </div>
    `,
  });
}

/** Verification link as sent by Better Auth (`sendVerificationEmail` callback). */
export async function sendVerificationEmailLink(email: string, verifyLink: string): Promise<boolean> {
  const name = await readAppName();
  return sendEmail({
    to: email,
    subject: "Verify your email",
    text: `You have an account at ${name}. Confirm that this is your email address: ${verifyLink}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px;">
        <h2 style="color: #111827; margin-top: 0;">Verify your email</h2>
        <p style="color: #4b5563; line-height: 1.5;">You have an account at ${escapeHtml(name)}. Click the button below to confirm that this is your email address.</p>
        <div style="margin: 32px 0;">
          <a href="${verifyLink}" style="background-color: #111827; color: #ffffff; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 500; display: inline-block;">Verify Email</a>
        </div>
        <p style="color: #6b7280; font-size: 14px;">If the button doesn't work, copy and paste this link into your browser:</p>
        <p style="color: #6b7280; font-size: 14px; word-break: break-all;">${verifyLink}</p>
        <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 32px 0;" />
        <p style="color: #9ca3af; font-size: 12px;">This link works for one hour.</p>
      </div>
    `,
  });
}

