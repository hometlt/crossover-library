// Runs the TypeScript checks of this folder with Node 24 where tsx is not installed:
//   node --import <file URL of this file> <script.ts> [arguments]
// Two things tsx does: a source names its neighbour by the compiled name ("./x.js" for x.ts), and
// imports types without "import type" (Node's own type stripping keeps those). The compiler is
// TYPESCRIPT_JS, else the typescript of the Modkit workspace, else the one VS Code carries.
import { existsSync, globSync, readFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { MODKIT_ROOT } from '../workspace.mjs'

const compiler = [
  process.env.TYPESCRIPT_JS,
  ...globSync(`${MODKIT_ROOT}/node_modules/.pnpm/typescript@*/node_modules/typescript/lib/typescript.js`),
  ...globSync(`${(process.env.LOCALAPPDATA ?? '').replaceAll('\\', '/')}/Programs/Microsoft VS Code/*/resources/app/extensions/node_modules/typescript/lib/typescript.js`),
].find(file => file && existsSync(file))
if (compiler === undefined) throw new Error('No TypeScript compiler; set TYPESCRIPT_JS to a lib/typescript.js')
const ts = createRequire(import.meta.url)(compiler)

registerHooks({
  resolve(specifier, context, next) {
    try { return next(specifier, context) } catch (error) {
      if (error.code !== 'ERR_MODULE_NOT_FOUND' || !/\.m?js$/u.test(specifier)) throw error
      return next(specifier.replace(/\.(m?)js$/u, '.$1ts'), context)
    }
  },
  load(url, context, next) {
    if (!/^file:.*\.m?ts$/u.test(url)) return next(url, context)
    const fileName = fileURLToPath(url)
    const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
      fileName,
      compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext, inlineSourceMap: true },
    })
    return { format: 'module', source: outputText, shortCircuit: true }
  },
})
