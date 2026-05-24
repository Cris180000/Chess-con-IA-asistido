// src/App.jsx
import { useState, useCallback, useEffect } from 'react'
import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import { useStockfish } from './engine/useStockfish'
import { useClaudeAnalysis } from './engine/useClaudeAnalysis'
import './styles/app.css'

const DEPTH_LABELS = { 10: 'Principiante', 14: 'Intermedio', 18: 'Avanzado', 22: 'Magnus' }

export default function App() {
  const [game, setGame]           = useState(new Chess())
  const [fen, setFen]             = useState(new Chess().fen())
  const [aiFor, setAiFor]         = useState('both')   // both | white | black | none
  const [depth, setDepth]         = useState(18)
  const [suggestion, setSuggestion] = useState(null)   // { from, to, uci }
  const [arrows, setArrows]       = useState([])
  const [analyzing, setAnalyzing] = useState(false)
  const [moveList, setMoveList]   = useState([])
  const [flipped, setFlipped]     = useState(false)
  const [evalBar, setEvalBar]     = useState(0)        // centipawns, positivo = blancas mejor

  const { ready: sfReady, status: sfStatus, getBestMove, stop } = useStockfish()
  const { explanation, loading: claudeLoading, explain } = useClaudeAnalysis()

  // Dispara el análisis cuando cambia el turno o el modo
  useEffect(() => {
    if (!sfReady || game.isGameOver()) return
    const turn = game.turn()
    const should = aiFor === 'both' || (aiFor === 'white' && turn === 'w') || (aiFor === 'black' && turn === 'b')
    if (!should) { setSuggestion(null); setArrows([]); return }
    runAnalysis()
  }, [fen, aiFor, sfReady, depth])

  const runAnalysis = useCallback(async () => {
    if (!sfReady || analyzing) return
    setAnalyzing(true)
    setSuggestion(null)
    setArrows([])

    try {
      const { move } = await getBestMove({ fen: game.fen(), depth })
      if (!move || move === '(none)') return

      const from = move.slice(0, 2)
      const to   = move.slice(2, 4)

      setSuggestion({ from, to, uci: move })
      setArrows([[from, to, 'rgba(58,200,0,0.75)']])

      // Obtener pieza para la explicación
      const piece = game.get(from)?.type || ''

      // Calcular evaluación (reutilizamos la línea info del último depth)
      explain({ fen: game.fen(), from, to, piece, turn: game.turn(), pgn: game.pgn() })
    } catch (e) {
      console.error('Analysis error:', e)
    } finally {
      setAnalyzing(false)
    }
  }, [sfReady, game, depth, getBestMove, explain, analyzing])

  // El jugador hace un movimiento
  function onDrop(sourceSquare, targetSquare, piece) {
    const gameCopy = new Chess(game.fen())
    try {
      const move = gameCopy.move({
        from: sourceSquare,
        to: targetSquare,
        promotion: 'q'  // auto-promover a reina
      })
      if (!move) return false
      setGame(gameCopy)
      setFen(gameCopy.fen())
      setMoveList(prev => [...prev, { san: move.san, color: move.color, num: gameCopy.moveNumber() }])
      setSuggestion(null)
      setArrows([])
      return true
    } catch {
      return false
    }
  }

  function playBestMove() {
    if (!suggestion) return
    const gameCopy = new Chess(game.fen())
    try {
      const move = gameCopy.move({
        from: suggestion.from,
        to: suggestion.to,
        promotion: suggestion.uci[4] || 'q'
      })
      if (!move) return
      setGame(gameCopy)
      setFen(gameCopy.fen())
      setMoveList(prev => [...prev, { san: move.san, color: move.color, num: gameCopy.moveNumber() }])
      setSuggestion(null)
      setArrows([])
    } catch (e) {}
  }

  function resetGame() {
    stop()
    const newGame = new Chess()
    setGame(newGame)
    setFen(newGame.fen())
    setSuggestion(null)
    setArrows([])
    setMoveList([])
    setEvalBar(0)
  }

  const turn       = game.turn()
  const isOver     = game.isGameOver()
  const isCheck    = game.inCheck()
  const isCheckmate = game.isCheckmate()
  const isStalemate = game.isStalemate()

  let statusText = `Turno: ${turn === 'w' ? '♔ Blancas' : '♚ Negras'}`
  if (isCheckmate) statusText = turn === 'w' ? '¡Jaque mate! Ganan ♛ Negras' : '¡Jaque mate! Ganan ♔ Blancas'
  else if (isStalemate) statusText = '¡Tablas por ahogado!'
  else if (game.isDraw()) statusText = '¡Tablas!'
  else if (isCheck) statusText = `⚠️ ¡Jaque! · ${turn === 'w' ? '♔ Blancas' : '♚ Negras'}`

  // Eval bar: +100cp = blancas +1 peón
  const evalClamped = Math.max(-800, Math.min(800, evalBar))
  const evalPct = 50 - (evalClamped / 800) * 50  // 0% = negro gana, 100% = blanco gana

  return (
    <div className="app">
      <header>
        <h1>♟ Magnus Mode</h1>
        <p className="subtitle">Stockfish 16 NNUE · Coaching IA · Nivel grandmaster</p>
      </header>

      <div className="layout">
        {/* ── Tablero ── */}
        <div className="board-section">
          <div className={`statusbar ${isOver ? 'over' : isCheck ? 'check' : ''}`}>
            <span>{statusText}</span>
            <div className="bar-actions">
              <button onClick={() => setFlipped(f => !f)}>↕ Girar</button>
              <button onClick={resetGame}>↺ Nueva</button>
            </div>
          </div>

          {/* Barra de evaluación vertical */}
          <div className="board-with-eval">
            <div className="eval-bar">
              <div className="eval-white" style={{ height: `${evalPct}%` }} />
              <div className="eval-black" style={{ height: `${100 - evalPct}%` }} />
            </div>
            <Chessboard
              position={fen}
              onPieceDrop={onDrop}
              boardOrientation={flipped ? 'black' : 'white'}
              customArrows={arrows}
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

          {/* Motor */}
          <div className="panel">
            <div className="panel-title">Motor Stockfish</div>
            <div className={`engine-status ${sfReady ? 'ready' : 'loading'}`}>{sfStatus}</div>
          </div>

          {/* Modo IA */}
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

          {/* Análisis */}
          <div className="panel analysis-panel">
            <div className="panel-title" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Análisis</span>
              {analyzing && <span className="analyzing-dot">● calculando</span>}
            </div>

            {suggestion ? (
              <>
                <div className="suggestion-box">
                  <span className="target-icon">🎯</span>
                  <div>
                    <div className="sugg-label">Mejor jugada</div>
                    <div className="sugg-move">{suggestion.from} → {suggestion.to}</div>
                  </div>
                </div>
                {claudeLoading
                  ? <div className="analysis-text loading">Analizando con IA...</div>
                  : explanation && <div className="analysis-text">{explanation}</div>
                }
                <button className="exec-btn" onClick={playBestMove}>▶ Ejecutar jugada</button>
              </>
            ) : (
              <div className="analysis-empty">
                {aiFor === 'none' ? 'Motor desactivado' : isOver ? 'Partida terminada' : 'Esperando turno...'}
              </div>
            )}

            <button className="reanalyze-btn" onClick={runAnalysis} disabled={analyzing || !sfReady || isOver}>
              🔄 Re-analizar
            </button>
          </div>

          {/* Historial */}
          <div className="panel">
            <div className="panel-title">Partida</div>
            <div className="move-list">
              {moveList.length === 0
                ? <span className="empty-moves">Sin movimientos</span>
                : Array.from({ length: Math.ceil(moveList.length / 2) }, (_, i) => (
                    <div key={i} className="move-pair">
                      <span className="move-num">{i + 1}.</span>
                      <span className="move-white">{moveList[i * 2]?.san}</span>
                      <span className="move-black">{moveList[i * 2 + 1]?.san || ''}</span>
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
