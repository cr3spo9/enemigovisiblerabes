import { connection } from "next/server";
import { Suspense } from "react";
import { displayEmailOf } from "@/lib/mail";
import { SUBMITTERS } from "@/lib/participants";
import { store, type Status } from "@/lib/store";
import { RequestLinkForm } from "./request-link-form";

const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL;

export default function Home() {
  return (
    <main className="page">
      <header className="brand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="brand__logo" src="/logo.jpg" alt="" width={56} height={56} />
        <h1 className="title">Enemigo visible Rabes</h1>
      </header>
      <p className="intro">
        Apunta a quién te tocó en el sorteo. Cuando estemos los diez, a Pablo le llegará por correo un enlace para ver el nombre que sobra.
      </p>

      <Suspense fallback={<p className="muted">Cargando…</p>}>
        <LiveStatus />
      </Suspense>

      <section className="card">
        <h2 className="h2">¿Te falta apuntarlo?</h2>
        <p className="muted">Elige tu nombre y te mandamos tu enlace personal al correo.</p>
        <RequestLinkForm people={SUBMITTERS.map(({ id, name }) => ({ id, name, email: displayEmailOf(id) }))} />
      </section>

      <footer className="footer">
        <p>
          Lo que apuntas se guarda cifrado y nadie puede verlo en la web. Cuando estemos todos, se manda el enlace a Pablo
          y se borran todas las respuestas.{" "}
          {REPO_URL ? (
            <>
              El código es abierto: <a href={REPO_URL}>compruébalo</a>.
            </>
          ) : (
            "El código es abierto para que cualquiera lo compruebe."
          )}
        </p>
      </footer>
    </main>
  );
}

async function LiveStatus() {
  await connection(); // siempre en directo, nunca prerenderizado
  const [done, status] = await Promise.all([store.doneIds(), store.status()]);
  return <StatusLists done={status === "sent" ? SUBMITTERS.map((p) => p.id) : done} status={status} />;
}

function StatusLists({ done, status }: { done: string[]; status: Status }) {
  const doneSet = new Set(done);
  const missing = SUBMITTERS.filter((p) => !doneSet.has(p.id));
  const finished = SUBMITTERS.filter((p) => doneSet.has(p.id));

  let summary: string;
  if (status === "sent") summary = "Ya estamos todos. Pablo tiene su correo.";
  else if (status === "conflict")
    summary =
      "Estamos todos, pero dos personas han puesto el mismo nombre. Revisad el correo del sorteo y corregidlo con vuestro enlace.";
  else if (missing.length === 1) summary = `Solo falta ${missing[0].name}.`;
  else summary = `Faltan ${missing.length} de ${SUBMITTERS.length}.`;

  return (
    <section className="status">
      <p className="summary" role="status">
        {summary}
      </p>
      <div className="lists">
        {missing.length > 0 ? (
          <div>
            <h2 className="h2">Faltan</h2>
            <ul className="names">
              {missing.map((p) => (
                <li key={p.id} className="name name--missing">
                  {p.name}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {finished.length > 0 ? (
          <div>
            <h2 className="h2">Ya lo han apuntado</h2>
            <ul className="names">
              {finished.map((p) => (
                <li key={p.id} className="name name--done">
                  <span aria-hidden="true">✓</span> {p.name}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
