import Link from "next/link";
import { Suspense } from "react";
import { isValidLinkToken } from "@/lib/crypto";
import { FORGETFUL_ID, SUBMITTERS } from "@/lib/participants";
import { revealResult } from "@/lib/round";
import { store } from "@/lib/store";
import { Boletin } from "../../boletin";

export default function Page(props: PageProps<"/pablo/[token]">) {
  return (
    <Boletin>
      <Suspense fallback={<p className="summary">Abriendo tu enlace…</p>}>
        <Reveal params={props.params} />
      </Suspense>
    </Boletin>
  );
}

async function Reveal({ params }: { params: PageProps<"/pablo/[token]">["params"] }) {
  const { token } = await params;

  if (!isValidLinkToken(FORGETFUL_ID, token, "owner")) {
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

  const name = (await store.status()) === "done" ? await revealResult() : null;
  if (!name) {
    const missing = SUBMITTERS.length - (await store.doneIds()).length;
    return (
      <section>
        <h2 className="section">Resolución</h2>
        <h1 className="heading">Hola, Pablo</h1>
        <p className="lead">
          Todavía no está: {missing === 1 ? "falta 1 por apuntar" : missing > 1 ? `faltan ${missing} por apuntar` : "hay un nombre repetido que tienen que corregir"}.
          Te llegará un correo cuando esté. <Link href="/">Mira quién falta</Link>.
        </p>
      </section>
    );
  }

  return (
    <section>
      <h2 className="section">Resolución</h2>
      <p className="lead">Hola, Pablo. Una vez apuntados todos los participantes, te toca regalar a:</p>
      <p className="verdict">{name}</p>
      <p className="note">Nadie más lo ha visto y las respuestas de los demás ya se han borrado. Guárdalo bien esta vez.</p>
    </section>
  );
}
