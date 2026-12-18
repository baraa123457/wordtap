/** Return a version only for a published stable release with the desktop installers. */
export function desktopReleaseVersion(release: unknown): string | null {
  if (!release || typeof release !== "object") return null;
  const data = release as { tag_name?: unknown; draft?: unknown; prerelease?: unknown; assets?: unknown };
  if (typeof data.tag_name !== "string" || !/^v\d+\.\d+\.\d+$/.test(data.tag_name) ||
    data.draft !== false || data.prerelease !== false || !Array.isArray(data.assets)) return null;
  const names = new Set(data.assets.flatMap((asset: unknown) =>
    asset && typeof asset === "object" && "name" in asset && typeof asset.name === "string" ? [asset.name] : []));
  return ["WordTap-Setup-x64.exe", "WordTap-mac-x64.dmg", "WordTap-mac-arm64.dmg"].every((name) => names.has(name))
    ? data.tag_name : null;
}
