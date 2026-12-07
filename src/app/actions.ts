"use server";

import { refresh } from "next/cache";
import { encryptPick, isValidLinkToken, linkToken } from "@/lib/crypto";
import { displayEmailOf, emailOf, sendMail } from "@/lib/mail";
import { FORGETFUL_ID, findParticipant, isSubmitter } from "@/lib/participants";
import { afterSave, pabloUrl } from "@/lib/round";
import { MAX_SAVES, store, type Status } from "@/lib/store";
import { baseUrl } from "@/lib/url";

export type FormState = { ok: boolean; message: string; status?: Status } | null;

/** Tope de correos de enlace al día, para no agotar la cuota de Gmail (el aviso a Pablo va aparte). */
const DAILY_LINK_EMAILS = 60;

/** Manda a cada uno su enlace personal. Solo llega a su propio correo. */
export async function requestLink(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = formData.get("persona");
  const isPablo = id === FORGETFUL_ID;
  if (!isSubmitter(id) && !isPablo) return { ok: false, message: "Elige tu nombre en la lista." };

  const status = await store.status();
  if (isPablo && status !== "done") {
    return { ok: false, message: "Pablo, todavía faltan respuestas. Te llegará el enlace por correo en cuanto estén todas." };
  }
  if (!isPablo && status === "done") {
    return { ok: false, message: "Ya está todo hecho: Pablo tiene su enlace. No hace falta apuntar nada más." };
  }
  if (!(await store.claimLinkCooldown(id))) {
    return { ok: false, message: "Te lo acabamos de mandar. Mira en tu correo (y en spam) antes de pedirlo otra vez." };
  }
  if ((await store.countLinkEmail()) > DAILY_LINK_EMAILS) {
    return { ok: false, message: "Hoy se han pedido demasiados enlaces. Vuelve a intentarlo mañana." };
  }

  const name = findParticipant(id)!.name;
  const text = isPablo
    ? [
        `Hola, ${name}:`,
        "",
        "Ya han apuntado todos. Entra aquí para ver a quién te toca regalar:",
        await pabloUrl(),
        "",
        "El enlace es solo tuyo: no lo reenvíes.",
      ]
    : [
        `Hola, ${name}:`,
        "",
        "Entra aquí y elige a quién te tocó en el sorteo:",
        `${await baseUrl()}/apuntar/${id}/${linkToken(id)}`,
        "",
        "El enlace es solo tuyo. Si te equivocas, vuelve a entrar y cámbialo.",
      ];
  await sendMail({ to: emailOf(id), subject: "Enemigo visible Rabes: tu enlace", text: text.join("\n") });

  return { ok: true, message: `Enlace enviado a ${displayEmailOf(id)}. Míralo en tu correo, ${name}.` };
}

/** Guarda, cifrado, a quién le tocó a quien abre su enlace personal. */
export async function savePick(_prev: FormState, formData: FormData): Promise<FormState> {
  const giver = formData.get("persona");
  const token = formData.get("token");
  const pick = formData.get("regalo");

  if (!isSubmitter(giver) || typeof token !== "string" || !isValidLinkToken(giver, token)) {
    return { ok: false, message: "Este enlace no es válido. Pide uno nuevo desde la portada." };
  }
  if (typeof pick !== "string" || !findParticipant(pick) || pick === giver) {
    return { ok: false, message: "Elige a la persona que te tocó." };
  }

  const saved = await store.savePick(giver, encryptPick(giver, pick));
  if (saved === "closed") return { ok: false, message: "Ya está todo hecho y no se puede cambiar." };
  if (saved === "limit") {
    return {
      ok: false,
      message: `Ya has guardado ${MAX_SAVES} veces, que es el máximo. Si de verdad te has equivocado, avisa por el grupo.`,
    };
  }

  const status = await afterSave();
  refresh();
  const messages: Record<Status, string> = {
    collecting: "Guardado. Si te has equivocado, elige otro y vuelve a guardar.",
    conflict:
      "Guardado. Ya estamos todos, pero dos personas han puesto el mismo nombre. Revisa el correo del sorteo por si te equivocaste.",
    done: "Guardado. Eras el último: a Pablo ya le ha llegado su enlace.",
  };
  return { ok: true, status, message: messages[status] };
}
