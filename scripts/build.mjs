import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const windows = process.platform === 'win32'
const darwin = process.platform === 'darwin'
const bin = 'xShell'
const libName = 'xshell'
const legacyBins = ['xshell']
const pcSrc = path.join(root, 'platforms', 'pc')

function run(command, args, cwd = root, env = process.env) {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

function npm(...args) {
  if (windows) run('cmd.exe', ['/d', '/s', '/c', ['npm', ...args].join(' ')], pcSrc)
  else run('npm', args, pcSrc)
}

function prefixRoot() {
  return path.resolve(root, process.env.PREFIX || path.join(homedir(), '.xTools'))
}

function sameFile(a, b) {
  try {
    const sa = statSync(a)
    const sb = statSync(b)
    return sa.dev === sb.dev && sa.ino === sb.ino
  } catch {
    return false
  }
}

function normalizeArtifactNames(dir) {
  if (!dir || !existsSync(dir) || !statSync(dir).isDirectory()) return
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name)
    if (!statSync(file).isFile()) continue
    const legacy = legacyBins.find(prefix =>
      name === prefix ||
      name.startsWith(prefix + '-') ||
      name === prefix + '.exe' ||
      name === prefix + '.desc' ||
      name === prefix + '.exe.desc')
    if (!legacy) continue
    const target = path.join(dir, bin + name.slice(legacy.length))
    if (existsSync(target) && !sameFile(file, target)) rmSync(file, { force: true })
    else {
      const tmp = file + '.naming-tmp'
      renameSync(file, tmp)
      renameSync(tmp, target)
    }
  }
}

function install() {
  if (!existsSync(path.join(root, bin + '.desc'))) throw new Error('missing ' + bin + '.desc')
  if (!existsSync(path.join(pcSrc, 'package.json'))) throw new Error('missing platforms/pc/package.json')
  if (!existsSync(path.join(pcSrc, 'package-lock.json'))) throw new Error('missing platforms/pc/package-lock.json (needed for npm ci)')

  const prefix = prefixRoot()
  const binDir = path.join(prefix, 'bin')
  const libDir = path.join(prefix, 'lib', libName)
  const installPc = path.join(libDir, 'pc')
  mkdirSync(binDir, { recursive: true })
  normalizeArtifactNames(binDir)
  rmSync(libDir, { recursive: true, force: true })
  mkdirSync(installPc, { recursive: true })
  cpSync(pcSrc, installPc, {
    recursive: true,
    filter: (src) => {
      const base = path.basename(src)
      return !['node_modules', '.dev-app', 'dist', '.DS_Store'].includes(base)
    },
  })
  copyFileSync(path.join(root, 'scripts', 'listen-addr.js'), path.join(libDir, 'listen-addr.js'))
  copyFileSync(path.join(root, 'scripts', 'xshell-launch.js'), path.join(libDir, 'xshell-launch.js'))
  // npm ci in installed tree
  if (windows) run('cmd.exe', ['/d', '/s', '/c', 'npm ci'], installPc)
  else run('npm', ['ci'], installPc)
  if (darwin && existsSync(path.join(installPc, 'scripts', 'prepare-macos-dev.js'))) {
    run(process.execPath, [path.join('scripts', 'prepare-macos-dev.js')], installPc)
  }
  const wrapper = path.join(binDir, bin)
  writeFileSync(wrapper, [
    '#!/bin/sh',
    `ROOT="${prefix.replaceAll('\\', '/')}"`,
    `exec node "$ROOT/lib/${libName}/xshell-launch.js" "$@"`,
    '',
  ].join('\n'))
  chmodSync(wrapper, 0o755)
  copyFileSync(path.join(root, bin + '.desc'), path.join(binDir, bin + '.desc'))
  console.log('Installed ' + bin + ' for xLauncher\nBinary: ' + wrapper + '\nApp:    ' + installPc)
}

try {
  const target = process.argv[2]
  switch (target) {
    case 'help':
      console.log('Targets: test, install, uninstall')
      console.log('PREFIX defaults to ' + path.join(homedir(), '.xTools'))
      console.log('BIN=' + bin + '  lib=' + path.join(prefixRoot(), 'lib', libName))
      break
    case 'test':
      run(process.execPath, ['--test', path.join('scripts', 'listen-addr.test.js')])
      break
    case 'install':
      install()
      break
    case 'uninstall': {
      const prefix = prefixRoot()
      rmSync(path.join(prefix, 'lib', libName), { recursive: true, force: true })
      for (const name of [bin, bin + '.exe', bin + '.desc', 'xshell', 'xshell.desc']) {
        rmSync(path.join(prefix, 'bin', name), { force: true })
      }
      console.log('Uninstalled from: ' + path.join(prefix, 'bin'))
      break
    }
    default:
      throw new Error('Unknown build target: ' + target)
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
