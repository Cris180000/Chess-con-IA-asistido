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
    const replyResult = gameCopy.move({ from: reply.slice(0,2), to: reply.slice(2,4), promotion: reply[4] || 'q' })
    if (!replyResult) {
      setError('Invalid engine reply move: ' + reply)
      return true
    }
    setGame(gameCopy)
    setFen(gameCopy.fen())
    setSolution(remaining.slice(1))
    return true
  }, [game, solution])

  const showSolution = useCallback(() => {
    if (!game || solution.length === 0) return
    const gameCopy = new Chess(game.fen())
    for (const uci of solution) {
      const r = gameCopy.move({ from: uci.slice(0,2), to: uci.slice(2,4), promotion: uci[4] || 'q' })
      if (!r) { setError('Invalid solution move: ' + uci); return }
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
