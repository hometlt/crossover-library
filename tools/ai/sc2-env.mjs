// For the scripts that launch the game: import this before crossover-tiberium's sc2api.mjs, which reads
// MODKITX_SC2_ROOT when it loads. Tools that only read files must not import it: to score-match-matrix.mjs
// the variable means an explicit override of the queued runtime.
import { SC2_ROOT } from './workspace.mjs'

process.env.MODKITX_SC2_ROOT ||= SC2_ROOT
