import "server-only";
import { decryptPick, encryptPick, linkToken } from "./crypto";
import { emailOf, sendMail } from "./mail";
import { FORGETFUL_ID, PARTICIPANTS, SUBMITTERS, findParticipant } from "./participants";
import { store, type Status } from "./store";
import { baseUrl } from "./url";

/** Identificador con el que se cifra y se firma el resultado de Pablo. */
export const RESULT_ID = `resultado-${FORGETFUL_ID}`;

/**
 * El único sitio del código donde se descifran las respuestas.
 *
 * Se llama cada vez que alguien guarda. Si todavía falta gente, no descifra
 * nada. Cuando están los diez:
 *   1. Descifra las diez respuestas, solo en memoria.
 *   2. Comprueba que no hay dos personas con el mismo nombre.
 *   3. El único nombre que nadie ha puesto es el de Pablo. Lo guarda cifrado
 *      y le manda por correo un enlace para verlo. El nombre no va en el
 *      correo, así no se queda en la carpeta de enviados de la cuenta de la app.
 *   4. Borra todas las respuestas cifradas de los demás.
 *
 * No devuelve ni registra nombres: solo el estado.
 */
export async function finishIfComplete(): Promise<Status> {
  const sealed = await store.sealedPicks();
  if (SUBMITTERS.some((p) => !sealed[p.id])) {
    await store.setStatus("collecting");
    return "collecting";
  }

  const taken = new Set(SUBMITTERS.map((p) => decryptPick(p.id, sealed[p.id])));
  const leftOver = PARTICIPANTS.filter((p) => !taken.has(p.id));

  // Un sorteo válido deja exactamente un nombre libre, y no puede ser el suyo.
  const consistent = taken.size === SUBMITTERS.length && leftOver.length === 1 && leftOver[0].id !== FORGETFUL_ID;
  if (!consistent) {
    await store.setStatus("conflict");
    return "conflict";
  }

  // Candado: si dos personas guardan a la vez, solo una manda el correo.
  if (!(await store.lockMail())) return "sent";

  try {
    await store.saveResult(encryptPick(RESULT_ID, leftOver[0].id));
    const forgetful = findParticipant(FORGETFUL_ID)!;
    await sendMail({
      to: emailOf(FORGETFUL_ID),
      subject: "Enemigo visible Rabes: ya puedes ver a quién te toca",
      text: [
        `Hola, ${forgetful.name}:`,
        "",
        "Ya han apuntado todos. Entra aquí para ver a quién te toca regalar:",
        `${await baseUrl()}/pablo/${linkToken(RESULT_ID)}`,
        "",
        "El enlace es solo tuyo: no lo reenvíes. Las respuestas de los demás ya se han borrado.",
      ].join("\n"),
    });
  } catch (error) {
    await store.unlockMail();
    throw error;
  }

  await store.deleteAllPicks();
  await store.setStatus("sent");
  return "sent";
}

/** Lo que ve Pablo al abrir su enlace. */
export async function revealResult(): Promise<string | null> {
  const sealed = await store.sealedResult();
  if (!sealed) return null;
  return findParticipant(decryptPick(RESULT_ID, sealed))?.name ?? null;
}
