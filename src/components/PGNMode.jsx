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
      setBestArrow([])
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
