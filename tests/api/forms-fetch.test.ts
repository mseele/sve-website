import { describe, expect, it } from 'vitest'
import { http, HttpResponse } from 'msw'
import {
  GENERIC_ERROR_MESSAGE,
  backendErrorMessage,
  manageSubscription,
  membershipApplication,
  sendContactMessage,
} from '@/api/forms'
import { server } from '../mocks/server'
import { BACKEND_API } from '../mocks/backend'
import {
  CONTACT_MESSAGE_URL,
  NEWS_SUBSCRIBE_URL,
  NEWS_UNSUBSCRIBE_URL,
} from '../mocks/handlers/forms'

const MEMBERSHIP_APPLICATION_URL = `${BACKEND_API}/membership/application`

describe('sendContactMessage — mutating POST contact route', () => {
  it('asserts request shape: URL, POST, Content-Type application/json, body shape {type, to, name, email, phone, message, token}', async () => {
    let capturedMethod: string | undefined = undefined
    let capturedContentType: string | null = null
    let capturedUrl: string | undefined = undefined
    let capturedBody: any = undefined
    server.use(
      http.post(CONTACT_MESSAGE_URL, async ({ request }) => {
        capturedMethod = request.method
        capturedContentType = request.headers.get('Content-Type')
        capturedUrl = request.url
        capturedBody = await request.json()
        return HttpResponse.json({ success: true, message: 'sent' })
      }),
    )

    const response = await sendContactMessage(
      'vorstand@sv-eutingen.de',
      '  Max Mustermann  ',
      '  max@example.org  ',
      ' 0176 1234567 ',
      '  Hallo Welt  ',
      'captcha-token',
    )

    expect(response.ok).toBe(true)
    expect(capturedMethod).toBe('POST')
    expect(new URL(capturedUrl!).pathname).toBe('/api/contact/message')
    expect(capturedContentType).toBe('application/json')
    expect(capturedBody).toEqual({
      type: 'General',
      to: 'vorstand@sv-eutingen.de',
      name: 'Max Mustermann',
      email: 'max@example.org',
      phone: '0176 1234567',
      message: 'Hallo Welt',
      token: 'captcha-token',
    })
  })

  it('omits phone (sets it undefined) when the caller passes `undefined`', async () => {
    let capturedBody: any
    server.use(
      http.post(CONTACT_MESSAGE_URL, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ success: true })
      }),
    )

    await sendContactMessage('recip', 'Max', 'max@example.org', undefined, 'msg', 'tok')

    expect(capturedBody).toEqual({
      type: 'General',
      to: 'recip',
      name: 'Max',
      email: 'max@example.org',
      phone: undefined,
      message: 'msg',
      token: 'tok',
    })
  })

  it('returns the raw 2xx Response (caller proceeds with response.ok)', async () => {
    server.use(http.post(CONTACT_MESSAGE_URL, () => HttpResponse.json({ success: true })))

    const response = await sendContactMessage('to', 'n', 'e', undefined, 'm', 't')
    expect(response.ok).toBe(true)
    expect(response.status).toBe(200)
  })

  it('failure path: returns the raw non-2xx Response without throwing', async () => {
    server.use(
      http.post(CONTACT_MESSAGE_URL, () =>
        HttpResponse.json({ message: 'invalid' }, { status: 422 }),
      ),
    )

    const response = await sendContactMessage('to', 'n', 'e', undefined, 'm', 't')
    expect(response.ok).toBe(false)
    expect(response.status).toBe(422)
  })

  it('failure path: 500 also surfaces as raw Response', async () => {
    server.use(http.post(CONTACT_MESSAGE_URL, () => HttpResponse.json({}, { status: 500 })))
    const response = await sendContactMessage('to', 'n', 'e', undefined, 'm', 't')
    expect(response.ok).toBe(false)
    expect(response.status).toBe(500)
  })
})

describe('membershipApplication — mutating POST membership route', () => {
  it('returns the raw 2xx Response (caller proceeds with response.ok)', async () => {
    server.use(http.post(MEMBERSHIP_APPLICATION_URL, () => HttpResponse.json({ success: true })))

    const response = await membershipApplication({}, 'token')
    expect(response.ok).toBe(true)
    expect(response.status).toBe(200)
  })

  it('failure path: returns the raw 4xx Response so the caller can read the body', async () => {
    // the backend answers validation failures with a plain-text German body
    server.use(
      http.post(MEMBERSHIP_APPLICATION_URL, () =>
        HttpResponse.text(
          'Bitte gib für Tina ein gültiges Geburtsdatum im Format TT.MM.JJJJ ein.',
          { status: 400 },
        ),
      ),
    )

    const response = await membershipApplication({}, 'token')
    expect(response.ok).toBe(false)
    expect(response.status).toBe(400)
    expect(await response.text()).toBe(
      'Bitte gib für Tina ein gültiges Geburtsdatum im Format TT.MM.JJJJ ein.',
    )
  })
})

