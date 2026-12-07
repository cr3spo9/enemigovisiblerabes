"use server";

import { refresh } from "next/cache";
import { isValidLinkToken, linkToken } from "@/lib/crypto";
import { displayEmailOf, emailOf, sendMail } from "@/lib/mail";
import { FORGETFUL_ID, findParticipant, isSubmitter } from "@/lib/participants";
import { afterSave, pabloUrl, recordOutcome } from "@/lib/round";
import { SEALED_LENGTH, fromBase64Url, isValidPublicKey } from "@/lib/seal";
import { store, type Status } from "@/lib/store";
import { baseUrl } from "@/lib/url";

export type FormState = { ok: boolean; message: string; status?: Status } | null;

/** Tope de correos de enlace al día, para no agotar la cuota de Gmail (el aviso a Pablo va aparte). */
const DAILY_LINK_EMAILS = 60;

/** Manda a cada uno su enlace personal. Solo llega a su propio correo. */
export async function requestLink(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = formData.get("persona");
  const isPablo = id === FORGETFUL_ID;
  if (!isSubmitter(id) && !isPablo) return { ok: false, message: "Elige tu nombre en la lista." };

  if ((await store.status()) === "done") {
    return { ok: false, message: "Ya está todo hecho: Pablo sabe a quién le toca. No hace falta apuntar nada más." };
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
        "Este es tu enlace. Ábrelo en el móvil u ordenador que vayas a usar y crea tu candado:",
        await pabloUrl(),
        "",
        "Tu navegador guardará una llave que solo tienes tú. Los demás cifrarán sus respuestas con tu candado,",
        "y cuando estén todos, ese mismo navegador te dirá a quién te toca regalar.",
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

/**
 * Guarda la respuesta de quien abre su enlace personal. Llega YA CIFRADA desde
 * su navegador con el candado de Pablo: el servidor nunca ve el nombre.
 */
export async function saveSealedPick(_prev: FormState, formData: FormData): Promise<FormState> {
  const giver = formData.get("persona");
  const token = formData.get("token");
  const sealed = formData.get("sealed");
  const lock = formData.get("lock");

  if (!isSubmitter(giver) || typeof token !== "string" || !isValidLinkToken(giver, token)) {
    return { ok: false, message: "Este enlace no es válido. Pide uno nuevo desde la portada." };
  }
  if (typeof sealed !== "string" || typeof lock !== "string" || !hasSealedShape(sealed)) {
    return { ok: false, message: "No se ha podido cifrar tu respuesta. Recarga la página y vuelve a probar." };
  }

  const saved = await store.saveSealed(giver, sealed, lock);
  if (saved === "closed") {
    return { ok: false, message: "Ahora mismo no se puede cambiar: están todos y Pablo está comprobando el resultado." };
  }
  if (saved === "stale") {
    return { ok: false, message: "Pablo ha cambiado su candado. Recarga la página y vuelve a elegir." };
  }

  const status = await afterSave();
  refresh();
  return {
    ok: true,
    status,
    message:
      status === "ready"
        ? "Guardado. Eras el último: Pablo ya tiene un correo para ver a quién le toca."
        : "Guardado. Si te has equivocado, elige otro y vuelve a guardar.",
  };
}

function hasSealedShape(sealed: string): boolean {
  try {
    return /^[A-Za-z0-9_-]+$/.test(sealed) && fromBase64Url(sealed).length === SEALED_LENGTH;
  } catch {
    return false;
  }
}

type OwnerResult = { ok: boolean; message: string };

/** Pablo publica su candado (su llave pública). `replace` empieza de cero. */
export async function publishLock(token: string, publicKey: string, replace: boolean): Promise<OwnerResult> {
  if (!isValidLinkToken(FORGETFUL_ID, token, "owner")) return { ok: false, message: "Este enlace no es válido." };
  if (!(await isValidPublicKey(publicKey))) return { ok: false, message: "El candado no tiene un formato válido." };

  const current = await store.lock();
  if (current === publicKey) return { ok: true, message: "Tu candado ya estaba publicado." };
  if (current && !replace) {
    return { ok: false, message: "Ya hay un candado publicado. Si quieres sustituirlo, confírmalo." };
  }
  if ((await store.replaceLock(publicKey)) === "closed") {
    return { ok: false, message: "La ronda ya está cerrada y no se puede cambiar el candado." };
  }
  refresh();
  return { ok: true, message: "Candado publicado. Ya pueden apuntar." };
}

/** El navegador de Pablo dice si las respuestas cuadran. Nunca manda el nombre. */
export async function reportOutcome(token: string, outcome: "ok" | "conflict"): Promise<OwnerResult> {
  if (!isValidLinkToken(FORGETFUL_ID, token, "owner")) return { ok: false, message: "Este enlace no es válido." };
  if (outcome !== "ok" && outcome !== "conflict") return { ok: false, message: "Resultado no válido." };
  await recordOutcome(outcome);
  refresh();
  return { ok: true, message: "" };
}
