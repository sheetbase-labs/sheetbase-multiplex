/*
 * Installs the packed package in an empty project, as an app would, and checks
 * that each entry point can be imported and typechecked there. A file missing
 * from `files`, or a type that leans on a dev dependency, shows up only here.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const here = resolve(import.meta.dirname, '..')
const app = mkdtempSync(join(tmpdir(), 'multiplex-'))
const own = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8'))

const run = (command, args, cwd = app) =>
  execFileSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  })

try {
  const [{ filename, files }] = JSON.parse(
    run(
      'npm',
      ['pack', '--json', '--ignore-scripts', '--pack-destination', app],
      here,
    ),
  )

  const stray = files.filter(({ path }) => /\.test\.|^src\//.test(path))
  if (stray.length > 0) throw new Error(`Packed by mistake: ${stray[0].path}`)

  const version = (name) => `${name}@${own.devDependencies[name]}`
  writeFileSync(
    join(app, 'package.json'),
    '{ "private": true, "type": "module" }',
  )
  run('npm', [
    'install',
    '--no-audit',
    '--no-fund',
    `./${filename}`,
    ...[
      '@tanstack/react-router',
      '@types/node',
      '@types/react',
      '@types/react-dom',
      'next',
      'react',
      'react-dom',
      'typescript',
    ].map(version),
  ])

  writeFileSync(
    join(app, 'app.tsx'),
    `import { openInMultiplex, useInPane } from 'sheetbase-multiplex'
import { restoreWorkspace } from 'sheetbase-multiplex/core'
import { NextMultiplex } from 'sheetbase-multiplex/next'
import { MultiplexBoot } from 'sheetbase-multiplex/next/boot'
import { TanStackMultiplex } from 'sheetbase-multiplex/tanstack'

restoreWorkspace(null, '/', { origin: 'https://app.test' })
export const inPane = useInPane
export const opened: () => boolean = () => openInMultiplex('/', { beside: true })
export const apps = [
  <MultiplexBoot key="boot" />,
  <NextMultiplex key="next" storageKey="a">page</NextMultiplex>,
  <TanStackMultiplex key="start" storageKey="a">page</TanStackMultiplex>,
]
`,
  )

  for (const [module, moduleResolution] of [
    ['esnext', 'bundler'],
    ['nodenext', 'nodenext'],
  ])
    run('npx', [
      'tsc',
      '--noEmit',
      '--strict',
      '--skipLibCheck',
      'false',
      '--target',
      'es2022',
      '--lib',
      'es2023,dom,dom.iterable',
      '--jsx',
      'react-jsx',
      '--module',
      module,
      '--moduleResolution',
      moduleResolution,
      'app.tsx',
    ])

  // Node reads the files as they are, so a missing extension fails here.
  const entries = Object.keys(own.exports).filter(
    (entry) => !/\.(css|json)$/.test(entry),
  )
  run('node', [
    '--input-type=module',
    '-e',
    entries
      .map((entry) => `await import('${own.name}${entry.slice(1)}')`)
      .join('\n'),
  ])
  console.log(
    `${filename}: ${files.length} files, ${entries.length} entry points work`,
  )
} finally {
  rmSync(app, { recursive: true, force: true })
}
