import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// Almacenamiento mínimo. En producción, Redis de Upstash por su API REST
// (sin SDK, para que sea fácil de auditar). En local, un JSON en .data/.
//
// Lo único que se guarda (nada de esto lo puede leer el servidor salvo el
// estado y quién ha apuntado):
//   evr:lock     candado público de Pablo (su llave pública)
//   evr:done     conjunto con los ids de quienes ya han apuntado (es público en la web)
//   evr:sealed   hash id → respuesta cifrada con el candado de Pablo
//   evr:bag      al terminar: las respuestas cifradas mezcladas, SIN decir de quién es cada una
//   evr:status   "collecting" | "ready" | "conflict" | "done"
//   evr:notified candado para no avisar a Pablo dos veces por la misma ronda
//   evr:cooldown:<id>  freno de un minuto para no reenviar enlaces en bucle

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
 * waiting-key: Pablo todavía no ha creado su candado.
 * collecting:  apuntando.
 * ready:       están los diez; Pablo tiene que abrir su enlace. No se puede cambiar nada.
 * conflict:    al abrirlo, Pablo vio que no cuadra (dos personas con el mismo nombre).
 * done:        Pablo ya tiene su nombre. Es definitivo: ya no se puede cambiar nada.
 */
export type Status = "waiting-key" | "collecting" | "ready" | "conflict" | "done";

const K = {
  lock: "evr:lock",
  done: "evr:done",
  sealed: "evr:sealed",
  bag: "evr:bag",
  status: "evr:status",
  notified: "evr:notified",
  quota: () => `evr:quota:${new Date().toISOString().slice(0, 10)}`,
  cooldown: (id: string) => `evr:cooldown:${id}`,
};

// ---- Operaciones atómicas --------------------------------------------------

/** Guarda una respuesta si la ronda está abierta y se cifró con el candado actual. */
const SAVE_SEALED: AtomicOp = {
  lua: `
    local status = redis.call("GET", KEYS[1])
    if status == "ready" or status == "done" then return "closed" end
    if redis.call("GET", KEYS[2]) ~= ARGV[3] then return "stale" end
    redis.call("HSET", KEYS[3], ARGV[1], ARGV[2])
    redis.call("SADD", KEYS[4], ARGV[1])
    return "ok"`,
  js: (get, d, [status, lock, sealed, done], [giver, value, expectedLock]) => {
    if (get(status) === "ready" || get(status) === "done") return "closed";
    if (get(lock) !== expectedLock) return "stale";
    d.hashes[sealed] = { ...d.hashes[sealed], [giver]: value };
    d.sets[done] = Array.from(new Set([...(d.sets[done] ?? []), giver]));
    return "ok";
  },
};

/** Si ya ha apuntado todo el mundo, pasa a "ready". Nunca saca de "ready" ni de "done". */
const MARK_READY_IF_COMPLETE: AtomicOp = {
  lua: `
    local status = redis.call("GET", KEYS[1])
    if status == "ready" or status == "done" then return status end
    if redis.call("SCARD", KEYS[2]) >= tonumber(ARGV[1]) then
      redis.call("SET", KEYS[1], "ready")
      return "ready"
    end
    redis.call("SET", KEYS[1], "collecting")
    return "collecting"`,
  js: (get, d, [status, done], [total]) => {
    const current = get(status);
    if (current === "ready" || current === "done") return current;
    const next = (d.sets[done] ?? []).length >= Number(total) ? "ready" : "collecting";
    d.strings[status] = { value: next };
    return next;
  },
};

/** Pablo confirma que cuadra: queda solo la bolsa mezclada y la ronda se cierra. */
const FINISH: AtomicOp = {
  lua: `
    if redis.call("GET", KEYS[1]) ~= "ready" then return "skip" end
    if redis.call("HLEN", KEYS[2]) ~= tonumber(ARGV[2]) then return "skip" end
    redis.call("SET", KEYS[3], ARGV[1])
    redis.call("DEL", KEYS[2])
    redis.call("SET", KEYS[1], "done")
    return "ok"`,
  js: (get, d, [status, sealed, bag], [bagJson, count]) => {
    if (get(status) !== "ready") return "skip";
    if (Object.keys(d.hashes[sealed] ?? {}).length !== Number(count)) return "skip";
    d.strings[bag] = { value: bagJson };
    delete d.hashes[sealed];
    d.strings[status] = { value: "done" };
    return "ok";
  },
};

