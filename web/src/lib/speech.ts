import { getStoredSettings, type VoiceGender, type VoiceTone } from "./settings";

export function canSpeak(): boolean {
  return typeof window !== "undefined" && ("speechSynthesis" in window || typeof Audio !== "undefined");
}

const LANG_LOCALES: Record<string, string> = {
  de: "de-DE",
  en: "en-US",
  fr: "fr-FR",
  es: "es-ES",
  it: "it-IT",
  pt: "pt-PT",
  tr: "tr-TR",
  ru: "ru-RU",
  ar: "ar-SA",
  ja: "ja-JP",
  ko: "ko-KR",
  zh: "zh-CN",
};

export type SpeakOptions = {
  rate?: number;
  pitch?: number;
  gender?: VoiceGender;
  tone?: VoiceTone;
  voiceURI?: string;
};

const FEMALE_NAMES = [
  "female", "woman", "zira", "samantha", "katja", "victoria", "karen", "fiona", "tessa",
  "helena", "hedda", "amira", "salma", "stephanie", "susan", "linda", "joana", "anna", "petra",
  "leila", "laila", "meryem", "zeina", "fatima", "nour", "mariam", "monica", "elena", "lucia",
  "aria", "jenny", "michelle", "emily", "olivia", "emma", "ava", "sophia",
  "tracy", "hui", "meijuan", "xiaoxiao", "yunjie", "hsiao", "hazel", "charlotte", "libby",
  "sonia", "amber", "ashley", "cora", "elizabeth", "jane", "marie", "nancy", "sara", "mia",
  "laura", "rosa", "sabina", "elvira", "ines", "hoda", "amany", "noora", "sana", "hala",
  "hanan", "rana", "tala", "sawsan", "rama", "muna", "mai", "layla", "dalia", "yasmin",
];

const MALE_NAMES = [
  "male", "man", "david", "george", "alex", "fred", "stefan", "daniel", "oliver", "tarik",
  "shakir", "mark", "richard", "thomas", "paul", "martin", "hans", "maged", "mehdi", "omar",
  "hassan", "ali", "khalid", "naayf", "pablo", "jorge", "alain", "guy", "james", "brian",
  "ryan", "tony", "kangkang", "yunxi", "yunyang", "hamed", "basil", "davis", "andrew",
  "christopher", "eric", "jacob", "roger", "tom", "william", "liam", "connor", "nathan",
];

// Voice names that clearly belong to one engine/gender but contain no keyword
// above. Covers the common Chrome, Edge, Windows and macOS voice packs.
const FEMALE_PATTERNS =
  /(google\s*us\s*english|google\s*uk\s*english\s*female|microsoft\s*aria|microsoft\s*jenny|microsoft\s*zira|microsoft\s*susan|microsoft\s*linda|microsoft\s*eva|microsoft\s*xiaoxiao|microsoft\s*yunjie|samantha.*enhanced|natural\s*female|\bfemale\b|\bwoman\b)/i;

const MALE_PATTERNS =
  /(google\s*uk\s*english\s*male|google\s*espa\xf1ol\s*de\s*estados\s*unidos.*male|microsoft\s*david|microsoft\s*mark|microsoft\s*guy|microsoft\s*james|microsoft\s*brian|microsoft\s*kangkang|microsoft\s*yunxi|natural\s*male|\bmale\b|\bman\b)/i;

export function detectVoiceGender(voice: SpeechSynthesisVoice): "female" | "male" | "unknown" {
  const name = (voice.name + " " + voice.voiceURI).toLowerCase();
  const isFemale = FEMALE_NAMES.some((k) => name.includes(k)) || FEMALE_PATTERNS.test(voice.name + " " + voice.voiceURI);
  const isMale = MALE_NAMES.some((k) => name.includes(k)) || MALE_PATTERNS.test(voice.name + " " + voice.voiceURI);
  if (isFemale && !isMale) return "female";
  if (isMale && !isFemale) return "male";
  return "unknown";
}

