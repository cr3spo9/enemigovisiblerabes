import "server-only";
import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";

// El servidor NO cifra ni descifra respuestas: eso se hace en el navegador
// con el candado de Pablo (src/lib/seal.ts). APP_SECRET solo sirve para firmar
// los enlaces personales, para que nadie pueda apuntar en nombre de otro.

function linkKey(): Buffer {
  const secret = process.env.APP_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("APP_SECRET no está definido o tiene menos de 32 caracteres.");
  }
  return Buffer.from(hkdfSync("sha256", secret, "amigo-invisible", "links", 32));
}

/**
 * Firma del enlace personal de cada uno. El de Pablo ("owner") se firma con
 * otro prefijo, para que nunca pueda confundirse con el enlace para apuntar.
 */
export function linkToken(id: string, kind: "apuntar" | "owner" = "apuntar"): string {
  return createHmac("sha256", linkKey()).update(`${kind}:${id}`).digest("base64url").slice(0, 32);
}

export function isValidLinkToken(id: string, token: string, kind: "apuntar" | "owner" = "apuntar"): boolean {
  const expected = Buffer.from(linkToken(id, kind));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
