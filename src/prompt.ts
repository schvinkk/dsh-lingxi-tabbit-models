/** Conversion from DSH request messages to the shapes both upstreams accept. */

/** One OpenAI-style message. */
export interface PromptMessage {
  /** Conversation role. */
  role: string
  /** Flattened text. */
  content: string
}

/**
 * Flatten one content value into plain text.
 *
 * The upstreams take text only, so tool calls, tool results and files are
 * rendered as readable placeholders instead of being dropped.
 * @param content - the message content.
 * @returns the flattened text.
 */
export function flattenContent(content: unknown): string {
  if (content === undefined || content === null) return ''
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content.map((part) => flattenContent(part)).filter((part) => part.length > 0).join('\n')
  }
  if (typeof content !== 'object') return String(content)
  const block = content as Record<string, unknown>
  const type = typeof block.type === 'string' ? block.type : ''
  if (type === 'text' || type === 'reasoning') {
    return typeof block.text === 'string' ? block.text : ''
  }
  if (type === 'tool-call') {
    const fn = (block.function ?? {}) as Record<string, unknown>
    const name = typeof fn.name === 'string' ? fn.name : 'tool'
    const args = typeof fn.arguments === 'string' ? fn.arguments : JSON.stringify(fn.arguments ?? {})
    return `[tool-call ${name}] ${args}`
  }
  if (type === 'tool-result' || type === 'tool-result-block') {
    return `[tool-result] ${typeof block.text === 'string' ? block.text : ''}`
  }
  if (type === 'file') {
    const name = typeof block.name === 'string' ? block.name : 'file'
    return `[file ${name}]`
  }
  if (typeof block.text === 'string') return block.text
  return ''
}

/**
 * Convert DSH request messages into OpenAI-style messages.
 * @param options - the generation options, as the runtime hands them over.
 * @returns the message list both upstreams understand.
 */
export function toPromptMessages(options: {
  system?: string
  messages?: readonly unknown[]
}): PromptMessage[] {
  const out: PromptMessage[] = []
  if (options.system && options.system.trim().length > 0) {
    out.push({ role: 'system', content: options.system })
  }
  for (const raw of options.messages ?? []) {
    if (!raw || typeof raw !== 'object') continue
    const message = raw as Record<string, unknown>
    const role = typeof message.role === 'string' ? message.role : 'user'
    const content = flattenContent(message.content)
    if (content.trim().length === 0) continue
    out.push({ role, content })
  }
  return out
}

/**
 * Flatten a conversation into one prompt string.
 *
 * Tabbit takes a single prompt per turn, so the conversation is rendered as a
 * transcript.
 * @param options - the generation options, as the runtime hands them over.
 * @returns the transcript.
 */
export function toSinglePrompt(options: {
  system?: string
  messages?: readonly unknown[]
}): string {
  const messages = toPromptMessages(options)
  return messages
    .map((message) => `[${message.role}]\n${message.content}`)
    .join('\n\n')
}

/**
 * Trim one prompt to the size the upstream accepts.
 *
 * The Tabbit chat transport answers an empty reply above roughly 20,000
 * characters, so a long conversation has to be trimmed before it is sent. The
 * newest messages are kept and the oldest ones are dropped, because the recent
 * turns carry the question the model has to answer.
 * @param prompt - the rendered transcript.
 * @param maxChars - the maximum size the upstream accepts.
 * @returns the trimmed transcript.
 */
export function trimPrompt(prompt: string, maxChars: number): string {
  if (prompt.length <= maxChars) return prompt
  const marker = '\n\n[... 较早的对话已省略 ...]\n\n'
  const budget = Math.max(0, maxChars - marker.length)
  return marker + prompt.slice(prompt.length - budget)
}
