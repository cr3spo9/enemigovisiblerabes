// Candado de Pablo: cifrado que se hace EN EL NAVEGADOR, nunca en el servidor.
//
// Pablo genera en su navegador un par de llaves ECDH P-256. La pública se
// publica en la web (es el "candado"); la privada no sale nunca de su
// dispositivo. Cada uno cifra su respuesta con el candado antes de enviarla,
// así que el servidor solo guarda textos que no puede abrir.
//
// Esquema (ECIES): llave efímera ECDH P-256 + HKDF-SHA-256 + AES-256-GCM.
// Usa solo WebCrypto (crypto.subtle), igual en el navegador que en Node.

const subtle = () => globalThis.crypto.subtle;
const EC = { name: "ECDH", namedCurve: "P-256" } as const;
const INFO = new TextEncoder().encode("enemigo-visible-rabes/v1");

// Todas las respuestas ocupan lo mismo, para que el tamaño no delate el nombre.
const PADDED_LENGTH = 16;
const RAW_PUBLIC_LENGTH = 65;
const IV_LENGTH = 12;
/** Longitud en bytes de una respuesta cifrada: llave efímera + iv + texto (16) + etiqueta (16). */
export const SEALED_LENGTH = RAW_PUBLIC_LENGTH + IV_LENGTH + PADDED_LENGTH + 16;

export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Comprueba que un texto es una llave pública P-256 válida (formato "raw"). */
export async function isValidPublicKey(publicKey: string): Promise<boolean> {
  try {
    const raw = fromBase64Url(publicKey);
    if (raw.length !== RAW_PUBLIC_LENGTH || raw[0] !== 4) return false;
    await subtle().importKey("raw", raw, EC, true, []);
    return true;
  } catch {
    return false;
  }
}

/**
 * Huella corta del candado, p. ej. "7F3A-91C2-04BE". Sirve para comprobar a
 * simple vista que todos usáis el candado de Pablo y no otro.
 */
export async function fingerprint(publicKey: string): Promise<string> {
  const hash = new Uint8Array(await subtle().digest("SHA-256", fromBase64Url(publicKey)));
  const hex = Array.from(hash.slice(0, 6), (b) => b.toString(16).padStart(2, "0").toUpperCase()).join("");
  return hex.match(/.{4}/g)!.join("-");
}

async function aesKey(privateKey: CryptoKey, publicKey: CryptoKey, salt: Uint8Array<ArrayBuffer>) {
  const shared = await subtle().deriveBits({ name: "ECDH", public: publicKey }, privateKey, 256);
  const hkdf = await subtle().importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: INFO }, hkdf, { name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
}

/** Cifra `plaintext` (un id de participante) con el candado de Pablo. */
export async function seal(publicKey: string, plaintext: string): Promise<string> {
  if (plaintext.length > PADDED_LENGTH) throw new Error("Respuesta demasiado larga.");
  const recipient = await subtle().importKey("raw", fromBase64Url(publicKey), EC, false, []);
  const ephemeral = (await subtle().generateKey(EC, true, ["deriveBits"])) as CryptoKeyPair;
  const ephemeralRaw = new Uint8Array(await subtle().exportKey("raw", ephemeral.publicKey));
  const key = await aesKey(ephemeral.privateKey, recipient, ephemeralRaw);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const padded = new TextEncoder().encode(plaintext.padEnd(PADDED_LENGTH, " "));
  const ciphertext = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv, tagLength: 128 }, key, padded));
  const out = new Uint8Array(SEALED_LENGTH);
  out.set(ephemeralRaw, 0);
  out.set(iv, RAW_PUBLIC_LENGTH);
  out.set(ciphertext, RAW_PUBLIC_LENGTH + IV_LENGTH);
  return toBase64Url(out);
}

/** Solo lo puede hacer Pablo, en su navegador, con su llave privada. */
export async function unseal(privateKey: CryptoKey, sealed: string): Promise<string> {
  const raw = fromBase64Url(sealed);
  if (raw.length !== SEALED_LENGTH) throw new Error("Respuesta cifrada con un tamaño incorrecto.");
  const ephemeralRaw = raw.slice(0, RAW_PUBLIC_LENGTH);
  const ephemeral = await subtle().importKey("raw", ephemeralRaw, EC, false, []);
  const key = await aesKey(privateKey, ephemeral, ephemeralRaw);
  const iv = raw.slice(RAW_PUBLIC_LENGTH, RAW_PUBLIC_LENGTH + IV_LENGTH);
  const plain = await subtle().decrypt({ name: "AES-GCM", iv, tagLength: 128 }, key, raw.slice(RAW_PUBLIC_LENGTH + IV_LENGTH));
  return new TextDecoder().decode(plain).trim();
}

// ---- Llave de Pablo -------------------------------------------------------

export type PabloKey = { privateKey: CryptoKey; publicKey: string; backup: string };

/** Genera la llave de Pablo. `backup` es el texto para guardarla o pasarla a otro dispositivo. */
export async function generatePabloKey(): Promise<PabloKey> {
  const pair = (await subtle().generateKey(EC, true, ["deriveBits"])) as CryptoKeyPair;
  const publicKey = toBase64Url(new Uint8Array(await subtle().exportKey("raw", pair.publicKey)));
  const jwk = await subtle().exportKey("jwk", pair.privateKey);
  return { privateKey: pair.privateKey, publicKey, backup: `${jwk.x}.${jwk.y}.${jwk.d}` };
}

/** Recupera la llave desde el texto de copia de seguridad. */
export async function importPabloKey(backup: string): Promise<PabloKey> {
  const [x, y, d] = backup.trim().split(".");
  if (!x || !y || !d) throw new Error("Esa copia de la llave no tiene el formato correcto.");
  const privateKey = await subtle().importKey("jwk", { kty: "EC", crv: "P-256", x, y, d, ext: true }, EC, true, ["deriveBits"]);
  const raw = new Uint8Array(RAW_PUBLIC_LENGTH);
  raw[0] = 4;
  raw.set(fromBase64Url(x), 1);
  raw.set(fromBase64Url(y), 33);
  return { privateKey, publicKey: toBase64Url(raw), backup: backup.trim() };
}
