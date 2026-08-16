#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import path from 'node:path'

/**
 * Validador de fronteras entre capas. Corre en CI y antes de cada commit.
 *
 * La arquitectura de este proyecto se sostiene en dos reglas. Sin este script
 * son buenas intenciones; con él son errores de build:
 *
 *   1. El kernel (`src/core`) NO conoce ningún módulo. La dependencia va en un
 *      solo sentido: módulos → core, nunca al revés.
 *   2. Un módulo NO importa el interior de otro módulo. Si dos módulos necesitan
 *      hablarse, es por el manifiesto o por la base de datos, no por dentro.
 *
 * `src/modules/index.ts` es la única excepción: es la raíz de composición y su
 * trabajo es justamente importarlos a todos.
 */

const ROOT = path.resolve(import.meta.dirname, '..')
const SRC = path.join(ROOT, 'src')
const COMPOSITION_ROOT = path.join(SRC, 'modules', 'index.ts')

const IMPORT_RE = /(?:^|\n)\s*(?:import|export)[\s\S]*?from\s+['"]([^'"]+)['"]/g

async function walk(dir) {
  const files = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'generated' || entry.name === 'node_modules') continue
      files.push(...(await walk(full)))
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(full)
    }
  }
  return files
}

function importsOf(file) {
  const source = readFileSync(file, 'utf8')
  const found = []
  for (const match of source.matchAll(IMPORT_RE)) found.push(match[1])
  return found
}

const violations = []

for (const file of await walk(SRC)) {
  const relative = path.relative(ROOT, file)
  const specifiers = importsOf(file)

  // Regla 1 — el kernel no conoce módulos.
  if (relative.startsWith(path.join('src', 'core'))) {
    for (const specifier of specifiers) {
      if (specifier.startsWith('@/modules') || specifier.includes('../modules/')) {
        violations.push(
          `${relative}\n    importa "${specifier}"\n    → el kernel no puede depender de un módulo. Mueve esa pieza a src/lib o inviértela.`,
        )
      }
    }
  }

  // Regla 2 — los módulos no se meten unos dentro de otros.
  const moduleMatch = relative.match(/^src[/\\]modules[/\\]([^/\\]+)[/\\]/)
  if (moduleMatch && file !== COMPOSITION_ROOT) {
    const own = moduleMatch[1]
    for (const specifier of specifiers) {
      const other = specifier.match(/^@\/modules\/([^/]+)/)
      if (other && other[1] !== own) {
        violations.push(
          `${relative}\n    importa "${specifier}"\n    → el módulo "${own}" no puede leer el interior de "${other[1]}". Usa el manifiesto o la base de datos.`,
        )
      }
    }
  }
}

if (violations.length) {
  process.stderr.write(`\n  ${violations.length} violación(es) de fronteras:\n\n`)
  for (const violation of violations) process.stderr.write(`  ✗ ${violation}\n\n`)
  process.exit(1)
}

process.stdout.write('  ✓ Fronteras respetadas: el kernel no conoce módulos y ninguno invade a otro.\n')
