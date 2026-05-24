// src/engine/useStockfish.js
// Wrapper completo para Stockfish 16 WASM con soporte multi-thread
// Requiere las cabeceras COOP/COEP configuradas en vite.config.js

import { useEffect, useRef, useCallback, useState } from 'react'

const SF_PATH = '/node_modules/stockfish/src/stockfish-nnue-16.js'

export function useStockfish() {
  const workerRef = useRef(null)
  const resolverRef = useRef(null)
  const [ready, setReady] = useState(false)
  const [status, setStatus] = useState('Iniciando Stockfish...')

  useEffect(() => {
    let worker

    try {
      worker = new Worker(SF_PATH)

      worker.onmessage = ({ data }) => {
        if (data === 'uciok') {
          worker.postMessage('setoption name Hash value 256')
          worker.postMessage('setoption name Threads value 4')
          worker.postMessage('isready')
          return
        }
        if (data === 'readyok') {
          setReady(true)
          setStatus('✅ Stockfish 16 NNUE listo')
          return
        }
        if (data.startsWith('bestmove') && resolverRef.current) {
          const parts = data.split(' ')
          const move = parts[1]       // e.g. "e2e4"
          const ponder = parts[3]     // siguiente movimiento anticipado
          resolverRef.current({ move, ponder })
          resolverRef.current = null
        }
        // Captura info lines para mostrar evaluación
        if (data.startsWith('info depth') && resolverRef.current) {
          const depthMatch = data.match(/depth (\d+)/)
          const scoreMatch = data.match(/score cp (-?\d+)/)
          const mateMatch  = data.match(/score mate (-?\d+)/)
          const pvMatch    = data.match(/ pv (.+)/)
          if (depthMatch) {
            const depth = depthMatch[1]
            const score = scoreMatch ? scoreMatch[1] : null
            const mate  = mateMatch  ? mateMatch[1]  : null
            const pv    = pvMatch    ? pvMatch[1].split(' ').slice(0, 5).join(' ') : ''
            setStatus(`depth ${depth} · ${mate ? `mate en ${Math.abs(mate)}` : score ? `eval ${score > 0 ? '+' : ''}${(score / 100).toFixed(2)}` : ''} · ${pv}`)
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

  // Calcula el mejor movimiento dado un FEN
  // Devuelve una Promise que resuelve con { move, ponder }
  const getBestMove = useCallback(({ fen, depth = 18, movetime = null }) => {
    return new Promise((resolve, reject) => {
      if (!workerRef.current || !ready) {
        reject(new Error('Stockfish no está listo'))
        return
      }
      resolverRef.current = resolve
      workerRef.current.postMessage('position fen ' + fen)
      if (movetime) {
        workerRef.current.postMessage(`go movetime ${movetime}`)
      } else {
        workerRef.current.postMessage(`go depth ${depth}`)
      }
    })
  }, [ready])

  const stop = useCallback(() => {
    workerRef.current?.postMessage('stop')
  }, [])

  return { ready, status, getBestMove, stop }
}
