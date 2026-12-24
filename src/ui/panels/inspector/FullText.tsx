// A text Orca reported. The worker sends only the start of a long one; the rest is loaded on request.
import { useState } from 'react'
import { newRequestId } from '../../../shared/commands.ts'
import { Button } from '../../components/primitives.tsx'
import { useApp } from '../../state/app-context.tsx'

/** Give it a `key` when the item can change: a load that ends late must not fill in for another one. */
export function FullText({ title, preview, detailKey, bare }: { title?: string; preview: string; detailKey: string; bare?: boolean }) {
  const { client } = useApp()
  const [full, setFull] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const truncated = preview.endsWith('…')
  const load = async () => {
    const response = await client.transport.command({ requestId: newRequestId(), kind: 'entity.detail', params: { key: detailKey } })
    if (response.ok) setFull((response.result as { text: string }).text)
    else setError(response.error.message)
  }
  const body = (
    <>
      <div className="af-pre" style={full ? { maxHeight: 640 } : undefined}>{full ?? preview}</div>
      {truncated && !full ? (
        <div style={{ marginTop: 6 }}>
          <Button size="sm" icon="down" onClick={() => void load()}>Show full text</Button>
          {error ? <span className="af-muted af-small" style={{ marginLeft: 8 }}>{error}</span> : null}
        </div>
      ) : null}
    </>
  )
  if (bare) return body
  return (
    <div className="af-section">
      {title ? <h4>{title}</h4> : null}
      {body}
    </div>
  )
}
