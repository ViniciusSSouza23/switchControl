import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { expect, it } from 'vitest'

it('migra os cinco perfis sem promover contas, apagar dados ou inventar o perfil histórico', () => {
  const db = new DatabaseSync(':memory:')
  const migrations = new URL('../prisma/migrations/', import.meta.url)
  const names = readdirSync(migrations, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map(({ name }) => name).sort()
  const latest = names.pop()!
  try {
    for (const name of names) db.exec(readFileSync(new URL(name + '/migration.sql', migrations), 'utf8'))
    const pairs = [['administrator', 'ADMIN'], ['tech-lead', 'TECH_LEAD'], ['developer', 'DEVELOPER'], ['qa', 'QA'], ['viewer', 'VIEWER'], ['custom', 'custom']]
    for (const [legacy] of pairs) {
      db.prepare('INSERT INTO "Role" (id) VALUES (?)').run(legacy)
      db.prepare('INSERT INTO "User" (id, username, name, "passwordHash", "sessionVersion", "roleId", "environmentCodes") VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(legacy, legacy, legacy, 'preserved-hash', 7, legacy, '["UAT3"]')
    }
    db.exec(`INSERT INTO "Project" (id, name, slug, "updatedAt") VALUES ('project', 'Projeto existente', 'existing', CURRENT_TIMESTAMP);
      INSERT INTO "Environment" (code, name, kind) VALUES ('UAT3', 'Ambiente existente', 'quality');
      INSERT INTO "ProjectEnvironment" ("projectId", "environmentCode") VALUES ('project', 'UAT3');
      INSERT INTO "AuditLog" (id, "userId", actor, "projectId", operation, before, after, reason) VALUES ('audit', 'qa', 'qa', 'project', 'project.updated', '{}', '{}', 'Histórico existente');`)
    db.exec(readFileSync(new URL(latest + '/migration.sql', migrations), 'utf8'))
    for (const [legacy, canonical] of pairs) {
      const account = db.prepare('SELECT "roleId", "sessionVersion", "passwordHash", "environmentCodes" FROM "User" WHERE id = ?').get(legacy)
      expect(account).toMatchObject({ roleId: canonical, sessionVersion: legacy === 'custom' ? 7 : 8, passwordHash: 'preserved-hash', environmentCodes: '["UAT3"]' })
    }
    expect(db.prepare('SELECT COUNT(*) AS total FROM "User" WHERE "roleId" = ?').get('ADMIN')).toMatchObject({ total: 1 })
    expect(db.prepare('SELECT * FROM "ProjectEnvironment"').get()).toMatchObject({ projectId: 'project', environmentCode: 'UAT3', name: null, kind: null, archived: 0 })
    expect(db.prepare('SELECT * FROM "AuditLog"').get()).toMatchObject({ id: 'audit', actor: 'qa', actorRole: null, reason: 'Histórico existente' })
  } finally { db.close() }
})

it('o setup preserva o catálogo de usuários existente sem adicionar contas administrativas', () => {
  const folder = mkdtempSync(join(tmpdir(), 'rbac-seed-'))
  const filename = join(folder, 'seed.db')
  const db = new DatabaseSync(filename)
  try {
    const migrations = new URL('../prisma/migrations/', import.meta.url)
    for (const name of readdirSync(migrations, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map(({ name }) => name).sort()) {
      db.exec(readFileSync(new URL(name + '/migration.sql', migrations), 'utf8'))
    }
    db.exec(`INSERT INTO "User" (id, username, name, "passwordHash", "roleId") VALUES ('existing', 'existing', 'Existente', 'preserved-hash', 'VIEWER');`)
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'prisma/seed.ts'], {
      cwd: fileURLToPath(new URL('../', import.meta.url)),
      env: { ...process.env, DATABASE_URL: 'file:' + filename.replaceAll('\\', '/') }, encoding: 'utf8',
    })
    expect(result.status, result.stderr).toBe(0)
    expect(db.prepare('SELECT COUNT(*) AS total FROM "User"').get()).toMatchObject({ total: 1 })
    expect(db.prepare('SELECT "roleId", "passwordHash" FROM "User"').get()).toMatchObject({ roleId: 'VIEWER', passwordHash: 'preserved-hash' })
  } finally {
    db.close()
    rmSync(folder, { recursive: true })
  }
})
