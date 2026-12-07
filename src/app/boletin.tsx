import Link from "next/link";

/**
 * Marco común de todas las páginas: un "Boletín Oficial de los Rabes" con la
 * franja de la bandera arriba. En la portada el título no es enlace.
 */
export function Boletin({ home = false, children }: { home?: boolean; children: React.ReactNode }) {
  const title = <span className="doc__title">Enemigo visible Rabes</span>;

  return (
    <main className="page">
      <article className="doc">
        <header className="doc__head">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="doc__logo" src="/logo.jpg" alt="" width={78} height={78} />
          <div>
            <p className="doc__org">Boletín Oficial de los Rabes</p>
            {home ? <h1 className="doc__h1">{title}</h1> : <Link href="/" className="doc__home">{title}</Link>}
            <p className="doc__num">Número 1, Navidad de 2026</p>
          </div>
        </header>
        <div className="doc__body">{children}</div>
      </article>
    </main>
  );
}
