// How much room the window gives, and what the page shows because of it.
import { useEffect, useState } from 'react'
import { useApp } from './app-context.tsx'

const NARROW_PX = 900
const MEDIUM_PX = 1200

function useWindowWidth(): number {
  const [width, setWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return width
}

/**
 * `compact`: Orca's side panel and any narrow window; the Inspector covers the board.
 * `medium`: the Inspector takes a column only while something is selected, and a narrower one.
 */
export function useLayout(): 'compact' | 'medium' | 'wide' {
  const { surface } = useApp()
  const width = useWindowWidth()
  return surface === 'panel' || width < NARROW_PX ? 'compact' : width < MEDIUM_PX ? 'medium' : 'wide'
}
