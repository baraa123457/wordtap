// The free personal-device IPA excludes the App Group/Share Extension target.
// Normal Android and fully provisioned iOS builds retain the original configuration.
const freeIos = process.env.EXPO_PUBLIC_WORDTAP_IOS_FREE_TEST === "1";
const sharePlugin = ["expo-share-extension", {
  activationRules: [{ type: "text" }],
  height: 600,
  excludedPackages: ["expo-dev-client", "expo-dev-launcher", "expo-dev-menu", "expo-web-browser", "expo-updates"]
}];
module.exports = {
  expo: {
    name: "WordTap", slug: "wordtap-mobile", version: "0.1.0", scheme: "wordtap",
    icon: "./assets/icon.png", orientation: "default", userInterfaceStyle: "automatic",
    newArchEnabled: true,
    ios: {
      bundleIdentifier: freeIos ? "tech.wordtap.mobile.freetest" : "tech.wordtap.mobile", supportsTablet: true,
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        ...(freeIos ? {} : { AppGroup: "group.tech.wordtap.mobile" })
      }
    },
    android: {
      package: "tech.wordtap.mobile", versionCode: 1,
      allowBackup: false, blockedPermissions: ["android.permission.SYSTEM_ALERT_WINDOW", "android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE"]
    },
    plugins: [
      "expo-secure-store",
      ...(freeIos ? [] : [sharePlugin]),
      "./plugins/withProcessText"
    ]
  }
};
