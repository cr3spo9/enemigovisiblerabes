import { connection } from "next/server";
import { Suspense } from "react";
import { displayEmailOf } from "@/lib/mail";
import { FORGETFUL_ID, PARTICIPANTS, SUBMITTERS } from "@/lib/participants";
import { store } from "@/lib/store";
import { Boletin } from "./boletin";
import { RequestLinkForm } from "./request-link-form";

const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL;

/** Lo que se enseña en público: el conflicto no aparece (solo le llega al organizador). */
type PublicStatus = "collecting" | "done";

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
        Lo que apuntas se guarda cifrado y la web no tiene ninguna pantalla para verlo. Cuando estemos todos, se calcula el
        nombre de Pablo, se le manda el enlace y se borran todas las respuestas.{" "}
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
  const [done, stored] = await Promise.all([store.doneIds(), store.status()]);
  // Un conflicto solo se le cuenta al organizador por correo; en público se ve como "apuntando".
  const status: PublicStatus = stored === "done" ? "done" : "collecting";
  return (
    <>
      <StatusTable done={status === "done" ? SUBMITTERS.map((p) => p.id) : done} status={status} />
      <LinkRequest status={status} />
    </>
  );
}

/** Pedir el enlace personal. Cuando ya está todo enviado, no hace falta. */
function LinkRequest({ status }: { status: PublicStatus }) {
  return (
    <section className="block">
      <h2 className="section">{status === "done" ? "Pablo, ¿no te ha llegado?" : "¿Te falta apuntarlo o corregirlo?"}</h2>
      <p className="note">
        {status === "done"
          ? "Pide aquí otra vez tu enlace para ver a quién te toca."
          : "Elige tu nombre y te mandamos tu enlace personal al correo. Si ya lo apuntaste, al volver a elegir se sustituye."}
      </p>
      <RequestLinkForm
        people={(status === "done" ? PARTICIPANTS.filter((p) => p.id === FORGETFUL_ID) : SUBMITTERS).map(
          ({ id, name }) => ({ id, name, email: displayEmailOf(id) }),
        )}
      />
    </section>
  );
}

function StatusTable({ done, status }: { done: string[]; status: PublicStatus }) {
  const doneSet = new Set(done);
  const missing = SUBMITTERS.filter((p) => !doneSet.has(p.id));
  const finished = SUBMITTERS.filter((p) => doneSet.has(p.id));

  let summary: string;
  if (status === "done") summary = "Ya estamos todos. Pablo tiene su enlace";
  else if (missing.length === 0) summary = "Ya estamos todos";
  else if (missing.length === 1) summary = `Solo falta ${missing[0].name}`;
  else summary = `Faltan ${missing.length} de ${SUBMITTERS.length}`;

  return (
    <section className="block">
      <p className="summary" role="status">
        {summary}
      </p>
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
