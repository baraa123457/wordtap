// WordTap Extension Configuration
// Keeps Supabase credentials centralized for extension scripts and adds a live website URL helper.

const GITHUB_HOSTS = new Set(["github.com", "www.github.com"]);

/**
 * GitHub/GitLab "blob" pages return HTML, not the PDF bytes. PDF.js then fails
 * with "Invalid PDF structure". Rewrite those URLs to the raw file endpoint
 * (GitHub's /raw/ route also handles branch names that contain slashes).
 */
export function normalizePdfUrl(input) {
  if (!input) return input;
  try {
    const raw = String(input).trim();
    const url = new URL(raw);

    if (GITHUB_HOSTS.has(url.hostname.toLowerCase()) && url.pathname.includes("/blob/")) {
      url.pathname = url.pathname.replace("/blob/", "/raw/");
      url.searchParams.delete("raw");
      url.hash = "";
      return url.toString();
    }

    if (url.hostname.toLowerCase() === "gitlab.com" && url.pathname.includes("/-/blob/")) {
      url.pathname = url.pathname.replace("/-/blob/", "/-/raw/");
      url.hash = "";
      return url.toString();
    }

    return raw;
  } catch {
    return String(input);
  }
}

export const CONFIG = {
  SUPABASE_URL: "https://vjjilwbhvoxfigrokqch.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_YzMg6sNWjpwwfP2T-apa-Q_c3EHVBNa",
  WEBSITE_URL: "https://wordtap.vercel.app",
};

/**
 * Returns the configured WordTap Web App base URL (allows overriding localhost for production deploys
 * via Extension Options -> WordTap Web App URL).
 */
export async function getWebsiteUrl() {
  try {
    if (typeof chrome !== "undefined" && chrome.storage?.sync) {
      const data = await chrome.storage.sync.get(["websiteUrl"]);
      const custom = typeof data.websiteUrl === "string" ? data.websiteUrl.trim().replace(/\/+$/, "") : "";
      if (custom && /^https?:\/\//i.test(custom)) {
        return custom;
      }
    }
  } catch {}
  return CONFIG.WEBSITE_URL;
}
