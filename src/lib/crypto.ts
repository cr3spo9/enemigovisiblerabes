import "server-only";
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

// Todo sale de un único secreto, APP_SECRET (variable "Sensitive" de Vercel:
// nadie puede leerla después de ponerla). De él se derivan dos claves
// independientes: una para cifrar las respuestas y otra para firmar los enlaces.

function deriveKey(purpose: "picks" | "links"): Buffer {
  const secret = process.env.APP_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("APP_SECRET no está definido o tiene menos de 32 caracteres.");
  }
  return Buffer.from(hkdfSync("sha256", secret, "amigo-invisible", purpose, 32));
}

// Todas las respuestas se rellenan a la misma longitud antes de cifrar, para
// que el tamaño del texto cifrado no delate si pone "Edu" o "Ignacio".
const PADDED_LENGTH = 16;

/**
 * Cifra con AES-256-GCM. `owner` (quién regala, o "resultado") va como dato
 * autenticado: un texto cifrado no se puede mover a otra persona.
 */
export function encryptPick(owner: string, pick: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey("picks"), iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(owner, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(pick.padEnd(PADDED_LENGTH, " "), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64url");
}

/** Solo se usa en src/lib/round.ts: al cerrar la ronda y en la página de Pablo. */
export function decryptPick(owner: string, sealed: string): string {
  const raw = Buffer.from(sealed, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", deriveKey("picks"), raw.subarray(0, 12), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(owner, "utf8"));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8").trim();
}

/**
 * Firma del enlace personal de cada uno. El de Pablo ("owner") se firma con
 * otro prefijo, para que nunca pueda confundirse con el enlace para apuntar.
 */
export function linkToken(id: string, kind: "apuntar" | "owner" = "apuntar"): string {
  return createHmac("sha256", deriveKey("links")).update(`${kind}:${id}`).digest("base64url").slice(0, 32);
}

export function isValidLinkToken(id: string, token: string, kind: "apuntar" | "owner" = "apuntar"): boolean {
  const expected = Buffer.from(linkToken(id, kind));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
