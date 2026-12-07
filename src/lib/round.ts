import "server-only";
import { decryptPick, encryptPick, linkToken } from "./crypto";
import { leftover } from "./leftover";
import { emailOf, sendMail } from "./mail";
import { FORGETFUL_ID, SUBMITTERS, findParticipant } from "./participants";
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
 *   3. Si dos personas han puesto el mismo nombre, marca "conflict" (sin decir quiénes).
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
    await store.setStatusIfCurrent(version, "conflict");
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

/** Lo que ve Pablo al abrir su enlace, cuando la ronda está cerrada. */
export async function revealResult(): Promise<string | null> {
  const sealed = await store.sealedResult();
  return sealed ? (findParticipant(decryptPick(RESULT_ID, sealed))?.name ?? null) : null;
}
