import Link from "next/link";
import { Suspense } from "react";
import { isValidLinkToken } from "@/lib/crypto";
import { RESULT_ID, revealResult } from "@/lib/draw";

export default function Page(props: PageProps<"/pablo/[token]">) {
  return (
    <main className="page">
      <p className="back">
        <Link href="/">Enemigo visible Rabes</Link>
      </p>
      <Suspense fallback={<p className="muted">Abriendo tu enlace…</p>}>
        <Reveal params={props.params} />
      </Suspense>
    </main>
  );
}

async function Reveal({ params }: { params: PageProps<"/pablo/[token]">["params"] }) {
  const { token } = await params;
  const name = isValidLinkToken(RESULT_ID, token) ? await revealResult() : null;

  if (!name) {
    return (
      <section>
        <h1 className="title">Este enlace no funciona</h1>
        <p className="intro">
          Puede que esté cortado o que todavía falte gente por apuntar. <Link href="/">Mira quién falta</Link>.
        </p>
      </section>
    );
  }

  return (
    <section>
      <p className="intro">Hola, Pablo. Te toca regalar a</p>
      <h1 className="reveal">{name}</h1>
      <p className="muted">Nadie más lo ha visto. Guárdalo bien esta vez.</p>
    </section>
  );
}
