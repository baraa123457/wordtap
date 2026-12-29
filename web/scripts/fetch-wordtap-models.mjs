/** Build-time download of immutable pre-converted model assets. No runtime network downloads. */
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const release = "https://github.com/baraa123457/wordtap/releases/download/translation-models-v1";
const packs = [
  { pair: "en-ar", sha: "c17a68734ba6dc8b9c3fb60bdf42d6fe57d78fa8390d8fbaead2141c5c7ce74a", bytes: 67678979,
    revision: "be6759628ad2192438f2a32c814c35274045d02d" },
  { pair: "ar-en", sha: "1e000369a42b75bc205a312b333b337d4164a4854e076bc105238d58f65e400e", bytes: 67766169,
    revision: "6e2ed5028f700114811bdd233f748e751bfae59a" },
];
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "wordtap-models");
await mkdir(root, { recursive: true });

for (const pack of packs) {
  const temp = await mkdtemp(join(tmpdir(), "wordtap-model-"));
  try {
    const filename = `wordtap-${pack.pair}-int8.tar.gz`;
    const archive = join(temp, filename);
    let ok = false;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const response = await fetch(`${release}/${filename}`, { signal: AbortSignal.timeout(120000) });
        if (!response.ok || !response.body) throw new Error(`Model download returned ${response.status}`);
        await pipeline(Readable.fromWeb(response.body), createWriteStream(archive));
        let size = 0;
        const hash = createHash("sha256");
        for await (const chunk of createReadStream(archive)) {
          hash.update(chunk);
          size += chunk.length;
        }
        if (hash.digest("hex") !== pack.sha || size !== pack.bytes) throw new Error("Model checksum mismatch");
        ok = true;
        break;
      } catch (error) {
        if (attempt === 3) throw error;
        await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
      }
    }
    if (!ok) throw new Error("Model preparation failed");
    // Only the pinned and verified archive is unpacked; no arbitrary external paths.
    execFileSync("tar", ["-xzf", archive, "-C", temp], { stdio: "inherit" });
    const extracted = join(temp, pack.pair);
    const manifest = JSON.parse(await readFile(join(extracted, "manifest.json"), "utf8"));
    if (manifest.repository !== `Helsinki-NLP/opus-mt-${pack.pair}` ||
        manifest.revision !== pack.revision || manifest.quantization !== "int8") {
      throw new Error("Model manifest did not match pinned revision");
    }
    const dest = join(root, pack.pair);
    await rm(dest, { recursive: true, force: true });
    // The temp directory can live on another filesystem on some builders.
    const { cp } = await import("node:fs/promises");
    await cp(extracted, dest, { recursive: true });
    console.log(`WordTap ${pack.pair} model verified and staged.`);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}


