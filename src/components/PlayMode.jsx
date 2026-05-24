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
  }, [fen, aiFor, sfReady, depth, runAnalysis, runEvalOnly])

  // Full analysis: best move + Claude explanation
  const runAnalysis = useCallback(async () => {
    if (!sfReady || analyzingRef.current) return
    analyzingRef.current = true
    setSuggestion(null)
    setArrows([])
    const currentFen = playGame.fen()
    const currentGame = playGame
    try {
      const result = await getBestMove({ fen: currentFen, depth })
      const move = result?.move
      if (!move || move === '(none)') return
      const from = move.slice(0, 2)
      const to   = move.slice(2, 4)
      setSuggestion({ from, to, uci: move })
      setArrows([[from, to, LINE_COLORS[0]]])
      const piece = currentGame.get(from)?.type || ''
      explain({ fen: currentFen, from, to, piece, turn: currentGame.turn(), evalScore: result.evalScore, pgn: currentGame.pgn() })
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

            <button className="reanalyze-btn" onClick={runAnalysis} disabled={!sfReady || isOver}>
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
