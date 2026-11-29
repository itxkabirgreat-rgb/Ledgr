/**
 * Pure PCM 16-bit mono WAV encoder, downmixer, linear resampler, and server-side header validator.
 * Zero DOM dependencies so all functions are directly testable in Vitest (Node environment).
 */

export const TARGET_SAMPLE_RATE = 16000;
export const TARGET_CHANNELS = 1;
export const TARGET_BITS_PER_SAMPLE = 16;
export const MAX_AUDIO_SECONDS = 25;
export const MIN_AUDIO_SECONDS = 0.15;

/**
 * Averages N audio channels into a single mono Float32Array.
 */
export function downmixToMono(channels: readonly Float32Array[]): Float32Array {
  if (channels.length === 0) return new Float32Array(0);
  if (channels.length === 1) return new Float32Array(channels[0]);

  const len = channels[0].length;
  const mono = new Float32Array(len);
  const inv = 1 / channels.length;

  for (let i = 0; i < len; i += 1) {
    let sum = 0;
    for (let ch = 0; ch < channels.length; ch += 1) {
      sum += channels[ch][i] ?? 0;
    }
    mono[i] = sum * inv;
  }

  return mono;
}

/**
 * Resamples a mono Float32Array from `fromRate` to `toRate` via linear interpolation.
 */
export function resampleLinear(
  samples: Float32Array,
  fromRate: number,
  toRate: number
): Float32Array {
  if (samples.length === 0 || fromRate <= 0 || toRate <= 0) {
    return new Float32Array(0);
  }
  if (fromRate === toRate) {
    return new Float32Array(samples);
  }

  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(outLength);

  for (let i = 0; i < outLength; i += 1) {
    const srcIdx = i * ratio;
    const low = Math.floor(srcIdx);
    const high = Math.min(samples.length - 1, low + 1);
    const frac = srcIdx - low;
    out[i] = samples[low] * (1 - frac) + samples[high] * frac;
  }

  return out;
}

/**
 * Encodes mono Float32 samples (clamped to [-1, 1]) into a standard 44-byte header
 * 16-bit signed PCM RIFF/WAVE binary buffer.
 */
export function encodePcm16Wav(
  samples: Float32Array,
  sampleRate = TARGET_SAMPLE_RATE
): Uint8Array {
  const numChannels = TARGET_CHANNELS;
  const bitsPerSample = TARGET_BITS_PER_SAMPLE;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");

  // fmt subchunk
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  // data subchunk
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(offset, Math.max(-32768, Math.min(32767, int16)), true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i += 1) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function readAscii(view: DataView, offset: number, len: number): string {
  let out = "";
  for (let i = 0; i < len; i += 1) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}

export interface WavValidationResult {
  valid: boolean;
  error?: string;
  sampleRate?: number;
  channels?: number;
  bitsPerSample?: number;
  durationSeconds?: number;
  dataBytes?: number;
}

/**
 * Validates that a binary buffer is a 16 kHz mono 16-bit PCM WAV within duration limits.
 */
export function validateWavBuffer(
  buf: Uint8Array,
  options?: { maxDurationSeconds?: number; minDurationSeconds?: number }
): WavValidationResult {
  if (!buf || buf.byteLength < 44) {
    return { valid: false, error: "Audio payload is too short to be a valid WAV file." };
  }

  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (readAscii(view, 0, 4) !== "RIFF" || readAscii(view, 8, 4) !== "WAVE") {
    return { valid: false, error: "Invalid WAV header (expected RIFF/WAVE)." };
  }

  let offset = 12;
  let audioFormat: number | null = null;
  let channels: number | null = null;
  let sampleRate: number | null = null;
  let bitsPerSample: number | null = null;
  let dataBytes: number | null = null;

  while (offset + 8 <= buf.byteLength) {
    const chunkId = readAscii(view, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const chunkDataStart = offset + 8;

    if (chunkDataStart + chunkSize > buf.byteLength) {
      return { valid: false, error: "Truncated WAV chunk." };
    }

    if (chunkId === "fmt ") {
      if (chunkSize < 16) {
        return { valid: false, error: "Invalid WAV fmt chunk." };
      }
      audioFormat = view.getUint16(chunkDataStart, true);
      channels = view.getUint16(chunkDataStart + 2, true);
      sampleRate = view.getUint32(chunkDataStart + 4, true);
      bitsPerSample = view.getUint16(chunkDataStart + 14, true);
    } else if (chunkId === "data") {
      dataBytes = chunkSize;
    }

    offset = chunkDataStart + chunkSize + (chunkSize % 2);
  }

  if (
    audioFormat === null ||
    channels === null ||
    sampleRate === null ||
    bitsPerSample === null ||
    dataBytes === null
  ) {
    return { valid: false, error: "WAV file missing fmt or data chunk." };
  }

  if (audioFormat !== 1) {
    return { valid: false, error: "Unsupported WAV format (expected uncompressed PCM)." };
  }
  if (channels !== TARGET_CHANNELS) {
    return { valid: false, error: `Expected mono audio (1 channel), got ${channels}.` };
  }
  if (sampleRate !== TARGET_SAMPLE_RATE) {
    return { valid: false, error: `Expected 16 kHz audio, got ${sampleRate} Hz.` };
  }
  if (bitsPerSample !== TARGET_BITS_PER_SAMPLE) {
    return { valid: false, error: `Expected 16-bit PCM audio, got ${bitsPerSample}-bit.` };
  }

  const bytesPerSecond = sampleRate * channels * (bitsPerSample / 8);
  const durationSeconds = dataBytes / bytesPerSecond;
  const minDur = options?.minDurationSeconds ?? MIN_AUDIO_SECONDS;
  const maxDur = options?.maxDurationSeconds ?? MAX_AUDIO_SECONDS + 0.5;

  if (dataBytes === 0 || durationSeconds < minDur) {
    return { valid: false, error: "Audio recording is empty or too short. Please speak clearly." };
  }
  if (durationSeconds > maxDur) {
    return {
      valid: false,
      error: `Audio recording exceeds the ${MAX_AUDIO_SECONDS}-second limit.`,
    };
  }

  return {
    valid: true,
    sampleRate,
    channels,
    bitsPerSample,
    durationSeconds,
    dataBytes,
  };
}
