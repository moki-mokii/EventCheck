import { extractionPrompt, kinds, verifyCandidates } from './claims.ts'
import { ReviewError } from './settings.ts'

export function hasKey() {
  return Boolean(process.env.DEEPSEEK_API_KEY?.trim())
}

type ToolRequest = {
  name: string, description: string, parameters: Record<string, unknown>, instructions: string, input: unknown,
}

export async function callDeepSeekTool<T>(request: ToolRequest, parse: (value: unknown) => T) {
  const key = process.env.DEEPSEEK_API_KEY?.trim()
  if (!key) throw new ReviewError('Set DEEPSEEK_API_KEY in the local .env file, then restart EventCheck.', 503)
  const model = process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-flash'
  const { name, description, parameters, instructions, input } = request
  let issue = new ReviewError('DeepSeek is unavailable. Try the review again.', 502)
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch('https://api.deepseek.com/chat/completions', {
        method: 'POST',
        signal: AbortSignal.timeout(18_000),
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model, thinking: { type: 'disabled' }, temperature: 0, max_tokens: 4096,
          messages: [{ role: 'system', content: instructions }, { role: 'user', content: JSON.stringify(input) }],
          tool_choice: { type: 'function', function: { name } },
          tools: [{ type: 'function', function: { name, description, parameters } }],
        }),
      })
      if (!response.ok) {
        await response.body?.cancel()
        if (response.status < 500 && response.status !== 429)
          throw new ReviewError('DeepSeek rejected the request (HTTP ' + response.status + '). Check the local API key, model and account balance.', 422)
        throw new ReviewError('DeepSeek is temporarily unavailable (HTTP ' + response.status + ').', 502)
      }
      const data = await response.json()
      const calls = data.choices?.[0]?.message?.tool_calls
      if (data.choices?.[0]?.finish_reason === 'length' || calls?.length !== 1 || calls[0].function?.name !== name)
        throw new ReviewError('DeepSeek did not return a complete tool submission.', 502)
      const result = parse(JSON.parse(calls[0].function.arguments))
      return { result, model, requests: attempt + 1 }
    } catch (error) {
      if (error instanceof ReviewError && error.status < 500) throw error
      issue = error instanceof ReviewError ? error : error instanceof Error && error.name === 'TimeoutError'
        ? new ReviewError('DeepSeek timed out. Try the review again.', 504) : issue
    }
  }
  throw issue
}

export async function extractClaims(announcement: string) {
  const numbered = announcement.split(/\r?\n/).map((text, index) => ({ line: index + 1, text }))
  const sourceProperties = { line: { type: 'integer' }, quote: { type: 'string' } }
  return callDeepSeekTool({
    name: 'submit_claims', description: 'Return candidate claims and exact evidence for additional prerequisites.',
    instructions: extractionPrompt, input: numbered,
    parameters: { type: 'object', required: ['claims', 'unsupported_conditions'], properties: {
      claims: { type: 'array', items: { type: 'object', required: ['kind', 'line', 'quote'], properties: {
        kind: { type: 'string', enum: kinds }, ...sourceProperties,
      } } },
      unsupported_conditions: { type: 'array', items: { type: 'object', required: ['scope', 'line', 'quote'], properties: {
        scope: { type: 'string', enum: ['entry', 'reward'] }, ...sourceProperties,
      } } },
    } },
  }, value => {
    const payload = value as { claims?: unknown, unsupported_conditions?: unknown } | null
    return verifyCandidates(announcement, payload?.claims, payload?.unsupported_conditions)
  })
}
