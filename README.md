# Juegos

Los tres prototipos en un solo repositorio y un solo despliegue, con una página de inicio para elegir.

| Carpeta | Ruta publicada | Qué es |
|---|---|---|
| `home/` | `/` | Página de inicio |
| `origen/` | `/origen/` | **Origen**: incremental sobre el origen de la vida (el juego en desarrollo). Ver `origen/README.md`. |
| `pinpals/` | `/pinpals/` | Pinball 2.5D para dos jugadores en tiempo real. Ver `pinpals/README.md`. |
| `atraco/` | `/atraco/` | Atraco temporal: puzle de bucles temporales. |

## Desarrollo

```bash
npm install            # instala las dependencias de los tres juegos
npx vite origen        # jugar a Origen en local (o pinpals / atraco)
npm run build          # compila todo en dist/
npm run preview        # compila y sirve dist/ en http://localhost:4173
```

## Despliegue en Vercel

Un único proyecto de Vercel conectado a este repositorio. La configuración está en `vercel.json` (instala, ejecuta `npm run build` y publica `dist/`), así que no hay que tocar nada en el panel salvo una variable:

- `VITE_SERVER_URL` = la URL `wss://…` del servidor de Pinpals en Render (la misma que tiene el proyecto de Vercel antiguo de Pinpals). Sin ella, Pinpals no encuentra al rival; Origen y Atraco no la necesitan.

## Servidor de Pinpals (Render)

Solo lo usa Pinpals (salas online y perfiles). Origen y Atraco funcionan enteros en el navegador.
El servicio de Render se despliega desde este mismo repositorio con **Root Directory = `pinpals/server`** (antes era `server`, cuando Pinpals estaba en la raíz).

## Origen de cada juego

Este repositorio era el de Pinpals (`marcosbermejo/pinball`); su historial se conserva. Origen y Atraco se trajeron de sus carpetas locales (`celula` y `atraco-temporal`, que quedan como copias antiguas). A partir de ahora, **todo se desarrolla aquí**.
