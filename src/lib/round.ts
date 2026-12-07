import "server-only";
import { decryptPick, encryptPick, linkToken } from "./crypto";
import { leftover } from "./leftover";
import { emailOf, sendMail } from "./mail";
import { FORGETFUL_ID, ORGANIZER_ID, SUBMITTERS, findParticipant } from "./participants";
import { store, type Status } from "./store";
import { baseUrl } from "./url";

/** Identificador con el que se cifra el resultado de Pablo. */
const RESULT_ID = `resultado-${FORGETFUL_ID}`;

export async function pabloUrl(): Promise<string> {
  return `${await baseUrl()}/pablo/${linkToken(FORGETFUL_ID, "owner")}`;
}

/**
 * Uno de los dos únicos sitios donde se descifra algo (el otro es
 * `revealResult`, más abajo). Se llama cada vez que alguien guarda:
 *   1. Si todavía falta gente, no descifra nada.
 *   2. Si están los diez, descifra las respuestas solo en memoria y calcula
 *      el único nombre que nadie ha puesto.
 *   3. Si dos personas han puesto el mismo nombre, marca "conflict" y se lo
 *      dice solo al organizador, por correo y sin decir quiénes.
 *   4. Si cuadra, guarda cifrado el nombre de Pablo, BORRA todas las respuestas
 *      y le manda por correo un enlace para verlo (el nombre no va en el correo).
 *
 * No devuelve ni registra nombres: solo el estado.
 */
export async function afterSave(): Promise<Status> {
  const { version, sealed } = await store.snapshot();
  if (SUBMITTERS.some((p) => !sealed[p.id])) {
    await store.setStatusIfCurrent(version, "collecting");
    return store.status();
  }

  const outcome = leftover(SUBMITTERS.map((p) => decryptPick(p.id, sealed[p.id])));
  if (!outcome.ok) {
    const before = await store.status();
    const changed = (await store.setStatusIfCurrent(version, "conflict")) === "ok";
    // Solo se avisa al organizador, y solo al entrar en conflicto (no en cada guardado).
    if (changed && before !== "conflict") await notifyOrganizerOfConflict();
    return store.status();
  }

  // Si alguien ha guardado entre medias, la versión no coincide y cierra su petición.
  if ((await store.finish(version, encryptPick(RESULT_ID, outcome.id))) !== "ok") return store.status();

  try {
    await sendMail({
      to: emailOf(FORGETFUL_ID),
      subject: "Enemigo visible Rabes: ya puedes ver a quién te toca",
      text: [
        `Hola, ${findParticipant(FORGETFUL_ID)!.name}:`,
        "",
        "Ya han apuntado todos. Entra aquí para ver a quién te toca regalar:",
        await pabloUrl(),
        "",
        "El enlace es solo tuyo: no lo reenvíes. Las respuestas de los demás ya se han borrado.",
      ].join("\n"),
    });
  } catch {
    // La ronda ya está cerrada; Pablo puede pedir su enlace desde la portada.
    console.error("No se pudo mandar el correo a Pablo.");
  }
  return "done";
}

/**
 * Avisa al organizador de que hay un nombre repetido. No dice quiénes ni qué
 * nombre: eso la web no lo sabe sin descifrar, y no se lo cuenta a nadie.
 * El conflicto no se enseña en la portada ni al guardar, para que nadie pueda
 * ir probando nombres a ver cuál choca.
 */
async function notifyOrganizerOfConflict(): Promise<void> {
  try {
    await sendMail({
      to: emailOf(ORGANIZER_ID),
      subject: "Enemigo visible Rabes: hay un nombre repetido",
      text: [
        `Hola, ${findParticipant(ORGANIZER_ID)!.name}:`,
        "",
        "Ya han apuntado los diez, pero dos personas han puesto el mismo nombre, así que no se puede calcular el de Pablo.",
        "La web no sabe quiénes son ni qué nombre es.",
        "",
        "Pide por el grupo que cada uno revise el correo del sorteo y, si se equivocó, lo corrija con su enlace.",
        `En cuanto cuadre, a Pablo le llegará su enlace solo: ${await baseUrl()}`,
      ].join("\n"),
    });
  } catch {
    console.error("No se pudo avisar al organizador del conflicto.");
  }
}

/** Lo que ve Pablo al abrir su enlace, cuando la ronda está cerrada. */
export async function revealResult(): Promise<string | null> {
  const sealed = await store.sealedResult();
  return sealed ? (findParticipant(decryptPick(RESULT_ID, sealed))?.name ?? null) : null;
}
