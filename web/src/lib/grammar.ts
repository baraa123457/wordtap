/**
 * Grammar & Determiner Checker for WordTap Sentence Evaluation
 *
 * Catches structural English grammar defects that free spelling/grammar APIs miss,
 * specifically missing determiners/articles for singular countable nouns
 * (e.g. "study portion of lesson" -> "study a portion of the lesson"),
 * while strictly honoring the user's leniency rules:
 * - IGNORE capitalization (lowercase "i" or sentence start is NEVER penalized)
 * - IGNORE informal conversational English ("wanna", "gonna", "gotta", "kinda", etc.)
 * - IGNORE punctuation marks (missing period, exclamation, question mark, or commas)
 */

export interface DeterminerIssue {
  word: string;
  rawToken: string;
  index: number;
  insertionIndex?: number;
  isTarget: boolean;
  precedingPreposition?: string;
}

export interface LocalGrammarResult {
  hasStructuralErrors: boolean;
  scorePenalty: number;
  grammarCorrections: string[];
  naturalAlternative: string | null;
  explanation: string | null;
  naturalnessFeedback: string | null;
}

export const DETERMINERS = new Set([
  // Articles
  "a",
  "an",
  "the",
  // Demonstratives
  "this",
  "that",
  "these",
  "those",
  // Possessives (including informal text slang ur/yr)
  "my",
  "your",
  "ur",
  "yr",
  "his",
  "her",
  "its",
  "our",
  "their",
  "whose",
  // Quantifiers & numbers
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "each",
  "every",
  "another",
  "either",
  "neither",
  "any",
  "no",
  "some",
  "all",
  "both",
  "half",
  "several",
  "many",
  "few",
  // Interrogatives & relatives
  "which",
  "what",
  "whatever",
  "whichever",
]);

export const UNCOUNTABLE_NOUNS = new Set([
  "information",
  "advice",
  "news",
  "knowledge",
  "evidence",
  "research",
  "data",
  "feedback",
  "homework",
  "work",
  "traffic",
  "luggage",
  "baggage",
  "furniture",
  "equipment",
  "machinery",
  "software",
  "hardware",
  "money",
  "cash",
  "currency",
  "wealth",
  "poverty",
  "luck",
  "fun",
  "trouble",
  "chaos",
  "courage",
  "confidence",
  "patience",
  "honesty",
  "integrity",
  "redundancy",
  "peace",
  "freedom",
  "justice",
  "safety",
  "health",
  "sleep",
  "stress",
  "behavior",
  "damage",
  "permission",
  "respect",
  "trust",
  "love",
  "hate",
  "anger",
  "joy",
  "hope",
  "fear",
  "beauty",
  "truth",
  "space",
  "time",
  "energy",
  "power",
  "electricity",
  "music",
  "art",
  "poetry",
  "vocabulary",
  "grammar",
  "spelling",
  "slang",
  "history",
  "science",
  "math",
  "mathematics",
  "physics",
  "chemistry",
  "biology",
  "water",
  "milk",
  "coffee",
  "tea",
  "juice",
  "wine",
  "beer",
  "bread",
  "butter",
  "cheese",
  "rice",
  "meat",
  "sugar",
  "salt",
  "pepper",
  "oil",
  "soup",
  "food",
  "air",
  "oxygen",
  "smoke",
  "dust",
  "sand",
  "ice",
  "rain",
  "snow",
  "weather",
  "heat",
  "cold",
  "gold",
  "silver",
  "iron",
  "wood",
  "paper",
  "glass",
  "plastic",
  "cake",
  "sewage",
  "waste",
  "trash",
  "garbage",
  "pollution",
  "mud",
  "filth",
  "dirt",
  "dust",
  "smoke",
  "steam",
  "electricity",
  "energy",
  "evidence",
  "research",
  "knowledge",
  "progress",
  "traffic",
  "furniture",
  "equipment",
  "luggage",
  "software",
  "hardware",
]);

