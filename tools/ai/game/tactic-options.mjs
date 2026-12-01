// Keep the runner report and the generated map on the same tactic settings.
const names = ['harass', 'flank', 'surprise', 'drop']

export function disabledTacticOptions(args) {
  const prefix = '--disable-tactics'
  const options = args.filter(arg => arg === prefix || arg.startsWith(prefix + '='))
  if (options.length === 0) return { names: [], mask: 0 }
  if (options.length !== 1 || !options[0].startsWith(prefix + '=')) {
    throw new Error('Pass one --disable-tactics=harass,flank,surprise,drop option')
  }
  const selected = new Set(options[0].slice(prefix.length + 1).split(','))
  for (const name of selected) {
    if (!names.includes(name)) throw new Error('Unknown disabled tactic: ' + name)
  }
  return {
    names: names.filter(name => selected.has(name)),
    mask: names.reduce((mask, name, index) => mask + (selected.has(name) ? 2 ** index : 0), 0),
  }
}
