import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.virtualnamp.app",
  appName: "VirtualNamp",
  webDir: "dist",
  android: {
    // Muchas emisoras transmiten solo por http://: el WebView debe permitirlas.
    allowMixedContent: true,
    backgroundColor: "#000000",
  },
};

export default config;
