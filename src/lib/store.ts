import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// Almacenamiento mínimo. En producción, Redis de Upstash por su API REST
// (sin SDK, para que sea fácil de auditar). En local, un JSON en .data/.
//
// Lo único que se guarda:
//   evr:done     conjunto con los ids de quienes ya han apuntado (es público en la web)
//   evr:sealed   hash id → respuesta cifrada (se borra entero al terminar)
//   evr:version  contador que sube con cada respuesta, para cerrar la ronda sin carreras
//   evr:changes:<id>  cuántas veces ha guardado cada uno (hay un máximo)
//   evr:result   al terminar: el nombre que le toca a Pablo, cifrado, para su enlace
//   evr:status   "collecting" | "conflict" | "done"
//   evr:cooldown:<id>, evr:quota:<día>  frenos para no mandar correos en bucle

interface Kv {
  hset(key: string, field: string, value: string): Promise<void>;
  hgetall(key: string): Promise<Record<string, string>>;
  sadd(key: string, member: string): Promise<void>;
  smembers(key: string): Promise<string[]>;
  get(key: string): Promise<string | null>;
  /** Devuelve false si `nx` estaba puesto y la clave ya existía. */
  set(key: string, value: string, opts?: { nx?: boolean; ex?: number }): Promise<boolean>;
  del(...keys: string[]): Promise<void>;
  /** Operación atómica: en Redis es un script Lua; en el fichero, la misma lógica en JS. */
  atomic(op: AtomicOp, keys: string[], args: string[]): Promise<string>;
}

/**
 * Cambios de estado que tienen que ser de una pieza, para que dos peticiones
 * a la vez no dejen la ronda a medias (p. ej. guardar justo cuando Pablo cierra).
 */
type AtomicOp = {
  lua: string;
  js: (get: (k: string) => string | null, data: FileData, keys: string[], args: string[]) => string;
};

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
    atomic: (op, keys, args) => call<string>(["EVAL", op.lua, keys.length, ...keys, ...args]),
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
    atomic: (op, keys, args) => tx((d) => op.js((k) => liveString(d, k)?.value ?? null, d, keys, args)),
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

/**
 * collecting: apuntando.
 * conflict:   están los diez, pero dos personas han puesto el mismo nombre.
 * done:       Pablo ya tiene su enlace. Es definitivo: ya no se puede cambiar nada.
 */
export type Status = "collecting" | "conflict" | "done";

/** Veces que cada uno puede guardar. Evita ir probando nombres para deducir el de Pablo. */
export const MAX_SAVES = 5;

const K = {
  done: "evr:done",
  sealed: "evr:sealed",
  version: "evr:version",
  result: "evr:result",
  status: "evr:status",
  changes: (id: string) => `evr:changes:${id}`,
  quota: () => `evr:quota:${new Date().toISOString().slice(0, 10)}`,
  cooldown: (id: string) => `evr:cooldown:${id}`,
};

// ---- Operaciones atómicas --------------------------------------------------

/** Guarda una respuesta si la ronda sigue abierta y no ha agotado sus cambios. */
const SAVE: AtomicOp = {
  lua: `
    if redis.call("GET", KEYS[1]) == "done" then return "closed" end
    local used = tonumber(redis.call("GET", KEYS[5]) or "0")
    if used >= tonumber(ARGV[3]) then return "limit" end
    redis.call("SET", KEYS[5], tostring(used + 1))
    redis.call("HSET", KEYS[2], ARGV[1], ARGV[2])
    redis.call("SADD", KEYS[3], ARGV[1])
    redis.call("INCR", KEYS[4])
    return "ok"`,
  js: (get, d, [status, sealed, done, version, changes], [giver, value, max]) => {
    if (get(status) === "done") return "closed";
    const used = Number(get(changes) ?? "0");
    if (used >= Number(max)) return "limit";
    d.strings[changes] = { value: String(used + 1) };
    d.hashes[sealed] = { ...d.hashes[sealed], [giver]: value };
    d.sets[done] = Array.from(new Set([...(d.sets[done] ?? []), giver]));
    d.strings[version] = { value: String(Number(get(version) ?? "0") + 1) };
    return "ok";
  },
};

