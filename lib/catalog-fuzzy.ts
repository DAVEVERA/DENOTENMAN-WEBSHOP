export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/gu, "")
    .replace(/['’`]/gu, "")
    .toLocaleLowerCase("nl-NL")
    .replace(/[^a-z0-9]+/gu, " ")
    .trim();
}

export function tokenizeSearchText(value: string): string[] {
  const normalized = normalizeSearchText(value);
  return normalized ? normalized.split(/\s+/u) : [];
}

export function damerauLevenshtein(left: string, right: string): number {
  const m = left.length;
  const n = right.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const matrix: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = 0; i <= m; i += 1) matrix[i][0] = i;
  for (let j = 0; j <= n; j += 1) matrix[0][j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      let value = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );

      if (
        i > 1 &&
        j > 1 &&
        left[i - 1] === right[j - 2] &&
        left[i - 2] === right[j - 1]
      ) {
        value = Math.min(value, matrix[i - 2][j - 2] + 1);
      }

      matrix[i][j] = value;
    }
  }

  return matrix[m][n];
}

export function stemSearchWord(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith("noten") && word.length > 6) {
    return `${word.slice(0, -5)}noot`;
  }
  if (word.endsWith("ozen") && word.length > 5) {
    return `${word.slice(0, -4)}oos`;
  }
  if (word.endsWith("ies") && word.length > 5) {
    return `${word.slice(0, -3)}y`;
  }
  if (word.endsWith("jes") && word.length > 5) {
    return word.slice(0, -3);
  }
  if (word.endsWith("en") && word.length > 5) {
    return word.slice(0, -2);
  }
  if (word.endsWith("s") && !word.endsWith("ss") && word.length > 4) {
    return word.slice(0, -1);
  }
  return word;
}

