// client/ties.js — Countries in columns by their tie with yours (ui__kb, Workspace Specs, Negotiations). Pure.
/** The columns, from the worst tie to the closest; `keys` are the states of `relationStates`. */
export const COLUMNS = [['War', ['war']], ['Rivalry', ['rivalry']], ['Wary', ['wary']], ['Neutral', [null]], ['Cooperation', ['cooperation']], ['Military', ['military']], ['Alliance', ['alliance']], ['Confederation', ['confederation']], ['Dependency', ['dependency', 'overlord']]]
/** Countries by column, empty columns left out: [{title, list}]. */
export const byTie = (countries, states) => COLUMNS.map(([title, keys]) => ({ title, list: countries.filter(c => keys.includes(states[c.id] ?? null)) })).filter(c => c.list.length)
