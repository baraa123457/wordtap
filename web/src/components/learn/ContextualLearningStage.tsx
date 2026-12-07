"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Word } from "@/lib/schemas";
import {
  fetchContextualVideos,
  markVideoUnavailable,
  type FallbackContextExample,
  type VerifiedVideoExample,
  type VideoDiscoveryResponse,
} from "@/lib/learn-api";
import { extractYouTubeVideoId, extractTimestampSeconds } from "@/lib/video/transcript-provider";
import { maskWordInSentence } from "@/lib/placeholder";
import { isNonEnglishVideoTitle } from "@/lib/video/video-language-filter";
import {
  formatClipTime,
  loadOfficialYouTubeIframeApi,
  WordTabVideoPlayer,
  type WordTabPlaybackSpeed,
  type WordTabVideoPlayerHandle,
} from "./WordTabVideoPlayer";
import {
  getSavedVideoQuality,
  saveVideoQualityPreference,
  type WordTabVideoQuality,
} from "@/lib/video/video-quality";
import { VideoExampleNavigation } from "./VideoExampleNavigation";
import { MissingWordExercise } from "./MissingWordExercise";

export type Stage2CompletionResult = {
  passedFirstTry: boolean;
  typedAnswer: string;
  usedVideo: boolean;
  attempts: number;
};

