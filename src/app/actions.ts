"use server";

import { refresh } from "next/cache";
import { encryptPick, isValidLinkToken, linkToken } from "@/lib/crypto";
import { finishIfComplete } from "@/lib/draw";
import { emailOf, displayEmailOf, sendMail } from "@/lib/mail";
import { findParticipant, isSubmitter } from "@/lib/participants";
import { store, type Status } from "@/lib/store";
import { baseUrl } from "@/lib/url";

export type FormState = { ok: boolean; message: string; status?: Status } | null;

/** Manda a cada uno su enlace personal. Solo llega a su propio correo. */
export async function requestLink(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = formData.get("persona");
  if (!isSubmitter(id)) return { ok: false, message: "Elige tu nombre en la lista." };

  if ((await store.status()) === "sent") {
    return { ok: false, message: "Ya estáis todos y Pablo tiene su correo. No hace falta apuntar nada más." };
  }
  if (!(await store.claimLinkCooldown(id))) {
    return { ok: false, message: "Te lo acabamos de mandar. Mira en tu correo (y en spam) antes de pedirlo otra vez." };
  }

  const name = findParticipant(id)!.name;
  const url = `${await baseUrl()}/apuntar/${id}/${linkToken(id)}`;
  await sendMail({
    to: emailOf(id),
    subject: "Enemigo visible Rabes: tu enlace",
    text: [
      `Hola, ${name}:`,
      "",
      "Entra aquí y elige a quién te tocó en el sorteo:",
      url,
      "",
      "El enlace es solo tuyo. Si te equivocas, vuelve a entrar y cámbialo.",
    ].join("\n"),
  });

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
  if (!findParticipant(pick) || pick === giver) {
    return { ok: false, message: "Elige a la persona que te tocó." };
  }
  if ((await store.status()) === "sent") {
    return { ok: false, message: "Ya estáis todos y Pablo tiene su correo. No se puede cambiar." };
  }

  await store.savePick(giver, encryptPick(giver, pick as string));
  const status = await finishIfComplete();
  refresh();

  const messages: Record<Status, string> = {
    collecting: "Guardado. Si te has equivocado, elige otro y vuelve a guardar.",
    conflict:
      "Guardado. Ya estáis todos, pero dos personas han puesto el mismo nombre. Revisa el correo del sorteo por si te equivocaste.",
    sent: "Guardado. Eras el último: a Pablo ya le ha llegado su enlace.",
  };
  return { ok: true, message: messages[status], status };
}
