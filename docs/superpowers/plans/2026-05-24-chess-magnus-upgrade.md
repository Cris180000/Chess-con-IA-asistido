# Magnus Mode — Complete Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix 3 critical bugs and add 7 new features (undo, eval bar real-time, Top 3 lines, post-game analysis, Lichess puzzles, PGN import) while refactoring App.jsx into a multi-tab architecture.

**Architecture:** App.jsx becomes a tab orchestrator owning `playGame`, `fen`, `fenHistory`, `moveList`, and the two engine hooks (useStockfish, useClaudeAnalysis). Four mode components (PlayMode, AnalysisMode, PuzzleMode, PGNMode) receive what they need via props. The Stockfish Worker runs once globally and is shared via the `sf` prop object.

**Tech Stack:** React 18, Vite 5, chess.js 1.x, react-chessboard 4.x, stockfish 16 (WASM Web Worker), Claude Sonnet API (browser fetch), Lichess Puzzle API (no auth), vitest

---

## File Map

| Action | Path | Responsibility |
|--------|------|----------------|
| Modify | `src/engine/useClaudeAnalysis.js` | Add missing Anthropic auth headers |
| Modify | `src/engine/useStockfish.js` | Expose `evalScore` + `lines` (MultiPV 3), resolve with eval |
| Modify | `src/App.jsx` | Tab orchestrator: owns playGame, fenHistory, moveList |
| Modify | `src/styles/app.css` | Add styles for tabs, new panels, analysis view |
| Modify | `package.json` | Add test script |
| Modify | `vite.config.js` | Add vitest test config |
| Modify | `.gitignore` | Add `.superpowers/` |
| Create | `src/components/TabBar.jsx` | Tab navigation (Jugar / Análisis / Puzzles / PGN) |
| Create | `src/components/PlayMode.jsx` | Current game logic + undo + eval bar + Top 3 panel |
| Create | `src/components/AnalysisMode.jsx` | Post-game Stockfish classification + navigation |
| Create | `src/components/PuzzleMode.jsx` | Lichess puzzle board + validation |
| Create | `src/components/PGNMode.jsx` | PGN textarea + board navigator |
| Create | `src/engine/useLichessPuzzles.js` | Fetch + state + move validation for Lichess puzzles |

---

## Task 1: Fix Bug 1 — Claude API missing headers

**Files:**
- Modify: `src/engine/useClaudeAnalysis.js:37-45`

The current fetch has no authentication. Without these three headers the browser returns CORS error or 401.

- [ ] **Step 1: Apply the header fix**

Replace the existing `fetch` call headers in `src/engine/useClaudeAnalysis.js`:

```js
// Replace this block (around line 37):
const res = await fetch('https://api.anthropic.com/v1/messages', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 200,
    messages: [{ role: 'user', content: prompt }]
  })
})

// With this:
const res = await fetch('https://api.anthropic.com/v1/messages', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'anthropic-api-key': import.meta.env.VITE_ANTHROPIC_KEY,
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true'
  },
  body: JSON.stringify({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 200,
    messages: [{ role: 'user', content: prompt }]
  })
})
```

- [ ] **Step 2: Verify `.env` has the key**

Check that `c:/Users/crist/OneDrive/Documentos/workspace/proyectos-personales/chess-magnus/chess-magnus/.env` contains:
```
VITE_ANTHROPIC_KEY=sk-ant-...
```
If missing, add it. Vite exposes `VITE_*` variables via `import.meta.env`.

- [ ] **Step 3: Commit**

```bash
git add src/engine/useClaudeAnalysis.js
git commit -m "fix: add missing Anthropic auth headers to browser fetch"
```

---

## Task 2: Fix Bug 2 — useStockfish: expose evalScore + MultiPV lines

**Files:**
- Modify: `src/engine/useStockfish.js`

Currently `evalScore` is never exposed and MultiPV is not configured. After this task the hook returns `{ ready, status, evalScore, lines, getBestMove, stop }` where `lines` is an array of up to 3 candidate moves and `getBestMove` resolves with `{ move, ponder, evalScore, lines }`.

- [ ] **Step 1: Rewrite `src/engine/useStockfish.js` completely**

```js
// src/engine/useStockfish.js
import { useEffect, useRef, useCallback, useState } from 'react'

const SF_PATH = '/node_modules/stockfish/src/stockfish-nnue-16.js'

export function useStockfish() {
  const workerRef      = useRef(null)
  const resolverRef    = useRef(null)
  const pendingLines   = useRef({})        // { rank: { rank, move, score } }
  const [ready, setReady]       = useState(false)
  const [status, setStatus]     = useState('Iniciando Stockfish...')
  const [evalScore, setEvalScore] = useState(0)
  const [lines, setLines]       = useState([])  // [{ rank, move, score }]

  useEffect(() => {
    let worker
    try {
      worker = new Worker(SF_PATH)

      worker.onmessage = ({ data }) => {
        if (data === 'uciok') {
          worker.postMessage('setoption name Hash value 256')
          worker.postMessage('setoption name Threads value 4')
          worker.postMessage('setoption name MultiPV value 3')
          worker.postMessage('isready')
          return
        }
        if (data === 'readyok') {
          setReady(true)
          setStatus('✅ Stockfish 16 NNUE listo')
          return
        }
        if (data.startsWith('bestmove') && resolverRef.current) {
          const move   = data.split(' ')[1]
          const ponder = data.split(' ')[3]
          const finalLines = Object.values(pendingLines.current)
            .sort((a, b) => a.rank - b.rank)
          const finalEval = finalLines[0]?.score ?? 0
          resolverRef.current({ move, ponder, evalScore: finalEval, lines: finalLines })
          resolverRef.current = null
          return
        }
        if (data.startsWith('info') && data.includes('depth')) {
          const multipvMatch = data.match(/multipv (\d+)/)
          const depthMatch   = data.match(/depth (\d+)/)
          const scoreMatch   = data.match(/score cp (-?\d+)/)
          const mateMatch    = data.match(/score mate (-?\d+)/)
          const pvMatch      = data.match(/ pv (\S+)/)

          if (!depthMatch) return

          const score = scoreMatch
            ? +scoreMatch[1]
            : mateMatch
            ? (+mateMatch[1] > 0 ? 9999 : -9999)
            : null

          if (multipvMatch && pvMatch && score !== null) {
            const rank = +multipvMatch[1]
            pendingLines.current = {
              ...pendingLines.current,
              [rank]: { rank, move: pvMatch[1], score }
            }
            const sorted = Object.values(pendingLines.current).sort((a, b) => a.rank - b.rank)
            setLines(sorted)
            if (rank === 1) {
              setEvalScore(score)
              setStatus(`depth ${depthMatch[1]} · ${mateMatch
                ? `mate en ${Math.abs(+mateMatch[1])}`
                : `eval ${score > 0 ? '+' : ''}${(score / 100).toFixed(2)}`}`)
            }
          } else if (!multipvMatch && score !== null) {
            setEvalScore(score)
          }
        }
      }

      worker.onerror = (err) => {
        console.error('Stockfish worker error:', err)
        setStatus('⚠️ Error cargando Stockfish')
        setReady(false)
      }

      worker.postMessage('uci')
      workerRef.current = worker
    } catch (e) {
      setStatus('⚠️ Stockfish no disponible: ' + e.message)
    }

    return () => worker?.terminate()
  }, [])

  const getBestMove = useCallback(({ fen, depth = 18, movetime = null }) => {
    return new Promise((resolve, reject) => {
      if (!workerRef.current || !ready) {
        reject(new Error('Stockfish no está listo'))
        return
      }
      pendingLines.current = {}
      setLines([])
      resolverRef.current = resolve
      workerRef.current.postMessage('position fen ' + fen)
      workerRef.current.postMessage(
        movetime ? `go movetime ${movetime}` : `go depth ${depth}`
      )
    })
  }, [ready])

  const stop = useCallback(() => {
    workerRef.current?.postMessage('stop')
  }, [])

  return { ready, status, evalScore, lines, getBestMove, stop }
}
```

