export interface Answer { ok: boolean, taken: boolean }

/** Adds an address to the waiting list. 409 means it is already there. */
export async function save(email: string): Promise<Answer> {
  const res = await fetch('/api/signups', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email }),
  })
  return { ok: res.ok, taken: res.status === 409 }
}
