// src/engine/useClaudeAnalysis.js
// Llama a la API de Claude para explicar el movimiento de Stockfish
// como si fuera Magnus Carlsen

import { useState, useCallback } from 'react'

const PIECE_NAMES = { k: 'Rey', q: 'Dama', r: 'Torre', b: 'Alfil', n: 'Caballo', p: 'Peón' }

export function useClaudeAnalysis() {
  const [explanation, setExplanation] = useState('')
  const [loading, setLoading] = useState(false)

  const explain = useCallback(async ({ fen, from, to, piece, turn, evalScore, pgn }) => {
    setLoading(true)
    setExplanation('')

    const colName   = turn === 'w' ? 'Blancas' : 'Negras'
    const pieceName = PIECE_NAMES[piece?.toLowerCase()] || ''
    const evalText  = evalScore != null
      ? `Evaluación Stockfish: ${evalScore > 0 ? '+' : ''}${(evalScore / 100).toFixed(2)}`
      : ''
    const histText  = pgn ? `Historial de la partida (PGN): ${pgn}` : ''

    const prompt = `Eres Magnus Carlsen, el mejor ajedrecista de la historia. Analiza esta posición con ojo experto.

FEN actual: ${fen}
Turno: ${colName}
Jugada elegida por Stockfish 16: ${pieceName} de ${from} a ${to}
${evalText}
${histText}

Explica en español, en 2-3 frases directas y concretas, POR QUÉ esta es la mejor jugada. 
Menciona la idea táctica o estratégica específica: ¿qué amenaza crea, qué debilidad explota, qué plan activa?
Habla como Magnus: seguro, preciso, sin rodeos. No uses introducciones como "Como Magnus..." o "Esta jugada...".`

    try {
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
      const data = await res.json()
      const text = data.content?.find(b => b.type === 'text')?.text || ''
      setExplanation(text)
    } catch (e) {
      setExplanation('Jugada calculada por el motor Stockfish 16.')
    } finally {
      setLoading(false)
    }
  }, [])

  return { explanation, loading, explain }
}
