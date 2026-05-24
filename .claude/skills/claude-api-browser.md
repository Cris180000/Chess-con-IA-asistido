# Skill: Claude API desde el navegador — Patrones y Prompts

## Cuándo usar esta skill
Antes de cambiar prompts de análisis, añadir nuevos tipos de explicación,
cambiar el modelo, añadir streaming, o implementar análisis post-partida con IA.

---

## Configuración crítica para llamadas desde browser

```js
const response = await fetch('https://api.anthropic.com/v1/messages', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'anthropic-api-key': import.meta.env.VITE_ANTHROPIC_KEY,
    'anthropic-version': '2023-06-01',
    // ⚠️ OBLIGATORIO para llamadas directas desde browser (sin backend)
    'anthropic-dangerous-direct-browser-access': 'true'
  },
  body: JSON.stringify({
    model: 'claude-sonnet-4-20250514',  // modelo actual del proyecto
    max_tokens: 200,
    messages: [{ role: 'user', content: prompt }]
  })
})
```

**Nota de seguridad:** En producción con usuarios reales, mover las llamadas a
un backend (API route en Vercel/Next.js) para no exponer la API key en el cliente.
Para demo y uso propio, el acceso directo desde browser es aceptable.

---

## Variable de entorno

```env
# .env
VITE_ANTHROPIC_KEY=sk-ant-api03-...
```

Acceso en código:
```js
import.meta.env.VITE_ANTHROPIC_KEY
```

**NUNCA** hardcodear la key en el código fuente.
**NUNCA** subir `.env` a git (está en `.gitignore`).

---

## Modelo actual y alternativas

```
claude-sonnet-4-20250514   ← usar este (equilibrio velocidad/calidad)
claude-opus-4-20250514     ← más potente, más lento y caro
claude-haiku-4-5-20251001  ← más rápido y barato, para respuestas simples
```

Para análisis de ajedrez, **Sonnet** es el óptimo. Haiku para evaluaciones rápidas
tipo "¿es esta una posición de apertura, medio juego o final?".

---

## Prompts del proyecto

### 1. Explicación de jugada (uso actual)

```js
const prompt = `Eres Magnus Carlsen, el mejor ajedrecista de la historia. Analiza esta posición.

FEN actual: ${fen}
Turno: ${turn === 'w' ? 'Blancas' : 'Negras'}
Jugada elegida por Stockfish 16: ${pieceName} de ${from} a ${to}
Evaluación Stockfish: ${evalText}
Historial (PGN): ${pgn}

Explica en español, en 2-3 frases directas y concretas, POR QUÉ esta es la mejor jugada.
Menciona la idea táctica o estratégica específica: ¿qué amenaza crea, qué debilidad
explota, qué plan activa? Habla como Magnus: seguro, preciso, sin rodeos.
No uses introducciones como "Como Magnus..." o "Esta jugada...".`
```

### 2. Análisis post-partida (implementar)

```js
const prompt = `Eres un entrenador de ajedrez de élite analizando la partida completa.

PGN de la partida: ${pgn}
Jugador analizado: ${playerColor === 'w' ? 'Blancas' : 'Negras'}
Errores detectados por Stockfish: ${JSON.stringify(blunders)}

Resume en 3-4 frases:
1. El error más grave de la partida y por qué fue decisivo
2. La fase más débil (apertura/medio juego/final) y qué mejorar
3. Un consejo concreto y accionable para este jugador

Sé directo, específico y constructivo. En español.`
```

### 3. Detección de apertura (implementar)

```js
const prompt = `Dado este FEN: ${fen}
Los primeros movimientos fueron: ${opening_moves}

¿Qué apertura es esta? Responde SOLO con JSON:
{"name": "Defensa Siciliana, Variante Najdorf", "eco": "B90", "description": "Una frase sobre las ideas principales"}`
```

### 4. Comentario de posición rápido (para eval bar)

```js
// Usar Haiku para esto (más rápido)
const prompt = `FEN: ${fen}. Eval Stockfish: ${eval_cp} centipawns.
En UNA frase muy corta, describe quién tiene ventaja y por qué. En español.`
```

---

## Respuestas estructuradas en JSON

Para respuestas estructuradas, forzar JSON en el prompt y parsear:

```js
const prompt = `... Responde SOLO con JSON válido, sin markdown, sin texto extra:
{"campo1": "valor", "campo2": "valor"}`

const data = await response.json()
const text = data.content?.find(b => b.type === 'text')?.text || '{}'

// Limpiar por si el modelo añade markdown
const clean = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
const parsed = JSON.parse(clean)
```

---

## Streaming (para respuestas más largas)

```js
const response = await fetch('https://api.anthropic.com/v1/messages', {
  method: 'POST',
  headers: {
    // ... mismo que antes
  },
  body: JSON.stringify({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 500,
    stream: true,  // ← activar streaming
    messages: [{ role: 'user', content: prompt }]
  })
})

const reader = response.body.getReader()
const decoder = new TextDecoder()
let fullText = ''

while (true) {
  const { done, value } = await reader.read()
  if (done) break
  const chunk = decoder.decode(value)
  const lines = chunk.split('\n').filter(l => l.startsWith('data: '))
  for (const line of lines) {
    const data = JSON.parse(line.slice(6))
    if (data.type === 'content_block_delta') {
      fullText += data.delta.text || ''
      setExplanation(fullText)  // actualizar UI en tiempo real
    }
  }
}
```

---

## Manejo de errores

```js
try {
  const res = await fetch('https://api.anthropic.com/v1/messages', { ... })
  
  if (!res.ok) {
    const err = await res.json()
    if (err.error?.type === 'rate_limit_error') {
      // Esperar y reintentar
      await new Promise(r => setTimeout(r, 2000))
      return explain(params)  // retry
    }
    throw new Error(err.error?.message)
  }
  
  const data = await res.json()
  const text = data.content?.find(b => b.type === 'text')?.text || ''
  return text
  
} catch (e) {
  console.error('Claude API error:', e)
  return 'Análisis no disponible.'  // fallback graceful
}
```

---

## Límites de tokens recomendados por tipo de respuesta

| Tipo | max_tokens | Notas |
|------|-----------|-------|
| Explicación de jugada | 200 | 2-3 frases |
| Resumen post-partida | 400 | 4-6 frases |
| Análisis completo | 800 | múltiples secciones |
| JSON estructurado | 300 | respuesta compacta |
| Comentario rápido | 80 | 1 frase |
