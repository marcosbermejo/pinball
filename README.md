# Pinpals

Pinball 2.5D para el navegador con modo PVP en tiempo real.

- **Juego** (raíz del repo): Vite + Three.js. Cada jugador simula su mesa en su navegador.
- **Servidor** (`server/`): Node + WebSocket. Empareja a los dos jugadores de una sala y
  reenvía los mensajes de uno a otro. No simula nada.

## Desarrollo en local

```bash
npm install
cd server && npm install && cd ..
npm run server   # servidor en ws://localhost:8080
npm run dev      # juego en http://localhost:5173
```

Abre `http://localhost:5173/?sala=prueba` en dos ventanas.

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

### Juego en Vercel

En el proyecto de Vercel → Settings → Environment Variables:

| Variable | Valor |
|---|---|
| `VITE_SERVER_URL` | `wss://pinpals-server.onrender.com` (la URL de Render con `wss://`) |

Después, **Redeploy**: la variable se aplica al construir la web.

## Salas

Por defecto se juega en la sala `principal`. Con `?sala=nombre` se usa otra; cada sala admite dos jugadores.
