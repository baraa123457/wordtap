import { describe, expect, it } from "vitest";
import { detectVoiceGender, pickConsistentVoice } from "./speech";

function voice(name: string, lang: string, localService = false): SpeechSynthesisVoice {
  return {
    name,
    lang,
    voiceURI: name,
    localService,
    default: false,
  } as SpeechSynthesisVoice;
}

const VOICES = [
  voice("Microsoft David - English (United States)", "en-US", true),
  voice("Microsoft Hazel - English (United Kingdom)", "en-GB", true),
  voice("Google US English", "en-US"),
  voice("Google UK English Male", "en-GB"),
  voice("Microsoft Hamed - Arabic (Saudi Arabia)", "ar-SA", true),
  voice("Microsoft Salma - Arabic (Saudi Arabia)", "ar-SA", true),
];

describe("detectVoiceGender", () => {
  it("recognises common engine voices without a bare gender keyword", () => {
    expect(detectVoiceGender(voice("Google US English", "en-US"))).toBe("female");
    expect(detectVoiceGender(voice("Microsoft Hazel - English (United Kingdom)", "en-GB"))).toBe("female");
    expect(detectVoiceGender(voice("Microsoft David - English (United States)", "en-US"))).toBe("male");
    expect(detectVoiceGender(voice("Microsoft Salma - Arabic (Saudi Arabia)", "ar-SA"))).toBe("female");
  });

  it("returns unknown for voices without a gender signal", () => {
    expect(detectVoiceGender(voice("Some Voice", "en-US"))).toBe("unknown");
  });
});

describe("pickConsistentVoice", () => {
  it("honours the requested gender even when another gender comes first in the list", () => {
    const female = pickConsistentVoice(VOICES, "en", "female");
    const male = pickConsistentVoice(VOICES, "en", "male");
    expect(female && detectVoiceGender(female)).toBe("female");
    expect(male && detectVoiceGender(male)).toBe("male");
  });

  it("returns the same voice for the same list, so the speaker never flips", () => {
    const first = pickConsistentVoice(VOICES, "en", "female");
    const second = pickConsistentVoice(VOICES.slice().reverse(), "en", "female");
    expect(first?.voiceURI).toBe(second?.voiceURI);
  });

  it("prefers an installed local voice over a remote one for reliability", () => {
    // Remote voices frequently fail to load; Chrome then falls back to its
    // default (often female) voice or stays silent. Local voices always start.
    const male = pickConsistentVoice(VOICES, "en", "male");
    expect(male?.voiceURI).toBe("Microsoft David - English (United States)");
    expect(male?.localService).toBe(true);

    const female = pickConsistentVoice(VOICES, "en", "female");
    expect(female?.voiceURI).toBe("Microsoft Hazel - English (United Kingdom)");
    expect(female?.localService).toBe(true);
  });

  it("ignores a locked voice that contradicts the chosen gender", () => {
    const hazel = "Microsoft Hazel - English (United Kingdom)";
    const picked = pickConsistentVoice(VOICES, "en", "male", hazel);
    expect(picked?.voiceURI).not.toBe(hazel);
    expect(picked && detectVoiceGender(picked)).toBe("male");
  });

  it("honours a locked voice that matches the chosen gender", () => {
    const david = "Microsoft David - English (United States)";
    expect(pickConsistentVoice(VOICES, "en", "male", david)?.voiceURI).toBe(david);
  });

  it("prefers an undetectable voice over the opposite gender when nothing matches", () => {
    const voices = [voice("Microsoft David - English (United States)", "en-US"), voice("Unknown Speaker", "en-US")];
    expect(pickConsistentVoice(voices, "en", "female")?.voiceURI).toBe("Unknown Speaker");
  });

  it("filters by language before applying gender", () => {
    const picked = pickConsistentVoice(VOICES, "ar", "male");
    expect(picked?.lang.startsWith("ar")).toBe(true);
  });

  it("does not apply a voice locked for one language to another language", () => {
    const david = "Microsoft David - English (United States)";
    const picked = pickConsistentVoice(VOICES, "ar", "male", david);
    expect(picked?.lang.startsWith("ar")).toBe(true);
    expect(picked?.voiceURI).not.toBe(david);
  });
});
