import { ImageResponse } from "next/og";

export const alt = "Ledgr — Speak. Ledgr records.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "#FBF6E9",
          color: "#14201B",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <svg width="96" height="96" viewBox="0 0 64 64" fill="none">
            <rect width="64" height="64" rx="16" fill="#0B3D2E" />
            <path
              d="M22 14v30h24"
              stroke="#FBF6E9"
              strokeWidth="7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="44" cy="22" r="5" fill="#F2B63D" />
          </svg>
          <span
            style={{
              fontSize: 72,
              fontWeight: 700,
              letterSpacing: "-0.04em",
              color: "#0B3D2E",
            }}
          >
            ledgr
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ fontSize: 56, fontWeight: 700, color: "#0B3D2E" }}>
            Speak. Ledgr records.
          </div>
          <div style={{ fontSize: 34, color: "#145A43", fontWeight: 600 }}>
            Bolo. Ledgr likh dega.
          </div>
          <div style={{ fontSize: 26, color: "#5B6B63", maxWidth: 900 }}>
            Voice-first udhaar ledger for kiryana and small shops in Pakistan.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: 16,
            fontSize: 22,
            color: "#0B3D2E",
            fontWeight: 600,
          }}
        >
          <span
            style={{
              background: "#DFF3E8",
              padding: "10px 20px",
              borderRadius: 999,
            }}
          >
            Zero typing
          </span>
          <span
            style={{
              background: "#DFF3E8",
              padding: "10px 20px",
              borderRadius: 999,
            }}
          >
            Proof of every entry
          </span>
          <span
            style={{
              background: "#DFF3E8",
              padding: "10px 20px",
              borderRadius: 999,
            }}
          >
            Clear balances
          </span>
        </div>
      </div>
    ),
    { ...size }
  );
}
