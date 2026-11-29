import { ImageResponse } from "next/og";

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

export default function Icon() {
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
          borderRadius: 8,
        }}
      >
        <svg width="32" height="32" viewBox="0 0 64 64" fill="none">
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
