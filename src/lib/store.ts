import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// Almacenamiento mínimo. En producción, Redis de Upstash por su API REST
// (sin SDK, para que sea fácil de auditar). En local, un JSON en .data/.
//
// Lo único que se guarda:
//   ai:done    conjunto con los ids de quienes ya han apuntado (es público en la web)
//   ai:picks   hash id → respuesta cifrada (se borra entero al mandar el correo)
//   ai:status  "collecting" | "conflict" | "sent"
//   ai:result  el nombre que le toca a Pablo, cifrado, para su enlace (se crea al final)
//   ai:mail    candado para no mandar el correo dos veces
//   ai:cooldown:<id>  freno de un minuto para no reenviar enlaces en bucle

interface Kv {
  hset(key: string, field: string, value: string): Promise<void>;
  hgetall(key: string): Promise<Record<string, string>>;
  sadd(key: string, member: string): Promise<void>;
  smembers(key: string): Promise<string[]>;
  get(key: string): Promise<string | null>;
  /** Devuelve false si `nx` estaba puesto y la clave ya existía. */
  set(key: string, value: string, opts?: { nx?: boolean; ex?: number }): Promise<boolean>;
  del(...keys: string[]): Promise<void>;
}

// --- Upstash (producción) -------------------------------------------------

function upstashKv(url: string, token: string): Kv {
  async function call<T>(command: (string | number)[]): Promise<T> {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(command),
      cache: "no-store",
    });
    const json = (await res.json()) as { result?: T; error?: string };
    if (!res.ok || json.error) throw new Error(`Redis: ${json.error ?? res.status}`);
    return json.result as T;
  }

  return {
    async hset(key, field, value) {
      await call(["HSET", key, field, value]);
    },
    async hgetall(key) {
      const flat = await call<string[]>(["HGETALL", key]);
      const out: Record<string, string> = {};
      for (let i = 0; i < flat.length; i += 2) out[flat[i]] = flat[i + 1];
      return out;
    },
    async sadd(key, member) {
      await call(["SADD", key, member]);
    },
    smembers: (key) => call<string[]>(["SMEMBERS", key]),
    get: (key) => call<string | null>(["GET", key]),
    async set(key, value, opts = {}) {
      const command: (string | number)[] = ["SET", key, value];
      if (opts.nx) command.push("NX");
      if (opts.ex) command.push("EX", opts.ex);
      return (await call<string | null>(command)) === "OK";
    },
    async del(...keys) {
      await call(["DEL", ...keys]);
    },
  };
}

// --- Fichero local (desarrollo) -------------------------------------------

type FileData = {
  hashes: Record<string, Record<string, string>>;
  sets: Record<string, string[]>;
  strings: Record<string, { value: string; expiresAt?: number }>;
};

function fileKv(file: string): Kv {
  let queue: Promise<unknown> = Promise.resolve();

  async function load(): Promise<FileData> {
    try {
      return JSON.parse(await readFile(file, "utf8")) as FileData;
    } catch {
      return { hashes: {}, sets: {}, strings: {} };
    }
  }

  // Serializa las operaciones para que dos peticiones no se pisen el fichero.
  function tx<T>(fn: (data: FileData) => T): Promise<T> {
    const run = queue.then(async () => {
      const data = await load();
      const result = fn(data);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, JSON.stringify(data, null, 2));
      return result;
    });
    queue = run.catch(() => undefined);
    return run;
  }

  function liveString(data: FileData, key: string) {
    const entry = data.strings[key];
    if (entry?.expiresAt && entry.expiresAt < Date.now()) {
      delete data.strings[key];
      return undefined;
    }
    return entry;
  }

  return {
    hset: (key, field, value) =>
      tx((d) => {
        d.hashes[key] = { ...d.hashes[key], [field]: value };
      }),
    hgetall: (key) => tx((d) => ({ ...d.hashes[key] })),
    sadd: (key, member) =>
      tx((d) => {
        d.sets[key] = Array.from(new Set([...(d.sets[key] ?? []), member]));
      }),
    smembers: (key) => tx((d) => [...(d.sets[key] ?? [])]),
    get: (key) => tx((d) => liveString(d, key)?.value ?? null),
    set: (key, value, opts = {}) =>
      tx((d) => {
        if (opts.nx && liveString(d, key)) return false;
        d.strings[key] = { value, expiresAt: opts.ex ? Date.now() + opts.ex * 1000 : undefined };
        return true;
      }),
    del: (...keys) =>
      tx((d) => {
        for (const key of keys) {
          delete d.hashes[key];
          delete d.sets[key];
          delete d.strings[key];
        }
      }),
  };
}

// --------------------------------------------------------------------------

function createKv(): Kv {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return upstashKv(url, token);
  if (process.env.NODE_ENV === "production") {
    throw new Error("Falta la base de datos: define KV_REST_API_URL y KV_REST_API_TOKEN.");
  }
  return fileKv(path.join(process.cwd(), ".data", "store.json"));
}

let kv: Kv | undefined;
const db = () => (kv ??= createKv());

export type Status = "collecting" | "conflict" | "sent";

const K = {
  done: "ai:done",
  picks: "ai:picks",
  status: "ai:status",
  mailLock: "ai:mail",
  result: "ai:result",
  cooldown: (id: string) => `ai:cooldown:${id}`,
};

export const store = {
  async status(): Promise<Status> {
    return ((await db().get(K.status)) as Status | null) ?? "collecting";
  },
  setStatus: (status: Status) => db().set(K.status, status).then(() => undefined),

  doneIds: () => db().smembers(K.done),

  async savePick(giver: string, sealedPick: string) {
    await db().hset(K.picks, giver, sealedPick);
    await db().sadd(K.done, giver);
  },
  sealedPicks: () => db().hgetall(K.picks),
  deleteAllPicks: () => db().del(K.picks),

  saveResult: (sealed: string) => db().set(K.result, sealed).then(() => undefined),
  sealedResult: () => db().get(K.result),

  lockMail: () => db().set(K.mailLock, "1", { nx: true }),
  unlockMail: () => db().del(K.mailLock),

  /** true si se puede mandar el enlace ahora; false si se pidió hace menos de un minuto. */
  claimLinkCooldown: (id: string) => db().set(K.cooldown(id), "1", { nx: true, ex: 60 }),
};
