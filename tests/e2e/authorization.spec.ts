import { expect, test } from '@playwright/test'

const api = 'http://127.0.0.1:4410/api/v1'
const profiles = [
  { username: 'admin', operational: true, audit: true, administrative: true, toggle: true },
  { username: 'lead', operational: true, audit: true, administrative: false, toggle: true },
  { username: 'dev', operational: true, audit: false, administrative: false, toggle: true },
  { username: 'qa', operational: false, audit: false, administrative: false, toggle: true },
  { username: 'viewer', operational: false, audit: false, administrative: false, toggle: false },
]

for (const profile of profiles) {
  test('reflete as permissões e protege URLs para ' + profile.username, async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Usuário', { exact: true }).fill(profile.username)
    await page.getByLabel('Senha', { exact: true }).fill('demo-flags')
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await expect(page).toHaveURL(profile.audit ? '/dashboard' : '/projects')
    const nav = page.getByRole('navigation', { name: 'Navegação principal' })
    await expect(nav.getByRole('link', { name: 'Auditoria', exact: true })).toHaveCount(profile.audit ? 1 : 0)
    await expect(nav.getByRole('link', { name: 'Usuários', exact: true })).toHaveCount(profile.administrative ? 1 : 0)
    await page.goto('/audit')
    await expect(page).toHaveURL(profile.audit ? '/audit' : '/projects')
    await page.goto('/users')
    await expect(page).toHaveURL(profile.administrative ? '/users' : profile.audit ? '/dashboard' : '/projects')
    await page.goto('/projects')
    await expect(page.getByRole('button', { name: 'Novo projeto', exact: true })).toHaveCount(profile.operational ? 1 : 0)
    await page.goto('/projects/ecommerce')
    await expect(page.getByRole('button', { name: 'Editar projeto', exact: true })).toHaveCount(profile.operational ? 1 : 0)
    await page.goto('/projects/ecommerce/environments')
    await expect(page.getByRole('button', { name: 'Novo ambiente', exact: true })).toHaveCount(profile.operational ? 1 : 0)
    await page.goto('/projects/ecommerce/flags')
    await expect(page.getByRole('button', { name: 'Nova flag', exact: true })).toHaveCount(profile.operational ? 1 : 0)
    await expect(page.getByRole('switch', { name: /bemobi-payment em/ })).toHaveCount(profile.toggle ? 1 : 0)
    await page.getByRole('link', { name: 'Pagamento Bemobi', exact: true }).click()
    await expect(page).toHaveURL(/\/flags\/[^/?]+$/)
    const flagPath = new URL(page.url()).pathname
    await expect(page.getByRole('button', { name: 'Editar flag', exact: true })).toHaveCount(profile.operational ? 1 : 0)
    await page.goto(flagPath + '?tab=history')
    const tabs = page.getByRole('navigation', { name: 'Detalhes da flag' })
    await expect(tabs.getByRole('link', { name: 'Histórico', exact: true })).toHaveCount(profile.audit ? 1 : 0)
    await page.goto(flagPath + '?tab=environments')
    const enabled = page.getByRole('checkbox', { name: 'Habilitada neste ambiente', exact: true })
    if (profile.toggle) await expect(enabled).toBeEnabled()
    else await expect(enabled).toBeDisabled()
    if (profile.operational) await expect(page.getByLabel('Valor ativo')).toBeEditable()
    else await expect(page.getByLabel('Valor ativo')).toHaveAttribute('readonly', '')
    await page.goto('/settings')
    await expect(page.getByRole('heading', { name: 'Simular evento', exact: true })).toHaveCount(profile.administrative ? 1 : 0)
  })
}

test('QA altera exclusivamente a ativação e a sessão perde acesso após rebaixamento', async ({ page, request }) => {
  const adminLogin = await request.post(api + '/auth/login', { data: { username: 'admin', password: 'demo-flags' } })
  expect(adminLogin.ok()).toBe(true)
  const created = await request.post(api + '/users', { data: {
    username: 'qa-session-e2e', name: 'QA sessão', role: 'QA', password: 'demo-flags', reason: 'Teste de sessão ativa',
  } })
  expect(created.status()).toBe(201)
  const account = await created.json()
  await page.goto('/login')
  await page.getByLabel('Usuário', { exact: true }).fill(account.username)
  await page.getByLabel('Senha', { exact: true }).fill('demo-flags')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page).toHaveURL('/projects')
  await page.goto('/projects/ecommerce/flags')
  await page.getByRole('link', { name: 'Pagamento Bemobi', exact: true }).click()
  await expect(page).toHaveURL(/\/flags\/[^/?]+$/)
  const flagId = new URL(page.url()).pathname.split('/').at(-1)
  await page.getByRole('navigation', { name: 'Detalhes da flag' }).getByRole('link', { name: 'Ambientes', exact: true }).click()
  const enabled = page.getByRole('checkbox', { name: 'Habilitada neste ambiente', exact: true })
  const original = await enabled.isChecked()
  await page.getByText('Habilitada neste ambiente', { exact: true }).click()
  await page.getByRole('button', { name: 'Salvar ativação', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Motivo da alteração').fill('QA altera somente o estado')
  await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(enabled).toBeChecked({ checked: !original })
  const forbidden = await page.request.patch(api + '/flags/' + flagId + '/environments/UAT3/status', { data: { enabled: original, rollout: 90, reason: 'Tentativa de metadados' } })
  expect(forbidden.status()).toBe(400)
  const downgrade = await request.patch(api + '/users/' + account.id + '/role', { data: { role: 'VIEWER', reason: 'Revogar acesso durante a sessão' } })
  expect(downgrade.status()).toBe(200)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page).toHaveURL('/login')
  expect((await page.request.get(api + '/auth/me')).status()).toBe(401)
  await page.getByLabel('Usuário', { exact: true }).fill(account.username)
  await page.getByLabel('Senha', { exact: true }).fill('demo-flags')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page).toHaveURL('/projects')
  expect((await page.request.patch(api + '/flags/' + flagId + '/environments/UAT3/status', { data: { enabled: original, reason: 'Escrita como Viewer' } })).status()).toBe(403)
  expect((await request.patch(api + '/flags/' + flagId + '/environments/UAT3/status', { data: { enabled: original, reason: 'Restaurar estado após o teste' } })).status()).toBe(200)
})
