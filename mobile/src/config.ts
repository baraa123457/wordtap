/** Public client credentials, matching extension/config.js. RLS protects all account data. */
export const SITE = "https://wordtap.tech";
export const SUPABASE_URL = "https://vjjilwbhvoxfigrokqch.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_YzMg6sNWjpwwfP2T-apa-Q_c3EHVBNa";
export const SHARE_GROUP = "group.tech.wordtap.mobile";
export const AUTH_REDIRECT = "wordtap://auth/callback";

// Disabled only in the free personal-development IPA, not in App Store builds.
export const IOS_SHARE_ENABLED = process.env.EXPO_PUBLIC_WORDTAP_IOS_FREE_TEST !== "1";
