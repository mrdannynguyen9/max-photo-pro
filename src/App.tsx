import { useEffect } from 'react'
import { useEditor } from '@/state/store'
import { Editor } from './components/Editor'
import { StartScreen } from './components/StartScreen'

export function App() {
  const screen = useEditor((s) => s.screen)
  const busy = useEditor((s) => s.busy)

  useEffect(() => {
    // Stop Safari's own pinch-zoom of the whole page; we zoom the photo instead.
    const stop = (e: Event) => e.preventDefault()
    document.addEventListener('gesturestart', stop)
    document.addEventListener('gesturechange', stop)
    return () => {
      document.removeEventListener('gesturestart', stop)
      document.removeEventListener('gesturechange', stop)
    }
  }, [])

  return (
    <>
      {screen === 'start' ? <StartScreen /> : <Editor />}
      {busy && (
        <div className="busy">
          <div className="spinner" />
          <span>{busy}</span>
        </div>
      )}
    </>
  )
}
