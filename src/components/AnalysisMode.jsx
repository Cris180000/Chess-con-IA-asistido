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
      return g.turn() === 'b' ? -score : score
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

  const bestArrow = currentResult?.bestMove && currentResult.bestMove.length >= 4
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
            <div className="statusbar"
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
