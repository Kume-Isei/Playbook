import { useEffect, useState, useRef } from 'react'
import { uid } from './board.ts'
import type { Board } from './board.ts'
import { loadBoard, saveBoard } from './supabase.ts'

export type Commit = (next: Board, message: string) => Promise<boolean>

function problem(e: unknown) {
  if (e instanceof DOMException) return 'Browser storage is unavailable. Check your privacy settings.'
  return e instanceof Error ? e.message : 'Check your connection and try again.'
}
export function useBoard() {
  const [board, setBoard] = useState<Board>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [attempt, setAttempt] = useState(0)
  const lock = useRef(false)
  const failed = useRef<{ next: Board; message: string } | null>(null)
  useEffect(() => {
    let active = true
    loadBoard().then(data => { if (active) setBoard(data) })
      .catch(e => { if (active) setError(problem(e)) })
    return () => { active = false }
  }, [attempt])
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(''), 3200)
    return () => clearTimeout(timer)
  }, [message])

  function reload() {
    if (lock.current) return
    failed.current = null
    setBoard(undefined)
    setError('')
    setMessage('')
    setAttempt(n => n+1)
  }
  async function persist(next: Board, text: string) {
    if (!board || lock.current) return false
    lock.current = true
    const previous = board
    setBusy(true)
    setError('')
    setMessage('')
    setBoard(next)
    try {
      await saveBoard(previous, next)
      failed.current = null
      setMessage(text)
      return true
    } catch (e) {
      // Put the card back if the save fails. I still want to be able to retry that move.
      setBoard(previous)
      failed.current = { next, message: text }
      setError(problem(e))
      return false
    } finally {
      setBusy(false)
      lock.current = false
    }
  }
  const commit: Commit = async (next, text) => {
    if (next === board) return true
    return persist({ ...next, revision: uid() }, text)
  }
  function retry() {
    if (failed.current) void persist(failed.current.next, failed.current.message)
    else reload()
  }
  return { board, busy, error, message, commit, retry, reload, clearError: () => setError('') }
}
