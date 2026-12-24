// The chat's place while it loads. A quick one shows nothing first, so opening it does not flash.
import { useEffect, useState } from 'react'

const QUICK_MS = 300
const SLOW_MS = 5000

export function ChatLoading() {
  const [stage, setStage] = useState<'quick' | 'loading' | 'slow'>('quick')
  useEffect(() => {
    const timers = [setTimeout(() => setStage('loading'), QUICK_MS), setTimeout(() => setStage('slow'), SLOW_MS)]
    return () => timers.forEach(clearTimeout)
  }, [])
  return (
    <div className="af-chat-loading" aria-busy="true">
      {stage === 'quick' ? null : (
        <>
          <i className="from-person" />
          <i />
          <i className="long" />
        </>
      )}
      <div className="af-muted af-small" role="status">
        {stage === 'quick' ? '' : stage === 'loading' ? 'Loading chat…' : 'Still loading. Long chats take a few seconds.'}
      </div>
    </div>
  )
}
