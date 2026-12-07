// Quiénes participamos. Los correos NO están aquí: viven en la variable de
// entorno PARTICIPANT_EMAILS para no publicarlos en un repositorio abierto.

export const PARTICIPANTS = [
  { id: "crespo", name: "Crespo" },
  { id: "carrasco", name: "Carrasco" },
  { id: "lacalle", name: "Lacalle" },
  { id: "kiko", name: "Kiko" },
  { id: "amador", name: "Amador" },
  { id: "angel", name: "Ángel" },
  { id: "antonio", name: "Antonio" },
  { id: "edu", name: "Edu" },
  { id: "jaime", name: "Jaime" },
  { id: "ignacio", name: "Ignacio" },
  { id: "pablo", name: "Pablo" },
] as const;

export type ParticipantId = (typeof PARTICIPANTS)[number]["id"];
export type Participant = (typeof PARTICIPANTS)[number];

/** Quien perdió el correo del sorteo. No apunta nada: recibe su nombre por correo. */
export const FORGETFUL_ID: ParticipantId = "pablo";

/** Quien organiza. Es el único que se entera de los conflictos (sin saber quiénes ni qué nombre). */
export const ORGANIZER_ID: ParticipantId = "crespo";

/** Los que tienen que apuntar a quién les tocó (todos menos Pablo). */
export const SUBMITTERS = PARTICIPANTS.filter((p) => p.id !== FORGETFUL_ID);

export function findParticipant(id: unknown): Participant | undefined {
  return PARTICIPANTS.find((p) => p.id === id);
}

export function isSubmitter(id: unknown): id is ParticipantId {
  return SUBMITTERS.some((p) => p.id === id);
}
