import Link from "next/link";
import { Suspense } from "react";
import { isValidLinkToken } from "@/lib/crypto";
import { PARTICIPANTS, findParticipant, isSubmitter } from "@/lib/participants";
import { fingerprint } from "@/lib/seal";
import { store } from "@/lib/store";
import { Boletin } from "../../../boletin";
import { PickForm } from "./pick-form";

export default function Page(props: PageProps<"/apuntar/[persona]/[token]">) {
  return (
    <Boletin>
      <Suspense fallback={<p className="summary">Abriendo tu enlace…</p>}>
        <PickScreen params={props.params} />
      </Suspense>
    </Boletin>
  );
}

async function PickScreen({ params }: { params: PageProps<"/apuntar/[persona]/[token]">["params"] }) {
  const { persona, token } = await params;

  if (!isSubmitter(persona) || !isValidLinkToken(persona, token)) {
    return (
      <section>
        <h2 className="section">Enlace no válido</h2>
        <h1 className="heading">Este enlace no funciona</h1>
        <p className="lead">
          Puede que esté cortado al copiarlo. <Link href="/">Pide uno nuevo desde la portada</Link>.
        </p>
      </section>
    );
  }

  const me = findParticipant(persona)!;
  const [status, done, lock] = await Promise.all([store.status(), store.doneIds(), store.lock()]);

  if (status === "done") {
    return (
      <section>
        <h2 className="section">Notificación personal</h2>
        <h1 className="heading">Ya está, {me.name}</h1>
        <p className="lead">
          Pablo ya sabe a quién le toca. Ya no se puede cambiar nada. <Link href="/">Volver a la portada</Link>.
        </p>
      </section>
    );
  }

  if (status === "waiting-key" || !lock) {
    return (
      <section>
        <h2 className="section">Notificación personal</h2>
        <h1 className="heading">Hola, {me.name}</h1>
        <p className="lead">
          Todavía no puedes apuntarlo: primero Pablo tiene que crear su candado, que es con lo que se cifra tu respuesta.
          Vuelve a este enlace cuando la portada diga que ya está.
        </p>
      </section>
    );
  }

  if (status === "ready") {
    return (
      <section>
        <h2 className="section">Notificación personal</h2>
        <h1 className="heading">Hola, {me.name}</h1>
        <p className="lead">
          Ya han apuntado todos y Pablo está comprobando el resultado. Mientras tanto no se puede cambiar nada.{" "}
          <Link href="/">Volver a la portada</Link>.
        </p>
      </section>
    );
  }

  return (
    <section>
      <h2 className="section">Notificación personal</h2>
      <h1 className="heading">Hola, {me.name}</h1>
      <p className="lead">¿A quién te tocó en el sorteo?</p>
      {done.includes(me.id) ? (
        <p className="note note--box">
          Ya lo apuntaste. No te enseñamos qué pusiste; si te equivocaste, elige otra vez y se sustituye.
        </p>
      ) : null}
      <PickForm
        persona={me.id}
        token={token}
        lock={lock}
        options={PARTICIPANTS.filter((p) => p.id !== me.id).map(({ id, name }) => ({ id, name }))}
      />
      <p className="note">
        Tu respuesta se cifra en este navegador con el candado de Pablo (huella <strong>{await fingerprint(lock)}</strong>
        ). Solo su llave puede abrirla; la web no.
      </p>
    </section>
  );
}
