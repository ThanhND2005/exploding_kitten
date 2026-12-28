import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, delimiter } from 'node:path'
const bin = join(process.env.LOCALAPPDATA || '.', 'winlibs', 'mingw64', 'bin')
if (process.platform === 'win32' && existsSync(join(bin, 'as.exe')))
  process.env.PATH = bin + delimiter + process.env.PATH
const r = spawnSync('cargo', process.argv.slice(2), { stdio: 'inherit' })
if (r.error) console.error(r.error.message)
process.exitCode = r.status ?? 1
