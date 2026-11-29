import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ledgr — Udhaar Ledger",
    short_name: "Ledgr",
    description:
      "Voice-first udhaar (credit) ledger for kiryana and small shops in Pakistan. Speak. Ledgr records.",
    start_url: "/shop",
    display: "standalone",
    background_color: "#FBF6E9",
    theme_color: "#0B3D2E",
    icons: [
      {
        src: "/icon",
        sizes: "32x32",
        type: "image/png",
      },
      {
        src: "/apple-icon",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}
