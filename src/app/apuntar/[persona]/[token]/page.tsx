import Link from "next/link";
import { Suspense } from "react";
import { isValidLinkToken } from "@/lib/crypto";
import { PARTICIPANTS, findParticipant, isSubmitter } from "@/lib/participants";
import { store } from "@/lib/store";
import { PickForm } from "./pick-form";

export default function Page(props: PageProps<"/apuntar/[persona]/[token]">) {
  return (
    <main className="page">
      <p className="back">
        <Link href="/">Enemigo visible Rabes</Link>
      </p>
      <Suspense fallback={<p className="muted">Abriendo tu enlace…</p>}>
        <PickScreen params={props.params} />
      </Suspense>
    </main>
  );
}

async function PickScreen({ params }: { params: PageProps<"/apuntar/[persona]/[token]">["params"] }) {
  const { persona, token } = await params;

  if (!isSubmitter(persona) || !isValidLinkToken(persona, token)) {
    return (
      <section>
        <h1 className="title">Este enlace no funciona</h1>
        <p className="intro">
          Puede que esté cortado. <Link href="/">Pide uno nuevo desde la portada</Link>.
        </p>
      </section>
    );
  }

  const me = findParticipant(persona)!;
  const [status, done] = await Promise.all([store.status(), store.doneIds()]);

  if (status === "sent") {
    return (
      <section>
        <h1 className="title">Ya está, {me.name}</h1>
        <p className="intro">
          Estamos todos y Pablo tiene su correo. Las respuestas se han borrado. <Link href="/">Volver a la portada</Link>.
        </p>
      </section>
    );
  }

  return (
    <section>
      <h1 className="title">Hola, {me.name}</h1>
      <p className="intro">¿A quién te tocó en el sorteo?</p>
      {done.includes(me.id) ? (
        <p className="muted">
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