/** Pablo avisa de que no cuadra: se reabre para corregir. */
const MARK_CONFLICT: AtomicOp = {
  lua: `
    if redis.call("GET", KEYS[1]) ~= "ready" then return "skip" end
    redis.call("SET", KEYS[1], "conflict")
    redis.call("DEL", KEYS[2])
    return "ok"`,
  js: (get, d, [status, notified]) => {
    if (get(status) !== "ready") return "skip";
    d.strings[status] = { value: "conflict" };
    delete d.strings[notified];
    return "ok";
  },
};

/** Candado nuevo de Pablo: empieza de cero. No se puede una vez terminado. */
const REPLACE_LOCK: AtomicOp = {
  lua: `
    if redis.call("GET", KEYS[1]) == "done" then return "closed" end
    redis.call("DEL", KEYS[3], KEYS[4], KEYS[5], KEYS[6])
    redis.call("SET", KEYS[2], ARGV[1])
    redis.call("SET", KEYS[1], "collecting")
    return "ok"`,
  js: (get, d, [status, lock, sealed, done, bag, notified], [publicKey]) => {
    if (get(status) === "done") return "closed";
    delete d.hashes[sealed];
    delete d.sets[done];
    delete d.strings[bag];
    delete d.strings[notified];
    d.strings[lock] = { value: publicKey };
    d.strings[status] = { value: "collecting" };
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
    if (!(await db().get(K.lock))) return "waiting-key";
    return ((await db().get(K.status)) as Status | null) ?? "collecting";
  },

  /** Candado público de Pablo, o null si aún no lo ha creado. */
  lock: () => db().get(K.lock),
  /** Pone un candado nuevo y empieza de cero: lo cifrado con el anterior ya no sirve. */
  replaceLock: (publicKey: string) =>
    db().atomic(REPLACE_LOCK, [K.status, K.lock, K.sealed, K.done, K.bag, K.notified], [publicKey]) as Promise<
      "ok" | "closed"
    >,

  doneIds: () => db().smembers(K.done),

  saveSealed: (giver: string, sealed: string, expectedLock: string) =>
    db().atomic(SAVE_SEALED, [K.status, K.lock, K.sealed, K.done], [giver, sealed, expectedLock]) as Promise<
      "ok" | "closed" | "stale"
    >,
  markReadyIfComplete: (total: number) =>
    db().atomic(MARK_READY_IF_COMPLETE, [K.status, K.done], [String(total)]) as Promise<Status>,

  sealedByGiver: () => db().hgetall(K.sealed),
  finish: (bag: string[], count: number) =>
    db().atomic(FINISH, [K.status, K.sealed, K.bag], [JSON.stringify(bag), String(count)]),
  markConflict: () => db().atomic(MARK_CONFLICT, [K.status, K.notified], []),
  async bag(): Promise<string[] | null> {
    const raw = await db().get(K.bag);
    return raw ? (JSON.parse(raw) as string[]) : null;
  },

  /**
   * Evita avisar a Pablo dos veces por la misma ronda. Caduca a la hora por si
   * el envío se cae a medias; de todos modos Pablo puede pedir su enlace en la portada.
   */
  claimNotification: () => db().set(K.notified, "1", { nx: true, ex: 3600 }),
  releaseNotification: () => db().del(K.notified),

  /** true si se puede mandar el enlace ahora; false si se pidió hace menos de un minuto. */
  claimLinkCooldown: (id: string) => db().set(K.cooldown(id), "1", { nx: true, ex: 60 }),
  /** Correos de enlace mandados hoy (contando este). */
  countLinkEmail: async () => Number(await db().atomic(COUNT_QUOTA, [K.quota()], [])),
};
