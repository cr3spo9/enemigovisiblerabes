"use client";

import Link from "next/link";
import { useActionState } from "react";
import { seal } from "@/lib/seal";
import { saveSealedPick, type FormState } from "../../../actions";

type Props = { persona: string; token: string; lock: string; options: { id: string; name: string }[] };

export function PickForm({ persona, token, lock, options }: Props) {
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, form) => {
    const pick = form.get("regalo");
    if (typeof pick !== "string" || !options.some((o) => o.id === pick)) {
      return { ok: false, message: "Elige a la persona que te tocó." };
    }
    // Se cifra AQUÍ, en tu navegador, con el candado de Pablo. Al servidor
    // solo le llega el texto cifrado, nunca el nombre que has elegido.
    const sealed = await seal(lock, pick);
    const out = new FormData();
    out.set("persona", persona);
    out.set("token", token);
    out.set("lock", lock);
    out.set("sealed", sealed);
    return saveSealedPick(prev, out);
  }, null);

  return (
    <form action={action}>
      <fieldset className="options">
        <legend className="sr-only">Persona que te tocó</legend>
        {options.map((o) => (
          <label key={o.id} className="option">
            <input type="radio" name="regalo" value={o.id} required />
            <span>{o.name}</span>
          </label>
        ))}
      </fieldset>

      <div className="actions">
        <button type="submit" className="button" disabled={pending}>
          {pending ? "Cifrando y guardando…" : "Cifrar y guardar"}
        </button>
        <Link href="/">Ver quién falta</Link>
      </div>

      <p className={state?.ok === false ? "feedback feedback--error" : "feedback"} aria-live="polite">
        {state?.message}
      </p>
    </form>
  );
}
