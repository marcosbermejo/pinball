# Pinpals

Pinball 2.5D para el navegador con modo PVP en tiempo real.

- **Juego** (raíz del repo): Vite + Three.js. Cada jugador simula su mesa en su navegador.
- **Servidor** (`server/`): Node + WebSocket. Empareja a los dos jugadores de una sala,
  reenvía los mensajes de uno a otro, lleva el reloj y decide el resultado. También guarda
  los perfiles (cuenta de invitado, nombre, idioma y estadísticas).

## La mesa

Puntos base (se multiplican por el multiplicador, de ×1 a ×5, que vuelve a ×1 al perder una bola propia):

| Elemento | Qué hay que hacer | Puntos |
| --- | --- | --- |
| Bumpers / gomas | Golpearlos | 1.000 / 250 |
| Carriles superiores | Pasar por los tres (los flippers mueven las luces) | 2.500 cada uno; 25.000 y **+1 multiplicador** al completarlos |
| Dianas abatibles (izquierda) | Tumbar las tres | 5.000 cada una; 50.000 al completarlas y se enciende el **jackpot** |
| Pasarela (boca derecha) | Entrar con fuerza | 20.000; ×N si encadenas otra en menos de 5 s (combo); +250.000 si el jackpot está encendido |
| Monstruo (agujero izquierdo) | Que se coma la bola | 15.000; a la tercera, 150.000 |

La geometría está en `src/table.js`, las reglas en `src/game.js` y el dibujo en `src/render.js`.

## Desarrollo en local

```bash
npm install
cd server && npm install && cd ..
npm run server   # servidor en ws://localhost:8080
npm run dev      # juego en http://localhost:5173
```

En local los perfiles se guardan en `server/data/db.json` (no se sube al repo).

Para jugar contra ti mismo, abre una pestaña normal y otra con `?perfil=2`: cada una usa
una cuenta distinta. Crea una sala en la primera y entra con el código desde la segunda.

### Sonidos

```bash
npm run gen:audio              # genera los que falten en public/audio/
npm run gen:audio -- bumper    # regenera uno concreto
```

Necesita `ELEVENLABS_API_KEY` en `.env` (copia `.env.example`).

## Despliegue

### Servidor en Render

New → **Web Service** → este repo, con:

| Campo | Valor |
|---|---|
| Root Directory | `server` |
| Runtime | Node |
| Build Command | `npm install` |
| Start Command | `npm start` |
| Region | Frankfurt (la más cercana a España) |
| Health Check Path | `/` |

Te dará una URL tipo `https://pinpals-server.onrender.com`.

#### Base de datos (perfiles)

1. New → **Postgres**, en la misma región (Frankfurt).
2. Copia su **Internal Database URL**.
3. En el Web Service del servidor → Environment → añade `DATABASE_URL` con esa URL.

El servidor crea la tabla solo al arrancar. Sin `DATABASE_URL`, los perfiles se guardan en
el disco del servidor y se pierden en cada despliegue.

### Juego en Vercel

En el proyecto de Vercel → Settings → Environment Variables:

| Variable | Valor |
|---|---|
| `VITE_SERVER_URL` | `wss://pinpals-server.onrender.com` (la URL de Render con `wss://`) |

Después, **Redeploy**: la variable se aplica al construir la web.

## Salas

Partida rápida (emparejamiento) o sala privada con código (`?sala=CÓDIGO`). El primero es J1,
el segundo J2 y el resto espectadores.
