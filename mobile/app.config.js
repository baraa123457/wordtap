module.exports = {
  expo: {
    name: "WordTap", slug: "wordtap-mobile", version: "0.1.0", scheme: "wordtap",
    icon: "./assets/icon.png", orientation: "default", userInterfaceStyle: "automatic",
    newArchEnabled: true,
    ios: {
      bundleIdentifier: "tech.wordtap.mobile", supportsTablet: true,
      infoPlist: { AppGroup: "group.tech.wordtap.mobile", ITSAppUsesNonExemptEncryption: false }
    },
    android: {
      package: "tech.wordtap.mobile", versionCode: 1,
      allowBackup: false, blockedPermissions: ["android.permission.SYSTEM_ALERT_WINDOW", "android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE"]
    },
    plugins: [
      "expo-secure-store",
      ["expo-share-extension", {
        activationRules: [{ type: "text" }],
        height: 600,
        excludedPackages: ["expo-dev-client", "expo-dev-launcher", "expo-dev-menu", "expo-web-browser", "expo-updates"]
      }],
      "./plugins/withProcessText"
    ]
  }
};
