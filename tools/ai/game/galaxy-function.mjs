import assert from 'node:assert/strict'

export function galaxyFunction(source, name) {
  const code = source.replaceAll('\r\n', '\n')
    .match(new RegExp(`^(?:bool|int|void|fixed) (${name})\\(([^)]*)\\) \\{([\\s\\S]+?)^\\}`, 'mu'))
  assert.ok(code, name)
  const args = code[2].replace(/\b(?:bool|int|fixed|string|unit|trigger|point) /gu, '')
  const body = code[3].replace(/^([ \t]+)(?:bool|int|fixed|unit|unitgroup|trigger|point|order|string) (\w+)(?=\s*[=;])/gmu, '$1let $2')
  return `function ${name}(${args}) {${body}}`
}
