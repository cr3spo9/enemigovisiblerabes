import Link from "next/link";
import { Suspense } from "react";
import { isValidLinkToken } from "@/lib/crypto";
import { RESULT_ID, revealResult } from "@/lib/draw";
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
  const name = isValidLinkToken(RESULT_ID, token) ? await revealResult() : null;

  if (!name) {
    return (
      <section>
        <h2 className="section">Enlace no válido</h2>
        <h1 className="heading">Este enlace no funciona</h1>
        <p className="lead">
          Puede que esté cortado o que todavía falte gente por apuntar. <Link href="/">Mira quién falta</Link>.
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