const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ["noten", "noot", "nuts", "nut", "noix"],
  ["amandel", "amandelen", "almond", "almonds", "amande", "amandes"],
  ["cashew", "cashews", "cashewnoot", "cashewnoten", "cajou", "noix de cajou"],
  ["walnoot", "walnoten", "walnut", "walnuts", "cerneaux", "cerneaux de noix"],
  ["hazelnoot", "hazelnoten", "hazelnut", "hazelnuts", "noisette", "noisettes"],
  ["pistache", "pistaches", "pistachenoot", "pistachenoten", "pistachio", "pistachios"],
  ["pecan", "pecans", "pecannoot", "pecannoten", "noix de pecan"],
  ["macadamia", "macadamias", "macadamianoot", "macadamianoten", "noix de macadamia"],
  ["paranoot", "paranoten", "brazil nut", "brazil nuts", "noix du bresil"],
  ["pinda", "pindas", "doppinda", "doppindas", "apennoot", "apennoten", "peanut", "peanuts", "cacahuete", "cacahuetes", "arachide", "arachides"],
  ["pijnboompit", "pijnboompitten", "pine nut", "pine nuts", "pignon", "pignons"],
  ["notenmix", "notenmixen", "borrelmix", "studentenhaver", "nut mix", "trail mix", "melange de noix"],
  ["gedroogd fruit", "zuidvruchten", "gedroogde vruchten", "dried fruit", "fruits secs"],
  ["dadel", "dadels", "medjool", "date", "dates", "datte", "dattes"],
  ["vijg", "vijgen", "fig", "figs", "figue", "figues"],
  ["abrikoos", "abrikozen", "apricot", "apricots", "abricot", "abricots"],
  ["rozijn", "rozijnen", "krent", "krenten", "sultana", "raisin", "raisins", "currant", "currants", "raisins secs"],
  ["cranberry", "cranberries", "veenbes", "veenbessen", "canneberge", "canneberges"],
  ["mango", "mangos", "mangue", "mangues"],
  ["ananas", "pineapple"],
  ["banaan", "bananen", "bananenchips", "banana", "bananas", "banane", "bananes"],
  ["appel", "appelringen", "apple", "apples", "pomme", "pommes"],
  ["pruim", "pruimen", "prune", "prunes", "pruneau", "pruneaux"],
  ["kokos", "kokosnoot", "kokossnippers", "coconut", "noix de coco"],
  ["gember", "stemgember", "ginger", "gingembre"],
  ["moerbei", "moerbeien", "mulberry", "mulberries", "mure blanche"],
  ["goji", "gojibes", "gojibessen", "goji berries", "baies de goji"],
  ["bosbes", "bosbessen", "blauwe bes", "blauwe bessen", "blueberry", "blueberries", "myrtille", "myrtilles"],
  ["kers", "kersen", "cherry", "cherries", "cerise", "cerises"],
  ["pitten", "pit", "zaden", "zaad", "seeds", "kernels", "graines"],
  ["pompoenpit", "pompoenpitten", "pumpkin seed", "pumpkin seeds", "graines de courge"],
  ["zonnebloempit", "zonnebloempitten", "sunflower seed", "sunflower seeds", "graines de tournesol", "tournesol"],
  ["lijnzaad", "flaxseed", "linseed", "graines de lin"],
  ["chiazaad", "chia", "chia seeds", "graines de chia"],
  ["sesamzaad", "sesam", "sesame"],
  ["hennepzaad", "hemp", "hemp seeds", "chanvre"],
  ["maanzaad", "poppy", "poppy seeds", "pavot"],
  ["chocolade", "chocola", "choco", "chocolate", "chocolat"],
  ["pindarotsjes", "rotsjes", "chocoladerotsjes", "chocolate clusters", "rochers chocolat"],
  ["yoghurt", "yogurt", "yaourt"],
  ["zoet", "snoep", "lekkers", "sweets", "candy", "confiserie"],
  ["karamel", "caramel"],
  ["kaneel", "cinnamon", "cannelle"],
  ["notenpasta", "notenpastas", "nut butter", "nut butters", "puree de noix", "beurre de noix"],
  ["pindakaas", "pindapasta", "peanut butter", "beurre de cacahuete"],
  ["amandelpasta", "almond butter", "puree damande"],
  ["cashewpasta", "cashew butter", "puree de cajou"],
  ["pistachepasta", "pistachio butter", "puree de pistache"],
  ["tahin", "tahini", "sesampasta"],
  ["honing", "bloemenhoning", "bijenhoning", "raathoning", "honey", "miel"],
  ["stroop", "siroop", "appelstroop", "dadelstroop", "syrup", "sirop"],
  ["snacks", "snack", "zoutjes", "borrel", "borrelnoot", "borrelnoten", "borrelsnack", "savouries", "aperitif", "biscuits sales"],
  ["crackers", "rijstcrackers", "rijstzoutjes", "rijstsnacks", "japanse mix", "rice crackers"],
  ["pittig", "pikant", "kruidig", "spicy", "hot", "epice", "piquant"],
  ["wasabi"],
  ["groentesnacks", "groentechips", "edamame", "tuinbonen", "vegetable crisps", "vegetable snacks", "snacks de legumes"],
  ["muesli", "granola", "cruesli", "ontbijt", "breakfast", "petit dejeuner"],
  ["havermout", "haver", "granen", "vlokken", "oats", "oatmeal", "grains", "avoine", "cereales", "flocons"],
  ["bakproducten", "bakken", "koken", "baking", "cooking", "patisserie"],
  ["amandelmeel", "almond flour", "almond meal", "poudre damande", "farine damande"],
  ["meel", "bloem", "flour", "farine"],
  ["cacao", "cacaopoeder", "cocoa", "cocoa powder"],
  ["kiloknaller", "kiloknallers", "kilo", "1kg", "1000g", "grootverpakking", "voordeelverpakking", "voordeel", "actie", "acties", "aanbieding", "aanbiedingen", "bulk", "deals", "promo", "promotions"],
  ["ongezouten", "zonder zout", "naturel", "unsalted", "plain", "non sale", "sans sel", "nature"],
  ["gezouten", "met zout", "zeezout", "salted", "sea salt", "sale", "sel marin"],
  ["gebrand", "gebrande", "geroosterd", "geroosterde", "roasted", "grille", "grillees", "torrefie", "torrefiees"],
  ["rauw", "rauwe", "ongebrand", "ongebrande", "raw", "unroasted", "cru", "crues"],
  ["gepeld", "gepelde", "shelled", "decortique", "decortiquees"],
  ["biologisch", "bio", "organic", "biologique"],
  ["glutenvrij", "gluten free", "sans gluten"],
  ["suikervrij", "zonder suiker", "sugar free", "sans sucre"],
  ["ongezwaveld", "zonder zwavel", "unsulphured", "unsulfured", "sans soufre"],
];

