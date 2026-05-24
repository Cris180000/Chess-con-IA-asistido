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
        resolverRef.current = null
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
