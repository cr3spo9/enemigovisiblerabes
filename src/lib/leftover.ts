import { FORGETFUL_ID, PARTICIPANTS, SUBMITTERS, findParticipant } from "./participants";

export type Outcome = { ok: true; name: string } | { ok: false; reason: string };

/**
 * Con las respuestas ya descifradas (sin saber de quién es cada una), calcula
 * el único nombre que nadie ha puesto. Se ejecuta en el navegador de Pablo.
 */
export function leftover(picks: string[]): Outcome {
  if (picks.length !== SUBMITTERS.length) {
    return { ok: false, reason: `Hay ${picks.length} respuestas y deberían ser ${SUBMITTERS.length}.` };
  }
  if (picks.some((id) => !findParticipant(id))) {
    return { ok: false, reason: "Alguna respuesta no es un nombre de la lista." };
  }
  const taken = new Set(picks);
  if (taken.size !== picks.length) {
    return { ok: false, reason: "Dos personas han puesto el mismo nombre." };
  }
  const free = PARTICIPANTS.filter((p) => !taken.has(p.id));
  if (free.length !== 1 || free[0].id === FORGETFUL_ID) {
    return { ok: false, reason: "Las respuestas no cuadran con un sorteo válido." };
  }
  return { ok: true, name: free[0].name };
}
