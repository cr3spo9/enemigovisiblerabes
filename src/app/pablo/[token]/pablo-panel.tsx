"use client";

import { useEffect, useRef, useState } from "react";
import { leftover, type Outcome } from "@/lib/leftover";
import { fingerprint, generatePabloKey, importPabloKey, unseal, type PabloKey } from "@/lib/seal";
import type { Status } from "@/lib/store";
import { publishLock, reportOutcome } from "../../actions";

// La llave de Pablo vive SOLO aquí, en el almacenamiento de su navegador.
// Nunca se manda al servidor: al servidor solo va la parte pública (el candado).
const KEY_STORAGE = "evr:pablo-llave";
const RESULT_STORAGE = "evr:pablo-resultado";

const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* modo privado: la llave solo dura lo que la pestaña */
  }
};

type Props = {
  token: string;
  status: Status;
  lock: string | null;
  lockFingerprint: string | null;
  missing: number;
  sealed: string[] | null;
};

export function PabloPanel({ token, status, lock, lockFingerprint, missing, sealed }: Props) {
  const [key, setKey] = useState<PabloKey | null | undefined>(undefined); // undefined = cargando
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const backup = read(KEY_STORAGE);
    if (!backup) return setKey(null);
    importPabloKey(backup).then(setKey, () => setKey(null));
  }, []);

  async function publish(next: PabloKey, replace: boolean) {
    setBusy(true);
    const result = await publishLock(token, next.publicKey, replace);
    setBusy(false);
    if (!result.ok) return setMessage(result.message);
    write(KEY_STORAGE, next.backup);
    setKey(next);
    setMessage(result.message);
  }

  async function createLock(replace: boolean) {
    if (replace && !confirm("Se borrará todo lo que hayan apuntado y tendrán que volver a hacerlo. ¿Seguro?")) return;
    await publish(await generatePabloKey(), replace);
  }

  if (key === undefined) return <p className="lead">Buscando tu llave en este navegador…</p>;

  // 1. Aún no hay candado: lo crea.
  if (!lock) {
    return (
      <>
        <p className="lead">
          Antes de que los demás apunten, crea tu candado. Tu navegador guardará una llave que solo tienes tú: los demás
          cifrarán sus respuestas con tu candado y solo esa llave podrá abrirlas. Ni la web ni quien la administra.
        </p>
        <p className="note note--box">
          Hazlo en el móvil u ordenador donde vayas a abrir el correo final. Si borras los datos del navegador, perderás
          la llave (te daremos una copia para guardarla).
        </p>
        <div className="actions">
          <button className="button" disabled={busy} onClick={() => (key ? publish(key, false) : createLock(false))}>
            {busy ? "Creando…" : "Crear mi candado"}
          </button>
        </div>
        <Feedback message={message} />
      </>
    );
  }

  // 2. Hay candado, pero este navegador no tiene la llave que lo abre.
  if (!key || key.publicKey !== lock) {
    return (
      <>
        {key ? (
          <p className="alert">
            La llave de este navegador no abre el candado publicado ({lockFingerprint}). Si no lo has cambiado tú, avisa
            por el grupo antes de nada.
          </p>
        ) : (
          <p className="lead">
            Ya creaste tu candado ({lockFingerprint}), pero este navegador no tiene la llave. Pega aquí la copia que
            guardaste, o ábrelo en el dispositivo donde lo creaste.
          </p>
        )}
        <RestoreKey
          onRestore={async (backup) => {
            try {
              const restored = await importPabloKey(backup);
              if (restored.publicKey !== lock) return setMessage("Esa copia no corresponde al candado publicado.");
              write(KEY_STORAGE, restored.backup);
              setKey(restored);
              setMessage("Llave recuperada.");
            } catch {
              setMessage("Esa copia de la llave no es válida.");
            }
          }}
        />
        {status !== "done" ? (
          <p className="note">
            ¿La has perdido?{" "}
            <button className="linklike" disabled={busy} onClick={() => createLock(true)}>
              Crear un candado nuevo
            </button>{" "}
            Se borrará todo lo apuntado y tendrán que volver a hacerlo.
          </p>
        ) : null}
        <Feedback message={message} />
      </>
    );
  }

  // 3. Esta es la llave buena.
  return (
    <>
      {status === "ready" || status === "done" ? (
        <Result token={token} privateKey={key.privateKey} sealed={sealed ?? []} report={status === "ready"} />
      ) : status === "conflict" ? (
        <p className="alert">
          Las respuestas no cuadraban, así que les hemos pedido que lo revisen. Cuando alguien lo corrija te llegará otro
          correo.
        </p>
      ) : (
        <p className="lead">
          Tu candado está listo. {missing === 0 ? "Ya están todos." : `Faltan ${missing} por apuntar.`} Cuando estén
          todos te llegará un correo: ábrelo en este mismo navegador.
        </p>
      )}
      <KeyDetails backup={key.backup} publicKey={key.publicKey} />
      <Feedback message={message} />
    </>
  );
}

