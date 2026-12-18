# WordTap Translation Service (English ↔ Arabic pilot)

WordTap's own inference endpoint, using Helsinki-NLP OPUS-MT Marian models with
CTranslate2 INT8 CPU inference. Both model cards report Apache-2.0 licensing;
the converter retains the available cards, licenses and resolved revisions.
No per-request translation provider is required for inference after preparation.
It translates input text; it is not yet a full dictionary or a context-aware
word-sense/POS/IPA system. Single words can be tested explicitly but should not
replace the richer existing dictionary until a human quality review.

## Windows PC setup (no cloud hosting cost)

1. Install Python 3.12 with the Windows `py` launcher from python.org, and Node.js
   if you want to test the local web app. Use a PC with enough disk space for
   Python dependencies, downloaded model weights, and converted weights.
2. Open PowerShell in the WordTap checkout and run:

   ```powershell
   git pull
   cd translation-service
   .\start-local.ps1 -Install
   ```

   The first launch installs CPU dependencies and downloads/converts both models.
   Subsequent runs can omit `-Install`. The process binds only to localhost
   (`http://127.0.0.1:8000`) and generates a random ignored `.local-token`.
3. Optional: use your existing web/.env.local Supabase configuration and run
   `npm ci` in the web directory once. Start both the service and local web:

   ```powershell
   .\start-local.ps1 -StartWeb
   ```

   This launches the local Next.js development server with matching private
   credentials. Open the local web URL printed by Next.js. Select English and
   Arabic explicitly in the translator, then test whole phrases/sentences.
   Google remains the single-word dictionary and unsupported-language fallback.
   Production WordTap does not connect to your PC automatically.

4. In a separate PowerShell window (from translation-service), test the
   independent engine and run the evaluation:

   ```powershell
   $env:WORDTAP_TRANSLATION_TOKEN = (Get-Content .local-token -Raw).Trim()
   Invoke-RestMethod -Uri http://127.0.0.1:8000/translate -Method Post `
     -Headers @{Authorization = "Bearer $env:WORDTAP_TRANSLATION_TOKEN"} `
     -ContentType 'application/json; charset=utf-8' `
     -Body '{"text":"I am learning English.","source":"en","target":"ar"}'
   .\.venv\Scripts\python.exe eval/benchmark.py --baseline-url https://wordtap.tech/api/translate
   ```

   The benchmark runs synthetic examples in both directions and compares them
   with the production Google provider when available. `eval/results.json`
   contains the actual outputs, character-overlap (chrF) and local latency.
   Review the examples manually; chrF is not a semantic accuracy percentage.
   For another direct WordTap web-API test, call the local Next.js
   `/api/translate?provider=wordtap&strictProvider=true&src=en&target=ar&text=Hello`.
   Explicit `strictProvider=true` never falls back, so tests measure the
   new engine honestly.

## Private HTTP contract

- `GET /healthz`: readiness, language list.
- `POST /translate`: Bearer token and JSON `{"text":"Hello","source":"en","target":"ar"}`.
- Returns `translation`, `source`, `target`, and `engine`.
- Input capped at 2,000 characters, 512 model tokens and bounded request size.
  Empty, unsupported, oversized, unauthorized and overloaded requests fail
  explicitly rather than silently truncating. Model inference doesn't log user
  content. The service loads both models once, runs on CPU and has bounded
  concurrency (`WORDTAP_MODEL_THREADS` / `WORDTAP_MODEL_CONCURRENCY`).
- No public unauthenticated inference and no direct browser access. Never expose
  the bearer token in a browser or a NEXT_PUBLIC_ variable.

## Deploying online with Vercel

The existing Next.js endpoint continues to live on Vercel. This separate engine
is intended for a long-running CPU process (not a Vercel function that reloads
weights on cold starts). The existing Vercel project's root is `web`; the
Python service is not packaged into that web deployment.

If you later have a trusted CPU host, build the provided Dockerfile:

```sh
docker build -t wordtap-translation ./translation-service
# Set WORDTAP_TRANSLATION_TOKEN to a random secret in your environment first.
docker run --rm -p 127.0.0.1:8000:8000 -e WORDTAP_TRANSLATION_TOKEN wordtap-translation
```

Put an HTTPS ingress/reverse proxy in front of the service with request size,
rate and timeout limits. Keep the bearer token private. Add the following
server-side environment variables to Vercel (and redeploy):

- `WORDTAP_TRANSLATION_URL=https://YOUR-PRIVATE-TRANSLATOR-HOST` (origin only)
- `WORDTAP_TRANSLATION_TOKEN` (the same random secret as the Python process)
- `WORDTAP_TRANSLATION_MODE=prefer-phrases` (optional; omit during evaluation)
- `WORDTAP_TRANSLATION_CACHE_VERSION=opus-int8-v1` (bump when changing weights)

On Vercel the two native Python functions use bundled, checksum-verified models. They require a server-only `WORDTAP_TRANSLATION_NATIVE_TOKEN` or the existing `CRON_SECRET`; an explicitly configured external service takes precedence. WordTap is a hybrid provider selection: individual words, short unpunctuated fragments (up to three whitespace-separated tokens), and contextual dictionary lookups go directly to Google, then U-Dictionary. Longer supported sentences use native inference first, with the same fallback on failure or unsupported pairs. The response always identifies the actual provider. Auto source detection uses the detected language from Google when the text is ambiguous; strict native requests require a supported pair.
The optional prefer-phrases mode routes only supported, explicitly selected
English/Arabic phrases to the independent engine. Arabic-only script can be
detected safely for Arabic-to-English requests; unknown Latin-script languages
are never blindly treated as English. Context-dependent selected words,
single-word metadata, other languages and legacy personal keys remain on
their existing provider. Timeouts/overload/malformed model responses fall back
to the existing provider. Native output is also rejected when it contains unexpected numbers, unknown-token markers, no target-script letters, mostly wrong-script letters, or simply copies the source. These are structural checks, not guarantees of translation meaning. Explicit strict requests remain native-only and return an error for rejected outputs.
Independent-engine results use a separate case-sensitive, quality-revisioned cache namespace so fallbacks and previously cached malformed translations cannot poison the model cache.

## Quality gate before broader rollout

The GitHub Actions pilot runs API tests, adapter tests, real model conversion
and both directions of the benchmark. Artifacts record all candidate outputs,
baseline outputs when Google is available, and model revisions. The benchmark
includes ambiguous words in full sentences, negation, phrasal verbs, and
Egyptian dialect. These 28 synthetic cases are only a smoke test: expand the
evaluation with licensed subtitle examples and bilingual human ratings before
replacing the default provider for words or auto-detected languages. Measure
production CPU/RAM, throughput and latency under representative concurrent
load before enabling at scale.
