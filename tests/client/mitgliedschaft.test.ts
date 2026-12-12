import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http, HttpResponse } from 'msw'
import type { VanillaHCaptchaWebComponent } from '@hcaptcha/vanilla-hcaptcha'
import { init } from '@/client/mitgliedschaft'
import { server } from '../mocks/server'
import { BACKEND_API } from '../mocks/backend'

const MEMBERSHIP_APPLICATION_URL = `${BACKEND_API}/membership/application`
const CAPTCHA_TOKEN = 'test-captcha-token'

/**
 * The backend parses every birthday strictly as DD.MM.YYYY (sve-backend
 * `dvh::parse_birthday` rejects anything else with a 400). The birthday
 * inputs are `<input type="date">`, so their raw value is ISO YYYY-MM-DD —
 * these tests pin the wire format the form sends to the backend.
 */
const ISO_BIRTHDAY = '2015-04-12'
const GERMAN_BIRTHDAY = '12.04.2015'
const FAMILY_ISO_BIRTHDAY = '2018-05-03'
const FAMILY_GERMAN_BIRTHDAY = '03.05.2018'
const IBAN_WITH_SPACES = 'DE89 3704 0044 0532 0130 00'
const IBAN_ELECTRONIC = 'DE89370400440532013000'

interface CapturedBody {
  newsletter?: boolean
  membership_type?: string
  gender?: string
  first_name?: string
  last_name?: string
  street?: string
  zipcode?: string
  city?: string
  email?: string
  phone?: string
  birthday?: string
  iban?: string
  account_owner?: string
  family_members?: { first_name: string; last_name: string; birthday: string }[]
  token?: string
}

function input(id: string, attributes: Record<string, string> = {}): HTMLInputElement {
  const element = document.createElement('input')
  element.id = id
  element.type = 'text'
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, value)
  }
  return element
}

function checkbox(name: string): HTMLInputElement {
  const element = document.createElement('input')
  element.type = 'checkbox'
  element.name = name
  return element
}

function button(id: string): HTMLButtonElement {
  const element = document.createElement('button')
  element.id = id
  element.type = 'button'
  return element
}

/** Minimal mirror of the DOM structure the membership page script binds to. */
function buildForm(): void {
  document.body.innerHTML = ''

  const wrapper = document.createElement('div')
  const titleParent = document.createElement('div')
  const title = document.createElement('h3')
  title.id = 'title'
  titleParent.appendChild(title)
  wrapper.appendChild(titleParent)

  const form = document.createElement('div')
  form.id = 'form'

  const captcha = document.createElement('div') as unknown as VanillaHCaptchaWebComponent
  captcha.id = 'captcha'
  captcha.executeAsync = vi.fn(async () => ({ response: CAPTCHA_TOKEN }))
  captcha.reset = vi.fn()
  form.appendChild(captcha)

  // 1. Step: membership type
  const type = document.createElement('div')
  type.id = 'type'
  type.appendChild(checkbox('Youth'))
  type.appendChild(checkbox('Family'))
  type.appendChild(button('next'))
  form.appendChild(type)

  // 2. Step: personal data
  const personal = document.createElement('div')
  personal.id = 'personal'
  personal.classList.add('hidden')
  const salutation = document.createElement('select')
  salutation.id = 'salutation'
  for (const value of ['', 'Frau', 'Herr']) {
    const option = document.createElement('option')
    option.value = value
    salutation.appendChild(option)
  }
  personal.appendChild(salutation)
  personal.appendChild(input('firstname'))
  personal.appendChild(input('lastname'))
  personal.appendChild(input('street'))
  personal.appendChild(input('zipcode'))
  personal.appendChild(input('city'))
  personal.appendChild(input('email', { type: 'email' }))
  personal.appendChild(input('phone', { type: 'tel' }))
  personal.appendChild(input('birthday', { type: 'date' }))

  const familiyMembers = document.createElement('div')
  familiyMembers.id = 'familiy_members'
  familiyMembers.classList.add('hidden')
  familiyMembers.appendChild(button('add_familiy_member'))
  for (const initialClass of ['grid', 'hidden']) {
    const familiyMember = document.createElement('div')
    familiyMember.id = 'familiy_member'
    familiyMember.classList.add(initialClass)
    familiyMember.appendChild(input('family_member_firstname'))
    familiyMember.appendChild(input('family_member_lastname'))
    familiyMember.appendChild(input('family_member_birthday', { type: 'date' }))
    familiyMembers.appendChild(familiyMember)
  }
  personal.appendChild(familiyMembers)
  personal.appendChild(button('previous'))
  personal.appendChild(button('next'))
  form.appendChild(personal)

  // 3. Step: payment data
  const payment = document.createElement('div')
  payment.id = 'payment'
  payment.classList.add('hidden')
  payment.appendChild(input('iban'))
  payment.appendChild(input('account_owner'))
  const approvePayment = checkbox('approve_payment')
  approvePayment.id = 'approve_payment'
  payment.appendChild(approvePayment)
  payment.appendChild(button('previous'))
  payment.appendChild(button('next'))
  form.appendChild(payment)

  // 4. Step: summary
  const summary = document.createElement('div')
  summary.id = 'summary'
  summary.classList.add('hidden')
  for (const id of ['membership_type', 'birthday']) {
    const display = document.createElement('div')
    display.id = id
    summary.appendChild(display)
  }
  const newsletter = checkbox('newsletter')
  newsletter.id = 'newsletter'
  summary.appendChild(newsletter)
  const approveMembership = checkbox('approve_membership')
  approveMembership.id = 'approve_membership'
  summary.appendChild(approveMembership)
  summary.appendChild(button('previous'))
  summary.appendChild(button('next'))
  form.appendChild(summary)

  const success = document.createElement('div')
  success.id = 'success'
  success.classList.add('hidden')
  form.appendChild(success)

  wrapper.appendChild(form)
  document.body.appendChild(wrapper)
}

