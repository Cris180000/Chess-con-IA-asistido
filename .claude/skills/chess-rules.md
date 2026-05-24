# Skill: chess.js — Patrones de uso correctos

## Cuándo usar esta skill
Antes de cualquier cambio en lógica de movimientos, FEN/PGN, historial,
análisis post-partida, modo puzzle, importar partidas.

---

## Instalación y versión

```bash
npm install chess.js@^1.0.0
```

**IMPORTANTE:** La API de chess.js v1.x es diferente a v0.x.
Este proyecto usa **v1.x**. No usar documentación de v0.x (sin método `.move()` encadenado).

---

## Inicialización

```js
import { Chess } from 'chess.js'

const game = new Chess()                    // posición inicial
const game = new Chess(fen)                 // desde FEN
const game = new Chess('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1')
```

---

## Hacer movimientos

```js
// Con coordenadas (más seguro con Stockfish)
const move = game.move({ from: 'e2', to: 'e4' })
const move = game.move({ from: 'e7', to: 'e8', promotion: 'q' })  // promoción

// Con SAN (más legible)
const move = game.move('e4')
const move = game.move('Nf3')
const move = game.move('O-O')    // enroque corto
const move = game.move('O-O-O')  // enroque largo

// Si es ilegal devuelve null (NO lanza excepción en v1.x)
if (!move) console.log('Movimiento ilegal')

// Objeto move devuelto:
// { color, from, to, piece, captured?, promotion?, san, lan, flags, before, after }
move.san      // "e4", "Nxf3", "O-O", "exd8=Q+"
move.lan      // "e2e4" (long algebraic, mismo formato que UCI)
move.piece    // "p", "n", "b", "r", "q", "k"
move.captured // pieza capturada (si hay)
move.flags    // "n"=normal, "c"=captura, "e"=en passant, "k"/"q"=enroque, "p"=promoción
```

---

## Estado de la partida

```js
game.fen()          // FEN completo actual
game.pgn()          // PGN completo de la partida
game.turn()         // 'w' o 'b'
game.moveNumber()   // número de jugada

game.inCheck()      // boolean
game.isCheckmate()  // boolean
game.isStalemate()  // boolean
game.isDraw()       // boolean (incluye todas las formas de tablas)
game.isGameOver()   // boolean (jaque mate, tablas, ahogado)
game.isThreefoldRepetition()
game.isInsufficientMaterial()
```

---

## Movimientos legales

```js
// Todos los movimientos del turno actual
const moves = game.moves()         // ['e4', 'e3', 'Nf3', ...]  (SAN)
const moves = game.moves({ verbose: true })  // array de objetos completos

// Movimientos de una casilla específica
const moves = game.moves({ square: 'e2', verbose: true })

// Verificar si un movimiento es legal sin hacerlo
const legal = game.moves({ verbose: true })
const isLegal = legal.some(m => m.from === 'e2' && m.to === 'e4')
```

---

## Información del tablero

```js
// Pieza en una casilla
const piece = game.get('e4')   // { type: 'p', color: 'w' } o null

// Historial de movimientos
const history = game.history()           // ['e4', 'e5', 'Nf3', ...]
const history = game.history({ verbose: true })  // array de objetos

// Deshacer último movimiento
const undoneMove = game.undo()   // devuelve el movimiento deshecho o null
```

---

## Importar/Exportar PGN

```js
// Cargar desde PGN
const game = new Chess()
game.loadPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 *')

// Con cabeceras PGN
game.loadPgn(`
[Event "World Championship"]
[White "Magnus Carlsen"]
[Black "Fabiano Caruana"]

1. e4 e5 *
`)

// Exportar con cabeceras
game.header('White', 'Magnus Carlsen', 'Black', 'Fabiano Caruana')
console.log(game.pgn())
```

---

## Patrón correcto para actualizar estado en React

```js
// ✅ CORRECTO: crear copia, modificar, setState
function onDrop(from, to) {
  const gameCopy = new Chess(game.fen())
  const move = gameCopy.move({ from, to, promotion: 'q' })
  if (!move) return false  // ilegal
  setGame(gameCopy)
  setFen(gameCopy.fen())
  return true
}

// ❌ INCORRECTO: mutar directamente
game.move({ from, to })  // nunca mutar el state directamente
setGame(game)            // React no detecta el cambio
```

---

## Análisis post-partida (comparar jugadas vs Stockfish)

```js
// Reconstruir la partida movimiento a movimiento
const game = new Chess()
const history = originalGame.history({ verbose: true })

for (const move of history) {
  const fenBeforeMove = game.fen()
  
  // Pedir a Stockfish el mejor movimiento en esta posición
  const { move: bestMove } = await getBestMove({ fen: fenBeforeMove, depth: 14 })
  
  // Comparar
  const playerMove = move.lan          // e.g. "e2e4"
  const engineMove = bestMove          // e.g. "d2d4"
  const classification = classifyMove(playerMove, engineMove, evalBefore, evalAfter)
  
  game.move(move)
}

function classifyMove(playerMove, engineMove, evalBefore, evalAfter) {
  const delta = Math.abs(evalBefore - evalAfter)
  if (playerMove === engineMove) return 'best'         // !! mejor
  if (delta < 20)  return 'excellent'                  // ! excelente
  if (delta < 50)  return 'good'                       // bueno
  if (delta < 100) return 'inaccuracy'                 // ?! imprecisión
  if (delta < 250) return 'mistake'                    // ? error
  return 'blunder'                                     // ?? error grave
}
```

---

## Cargar posiciones de puzzle (FEN)

```js
// Los puzzles se guardan como FEN + solución
const puzzle = {
  fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
  solution: ['f3g5', 'd8f6', 'g5f7'],  // movimientos UCI de la solución
  theme: 'fork',
  rating: 1500
}

const game = new Chess(puzzle.fen)
```
