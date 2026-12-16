export type VerbTenseType =
  | "base"
  | "past"
  | "past_participle"
  | "present_participle"
  | "third_person";

export interface VerbConjugation {
  base: string;
  past: string;
  pastParticiple: string;
  presentParticiple: string;
  thirdPerson: string;
  currentTenses: VerbTenseType[];
  tenseLabelEn: string;
  tenseLabelAr: string;
  isIrregular: boolean;
}

// Comprehensive dictionary of common English irregular verbs: [base, past, pastParticiple]
const IRREGULAR_VERBS: [string, string, string][] = [
  ["arise", "arose", "arisen"],
  ["awake", "awoke", "awoken"],
  ["be", "was", "been"],
  ["bear", "bore", "born"],
  ["beat", "beat", "beaten"],
  ["become", "became", "become"],
  ["begin", "began", "begun"],
  ["bend", "bent", "bent"],
  ["bet", "bet", "bet"],
  ["bind", "bound", "bound"],
  ["bite", "bit", "bitten"],
  ["bleed", "bled", "bled"],
  ["blow", "blew", "blown"],
  ["break", "broke", "broken"],
  ["breed", "bred", "bred"],
  ["bring", "brought", "brought"],
  ["build", "built", "built"],
  ["burn", "burned", "burned"],
  ["burst", "burst", "burst"],
  ["buy", "bought", "bought"],
  ["cast", "cast", "cast"],
  ["catch", "caught", "caught"],
  ["choose", "chose", "chosen"],
  ["cling", "clung", "clung"],
  ["come", "came", "come"],
  ["cost", "cost", "cost"],
  ["creep", "crept", "crept"],
  ["cut", "cut", "cut"],
  ["deal", "dealt", "dealt"],
  ["dig", "dug", "dug"],
  ["do", "did", "done"],
  ["draw", "drew", "drawn"],
  ["dream", "dreamed", "dreamed"],
  ["drink", "drank", "drunk"],
  ["drive", "drove", "driven"],
  ["eat", "ate", "eaten"],
  ["fall", "fell", "fallen"],
  ["feed", "fed", "fed"],
  ["feel", "felt", "felt"],
  ["fight", "fought", "fought"],
  ["find", "found", "found"],
  ["flee", "fled", "fled"],
  ["fly", "flew", "flown"],
  ["forbid", "forbade", "forbidden"],
  ["forget", "forgot", "forgotten"],
  ["forgive", "forgave", "forgiven"],
  ["freeze", "froze", "frozen"],
  ["get", "got", "gotten"],
  ["give", "gave", "given"],
  ["go", "went", "gone"],
  ["grow", "grew", "grown"],
  ["hang", "hung", "hung"],
  ["have", "had", "had"],
  ["hear", "heard", "heard"],
  ["hide", "hid", "hidden"],
  ["hit", "hit", "hit"],
  ["hold", "held", "held"],
  ["hurt", "hurt", "hurt"],
  ["keep", "kept", "kept"],
  ["kneel", "knelt", "knelt"],
  ["know", "knew", "known"],
  ["lay", "laid", "laid"],
  ["lead", "led", "led"],
  ["lean", "leaned", "leaned"],
  ["leap", "leaped", "leaped"],
  ["learn", "learned", "learned"],
  ["leave", "left", "left"],
  ["lend", "lent", "lent"],
  ["let", "let", "let"],
  ["lie", "lay", "lain"],
  ["light", "lit", "lit"],
  ["lose", "lost", "lost"],
  ["make", "made", "made"],
  ["mean", "meant", "meant"],
  ["meet", "met", "met"],
  ["pay", "paid", "paid"],
  ["prove", "proved", "proven"],
  ["put", "put", "put"],
  ["quit", "quit", "quit"],
  ["read", "read", "read"],
  ["ride", "rode", "ridden"],
  ["ring", "rang", "rung"],
  ["rise", "rose", "risen"],
  ["run", "ran", "run"],
  ["say", "said", "said"],
  ["see", "saw", "seen"],
  ["seek", "sought", "sought"],
  ["sell", "sold", "sold"],
  ["send", "sent", "sent"],
  ["set", "set", "set"],
  ["shake", "shook", "shaken"],
  ["shine", "shone", "shone"],
  ["shoot", "shot", "shot"],
  ["show", "showed", "shown"],
  ["shrink", "shrank", "shrunk"],
  ["shut", "shut", "shut"],
  ["sing", "sang", "sung"],
  ["sink", "sank", "sunk"],
  ["sit", "sat", "sat"],
  ["sleep", "slept", "slept"],
  ["slide", "slid", "slid"],
  ["smell", "smelled", "smelled"],
  ["speak", "spoke", "spoken"],
  ["speed", "sped", "sped"],
  ["spell", "spelled", "spelled"],
  ["spend", "spent", "spent"],
  ["spill", "spilled", "spilled"],
  ["spin", "spun", "spun"],
  ["spit", "spat", "spat"],
  ["split", "split", "split"],
  ["spread", "spread", "spread"],
  ["stand", "stood", "stood"],
  ["steal", "stole", "stolen"],
  ["stick", "stuck", "stuck"],
  ["sting", "stung", "stung"],
  ["strike", "struck", "struck"],
  ["swear", "swore", "sworn"],
  ["sweep", "swept", "swept"],
  ["swim", "swam", "swum"],
  ["swing", "swung", "swung"],
  ["take", "took", "taken"],
  ["teach", "taught", "taught"],
  ["tear", "tore", "torn"],
  ["tell", "told", "told"],
  ["think", "thought", "thought"],
  ["throw", "threw", "thrown"],
  ["understand", "understood", "understood"],
  ["undertake", "undertook", "undertaken"],
  ["upset", "upset", "upset"],
  ["overcome", "overcame", "overcome"],
  ["overtake", "overtook", "overtaken"],
  ["undo", "undid", "undone"],
  ["redo", "redid", "redone"],
  ["rewrite", "rewrote", "rewritten"],
  ["withstand", "withstood", "withstood"],
  ["wake", "woke", "woken"],
  ["wear", "wore", "worn"],
  ["win", "won", "won"],
  ["withdraw", "withdrew", "withdrawn"],
  ["write", "wrote", "written"],
];