/**
 * Cierra la ronda con el resultado ya calculado, solo si nadie ha guardado
 * nada desde que se leyeron las respuestas (misma versión). Borra las respuestas.
 */
const FINISH: AtomicOp = {
  lua: `
    if redis.call("GET", KEYS[1]) == "done" then return "skip" end
    if (redis.call("GET", KEYS[2]) or "0") ~= ARGV[1] then return "skip" end
    redis.call("SET", KEYS[3], ARGV[2])
    redis.call("DEL", KEYS[4])
    redis.call("SET", KEYS[1], "done")
    return "ok"`,
  js: (get, d, [status, version, result, sealed], [expected, value]) => {
    if (get(status) === "done") return "skip";
    if ((get(version) ?? "0") !== expected) return "skip";
    d.strings[result] = { value };
    delete d.hashes[sealed];
    d.strings[status] = { value: "done" };
    return "ok";
  },
};

/** Pone "collecting" o "conflict" si no ha cambiado nada desde la lectura y no está cerrada. */
const SET_STATUS_IF_CURRENT: AtomicOp = {
  lua: `
    if redis.call("GET", KEYS[1]) == "done" then return "skip" end
    if (redis.call("GET", KEYS[2]) or "0") ~= ARGV[1] then return "skip" end
    redis.call("SET", KEYS[1], ARGV[2])
    return "ok"`,
  js: (get, d, [status, version], [expected, value]) => {
    if (get(status) === "done") return "skip";
    if ((get(version) ?? "0") !== expected) return "skip";
    d.strings[status] = { value };
    return "ok";
  },
};

/** Cuenta un correo de enlace en el tope diario. */
const COUNT_QUOTA: AtomicOp = {
  lua: `
    local n = redis.call("INCR", KEYS[1])
    if n == 1 then redis.call("EXPIRE", KEYS[1], 172800) end
    return tostring(n)`,
  js: (get, d, [key]) => {
    const n = Number(get(key) ?? "0") + 1;
    d.strings[key] = { value: String(n), expiresAt: Date.now() + 172_800_000 };
    return String(n);
  },
};

// ---- API del almacén -------------------------------------------------------

export const store = {
  async status(): Promise<Status> {
    return ((await db().get(K.status)) as Status | null) ?? "collecting";
  },

  doneIds: () => db().smembers(K.done),

  savePick: (giver: string, sealed: string) =>
    db().atomic(SAVE, [K.status, K.sealed, K.done, K.version, K.changes(giver)], [giver, sealed, String(MAX_SAVES)]) as Promise<
      "ok" | "closed" | "limit"
    >,

  /** Respuestas cifradas y la versión con la que se leyeron. */
  async snapshot(): Promise<{ version: string; sealed: Record<string, string> }> {
    const version = (await db().get(K.version)) ?? "0";
    return { version, sealed: await db().hgetall(K.sealed) };
  },
  finish: (version: string, sealedResult: string) =>
    db().atomic(FINISH, [K.status, K.version, K.result, K.sealed], [version, sealedResult]),
  setStatusIfCurrent: (version: string, status: "collecting" | "conflict") =>
    db().atomic(SET_STATUS_IF_CURRENT, [K.status, K.version], [version, status]),

  sealedResult: () => db().get(K.result),

  /** true si se puede mandar el enlace ahora; false si se pidió hace menos de un minuto. */
  claimLinkCooldown: (id: string) => db().set(K.cooldown(id), "1", { nx: true, ex: 60 }),
  /** Correos de enlace mandados hoy (contando este). */
  countLinkEmail: async () => Number(await db().atomic(COUNT_QUOTA, [K.quota()], [])),
};
