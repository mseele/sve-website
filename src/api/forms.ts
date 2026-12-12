import type { MembershipApplication } from '@/types'
import { BACKEND_API } from 'astro:env/client'

export const GENERIC_ERROR_MESSAGE =
  'Es ist ein Fehler aufgetreten. Bitte versuche es später noch einmal.'

/**
 * The backend answers validation failures (ValidationError → 400,
 * ConflictError → 409) with the user-facing German message as a plain-text
 * body. 5xx bodies are internal/English, so fall back to the generic
 * message there.
 */
export async function backendErrorMessage(response: Response): Promise<string> {
  if (response.ok || response.status < 400 || response.status >= 500) {
    return GENERIC_ERROR_MESSAGE
  }
  try {
    const message = (await response.text()).trim()
    return message.length > 0 && message.length <= 500 ? message : GENERIC_ERROR_MESSAGE
  } catch {
    return GENERIC_ERROR_MESSAGE
  }
}

export async function sendContactMessage(
  recipient: string,
  name: string,
  email: string,
  phone: string | undefined,
  message: string,
  token: string,
): Promise<Response> {
  const url = `${BACKEND_API}/contact/message`
  return fetch(url, {
    method: 'POST',
    body: JSON.stringify({
      type: 'General',
      to: recipient,
      name: name.trim(),
      email: email.trim(),
      phone: phone ? phone.trim() : undefined,
      message: message.trim(),
      token,
    }),
    headers: {
      'Content-Type': 'application/json',
    },
  })
}

export async function manageSubscription(
  subscribe: boolean,
  email: string,
  general: boolean,
  fitness: boolean,
  events: boolean,
  token: string,
): Promise<Response> {
  const url = `${BACKEND_API}/news/${subscribe ? 'subscribe' : 'unsubscribe'}`
  return fetch(url, {
    method: 'POST',
    body: JSON.stringify({ email, types: newsTypes(general, fitness, events), token }),
    headers: {
      'Content-Type': 'application/json',
    },
  })
}

function newsTypes(general: boolean, fitness: boolean, events: boolean) {
  const types: string[] = []
  if (general) types.push('General')
  if (fitness) types.push('Fitness')
  if (events) types.push('Events')
  return types
}

export async function membershipApplication(
  payload: MembershipApplication,
  token: string,
): Promise<Response> {
  return fetch(`${BACKEND_API}/membership/application`, {
    method: 'POST',
    body: JSON.stringify({ ...payload, token }),
    headers: {
      'Content-Type': 'application/json',
    },
  })
}
