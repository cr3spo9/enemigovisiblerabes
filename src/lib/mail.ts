import "server-only";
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
  await transport.sendMail({ from: `"Enemigo visible Rabes" <${user}>`, ...mail });
}
