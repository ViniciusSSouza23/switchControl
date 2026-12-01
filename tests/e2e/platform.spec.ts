import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
const apiUrl = 'http://127.0.0.1:4410'

async function chooseOption(page: Page, select: Locator, label: string) {
  await select.press('Enter')
  await page.getByRole('option', { name: label, exact: true }).click()
}

test('reflete a ativação e a desativação na API e mantém outros ambientes', async ({ page, request }) => {
  const otherEnvironments = ['ST1', 'ST2', 'ST3', 'UAT1', 'UAT2', 'UAT4', 'PROD']

  async function evaluate(environment: string) {
    const result = await request.post(apiUrl + '/api/v1/evaluate', {
      headers: { 'x-client-key': 'demo-ecommerce-' + environment }, data: { project: 'ecommerce', environment },
    })
    expect(result.ok(), 'HTTP ' + result.status() + ': ' + await result.text()).toBe(true)
    return (await result.json()).flags['bemobi-payment']
  }
  const before = await Promise.all(otherEnvironments.map(evaluate))
  await page.goto('/login')
  await page.getByLabel('Usuário').fill('admin')
  await page.getByLabel('Senha').fill('demo-flags')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
  await page.getByRole('button', { name: 'Abrir menu', exact: true }).click()
  await page.getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('link', { name: 'Projetos', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Menu principal' })).not.toBeVisible()
  await page.getByRole('link', { name: 'E-commerce Core', exact: true }).click()
  await expect(page).toHaveURL('/projects/ecommerce')
  await page.getByRole('navigation', { name: 'Navegação do projeto' })
    .getByRole('link', { name: 'Feature flags', exact: true }).click()
  await chooseOption(page, page.getByRole('combobox', { name: 'Ambiente', exact: true }), 'UAT3')
  expect(await evaluate('UAT3')).toBe(false)

  const toggle = page.getByRole('switch', { name: 'bemobi-payment em UAT3' })
  async function change(reason: string) {
    await toggle.press('Enter')
    await page.getByLabel('Motivo da alteração').fill(reason)
    await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await change('Ativar Bemobi no teste E2E')
  expect(await evaluate('UAT3')).toBe(true)
  await change('Desativar Bemobi no teste E2E')
  expect(await evaluate('UAT3')).toBe(false)
  await page.goto('/audit')
  await expect(page.getByText('Ativar Bemobi no teste E2E', { exact: true })).toBeVisible()
  await expect(page.getByText('Desativar Bemobi no teste E2E', { exact: true })).toBeVisible()
  expect(await Promise.all(otherEnvironments.map(evaluate))).toEqual(before)
})

test('permite ao desenvolvimento alterar apenas a ativação em ST', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Usuário').fill('dev')
  await page.getByLabel('Senha').fill('demo-flags')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL('/projects')
  await expect(page.getByRole('button', { name: 'Novo projeto' })).toBeVisible()

  await page.goto('/users')
  await expect(page).toHaveURL('/projects')

  await page.goto('/Audit/')
  await expect(page).toHaveURL('/projects')

  await page.goto('/projects/ecommerce/flags')
  await expect(page.getByRole('columnheader', { name: 'Estado · ST1' })).toBeVisible()
  await expect(page.getByRole('switch', { name: 'bemobi-payment em ST1' })).toBeChecked()
  await page.getByRole('link', { name: 'Pagamento Bemobi', exact: true }).click()
  const tabs = page.getByRole('navigation', { name: 'Detalhes da flag' })
  await expect(tabs.getByRole('link', { name: 'Histórico' })).toHaveCount(0)
  await tabs.getByRole('link', { name: 'Ambientes' }).click()

  const enabled = page.getByRole('checkbox', { name: 'Habilitada neste ambiente' })
  const save = page.getByRole('button', { name: 'Salvar ativação' })
  await expect(enabled).toBeChecked()
  await expect(page.getByLabel('Valor ativo')).toHaveAttribute('readonly', '')
  await page.getByText('Habilitada neste ambiente', { exact: true }).click()
  await expect(enabled).not.toBeChecked()
  await save.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Motivo da alteração').fill('Desativar pagamento em desenvolvimento')
  await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(save).toBeDisabled()

  await chooseOption(page, page.getByRole('combobox', { name: 'Ambiente', exact: true }), 'UAT3')
  await expect(enabled).toBeDisabled()
  await expect(save).toHaveCount(0)

  await chooseOption(page, page.getByRole('combobox', { name: 'Ambiente', exact: true }), 'ST1')
  await expect(enabled).not.toBeChecked()
})

test('permite ao administrador alterar o nível de uma conta e consultar a auditoria', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Usuário').fill('admin')
  await page.getByLabel('Senha').fill('demo-flags')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL('/dashboard')
  await page.getByRole('button', { name: 'Abrir menu', exact: true }).click()
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Usuários' }).click()

  const profile = page.getByRole('combobox', { name: 'Perfil de viewer' })
  const account = page.getByRole('row').filter({ has: profile })
  await expect(account.getByRole('cell', { name: 'Consulta', exact: true }).first()).toBeVisible()
  await chooseOption(page, profile, 'Qualidade')
  await account.getByRole('button', { name: 'Salvar', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Motivo da alteração').fill('Atribuir homologação à conta de consulta')
  await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await page.reload()
  await expect(account.getByRole('cell', { name: 'Qualidade', exact: true })).toBeVisible()
  await expect(account.getByRole('button', { name: 'Salvar', exact: true })).toBeDisabled()

  await page.goto('/audit')
  await expect(page.getByText('Atribuir homologação à conta de consulta', { exact: true })).toBeVisible()
})

test('cadastra um usuário no dashboard e entra com a nova conta', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Usuário').fill('admin')
  await page.getByLabel('Senha').fill('demo-flags')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL('/dashboard')
  await page.goto('/users')
  await page.getByRole('button', { name: 'Novo usuário' }).click()

  const password = 'Senha de teste 123!'
  const registration = page.getByRole('form', { name: 'Cadastrar usuário' })
  await registration.getByLabel('Nome', { exact: true }).fill('Analista de teste')
  await registration.getByLabel('Login', { exact: true }).fill('analista-e2e')
  await registration.getByLabel('Senha inicial').fill(password)
  await chooseOption(page, registration.getByRole('combobox', { name: 'Perfil de acesso' }), 'Qualidade')
  await registration.getByLabel('Motivo do cadastro').fill('Validar cadastro pelo dashboard')
  await registration.getByRole('button', { name: 'Cadastrar', exact: true }).click()
  await expect(registration).toHaveCount(0)
  const account = page.getByRole('row').filter({ has: page.getByRole('combobox', { name: 'Perfil de analista-e2e' }) })
  await expect(account.getByRole('cell', { name: 'Qualidade', exact: true })).toBeVisible()

  await page.goto('/audit')
  await expect(page.getByText('Validar cadastro pelo dashboard', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Sair', exact: true }).click()
  await expect(page).toHaveURL('/login')
  await page.getByLabel('Usuário').fill('analista-e2e')
  await page.getByLabel('Senha').fill(password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL('/projects')
})

test('permite ao usuário trocar a própria senha em Configurações', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Usuário').fill('viewer')
  await page.getByLabel('Senha').fill('demo-flags')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL('/projects')

  await page.getByRole('button', { name: 'Abrir menu', exact: true }).click()
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Configurações' }).click()
  const form = page.getByRole('form', { name: 'Alterar senha' })
  const newPassword = 'Senha nova de teste 123!'
  await form.getByLabel('Senha atual', { exact: true }).fill('demo-flags')
  await form.getByLabel('Nova senha', { exact: true }).fill(newPassword)
  const confirmation = form.getByLabel('Confirmar nova senha', { exact: true })
  await confirmation.fill('Confirmacao incorreta')
  const save = form.getByRole('button', { name: 'Salvar senha' })
  await save.click()
  await expect(form.getByRole('alert')).toHaveText('As novas senhas precisam ser iguais.')
  await confirmation.fill(newPassword)
  await save.click()
  await expect(page.getByText('Senha alterada.', { exact: true })).toBeVisible()

  await page.reload()
  await expect(form).toBeVisible()
  await page.getByRole('button', { name: 'Sair', exact: true }).click()
  await expect(page).toHaveURL('/login')
  await page.getByLabel('Usuário').fill('viewer')
  await page.getByLabel('Senha').fill('demo-flags')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('alert')).toHaveText('Usuário ou senha inválidos')
  await page.getByLabel('Senha').fill(newPassword)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL('/projects')
})