// English spelling depends on the stress of the final syllable, not word length.
// The one-vowel rule covers stop/run/plan; these common stressed multi-syllable
// verbs also double their final consonant (but open, visit and happen do not).
const STRESSED_FINAL = new Set([
  "admit", "begin", "commit", "compel", "confer", "control", "defer", "deter",
  "equip", "excel", "expel", "forget", "incur", "infer", "occur", "omit",
  "permit", "prefer", "propel", "recur", "refer", "regret", "repel", "submit",
  "transfer", "transmit", "upset", "quiz",
]);

function doublesFinalConsonant(base: string): boolean {
  return STRESSED_FINAL.has(base) || /^(?:[bcdfghjklmnpqrstvwxyz]|qu)+[aeiou][bcdfghjklmnpqrstvz]$/.test(base);
}

// Generate continuous (-ing) form.
export function getPresentParticiple(base: string): string {
  const b = base.toLowerCase();
  if (b === "be") return "being";
  if (b.endsWith("ie")) return b.slice(0, -2) + "ying";
  if (b.endsWith("ee") || b.endsWith("oe") || b.endsWith("ye") || b === "singe") return b + "ing";
  if (b.endsWith("e") && b.length > 2) return b.slice(0, -1) + "ing";
  if (b.endsWith("ic")) return b + "king";
  if (doublesFinalConsonant(b)) return b + b.slice(-1) + "ing";
  return b + "ing";
}

// Generate 3rd person singular (-s / -es) form.
export function getThirdPersonSingular(base: string): string {
  const b = base.toLowerCase();
  if (b === "be") return "is";
  if (b === "have") return "has";
  if (b === "do") return "does";
  if (b === "go") return "goes";
  if (b === "quiz") return "quizzes";
  if (/(?:s|sh|ch|x|z|o)$/.test(b)) return b + "es";
  if (b.endsWith("y") && b.length > 1 && !/[aeiou]y$/.test(b)) return b.slice(0, -1) + "ies";
  return b + "s";
}

// Generate regular past / past participle (-ed) form.
export function getRegularPast(base: string): string {
  const b = base.toLowerCase();
  if (b.endsWith("e")) return b + "d";
  if (b.endsWith("y") && b.length > 1 && !/[aeiou]y$/.test(b)) return b.slice(0, -1) + "ied";
  if (b.endsWith("ic")) return b + "ked";
  if (doublesFinalConsonant(b)) return b + b.slice(-1) + "ed";
  return b + "ed";
}