- [ ] **Step 2: Verify the app still starts**

```bash
npm run dev
```

Open http://localhost:5173. Stockfish should show "✅ Stockfish 16 NNUE listo" in the engine panel. No red errors in the browser console. The existing app behaviour is unchanged (bugs 1 and 3 still present, but Stockfish works).

- [ ] **Step 3: Commit**

```bash
git add src/engine/useStockfish.js
git commit -m "feat: expose evalScore and MultiPV lines from useStockfish"
```

---

## Task 3: Setup vitest + test for classifyMove

**Files:**
- Modify: `package.json`
- Modify: `vite.config.js`

`classifyMove` will be a pure function exported from `AnalysisMode.jsx` (Task 9). We write the test first so the function has a spec before we implement it.

- [ ] **Step 1: Install vitest**

```bash
npm install -D vitest
```

- [ ] **Step 2: Add test script to `package.json`**

Add `"test": "vitest"` to the `"scripts"` block:

```json
{
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview",
    "test": "vitest"
  }
}
```

- [ ] **Step 3: Add test config to `vite.config.js`**

Add the `test` block at the top level of `defineConfig`:

```js
export default defineConfig({
  plugins: [ /* existing plugins unchanged */ ],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  optimizeDeps: { exclude: ['stockfish'] },
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp'
    }
  },
  test: {
    environment: 'node'
  }
})
```

- [ ] **Step 4: Write the failing test**

Create `src/components/AnalysisMode.test.js`:

```js
import { describe, it, expect } from 'vitest'
import { classifyMove } from './AnalysisMode'

describe('classifyMove', () => {
  it('returns excellent for cp loss 0-9', () => {
    expect(classifyMove(0)).toBe('excellent')
    expect(classifyMove(9)).toBe('excellent')
  })
  it('returns good for cp loss 10-24', () => {
    expect(classifyMove(10)).toBe('good')
    expect(classifyMove(24)).toBe('good')
  })
  it('returns inaccuracy for cp loss 25-49', () => {
    expect(classifyMove(25)).toBe('inaccuracy')
    expect(classifyMove(49)).toBe('inaccuracy')
  })
  it('returns mistake for cp loss 50-149', () => {
    expect(classifyMove(50)).toBe('mistake')
    expect(classifyMove(149)).toBe('mistake')
  })
  it('returns blunder for cp loss 150+', () => {
    expect(classifyMove(150)).toBe('blunder')
    expect(classifyMove(500)).toBe('blunder')
  })
})
```

- [ ] **Step 5: Run — expect FAIL (module not found)**

```bash
npm test
```

Expected error: `Cannot find module './AnalysisMode'` — correct, we haven't written it yet.

- [ ] **Step 6: Commit**

```bash
git add package.json vite.config.js src/components/AnalysisMode.test.js
git commit -m "test: add vitest and classifyMove test spec"
```

---

## Task 4: TabBar component

**Files:**
- Create: `src/components/TabBar.jsx`
- Modify: `src/styles/app.css`

- [ ] **Step 1: Create `src/components/TabBar.jsx`**

```jsx
// src/components/TabBar.jsx
export default function TabBar({ active, onSwitch }) {
  const tabs = [
    { id: 'play',     label: '♟ Jugar' },
    { id: 'analysis', label: '📊 Análisis' },
    { id: 'puzzles',  label: '🧩 Puzzles' },
    { id: 'pgn',      label: '📂 PGN' }
  ]
  return (
    <nav className="tab-bar">
      {tabs.map(t => (
        <button
          key={t.id}
          className={`tab-btn ${active === t.id ? 'active' : ''}`}
          onClick={() => onSwitch(t.id)}
        >
          {t.label}
        </button>
      ))}
    </nav>
  )
}
```

- [ ] **Step 2: Add tab styles to `src/styles/app.css`**

Append to the end of `app.css`:

```css
/* ── Tab bar ── */
.tab-bar {
  display: flex;
  gap: 2px;
  background: #111;
  border-bottom: 2px solid #b8860b;
  padding: 0 16px;
}
.tab-btn {
  padding: 10px 20px;
  background: transparent;
  border: none;
  color: #888;
  font-size: 14px;
  cursor: pointer;
  border-bottom: 3px solid transparent;
  margin-bottom: -2px;
  transition: color 0.2s;
}
.tab-btn:hover { color: #ccc; }
.tab-btn.active {
  color: #f0d9b5;
  border-bottom-color: #b8860b;
  background: rgba(184,134,11,0.1);
}
```

- [ ] **Step 3: Commit**

```bash
git add src/components/TabBar.jsx src/styles/app.css
git commit -m "feat: add TabBar navigation component"
```

---

## Task 5: PlayMode component

**Files:**
- Create: `src/components/PlayMode.jsx`
- Modify: `src/styles/app.css`

This component contains all the current App.jsx game logic plus: undo (fenHistory stack), analyzingRef (Bug 3 fix), eval-only analysis when aiFor='none', and the Top 3 lines panel.

- [ ] **Step 1: Create `src/components/PlayMode.jsx`**

