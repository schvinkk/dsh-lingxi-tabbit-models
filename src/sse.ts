/** Minimal Server-Sent Events reader shared by the two upstreams. */

/** One dispatched SSE frame. */
export interface SseEvent {
  /** `event:` name, when the frame carries one. */
  event?: string
  /** Concatenated `data:` payload. */
  data: string
}

/**
 * Read SSE frames from a fetch response body.
 * @param body - the response body stream.
 * @param signal - abort signal that stops the reader.
 * @yields one frame per dispatched event block.
 */
export async function* readSse(body: ReadableStream<Uint8Array> | null, signal?: AbortSignal): AsyncGenerator<SseEvent> {
  if (!body) return
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let eventName: string | undefined
  let dataLines: string[] = []

  const dispatch = (): SseEvent | undefined => {
    if (dataLines.length === 0) {
      eventName = undefined
      return undefined
    }
    const frame: SseEvent = { data: dataLines.join('\n') }
    if (eventName !== undefined) frame.event = eventName
    eventName = undefined
    dataLines = []
    return frame
  }

  try {
    for (;;) {
      if (signal?.aborted) break
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let index = buffer.indexOf('\n')
      while (index >= 0) {
        const line = buffer.slice(0, index).replace(/\r$/, '')
        buffer = buffer.slice(index + 1)
        if (line === '') {
          const frame = dispatch()
          if (frame) yield frame
        } else if (line.startsWith('event:')) {
          eventName = line.slice(6).trim()
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).replace(/^ /, ''))
        }
        index = buffer.indexOf('\n')
      }
    }
    const tail = buffer.trim()
    if (tail.startsWith('data:')) dataLines.push(tail.slice(5).replace(/^ /, ''))
    const frame = dispatch()
    if (frame) yield frame
  } finally {
    reader.releaseLock?.()
  }
}
