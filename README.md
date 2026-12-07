# Enemigo visible Rabes

Hicimos el sorteo y a Pablo se le perdió el correo. Esta web lo arregla sin que nadie, ni siquiera quien la administra, pueda saber quién tiene a quién:

1. Pablo abre su enlace y su navegador crea un **candado**: una llave que solo está en su móvil y una parte pública (el candado) que se publica en la web.
2. Los otros diez apuntamos a quién nos tocó. **Cada respuesta se cifra en nuestro propio navegador** con el candado de Pablo antes de enviarse. Al servidor solo llega texto cifrado.
3. Cuando estamos todos, a Pablo le llega un correo. Al abrir su enlace, su navegador recibe las diez respuestas **mezcladas y sin decir de quién es cada una**, las abre con su llave y calcula el único nombre que nadie ha puesto: el suyo.
4. Al terminar, el servidor borra qué respuesta era de quién y solo guarda la bolsa mezclada.

La portada solo enseña **quién falta por apuntar**, nunca a quién ha puesto cada uno.

## Por qué nadie puede mirarlo

El servidor no tiene ninguna llave capaz de abrir las respuestas: no está en el código, ni en las variables de entorno, ni en la base de datos. La única llave es la del navegador de Pablo. Por eso da igual quién tenga acceso a Vercel, a la base de datos o al código fuente: solo verá textos cifrados.

| Fichero | Qué hace |
| --- | --- |
| [`src/lib/seal.ts`](src/lib/seal.ts) | El cifrado, que corre **en el navegador**: ECDH P-256 + HKDF-SHA-256 + AES-256-GCM (ECIES) con WebCrypto. Todas las respuestas cifradas miden lo mismo, para que el tamaño no delate el nombre. |
| [`src/app/apuntar/[persona]/[token]/pick-form.tsx`](src/app/apuntar/%5Bpersona%5D/%5Btoken%5D/pick-form.tsx) | Formulario para apuntar: cifra el nombre con el candado y solo envía el texto cifrado. |
| [`src/app/pablo/[token]/pablo-panel.tsx`](src/app/pablo/%5Btoken%5D/pablo-panel.tsx) | La página de Pablo: crea su llave, la guarda solo en su navegador, abre las respuestas y calcula su nombre. Al servidor solo le dice "cuadra" o "no cuadra". |
| [`src/lib/round.ts`](src/lib/round.ts) | La marcha de la ronda en el servidor. No descifra nada. Mezcla las respuestas antes de dárselas a Pablo. |
| [`src/lib/store.ts`](src/lib/store.ts) | Lista exacta de lo que se guarda en la base de datos. |
| [`src/lib/crypto.ts`](src/lib/crypto.ts) | Solo firma los enlaces personales (HMAC con `APP_SECRET`), para que nadie apunte en nombre de otro. No cifra respuestas. |

Qué puedes comprobar en el código:

- El servidor nunca recibe el nombre que eliges: el formulario manda solo `sealed`, el texto cifrado.
- No existe en el servidor ninguna función que descifre respuestas.
- Pablo recibe las respuestas mezcladas: aunque las abra, no sabe quién puso cada una.
- Al volver a entrar con tu enlace no se te enseña lo que pusiste: solo puedes sustituirlo.
- Mientras Pablo comprueba y una vez terminado, ya no se puede cambiar nada (las operaciones son atómicas en Redis).

### Comprobar que cifras con el candado de Pablo

La portada y la página para apuntar enseñan la **huella** del candado (por ejemplo `7F3A-91C2-04BE`). Pablo ve la suya en su página. Que la pase por el grupo: si la huella que ves al apuntar no coincide, no apuntes y avisa. Así nadie puede colar un candado suyo en la base de datos sin que se note. Además, si el candado publicado no corresponde a la llave de Pablo, su página le avisa.

### Lo que queda fuera del código

- **El código que se sirve tiene que ser este.** Quien controla Vercel podría desplegar una versión trucada que copiase el nombre antes de cifrarlo. Para que se pueda comprobar, el proyecto despliega desde este repositorio público: cada despliegue corresponde a un commit visible.
- **Pablo podría saberlo todo si se confabula** con quien administra la base de datos mientras se apunta, porque ahí se guarda qué texto cifrado es de quién hasta el final.
- **Si Pablo pierde su llave** (borra el navegador o cambia de móvil sin la copia), hay que crear un candado nuevo y volver a apuntar todos.

## Configuración

Copia `.env.example` a `.env.local` y rellénalo. Las variables:

- `APP_SECRET`: firma los enlaces personales. Genera uno con `openssl rand -base64 48`.
- `PARTICIPANT_EMAILS`: los correos, como JSON. No están en el repositorio, pero la portada enseña el de cada uno al elegir su nombre, para que lo confirme.
- `GMAIL_USER` y `GMAIL_APP_PASSWORD`: la cuenta de Gmail que manda los correos y una [contraseña de aplicación](https://myaccount.google.com/apppasswords) suya (hace falta tener la verificación en dos pasos).
- `KV_REST_API_URL` y `KV_REST_API_TOKEN`: Redis de Upstash.
- `NEXT_PUBLIC_REPO_URL`: enlace a este repositorio, para que salga en la web.

## Desarrollo

```bash
pnpm install
pnpm dev
```

Sin Redis ni Gmail, en local todo se guarda en `.data/store.json` y los correos salen por la terminal.

## Despliegue en Vercel

1. Importa el repositorio en Vercel.
2. En *Storage*, añade **Upstash for Redis**. Rellena solo `KV_REST_API_URL` y `KV_REST_API_TOKEN`.
3. Añade el resto de variables. Marca `APP_SECRET` como *Sensitive*.
4. Despliega. Primero Pablo pide su enlace y crea su candado; luego cada uno pide el suyo desde la portada.

Licencia MIT.