export const COMMON_COUNTABLE_NOUNS = new Set([
  // Core quantity / piece words
  "portion",
  "chunk",
  "piece",
  "share",
  "slice",
  "segment",
  "fraction",
  "section",
  "sample",
  "item",
  "element",
  "factor",
  // Learning & Education
  "lesson",
  "chapter",
  "unit",
  "topic",
  "subject",
  "course",
  "class",
  "lecture",
  "exam",
  "test",
  "quiz",
  "grade",
  // Books & Writing
  "book",
  "page",
  "story",
  "article",
  "essay",
  "novel",
  "letter",
  "message",
  "email",
  "note",
  // Language & Linguistics
  "word",
  "sentence",
  "phrase",
  "paragraph",
  "definition",
  "example",
  "rule",
  "question",
  "answer",
  // Thinking & Action
  "problem",
  "solution",
  "issue",
  "mistake",
  "error",
  "idea",
  "thought",
  "plan",
  "goal",
  "structure",
  "system",
  "hierarchy",
  "framework",
  "model",
  "method",
  "process",
  "strategy",
  "network",
  "dream",
  "reason",
  "cause",
  "effect",
  "result",
  "decision",
  "choice",
  "habit",
  "step",
  // Food & Objects
  "apple",
  "banana",
  "orange",
  "egg",
  "meal",
  "sandwich",
  "cookie",
  // Transportation & Places
  "car",
  "bus",
  "train",
  "plane",
  "bike",
  "bicycle",
  "vehicle",
  "room",
  "house",
  "apartment",
  "kitchen",
  "office",
  "building",
  "door",
  "window",
  "table",
  "chair",
  "desk",
  "city",
  "town",
  "country",
  "hotel",
  "hospital",
  "store",
  "shop",
  // Technology
  "computer",
  "laptop",
  "phone",
  "device",
  "website",
  "app",
  "tool",
  "program",
  "file",
  "document",
  // People & Roles
  "person",
  "man",
  "woman",
  "child",
  "boy",
  "girl",
  "friend",
  "teacher",
  "student",
  "doctor",
  "nurse",
  "worker",
  "boss",
  "colleague",
  "neighbor",
  "stranger",
  "customer",
  "client",
  "member",
  // Work & Entertainment
  "job",
  "career",
  "project",
  "task",
  "meeting",
  "interview",
  "contract",
  "company",
  "business",
  "group",
  "team",
  "game",
  "match",
  "sport",
  "movie",
  "film",
  "video",
  "song",
]);

export const IDIOMATIC_BARE_PATTERNS = [
  /\b(at\s+(home|work|school|church|night|noon|dawn|dusk|sea|peace|rest))\b/i,
  /\b(in\s+(bed|class|hospital|prison|jail|town|fact|place|order|front\s+of|line))\b/i,
  /\b(on\s+(foot|time|duty|vacation|stage|demand|purpose|fire|board|line))\b/i,
  /\b(by\s+(car|bus|train|plane|air|hand|chance|heart|day|night|design))\b/i,
  /\b(day\s+by\s+day|step\s+by\s+step|word\s+for\s+word|face\s+to\s+face|side\s+by\s+side|hand\s+in\s+hand)\b/i,
  /\b(take\s+(part|care|place))\b/i,
  /\b(pay\s+attention|make\s+sense|keep\s+track)\b/i,
  /\b(have|eat)\s+(breakfast|lunch|dinner)\b/i,
  /\b(go|come|leave|stay)\s+home\b/i,
];

const SCAN_STOPPER_RE =
  /^(i|you|he|she|we|they|it|will|shall|can|could|would|should|may|might|must|do|does|did|use|used|uses|using|study|eat|read|write|have|has|had|take|took|make|made|be|been|being|is|are|was|were|see|saw|of|in|on|at|from|to|with|for|about|into|onto|through|without|by|because|and|or|but|if|that|when|while|since|although)$/i;

const AUX_AND_MODALS_RE =
  /\b(is|are|was|were|am|be|been|being|have|has|had|having|do|does|did|done|will|would|shall|should|can|could|may|might|must|wanna|gonna|gotta)\b/i;

const PRONOUN_SUBJECT_RE =
  /\b(i|you|he|she|we|they|it)\s+(?:(?:really|always|never|often|usually|already|just|probably|definitely|gladly|hardly|simply)\s+)?([a-z]+)\b/i;

