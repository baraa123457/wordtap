"""Small reproducible bilingual pilot; chrF is a diagnostic, not accuracy."""
from __future__ import annotations

import argparse
import json
import os
import time
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from sacrebleu.metrics import CHRF

HERE = Path(__file__).parent
METRIC = CHRF()


def read_json(req):
    with urlopen(req, timeout=20) as response:
        return json.load(response)


def candidate(url, token, case):
    start = time.perf_counter()
    request = Request(url.rstrip("/") + "/translate",
                      data=json.dumps({k: case[k] for k in ("text", "source", "target")}, ensure_ascii=False).encode(),
                      headers={"Content-Type": "application/json", "Authorization": "Bearer " + token},
                      method="POST")
    result = read_json(request)
    if result.get("engine") != "opus-mt-int8" or result.get("source") != case["source"] or result.get("target") != case["target"]:
        raise RuntimeError("Unexpected candidate engine response")
    if not result.get("translation", "").strip():
        raise RuntimeError("Empty model result")
    return result["translation"], round((time.perf_counter() - start) * 1000)


def baseline(url, case):
    if not url:
        return None
    query = urlencode({"text": case["text"], "src": case["source"], "target": case["target"],
                       "provider": "google", "forceExact": "true"})
    try:
        result = read_json(Request(url + "?" + query, headers={"User-Agent": "WordTap-translation-pilot/1.0"}))
        # Never silently score a non-Google fallback as Google.
        if result.get("provider") == "google" and result.get("translation", "").strip():
            return result["translation"]
    except Exception:
        pass
    return None


def corpus_score(rows, field):
    if not rows:
        return None
    return round(METRIC.corpus_score([row[field] for row in rows], [[row["reference"] for row in rows]]).score, 2)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--baseline-url", default="")
    parser.add_argument("--output", type=Path, default=HERE / "results.json")
    args = parser.parse_args()
    secret = os.environ["WORDTAP_TRANSLATION_TOKEN"]
    cases = json.loads((HERE / "cases.json").read_text(encoding="utf-8"))
    rows = []
    errors = 0
    for case in cases:
        row = dict(case)
        try:
            row["wordtap"], row["latency_ms"] = candidate(args.url, secret, case)
            row["wordtap_chrf"] = round(METRIC.sentence_score(row["wordtap"], [row["reference"]]).score, 2)
        except Exception as error:
            row["wordtap"] = None
            row["error"] = type(error).__name__
            errors += 1
        row["google"] = baseline(args.baseline_url, case)
        if row["google"]:
            row["google_chrf"] = round(METRIC.sentence_score(row["google"], [row["reference"]]).score, 2)
        rows.append(row)
        print(f"{case['source']}→{case['target']} {case['category']}: " +
              ("ok" if row["wordtap"] else "failed"), flush=True)
    summary = []
    for source in ("en", "ar"):
        all_candidate = [r for r in rows if r["source"] == source and r["wordtap"]]
        paired = [r for r in all_candidate if r["google"]]
        summary.append({"direction": source + "→" + ("ar" if source == "en" else "en"),
                        "candidate_cases": len(all_candidate), "paired_cases": len(paired),
                        "wordtap_chrf_all": corpus_score(all_candidate, "wordtap"),
                        "wordtap_chrf_paired": corpus_score(paired, "wordtap"),
                        "google_chrf_paired": corpus_score(paired, "google"),
                        "median_latency_ms": sorted(r["latency_ms"] for r in all_candidate)[len(all_candidate)//2] if all_candidate else None})
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps({"summary": summary, "rows": rows, "candidate_errors": errors},
                                      ensure_ascii=False, indent=2), encoding="utf-8")
    heading = "## WordTap translation pilot\n\n"
    report = heading + "| Direction | Candidate cases | Paired cases | WordTap chrF (paired) | Google chrF (paired) | Median local latency |\n|---|---:|---:|---:|---:|---:|\n"
    for row in summary:
        report += "| " + " | ".join(str(row[k]) if row[k] is not None else "N/A" for k in
            ("direction", "candidate_cases", "paired_cases", "wordtap_chrf_paired", "google_chrf_paired", "median_latency_ms")) + " |\n"
    report += f"\nCandidate errors: {errors}. chrF measures character overlap with a single reference, not semantic accuracy. Inspect individual translations, ambiguous words and dialect cases before enabling production.\n"
    print(report)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as file:
            file.write(report)
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
