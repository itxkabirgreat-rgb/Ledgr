import { describe, expect, it } from "vitest";
import {
  downmixToMono,
  encodePcm16Wav,
  resampleLinear,
  validateWavBuffer,
} from "@/lib/wav";

describe("lib/wav", () => {
  it("encodes a known 16 kHz sine wave with exact RIFF/WAVE header, length, and sample values", () => {
    const sampleRate = 16000;
    const durationSec = 0.5;
    const length = sampleRate * durationSec;
    const sine = new Float32Array(length);
    for (let i = 0; i < length; i += 1) {
      sine[i] = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.5;
    }

    const wav = encodePcm16Wav(sine, sampleRate);
    expect(wav.byteLength).toBe(44 + length * 2);

    const validation = validateWavBuffer(wav);
    expect(validation.valid).toBe(true);
    expect(validation.sampleRate).toBe(16000);
    expect(validation.channels).toBe(1);
    expect(validation.bitsPerSample).toBe(16);
    expect(validation.durationSeconds).toBeCloseTo(0.5, 3);

    // Verify first non-zero sample matches expected int16 value
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    const sample0 = view.getInt16(44, true);
    const sample1 = view.getInt16(46, true);
    expect(sample0).toBe(0);
    expect(sample1).toBe(Math.round(sine[1] * 0x7fff));
  });

  it("downmixes stereo to mono and resamples 48 kHz -> 16 kHz", () => {
    const left = new Float32Array([1, 1, 1, 1, 1, 1]);
    const right = new Float32Array([-1, 0, 1, 0, -1, 1]);
    const mono = downmixToMono([left, right]);
    expect(Array.from(mono)).toEqual([0, 0.5, 1, 0.5, 0, 1]);

    const resampled = resampleLinear(new Float32Array(48000).fill(0.25), 48000, 16000);
    expect(resampled.length).toBe(16000);
    expect(resampled[0]).toBeCloseTo(0.25, 4);
  });

  it("rejects bad headers, wrong sample rates, empty audio, and >25s audio", () => {
    expect(validateWavBuffer(new Uint8Array([1, 2, 3])).valid).toBe(false);

    const wrongRate = encodePcm16Wav(new Float32Array(8000), 8000);
    expect(validateWavBuffer(wrongRate).valid).toBe(false);

    const empty = encodePcm16Wav(new Float32Array(0), 16000);
    expect(validateWavBuffer(empty).valid).toBe(false);

    const tooLong = encodePcm16Wav(new Float32Array(16000 * 27), 16000);
    expect(validateWavBuffer(tooLong).valid).toBe(false);
  });
});
