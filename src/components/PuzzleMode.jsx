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
