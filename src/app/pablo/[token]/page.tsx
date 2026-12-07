import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { isValidLinkToken } from "@/lib/crypto";
import { FORGETFUL_ID, SUBMITTERS } from "@/lib/participants";
import { sealedForPablo } from "@/lib/round";
import { fingerprint } from "@/lib/seal";
import { store } from "@/lib/store";
import { Boletin } from "../../boletin";
import { PabloPanel } from "./pablo-panel";

export default function Page(props: PageProps<"/pablo/[token]">) {
  return (
    <Boletin>
      <Suspense fallback={<p className="summary">Abriendo tu enlace…</p>}>
        <PabloScreen params={props.params} />
      </Suspense>
    </Boletin>
  );
}

async function PabloScreen({ params }: { params: PageProps<"/pablo/[token]">["params"] }) {
  await connection();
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

  const [status, lock, done] = await Promise.all([store.status(), store.lock(), store.doneIds()]);
  const sealed = await sealedForPablo(status);

  return (
    <section>
      <h2 className="section">Resolución</h2>
      <h1 className="heading">Hola, Pablo</h1>
      <PabloPanel
        token={token}
        status={status}
        lock={lock}
        lockFingerprint={lock ? await fingerprint(lock) : null}
        missing={SUBMITTERS.length - done.length}
        sealed={sealed}
      />
    </section>
  );
}