const synonymIndex = new Map<string, string[]>();
const multiWordPhrases: string[] = [];

for (const group of SYNONYM_GROUPS) {
  const normalizedGroup = Array.from(
    new Set(group.map((entry) => normalizeSearchText(entry)).filter(Boolean))
  );
  for (const entry of normalizedGroup) {
    const existing = synonymIndex.get(entry);
    if (existing) {
      for (const item of normalizedGroup) {
        if (!existing.includes(item)) existing.push(item);
      }
    } else {
      synonymIndex.set(entry, [...normalizedGroup]);
    }
    if (entry.includes(" ") && !multiWordPhrases.includes(entry)) {
      multiWordPhrases.push(entry);
    }
  }
}

multiWordPhrases.sort((left, right) => right.length - left.length);

const singleWordSynonymKeys = Array.from(synonymIndex.keys()).filter(
  (key) => !key.includes(" ")
);

function allowedEditDistance(term: string): number {
  if (term.length <= 2) return 0;
  if (term.length <= 5) return 1;
  return 2;
}

export function expandQueryTerms(term: string): string[] {
  const normalized = normalizeSearchText(term);
  if (!normalized) return [];

  const direct = synonymIndex.get(normalized);
  if (direct) return [...direct];

  const stemmed = stemSearchWord(normalized);
  if (stemmed !== normalized) {
    const byStem = synonymIndex.get(stemmed);
    if (byStem) return Array.from(new Set([normalized, ...byStem]));
  }

  return [normalized];
}

function segmentQueryUnits(normalizedQuery: string): string[] {
  const tokens = normalizedQuery.split(/\s+/u).filter(Boolean);
  const units: string[] = [];
  let index = 0;

  while (index < tokens.length) {
    let matchedPhrase: string | null = null;
    let matchedLength = 0;

    for (const phrase of multiWordPhrases) {
      const phraseTokens = phrase.split(" ");
      if (index + phraseTokens.length > tokens.length) continue;
      let allMatch = true;
      for (let offset = 0; offset < phraseTokens.length; offset += 1) {
        if (tokens[index + offset] !== phraseTokens[offset]) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        matchedPhrase = phrase;
        matchedLength = phraseTokens.length;
        break;
      }
    }

    if (matchedPhrase) {
      units.push(matchedPhrase);
      index += matchedLength;
    } else {
      units.push(tokens[index]);
      index += 1;
    }
  }

  return units;
}

export function expandSearchQuery(query: string): string[] {
  const normalized = normalizeSearchText(query);
  if (!normalized) return [];

  const results = new Set<string>([normalized]);
  const units = segmentQueryUnits(normalized);

  if (units.length === 1) {
    for (const synonym of expandQueryTerms(units[0])) {
      results.add(synonym);
    }
    return Array.from(results);
  }

  for (const unit of units) {
    const synonyms = expandQueryTerms(unit);
    for (const synonym of synonyms) {
      if (synonym === unit) continue;
      results.add(
        units.map((candidate) => (candidate === unit ? synonym : candidate)).join(" ")
      );
    }
  }

  return Array.from(results);
}