```jsx
// src/components/PlayMode.jsx
import { useState, useCallback, useEffect, useRef } from 'react'
import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'

const DEPTH_LABELS = { 10: 'Principiante', 14: 'Intermedio', 18: 'Avanzado', 22: 'Magnus' }

const LINE_COLORS = [
  'rgba(58,200,0,0.75)',
  'rgba(212,160,23,0.75)',
  'rgba(192,112,48,0.75)'
]

const CLASSIFY_LABELS = {
  excellent:  { icon: '⭐', label: 'Excelente', color: '#3ac800' },
  good:       { icon: '✓',  label: 'Buena',     color: '#6adf20' },
  inaccuracy: { icon: '⚠',  label: 'Imprecisión',color: '#d4a017' },
  mistake:    { icon: '✗',  label: 'Error',      color: '#e06030' },
  blunder:    { icon: '✗✗', label: 'Error grave', color: '#f04040' }
}

export default function PlayMode({
  playGame, setPlayGame,
  fen, setFen,
  fenHistory, setFenHistory,
  moveList, setMoveList,
  sf, claude
}) {
  const [aiFor, setAiFor]         = useState('both')
  const [depth, setDepth]         = useState(18)
  const [suggestion, setSuggestion] = useState(null)
  const [arrows, setArrows]       = useState([])
  const [flipped, setFlipped]     = useState(false)
  const analyzingRef              = useRef(false)

  const { ready: sfReady, status: sfStatus, evalScore, lines, getBestMove, stop } = sf
  const { explanation, loading: claudeLoading, explain } = claude

  // Trigger analysis when position or mode changes
  useEffect(() => {
    if (!sfReady || playGame.isGameOver()) return
    const turn = playGame.turn()
    const shouldSuggest = aiFor === 'both'
      || (aiFor === 'white' && turn === 'w')
      || (aiFor === 'black' && turn === 'b')

    if (shouldSuggest) {
      runAnalysis()
    } else {
      runEvalOnly()
    }
  }, [fen, aiFor, sfReady, depth])

  // Full analysis: best move + Claude explanation
  const runAnalysis = useCallback(async () => {
    if (!sfReady || analyzingRef.current) return
    analyzingRef.current = true
    setSuggestion(null)
    setArrows([])
    try {
      const result = await getBestMove({ fen: playGame.fen(), depth })
      const move = result?.move
      if (!move || move === '(none)') return
      const from = move.slice(0, 2)
      const to   = move.slice(2, 4)
      setSuggestion({ from, to, uci: move })
      setArrows([[from, to, LINE_COLORS[0]]])
      const piece = playGame.get(from)?.type || ''
      explain({ fen: playGame.fen(), from, to, piece, turn: playGame.turn(), pgn: playGame.pgn() })
    } catch (e) {
      console.error('Analysis error:', e)
    } finally {
      analyzingRef.current = false
    }
  }, [sfReady, playGame, depth, getBestMove, explain])

  // Eval-only: updates evalScore without showing suggestion
  const runEvalOnly = useCallback(async () => {
    if (!sfReady || analyzingRef.current) return
    analyzingRef.current = true
    try {
      await getBestMove({ fen: playGame.fen(), depth: 12 })
    } catch (_) {}
    finally { analyzingRef.current = false }
  }, [sfReady, playGame, getBestMove])

  function onDrop(sourceSquare, targetSquare) {
    const gameCopy = new Chess(playGame.fen())
    try {
      const move = gameCopy.move({ from: sourceSquare, to: targetSquare, promotion: 'q' })
      if (!move) return false
      setPlayGame(gameCopy)
      setFen(gameCopy.fen())
      setFenHistory(prev => [...prev, gameCopy.fen()])
      setMoveList(prev => [...prev, { san: move.san, color: move.color, num: gameCopy.moveNumber() }])
      setSuggestion(null)
      setArrows([])
      return true
    } catch { return false }
  }

  function playBestMove() {
    if (!lines[0]) return
    const uci = lines[0].move
    const gameCopy = new Chess(playGame.fen())
    try {
      const move = gameCopy.move({ from: uci.slice(0,2), to: uci.slice(2,4), promotion: uci[4] || 'q' })
      if (!move) return
      setPlayGame(gameCopy)
      setFen(gameCopy.fen())
      setFenHistory(prev => [...prev, gameCopy.fen()])
      setMoveList(prev => [...prev, { san: move.san, color: move.color, num: gameCopy.moveNumber() }])
      setSuggestion(null)
      setArrows([])
    } catch (_) {}
  }

  function undoMove() {
    if (fenHistory.length <= 1) return
    const newHistory = fenHistory.slice(0, -1)
    const prevFen = newHistory[newHistory.length - 1]
    setPlayGame(new Chess(prevFen))
    setFen(prevFen)
    setFenHistory(newHistory)
    setMoveList(prev => prev.slice(0, -1))
    setSuggestion(null)
    setArrows([])
  }

  function resetGame() {
    stop()
    const newGame = new Chess()
    setPlayGame(newGame)
    setFen(newGame.fen())
    setFenHistory([newGame.fen()])
    setMoveList([])
    setSuggestion(null)
    setArrows([])
  }

  const turn        = playGame.turn()
  const isOver      = playGame.isGameOver()
  const isCheck     = playGame.inCheck()
  const isCheckmate = playGame.isCheckmate()
  const isStalemate = playGame.isStalemate()

  let statusText = `Turno: ${turn === 'w' ? '♔ Blancas' : '♚ Negras'}`
  if (isCheckmate)        statusText = turn === 'w' ? '¡Jaque mate! Ganan ♛ Negras' : '¡Jaque mate! Ganan ♔ Blancas'
  else if (isStalemate)   statusText = '¡Tablas por ahogado!'
  else if (playGame.isDraw()) statusText = '¡Tablas!'
  else if (isCheck)       statusText = `⚠️ ¡Jaque! · ${turn === 'w' ? '♔ Blancas' : '♚ Negras'}`

  const evalClamped = Math.max(-800, Math.min(800, evalScore))
  const evalPct     = 50 - (evalClamped / 800) * 50

  // Show arrows: suggestion arrow OR top-3 line arrows when idle
  const boardArrows = suggestion
    ? arrows
    : lines.slice(0, 3).map((l, i) => [l.move.slice(0,2), l.move.slice(2,4), LINE_COLORS[i]])

  return (
    <div className="play-mode">
      <div className="layout">
        {/* ── Board section ── */}
        <div className="board-section">
          <div className={`statusbar ${isOver ? 'over' : isCheck ? 'check' : ''}`}>
            <span>{statusText}</span>
            <div className="bar-actions">
              <button onClick={() => setFlipped(f => !f)}>↕ Girar</button>
              <button onClick={undoMove} disabled={fenHistory.length <= 1}>↩ Deshacer</button>
              <button onClick={resetGame}>↺ Nueva</button>
            </div>
          </div>

          <div className="board-with-eval">
            <div className="eval-bar">
              <div className="eval-white" style={{ height: `${evalPct}%` }} />
              <div className="eval-black" style={{ height: `${100 - evalPct}%` }} />
            </div>
            <Chessboard
              position={fen}
              onPieceDrop={onDrop}
              boardOrientation={flipped ? 'black' : 'white'}
              customArrows={boardArrows}
              customBoardStyle={{ borderRadius: '6px', boxShadow: '0 4px 24px rgba(0,0,0,0.5)' }}
              customDarkSquareStyle={{ backgroundColor: '#b58863' }}
              customLightSquareStyle={{ backgroundColor: '#f0d9b5' }}
              animationDuration={150}
              boardWidth={480}
            />
          </div>
        </div>

        {/* ── Sidebar ── */}
        <aside className="sidebar">
          {/* Engine status */}
          <div className="panel">
            <div className="panel-title">Motor Stockfish</div>
            <div className={`engine-status ${sfReady ? 'ready' : 'loading'}`}>{sfStatus}</div>
          </div>

          {/* AI mode */}
          <div className="panel">
            <div className="panel-title">Asistencia IA</div>
            <div className="mode-grid">
              {[['both','♟ Ambos'],['white','♔ Blancas'],['black','♚ Negras'],['none','✕ Off']].map(([v,l]) => (
                <button key={v} className={`mode-btn ${aiFor === v ? 'active' : ''}`} onClick={() => setAiFor(v)}>{l}</button>
              ))}
            </div>
            <div className="depth-row">
              <label>Nivel:</label>
              <input type="range" min="10" max="22" step="4" value={depth}
                onChange={e => setDepth(+e.target.value)} />
              <span className="depth-label">{DEPTH_LABELS[depth] || depth}</span>
            </div>
          </div>

          {/* Analysis / Top 3 lines */}
          <div className="panel analysis-panel">
            <div className="panel-title" style={{ display:'flex', justifyContent:'space-between' }}>
              <span>Análisis</span>
              {analyzingRef.current && <span className="analyzing-dot">● calculando</span>}
            </div>

            {lines.length > 0 ? (
              <>
                <div className="lines-list">
                  {lines.slice(0, 3).map((line, i) => (
                    <div key={line.rank} className="line-row" style={{ borderLeftColor: LINE_COLORS[i] }}>
                      <span className="line-rank" style={{ color: LINE_COLORS[i] }}>{line.rank}.</span>
                      <span className="line-move">{line.move.slice(0,2)} → {line.move.slice(2,4)}</span>
                      <span className="line-eval" style={{ color: LINE_COLORS[i] }}>
                        {line.score >= 9000 ? '#' : line.score <= -9000 ? '-#' : `${line.score > 0 ? '+' : ''}${(line.score/100).toFixed(2)}`}
                      </span>
                    </div>
                  ))}
                </div>
                {claudeLoading
                  ? <div className="analysis-text loading">Analizando con IA...</div>
                  : explanation && <div className="analysis-text">{explanation}</div>
                }
                {lines[0] && !isOver && (
                  <button className="exec-btn" onClick={playBestMove}>▶ Ejecutar jugada</button>
                )}
              </>
            ) : (
              <div className="analysis-empty">
                {aiFor === 'none' ? 'Motor desactivado' : isOver ? 'Partida terminada' : 'Esperando turno...'}
              </div>
            )}

            <button className="reanalyze-btn" onClick={runAnalysis} disabled={analyzingRef.current || !sfReady || isOver}>
              🔄 Re-analizar
            </button>
          </div>

          {/* Move history */}
          <div className="panel">
            <div className="panel-title">Partida</div>
            <div className="move-list">
              {moveList.length === 0
                ? <span className="empty-moves">Sin movimientos</span>
                : Array.from({ length: Math.ceil(moveList.length / 2) }, (_, i) => (
                    <div key={i} className="move-pair">
                      <span className="move-num">{i+1}.</span>
                      <span className="move-white">{moveList[i*2]?.san}</span>
                      <span className="move-black">{moveList[i*2+1]?.san || ''}</span>
                    </div>
                  ))
              }
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Add PlayMode styles to `src/styles/app.css`**

Append to `app.css`:

```css
/* ── Top-3 lines panel ── */
.lines-list { display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; }
.line-row {
  display: flex; align-items: center; gap: 8px;
  padding: 6px 8px; background: rgba(255,255,255,0.04);
  border-radius: 4px; border-left: 3px solid transparent;
}
.line-rank { font-weight: bold; min-width: 16px; }
.line-move { flex: 1; font-family: monospace; color: #eee; }
.line-eval { font-family: monospace; font-size: 13px; }

/* ── Undo button disabled state ── */
.bar-actions button:disabled { opacity: 0.35; cursor: not-allowed; }
```

- [ ] **Step 3: Commit**

```bash
git add src/components/PlayMode.jsx src/styles/app.css
git commit -m "feat: add PlayMode with undo, eval-only analysis, top-3 lines"
```

---

## Task 6: Refactor App.jsx — tab orchestrator

**Files:**
- Modify: `src/App.jsx`

App.jsx shrinks to ~50 lines. It owns shared state and renders the active tab's component.

- [ ] **Step 1: Replace `src/App.jsx` entirely**

```jsx
// src/App.jsx
import { useState } from 'react'
import { Chess } from 'chess.js'
import { useStockfish }      from './engine/useStockfish'
import { useClaudeAnalysis } from './engine/useClaudeAnalysis'
import TabBar        from './components/TabBar'
import PlayMode      from './components/PlayMode'
import AnalysisMode  from './components/AnalysisMode'
import PuzzleMode    from './components/PuzzleMode'
import PGNMode       from './components/PGNMode'
import './styles/app.css'

export default function App() {
  const [activeTab, setActiveTab] = useState('play')

  // Shared game state (owned here so AnalysisMode can read it)
  const [playGame, setPlayGame]       = useState(new Chess())
  const [fen, setFen]                 = useState(new Chess().fen())
  const [fenHistory, setFenHistory]   = useState([new Chess().fen()])
  const [moveList, setMoveList]       = useState([])

  const sf     = useStockfish()
  const claude = useClaudeAnalysis()

  function handleTabSwitch(tab) {
    sf.stop()  // abort any running analysis before switching
    setActiveTab(tab)
  }

  return (
    <div className="app">
      <header>
        <h1>♟ Magnus Mode</h1>
        <p className="subtitle">Stockfish 16 NNUE · Coaching IA · Nivel grandmaster</p>
      </header>

      <TabBar active={activeTab} onSwitch={handleTabSwitch} />

      {activeTab === 'play' && (
        <PlayMode
          playGame={playGame} setPlayGame={setPlayGame}
          fen={fen}           setFen={setFen}
          fenHistory={fenHistory} setFenHistory={setFenHistory}
          moveList={moveList} setMoveList={setMoveList}
          sf={sf} claude={claude}
        />
      )}
      {activeTab === 'analysis' && (
        <AnalysisMode game={playGame} sf={sf} moveList={moveList} />
      )}
      {activeTab === 'puzzles' && <PuzzleMode sf={sf} />}
      {activeTab === 'pgn'     && <PGNMode     sf={sf} />}
    </div>
  )
}
```

- [ ] **Step 2: Run the app and verify PlayMode works**

```bash
npm run dev
```

Open http://localhost:5173. You should see:
- The tab bar at the top (Jugar / Análisis / Puzzles / PGN)
- The board working with drag & drop
- The ↩ Deshacer button (disabled at start)
- The eval bar (now live — updates after each analysis)
- Top 3 lines showing in the analysis panel once Stockfish calculates
- Switching tabs doesn't crash
- Console: no errors

Make a few moves and verify:
- Undo reverts the last move correctly
- Lines panel shows 3 candidate moves with eval scores
- Eval bar moves after each move

- [ ] **Step 3: Commit**

```bash
git add src/App.jsx
git commit -m "refactor: App.jsx becomes tab orchestrator, extract PlayMode"
```

---

## Task 7: AnalysisMode — post-game Stockfish classification

**Files:**
- Create: `src/components/AnalysisMode.jsx`
- Modify: `src/styles/app.css`

Exports `classifyMove` (pure function, satisfies Task 3 test) and the default component.

- [ ] **Step 1: Create `src/components/AnalysisMode.jsx`**

```jsx
// src/components/AnalysisMode.jsx
import { useState, useCallback } from 'react'
import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'

// Pure function — exported for testing
export function classifyMove(cpLoss) {
  if (cpLoss < 10)  return 'excellent'
  if (cpLoss < 25)  return 'good'
  if (cpLoss < 50)  return 'inaccuracy'
  if (cpLoss < 150) return 'mistake'
  return 'blunder'
}

const CLASS_META = {
  excellent:  { icon: '⭐', label: 'Excelente',   color: '#3ac800' },
  good:       { icon: '✓',  label: 'Buena',        color: '#6adf20' },
  inaccuracy: { icon: '⚠',  label: 'Imprecisión',  color: '#d4a017' },
  mistake:    { icon: '✗',  label: 'Error',         color: '#e06030' },
  blunder:    { icon: '✗✗', label: 'Error grave',   color: '#f04040' }
}

export default function AnalysisMode({ game, sf, moveList }) {
  const [results, setResults]     = useState([])
  const [analyzing, setAnalyzing] = useState(false)
  const [progress, setProgress]   = useState(0)
  const [cursor, setCursor]       = useState(null) // index into results for board nav

  const { ready: sfReady, getBestMove } = sf

  const analyzeGame = useCallback(async () => {
    const history = game.history({ verbose: true })
    if (history.length === 0) return

    setAnalyzing(true)
    setResults([])
    setProgress(0)
    setCursor(null)

    const tempGame = new Chess()
    const analyzed = []

    // Eval from White's perspective: engine score is from side-to-move's perspective
    // After White moves → Black to move → negate. After Black moves → White to move → keep.
    function toWhitePerspective(score, fenAfterMove) {
      const g = new Chess(fenAfterMove)
      return g.turn() === 'w' ? score : -score
    }

    try {
      // Get eval for starting position
      const { evalScore: s0 } = await getBestMove({ fen: tempGame.fen(), depth: 16 })
      let prevEvalWhite = toWhitePerspective(s0, tempGame.fen())

      for (let i = 0; i < history.length; i++) {
        const move = history[i]
        const fenBefore = tempGame.fen()
        tempGame.move(move)
        const fenAfter = tempGame.fen()

        const { move: bestMove, evalScore: scoreAfter } = await getBestMove({ fen: fenAfter, depth: 16 })
        const evalAfterWhite = toWhitePerspective(scoreAfter, fenAfter)

        // cp loss from mover's perspective
        const moverWasWhite = move.color === 'w'
        const cpLoss = moverWasWhite
          ? Math.max(0, prevEvalWhite - evalAfterWhite)    // White wants eval to stay high
          : Math.max(0, evalAfterWhite - prevEvalWhite)    // Black wants eval to drop

        analyzed.push({
          move,
          fenBefore,
          fenAfter,
          bestMove,
          cpLoss,
          classification: classifyMove(cpLoss),
          evalBefore: prevEvalWhite,
          evalAfter: evalAfterWhite
        })

        prevEvalWhite = evalAfterWhite
        setProgress(Math.round((i + 1) / history.length * 100))
      }

      setResults(analyzed)
      setCursor(analyzed.length - 1)
    } catch (e) {
      console.error('Analysis failed:', e)
    } finally {
      setAnalyzing(false)
    }
  }, [game, getBestMove])

  const currentResult = cursor !== null ? results[cursor] : null
  const boardFen = currentResult?.fenAfter ?? game.fen()

  const bestArrow = currentResult?.bestMove
    ? [[currentResult.bestMove.slice(0,2), currentResult.bestMove.slice(2,4), 'rgba(58,200,0,0.75)']]
    : []

  const counts = results.reduce((acc, r) => {
    acc[r.classification] = (acc[r.classification] || 0) + 1
    return acc
  }, {})

  const whiteMoves = results.filter(r => r.move.color === 'w')
  const blackMoves = results.filter(r => r.move.color === 'b')
  const precision = moves => moves.length === 0 ? 100 :
    Math.round(100 - moves.reduce((s, r) => s + Math.min(r.cpLoss, 400), 0) / (moves.length * 4))

  return (
    <div className="analysis-mode">
      <div className="layout">
        <div className="board-section">
          {currentResult && (
            <div className={`statusbar ${CLASS_META[currentResult.classification] ? '' : ''}`}
              style={{ borderColor: CLASS_META[currentResult.classification]?.color }}>
              <span style={{ color: CLASS_META[currentResult.classification]?.color }}>
                {CLASS_META[currentResult.classification]?.icon} {CLASS_META[currentResult.classification]?.label}
                {' '}· {currentResult.move.color === 'w' ? '♔' : '♚'} {currentResult.move.san}
                {' '}· pérdida: {currentResult.cpLoss} cp
              </span>
              <div className="bar-actions">
                <button onClick={() => setCursor(c => Math.max(0, c - 1))} disabled={cursor <= 0}>◀</button>
                <span style={{ color: '#888', fontSize: 12 }}>{cursor + 1}/{results.length}</span>
                <button onClick={() => setCursor(c => Math.min(results.length - 1, c + 1))} disabled={cursor >= results.length - 1}>▶</button>
              </div>
            </div>
          )}
          <div className="board-with-eval">
            <div className="eval-bar">
              <div className="eval-white" style={{ height: `${currentResult
                ? Math.max(0, Math.min(100, 50 - (Math.max(-800, Math.min(800, currentResult.evalAfter)) / 800 * 50)))
                : 50}%` }} />
              <div className="eval-black" style={{ height: `${currentResult
                ? 100 - Math.max(0, Math.min(100, 50 - (Math.max(-800, Math.min(800, currentResult.evalAfter)) / 800 * 50)))
                : 50}%` }} />
            </div>
            <Chessboard
              position={boardFen}
              arePiecesDraggable={false}
              customArrows={bestArrow}
              customBoardStyle={{ borderRadius: '6px', boxShadow: '0 4px 24px rgba(0,0,0,0.5)' }}
              customDarkSquareStyle={{ backgroundColor: '#b58863' }}
              customLightSquareStyle={{ backgroundColor: '#f0d9b5' }}
              boardWidth={480}
            />
          </div>
        </div>

        <aside className="sidebar">
          <div className="panel">
            <div className="panel-title">Análisis post-partida</div>
            {moveList.length === 0 ? (
              <p style={{ color: '#888', fontSize: 13 }}>Juega una partida en el tab ♟ Jugar primero.</p>
            ) : analyzing ? (
              <div>
                <div style={{ color: '#b8860b', marginBottom: 8 }}>Analizando... {progress}%</div>
                <div className="progress-bar">
                  <div className="progress-fill" style={{ width: `${progress}%` }} />
                </div>
              </div>
            ) : results.length === 0 ? (
              <button className="exec-btn" onClick={analyzeGame} disabled={!sfReady}>
                🔍 Analizar partida
              </button>
            ) : (
              <>
                {/* Summary */}
                <div className="analysis-summary">
                  {Object.entries(CLASS_META).map(([key, meta]) => (
                    <div key={key} className="summary-item">
                      <span style={{ color: meta.color }}>{meta.icon} {meta.label}</span>
                      <span style={{ color: meta.color, fontWeight: 'bold' }}>{counts[key] || 0}</span>
                    </div>
                  ))}
                </div>
                <div className="precision-row">
                  <span>♔ Precisión Blancas: <strong>{precision(whiteMoves)}%</strong></span>
                  <span>♚ Precisión Negras: <strong>{precision(blackMoves)}%</strong></span>
                </div>
                <button className="reanalyze-btn" onClick={analyzeGame} disabled={!sfReady} style={{ marginTop: 10 }}>
                  🔄 Re-analizar
                </button>
              </>
            )}
          </div>

          {/* Move list with classifications */}
          {results.length > 0 && (
            <div className="panel">
              <div className="panel-title">Movimientos</div>
              <div className="move-list">
                {Array.from({ length: Math.ceil(results.length / 2) }, (_, i) => (
                  <div key={i} className="move-pair">
                    <span className="move-num">{i+1}.</span>
                    {results[i*2] && (
                      <span
                        className={`move-white ${cursor === i*2 ? 'move-active' : ''}`}
                        style={{ color: CLASS_META[results[i*2].classification]?.color, cursor: 'pointer' }}
                        onClick={() => setCursor(i*2)}
                      >
                        {CLASS_META[results[i*2].classification]?.icon} {results[i*2].move.san}
                      </span>
                    )}
                    {results[i*2+1] && (
                      <span
                        className={`move-black ${cursor === i*2+1 ? 'move-active' : ''}`}
                        style={{ color: CLASS_META[results[i*2+1].classification]?.color, cursor: 'pointer' }}
                        onClick={() => setCursor(i*2+1)}
                      >
                        {CLASS_META[results[i*2+1].classification]?.icon} {results[i*2+1].move.san}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Add AnalysisMode styles to `src/styles/app.css`**

```css
/* ── AnalysisMode ── */
.analysis-summary { display: flex; flex-direction: column; gap: 4px; margin-bottom: 12px; }
.summary-item { display: flex; justify-content: space-between; font-size: 13px; padding: 3px 0; border-bottom: 1px solid #222; }
.precision-row { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: #aaa; margin-bottom: 8px; }
.progress-bar { height: 6px; background: #222; border-radius: 3px; overflow: hidden; }
.progress-fill { height: 100%; background: #b8860b; transition: width 0.3s; }
.move-active { background: rgba(184,134,11,0.2); border-radius: 3px; padding: 1px 3px; }
```

- [ ] **Step 3: Run the vitest tests — should pass now**

```bash
npm test
```

Expected: all 5 tests in `AnalysisMode.test.js` PASS.

- [ ] **Step 4: Verify in browser**

Run `npm run dev`. Play a few moves, then switch to 📊 Análisis tab. Click "🔍 Analizar partida". Verify:
- Progress bar fills as analysis runs
- Summary shows counts per classification
- Clicking a move in the list navigates the board
- Green arrow shows Stockfish's best alternative

- [ ] **Step 5: Commit**

```bash
git add src/components/AnalysisMode.jsx src/styles/app.css
git commit -m "feat: add post-game analysis with Stockfish classification"
```

---

## Task 8: useLichessPuzzles hook

**Files:**
- Create: `src/engine/useLichessPuzzles.js`

Encapsulates all Lichess API logic and puzzle state.

- [ ] **Step 1: Create `src/engine/useLichessPuzzles.js`**

The Lichess `/api/puzzle/next` response does NOT include a standalone FEN. The puzzle position must be reconstructed by replaying `game.pgn` up to `puzzle.initialPly` half-moves. The player makes `solution[0]` as their first move (not skipped); `solution[1]` is the engine's automatic reply, `solution[2]` the player's next move, and so on.

```js
// src/engine/useLichessPuzzles.js
import { useState, useCallback } from 'react'
import { Chess } from 'chess.js'

export function useLichessPuzzles() {
  const [puzzle, setPuzzle]       = useState(null)   // raw API response
  const [game, setGame]           = useState(null)   // Chess instance
  const [fen, setFen]             = useState(null)   // current fen for board
  const [solution, setSolution]   = useState([])     // remaining UCI moves to solve
  const [playerColor, setPlayerColor] = useState('white')
  const [solved, setSolved]       = useState(false)
  const [failed, setFailed]       = useState(false)
  const [loading, setLoading]     = useState(false)
  const [error, setError]         = useState(null)

  const fetchNextPuzzle = useCallback(async () => {
    setLoading(true)
    setError(null)
    setSolved(false)
    setFailed(false)
    try {
      const res = await fetch('https://lichess.org/api/puzzle/next')
      if (!res.ok) throw new Error(`Lichess API error: ${res.status}`)
      const data = await res.json()

      const { initialPly, solution: sol } = data.puzzle
      const gamePgn = data.game.pgn

      // Reconstruct the starting FEN by replaying the game PGN up to initialPly
      const fullGame = new Chess()
      fullGame.loadPgn(gamePgn)
      const allMoves = fullGame.history()   // SAN array

      const startGame = new Chess()
      for (let i = 0; i < initialPly; i++) {
        startGame.move(allMoves[i])
      }

      // The player's color = whose turn it is at the puzzle start position
      const color = startGame.turn() === 'w' ? 'white' : 'black'
      setPlayerColor(color)

      setPuzzle(data.puzzle)
      setGame(startGame)
      setFen(startGame.fen())
      // solution[0] = player's first move, solution[1] = engine reply, etc.
      setSolution(sol)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  // Returns true if correct, false if wrong
  const validateMove = useCallback((from, to, promotion = 'q') => {
    if (!game || solution.length === 0) return false

    const expected = solution[0]
    const isCorrect = expected.slice(0,2) === from
      && expected.slice(2,4) === to
      && (expected[4] ? expected[4] === promotion : true)

    if (!isCorrect) {
      setFailed(true)
      return false
    }

    const gameCopy = new Chess(game.fen())
    gameCopy.move({ from, to, promotion })
    const remaining = solution.slice(1)

    if (remaining.length === 0) {
      setGame(gameCopy)
      setFen(gameCopy.fen())
      setSolution([])
      setSolved(true)
      return true
    }

    // Apply the engine's reply automatically
    const reply = remaining[0]
    gameCopy.move({ from: reply.slice(0,2), to: reply.slice(2,4), promotion: reply[4] || 'q' })
    setGame(gameCopy)
    setFen(gameCopy.fen())
    setSolution(remaining.slice(1))
    return true
  }, [game, solution])

  const showSolution = useCallback(() => {
    if (!game || solution.length === 0) return
    const gameCopy = new Chess(game.fen())
    for (const uci of solution) {
      gameCopy.move({ from: uci.slice(0,2), to: uci.slice(2,4), promotion: uci[4] || 'q' })
    }
    setGame(gameCopy)
    setFen(gameCopy.fen())
    setSolution([])
    setSolved(true)
  }, [game, solution])

  return {
    puzzle, game, fen, solution, playerColor,
    solved, failed, loading, error,
    fetchNextPuzzle, validateMove, showSolution
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/engine/useLichessPuzzles.js
git commit -m "feat: add useLichessPuzzles hook with Lichess API integration"
```

---

## Task 9: PuzzleMode component

**Files:**
- Create: `src/components/PuzzleMode.jsx`
- Modify: `src/styles/app.css`

- [ ] **Step 1: Create `src/components/PuzzleMode.jsx`**

```jsx
// src/components/PuzzleMode.jsx
import { useEffect } from 'react'
import { Chessboard } from 'react-chessboard'
import { useLichessPuzzles } from '../engine/useLichessPuzzles'

export default function PuzzleMode({ sf: _sf }) {
  const {
    puzzle, fen, playerColor,
    solved, failed, loading, error,
    fetchNextPuzzle, validateMove, showSolution
  } = useLichessPuzzles()

  useEffect(() => { fetchNextPuzzle() }, [])

  function onDrop(source, target) {
    if (solved || failed) return false
    return validateMove(source, target)
  }

  return (
    <div className="puzzle-mode">
      <div className="layout">
        <div className="board-section">
          <div className={`statusbar ${solved ? 'over' : failed ? 'check' : ''}`}>
            <span>
              {loading  && 'Cargando puzzle...'}
              {!loading && !solved && !failed && puzzle && `🧩 Puzzle #${puzzle.id} · Rating: ${puzzle.rating}`}
              {solved   && '✅ ¡Correcto! Puzzle resuelto'}
              {failed   && '❌ Movimiento incorrecto'}
            </span>
            <div className="bar-actions">
              {(solved || failed) && (
                <button onClick={fetchNextPuzzle}>→ Siguiente</button>
              )}
              {!solved && !failed && puzzle && (
                <button onClick={showSolution}>💡 Ver solución</button>
              )}
            </div>
          </div>

          {fen ? (
            <Chessboard
              position={fen}
              onPieceDrop={onDrop}
              boardOrientation={playerColor}
              customBoardStyle={{ borderRadius: '6px', boxShadow: '0 4px 24px rgba(0,0,0,0.5)' }}
              customDarkSquareStyle={{ backgroundColor: '#b58863' }}
              customLightSquareStyle={{ backgroundColor: '#f0d9b5' }}
              animationDuration={150}
              boardWidth={480}
              arePiecesDraggable={!solved && !failed}
            />
          ) : (
            <div className="board-placeholder">
              {loading ? 'Cargando...' : error ? `Error: ${error}` : ''}
            </div>
          )}
        </div>

        <aside className="sidebar">
          <div className="panel">
            <div className="panel-title">Modo Puzzle</div>
            {puzzle && (
              <div style={{ fontSize: 13, color: '#aaa', lineHeight: 1.8 }}>
                <div>Rating: <strong style={{ color: '#f0d9b5' }}>{puzzle.rating}</strong></div>
                <div>Temas: <strong style={{ color: '#f0d9b5' }}>{puzzle.themes?.join(', ') || '—'}</strong></div>
                <div>Juegas con: <strong style={{ color: '#f0d9b5' }}>{playerColor === 'white' ? '♔ Blancas' : '♚ Negras'}</strong></div>
              </div>
            )}
            {error && <div style={{ color: '#f87171', fontSize: 13, marginTop: 8 }}>{error}</div>}
            <button
              className="reanalyze-btn"
              onClick={fetchNextPuzzle}
              disabled={loading}
              style={{ marginTop: 12 }}
            >
              {loading ? 'Cargando...' : '🔀 Nuevo puzzle'}
            </button>
          </div>
        </aside>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Add puzzle styles to `src/styles/app.css`**

```css
/* ── PuzzleMode ── */
.board-placeholder {
  width: 480px; height: 480px;
  background: #1a1a1a; border-radius: 6px;
  display: flex; align-items: center; justify-content: center;
  color: #555; font-size: 16px;
}
```

- [ ] **Step 3: Verify in browser**

Switch to 🧩 Puzzles tab. A puzzle should load automatically. Verify:
- Board shows a chess position
- You can drag pieces
- Correct move advances to the next step
- Wrong move shows error state + "Ver solución" button
- Rating and themes show in the sidebar

- [ ] **Step 4: Commit**

```bash
git add src/components/PuzzleMode.jsx src/styles/app.css
git commit -m "feat: add PuzzleMode with Lichess puzzle API"
```

---

## Task 10: PGNMode component

**Files:**
- Create: `src/components/PGNMode.jsx`
- Modify: `src/styles/app.css`

- [ ] **Step 1: Create `src/components/PGNMode.jsx`**

```jsx
// src/components/PGNMode.jsx
import { useState } from 'react'
import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'

export default function PGNMode({ sf }) {
  const [pgn, setPgn]         = useState('')
  const [history, setHistory] = useState([])   // array of FENs (one per position)
  const [cursor, setCursor]   = useState(0)
  const [error, setError]     = useState(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [bestArrow, setBestArrow] = useState([])

  const { ready: sfReady, getBestMove } = sf

  function loadPgn() {
    try {
      const g = new Chess()
      g.loadPgn(pgn.trim())
      // Collect all FENs by replaying from the start
      const fens = []
      const replay = new Chess()
      fens.push(replay.fen())
      for (const move of g.history()) {
        replay.move(move)
        fens.push(replay.fen())
      }
      setHistory(fens)
      setCursor(fens.length - 1)
      setError(null)
      setBestArrow([])
    } catch {
      setError('PGN inválido. Verifica el formato e inténtalo de nuevo.')
    }
  }

  async function analyzeCurrentPosition() {
    if (!sfReady || history.length === 0) return
    setAnalyzing(true)
    setBestArrow([])
    try {
      const { move } = await getBestMove({ fen: history[cursor], depth: 18 })
      if (move && move !== '(none)') {
        setBestArrow([[move.slice(0,2), move.slice(2,4), 'rgba(58,200,0,0.75)']])
      }
    } catch (_) {}
    finally { setAnalyzing(false) }
  }

  const currentFen = history[cursor] ?? 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

  return (
    <div className="pgn-mode">
      <div className="layout">
        <div className="board-section">
          <div className="statusbar">
            <span>
              {history.length > 0
                ? `Posición ${cursor} / ${history.length - 1}`
                : 'Carga un PGN para comenzar'}
            </span>
            <div className="bar-actions">
              <button onClick={() => { setCursor(0); setBestArrow([]) }} disabled={cursor <= 0}>⏮</button>
              <button onClick={() => { setCursor(c => Math.max(0, c-1)); setBestArrow([]) }} disabled={cursor <= 0}>◀</button>
              <button onClick={() => { setCursor(c => Math.min(history.length-1, c+1)); setBestArrow([]) }} disabled={cursor >= history.length - 1}>▶</button>
              <button onClick={() => { setCursor(history.length - 1); setBestArrow([]) }} disabled={cursor >= history.length - 1}>⏭</button>
            </div>
          </div>

          <Chessboard
            position={currentFen}
            arePiecesDraggable={false}
            customArrows={bestArrow}
            customBoardStyle={{ borderRadius: '6px', boxShadow: '0 4px 24px rgba(0,0,0,0.5)' }}
            customDarkSquareStyle={{ backgroundColor: '#b58863' }}
            customLightSquareStyle={{ backgroundColor: '#f0d9b5' }}
            boardWidth={480}
          />
        </div>

        <aside className="sidebar">
          <div className="panel">
            <div className="panel-title">Importar PGN</div>
            <textarea
              className="pgn-textarea"
              value={pgn}
              onChange={e => setPgn(e.target.value)}
              placeholder={'Pega aquí tu PGN:\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5...'}
              rows={8}
            />
            {error && <div style={{ color: '#f87171', fontSize: 12, marginTop: 6 }}>{error}</div>}
            <button className="exec-btn" onClick={loadPgn} style={{ marginTop: 8 }}>
              📂 Cargar partida
            </button>
          </div>

          {history.length > 0 && (
            <div className="panel">
              <div className="panel-title">Análisis</div>
              {bestArrow.length > 0 && (
                <div style={{ fontSize: 13, color: '#aaa', marginBottom: 8 }}>
                  Mejor jugada: <strong style={{ color: '#3ac800' }}>
                    {bestArrow[0][0]} → {bestArrow[0][1]}
                  </strong>
                </div>
              )}
              <button
                className="reanalyze-btn"
                onClick={analyzeCurrentPosition}
                disabled={analyzing || !sfReady}
              >
                {analyzing ? '● Analizando...' : '🔍 Analizar posición'}
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Add PGN styles to `src/styles/app.css`**

```css
/* ── PGNMode ── */
.pgn-textarea {
  width: 100%; box-sizing: border-box;
  background: #1a1a1a; color: #f0d9b5;
  border: 1px solid #333; border-radius: 4px;
  padding: 8px; font-family: monospace; font-size: 12px;
  resize: vertical;
}
.pgn-textarea:focus { outline: none; border-color: #b8860b; }
```

- [ ] **Step 3: Verify in browser**

Switch to 📂 PGN tab. Paste a PGN (e.g. `1. e4 e5 2. Nf3 Nc6 3. Bb5 a6`), click Cargar. Verify:
- Board shows the final position
- Navigation buttons move through the game
- "🔍 Analizar posición" shows a green arrow with Stockfish's best move

- [ ] **Step 4: Commit**

```bash
git add src/components/PGNMode.jsx src/styles/app.css
git commit -m "feat: add PGNMode for importing and reviewing PGN games"
```

---

## Task 11: Update .gitignore

**Files:**
- Modify: `.gitignore`

- [ ] **Step 1: Add `.superpowers/` to `.gitignore`**

Open `.gitignore` and add:

```
.superpowers/
```

- [ ] **Step 2: Commit**

```bash
git add .gitignore
git commit -m "chore: ignore .superpowers/ brainstorm files"
```

---

## Self-Review Checklist (run after completing all tasks)

- [ ] All 5 `classifyMove` tests pass (`npm test`)
- [ ] `npm run build` completes without errors
- [ ] Claude explanations appear in PlayMode (requires `.env` key)
- [ ] Eval bar moves after every chess move, including when aiFor='none'
- [ ] Top 3 lines show with correct eval scores and colored arrows
- [ ] Undo reverts correctly through multiple moves
- [ ] AnalysisMode classifies moves and shows precision %
- [ ] Lichess puzzle loads, correct/incorrect flow works
- [ ] PGN import loads and navigates correctly
- [ ] No deployment config present (plan D excluded)
