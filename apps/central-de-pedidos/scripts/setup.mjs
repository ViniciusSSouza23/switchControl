import { writeFile } from 'node:fs/promises'
import process from 'node:process'
import { URL, URLSearchParams } from 'node:url'

const slug = 'central-de-pedidos'
const environment = 'UAT3'
const apiUrl = process.env.FEATURE_CONTROL_API_URL || 'http://127.0.0.1:4100'
const reason = 'Cadastro do aplicativo de exemplo Central de Pedidos'
const flags = [
  {
    key: 'pedidos-prioritarios',
    name: 'Pedidos prioritários',
    description: 'Permite marcar novos pedidos como prioritários.',
    type: 'boolean',
    category: 'release',
    defaultValue: false,
  },
  {
    key: 'limite-de-unidades',
    name: 'Limite de unidades por pedido',
    description: 'Define a quantidade máxima de unidades aceita no cadastro.',
    type: 'number',
    category: 'operational',
    defaultValue: 10,
  },
]

async function setup() {
  const origin = new URL(apiUrl)
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) {
    throw new Error('Informe uma URL HTTP ou HTTPS da API sem credenciais.')
  }
  let cookie
  async function request(path, { method = 'GET', body, allowed = [] } = {}) {
    const target = new URL('/api/v1' + path, origin)
    const headers = {}
    if (cookie) headers.cookie = cookie
    if (body) headers['content-type'] = 'application/json'

    let response
    try {
      response = await globalThis.fetch(target, {
        method, headers, body: body ? JSON.stringify(body) : undefined,
        redirect: 'error', signal: globalThis.AbortSignal.timeout(5000),
      })
    } catch {
      throw new Error('Conexão com a API indisponível em ' + origin.origin + '. Inicie a plataforma e repita o setup.')
    }
    if (!response.ok && !allowed.includes(response.status)) {
      const error = await response.json().catch(() => null)
      throw new Error(method + ' ' + path + ' (HTTP ' + response.status + ') ' + (error?.message ?? ''))
    }
    return response
  }

  const login = await request('/auth/login', {
    method: 'POST',
    body: {
      username: process.env.FEATURE_CONTROL_ADMIN_USER || 'admin',
      password: process.env.FEATURE_CONTROL_ADMIN_PASSWORD || 'demo-flags',
    },
  })
  cookie = login.headers.get('set-cookie')?.split(';')[0]
  if (!cookie) throw new Error('A API não retornou um cookie de sessão.')

  const projectPath = '/projects/' + slug
  let projectResponse = await request(projectPath, { allowed: [404] })
  if (projectResponse.status === 404) {
    await request('/projects', {
      method: 'POST', allowed: [409],
      body: { slug, name: 'Central de Pedidos', description: 'Aplicativo Vue de exemplo para integração com o SDK de feature flags.', reason },
    })
    projectResponse = await request(projectPath)
  }
  const project = await projectResponse.json()
  if (project.status !== 'active') throw new Error('O projeto Central de Pedidos está arquivado.')

  for (const flag of flags) {
    const query = new URLSearchParams({ q: flag.key, limit: '100' })
    async function findFlag() {
      const response = await request(projectPath + '/flags?' + query)
      return (await response.json()).items.find((item) => item.key === flag.key)
    }
    let existing = await findFlag()
    if (!existing) {
      const response = await request(projectPath + '/flags', { method: 'POST', body: { ...flag, reason }, allowed: [409] })
      existing = response.status === 409 ? await findFlag() : await response.json()
    }
    if (!existing || existing.type !== flag.type || existing.status !== 'active') {
      throw new Error('A flag ' + flag.key + ' precisa estar ativa no catálogo e usar o tipo ' + flag.type + '.')
    }
  }

  const keysResponse = await request(projectPath + '/client-keys')
  const key = (await keysResponse.json()).find((item) => item.environmentCode === environment)
  if (!key?.publicKey) throw new Error('Client key de ' + environment + ' indisponível.')

  const envPath = new URL('../.env.local', import.meta.url)
  const config = [
    'VITE_FLAGS_PROJECT=' + slug,
    'VITE_FLAGS_ENVIRONMENT=' + environment,
    'VITE_FLAGS_CLIENT_KEY=' + key.publicKey,
    'FLAGS_PROXY_TARGET=' + origin.origin,
    '',
  ].join('\n')
  try {
    await writeFile(envPath, config, { flag: 'wx' })
    process.stdout.write('Arquivo .env.local criado com a client key pública de UAT3.\n')
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    process.stdout.write('Arquivo .env.local existente preservado. Confira o escopo ao trocar de instância ou ambiente.\n')
  }
  process.stdout.write('Central de Pedidos e as duas flags estão cadastradas na plataforma.\n')
}

try {
  await setup()
} catch (error) {
  process.stderr.write(error.message + '\n')
  process.exitCode = 1
}
