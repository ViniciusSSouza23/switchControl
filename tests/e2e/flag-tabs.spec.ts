import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function expectSelectedTab(page: Page, label: string) {
  const navigation = page.getByRole('navigation', { name: 'Detalhes da flag' })
  await expect(navigation.locator('a[aria-current="page"]')).toHaveText([label])
  const underlined = await navigation.locator('a').evaluateAll((links) =>
    links
      .filter((link) => {
        const style = getComputedStyle(link)
        return (
          Number.parseFloat(style.borderBottomWidth) > 0 &&
          !['transparent', 'rgba(0, 0, 0, 0)'].includes(style.borderBottomColor)
        )
      })
      .map((link) => link.textContent?.trim()),
  )
  expect(underlined, 'Somente a aba aberta deve ter o sublinhado de seleção').toEqual([label])
}

test('destaca somente a aba aberta ao navegar, recarregar e usar o histórico', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Usuário', { exact: true }).fill('admin')
  await page.getByLabel('Senha', { exact: true }).fill('demo-flags')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page).toHaveURL('/dashboard')
  await page.goto('/projects/ecommerce/flags')
  await page.getByRole('link', { name: 'Pagamento Bemobi', exact: true }).click()
  await expect(page).toHaveURL(/\/flags\/[^/?]+$/)
  const path = new URL(page.url()).pathname
  await expectSelectedTab(page, 'Visão geral')
  const navigation = page.getByRole('navigation', { name: 'Detalhes da flag' })
  for (const label of ['Ambientes', 'Segmentação', 'Rollout', 'Histórico', 'Integração']) {
    await navigation.getByRole('link', { name: label, exact: true }).click()
    await expectSelectedTab(page, label)
  }
  await page.goBack()
  await expectSelectedTab(page, 'Histórico')
  await page.goForward()
  await expectSelectedTab(page, 'Integração')
  await page.reload()
  await expectSelectedTab(page, 'Integração')
  await page.goto(path + '?tab=environments')
  await expectSelectedTab(page, 'Ambientes')
  await page.goto(path + '?tab=inexistente')
  await expectSelectedTab(page, 'Visão geral')
})