function Result({
  token,
  privateKey,
  sealed,
  report,
}: {
  token: string;
  privateKey: CryptoKey;
  sealed: string[];
  report: boolean;
}) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const reported = useRef(false);

  useEffect(() => {
    (async () => {
      let result: Outcome;
      try {
        // Las respuestas llegan mezcladas y sin nombre de quién las puso.
        result = leftover(await Promise.all(sealed.map((s) => unseal(privateKey, s))));
      } catch {
        result = { ok: false, reason: "Alguna respuesta no se pudo abrir con tu llave." };
      }
      if (result.ok) write(RESULT_STORAGE, result.name);
      setOutcome(result);
      if (report && !reported.current) {
        reported.current = true;
        // Al servidor solo le decimos si cuadra o no. El nombre no sale de aquí.
        await reportOutcome(token, result.ok ? "ok" : "conflict");
      }
    })();
  }, [token, privateKey, sealed, report]);

  if (!outcome) return <p className="lead">Abriendo las respuestas con tu llave…</p>;
  if (!outcome.ok) {
    return (
      <p className="alert">
        {outcome.reason} No se puede calcular tu nombre. Les hemos pedido que lo revisen; cuando alguien lo corrija te
        llegará otro correo.
      </p>
    );
  }
  return (
    <>
      <p className="lead">Una vez apuntados todos los participantes, te toca regalar a:</p>
      <p className="verdict">{outcome.name}</p>
      <p className="note">
        Lo ha calculado tu navegador con tu llave. Nadie más lo ha visto, tampoco la web. Guárdalo bien esta vez.
      </p>
    </>
  );
}

function KeyDetails({ backup, publicKey }: { backup: string; publicKey: string }) {
  const [print, setPrint] = useState("");
  useEffect(() => {
    fingerprint(publicKey).then(setPrint);
  }, [publicKey]);

  return (
    <details className="block">
      <summary>Tu candado y la copia de tu llave</summary>
      <p className="note">
        Huella del candado: <strong>{print}</strong>. Pásala por el grupo: es la que ven los demás al apuntar, y así
        comprueban que cifran con tu candado y no con otro.
      </p>
      <p className="note">
        Copia de tu llave. Guárdala en tus notas por si cambias de móvil o borras el navegador. No se la pases a nadie:
        con ella se pueden abrir las respuestas.
      </p>
      <textarea className="backup" readOnly value={backup} rows={3} onFocus={(e) => e.currentTarget.select()} />
    </details>
  );
}

function RestoreKey({ onRestore }: { onRestore: (backup: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        onRestore(value);
      }}
    >
      <label className="sr-only" htmlFor="backup">
        Copia de tu llave
      </label>
      <textarea
        id="backup"
        className="backup"
        rows={3}
        placeholder="Pega aquí la copia de tu llave"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button className="button" type="submit" disabled={!value.trim()}>
        Recuperar mi llave
      </button>
    </form>
  );
}

function Feedback({ message }: { message: string }) {
  return (
    <p className="feedback" aria-live="polite">
      {message}
    </p>
  );
}
