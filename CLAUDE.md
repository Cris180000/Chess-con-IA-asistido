# CLAUDE.md — Magnus Mode Chess AI Coach

> Este archivo es la memoria permanente del proyecto para Claude Code.
> Léelo completo antes de tocar cualquier archivo.

---

## 🎯 Qué es este proyecto

**Magnus Mode** es una aplicación web de ajedrez con coaching de IA a nivel grandmaster.
El objetivo: que cualquier jugador, sin importar su bando (blancas o negras), reciba
sugerencias del mejor movimiento posible con explicación en español, como si Magnus Carlsen
estuviera mirando por encima del hombro.

**Creador:** Cris — desarrollador web y fundador de Romero Web Solutions (Granada, España).
**Contexto:** proyecto propio / demo de agencia de IA.

---

## 🏗️ Stack técnico

| Capa | Tecnología | Versión | Notas críticas |
|------|-----------|---------|----------------|
| Framework | React | 18 | hooks only, no class components |
| Bundler | Vite | 5 | OBLIGATORIO para cabeceras COOP/COEP |
| Tablero UI | react-chessboard | 4.x | drag&drop, flechas, highlights integrados |
| Reglas ajedrez | chess.js | 1.x | FEN, PGN, movimientos legales |
| Motor análisis | stockfish (npm) | 16 | WASM NNUE, Web Worker, multi-thread |
| Coaching IA | Claude Sonnet API | claude-sonnet-4-20250514 | explicaciones en español |
| Estilos | CSS puro | — | sin frameworks CSS, variables CSS propias |

---

## 📁 Estructura de archivos

```
chess-magnus/
├── CLAUDE.md                          ← ESTE ARCHIVO (no borrar nunca)
├── README.md                          ← Documentación para humanos
├── index.html                         ← Entry point, nada especial
├── vite.config.js                     ← CRÍTICO: cabeceras COOP/COEP aquí
├── package.json
├── .env                               ← VITE_ANTHROPIC_KEY=sk-ant-... (no en git)
├── .gitignore
├── .claude/
│   └── skills/
│       ├── stockfish-wasm.md          ← Skill: integración Stockfish
│       ├── chess-ui.md                ← Skill: react-chessboard patterns
│       ├── claude-api-browser.md      ← Skill: llamar API Anthropic desde browser
│       └── chess-rules.md             ← Skill: chess.js patrones de uso
└── src/
    ├── main.jsx                       ← Bootstrap React, no tocar
    ├── App.jsx                        ← Componente raíz, lógica principal
    ├── engine/
    │   ├── useStockfish.js            ← Hook Stockfish Worker
    │   └── useClaudeAnalysis.js       ← Hook explicaciones Claude
    ├── components/                    ← (vacío, listo para dividir App.jsx)
    ├── hooks/                         ← (vacío, para hooks adicionales)
    └── styles/
        └── app.css                    ← Todos los estilos, tema oscuro dorado
```

---

## ⚠️ Reglas de oro — leer antes de escribir código

### 1. NUNCA romper los headers COOP/COEP
El archivo `vite.config.js` configura estas cabeceras HTTP:
```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```
**Sin ellas, SharedArrayBuffer no funciona → Stockfish multi-thread falla → el motor
va a mitad de potencia o no arranca.** No eliminar, no mover esta lógica.

### 2. Stockfish SIEMPRE en Web Worker
Stockfish bloquea el hilo principal si se ejecuta de forma síncrona.
Toda comunicación con Stockfish es mediante `worker.postMessage()` y `worker.onmessage`.
Ver skill `stockfish-wasm.md` para el protocolo UCI completo.

### 3. chess.js es la fuente de verdad de las reglas
Nunca reimplementar validación de movimientos. Usar siempre:
```js
const game = new Chess(fen)
const move = game.move({ from, to, promotion: 'q' })
if (!move) return false  // movimiento ilegal
```

### 4. La API de Anthropic necesita cabecera especial en browser
Para llamar desde el navegador (sin backend):
```js
headers: {
  'Content-Type': 'application/json',
  'anthropic-api-key': import.meta.env.VITE_ANTHROPIC_KEY,
  'anthropic-version': '2023-06-01',
  'anthropic-dangerous-direct-browser-access': 'true'
}
```
Sin `anthropic-dangerous-direct-browser-access: true` → CORS bloqueado.

### 5. Estado del juego: un solo objeto Chess
El estado de la partida vive en un objeto `Chess` de chess.js.
Para actualizar: crear copia → hacer movimiento → setState.
```js
const gameCopy = new Chess(game.fen())
gameCopy.move({ from, to, promotion: 'q' })
setGame(gameCopy)
setFen(gameCopy.fen())
```
Nunca mutar el estado directamente.

---

## 🎮 Funcionalidades actuales (v1.0)