// A local vocabulary of common regular verb lemmas. Index by FORWARD
// conjugation instead of trying to choose between ambiguous reverse stems:
// convinced -> convince, not convinc; opened -> open, not openn.
// Unknown words require a dictionary-confirmed lemma, never a fabricated one.
const REGULAR_BASES = new Set(`
  abandon abolish absorb abuse accelerate accept accompany accomplish account accumulate
  accuse achieve acknowledge acquire act activate adapt add address adjust admire admit adopt
  advance advertise advise affect afford agree aid alert allow alter amaze amuse analyse analyze
  announce annoy answer anticipate apologize appeal appear apply appoint appreciate approach
  approve argue arrange arrest arrive ask assemble assess assist assume assure attach attack
  attempt attend attract avoid await bake balance ban bang bargain base bathe behave believe belong bless
  block boil book borrow bounce brake branch breathe brush bother calculate call calm cancel
  capture care carry carve cause celebrate challenge change charge chase chat check claim clarify
  clean clear climb clip close coach collect combine comfort command comment commit communicate
  compare compete complain complete complicate compose concentrate concern conclude confirm
  confuse connect consider consist construct consult contact contain continue contribute control
  convert convey convince cook copy correct cough count cover crash create criticize cross cure
  cycle damage dance dare date debate decide declare decline decorate decrease delay deliver
  demand demonstrate deny depend deposit describe deserve design destroy detect determine develop
  devote dictate die differ direct disagree disappear disappoint discover discuss dislike dismiss
  display disturb divide doubt drag dress drop dry earn educate eliminate embarrass embrace employ
  enable encourage end enforce engage enhance enjoy ensure enter entertain escape estimate
  evaluate examine exceed exchange excite excuse exercise exist expand expect explain explore
  expose express extend face fail fancy fasten favor fear file fill film finish fire fix flash
  float flow focus fold follow force form found frame frighten fry function gain gather generate
  govern grab graduate grant greet guess guide handle happen harm hate heal heat help hesitate
  hire hope hug hunt identify ignore illustrate imagine imitate imagine implement imply improve
  include increase influence inform inject injure insert inspect inspire install instruct insure
  integrate intend introduce invent invest invite involve isolate issue join joke judge jump
  justify kick kiss knock label land last laugh launch limit like link list listen live load
  locate lock long look love lower maintain manage mark marry measure mention merge mind miss
  mix model modify monitor motivate move multiply murder name need notice notify number obey
  object observe obtain occupy occur offer omit open operate order organize overcome owe own
  pack paint panic park participate pass paste pause perform permit persuade phone photograph
  pick plan plant play please plug point polish possess post pour practice practise praise pray
  prefer prepare present preserve press prevent print proceed process produce promise promote
  pronounce propose protect prove provide publish pull punish purchase push qualify question
  quiz quit race rain raise reach realize receive recommend record recover recruit reduce refer
  recognize recognise realise relate reflect refuse register regret reject relax release rely remain remember remind remove
  rent repair repeat replace reply report represent request require rescue research resemble
  reserve resign resist resolve respond rest restore result return review revise risk roll
  rub ruin rush save scare search secure select separate serve settle shape share shift ship
  shock shop shout sign signal simplify skip slow smile smoke solve sort sound specialize
  specify spread squeeze start stay step stimulate stop store strengthen study submit succeed
  suffer suggest suit summarize supply support suppose surprise surround suspect switch talk
  target taste thank threaten tie touch train transfer transform translate transport travel
  treat trick trim trust try turn type unlock unpack update upgrade use validate value vanish
  vary verify visit vote wait walk want warn wash waste watch water wave weigh welcome whisper
  wish witness wonder work worry wrap yell yield zoom
  accuse alleviate amend amplify arrange ascertain assign associate authorize automate
  characterize classify collaborate compensate compile comprehend conceal confess conform
  confront conserve consolidate constrain contemplate contradict coordinate cultivate deceive
  deduct dedicate delegate derive designate deteriorate diagnose differentiate dilute diminish
  disclose disprove distinguish distribute document dominate donate elaborate enforce escalate
  establish exaggerate exclude facilitate familiarize formulate frustrate fulfill guarantee
  highlight humiliate illuminate immerse incorporate indicate illustrate initiate innovate
  interfere interpret intervene investigate invigorate liberate manipulate mediate negotiate
  nominate normalize originate outline overlook penetrate perceive persist populate postpone
  predict prescribe prioritize prohibit prosecute provoke pursue reassure reconcile refine
  reinforce reimburse reiterate rejuvenate relocate renounce renovate reproduce restore
  restrict retrieve reveal revoke rotate sacrifice satisfy simulate specify stabilize
  substitute supervise sustain tackle tolerate trace underestimate underline undertake
  unify utilize withdraw apologise organise specialise summarise familiarise prioritise utilise
`.trim().split(/\s+/));

const BASE_TO_IRREGULAR = new Map<string, [string, string]>();
const IRREGULAR_INFLECTIONS = new Map<string, string>();
const REGULAR_INFLECTIONS = new Map<string, string>();

for (const [base, past, pp] of IRREGULAR_VERBS) {
  BASE_TO_IRREGULAR.set(base, [past, pp]);
  for (const form of [base, past, pp, getPresentParticiple(base), getThirdPersonSingular(base)]) {
    if (!IRREGULAR_INFLECTIONS.has(form)) IRREGULAR_INFLECTIONS.set(form, base);
  }
}
for (const base of REGULAR_BASES) {
  if (BASE_TO_IRREGULAR.has(base)) continue;
  for (const form of [base, getRegularPast(base), getPresentParticiple(base), getThirdPersonSingular(base)]) {
    if (!REGULAR_INFLECTIONS.has(form)) REGULAR_INFLECTIONS.set(form, base);
  }
}

