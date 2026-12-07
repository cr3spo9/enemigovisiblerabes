import "server-only";
import { headers } from "next/headers";

/**
 * URL pública de la web, para los enlaces de los correos. En producción nunca
 * se fía de la cabecera Host (la podría falsear quien hace la petición).
 */
export async function baseUrl(): Promise<string> {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (process.env.NODE_ENV === "production") throw new Error("Falta APP_URL.");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
}