- [x] Tablero interactivo con drag&drop (react-chessboard)
- [x] Reglas completas: enroque, en passant, promoción, jaque mate, tablas
- [x] Motor Stockfish 16 NNUE como Web Worker
- [x] Análisis para blancas, negras o ambos bandos
- [x] Profundidad ajustable: 10 / 14 / 18 / 22 (Principiante → Magnus)
- [x] Flechas verdes en el tablero indicando la jugada sugerida
- [x] Explicación en español vía Claude API (estilo Magnus Carlsen)
- [x] Barra de evaluación lateral (centipawns)
- [x] Historial de movimientos en PGN
- [x] Botón "Ejecutar jugada" para que la IA juegue el turno
- [x] Flip del tablero
- [x] Tema oscuro dorado

---

## 🚧 Roadmap — funcionalidades pendientes

### Alta prioridad
- [ ] **Análisis post-partida**: comparar cada jugada del usuario vs Stockfish,
      clasificar como excelente / buena / imprecisión / error / error grave (como Chess.com)
- [ ] **Modo puzzle**: cargar posiciones tácticas FEN con solución esperada,
      pedir al usuario que encuentre el movimiento ganador
- [ ] **Evaluación en tiempo real**: mostrar la eval bar actualizándose con cada movimiento
      (actualmente solo se actualiza al pedir sugerencia)

### Media prioridad
- [ ] **Importar PGN**: pegar una partida y revisarla con el motor
- [ ] **Persistencia**: guardar partidas en localStorage (o Supabase si se integra backend)
- [ ] **Modo tiempo**: reloj por jugador (control de tiempo clásico / blitz / bullet)
- [ ] **Apertura**: detectar la apertura jugada y mostrar el nombre (ECO code)
- [ ] **Múltiples líneas**: mostrar top 3 mejores movimientos, no solo el primero

### Baja prioridad
- [ ] **Modo torneo**: partidas con tiempo, registro de resultados
- [ ] **Jugar contra IA**: que Stockfish juegue el bando contrario automáticamente
- [ ] **Sonidos**: sonido de movimiento, captura, jaque
- [ ] **Temas de tablero**: clásico, madera, neon, etc.

---

## 🐛 Problemas conocidos y sus soluciones

### Problema: Stockfish no arranca / "not ready"
**Causa:** Las cabeceras COOP/COEP no llegan al cliente, SharedArrayBuffer no disponible.
**Solución:** Verificar `vite.config.js`. En producción, configurar las cabeceras en
el servidor (ver README.md sección despliegue).

### Problema: CORS en llamadas a Claude API
**Causa:** Falta la cabecera `anthropic-dangerous-direct-browser-access: true`.
**Solución:** Añadirla al fetch en `useClaudeAnalysis.js`.

### Problema: Movimiento ilegal al ejecutar sugerencia
**Causa:** chess.js y Stockfish pueden desincronizarse si el FEN no está actualizado.
**Solución:** Siempre pasar `game.fen()` actualizado a Stockfish, no un FEN cacheado.

### Problema: Stockfish sigue calculando tras resetear partida
**Causa:** El Worker no recibe `stop` antes de `ucinewgame`.
**Solución:** Siempre llamar `stop()` del hook antes de `resetGame()`.

---

## 🔑 Variables de entorno

```env
# .env (NUNCA subir a git)
VITE_ANTHROPIC_KEY=sk-ant-api03-...
```

Acceder en código: `import.meta.env.VITE_ANTHROPIC_KEY`

---

## 📐 Convenciones de código

- **Componentes**: PascalCase, un componente por archivo
- **Hooks**: camelCase con prefijo `use`, en `/src/engine/` o `/src/hooks/`
- **CSS**: clases kebab-case, sin frameworks (no Tailwind, no styled-components)
- **Estado**: `useState` + `useCallback` + `useRef` para el Worker
- **Async**: siempre `async/await`, nunca `.then()` encadenado
- **Errores**: siempre `try/catch` en llamadas al Worker y a la API
- **FEN**: usar `game.fen()` como fuente, nunca reconstruir manualmente

---

## 🚀 Comandos

```bash
npm install          # instalar dependencias
npm run dev          # desarrollo en localhost:5173
npm run build        # build de producción en /dist
npm run preview      # preview del build de producción
```

---

## 📚 Skills disponibles

Lee los archivos en `.claude/skills/` antes de implementar cada área:

| Skill | Cuándo leerla |
|-------|--------------|
| `stockfish-wasm.md` | Cualquier cambio en el motor, profundidad, UCI |
| `chess-ui.md` | Cambios en el tablero, flechas, piezas, animaciones |
| `claude-api-browser.md` | Cambios en explicaciones, prompts, modelos |
| `chess-rules.md` | Lógica de movimientos, FEN, PGN, historial |