const VERB_INFLECTION_RE =
  /\b[a-z]{3,}(?:ed|ing|ize|ized|izes|ate|ated|ates|ify|ified|ifies)\b/i;

const COMMON_VERB_RE =
  /\b(is|are|was|were|am|be|been|being|have|has|had|having|do|does|did|done|will|would|shall|should|can|could|may|might|must|study|studied|studies|studying|learn|learned|learns|learning|read|reads|reading|write|wrote|written|writing|eat|ate|eaten|eating|take|took|taken|taking|make|made|makes|making|give|gave|given|giving|see|saw|seen|seeing|look|looked|looks|looking|watch|watched|watches|watching|go|went|gone|going|goes|come|came|comes|coming|get|got|gotten|getting|gets|put|puts|tell|told|tells|telling|ask|asked|asks|asking|work|worked|works|working|feel|felt|feels|feeling|try|tried|tries|trying|use|used|uses|using|find|found|finds|finding|know|knew|known|knows|knowing|think|thought|thinks|thinking|need|needed|needs|needing|want|wanted|wants|wanting|wanna|gonna|gotta|help|helped|helps|helping|buy|bought|buys|buying|play|played|plays|playing|run|ran|runs|running|walk|walked|walks|walking|speak|spoke|spoken|speaks|speaking|talk|talked|talks|talking|show|showed|shown|shows|showing|call|called|calls|calling|keep|kept|keeps|keeping|leave|left|leaves|leaving|bring|brought|brings|bringing|begin|began|begun|begins|beginning|start|started|starts|starting|stand|stood|stands|standing|hear|heard|hears|hearing|let|lets|letting|mean|meant|means|meaning|set|sets|setting|meet|met|meets|meeting|pay|paid|pays|paying|sit|sat|sits|sitting|grow|grew|grown|grows|growing|lose|lost|loses|losing|fall|fell|fallen|falls|falling|send|sent|sends|sending|build|built|builds|building|understand|understood|understands|understanding|draw|drew|drawn|draws|drawing|break|broke|broken|breaks|breaking|spend|spent|spends|spending|cut|cuts|cutting|rise|rose|risen|rises|rising|drive|drove|driven|drives|driving|wear|wore|worn|wears|wearing|choose|chose|chosen|chooses|choosing|eliminate|eliminated|eliminates|eliminating|contain|contained|contains|containing|include|included|includes|including|provide|provided|provides|providing|require|required|requires|requiring|reduce|reduced|reduces|reducing|increase|increased|increases|increasing|improve|improved|improves|improving)\b/i;

// Words that, right before a number, mean the number really is a quantity
// ("I have 3 apple" is an agreement error; "vitamin b 12 deficiency" is not).
const QUANTITY_LEAD_WORDS = new Set([
  "i", "you", "he", "she", "we", "they", "it",
  "have", "has", "had", "got", "get", "gets", "take", "took", "takes",
  "need", "needs", "needed", "buy", "bought", "eat", "ate", "read", "wrote",
  "see", "saw", "add", "is", "are", "was", "were", "with", "of", "for", "in",
  "at", "by", "from", "to", "than", "only", "just", "about", "around", "over",
  "under", "nearly", "almost", "and", "or", "these", "those", "the", "a", "an",
]);

/**
 * LanguageTool's CD_NN rule ("number followed by a singular noun") fires on names that
 * contain a number, e.g. "vitamin b 12 deficiency" -> "12 deficiencies", "Windows 10 update",
 * "type 2 ...". When the number is attached to a label word (not a quantity lead-in),
 * the suggestion is a false positive and must be ignored.
 */
