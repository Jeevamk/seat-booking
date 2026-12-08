import { useEffect, useRef } from 'react'
import { Check } from './icons'

// A short message at the bottom of the screen that hides itself after 4s.
export default function Toast({ message, onDone }) {
  // Keep the latest onDone in a ref, so a parent re-render (which creates a
  // new function) does not restart the 4 second timer.
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  useEffect(() => {
    const timer = setTimeout(() => onDoneRef.current(), 4000)
    return () => clearTimeout(timer) // cleanup: runs if the toast goes away early
  }, [message])

  return (
    <div
      role="status"
      className="fixed bottom-7 left-1/2 z-10 flex max-w-[calc(100%-48px)] -translate-x-1/2 animate-toast-in items-center gap-2.5 rounded-[14px] bg-accent px-4.5 py-3.5 text-sm font-semibold text-bg shadow-[0_20px_40px_-16px_rgba(0,0,0,0.6)]"
    >
      <Check />
      {message}
    </div>
  )
}
