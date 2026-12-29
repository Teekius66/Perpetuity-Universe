// client/startCountry.js — the Country named in the link (`&country=`), for every scenario (ui__kb, TopBar).
const plain = s => String(s ?? '').normalize('NFC').trim().toLowerCase()
/** The id of the Country that `asked` means: its id or its name, capitals and outer spaces aside; the id counts first. Null when there is none. `countries` = {id: {name}}. */
export function countryAsked(countries, asked) {
  const want = plain(asked), ids = Object.keys(countries ?? {}); if (!want) return null
  return ids.find(id => plain(id) === want) ?? ids.find(id => plain(countries[id].name) === want) ?? null }
