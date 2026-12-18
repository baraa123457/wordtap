import { describe, expect, it } from "vitest";
import { desktopReleaseVersion } from "./desktop-release";

const release = {
  tag_name: "v1.0.20", draft: false, prerelease: false,
  assets: ["WordTap-Setup-x64.exe", "WordTap-mac-x64.dmg", "WordTap-mac-arm64.dmg"].map(name => ({ name })),
};

describe("desktop release badge", () => {
  it("displays the actual published desktop version", () => {
    expect(desktopReleaseVersion(release)).toBe("v1.0.20");
    expect(desktopReleaseVersion({ ...release, tag_name: "v1.2.3" })).toBe("v1.2.3");
  });
  it("does not label drafts, prereleases, unrelated or incomplete releases as stable", () => {
    for (const invalid of [null, {}, { ...release, draft: true }, { ...release, prerelease: true },
      { ...release, tag_name: "translation-models-v1" }, { ...release, assets: [] },
      { ...release, assets: release.assets.slice(0, 2) }]) {
      expect(desktopReleaseVersion(invalid)).toBeNull();
    }
  });
});
