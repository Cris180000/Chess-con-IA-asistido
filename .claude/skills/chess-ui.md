# Skill: react-chessboard — Tablero UI y Patrones Visuales

## Cuándo usar esta skill
Antes de cambios visuales en el tablero: flechas, highlights de casillas,
piezas personalizadas, animaciones, temas, drag&drop, tablero giratorio.

---

## Instalación

```bash
npm install react-chessboard@^4.6.0
```

---

## Props más importantes

```jsx
<Chessboard
  // ── Posición ──
  position={fen}                         // FEN string (fuente de verdad)
  
  // ── Interacción ──
  onPieceDrop={onDrop}                   // (from, to, piece) => boolean
  onPieceClick={onPieceClick}            // (piece, square) => void
  onSquareClick={onSquareClick}          // (square) => void
  onSquareRightClick={onRightClick}      // (square) => void  ← para dibujar flechas manualmente
  onPromotionPieceSelect={onPromo}       // (piece) => void
  
  // ── Visual ──
  boardOrientation={'white' | 'black'}   // flip del tablero
  boardWidth={480}                       // px, por defecto 480
  animationDuration={150}                // ms de animación de piezas
  areArrowsAllowed={true}                // flechas con clic derecho del usuario
  
  // ── Flechas programáticas ──
  customArrows={arrows}                  // ver formato abajo
  customArrowColor={'rgba(0,128,0,0.7)'} // color por defecto de flechas del usuario
  
  // ── Highlights de casillas ──
  customSquareStyles={squareStyles}      // ver formato abajo
  
  // ── Piezas ──
  customPieces={customPieces}            // piezas SVG propias (opcional)
  
  // ── Colores del tablero ──
  customDarkSquareStyle={{ backgroundColor: '#b58863' }}
  customLightSquareStyle={{ backgroundColor: '#f0d9b5' }}
  
  // ── Otros ──
  showBoardNotation={true}               // letras y números en el borde
  snapToCursor={true}                    // pieza sigue al cursor al arrastrar
/>
```

---

## Flechas (customArrows)

```js
// Formato: array de [from, to, color?]
const arrows = [
  ['e2', 'e4', 'rgba(58,200,0,0.75)'],   // sugerencia verde
  ['d1', 'h5', 'rgba(255,165,0,0.7)'],   // amenaza naranja
  ['e8', 'g8'],                           // sin color → usa customArrowColor
]

// Flecha simple para sugerencia de Stockfish:
setSuggestion({ from: 'e2', to: 'e4' })
setArrows([[suggestion.from, suggestion.to, 'rgba(58,200,0,0.75)']])

// Múltiples líneas (top 3 de Stockfish):
const arrows = topMoves.map((move, i) => [
  move.from, move.to,
  i === 0 ? 'rgba(58,200,0,0.8)' :      // mejor → verde
  i === 1 ? 'rgba(255,165,0,0.6)' :     // 2ª → naranja
            'rgba(100,100,255,0.5)'       // 3ª → azul
])
```

---

## Highlights de casillas (customSquareStyles)

```js
// Formato: objeto { casilla: { estilos CSS } }
const squareStyles = {
  e4: { backgroundColor: 'rgba(58,200,0,0.4)' },  // destino sugerido
  e2: { backgroundColor: 'rgba(58,200,0,0.2)' },  // origen sugerido
  e1: { backgroundColor: 'rgba(220,50,50,0.4)' },  // rey en jaque
}

// Generar highlights de movimientos legales al seleccionar pieza:
function highlightMoves(square) {
  const moves = game.moves({ square, verbose: true })
  const styles = { [square]: { backgroundColor: 'rgba(201,162,39,0.4)' } }
  moves.forEach(move => {
    styles[move.to] = {
      background: game.get(move.to)
        ? 'radial-gradient(circle, rgba(0,0,0,0.3) 85%, transparent 85%)'  // captura
        : 'radial-gradient(circle, rgba(0,0,0,0.2) 30%, transparent 30%)'  // movimiento
    }
  })
  return styles
}
```

---

## onPieceDrop — patrón correcto

```js
function onDrop(sourceSquare, targetSquare, piece) {
  // 1. Crear copia del juego (NUNCA mutar directamente)
  const gameCopy = new Chess(game.fen())
  
  // 2. Intentar el movimiento
  let move
  try {
    move = gameCopy.move({
      from: sourceSquare,
      to: targetSquare,
      promotion: 'q'  // auto-promover a reina (o mostrar modal de selección)
    })
  } catch {
    return false  // movimiento ilegal → pieza vuelve al origen
  }
  
  if (!move) return false
  
  // 3. Actualizar estado
  setGame(gameCopy)
  setFen(gameCopy.fen())
  
  // 4. Retornar true para confirmar el movimiento visualmente
  return true
}
```

---

## Modal de promoción personalizado

```jsx
// react-chessboard tiene un modal de promoción integrado
<Chessboard
  position={fen}
  onPieceDrop={onDrop}
  promotionToSquare={promotionSquare}           // casilla donde se promociona
  showPromotionDialog={showPromotionDialog}      // boolean
  onPromotionPieceSelect={(piece, from, to) => {
    // piece es "wQ", "wR", "wB", "wN" etc.
    const promo = piece[1].toLowerCase()         // "q", "r", "b", "n"
    doMove(from, to, promo)
    setShowPromotionDialog(false)
  }}
/>
```

---

## Piezas personalizadas (SVG)

```jsx
const customPieces = {
  wK: ({ squareWidth }) => (
    <svg viewBox="0 0 45 45" width={squareWidth} height={squareWidth}>
      {/* SVG de la pieza */}
    </svg>
  ),
  // ... resto de piezas
}

<Chessboard customPieces={customPieces} ... />
```

Para piezas de nivel Chess.com, usar el set "Cburnett" (open source, SVG):
https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces

---

## Tablero responsivo

```jsx
// Calcular el ancho según el contenedor
const [boardWidth, setBoardWidth] = useState(480)
const containerRef = useRef(null)

useEffect(() => {
  const observer = new ResizeObserver(entries => {
    for (const entry of entries) {
      const w = Math.min(entry.contentRect.width, 560)
      setBoardWidth(Math.max(w, 280))  // mínimo 280px
    }
  })
  if (containerRef.current) observer.observe(containerRef.current)
  return () => observer.disconnect()
}, [])

return (
  <div ref={containerRef} style={{ width: '100%', maxWidth: '560px' }}>
    <Chessboard boardWidth={boardWidth} ... />
  </div>
)
```

---

## Análisis post-partida — resaltar errores

```js
// Tras clasificar cada movimiento, resaltar en el tablero
const moveColors = {
  best:       'rgba(58,200,0,0.5)',    // verde
  excellent:  'rgba(100,180,50,0.4)',  // verde claro
  good:       'rgba(150,200,100,0.3)', // verde pálido
  inaccuracy: 'rgba(255,200,0,0.4)',   // amarillo
  mistake:    'rgba(255,130,0,0.5)',   // naranja
  blunder:    'rgba(220,50,50,0.6)',   // rojo
}

// Resaltar casilla del movimiento con color según clasificación
const styles = {
  [move.from]: { backgroundColor: moveColors[classification] },
  [move.to]:   { backgroundColor: moveColors[classification] },
}
```
