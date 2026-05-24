# Magnus Mode — Diseño de mejora completa

**Fecha:** 2026-05-24
**Estado:** Aprobado por usuario

---

## Contexto

Magnus Mode es una app web de ajedrez con coaching IA. Stack actual: React 18 + Vite 5 + Stockfish 16 NNUE (WASM Web Worker) + Claude Sonnet API + chess.js + react-chessboard. El código funciona estructuralmente pero tiene 3 bugs críticos activos y carece de funcionalidades clave del roadmap.

---

## Alcance

### Bugs a corregir (bloquean funcionalidad actual)
1. Claude API headers faltantes
2. Barra de evaluación siempre en 0
3. Closure desactualizado en `runAnalysis`

### Nuevas funcionalidades
- Eval bar en tiempo real (tras cada movimiento)
- Top 3 líneas candidatas de Stockfish
- Deshacer jugada (Undo)
- Análisis post-partida
- Modo puzzle (Lichess API)
- Importar PGN

### Preservado sin cambios
- Selector de asistencia IA (both / white / black / none)
- Slider de profundidad (Principiante → Magnus)
- Flip del tablero
- Tema oscuro dorado

---

## Arquitectura

### Enfoque elegido: componentes por modo + estado compartido

App.jsx pasa de ser un componente monolítico (~247 líneas) a un orquestador de tabs y estado global. El Worker de Stockfish y el hook de Claude se instancian en App.jsx y se pasan por props a cada modo que los necesite.

### Estructura de archivos resultante

```
src/
├── App.jsx                        ← tabs + estado global (game, sf, claude)
├── components/
│   ├── TabBar.jsx                 ← barra de navegación superior
│   ├── PlayMode.jsx               ← juego interactivo (contenido actual + mejoras)
│   ├── AnalysisMode.jsx           ← análisis post-partida
│   ├── PuzzleMode.jsx             ← modo puzzle Lichess
│   └── PGNMode.jsx                ← importar y revisar PGN
└── engine/
    ├── useStockfish.js            ← modificado: expone evalScore + MultiPV
    ├── useClaudeAnalysis.js       ← modificado: headers correctos
    └── useLichessPuzzles.js       ← nuevo: fetch + estado puzzle Lichess
```

### Flujo de estado

```
App.jsx
├── useStockfish()       → { ready, status, evalScore, lines, getBestMove, stop }
├── useClaudeAnalysis()  → { explanation, loading, explain }
├── state: playGame      → objeto Chess de la partida activa (PlayMode)
├── state: fenHistory    → stack de FENs para soporte de Undo
├── state: activeTab     → 'play' | 'analysis' | 'puzzles' | 'pgn'
├── <TabBar activeTab onSwitch />
├── <PlayMode game=playGame sf claude />   (tab 'play')
├── <AnalysisMode game=playGame sf />      (tab 'analysis', solo lectura)
├── <PuzzleMode sf />                      (tab 'puzzles', game local propio)
└── <PGNMode sf />                         (tab 'pgn', game local propio)
```

PuzzleMode y PGNMode gestionan su propio estado `game` internamente — no comparten el `playGame` de App.jsx.

---

## Bugs: especificación de cambios

### Bug 1 — Claude API headers faltantes
**Archivo:** `src/engine/useClaudeAnalysis.js`

El `fetch` actual no incluye autenticación. Sin las cabeceras requeridas, el navegador recibe error CORS o 401.

```js
// Cabeceras correctas
headers: {
  'Content-Type': 'application/json',
  'anthropic-api-key': import.meta.env.VITE_ANTHROPIC_KEY,
  'anthropic-version': '2023-06-01',
  'anthropic-dangerous-direct-browser-access': 'true'
}
```

### Bug 2 — Eval bar siempre en 0
**Archivo:** `src/engine/useStockfish.js` + `App.jsx`

El hook ya parsea el score de las líneas `info depth` pero solo lo guarda en el texto de status. Se añade estado `evalScore` al hook, actualizado con cada línea de info. Para jaque mate se usa ±9999.

```js
// En useStockfish.js
const [evalScore, setEvalScore] = useState(0)

// Al procesar info lines:
if (scoreMatch) setEvalScore(+scoreMatch[1])
if (mateMatch)  setEvalScore(+mateMatch[1] > 0 ? 9999 : -9999)

// Exportado:
return { ready, status, evalScore, lines, getBestMove, stop }
```

App.jsx (y PlayMode) usa `evalScore` directamente del hook en lugar del estado local `evalBar`.

### Bug 3 — Closure desactualizado en `runAnalysis`
**Archivo:** `App.jsx` → `PlayMode.jsx`

`analyzing` no está en las dependencias de `useCallback`, lo que puede causar análisis duplicados. Se reemplaza el estado `analyzing` por una `ref` (`analyzingRef`) que no requiere estar en el array de dependencias.

```js
const analyzingRef = useRef(false)

const runAnalysis = useCallback(async () => {
  if (!sfReady || analyzingRef.current) return
  analyzingRef.current = true
  // ... análisis ...
  analyzingRef.current = false
}, [sfReady, game, depth, getBestMove, explain])
```

---

## PlayMode

Contiene todo el código actual del juego interactivo más las siguientes mejoras:

### Eval bar en tiempo real
Tras cada movimiento del jugador (`onDrop`) se lanza un análisis rápido de Stockfish a `depth 14` exclusivamente para actualizar la eval bar, independientemente del modo de asistencia IA activo. El valor viene de `evalScore` del hook.

