import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0B3D2E",
          borderRadius: 42,
        }}
      >
        <svg width="180" height="180" viewBox="0 0 64 64" fill="none">
          <path
            d="M22 14v30h24"
            stroke="#FBF6E9"
            strokeWidth="7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="44" cy="22" r="5" fill="#F2B63D" />
        </svg>
      </div>
    ),
    { ...size }
  );
}