export function isNumberLabelFalsePositive(
  sentence: string,
  offset: number,
  length: number,
  ruleId?: string,
): boolean {
  if ((ruleId || "").toUpperCase() !== "CD_NN") return false;
  const end = offset + length;
  const numRe = /\b\d+(?:[.,]\d+)?\b/g;
  let m: RegExpExecArray | null;
  while ((m = numRe.exec(sentence)) !== null) {
    const numEnd = m.index + m[0].length;
    // Only numbers inside, or directly before, the flagged span matter.
    if (numEnd < offset - 1 || numEnd > end) continue;
    const prev = sentence.slice(0, m.index).trimEnd().match(/([A-Za-z]+)$/)?.[1]?.toLowerCase();
    if (!prev) continue; // number opens the phrase -> genuine quantity
    if (QUANTITY_LEAD_WORDS.has(prev)) continue;
    return true;
  }
  return false;
}

export function isPluralNoun(token: string): boolean {
  const w = token.toLowerCase();
  const nonPlurals = new Set([
    "bus",
    "class",
    "glass",
    "dress",
    "boss",
    "gas",
    "lens",
    "status",
    "canvas",
    "process",
    "business",
    "access",
    "success",
    "address",
    "progress",
    "grass",
    "cross",
    "mass",
    "crisis",
    "analysis",
    "basis",
    "species",
    "series",
  ]);
  if (nonPlurals.has(w)) return false;
  if (["people", "children", "men", "women", "teeth", "feet", "mice", "data", "criteria"].includes(w)) {
    return true;
  }
  return w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us") && !w.endsWith("is");
}

export function detectDeterminerIssues(
  sentence: string,
  targetWord: string,
  partOfSpeech?: string,
): DeterminerIssue[] {
  const isPosNoun = !partOfSpeech || /noun/i.test(partOfSpeech);
  const cleanTarget = targetWord.trim().toLowerCase();
  const rawTokens = sentence.trim().split(/\s+/);
  const issues: DeterminerIssue[] = [];

  // Match idiomatic bare noun ranges across the sentence
  const matchedIdiomRanges: Array<{ start: number; end: number }> = [];
  for (const regex of IDIOMATIC_BARE_PATTERNS) {
    let match: RegExpExecArray | null;
    const globalRegex = new RegExp(regex.source, "gi");
    while ((match = globalRegex.exec(sentence)) !== null) {
      matchedIdiomRanges.push({ start: match.index, end: match.index + match[0].length });
    }
  }

  let charOffset = 0;
  rawTokens.forEach((rawToken, idx) => {
    const tokenStart = sentence.indexOf(rawToken, charOffset);
    charOffset = tokenStart >= 0 ? tokenStart + rawToken.length : charOffset + rawToken.length;
    const tokenEnd = charOffset;

    // Skip if within an idiomatic bare prepositional phrase
    const isIdiom = matchedIdiomRanges.some((r) => tokenStart >= r.start && tokenEnd <= r.end);
    if (isIdiom) return;

    const clean = rawToken.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    if (!clean) return;

    const isTarget = clean === cleanTarget;
    const isKnownCountable = COMMON_COUNTABLE_NOUNS.has(clean);
    const isTargetCountableNoun = isTarget && isPosNoun && !UNCOUNTABLE_NOUNS.has(clean);

    if ((isTargetCountableNoun || isKnownCountable) && !isPluralNoun(clean) && !UNCOUNTABLE_NOUNS.has(clean)) {
      // Look back for a determiner or possessive ('s)
      let hasDeterminer = false;
      let precedingPrep: string | undefined;
      let insertionIdx = idx;

      for (let prev = idx - 1; prev >= Math.max(0, idx - 4); prev--) {
        const prevClean = rawTokens[prev]!.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
        if (!prevClean) continue;

        if (DETERMINERS.has(prevClean) || prevClean.endsWith("'s") || prevClean.endsWith("'")) {
          hasDeterminer = true;
          break;
        }

        // Record direct preposition if immediately before noun (e.g. "of lesson")
        if (
          prev === idx - 1 &&
          /^(of|in|on|at|from|to|with|for|about|into|onto|through|without)$/i.test(prevClean)
        ) {
          precedingPrep = prevClean;
        }

        // Stop scanning back if hitting a verb, pronoun, clause boundary, or preposition
        if (SCAN_STOPPER_RE.test(prevClean) || COMMON_VERB_RE.test(prevClean)) {
          break;
        }

        // If this previous token is an adjective/adverb modifying the noun (e.g. "hierarchical", "clear"),
        // the article should precede the entire noun phrase!
        insertionIdx = prev;
      }

      if (!hasDeterminer) {
        issues.push({
          word: clean,
          rawToken,
          index: idx,
          insertionIndex: insertionIdx,
          isTarget,
          precedingPreposition: precedingPrep,
        });
      }
    }
  });

  return issues;
}