describe('backendErrorMessage — user-facing message for a backend Response', () => {
  const VALIDATION_MESSAGE =
    'Bitte gib für Tina ein gültiges Geburtsdatum im Format TT.MM.JJJJ ein.'

  it('returns the plain-text body of a 400 response (backend ValidationError)', async () => {
    const response = new Response(VALIDATION_MESSAGE, { status: 400 })
    expect(await backendErrorMessage(response)).toBe(VALIDATION_MESSAGE)
  })

  it('returns the plain-text body of a 409 response (backend ConflictError)', async () => {
    const response = new Response('Du bist bereits Mitglied.', { status: 409 })
    expect(await backendErrorMessage(response)).toBe('Du bist bereits Mitglied.')
  })

  it('falls back to the generic message for a 5xx response (body is internal/English)', async () => {
    const response = new Response('An internal error occurred. Please try again later.', {
      status: 500,
    })
    expect(await backendErrorMessage(response)).toBe(GENERIC_ERROR_MESSAGE)
  })

  it('falls back to the generic message when the 4xx body is empty', async () => {
    const response = new Response('', { status: 400 })
    expect(await backendErrorMessage(response)).toBe(GENERIC_ERROR_MESSAGE)
  })

  it('falls back to the generic message when reading the body fails', async () => {
    const response = new Response('irrelevant', { status: 400 })
    response.text = () => Promise.reject(new Error('network interrupted'))
    expect(await backendErrorMessage(response)).toBe(GENERIC_ERROR_MESSAGE)
  })

  it('falls back to the generic message for an oversized 4xx body', async () => {
    const response = new Response('x'.repeat(1000), { status: 400 })
    expect(await backendErrorMessage(response)).toBe(GENERIC_ERROR_MESSAGE)
  })

  it('falls back to the generic message for a successful response', async () => {
    const response = new Response('{"success":true}')
    expect(await backendErrorMessage(response)).toBe(GENERIC_ERROR_MESSAGE)
  })

  it('exposes the generic message as a constant for callers', () => {
    expect(GENERIC_ERROR_MESSAGE).toBe(
      'Es ist ein Fehler aufgetreten. Bitte versuche es später noch einmal.',
    )
  })
})

describe('manageSubscription — mutating POST news route', () => {
  it('asserts request shape for subscribe=true: URL, POST, Content-Type, body {email, types, token}', async () => {
    let capturedMethod: string | undefined = undefined
    let capturedContentType: string | null = null
    let capturedUrl: string | undefined = undefined
    let capturedBody: any = undefined
    server.use(
      http.post(NEWS_SUBSCRIBE_URL, async ({ request }) => {
        capturedMethod = request.method
        capturedContentType = request.headers.get('Content-Type')
        capturedUrl = request.url
        capturedBody = await request.json()
        return HttpResponse.json({ success: true })
      }),
    )

    const response = await manageSubscription(
      true,
      'subscriber@example.org',
      true,
      false,
      true,
      'token-7',
    )

    expect(response.ok).toBe(true)
    expect(capturedMethod).toBe('POST')
    expect(capturedContentType).toBe('application/json')
    expect(new URL(capturedUrl!).pathname).toBe('/api/news/subscribe')
    expect(capturedBody).toEqual({
      email: 'subscriber@example.org',
      types: ['General', 'Events'],
      token: 'token-7',
    })
  })

  it('asserts request shape for subscribe=false: POST /news/unsubscribe', async () => {
    let capturedUrl: string | undefined = undefined
    let capturedBody: any
    server.use(
      http.post(NEWS_UNSUBSCRIBE_URL, async ({ request }) => {
        capturedUrl = request.url
        capturedBody = await request.json()
        return HttpResponse.json({ success: true })
      }),
    )

    const response = await manageSubscription(
      false,
      'unsub@example.org',
      true,
      true,
      true,
      'token-9',
    )

    expect(response.ok).toBe(true)
    expect(new URL(capturedUrl!).pathname).toBe('/api/news/unsubscribe')
    expect(capturedBody).toEqual({
      email: 'unsub@example.org',
      types: ['General', 'Fitness', 'Events'],
      token: 'token-9',
    })
  })

  it('emits an empty `types` array when no category is selected', async () => {
    let capturedBody: any
    server.use(
      http.post(NEWS_SUBSCRIBE_URL, async ({ request }) => {
        capturedBody = await request.json()
        return HttpResponse.json({ success: true })
      }),
    )

    await manageSubscription(true, 'e@example.org', false, false, false, 'tok')
    expect(capturedBody).toEqual({ email: 'e@example.org', types: [], token: 'tok' })
  })

  it('returns the raw 2xx Response', async () => {
    server.use(http.post(NEWS_SUBSCRIBE_URL, () => HttpResponse.json({ success: true })))
    const response = await manageSubscription(true, 'e', true, false, false, 'tok')
    expect(response.ok).toBe(true)
    expect(response.status).toBe(200)
  })

  it('failure path: returns the raw 4xx Response without throwing (subscribe path)', async () => {
    server.use(
      http.post(NEWS_SUBSCRIBE_URL, () => HttpResponse.json({ message: 'bad' }, { status: 400 })),
    )
    const response = await manageSubscription(true, 'e', true, false, false, 'tok')
    expect(response.ok).toBe(false)
    expect(response.status).toBe(400)
  })

  it('failure path: returns the raw 5xx Response without throwing (unsubscribe path)', async () => {
    server.use(http.post(NEWS_UNSUBSCRIBE_URL, () => HttpResponse.json({}, { status: 503 })))
    const response = await manageSubscription(false, 'e', true, false, false, 'tok')
    expect(response.ok).toBe(false)
    expect(response.status).toBe(503)
  })
})
