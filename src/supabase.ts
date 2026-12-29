import { emptyBoard, isBoard, uid, type Board } from './board'
import type { SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
// Local browser tests must never write to a configured Supabase project.
export const cloud = import.meta.env.MODE !== 'preview-local' && Boolean(url || key)
const localKey = 'playbook.board.v1'
const conflict = 'Another tab changed this board. Reload the latest version before editing.'

type Guest = { client: SupabaseClient; owner: string }
let pending: Promise<Guest> | undefined
let client: SupabaseClient | undefined

async function signIn(): Promise<Guest> {
  if (!url?.startsWith('https://') || !key?.startsWith('sb_publishable_')) {
    throw Error('Check the Supabase URL and publishable key in .env.local, then restart Vite.')
  }

  // Keep local preview independent of the Supabase library.
  const { createClient } = await import('@supabase/supabase-js')
  client ??= createClient(url, key, { auth: { detectSessionInUrl: false } })
  const saved = await client.auth.getSession()
  if (saved.error) throw Error('Could not restore your guest session. Try again.')
  const session = saved.data.session
  if (session) {
    const owner = session.user.id
    if (!session.user.is_anonymous) return { client, owner }

    // A deleted guest's token can still read an empty snapshot until the token expires.
    // Only a confirmed missing user should trigger replacement. Network errors must not.
    const check = await client.auth.getUser(session.access_token)
    if (check.error?.code !== 'user_not_found') return { client, owner }
    const current = await client.auth.getSession()
    if (current.error || current.data.session?.user.id !== owner) throw Error('Your session changed. Refresh Playbook.')
  }

  const { data, error } = await client.auth.signInAnonymously()
  if (error || !data.session) {
    throw Error('Guest sign-in failed. Check your connection and whether anonymous sign-ins are enabled.')
  }
  const owner = data.session.user.id
  if (session) {
    // Verify the replacement can save before opening the board.
    const payload = { ...emptyBoard(), revision: uid() }
    const result = await client.rpc('save_playbook', {
      expected_owner: owner, previous_revision: null, payload,
    })
    if (result.error || result.data !== payload.revision) {
      throw Error('Could not initialize the new guest board. Refresh to retry.')
    }
  }
  return { client, owner }
}

async function call(name: 'load_playbook' | 'save_playbook' | 'playbook_access' | 'playbook_revoke', args: Record<string, unknown> = {}) {
  // React may run the startup effect twice. Share one sign-in across both calls.
  pending ??= signIn().catch(error => {
    pending = undefined
    throw error
  })
  const { client, owner } = await pending
  const session = await client.auth.getSession()
  if (session.error || session.data.session?.user.id !== owner) {
    throw Error('Your guest session changed. Refresh the page to load your board.')
  }
  const { data, error } = await client.rpc(name, { ...args, expected_owner: owner })
  if (error) {
    // Fresh name-only installations have no legacy membership functions.
    if (name === 'playbook_access' && error.code === 'PGRST202') return { members: [] }
    if (error.code === '23503' && error.message.includes('playbook_boards_user_id_fkey')) {
      throw Error('The board owner is missing in Supabase. Refresh Playbook to verify the guest session. Do not clear browser data.')
    }
    if (error.message.includes('stale_board')) throw Error(conflict)
    if (error.message.includes('schema cache')) throw Error('The board tables are missing. Check the Supabase setup in the README.')
    const code = /^[A-Z0-9]{5,12}$/.test(error.code ?? '') ? error.code : 'no code'
    const operation = {
      save_playbook: 'Save board', load_playbook: 'Load board',
      playbook_access: 'Check previous invites', playbook_revoke: 'Remove invite',
    }[name]
    const reasons: Record<string, string> = {
      '42501': 'Database permission denied.',
      '23503': 'A referenced record is missing.',
      '23505': 'A record with this ID already exists.',
      '23514': 'A value failed a database check.',
      '23502': 'A required value is missing.',
      '42703': 'A database column is missing.',
      '42P01': 'A database table is missing.',
      '42702': 'A database column reference is ambiguous.',
      '22P02': 'A value has the wrong format.',
      'PGRST301': 'Refresh the page to renew your session.',
    }
    const detail = ['session_changed','invalid_board','unknown_column','invalid_column','invalid_revision'].find(key => error.message.includes(key))
    const reason = detail?.replaceAll('_', ' ') ?? reasons[code] ??
      (code === 'no code' ? 'Check your connection and try again.' : 'Supabase rejected the request.')
    throw Error(operation + ' failed (' + name + ' / ' + code + '). ' + reason)
  }
  return data
}

export async function loadBoard(): Promise<Board> {
  let data: unknown
  if (cloud) {
    data = await call('load_playbook')
  } else {
    const raw = localStorage.getItem(localKey)
    if (raw === null) return emptyBoard()
    try {
      data = JSON.parse(raw)
    } catch {
      throw Error('The local board could not be read. Your saved data is unchanged.')
    }
  }
  if (!isBoard(data)) throw Error('The saved board could not be read. Your data has been left in place.')
  return data
}

export async function saveBoard(previous: Board, next: Board): Promise<void> {
  if (cloud) {
    const result = await call('save_playbook', { previous_revision: previous.revision, payload: next })
    if (result !== next.revision) throw Error('The server did not confirm this change. Please retry.')
    return
  }

  // Serialize local writes across tabs when Web Locks are available.
  const saveLocal = async () => {
    const saved = await loadBoard()
    if (saved.revision === next.revision) return
    if (saved.revision !== previous.revision) throw Error(conflict)
    localStorage.setItem(localKey, JSON.stringify(next))
  }
  if (navigator.locks) await navigator.locks.request(localKey, saveLocal)
  else await saveLocal()
}

// Existing projects can clean up old memberships without fetching any addresses.
export async function previousInvites(): Promise<string[]> {
  if (!cloud) return []
  const data = await call('playbook_access')
  return data.members.map((entry: { memberId: string }) => entry.memberId)
}

export async function removeInvite(memberId: string) {
  if (cloud) await call('playbook_revoke', { member_id: memberId })
}