export function buildNaturalAlternative(sentence: string, issues: DeterminerIssue[]): string {
  const tokens = sentence.trim().split(/\s+/);
  const insertMap = new Map<number, DeterminerIssue>();
  for (const issue of issues) {
    const insertAt = typeof issue.insertionIndex === "number" ? issue.insertionIndex : issue.index;
    insertMap.set(insertAt, issue);
  }

  const reconstructed: string[] = [];
  tokens.forEach((token, idx) => {
    const issue = insertMap.get(idx);
    if (issue) {
      const prev = idx > 0 ? tokens[idx - 1]!.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "") : "";
      const firstWord = tokens[idx]!.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
      const isVowelStart = /^[aeiou]/i.test(firstWord);
      // After prepositions like "of" or "in", standard English uses "the", else "a" / "an"
      const article =
        prev === "of" || prev === "in" || prev === "on" || prev === "to"
          ? "the"
          : isVowelStart
            ? "an"
            : "a";
      reconstructed.push(article);
    }
    reconstructed.push(token);
  });

  let result = reconstructed.join(" ");

  // Expand common informal shorthand in the polished natural alternative
  result = result
    .replace(/\bur\b/gi, (match) => (match[0] === match[0]?.toUpperCase() ? "Your" : "your"))
    .replace(/\bu\b/gi, (match) => (match[0] === match[0]?.toUpperCase() ? "You" : "you"))
    .replace(/\bim\b/gi, (match) => (match[0] === match[0]?.toUpperCase() ? "I'm" : "I'm"))
    .replace(/\bdont\b/gi, (match) => (match[0] === match[0]?.toUpperCase() ? "Don't" : "don't"))
    .replace(/\bcant\b/gi, (match) => (match[0] === match[0]?.toUpperCase() ? "Can't" : "can't"))
    .replace(/\bwont\b/gi, (match) => (match[0] === match[0]?.toUpperCase() ? "Won't" : "won't"));

  // Capitalize first character
  if (result.length > 0) {
    result = result[0]!.toUpperCase() + result.slice(1);
  }
  // Ensure standalone 'i' is capitalized
  result = result.replace(/\bi\b/g, "I");
  // Ensure trailing period
  if (!/[.!?]$/.test(result)) {
    result += ".";
  }
  return result;
}

export function detectFragmentIssue(
  sentence: string,
  targetWord?: string,
  partOfSpeech?: string,
): string | null {
  const clean = sentence.replace(/\s+/g, " ").trim();
  const tokens = clean.split(/\s+/).filter(Boolean);
  if (tokens.length < 3) return null;

  // 1. If target word is practiced as a verb or appears in verb form in the sentence
  const isPosVerb = Boolean(partOfSpeech && /verb/i.test(partOfSpeech));
  if (isPosVerb && targetWord) {
    const targetClean = targetWord.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    if (targetClean.length > 0) {
      const targetReg = new RegExp(`\\b${targetClean}(?:ed|ing|s|es)?\\b`, "i");
      if (targetReg.test(clean)) return null;
    }
  }

  // 2. Auxiliary, modal, or copula
  if (AUX_AND_MODALS_RE.test(clean)) return null;

  // 3. Subject pronoun followed by action word (e.g. "I accumulated", "they study")
  if (PRONOUN_SUBJECT_RE.test(clean)) return null;

  // 4. Regular verb inflections (-ed, -ing, -ize, -ate, -ify)
  if (VERB_INFLECTION_RE.test(clean)) return null;

  // 5. Common verbs list
  if (COMMON_VERB_RE.test(clean)) return null;

  // If none of the above are present, it is a noun phrase fragment (e.g. "a large portion of the lesson")
  return 'Your sentence appears to be missing a main verb (action or linking verb, such as "is", "was", or "studied").';
}