function setValue(id: string, value: string): void {
  const element = document.querySelector<HTMLInputElement>(`#${id}`)
  if (element) {
    element.value = value
  }
}

function check(id: string): void {
  const element = document.querySelector<HTMLInputElement>(`#${id}`)
  if (element) {
    element.checked = true
  }
}

function next(container: string): void {
  document.querySelector<HTMLButtonElement>(`#${container} button#next`)?.click()
}

function fillPersonalData(): void {
  setValue('salutation', 'Frau')
  setValue('firstname', 'Tina')
  setValue('lastname', 'Mast')
  setValue('street', 'Marktstr. 84')
  setValue('zipcode', '72184')
  setValue('city', 'Eutingen')
  setValue('email', 'tina@example.org')
  setValue('phone', '0151 2345678')
  setValue('birthday', ISO_BIRTHDAY)
}

function fillPaymentData(): void {
  setValue('iban', IBAN_WITH_SPACES)
  setValue('account_owner', 'Tina Mast')
  check('approve_payment')
}

async function submitForm(
  membershipType: string,
  responseBuilder: () => Response = () => HttpResponse.json({ success: true }),
): Promise<CapturedBody> {
  let captured: unknown = undefined
  server.use(
    http.post(MEMBERSHIP_APPLICATION_URL, async ({ request }) => {
      captured = await request.json()
      return responseBuilder()
    }),
  )

  const typeCheckbox = document.querySelector<HTMLInputElement>(
    `#type input[name="${membershipType}"]`,
  )
  if (typeCheckbox) {
    typeCheckbox.checked = true
  }
  next('type')

  fillPersonalData()
  next('personal')

  fillPaymentData()
  next('payment')

  check('approve_membership')
  next('summary')

  await vi.waitFor(() => {
    if (captured === undefined) {
      throw new Error('membership application request was not sent')
    }
  })
  return captured as CapturedBody
}

describe('mitgliedschaft form — membership application payload', () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {})
    buildForm()
    init()
  })

  it('sends the applicant birthday in DD.MM.YYYY as the backend requires', async () => {
    const body = await submitForm('Youth')

    expect(body.birthday).toBe(GERMAN_BIRTHDAY)
    expect(body.membership_type).toBe('Youth')
    expect(body.gender).toBe('weiblich')
    expect(body.first_name).toBe('Tina')
    expect(body.last_name).toBe('Mast')
    expect(body.iban).toBe(IBAN_ELECTRONIC)
    expect(body.newsletter).toBe(false)
    expect(body.family_members).toBeUndefined()
    expect(body.token).toBe(CAPTCHA_TOKEN)
  })

  it('sends family member birthdays in DD.MM.YYYY as the backend requires', async () => {
    setValue('family_member_firstname', 'Emma')
    setValue('family_member_lastname', 'Mast')
    setValue('family_member_birthday', FAMILY_ISO_BIRTHDAY)

    const body = await submitForm('Family')

    expect(body.membership_type).toBe('Family')
    expect(body.family_members).toEqual([
      { first_name: 'Emma', last_name: 'Mast', birthday: FAMILY_GERMAN_BIRTHDAY },
    ])
  })

  it('still shows the summary birthday as DD.MM.YYYY for the user', () => {
    const typeCheckbox = document.querySelector<HTMLInputElement>('#type input[name="Youth"]')
    if (typeCheckbox) {
      typeCheckbox.checked = true
    }
    next('type')

    fillPersonalData()
    next('personal')

    fillPaymentData()
    next('payment')

    expect(document.querySelector<HTMLDivElement>('#summary #birthday')?.textContent).toBe(
      GERMAN_BIRTHDAY,
    )
  })

  it('shows the backend validation message in the toast instead of the generic error', async () => {
    const VALIDATION_MESSAGE =
      'Bitte gib für Tina ein gültiges Geburtsdatum im Format TT.MM.JJJJ ein.'

    const notifications: { title: string; message: string; error: boolean }[] = []
    document.addEventListener('show-notification', (event) => {
      notifications.push((event as CustomEvent).detail)
    })

    await submitForm('Youth', () => HttpResponse.text(VALIDATION_MESSAGE, { status: 400 }))

    expect(notifications).toHaveLength(1)
    expect(notifications[0]?.title).toBe('Mitgliedschaft')
    expect(notifications[0]?.message).toBe(VALIDATION_MESSAGE)
    expect(notifications[0]?.error).toBe(true)
    expect(document.querySelector<HTMLDivElement>('#success')?.classList.contains('hidden')).toBe(
      true,
    )
  })
})
