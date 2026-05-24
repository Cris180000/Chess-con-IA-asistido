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
