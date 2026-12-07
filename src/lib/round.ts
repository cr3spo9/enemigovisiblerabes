import "server-only";
import { randomInt } from "node:crypto";
import { linkToken } from "./crypto";
import { emailOf, sendMail } from "./mail";
import { FORGETFUL_ID, SUBMITTERS, findParticipant } from "./participants";
import { store, type Status } from "./store";
import { baseUrl } from "./url";

// Marcha de la ronda. Aquí NO se descifra nada: el servidor no tiene la llave.
// Solo sabe quién ha apuntado ya y guarda textos cifrados con el candado de Pablo.

export async function pabloUrl(): Promise<string> {
  return `${await baseUrl()}/pablo/${linkToken(FORGETFUL_ID, "owner")}`;
}

/** Tras guardar una respuesta: si ya están los diez, avisa a Pablo (una vez por ronda). */
export async function afterSave(): Promise<Status> {
  const status = await store.markReadyIfComplete(SUBMITTERS.length);
  if (status !== "ready") return status;

  if (await store.claimNotification()) {
    try {
      await sendMail({
        to: emailOf(FORGETFUL_ID),
        subject: "Enemigo visible Rabes: ya puedes ver a quién te toca",
        text: [
          `Hola, ${findParticipant(FORGETFUL_ID)!.name}:`,
          "",
          "Ya han apuntado todos. Abre tu enlace en el mismo móvil u ordenador donde creaste tu candado:",
          await pabloUrl(),
          "",
          "Tu navegador abrirá las respuestas con tu llave y te dirá a quién te toca regalar.",
        ].join("\n"),
      });
    } catch (error) {
      await store.releaseNotification();
      throw error;
    }
  }
  return "ready";
}

function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Lo que recibe el navegador de Pablo: las respuestas cifradas, mezcladas y
 * sin decir de quién es cada una. Así, aunque las abra, solo ve la lista de
 * nombres que ya tienen dueño, no quién tiene a quién.
 */
export async function sealedForPablo(status: Status): Promise<string[] | null> {
  if (status === "done") return store.bag();
  if (status !== "ready") return null;
  return shuffle(Object.values(await store.sealedByGiver()));
}

/**
 * El navegador de Pablo informa de si las respuestas cuadran. El servidor no
 * puede comprobarlo (no puede abrirlas), así que se fía de Pablo para esto.
 */
export async function recordOutcome(outcome: "ok" | "conflict"): Promise<void> {
  if (outcome === "conflict") {
    // Se reabre para corregir; cuando alguien corrija, se vuelve a avisar a Pablo.
    await store.markConflict();
    return;
  }
  // Se borra la relación "quién → respuesta cifrada" y queda solo la bolsa
  // mezclada, para que Pablo pueda volver a mirarlo. Es definitivo.
  const values = Object.values(await store.sealedByGiver());
  await store.finish(shuffle(values), values.length);
}
