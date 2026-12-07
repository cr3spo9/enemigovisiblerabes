import Link from "next/link";
import { Suspense } from "react";
import { isValidLinkToken } from "@/lib/crypto";
import { PARTICIPANTS, findParticipant, isSubmitter } from "@/lib/participants";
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
  const [status, done] = await Promise.all([store.status(), store.doneIds()]);

  if (status === "sent") {
    return (
      <section>
        <h2 className="section">Notificación personal</h2>
        <h1 className="heading">Ya está, {me.name}</h1>
        <p className="lead">
          Estamos todos y Pablo tiene su enlace. Las respuestas se han borrado. <Link href="/">Volver a la portada</Link>.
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
        options={PARTICIPANTS.filter((p) => p.id !== me.id).map(({ id, name }) => ({ id, name }))}
      />
    </section>
  );
}