function voiceQualityScore(name: string, localService: boolean): number {
  const n = name.toLowerCase();
  let score = 0;
  if (n.includes("natural") || n.includes("neural") || n.includes("premium")) score += 3;
  if (n.includes("online")) score += 2;
  if (n.includes("google")) score += 2;
  if (n.includes("microsoft")) score += 1;
  if (!localService) score += 1; // remote voices typically sound better
  return score;
}

function voiceMatchesLang(voice: SpeechSynthesisVoice, prefix: string): boolean {
  const lang = (voice.lang || "").toLowerCase().replace("_", "-");
  return lang === prefix || lang.startsWith(prefix + "-");
}

/**
 * Deterministically ranks and selects a consistent voice for a given language and gender,
 * ensuring the selected voice never changes randomly between page reloads or words.
 */
export function pickConsistentVoice(
  voices: SpeechSynthesisVoice[],
  prefix: string,
  gender: VoiceGender,
  voiceURI?: string
): SpeechSynthesisVoice | undefined {
  const langVoices = voices.filter((v) => voiceMatchesLang(v, prefix));

  // 1. An explicitly locked voice wins, unless it contradicts the selected
  //    gender (e.g. a female voice locked while "Man" is selected). That
  //    conflict is what made the same word speak with different genders.
  if (voiceURI) {
    const locked = voices.find((v) => v.voiceURI === voiceURI);
    if (locked) {
      const lockedGender = detectVoiceGender(locked);
      const compatible = gender === "auto" || lockedGender === "unknown" || lockedGender === gender;
      if (compatible) return locked;
    }
  }

  if (langVoices.length === 0) return undefined;

  // 2. Rank deterministically: exact gender matches first, then voices whose
  //    gender cannot be detected, and only then the opposite gender — so a
  //    preference is never silently dropped in favour of a random voice.
  const rank = (voice: SpeechSynthesisVoice): number => {
    if (gender === "auto") return 0;
    const detected = detectVoiceGender(voice);
    if (detected === gender) return 0;
    if (detected === "unknown") return 1;
    return 2;
  };

  return langVoices
    .slice()
    .sort((a, b) => {
      const genderDiff = rank(a) - rank(b);
      if (genderDiff !== 0) return genderDiff;
      const qualityDiff = voiceQualityScore(b.name, b.localService) - voiceQualityScore(a.name, a.localService);
      if (qualityDiff !== 0) return qualityDiff;
      return a.name.localeCompare(b.name);
    })[0];
}

let activeAudio: HTMLAudioElement | null = null;

/** Plays high-quality remote audio via Google Translate TTS */
export function playRemoteTTS(text: string, lang: string): boolean {
  try {
    if (typeof window === "undefined") return false;

    if (activeAudio) {
      activeAudio.pause();
      activeAudio.currentTime = 0;
      activeAudio = null;
    }

    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    const clean = text.trim().slice(0, 500);
    if (!clean) return false;

    const url = `/api/tts?text=${encodeURIComponent(clean)}&lang=${encodeURIComponent(lang)}`;
    const audio = new Audio(url);
    activeAudio = audio;

    audio.onended = () => {
      if (activeAudio === audio) activeAudio = null;
    };
    audio.onerror = () => {
      if (activeAudio === audio) activeAudio = null;
    };

    audio.play().catch(() => {});
    return true;
  } catch {
    return false;
  }
}

function readVoices(): SpeechSynthesisVoice[] {
  try {
    return window.speechSynthesis.getVoices() || [];
  } catch {
    return [];
  }
}

function hasLanguageVoice(voices: SpeechSynthesisVoice[], prefix: string): boolean {
  return voices.some((voice) => voiceMatchesLang(voice, prefix));
}

let speakSequence = 0;