function directTermScore(term: string, availableWords: string[], normalizedName: string): number | null {
  if (term.includes(" ")) {
    return normalizedName.includes(term) ? 0 : null;
  }

  const allowed = allowedEditDistance(term);
  const termStem = stemSearchWord(term);
  let best = Number.POSITIVE_INFINITY;

  for (const word of availableWords) {
    if (word.includes(term)) {
      return 0;
    }

    if (termStem.length >= 4 && stemSearchWord(word) === termStem) {
      best = Math.min(best, 0.2);
      continue;
    }

    const fullDistance = damerauLevenshtein(term, word);
    if (fullDistance < best) {
      best = fullDistance;
    }

    if (term.length >= 4 && word.length > term.length) {
      const prefixDistance = damerauLevenshtein(term, word.slice(0, term.length));
      if (prefixDistance <= Math.min(1, allowed) && prefixDistance < best) {
        best = prefixDistance;
      }
    }
  }

  return best <= allowed ? best : null;
}

function synonymCandidateScore(
  candidate: string,
  availableWords: string[],
  availableStems: Set<string>,
  normalizedName: string
): number | null {
  if (candidate.includes(" ")) {
    return normalizedName.includes(candidate) ? 0.5 : null;
  }

  if (availableWords.includes(candidate)) {
    return 0.5;
  }

  const candidateStem = stemSearchWord(candidate);
  if (candidateStem.length >= 4 && availableStems.has(candidateStem)) {
    return 0.5;
  }

  return null;
}

function findTypoSynonymKeys(term: string): Array<{ key: string; distance: number }> {
  if (term.includes(" ") || term.length < 4) return [];
  const maxDist = Math.min(1, allowedEditDistance(term));
  if (maxDist === 0) return [];

  const hits: Array<{ key: string; distance: number }> = [];
  for (const key of singleWordSynonymKeys) {
    if (Math.abs(key.length - term.length) > maxDist) continue;
    const dist = damerauLevenshtein(term, key);
    if (dist > 0 && dist <= maxDist) {
      hits.push({ key, distance: dist });
    }
  }
  return hits;
}

export function typoMatchScore(query: string, name: string): number | null {
  const normalizedQuery = normalizeSearchText(query);
  const normalizedName = normalizeSearchText(name);
  if (!normalizedQuery || !normalizedName) return null;

  const availableWords = normalizedName.split(/\s+/u).filter(Boolean);
  if (availableWords.length === 0) return null;
  const availableStems = new Set(availableWords.map(stemSearchWord));

  const units = segmentQueryUnits(normalizedQuery);
  if (units.length === 0) return null;

  let totalScore = 0;

  for (const unit of units) {
    let bestUnitScore = directTermScore(unit, availableWords, normalizedName);

    const synonyms = expandQueryTerms(unit);
    for (const candidate of synonyms) {
      if (candidate === unit) continue;
      const candidateScore = synonymCandidateScore(
        candidate,
        availableWords,
        availableStems,
        normalizedName
      );
      if (candidateScore !== null && (bestUnitScore === null || candidateScore < bestUnitScore)) {
        bestUnitScore = candidateScore;
      }
    }

    if (bestUnitScore === null) {
      for (const { key, distance } of findTypoSynonymKeys(unit)) {
        const keySynonyms = synonymIndex.get(key) ?? [];
        for (const candidate of keySynonyms) {
          const candidateScore = synonymCandidateScore(
            candidate,
            availableWords,
            availableStems,
            normalizedName
          );
          if (candidateScore !== null) {
            const combined = distance + candidateScore;
            if (bestUnitScore === null || combined < bestUnitScore) {
              bestUnitScore = combined;
            }
          }
        }
      }
    }

    if (bestUnitScore === null) return null;
    totalScore += bestUnitScore;
  }

  return totalScore;
}

export function rankTypoMatches<T extends { id: string; names: string[] }>(
  query: string,
  products: T[]
): Array<T & { score: number }> {
  return products
    .flatMap((product) => {
      const scores = product.names
        .map((name) => typoMatchScore(query, name))
        .filter((score): score is number => score !== null);
      return scores.length ? [{ ...product, score: Math.min(...scores) }] : [];
    })
    .sort((left, right) => left.score - right.score || left.id.localeCompare(right.id));
}
