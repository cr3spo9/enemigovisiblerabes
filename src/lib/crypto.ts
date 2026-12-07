import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

// Todo sale de un único secreto, APP_SECRET, del que se derivan dos claves
// independientes: una para cifrar las respuestas y otra para firmar los enlaces.

function appSecret(): string {
  const secret = process.env.APP_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("APP_SECRET no está definido o tiene menos de 32 caracteres.");
  }
  return secret;
}

function deriveKey(purpose: "picks" | "links"): Buffer {
  return Buffer.from(hkdfSync("sha256", appSecret(), "amigo-invisible", purpose, 32));
}

// Todas las respuestas se rellenan a la misma longitud antes de cifrar, para
// que el tamaño del texto cifrado no delate si pone "Edu" o "Ignacio".
const PADDED_LENGTH = 16;

/**
 * Cifra a quién le tocó a `giver` con AES-256-GCM. El id de quien regala va
 * como dato autenticado: una respuesta cifrada no se puede mover a otra persona.
 */
export function encryptPick(giver: string, pick: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey("picks"), iv);
  cipher.setAAD(Buffer.from(giver, "utf8"));
  const plaintext = Buffer.from(pick.padEnd(PADDED_LENGTH, " "), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64url");
}

/** Solo se llama desde `finishIfComplete` (src/lib/draw.ts), cuando ya están todos. */
export function decryptPick(giver: string, sealed: string): string {
  const raw = Buffer.from(sealed, "base64url");
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ciphertext = raw.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", deriveKey("picks"), iv);
  decipher.setAAD(Buffer.from(giver, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8").trim();
}

/** Firma del enlace personal de cada uno. Sin ella no se puede apuntar en nombre de otro. */
export function linkToken(id: string): string {
  return createHmac("sha256", deriveKey("links")).update(`link:${id}`).digest("base64url").slice(0, 32);
}

export function isValidLinkToken(id: string, token: string): boolean {
  const expected = Buffer.from(linkToken(id));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
