# Enemigo visible Rabes

Hicimos el sorteo y a Pablo se le perdió el correo. Esta web lo arregla sin que nadie tenga que saber quién tiene a quién:

1. Los otros diez apuntamos a quién nos tocó.
2. Cuando estamos todos, el único nombre que nadie ha puesto es el de Pablo. La web le manda por correo un enlace para verlo.
3. Justo después, borra todas las respuestas de los demás.

La portada solo enseña **quién falta por apuntar**, nunca a quién ha puesto cada uno.

## Por qué es de código abierto

Para que cualquiera pueda comprobar que Crespo, que es quien la ha montado, no se guarda ninguna forma de mirar. Estos son los ficheros importantes, todos cortos:

| Fichero | Qué hace |
| --- | --- |
| [`src/lib/draw.ts`](src/lib/draw.ts) | **El único sitio donde se descifran las respuestas.** Solo lo hace cuando estáis los diez, para mandar el correo a Pablo, y después borra todo. |
| [`src/lib/crypto.ts`](src/lib/crypto.ts) | Cifrado AES-256-GCM de cada respuesta, rellenada a la misma longitud para que el tamaño no delate el nombre. También firma los enlaces personales. |
| [`src/lib/store.ts`](src/lib/store.ts) | Lista exacta de lo que se guarda en la base de datos. |
| [`src/app/actions.ts`](src/app/actions.ts) | Lo que pasa al pedir tu enlace y al guardar tu respuesta. |

Qué puedes comprobar en el código:

- No hay ninguna página, ni de administrador, ni API que devuelva a quién ha puesto alguien.
- No se registra en logs ningún nombre elegido.
- Al volver a entrar con tu enlace no se te enseña lo que pusiste: solo puedes sustituirlo.
- Cada uno solo puede apuntar con su enlace personal, que llega a su propio correo. Nadie puede apuntar por otro.
- Si al final dos personas han puesto el mismo nombre, no se manda nada. La portada lo avisa (sin decir quiénes) y cada uno puede corregirlo con su enlace.

### Lo que el código no puede garantizar

Hay que decirlo claro: quien despliega la web tiene el secreto `APP_SECRET` y acceso a la base de datos. Con las dos cosas, y **a propósito**, podría descifrar las respuestas antes de que se borren. Además, los correos salen de una cuenta de Gmail de la app: en su carpeta de enviados está el enlace de Pablo (no el nombre, pero abriéndolo se ve). Lo que sí garantiza el código:

- Nadie lo ve por accidente: en la base de datos solo hay texto cifrado.
- Mirarlo exigiría escribir código propio contra la base de datos. La web no lo hace.
- En cuanto Pablo recibe su correo, ya no queda nada que descifrar.

## Configuración

Copia `.env.example` a `.env.local` y rellénalo. Las variables:

- `APP_SECRET`: genera uno con `openssl rand -base64 48`.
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
