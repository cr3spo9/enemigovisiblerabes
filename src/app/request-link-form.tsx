"use client";

import { useActionState, useState } from "react";
import { requestLink, type FormState } from "./actions";

type Person = { id: string; name: string; email: string | null };

export function RequestLinkForm({ people }: { people: Person[] }) {
  const [selected, setSelected] = useState("");
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, formData) => {
    const result = await requestLink(prev, formData);
    // React vacía el formulario al enviar: que el aviso del correo se vaya con él.
    if (result?.ok) setSelected("");
    return result;
  }, null);
  const person = people.find((p) => p.id === selected);

  return (
    <form action={action} className="form">
      <label className="sr-only" htmlFor="persona">
        Tu nombre
      </label>
      <select
        id="persona"
        name="persona"
        required
        value={selected}
        onChange={(e) => setSelected(e.target.value)}
        className="select"
      >
        <option value="" disabled>
          Elige tu nombre
        </option>
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>

      {person?.email ? (
        <p className="confirm">
          Se enviará a <strong>{person.email}</strong>. Si no es tu correo, no lo pidas y avisa por el grupo.
        </p>
      ) : null}

      <button type="submit" className="button" disabled={pending || !person}>
        {pending ? "Enviando…" : "Mandarme el enlace"}
      </button>
      <p className={state?.ok === false ? "feedback feedback--error" : "feedback"} aria-live="polite">
        {state?.message}
      </p>
    </form>
  );
}
