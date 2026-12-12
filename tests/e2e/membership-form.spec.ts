import { test, expect, assertNotification, VALID_IBAN, TEST_EMAIL } from './setup'

const VALIDATION_MESSAGE = 'Bitte gib für Max ein gültiges Geburtsdatum im Format TT.MM.JJJJ ein.'

async function fillMembershipForm(page: import('@playwright/test').Page) {
  // Step 1: membership type.
  await page.locator('#AdultActive').check()
  await page.locator('#type button#next').click()

  // Step 2: personal data.
  const personal = page.locator('#personal')
  await personal.locator('#salutation').selectOption('Herr')
  await personal.locator('#firstname').fill('Max')
  await personal.locator('#lastname').fill('Mustermann')
  await personal.locator('#street').fill('Musterstraße 1')
  await personal.locator('#zipcode').fill('12345')
  await personal.locator('#city').fill('Musterstadt')
  await personal.locator('#email').fill(TEST_EMAIL)
  await personal.locator('#phone').fill('0123456789')
  await personal.locator('#birthday').fill('1990-01-01')
  await personal.locator('button#next').click()

  // Step 3: payment data.
  const payment = page.locator('#payment')
  await payment.locator('#iban').fill(VALID_IBAN)
  await payment.locator('#account_owner').fill('Max Mustermann')
  await payment.locator('#approve_payment').check()
  await payment.locator('button#next').click()
}

test('membership form happy path', async ({ page, backend }) => {
  await page.goto('/mitgliedschaft')

  await fillMembershipForm(page)

  // Step 4: summary.
  await expect(page.locator('#summary #membership_type')).toContainText('Erwachsener Aktive')
  await expect(page.locator('#summary #firstname')).toHaveText('Max')
  await expect(page.locator('#summary #iban')).toHaveText(VALID_IBAN)

  await page.locator('#approve_membership').check()
  await page.locator('#summary button#next').click()

  // Success page is displayed.
  const success = page.locator('#form #success')
  await expect(success).toBeVisible()
  await expect(success).toContainText('Vielen Dank für Deine Mitgliedschaft')

  expect(backend.membership).toHaveLength(1)
  const payload = backend.membership[0]?.body
  expect(payload?.membership_type).toBe('AdultActive')
  expect(payload?.salutation).toBe('Herr')
  expect(payload?.first_name).toBe('Max')
  expect(payload?.email).toBe(TEST_EMAIL)
  expect(payload?.iban).toBe(VALID_IBAN.replace(/\s/g, ''))
  // the backend parses birthdays strictly as DD.MM.YYYY
  expect(payload?.birthday).toBe('01.01.1990')
  expect(payload?.token).toBe('test-token')
})

test('membership form shows the backend validation message on a 400 response', async ({
  page,
  backend,
}) => {
  // The backend answers validation failures with a plain-text German body.
  // This route is registered after the fixture route, so it takes precedence.
  await page.route('**/membership/application', (route) =>
    route.fulfill({
      status: 400,
      contentType: 'text/plain',
      body: VALIDATION_MESSAGE,
    }),
  )

  await page.goto('/mitgliedschaft')

  await fillMembershipForm(page)

  await page.locator('#approve_membership').check()
  await page.locator('#summary button#next').click()

  await assertNotification(page, 'Mitgliedschaft', VALIDATION_MESSAGE)
  // the form stays on the summary step instead of moving to the success page
  await expect(page.locator('#form #success')).toBeHidden()
  // the failure route handled the request; no application was recorded
  expect(backend.membership).toHaveLength(0)
})
