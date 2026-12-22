/** How codes are written in a country, learned from those that are there: {partner}-{cc} in small letters is demo-power-ke. */
export interface Habit {
  pattern: string;
  case: string;
  join: string;
}

/** Kilima Power in Kenya, written like the others: kilima-power-ke. The backend does the same in services/naming.py. */
export function compose(name: string, opco: string, country: string, habit: Habit): string {
  let words: string[] = name.normalize('NFKD').replace(/\p{M}/gu, '').replace(/['’]/g, '').match(/[A-Za-z0-9]+/g) ?? [];
  // The country is added by itself, so “Kilima Power Kenya” does not name it twice.
  const place = country.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  if (place.length && words.length > place.length && words.slice(-place.length).join(' ').toLowerCase() === place.join(' ')) words = words.slice(0, -place.length);
  if (!words.length) return '';
  let said = (habit.join || habit.case ? words : words.map((w) => w[0].toUpperCase() + w.slice(1))).join(habit.join);
  said = habit.case === 'lower' ? said.toLowerCase() : habit.case === 'upper' ? said.toUpperCase() : said;
  const values: Record<string, string> = { '{partner}': said, '{cc}': opco.toLowerCase(), '{CC}': opco.toUpperCase(), '{country}': place.join('-') };
  return habit.pattern.replace(/\{\w+\}/g, (key) => values[key] ?? key).slice(0, 120);
}
