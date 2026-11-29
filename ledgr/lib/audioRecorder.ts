"use client";

import {
  downmixToMono,
  encodePcm16Wav,
  MAX_AUDIO_SECONDS,
  resampleLinear,
  TARGET_SAMPLE_RATE,
} from "./wav";

export type RecorderErrorKind =
  | "unsupported"
  | "permission_denied"
  | "no_microphone"
  | "backgrounded"
  | "empty"
  | "decode_failed";

export interface RecordedAudioResult {
  wavBase64: string;
  durationSeconds: number;
  byteLength: number;
}

export class AudioRecorderError extends Error {
  readonly kind: RecorderErrorKind;
  constructor(kind: RecorderErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Decodes a recorded audio Blob, downmixes to mono, resamples to 16 kHz
 * (using OfflineAudioContext when available, falling back to resampleLinear),
 * and encodes a 16-bit PCM WAV base64 string.
 */
async function blobTo16kMonoWavBase64(blob: Blob): Promise<RecordedAudioResult> {
  const arrayBuffer = await blob.arrayBuffer();
  if (arrayBuffer.byteLength === 0) {
    throw new AudioRecorderError(
      "empty",
      "No audio was captured. Please try speaking again or type the entry."
    );
  }

  const AudioCtx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;

  if (!AudioCtx) {
    throw new AudioRecorderError(
      "unsupported",
      "Your browser does not support audio processing. Please use Type instead."
    );
  }

  const ctx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
  } catch {
    throw new AudioRecorderError(
      "decode_failed",
      "Could not decode the recording. Please try again or use Type instead."
    );
  } finally {
    await ctx.close().catch(() => {});
  }

  const clampedDuration = Math.min(decoded.duration, MAX_AUDIO_SECONDS);
  if (clampedDuration < 0.15) {
    throw new AudioRecorderError(
      "empty",
      "Recording was too short. Hold and speak a full sentence, or use Type instead."
    );
  }

  let mono16k: Float32Array;
  const targetFrames = Math.max(1, Math.round(clampedDuration * TARGET_SAMPLE_RATE));

  if (typeof OfflineAudioContext !== "undefined") {
    try {
      const offline = new OfflineAudioContext(1, targetFrames, TARGET_SAMPLE_RATE);
      const src = offline.createBufferSource();
      src.buffer = decoded;
      src.connect(offline.destination);
      src.start(0, 0, clampedDuration);
      const rendered = await offline.startRendering();
      mono16k = rendered.getChannelData(0);
    } catch {
      const channels: Float32Array[] = [];
      for (let c = 0; c < decoded.numberOfChannels; c += 1) {
        channels.push(decoded.getChannelData(c));
      }
      const mono = downmixToMono(channels);
      mono16k = resampleLinear(mono, decoded.sampleRate, TARGET_SAMPLE_RATE).slice(
        0,
        targetFrames
      );
    }
  } else {
    const channels: Float32Array[] = [];
    for (let c = 0; c < decoded.numberOfChannels; c += 1) {
      channels.push(decoded.getChannelData(c));
    }
    const mono = downmixToMono(channels);
    mono16k = resampleLinear(mono, decoded.sampleRate, TARGET_SAMPLE_RATE).slice(
      0,
      targetFrames
    );
  }

  const wavBytes = encodePcm16Wav(mono16k, TARGET_SAMPLE_RATE);
  return {
    wavBase64: uint8ToBase64(wavBytes),
    durationSeconds: Number((mono16k.length / TARGET_SAMPLE_RATE).toFixed(2)),
    byteLength: wavBytes.byteLength,
  };
}

export interface RecorderSession {
  stop: () => Promise<RecordedAudioResult>;
  cancel: () => void;
  getAmplitude: () => number;
}

/**
 * Starts microphone recording with a 25-second hard stop, live amplitude meter,
 * and automatic background-tab suspension guard.
 */
export async function startAudioRecording(options?: {
  onAutoStop?: (result: RecordedAudioResult) => void;
  onError?: (err: AudioRecorderError) => void;
}): Promise<RecorderSession> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices ||
    !navigator.mediaDevices.getUserMedia ||
    typeof MediaRecorder === "undefined"
  ) {
    throw new AudioRecorderError(
      "unsupported",
      "Voice recording is not supported in this browser. Please use Type instead."
    );
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      },
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      throw new AudioRecorderError(
        "permission_denied",
        "Microphone permission was denied. Allow mic access or use Type instead."
      );
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      throw new AudioRecorderError(
        "no_microphone",
        "No microphone was found on this device. Please use Type instead."
      );
    }
    throw new AudioRecorderError(
      "unsupported",
      "Could not access the microphone. Please use Type instead."
    );
  }

  const mimeType = pickSupportedMimeType();
  const recorder = mimeType
    ? new MediaRecorder(stream, { mimeType })
    : new MediaRecorder(stream);

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  // Optional live amplitude analyser for waveform bars
  let analyser: AnalyserNode | null = null;
  let audioCtx: AudioContext | null = null;
  let dataArray: Uint8Array<ArrayBuffer> | null = null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
      const source = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      dataArray = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    }
  } catch {
    analyser = null;
  }

  let settled = false;
  let timerId: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    if (timerId) {
      clearTimeout(timerId);
      timerId = null;
    }
    document.removeEventListener("visibilitychange", onVisibilityChange);
    for (const track of stream.getTracks()) {
      track.stop();
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  };

  const stopInternal = (): Promise<RecordedAudioResult> => {
    return new Promise((resolve, reject) => {
      if (settled) {
        reject(new AudioRecorderError("empty", "Recording already ended."));
        return;
      }
      settled = true;

      recorder.onstop = async () => {
        cleanup();
        try {
          const blob = new Blob(chunks, {
            type: recorder.mimeType || mimeType || "audio/webm",
          });
          const res = await blobTo16kMonoWavBase64(blob);
          resolve(res);
        } catch (err) {
          if (err instanceof AudioRecorderError) {
            reject(err);
          } else {
            reject(
              new AudioRecorderError(
                "decode_failed",
                "Could not process audio. Please try again or type manually."
              )
            );
          }
        }
      };

      if (recorder.state !== "inactive") {
        recorder.stop();
      } else {
        cleanup();
        reject(new AudioRecorderError("empty", "Recording was already stopped."));
      }
    });
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === "hidden" && !settled) {
      settled = true;
      if (recorder.state !== "inactive") {
        recorder.stop();
      }
      cleanup();
      options?.onError?.(
        new AudioRecorderError(
          "backgrounded",
          "Recording stopped because the app went into the background. Tap to record again or type instead."
        )
      );
    }
  };

  document.addEventListener("visibilitychange", onVisibilityChange);

  // Hard stop at 25 seconds
  timerId = setTimeout(() => {
    if (!settled) {
      stopInternal()
        .then((res) => options?.onAutoStop?.(res))
        .catch((err) => {
          if (err instanceof AudioRecorderError) {
            options?.onError?.(err);
          }
        });
    }
  }, MAX_AUDIO_SECONDS * 1000);

  recorder.start(250);

  return {
    stop: stopInternal,
    cancel: () => {
      if (settled) return;
      settled = true;
      recorder.onstop = null;
      if (recorder.state !== "inactive") {
        recorder.stop();
      }
      cleanup();
    },
    getAmplitude: () => {
      if (!analyser || !dataArray) return 0.25;
      analyser.getByteTimeDomainData(dataArray);
      let maxDev = 0;
      for (let i = 0; i < dataArray.length; i += 1) {
        const dev = Math.abs(dataArray[i] - 128) / 128;
        if (dev > maxDev) maxDev = dev;
      }
      return Math.min(1, maxDev * 2.5);
    },
  };
}
