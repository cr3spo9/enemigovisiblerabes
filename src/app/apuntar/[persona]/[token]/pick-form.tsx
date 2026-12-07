"use client";

import Link from "next/link";
import { useActionState } from "react";
import { savePick, type FormState } from "../../../actions";

type Props = { persona: string; token: string; options: { id: string; name: string }[] };

export function PickForm({ persona, token, options }: Props) {
  const [state, action, pending] = useActionState<FormState, FormData>(savePick, null);

  return (
    <form action={action}>
      <input type="hidden" name="persona" value={persona} />
      <input type="hidden" name="token" value={token} />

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
          {pending ? "Guardando…" : "Guardar"}
        </button>
        <Link href="/">Ver quién falta</Link>
      </div>

      <p className={state?.ok === false ? "feedback feedback--error" : "feedback"} aria-live="polite">
        {state?.message}
      </p>
    </form>
  );
}
