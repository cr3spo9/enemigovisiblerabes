import "server-only";
import path from "node:path";
import { createTransport } from "nodemailer";
import { findParticipant } from "./participants";

// Los correos de cada uno vienen de PARTICIPANT_EMAILS, un JSON {"kiko": "...", ...}.
export function emailOf(id: string): string {
  const raw = process.env.PARTICIPANT_EMAILS;
  if (!raw) throw new Error("Falta PARTICIPANT_EMAILS.");
  const email = (JSON.parse(raw) as Record<string, string>)[id];
  if (!email) throw new Error(`No hay correo para ${findParticipant(id)?.name ?? id}.`);
  return email;
}

/** Correo para enseñarlo en la portada al elegir tu nombre, o null si falta. */
export function displayEmailOf(id: string): string | null {
  try {
    return emailOf(id);
  } catch {
    return null;
  }
}

type Mail = { to: string; subject: string; text: string };

/**
 * Envía desde la cuenta de Gmail de la app (GMAIL_USER) con una contraseña de
 * aplicación. En local, sin credenciales, enseña el correo por la terminal.
 */
export async function sendMail(mail: Mail): Promise<void> {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;

  if (!user || !pass) {
    if (process.env.NODE_ENV === "production") throw new Error("Faltan GMAIL_USER y GMAIL_APP_PASSWORD.");
    console.info(`\n[correo de prueba]\nPara: ${mail.to}\nAsunto: ${mail.subject}\n\n${mail.text}\n`);
    return;
  }

  const transport = createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass } });
  await transport.sendMail({
    from: `"Enemigo visible Rabes" <${user}>`,
    ...mail,
    html: toHtml(mail.text),
    attachments: [{ filename: "logo.jpg", path: path.join(process.cwd(), "public", "logo.jpg"), cid: "logo" }],
  });
}

/** Versión HTML del texto: el logo arriba y los enlaces clicables. */
function toHtml(text: string): string {
  const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const body = escape(text)
    .replace(/https?:\/\/\S+/g, (url) => `<a href="${url}">${url}</a>`)
    .replace(/\n/g, "<br>");
  return [
    '<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#1c1c1e;max-width:520px">',
    '<img src="cid:logo" alt="Enemigo visible Rabes" width="96" height="96" style="border-radius:12px;display:block;margin-bottom:16px">',
    body,
    "</div>",
  ].join("");
}