/** High-confidence target-word role errors, independent of punctuation/casing. */
export function detectTargetUsageIssues(sentence: string, word: string, partOfSpeech = ""): string[] {
  // Only enforce noun-only roles; words with a verb sense (e.g. play) may legitimately be verbs.
  if (!/\bnoun\b/i.test(partOfSpeech) || /\bverb\b/i.test(partOfSpeech)) return [];
  const target = word.trim().toLowerCase();
  if (!/^[a-z][a-z'-]*$/.test(target)) return [];
  const tokens = sentence.toLowerCase().match(/[a-z]+(?:['-][a-z]+)*/g) || [];
  const subjects = new Set(["i", "you", "he", "she", "we", "they", "it"]);
  const objects = new Set(["me", "him", "her", "us", "them", "you", "it", "myself", "themselves"]);
  const singularDeterminers = new Set(["a", "an", "every", "each", "this", "that", "another", "one"]);
  const issues: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] !== target) continue;
    if (subjects.has(tokens[i - 1] || "") && objects.has(tokens[i + 1] || "")) {
      issues.push(`"${word}" is a noun, not an action verb. Use a real verb with the noun instead.`);
    }
    if (isPluralNoun(target) && singularDeterminers.has(tokens[i - 1] || "")) {
      issues.push(`"${word}" is plural. Use a plural determiner (such as "these" or "some") instead of "${tokens[i - 1]}".`);
    }
    if (isPluralNoun(target) && ["a", "an", "every", "each", "this", "that", "another"].includes(tokens[i - 2] || "") && !subjects.has(tokens[i - 1] || "")) {
      // Recognize the common article + adjective + plural noun structure, not arbitrary clauses.
      if (/^(crucial|important|major|small|big|new|old|good|bad|key|great|serious|minor)$/.test(tokens[i - 1] || "")) issues.push(`"${word}" is plural and cannot follow a singular article or determiner.`);
    }
  }
  return [...new Set(issues)];
}

// Conservative offline spelling corrections: only known, unambiguous misspellings.
// Do not guess unfamiliar names, dialect words, or valid alternative spellings.
const COMMON_MISSPELLINGS: Readonly<Record<string, string>> = {
  cermony: "ceremony", ceremoney: "ceremony", ceromony: "ceremony", cerimoney: "ceremony",
  accomodate: "accommodate", accomodation: "accommodation", acheive: "achieve", acheivement: "achievement",
  adress: "address", aggresive: "aggressive", aparent: "apparent", appearence: "appearance",
  arguement: "argument", beleive: "believe", belive: "believe", begining: "beginning",
  buisness: "business", calender: "calendar", commitee: "committee", commited: "committed",
  concious: "conscious", definately: "definitely", definetly: "definitely", desicion: "decision",
  diffrent: "different", diferent: "different", dissapear: "disappear", embarassed: "embarrassed",
  enviroment: "environment", enviornment: "environment", existance: "existence", experiance: "experience",
  febuary: "February", foriegn: "foreign", freind: "friend", freinds: "friends", goverment: "government",
  grammer: "grammar", happend: "happened", harrass: "harass", hieght: "height",
  immediatly: "immediately", independant: "independent", intresting: "interesting", knowlege: "knowledge",
  langauge: "language", liason: "liaison", libary: "library", maintenence: "maintenance",
  managment: "management", millenium: "millennium", mispell: "misspell", neccessary: "necessary",
  necesary: "necessary", noticable: "noticeable", occassion: "occasion", occured: "occurred",
  occurence: "occurrence", oportunity: "opportunity", oppurtunity: "opportunity", peice: "piece",
  persue: "pursue", posession: "possession", prefered: "preferred", priviledge: "privilege",
  pronounciation: "pronunciation", recieve: "receive", recieved: "received",
  recomend: "recommend", relevent: "relevant", rember: "remember", responsability: "responsibility",
  resturant: "restaurant", rythym: "rhythm", seperate: "separate", seperately: "separately",
  similiar: "similar", sincerly: "sincerely", succesful: "successful", sucess: "success",
  suprised: "surprised", tommorow: "tomorrow", tommorrow: "tomorrow", truely: "truly",
  untill: "until", usefull: "useful", vaccum: "vacuum", wierd: "weird", writting: "writing",
  inaproppriate: "inappropriate", inapropriate: "inappropriate", hipothetical: "hypothetical",
  acumulated: "accumulated", accumlated: "accumulated", manditory: "mandatory",
};

function fixKnownSpelling(sentence: string, targetWord: string): { corrected: string; suggestions: string[] } {
  const suggestions = new Set<string>();
  const corrected = sentence.replace(/\b[A-Za-z]+\b/g, token => {
    const lower = token.toLowerCase();
    const replacement = Object.hasOwn(COMMON_MISSPELLINGS, lower) ? COMMON_MISSPELLINGS[lower] : undefined;
    if (!replacement || lower === targetWord.toLowerCase()) return token;
    const fixed = token === token.toUpperCase() ? replacement.toUpperCase() : /^[A-Z]/.test(token) ? replacement[0].toUpperCase() + replacement.slice(1) : replacement;
    suggestions.add(`Spelling: try "${fixed}" instead of "${token}".`);
    return fixed;
  });
  return { corrected, suggestions: [...suggestions] };
}

export function evaluateGrammarLocally(params: {
  sentence: string;
  word: string;
  partOfSpeech?: string;
}): LocalGrammarResult {
  const { sentence, word, partOfSpeech } = params;
  const determinerIssues = detectDeterminerIssues(sentence, word, partOfSpeech);
  const fragmentIssue = detectFragmentIssue(sentence, word, partOfSpeech);

  const usageIssues = detectTargetUsageIssues(sentence, word, partOfSpeech);
  // A result clause ("that's why ...") after an independent clause needs a boundary.
  const fusedResultClause = /[a-z0-9]\s+that['’]s why\s+(?:i|you|he|she|we|they|it)\b/i.test(sentence)
    && /\b(?:is|are|was|were|am|has|have|had|like|love|hate|want|know)\b/i.test(sentence.split(/that['’]s why/i)[0] || "");

  const spelling = fixKnownSpelling(sentence, word);
  const grammarCorrections: string[] = [...usageIssues, ...spelling.suggestions];
  let scorePenalty = usageIssues.length * 35 + spelling.suggestions.length * 10;
  const agreementRules: Array<[RegExp, string]> = [
    [/\b(?:he|she|it)\s+(?:are|am|have|do)\b/i, "Use is, has or does with he, she and it."],
    [/\b(?:we|they|you)\s+(?:is|am|has|does)\b/i, "Use are, have or do with we, they and you."],
    [/\bi\s+(?:is|are|has|does)\b/i, "Use am, have or do with I."],
    [/\b(?:he|she|it)\s+(?:go|want|like|love|hate|need|work|play|study|think|know|eat|drink|make|take|say|tell|live|walk|run|watch|read|speak|believe)\b/i, "In the simple present, add -s or -es to the verb after he, she or it."],
    [/\b(?:can|could|will|would|should|must|may|might|did|does)\s+(?:goes|went|played|plays|likes|liked|wants|wanted|studies|studied|works|worked|eats|ate|takes|took|has|had|is|are|was|were)\b/i, "Use the base form of the verb after a modal or do/does/did."],
    [/\b(?:i am|he is|she is|we are|they are|you are)\s+(?:play|go|eat|drink|study|work|walk|run|watch|read|speak)\b/i, "After am/is/are, use the -ing form for an ongoing action, or remove the helping verb for simple present."],
  ];
  for (const [pattern, message] of agreementRules) {
    if (pattern.test(sentence)) {
      grammarCorrections.push(message);
      scorePenalty += 25;
    }
  }

  if (fusedResultClause) {
    grammarCorrections.push("Separate the two complete thoughts with a period or semicolon before \"that's why\".");
    scorePenalty += 15;
  }

  if (fragmentIssue) {
    grammarCorrections.push(fragmentIssue);
    scorePenalty += 35;
  }

  for (const issue of determinerIssues) {
    if (issue.isTarget) {
      const displayTarget = word.toLowerCase();
      grammarCorrections.push(
        `Add an article before "${word}": try "a ${displayTarget}" or "the ${displayTarget}".`,
      );
      scorePenalty += 25;
    } else {
      const prepNote = issue.precedingPreposition
        ? ` (e.g. "${issue.precedingPreposition} the ${issue.word}")`
        : "";
      grammarCorrections.push(
        `Add an article before "${issue.word}": try "the ${issue.word}" or "a ${issue.word}"${prepNote}.`,
      );
      scorePenalty += 20;
    }
  }

  const hasStructuralErrors = grammarCorrections.length > 0;
  let naturalAlternative =
    determinerIssues.length > 0 ? buildNaturalAlternative(sentence, determinerIssues) : null;
  if (fusedResultClause) {
    const fixed = (naturalAlternative || sentence).replace(/([a-z0-9])\s+that['’]s why/gi, "$1. That's why").replace(/\bi\b/g, "I").trim();
    naturalAlternative = fixed[0]!.toUpperCase() + fixed.slice(1) + (/[.!?]$/.test(fixed) ? "" : ".");
  }

  if (spelling.suggestions.length > 0) {
    naturalAlternative = fixKnownSpelling(naturalAlternative || sentence, word).corrected;
  }
  // Give an explicit correction for unambiguous subject/verb agreement errors.
  const agreementFixes: Array<[RegExp, Record<string, string>]> = [
    [/\b(he|she|it)\s+(are|am|have|do)\b/gi, { are: "is", am: "is", have: "has", do: "does" }],
    [/\b(we|they|you)\s+(is|am|has|does)\b/gi, { is: "are", am: "are", has: "have", does: "do" }],
    [/\b(i)\s+(is|are|has|does)\b/gi, { is: "am", are: "am", has: "have", does: "do" }],
    [/\b(he|she|it)\s+(go|want|like|love|hate|need|work|play|study|think|know|eat|drink|make|take|say|tell|live|walk|run|watch|read|speak|believe)\b/gi,
      { go: "goes", study: "studies", watch: "watches" }],
  ];
  let correctedAgreement = naturalAlternative || sentence;
  for (const [pattern, replacements] of agreementFixes) {
    correctedAgreement = correctedAgreement.replace(pattern, (match, subject: string, verb: string) => {
      const lower = verb.toLowerCase();
      const replacement = replacements[lower] ?? `${lower}s`;
      grammarCorrections.push(`Agreement: try "${replacement}" instead of "${verb}".`);
      return `${subject}${match.slice(subject.length, match.length - verb.length)}${replacement}`;
    });
  }
  if (correctedAgreement !== (naturalAlternative || sentence)) naturalAlternative = correctedAgreement;
  let explanation: string | null = null;
  let naturalnessFeedback: string | null = null;

  if (usageIssues.length > 0) {
    explanation = usageIssues[0]!;
    naturalnessFeedback = "Use the target word in the correct grammatical role and try again.";
  } else if (determinerIssues.length > 0) {
    const issueWords = determinerIssues.map((i) => `"${i.word}"`).join(" and ");
    explanation = `Singular countable nouns like ${issueWords} require an article (such as "a", "an", or "the") in English.`;
    naturalnessFeedback = "Add the missing articles to make your sentence grammatically complete and natural.";
  } else if (fusedResultClause) {
    explanation = "You joined two independent clauses without a sentence boundary.";
    naturalnessFeedback = "Separate the thoughts to make the sentence clearer.";
  } else if (spelling.suggestions.length > 0) {
    explanation = "Check the highlighted spelling corrections, then try again.";
    naturalnessFeedback = "The highlighted words have common spelling errors.";
  } else if (fragmentIssue) {
    explanation = "A complete English sentence needs both a subject and a verb.";
    naturalnessFeedback = "Add an action or linking verb to turn this phrase into a full sentence.";
  }

  return {
    hasStructuralErrors,
    scorePenalty,
    grammarCorrections,
    naturalAlternative,
    explanation,
    naturalnessFeedback,
  };
}
