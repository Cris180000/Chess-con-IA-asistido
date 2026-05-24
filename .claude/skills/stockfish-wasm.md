# Skill: Stockfish WASM — Integración y Protocolo UCI

## Cuándo usar esta skill
Antes de cualquier cambio en `useStockfish.js`, ajustes de profundidad,
añadir evaluación en tiempo real, múltiples líneas (multiPV), o modo jugar contra IA.

---

## Por qué Stockfish necesita Vite (no CRA, no Next sin config)

Stockfish 16 NNUE multi-thread usa `SharedArrayBuffer`.
`SharedArrayBuffer` solo está disponible en contextos **cross-origin isolated**,
que requiere estas dos cabeceras HTTP en TODAS las respuestas:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

**Vite las añade automáticamente** vía el plugin en `vite.config.js`.
En producción hay que configurarlas en el servidor (nginx, Vercel headers, Netlify _headers).

Si `SharedArrayBuffer` no está disponible, usar la variante single-thread:
```
stockfish-nnue-16-single.js  ← fallback, mismo nivel, 1 hilo
stockfish-nnue-16.js         ← óptimo, 4+ hilos
```

---

## Protocolo UCI — comandos esenciales

```
ENVIAR → RECIBIR

uci            → uciok  (identificación del motor)
isready        → readyok  (motor listo para posición)
ucinewgame     → (nada, resetea tablas internas)

setoption name Hash value 256       → caché de 256MB
setoption name Threads value 4      → 4 hilos (máx = núcleos CPU)
setoption name MultiPV value 3      → top 3 líneas (por defecto 1)
setoption name Skill Level value 20 → 0-20, 20=máximo (no usar con NNUE)

position startpos                   → posición inicial
position fen <FEN>                  → posición desde FEN
position fen <FEN> moves e2e4 e7e5  → FEN + movimientos adicionales

go depth 18        → calcular hasta profundidad 18
go movetime 2000   → calcular durante 2000ms
go infinite        → calcular indefinidamente (parar con "stop")

stop               → parar cálculo, devuelve bestmove
quit               → terminar proceso
```

---

## Formato de respuesta del motor

```
info depth 15 seldepth 22 multipv 1 score cp 34 nodes 1234567 nps 890000
     tbhits 0 time 1382 pv e2e4 e7e5 g1f3 b8c6 f1b5

bestmove e2e4 ponder e7e5
```

Campos importantes de `info`:
- `depth` → profundidad alcanzada
- `score cp X` → evaluación en centipawns (positivo = blancas mejor)
- `score mate X` → mate en X movimientos (positivo = quien mueve, negativo = recibe mate)
- `pv` → línea principal (lista de movimientos en formato UCI)

Campos de `bestmove`:
- `bestmove e2e4` → mejor movimiento en formato UCI (from+to+promo)
- `ponder e7e5` → movimiento que el motor anticipa del rival

---

## Formato de movimientos UCI

```
e2e4    → peón e2 a e4
e7e5    → peón e7 a e5
e1g1    → enroque corto blancas (rey e1 a g1)
e8c8    → enroque largo negras (rey e8 a c8)
e7e8q   → promoción a reina
e7e8n   → promoción a caballo
```

**Diferencia con SAN:** UCI usa coordenadas puras, SAN usa notación algebraica estándar.
chess.js trabaja con ambas. Para convertir:
```js
// UCI "e2e4" → chess.js
game.move({ from: 'e2', to: 'e4', promotion: 'q' })

// chess.js move object → SAN
move.san  // "e4", "Nf3", "O-O", etc.
```

---

## Patrón correcto del Worker (hook completo)