function getTenseLabels(tenses: VerbTenseType[]): { en: string; ar: string } {
  if (tenses.includes("past") && tenses.includes("past_participle")) {
    return { en: "Past Simple (V2) & Past Participle (V3)", ar: "ماضي بسيط وتصريف ثالث" };
  }
  if (tenses.includes("past")) {
    return { en: "Past Simple (V2)", ar: "الماضي البسيط" };
  }
  if (tenses.includes("past_participle")) {
    return { en: "Past Participle (V3)", ar: "التصريف الثالث للفعل" };
  }
  if (tenses.includes("present_participle")) {
    return { en: "Continuous / Gerund (-ing)", ar: "المضارع المستمر / اسم الفاعل" };
  }
  if (tenses.includes("third_person")) {
    return { en: "3rd Person Singular (-s)", ar: "المضارع للمفرد الغائب" };
  }
  return { en: "Present / Base Form (V1)", ar: "المصدر / المضارع البسيط" };
}

function cleanVerbWord(value: string): string {
  const word = value.trim().toLowerCase();
  return /^[a-z]{2,30}$/.test(word) ? word : "";
}

function conjugationForBase(word: string, base: string): VerbConjugation | null {
  const irregular = BASE_TO_IRREGULAR.get(base);
  const past = irregular?.[0] ?? getRegularPast(base);
  const pastParticiple = irregular?.[1] ?? past;
  const presentParticiple = getPresentParticiple(base);
  const thirdPerson = getThirdPersonSingular(base);
  const currentTenses: VerbTenseType[] = [];
  if (word === base) currentTenses.push("base");
  if (word === past) currentTenses.push("past");
  if (word === pastParticiple) currentTenses.push("past_participle");
  if (word === presentParticiple) currentTenses.push("present_participle");
  if (word === thirdPerson) currentTenses.push("third_person");
  if (currentTenses.length === 0) return null;
  const { en, ar } = getTenseLabels(currentTenses);
  return {
    base, past, pastParticiple, presentParticiple, thirdPerson, currentTenses,
    tenseLabelEn: en, tenseLabelAr: ar, isIrregular: Boolean(irregular),
  };
}

/**
 * Only display known or dictionary-confirmed verb forms. A provider's hint
 * must actually conjugate back to the input, and a known lemma beats an
 * unknown/truncated hint (e.g. "convinc").
 */
export function getVerbConjugation(rawWord: string, hintBase?: string): VerbConjugation | null {
  const word = cleanVerbWord(rawWord || "");
  if (!word) return null;
  const hint = cleanVerbWord(hintBase || "");
  if (hint && hint !== word && (BASE_TO_IRREGULAR.has(hint) || REGULAR_BASES.has(hint))) {
    const confirmed = conjugationForBase(word, hint);
    if (confirmed) return confirmed;
  }

  const base = BASE_TO_IRREGULAR.has(word) ? word
    : IRREGULAR_INFLECTIONS.get(word)
      ?? (REGULAR_BASES.has(word) ? word : REGULAR_INFLECTIONS.get(word));
  if (base) {
    const known = conjugationForBase(word, base);
    if (known) return known;
  }

  return hint ? conjugationForBase(word, hint) : null;
}

/** Possible reverse stems, never returned as a conjugation until confirmed by a dictionary. */
export function possibleRegularVerbBases(rawWord: string): string[] {
  const word = cleanVerbWord(rawWord);
  if (!word) return [];
  const candidates = new Set<string>();
  const addStem = (stem: string) => {
    candidates.add(stem);
    candidates.add(stem + "e");
    if (/([bcdfghjklmnpqrstvz])\1$/.test(stem)) candidates.add(stem.slice(0, -1));
    if (stem.endsWith("ck")) candidates.add(stem.slice(0, -1));
  };
  if (word.endsWith("ed") && word.length >= 4) {
    const stem = word.slice(0, -2);
    addStem(stem);
    if (stem.endsWith("i")) candidates.add(stem.slice(0, -1) + "y");
    candidates.add(word.slice(0, -1));
  } else if (word.endsWith("ing") && word.length >= 5) {
    const stem = word.slice(0, -3);
    addStem(stem);
    if (stem.endsWith("y")) candidates.add(stem.slice(0, -1) + "ie");
  } else if (word.endsWith("s") && word.length >= 3) {
    candidates.add(word.slice(0, -1));
    if (word.endsWith("es")) candidates.add(word.slice(0, -2));
    if (word.endsWith("ies")) candidates.add(word.slice(0, -3) + "y");
  }
  return [...candidates].filter(base => cleanVerbWord(base) && Boolean(conjugationForBase(word, base)));
}
