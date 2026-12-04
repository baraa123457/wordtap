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
  // Local voices start instantly and never depend on the network. Remote
  // "natural"/Google voices sound nice but often fail to load; when that
  // happened Chrome silently fell back to its default voice (usually a woman)
  // or produced no sound at all, even when "Man" was selected.
  if (localService) score += 10;
  if (n.includes("natural") || n.includes("neural") || n.includes("premium")) score += 3;
  if (n.includes("google")) score += 2;
  if (n.includes("microsoft")) score += 1;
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

  // 1. An explicitly locked voice wins for its own language, unless it
  //    contradicts the selected gender (e.g. a female voice locked while "Man"
  //    is selected). Applying an English lock to Arabic made the speaker read
  //    the wrong language, which sounded like a completely different word.
  if (voiceURI) {
    const locked = voices.find((v) => v.voiceURI === voiceURI && voiceMatchesLang(v, prefix));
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

let cachedVoices: SpeechSynthesisVoice[] = [];
let activeUtterance: SpeechSynthesisUtterance | null = null;

function refreshVoiceCache(): SpeechSynthesisVoice[] {
  const voices = readVoices();
  if (voices.length > 0) cachedVoices = voices;
  return voices.length > 0 ? voices : cachedVoices;
}

if (typeof window !== "undefined" && "speechSynthesis" in window) {
  try {
    refreshVoiceCache();
    window.speechSynthesis.addEventListener?.("voiceschanged", refreshVoiceCache);
  } catch {
    // ignore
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
  // Arabic text must use the Arabic voice even if a stale detected language was
  // passed in; otherwise an English voice reads Arabic and sounds like gibberish.
  const effectiveLang = hasArabic ? "ar" : lang && lang !== "auto" ? lang : "en";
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
  const gender = opts.gender || "male";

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

    let started = false;
    utterance.onstart = () => {
      started = true;
    };
    utterance.onerror = (event) => {
      const error = event.error;
      // "interrupted"/"canceled" happen when the user clicks another word.
      if (error === "interrupted" || error === "canceled") return;
      if (sequence === speakSequence) playRemoteTTS(cleanText, prefix);
    };

    // Chrome garbage-collects utterances that are not referenced while queued,
    // which made the speaker randomly stay silent.
    activeUtterance = utterance;

    const start = () => {
      if (sequence !== speakSequence) return;
      try {
        if (synth.speaking || synth.pending) {
          synth.cancel();
          // Chrome can silently drop a speak() issued in the same tick as cancel().
          setTimeout(() => {
            if (sequence !== speakSequence) return;
            try {
              synth.resume();
              synth.speak(utterance);
            } catch {
              playRemoteTTS(cleanText, prefix);
            }
          }, 90);
        } else {
          synth.resume();
          synth.speak(utterance);
        }
      } catch {
        playRemoteTTS(cleanText, prefix);
      }
    };

    start();

    // A known Chrome stall: the utterance is accepted but never starts. Retry
    // once, then use the remote voice instead of staying silent.
    setTimeout(() => {
      if (sequence !== speakSequence || started || synth.speaking || synth.pending) return;
      if (activeUtterance !== utterance) return;
      try {
        synth.cancel();
        synth.speak(utterance);
      } catch {
        playRemoteTTS(cleanText, prefix);
      }
    }, 900);
  };

  const immediate = refreshVoiceCache();
  const hasPreferredVoice = (voices: SpeechSynthesisVoice[]): boolean => {
    if (!hasLanguageVoice(voices, prefix)) return false;
    if (gender === "auto") return true;
    if (opts.voiceURI && voices.some((voice) => voice.voiceURI === opts.voiceURI && voiceMatchesLang(voice, prefix))) return true;
    return voices.some(
      (voice) => voiceMatchesLang(voice, prefix) && detectVoiceGender(voice) === gender,
    );
  };

  if (hasPreferredVoice(immediate)) {
    startWithVoices(immediate);
    return;
  }

  // Chrome/Edge frequently return an empty or partial voice list on the first
  // call. Starting with that partial list silently used the OS default voice
  // (often a woman) even when "Man" was selected. Wait for the requested
  // gender, then fall back after a short timeout.
  let settled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const finish = () => {
    if (settled) return;
    settled = true;
    if (timer) clearTimeout(timer);
    try {
      synth.removeEventListener?.("voiceschanged", onVoicesChanged);
    } catch {
      // ignore
    }
    startWithVoices(refreshVoiceCache());
  };

  const onVoicesChanged = () => {
    if (hasPreferredVoice(refreshVoiceCache())) finish();
  };

  try {
    synth.addEventListener?.("voiceschanged", onVoicesChanged);
  } catch {
    // ignore
  }
  // Last-resort timeout: speak with whatever voice list the platform has, or
  // fall back to the remote voice when the language still has no voice.
  timer = setTimeout(finish, hasLanguageVoice(immediate, prefix) ? 700 : 1500);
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