```js
import { useEffect, useRef, useCallback, useState } from 'react'

export function useStockfish() {
  const worker = useRef(null)
  const resolver = useRef(null)
  const infoLines = useRef([])
  const [ready, setReady] = useState(false)
  const [status, setStatus] = useState('Iniciando...')

  useEffect(() => {
    // Intentar multi-thread primero, fallback a single-thread
    const paths = [
      '/node_modules/stockfish/src/stockfish-nnue-16.js',
      '/node_modules/stockfish/src/stockfish-nnue-16-single.js',
    ]

    let w
    const tryLoad = (index) => {
      if (index >= paths.length) {
        setStatus('⚠️ Stockfish no disponible')
        return
      }
      w = new Worker(paths[index])
      w.onerror = () => tryLoad(index + 1)  // fallback automático
      w.onmessage = ({ data }) => handleMessage(data)
      w.postMessage('uci')
    }
    tryLoad(0)

    function handleMessage(msg) {
      if (msg === 'uciok') {
        w.postMessage('setoption name Hash value 256')
        w.postMessage('setoption name Threads value 4')
        w.postMessage('isready')
      }
      if (msg === 'readyok') {
        setReady(true)
        setStatus('✅ Stockfish 16 NNUE')
      }
      if (msg.startsWith('info depth')) {
        infoLines.current.push(msg)
        // Parsear eval para mostrar en UI
        const cp   = msg.match(/score cp (-?\d+)/)?.[1]
        const mate = msg.match(/score mate (-?\d+)/)?.[1]
        const d    = msg.match(/depth (\d+)/)?.[1]
        if (d) setStatus(`depth ${d} · ${mate ? `M${mate}` : cp ? `${(cp/100).toFixed(2)}` : ''}`)
      }
      if (msg.startsWith('bestmove')) {
        const [, move,, ponder] = msg.split(' ')
        resolver.current?.({ move, ponder, infoLines: infoLines.current })
        resolver.current = null
        infoLines.current = []
      }
    }

    worker.current = w
    return () => w?.terminate()
  }, [])

  const getBestMove = useCallback(({ fen, depth = 18, movetime, multiPV = 1 }) => {
    return new Promise((resolve, reject) => {
      if (!worker.current || !ready) return reject(new Error('No listo'))
      resolver.current = resolve
      if (multiPV > 1) worker.current.postMessage(`setoption name MultiPV value ${multiPV}`)
      worker.current.postMessage('position fen ' + fen)
      worker.current.postMessage(movetime ? `go movetime ${movetime}` : `go depth ${depth}`)
    })
  }, [ready])

  const stop = useCallback(() => worker.current?.postMessage('stop'), [])
  const newGame = useCallback(() => {
    stop()
    worker.current?.postMessage('ucinewgame')
  }, [stop])

  return { ready, status, getBestMove, stop, newGame }
}
```

---

## Implementar evaluación en tiempo real

Para mostrar la barra de evaluación actualizándose con cada movimiento:

```js
// En App.jsx, tras cada movimiento del jugador:
const { move: bestMove } = await getBestMove({ fen: game.fen(), depth: 12 })
// Las líneas info llegan en el resolver con infoLines
// Parsear el último score cp de la última info line con depth máximo

// Alternativa: go movetime 500 para evaluación rápida de 500ms
```

---

## Implementar modo "jugar contra IA"

```js
// Tras el movimiento del jugador humano:
useEffect(() => {
  if (aiPlaysAs !== game.turn()) return  // no es el turno de la IA
  const timer = setTimeout(async () => {
    const { move } = await getBestMove({ fen: game.fen(), depth })
    // Ejecutar el movimiento en el tablero
    playMove(move)
  }, 300)  // pequeño delay para que parezca "pensar"
  return () => clearTimeout(timer)
}, [fen, aiPlaysAs])
```

---

## Notas de rendimiento

- Depth 18 tarda ~0.5-2s en hardware moderno con NNUE multi-thread
- Depth 22 puede tardar 10-30s, usar solo para análisis profundo
- Para análisis post-partida (muchas posiciones), usar `go movetime 1000` en lugar de depth fijo
- `go movetime 500` es suficiente para evaluar posiciones sin buscar el absoluto mejor