/** Reads text aloud with customizable voice, gender (man/woman), tone, or high-definition remote fallback. */
export function speak(text: string, lang: string, options?: SpeakOptions | number): void {
  if (typeof window === "undefined") return;

  const cleanText = text.trim();
  if (!cleanText) return;

  const hasArabic = /[\u0600-\u06FF]/.test(cleanText);
  const effectiveLang = lang && lang !== "auto" ? lang : hasArabic ? "ar" : "en";
  const prefix = effectiveLang.toLowerCase().slice(0, 2);

  if (!("speechSynthesis" in window)) {
    playRemoteTTS(cleanText, prefix);
    return;
  }

  const userSettings = getStoredSettings();
  const opts: SpeakOptions =
    typeof options === "number"
      ? { rate: options }
      : {
          rate: userSettings.speechRate,
          gender: userSettings.voiceGender,
          tone: userSettings.voiceTone,
          voiceURI: userSettings.voiceURI,
          ...(options || {}),
        };

  const synth = window.speechSynthesis;
  const sequence = ++speakSequence;
  const gender = opts.gender || "female";

  const startWithVoices = (voices: SpeechSynthesisVoice[]) => {
    if (sequence !== speakSequence) return;

    // No installed voice for this language (e.g. Arabic on a system without
    // the language pack): fall back to the remote high-quality voice.
    if (!hasLanguageVoice(voices, prefix)) {
      playRemoteTTS(cleanText, prefix);
      return;
    }

    const targetLocale = LANG_LOCALES[prefix] || (effectiveLang !== "auto" ? effectiveLang : "en-US");
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = targetLocale;

    let rate = opts.rate ?? 0.95;
    let pitch = opts.pitch ?? 1.0;

    // Tone adjustments
    const tone = opts.tone || "soft";
    if (tone === "soft") {
      rate = Math.max(0.75, rate * 0.92);
      pitch = pitch * 0.97;
    } else if (tone === "deep") {
      pitch = pitch * 0.82;
    } else if (tone === "energetic") {
      rate = rate * 1.08;
      pitch = pitch * 1.1;
    }

    // Gender adjustments only when the chosen voice cannot express the
    // requested gender itself; otherwise the pitch shift would distort it.
    const chosenVoice = pickConsistentVoice(voices, prefix, gender, opts.voiceURI);
    const chosenGender = chosenVoice ? detectVoiceGender(chosenVoice) : "unknown";
    if (gender !== "auto" && chosenGender !== gender) {
      if (gender === "male") {
        pitch = Math.max(0.65, pitch * 0.88);
      } else if (gender === "female") {
        pitch = Math.min(1.35, pitch * 1.12);
      }
    }

    utterance.rate = rate;
    utterance.pitch = pitch;
    if (chosenVoice) utterance.voice = chosenVoice;

    if (activeAudio) {
      activeAudio.pause();
      activeAudio.currentTime = 0;
      activeAudio = null;
    }

    try {
      synth.cancel();
      synth.speak(utterance);
    } catch {
      playRemoteTTS(cleanText, prefix);
    }
  };

  const voices = readVoices();
  if (hasLanguageVoice(voices, prefix)) {
    startWithVoices(voices);
    return;
  }

  // Chrome/Edge frequently return an empty voice list on the first call and
  // fire "voiceschanged" shortly after. Speaking in that window silently uses
  // the OS default voice — exactly what made the speaker flip between a woman
  // and a man depending on timing. Wait for the list before deciding.
  let settled = false;

  const finish = () => {
    if (settled) return;
    settled = true;
    try {
      synth.removeEventListener?.("voiceschanged", onVoicesChanged);
    } catch {
      // ignore
    }
    startWithVoices(readVoices());
  };

  const onVoicesChanged = () => {
    if (hasLanguageVoice(readVoices(), prefix)) finish();
  };

  try {
    synth.addEventListener?.("voiceschanged", onVoicesChanged);
  } catch {
    // ignore
  }
  // Last-resort timeout: speak with whatever voice list the platform has, or
  // fall back to the remote voice when the language still has no voice.
  setTimeout(finish, 1500);
}

/** Immediately cancels all active audio and synthetic speech */
export function cancelSpeech(): void {
  if (typeof window === "undefined") return;
  speakSequence += 1;
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // ignore audio stop error
    }
    activeAudio = null;
  }
  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore synthesis cancel error
    }
  }
}
