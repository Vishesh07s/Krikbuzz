export async function classifyText(text, { feature, instructions, field, choices, onSafetyBlock }, { db, key = process.env.GEMINI_API_KEY, request = fetch } = {}) {
  if (!key?.trim()) throw new Error('Gemini unavailable')
  const { rows: [slot] } = await db.query('SELECT reserve_gemini($1) AS allowed', [feature])
  if (!slot.allowed) throw Object.assign(new Error('Gemini budget reached'), { code: 'GEMINI_LIMIT' })
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent'
  const response = await request(url, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(5000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instructions }] },
      contents: [{ parts: [{ text }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT', required: [field],
          properties: { [field]: { type: 'STRING', enum: choices } }
        }
      }
    })
  })
  if (!response.ok) throw new Error('Gemini request failed')
  const { candidates, promptFeedback } = await response.json()
  const candidate = candidates?.[0]
  if (promptFeedback?.blockReason === 'SAFETY' || candidate?.finishReason === 'SAFETY') {
    if (onSafetyBlock) return onSafetyBlock
    throw new Error('Classification blocked')
  }
  if (promptFeedback?.blockReason || candidates?.length !== 1 || candidate?.finishReason !== 'STOP') throw new Error('Incomplete classification')
  const parts = candidate.content.parts.filter(part => !part.thought)
  if (parts.length !== 1 || typeof parts[0].text !== 'string') throw new Error('Invalid classification')
  const result = JSON.parse(parts[0].text)
  if (!choices.includes(result?.[field]) || Object.keys(result).length !== 1) throw new Error('Invalid classification')
  return result[field]
}