### Deshacer jugada (Undo)
Botón "↩ Deshacer" en la barra superior del tablero, junto a "↕ Girar" y "↺ Nueva".

El código actual crea cada copia del juego con `new Chess(game.fen())`, lo que pierde el historial interno de chess.js. Por eso el undo se implementa con un **stack de FENs** (`fenHistory`) en lugar de depender de `game.undo()`:

```js
// En App.jsx / PlayMode — estado adicional
const [fenHistory, setFenHistory] = useState([new Chess().fen()])

// Al hacer un movimiento (onDrop / playBestMove):
setFenHistory(prev => [...prev, gameCopy.fen()])

// Deshacer:
function undoMove() {
  if (fenHistory.length <= 1) return
  const newHistory = fenHistory.slice(0, -1)
  const prevFen = newHistory[newHistory.length - 1]
  setGame(new Chess(prevFen))
  setFen(prevFen)
  setFenHistory(newHistory)
  setMoveList(prev => prev.slice(0, -1))
  setSuggestion(null)
  setArrows([])
}
```

Se puede pulsar múltiples veces. Si la asistencia IA está activa, el `useEffect` que escucha `fen` relanza el análisis automáticamente.

### Top 3 líneas candidatas (MultiPV)
Stockfish se configura con `setoption name MultiPV value 3`. El hook expone un array `lines: [{ move, eval, rank }]` procesado desde las líneas `info multipv`. El panel de análisis muestra las 3 jugadas con:
- Color de flecha diferenciado: verde (1ª) / amarillo (2ª) / naranja (3ª)
- Evaluación numérica en centipawns
- Botón "▶ Ejecutar" solo en la primera línea

### Control de bando + asistencia IA (preservado)
El selector `aiFor` (both / white / black / none) y el slider de profundidad se preservan íntegramente en PlayMode sin modificación.

---

## AnalysisMode — Análisis post-partida

### Flujo
1. El usuario termina una partida en PlayMode y cambia al tab Análisis, o accede en cualquier momento si hay historial de movimientos.
2. AnalysisMode recibe el objeto `game` con el historial completo.
3. Se reconstruye cada posición del historial y Stockfish calcula la evaluación en cada una (`depth 16`).
4. Se compara la jugada jugada vs. la mejor jugada de Stockfish para clasificarla.

### Clasificación (solo Stockfish, sin Claude)

| Clasificación | Condición |
|---|---|
| ⭐ Excelente | Pérdida de eval < 10 cp |
| ✓ Buena | Pérdida < 25 cp |
| ⚠ Imprecisión | Pérdida < 50 cp |
| ✗ Error | Pérdida < 150 cp |
| ✗✗ Error grave | Pérdida ≥ 150 cp |

### UI
- Tablero navegable: botones ← → para moverse por el historial, o clic en el movimiento de la lista.
- En cada posición se muestra la flecha verde con la mejor jugada de Stockfish.
- Resumen al inicio: contadores por clasificación + porcentaje de precisión para cada bando.

---

## PuzzleMode — Lichess API

### Hook: `useLichessPuzzles.js`

```
Estado: { puzzle, solution, userMoves, solved, failed, loading }
Acciones: fetchNextPuzzle(), validateMove(from, to)
```

### Endpoint
`GET https://lichess.org/api/puzzle/next` — público, sin autenticación. Devuelve FEN inicial + array de movimientos de la solución en UCI.

### Flujo de juego
1. Se carga puzzle: el tablero muestra la posición FEN, orientado al bando del jugador.
2. El primer movimiento de la solución lo hace la "IA contraria" automáticamente (para dar contexto).
3. El usuario arrastra la pieza. Se valida contra el movimiento esperado de la solución:
   - ✅ Correcto → avanza al siguiente movimiento de la solución; la IA responde con el siguiente.
   - ❌ Incorrecto → resalta el error en rojo, opción "Ver solución".
4. Al completar todos los movimientos: mensaje de éxito + rating del puzzle + botón "Siguiente puzzle".

---

## PGNMode — Importar PGN

### Flujo
1. Textarea donde el usuario pega el texto PGN.
2. Botón "Cargar" — llama a `game.loadPgn(pgn)` de chess.js. Si hay error de parseo, muestra mensaje claro.
3. El tablero carga la posición final de la partida.
4. Controles de navegación: ← (anterior) / → (siguiente) / ⏮ (inicio) / ⏭ (final).
5. Botón "Analizar posición" en cualquier punto del historial — lanza Stockfish en la posición actual bajo demanda.

No requiere hook nuevo. Reutiliza `useStockfish` directamente.

---

## Consideraciones de implementación

### Orden de implementación recomendado
1. Bug fixes (desbloquean funcionalidad existente)
2. División en componentes (base para todo lo demás)
3. PlayMode con todas sus mejoras (undo, eval real-time, top 3)
4. AnalysisMode
5. PuzzleMode + useLichessPuzzles
6. PGNMode

### Stockfish Worker — instancia única
El Worker se instancia una sola vez en App.jsx. Cuando el usuario cambia de tab, si hay un análisis en curso se llama a `stop()` antes del cambio para evitar que el Worker quede ocupado.

### Lichess API — sin CORS issues
La API pública de Lichess incluye `Access-Control-Allow-Origin: *`, por lo que no requiere proxy ni configuración especial en Vite.

### `.gitignore`
Añadir `.superpowers/` si no está ya incluido.
