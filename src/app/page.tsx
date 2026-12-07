import { connection } from "next/server";
import { Suspense } from "react";
import { displayEmailOf } from "@/lib/mail";
import { SUBMITTERS } from "@/lib/participants";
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
          Apunta a quién te tocó en el sorteo. Cuando estemos los diez, a Pablo le llegará por correo un enlace para ver
          el nombre que sobra.
        </p>

        <Suspense fallback={<p className="summary">Consultando quién falta…</p>}>
          <LiveStatus />
        </Suspense>
      </Boletin>

      <footer className="foot">
        Lo que apuntas se guarda cifrado y nadie puede verlo en la web. Cuando estemos todos, se manda el enlace a Pablo y
        se borran todas las respuestas.{" "}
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
  const [done, status] = await Promise.all([store.doneIds(), store.status()]);
  return (
    <>
      <StatusTable done={status === "sent" ? SUBMITTERS.map((p) => p.id) : done} status={status} />
      {status === "sent" ? null : <LinkRequest status={status} />}
    </>
  );
}

/** Pedir el enlace personal. Cuando ya está todo enviado, no hace falta. */
function LinkRequest({ status }: { status: Status }) {
  return (
    <section className="block">
      <h2 className="section">{status === "conflict" ? "¿Tienes que corregirlo?" : "¿Te falta apuntarlo?"}</h2>
      <p className="note">
        {status === "conflict"
          ? "Pide tu enlace, vuelve a elegir y se sustituye lo que pusiste."
          : "Elige tu nombre y te mandamos tu enlace personal al correo."}
      </p>
      <RequestLinkForm people={SUBMITTERS.map(({ id, name }) => ({ id, name, email: displayEmailOf(id) }))} />
    </section>
  );
}

function StatusTable({ done, status }: { done: string[]; status: Status }) {
  const doneSet = new Set(done);
  const missing = SUBMITTERS.filter((p) => !doneSet.has(p.id));
  const finished = SUBMITTERS.filter((p) => doneSet.has(p.id));

  let summary: string;
  if (status === "sent") summary = "Ya estamos todos. Pablo tiene su enlace";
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
          Dos personas han puesto el mismo nombre, así que no se puede calcular el de Pablo. Revisad el correo del sorteo
          y, si os equivocasteis, corregidlo con vuestro enlace.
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
