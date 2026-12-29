/** Build the download from the same extension sources that are in this checkout. */
import { access, copyFile, readdir, readFile, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync } from "fflate";

const web = fileURLToPath(new URL("../", import.meta.url));
const root = resolve(web, "../extension");
const destination = join(web, "public", "wordtap-extension.zip");
const entries = {};
const ignored = new Set(["node_modules", ".git", "dist", "test-results", "__pycache__", "tests"]);
const mtime = new Date("2026-01-01T00:00:00Z");

async function visit(directory) {
  const children = await readdir(directory, { withFileTypes: true });
  for (const item of children.sort((a, b) => a.name.localeCompare(b.name, "en"))) {
    if (item.name.startsWith(".") || ignored.has(item.name)) continue;
    const path = join(directory, item.name);
    if (item.isDirectory()) await visit(path);
    else if (item.isFile()) {
      // ZIP paths use forward slashes even on Windows.
      entries[relative(root, path).split(sep).join("/")] = [await readFile(path), { mtime }];
    }
  }
}

try {
  await access(root);
  await visit(root);
} catch (error) {
  // Vercel uploads only the web/ app. The extension ZIP is generated locally
  // before deployment and is already present in public/.
  if (error?.code === "ENOENT") {
    await access(destination);
    console.log("Using the prebuilt WordTap Extension ZIP (extension sources are not in this deployment archive).");
    process.exit(0);
  }
  throw error;
}
const manifest = JSON.parse(new TextDecoder().decode(entries["manifest.json"]?.[0]));
for (const name of [manifest.background?.service_worker, manifest.action?.default_popup,
  ...manifest.content_scripts.flatMap(item => item.js || [])]) {
  if (name && !Object.hasOwn(entries, name)) throw new Error(`Missing extension entry: ${name}`);
}
await mkdir(dirname(destination), { recursive: true });
const temp = destination + ".tmp";
await writeFile(temp, zipSync(entries, { level: 6, mtime }));
try {
  await rename(temp, destination);
} catch {
  // Windows can deny replacement renames when the existing public ZIP is held
  // by a scanner. Copying over the same file is supported by the workspace.
  await copyFile(temp, destination);
  await rm(temp, { force: true });
}
console.log(`Packaged WordTap Extension v${manifest.version} (${Object.keys(entries).length} files)`);


