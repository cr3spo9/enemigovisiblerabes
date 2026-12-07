import { connection } from "next/server";
import { Suspense } from "react";
import { displayEmailOf } from "@/lib/mail";
import { FORGETFUL_ID, PARTICIPANTS, SUBMITTERS } from "@/lib/participants";
import { fingerprint } from "@/lib/seal";
import { store, type Status } from "@/lib/store";
import { Boletin } from "./boletin";
import { RequestLinkForm } from "./request-link-form";

const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL;

export default function Home() {
  return (
    <>
      <Boletin home>
        <h2 className="section">Disposición única</h2>
        <p className="lead">
          Apunta a quién te tocó en el sorteo. Cuando estemos los diez, Pablo abrirá las respuestas con su llave y sabrá el
          nombre que sobra.
        </p>

        <Suspense fallback={<p className="summary">Consultando quién falta…</p>}>
          <LiveStatus />
        </Suspense>
      </Boletin>

      <footer className="foot">
        Lo que apuntas se cifra en tu navegador con el candado de Pablo, antes de salir de tu móvil. La web solo guarda
        texto cifrado que no puede abrir: ni ella ni quien la administra. Pablo recibe las respuestas mezcladas, sin saber
        de quién es cada una.{" "}
        {REPO_URL ? (
          <>
            El código es abierto: <a href={REPO_URL}>compruébalo</a>.
          </>
        ) : (
          "El código es abierto para que cualquiera lo compruebe."
        )}
      </footer>
    </>
  );
}

async function LiveStatus() {
  await connection(); // siempre en directo, nunca prerenderizado
  const [done, status, lock] = await Promise.all([store.doneIds(), store.status(), store.lock()]);
  return (
    <>
      <StatusTable done={status === "done" ? SUBMITTERS.map((p) => p.id) : done} status={status} />
      {lock ? (
        <p className="note">
          Candado de Pablo: <strong>{await fingerprint(lock)}</strong>. Es la huella que ves al apuntar; si no coincide
          con la que Pablo pase por el grupo, no apuntes y avisa.
        </p>
      ) : null}
      {status === "done" ? null : <LinkRequest status={status} />}
    </>
  );
}

/** Pedir el enlace personal. Cuando ya está todo enviado, no hace falta. */
function LinkRequest({ status }: { status: Status }) {
  return (
    <section className="block">
      <h2 className="section">
        {status === "waiting-key" ? "Pablo, empieza tú" : status === "conflict" ? "¿Tienes que corregirlo?" : "¿Te falta apuntarlo?"}
      </h2>
      <p className="note">
        {status === "waiting-key"
          ? "Pablo: elige tu nombre, abre el enlace que te llega y crea tu candado. Los demás, esperad a que esté."
          : status === "conflict"
            ? "Pide tu enlace, vuelve a elegir y se sustituye lo que pusiste."
            : "Elige tu nombre y te mandamos tu enlace personal al correo. Pablo también puede pedir aquí el suyo."}
      </p>
      <RequestLinkForm
        people={(status === "waiting-key" ? PARTICIPANTS.filter((p) => p.id === FORGETFUL_ID) : PARTICIPANTS).map(
          ({ id, name }) => ({ id, name, email: displayEmailOf(id) }),
        )}
      />
    </section>
  );
}

function StatusTable({ done, status }: { done: string[]; status: Status }) {
  const doneSet = new Set(done);
  const missing = SUBMITTERS.filter((p) => !doneSet.has(p.id));
  const finished = SUBMITTERS.filter((p) => doneSet.has(p.id));

  let summary: string;
  if (status === "done") summary = "Hecho. Pablo ya sabe a quién le toca";
  else if (status === "waiting-key") summary = "Esperando a que Pablo cree su candado";
  else if (status === "ready") summary = "Ya estamos todos. Pablo está abriendo las respuestas";
  else if (status === "conflict") summary = "Estamos todos, pero hay un nombre repetido";
  else if (missing.length === 1) summary = `Solo falta ${missing[0].name}`;
  else summary = `Faltan ${missing.length} de ${SUBMITTERS.length}`;

  return (
    <section className="block">
      <p className="summary" role="status">
        {summary}
      </p>
      {status === "conflict" ? (
        <p className="alert">
          Al abrirlas, a Pablo no le cuadran: dos personas han puesto el mismo nombre. Revisad el correo del sorteo y, si
          os equivocasteis, corregidlo con vuestro enlace.
        </p>
      ) : null}
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Participante</th>
            <th scope="col">Situación</th>
          </tr>
        </thead>
        <tbody>
          {missing.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td className="state state--pending">Pendiente</td>
            </tr>
          ))}
          {finished.map((p) => (
            <tr key={p.id} className="row--done">
              <td>{p.name}</td>
              <td className="state state--done">✓ Apuntado</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
