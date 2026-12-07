# Enemigo visible Rabes

Hicimos el sorteo y a Pablo se le perdió el correo. Esta web lo arregla sin que nadie tenga que saber quién tiene a quién:

1. Los otros diez apuntamos a quién nos tocó, cada uno con su enlace personal.
2. Cuando estamos todos, la web calcula el único nombre que nadie ha puesto: el de Pablo. Le manda por correo un enlace para verlo.
3. Justo después, borra todas las respuestas.

La portada solo enseña **quién falta por apuntar**, nunca a quién ha puesto cada uno.

## Por qué es de código abierto

Para que cualquiera pueda comprobar que Crespo, que es quien la ha montado, no se guarda ninguna forma de mirar. Estos son los ficheros importantes, todos cortos:

| Fichero | Qué hace |
| --- | --- |
| [`src/lib/round.ts`](src/lib/round.ts) | **El único sitio donde se descifra algo.** Al cerrar la ronda calcula el nombre de Pablo, solo en memoria, y borra las respuestas; y en la página de Pablo, le enseña su nombre. |
| [`src/lib/crypto.ts`](src/lib/crypto.ts) | Cifrado AES-256-GCM de cada respuesta, rellenada a la misma longitud para que el tamaño no delate el nombre. También firma los enlaces personales. |
| [`src/lib/store.ts`](src/lib/store.ts) | Lista exacta de lo que se guarda en la base de datos, y los cambios atómicos (scripts Lua) para que dos peticiones a la vez no dejen la ronda a medias. |
| [`src/app/actions.ts`](src/app/actions.ts) | Lo que pasa al pedir tu enlace y al guardar tu respuesta. |

Qué puedes comprobar en el código:

- No hay ninguna página, ni de administrador, ni API que devuelva a quién ha puesto alguien.
- No se registra en logs ningún nombre elegido.
- Al volver a entrar con tu enlace no se te enseña lo que pusiste: solo puedes sustituirlo, y como mucho 5 veces (para que nadie vaya probando nombres hasta deducir el de Pablo).
- Cada uno solo puede apuntar con su enlace personal, que llega a su propio correo. Nadie puede apuntar por otro.
- Si al final dos personas han puesto el mismo nombre, no se manda nada a Pablo. Solo le llega un aviso por correo al organizador (Crespo), sin decir quiénes ni qué nombre, para que pida por el grupo que cada uno lo revise. La portada y el mensaje al guardar no lo enseñan, para que nadie pueda ir probando nombres a ver cuál choca.
- El correo a Pablo no lleva el nombre, solo un enlace: así no queda en la carpeta de enviados de la cuenta de la app.
- Una vez cerrada la ronda, ya no se puede cambiar nada.

### Lo que el código no puede garantizar

Hay que decirlo claro: las respuestas se cifran con `APP_SECRET`, una variable *Sensitive* de Vercel que nadie puede leer una vez puesta (ni siquiera el dueño del proyecto). Pero quien controla Vercel podría, **a propósito**, desplegar una versión trucada del código que use ese secreto para enseñarle las respuestas antes de que se borren. Para que eso no pase sin que se note:

- El proyecto de Vercel está conectado a este repositorio: cada despliegue corresponde a un commit público que cualquiera puede revisar.
- En la base de datos solo hay texto cifrado: nadie lo ve por accidente.
- En cuanto se cierra la ronda, ya no queda nada que descifrar salvo el nombre de Pablo.

## Configuración

Copia `.env.example` a `.env.local` y rellénalo. Las variables:

- `APP_SECRET`: cifra las respuestas y firma los enlaces. Genera uno con `openssl rand -base64 48` y márcalo como *Sensitive* en Vercel.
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
4. Despliega. Cada uno pide su enlace desde la portada.

Licencia MIT.