export function ContextualLearningStage({
  word,
  onComplete,
}: {
  word: Word;
  onComplete: (result: Stage2CompletionResult) => void;
}) {
  const playerRef = useRef<WordTabVideoPlayerHandle>(null);
  const ytIframeRef = useRef<HTMLIFrameElement>(null);
  const ytPlayerRef = useRef<{
    getCurrentTime?: () => number;
    seekTo?: (seconds: number, allowSeekAhead?: boolean) => void;
    playVideo?: () => void;
    pauseVideo?: () => void;
    unloadModule?: (module: string) => void;
    setOption?: (module: string, option: string, value: unknown) => void;
    destroy?: () => void;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [discovery, setDiscovery] = useState<VideoDiscoveryResponse | null>(null);
  const [videos, setVideos] = useState<VerifiedVideoExample[]>([]);
  const [videoIndex, setVideoIndex] = useState(0);
  const [fallbackIndex, setFallbackIndex] = useState(0);

  // Player state synchronized with WordTabVideoPlayer
  const [playerReady, setPlayerReady] = useState(false);
  const [playerPlaying, setPlayerPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<WordTabPlaybackSpeed>(1);
  const [videoQuality, setVideoQuality] = useState<WordTabVideoQuality>(() => getSavedVideoQuality());
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [ytReplayKey, setYtReplayKey] = useState(0);
  const [autoPlayNextClip, setAutoPlayNextClip] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [youtubeLink, setYoutubeLink] = useState("");
  const [youtubeSentence, setYoutubeSentence] = useState("");
  const [attachError, setAttachError] = useState("");

  const handleQualityChange = useCallback((q: WordTabVideoQuality) => {
    setVideoQuality(q);
    saveVideoQualityPreference(q);
  }, []);

  // Exercise completion tracking across examples
  const [solvedCurrent, setSolvedCurrent] = useState(false);
  const [solvedAny, setSolvedAny] = useState(false);
  const [firstTryPassed, setFirstTryPassed] = useState(true);
  const [totalAttempts, setTotalAttempts] = useState(0);
  const [lastTypedAnswer, setLastTypedAnswer] = useState(word.text);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setDiscovery(null);
    setVideos([]);
    setVideoIndex(0);
    setFallbackIndex(0);
    setPlayerReady(false);
    setPlayerPlaying(false);
    setCurrentTimeSec(0);
    setSolvedCurrent(false);
    setSolvedAny(false);
    setFirstTryPassed(true);
    setTotalAttempts(0);
    setLastTypedAnswer(word.text);
    setAutoPlayNextClip(false);
    setAttachOpen(false);
    setYoutubeLink("");
    setYoutubeSentence("");
    setAttachError("");

    fetchContextualVideos(word, { maxResults: 1 })
      .then((res) => {
        if (!active) return;
        const validVideos = (res.videos || []).filter(
          (v) => !isNonEnglishVideoTitle(v.videoTitle, v.channelName),
        );
        setDiscovery({ ...res, videos: validVideos });
        setVideos(validVideos);
        if (validVideos[0]) {
          setCurrentTimeSec(validVideos[0].timestampSeconds);
        }
        if (validVideos.length > 0) {
          setLoading(false);
        }

        // Background fetch for more YouTube + Wikimedia clips without blocking the 1st clip
        if (validVideos.length < 5 || !validVideos.some(v => v.mediaType === "youtube")) {
          void fetchContextualVideos(word, { maxResults: 8, refresh: !validVideos.some(v => v.mediaType === "youtube") })
            .then((moreRes) => {
              if (!active) return;
              const moreValid = (moreRes.videos || []).filter(
                (v) => !isNonEnglishVideoTitle(v.videoTitle, v.channelName),
              );
              if (moreValid.length > 0) {
                setVideos((prev) => {
                  const seen = new Set(prev.map((p) => p.youtubeVideoId));
                  const extras = moreValid.filter((m) => !seen.has(m.youtubeVideoId));
                  return extras.length > 0 ? [...prev, ...extras] : prev;
                });
                setDiscovery((prev) => ({
                  ...moreRes,
                  videos:
                    prev && prev.videos.length > 0
                      ? [
                          ...prev.videos,
                          ...moreValid.filter(
                            (m) => !prev.videos.some((p) => p.youtubeVideoId === m.youtubeVideoId),
                          ),
                        ]
                      : moreValid,
                }));
              }
            })
            .catch(() => {
              // Keep the initial clip(s) if background expansion fails
            })
            .finally(() => {
              if (active) setLoading(false);
            });
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Could not search verified videos.");
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [word]);

  const fallbackList: FallbackContextExample[] = useMemo(() => {
    if (discovery?.fallbackContexts && discovery.fallbackContexts.length > 0) {
      return discovery.fallbackContexts;
    }
    return discovery?.fallbackContext ? [discovery.fallbackContext] : [];
  }, [discovery]);

  const activeClip = videos[videoIndex] ?? null;
  const activeFallback = !activeClip ? fallbackList[fallbackIndex] ?? null : null;
  const activeSentence = activeClip?.contextSentence || activeFallback?.sentence || "";

  const masked = useMemo(
    () => (activeSentence ? maskWordInSentence(activeSentence, word.text) : null),
    [activeSentence, word.text],
  );

  const handlePrevVideo = useCallback(() => {
    if (videos.length <= 1) return;
    setAutoPlayNextClip(true);
    setVideoIndex((i) => (i - 1 + videos.length) % videos.length);
    setSolvedCurrent(false);
  }, [videos.length]);

  const handleNextVideo = useCallback(() => {
    if (videos.length <= 1) return;
    setAutoPlayNextClip(true);
    setVideoIndex((i) => (i + 1) % videos.length);
    setSolvedCurrent(false);
  }, [videos.length]);

  const handleNextFallback = useCallback(() => {
    if (fallbackList.length <= 1) return;
    setFallbackIndex((i) => (i + 1) % fallbackList.length);
    setSolvedCurrent(false);
  }, [fallbackList.length]);

  const handleUnavailableClip = useCallback((unavailable: VerifiedVideoExample) => {
    if (unavailable.source !== "user_contributed") void markVideoUnavailable(unavailable.youtubeVideoId);
    setVideos((prev) => prev.filter((c) => c.id !== unavailable.id));
    setSolvedCurrent(false);
  }, []);

  useEffect(() => {
    setVideoIndex((idx) => (videos.length === 0 ? 0 : idx % videos.length));
  }, [videos.length]);

  useEffect(() => {
    if (!activeClip || activeClip.mediaType === "direct_video") return;

    let active = true;
    let timePoll: number | null = null;
    setCurrentTimeSec(Math.max(0, Math.floor(activeClip.timestampSeconds)));

    const stopPoll = () => {
      if (timePoll !== null) {
        window.clearInterval(timePoll);
        timePoll = null;
      }
    };

    const disableCaptions = (player: typeof ytPlayerRef.current) => {
      if (!activeClip.transcriptVerified) return;
      try {
        player?.unloadModule?.("captions");
        player?.unloadModule?.("cc");
        player?.setOption?.("captions", "track", {});
        player?.setOption?.("cc", "track", {});
      } catch {
        // ignore
      }
    };

    void loadOfficialYouTubeIframeApi()
      .then(() => {
        if (!active || !ytIframeRef.current || !window.YT?.Player) return;
        ytPlayerRef.current = new window.YT.Player(ytIframeRef.current, {
          events: {
            onReady: () => {
              if (!active) return;
              disableCaptions(ytPlayerRef.current);
            },
            onStateChange: (e: { data: number }) => {
              if (!active) return;
              disableCaptions(ytPlayerRef.current);
              if (e.data === 1) {
                stopPoll();
                timePoll = window.setInterval(() => {
                  const t = ytPlayerRef.current?.getCurrentTime?.();
                  if (typeof t === "number" && Number.isFinite(t)) {
                    setCurrentTimeSec(t);
                  }
                }, 100);
              } else {
                stopPoll();
              }
            },
            onError: () => {
              if (!active) return;
              handleUnavailableClip(activeClip);
            },
          },
        });
      })
      .catch(() => {
        // Native iframe still plays even if JS API fails
      });

    return () => {
      active = false;
      stopPoll();
      try {
        ytPlayerRef.current?.destroy?.();
      } catch {
        // ignore
      }
      ytPlayerRef.current = null;
    };
  }, [activeClip, ytReplayKey, handleUnavailableClip]);

  const handleSolved = useCallback(
    (details: { hiddenWord: string; attempts: number; passedFirstTry: boolean }) => {
      setSolvedCurrent(true);
      setSolvedAny(true);
      setLastTypedAnswer(details.hiddenWord);
      setTotalAttempts((prev) => prev + details.attempts);
      if (!details.passedFirstTry) setFirstTryPassed(false);
    },
    [],
  );

  const finishStage = useCallback(
    (usedVideo: boolean) => {
      onComplete({
        passedFirstTry: firstTryPassed,
        typedAnswer: lastTypedAnswer || word.text,
        usedVideo,
        attempts: Math.max(1, totalAttempts),
      });
    },
    [firstTryPassed, lastTypedAnswer, onComplete, totalAttempts, word.text],
  );

  if (loading) {
    return (
      <section aria-busy="true" className="apple-card w-full p-5 sm:p-7 grid gap-5">
        <div className="flex items-center gap-3">
          <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-subtitle border-t-transparent shrink-0" />
          <div className="space-y-0.5">
            <p className="text-sm sm:text-base font-bold text-ink">
              Finding verified video examples…
            </p>
            <p className="text-xs text-muted">
              Checking your video library and verifying spoken transcripts
            </p>
          </div>
        </div>
        <div className="aspect-video w-full rounded-2xl bg-line/40 animate-pulse" />
        <div className="h-14 w-full rounded-2xl bg-line/30 animate-pulse" />
      </section>
    );
  }

  return (
    <section
      aria-labelledby="stage2-heading"
      className="apple-card w-full max-w-full overflow-x-clip p-4 sm:p-7 flex flex-col gap-5 min-w-0"
    >
      {/* HEADER: Stage progress, non-spoiler prompt & real example count */}
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="space-y-1 min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-subtitle/20 border border-subtitle/30 px-3 py-0.5 text-xs font-bold text-ink">
            Stage 2 · Contextual Learning
          </span>
          <h2 id="stage2-heading" className="text-lg sm:text-2xl font-extrabold text-ink break-words">
            {solvedCurrent || solvedAny
              ? `You practiced “${word.text}” in context`
              : activeClip
              ? "Watch the clip & type the missing word"
              : "Complete the missing word in context"}
          </h2>
        </div>

        {videos.length > 0 ? (
          <span
            data-testid="video-example-badge"
            className="rounded-full border border-line bg-surface px-3 py-1 text-xs font-bold text-ink tabular-nums shrink-0"
          >
            Example {videoIndex + 1} of {videos.length}
          </span>
        ) : fallbackList.length > 1 ? (
          <span className="rounded-full border border-line bg-surface px-3 py-1 text-xs font-bold text-ink tabular-nums shrink-0">
            Text Example {fallbackIndex + 1} of {fallbackList.length}
          </span>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="rounded-xl bg-bad-soft px-4 py-3 text-xs sm:text-sm text-bad">
          {error}
        </p>
      ) : null}

      {/* VIDEO: Direct YouTube iframe for YouTube clips; WordTabVideoPlayer only for direct_video (Wikimedia) */}
      {activeClip ? (
        activeClip.mediaType === "direct_video" ? (
          <div className="flex flex-col gap-3 w-full min-w-0 max-w-full">
            <WordTabVideoPlayer
              key={activeClip.id}
              ref={playerRef}
              clip={activeClip}
              total={videos.length}
              speed={playbackSpeed}
              quality={videoQuality}
              autoPlayOnChange={autoPlayNextClip}
              onQualityChange={handleQualityChange}
              onReadyChange={setPlayerReady}
              onPlayingChange={setPlayerPlaying}
              onTimeUpdate={setCurrentTimeSec}
              onUnavailable={handleUnavailableClip}
              onSkipNext={handleNextVideo}
            />
            <VideoExampleNavigation
              index={videoIndex}
              total={videos.length}
              timestampSeconds={activeClip.timestampSeconds}
              ready={playerReady}
              playing={playerPlaying}
              speed={playbackSpeed}
              quality={videoQuality}
              onTogglePlay={() => playerRef.current?.togglePlay()}
              onReplay={() => playerRef.current?.replay()}
              onRewind={() => playerRef.current?.rewind(3)}
              onSpeedChange={setPlaybackSpeed}
              onQualityChange={handleQualityChange}
              onPrev={handlePrevVideo}
              onNext={handleNextVideo}
              onSkipWrongAudio={() => activeClip && handleUnavailableClip(activeClip)}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-3 w-full min-w-0 max-w-full">
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-line bg-black shadow-sm">
              <iframe
                ref={ytIframeRef}
                key={`${activeClip.id}-${ytReplayKey}`}
                title="Contextual pronunciation video clip"
                className="h-full w-full"
                src={`https://www.youtube.com/embed/${activeClip.youtubeVideoId}?start=${Math.max(0, Math.floor(activeClip.timestampSeconds))}${
                  typeof activeClip.endSeconds === "number" &&
                  activeClip.endSeconds > activeClip.timestampSeconds
                    ? `&end=${Math.ceil(activeClip.endSeconds)}`
                    : ""
                }&cc_load_policy=0&rel=0&modestbranding=1&enablejsapi=1${
                  typeof window !== "undefined"
                    ? `&origin=${encodeURIComponent(window.location.origin)}`
                    : ""
                }${autoPlayNextClip || ytReplayKey > 0 ? "&autoplay=1" : ""}`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface px-3 py-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setYtReplayKey((k) => k + 1)}
                  className="btn btn-primary min-h-9 px-3.5 text-xs font-bold cursor-pointer"
                >
                  Replay clip
                </button>
                <span className="text-xs text-muted tabular-nums">
                  {formatClipTime(activeClip.timestampSeconds)}
                  {typeof activeClip.endSeconds === "number" &&
                  activeClip.endSeconds > activeClip.timestampSeconds
                    ? ` – ${formatClipTime(activeClip.endSeconds)}`
                    : ""}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {videos.length > 1 ? (
                  <>
                    <button
                      type="button"
                      onClick={handlePrevVideo}
                      className="btn min-h-9 border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
                    >
                      ← Prev
                    </button>
                    <button
                      type="button"
                      onClick={handleNextVideo}
                      className="btn min-h-9 border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
                    >
                      Next clip →
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => handleUnavailableClip(activeClip)}
                  className="btn btn-quiet min-h-9 px-2.5 text-xs font-semibold text-muted hover:text-bad cursor-pointer"
                  title="Report broken or mismatched clip"
                >
                  Report clip
                </button>
              </div>
            </div>
          </div>
        )
      ) : (
        /* FALLBACK (Section 5): Smooth, clearly labeled text & audio fallback — never feels broken */
        <div
          data-testid="stage2-fallback-notice"
          className="rounded-2xl border border-line bg-black/[0.02] dark:bg-white/[0.03] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-0.5 min-w-0">
            <p className="text-sm font-bold text-ink">
              Contextual text &amp; audio practice
            </p>
            <p className="text-xs text-muted">
              {masked
                ? "No verified video clip matched this word yet — listen to the pronunciation and complete the real context sentence below."
                : "No verified video clip matched this word yet — continue directly to Stage 3 to practice writing your own sentence."}
            </p>
          </div>
          {!masked ? (
            <button
              type="button"
              onClick={() => finishStage(false)}
              className="btn btn-primary shrink-0 min-h-10 px-5 text-xs sm:text-sm font-bold cursor-pointer"
            >
              Continue to Stage 3 →
            </button>
          ) : null}
        </div>
      )}

      <div className="grid gap-2 rounded-xl border border-line p-3">
        <button type="button" onClick={() => setAttachOpen((open) => !open)} className="btn btn-quiet min-h-10 justify-start text-sm font-semibold" aria-expanded={attachOpen}>
          + Add YouTube video
        </button>
        {attachOpen ? (
          <form className="grid gap-3" onSubmit={(event) => {
            event.preventDefault();
            const id = extractYouTubeVideoId(youtubeLink);
            const sentence = youtubeSentence.trim();
            const match = maskWordInSentence(sentence, word.text);
            if (!id || !match) { setAttachError("Enter a valid YouTube link and a spoken sentence containing the target word."); return; }
            const start = extractTimestampSeconds(youtubeLink);
            const clip: VerifiedVideoExample = {
              id: `manual-${id}-${start}-${Date.now()}`, wordId: word.id, targetWord: word.text,
              mediaType: "youtube", youtubeVideoId: id, youtubeUrl: `https://www.youtube.com/watch?v=${id}&t=${start}s`,
              mediaUrl: `https://www.youtube.com/watch?v=${id}`, videoTitle: "Your YouTube clip", channelName: "YouTube",
              source: "user_contributed", timestampSeconds: start, endSeconds: start + 15,
              verifiedTranscript: "", contextSentence: sentence, targetWordPosition: match.position, captionCues: [],
              transcriptVerified: false, captionAvailable: false, videoAvailable: true, discoveredAt: new Date().toISOString(),
            };
            setVideos((previous) => [...previous, clip]);
            setVideoIndex(videos.length);
            setAutoPlayNextClip(false); setSolvedCurrent(false); setAttachOpen(false); setAttachError("");
          }}>
            <label className="grid gap-1 text-xs font-semibold text-muted">YouTube link (include the timestamp where the sentence begins)
              <input type="text" required maxLength={500} value={youtubeLink} onChange={(event) => setYoutubeLink(event.target.value)} placeholder="https://youtu.be/…?t=30" className="rounded-lg border border-line bg-surface p-2.5 text-sm text-ink" />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-muted">Exact spoken sentence containing the target word
              <textarea required maxLength={320} value={youtubeSentence} onChange={(event) => setYoutubeSentence(event.target.value)} rows={2} className="rounded-lg border border-line bg-surface p-2.5 text-sm text-ink" />
            </label>
            <p className="text-xs text-muted">Personal clip for this session. YouTube captions may be available in the player; manually entered text is not automatically time-aligned.</p>
            {attachError ? <p role="alert" className="text-xs text-bad">{attachError}</p> : null}
            <button type="submit" className="btn btn-primary min-h-10 font-bold">Use YouTube clip</button>
          </form>
        ) : null}
      </div>
      {/* CAPTIONS & MISSING-WORD EXERCISE */}
      {masked ? (
        <MissingWordExercise
          key={`${word.id}-${activeClip ? activeClip.id : `fallback-${fallbackIndex}`}`}
          masked={masked}
          fullSentence={activeSentence}
          targetWord={word.text}
          srcLang={word.src_lang || "en"}
          targetLang={word.target_lang || undefined}
          sourceTitle={activeClip?.videoTitle || activeFallback?.sourceLabel || "Stage 2 Context"}
          sourceUrl={activeClip?.youtubeUrl || ""}
          captionLabel={
            activeClip
              ? activeClip.transcriptVerified ? "Listen to the clip and type the missing word:" : "Your clip transcript (not independently verified):"
              : activeFallback?.sourceLabel || "Text example (non-video fallback):"
          }
          captionCues={activeClip?.captionCues}
          currentTimeSec={activeClip ? currentTimeSec : undefined}
          clipStart={activeClip?.timestampSeconds}
          isVideoMode={Boolean(activeClip)}
          transcriptVerified={activeClip?.transcriptVerified}
          hasMoreExamples={activeClip ? videos.length > 1 : fallbackList.length > 1}
          onWordLookupOpen={
            activeClip ? () => activeClip.mediaType === "direct_video" ? playerRef.current?.pause() : ytPlayerRef.current?.pauseVideo?.() : undefined
          }
          onReplay={
            activeClip
              ? () => {
                  if (activeClip.mediaType === "direct_video") {
                    playerRef.current?.replay();
                  } else {
                    setYtReplayKey((k) => k + 1);
                  }
                }
              : undefined
          }
          onNextExample={activeClip ? handleNextVideo : handleNextFallback}
          onSolved={handleSolved}
          onContinue={() => finishStage(Boolean(activeClip))}
        />
      ) : null}

      {/* Allow continuing if user already completed an example and switched to explore another */}
      {solvedAny && !solvedCurrent ? (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => finishStage(Boolean(activeClip))}
            className="btn btn-primary min-h-10 px-5 text-xs sm:text-sm font-bold cursor-pointer"
          >
            Continue to Stage 3 →
          </button>
        </div>
      ) : null}

      {/* Fallback skip option so user is never stuck when no video exists */}
      {!activeClip && masked && !solvedAny ? (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => finishStage(false)}
            className="btn btn-quiet min-h-9 px-3.5 text-xs font-semibold cursor-pointer"
          >
            Skip fallback &amp; continue to Stage 3 →
          </button>
        </div>
      ) : null}
    </section>
  );
}
