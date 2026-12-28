// tools/makeElentalBalance.mjs — writes scenarios/elental_balance/{manifest,world,nations,countries,polity,relations,scenario}.json from its table plan.json and the documents of the base scenario.
// Usage: node tools/makeElentalBalance.mjs   (npm run build:balance). Validates against data/ruleset.json; exit code 1 on validation errors.
import { readFileSync, writeFileSync } from 'node:fs'
import { assembleFromPlan } from '../src/worldgen/plan.js'
import { DOCS } from '../src/data/loaders/readPackage.js'
import { validateAll, hasErrors } from '../src/data/validators/index.js'
const dir = new URL('../scenarios/elental_balance/', import.meta.url), read = u => JSON.parse(readFileSync(u)), plan = read(new URL('plan.json', dir))
const base = Object.fromEntries(DOCS.map(d => [d, read(new URL(`../scenarios/${plan.base}/${d}.json`, import.meta.url))]))
const rules = read(new URL('../data/ruleset.json', import.meta.url))
const { docs, report } = assembleFromPlan(base, { ...plan, fortCost: rules.tuning['war.fort.cost'].value })
for (const name of DOCS) writeFileSync(new URL(`${name}.json`, dir), JSON.stringify(docs[name]) + '\n')
const issues = validateAll({ ...docs, ruleset: rules })
for (const [id, c] of Object.entries(report.countries)) console.log(`  ${id}: capital ${c.capital}, ${c.regions.length} Regions, ${c.provinces} provinces, population ${c.population}; ${c.tensions.map(t => `${t.kind}${t.nation ? ` (${t.nation})` : ''} in ${t.region}`).join(', ')}`)
console.log(`${report.free} provinces are free to settle`)
for (const i of issues.filter(i => i.severity === 'error')) console.log('ERROR', i.id, i.path, i.message)
const warn = {}; for (const i of issues) if (i.severity === 'warn') warn[i.id] = (warn[i.id] ?? 0) + 1
console.log(`validation: ${issues.filter(i => i.severity === 'error').length} errors, warnings ${JSON.stringify(warn)}`)
if (hasErrors(issues)) process.exitCode = 1
