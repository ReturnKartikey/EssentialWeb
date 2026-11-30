export const DEFAULT_WAVEFORM_PEAKS = [
  0.34, 0.58, 0.44, 0.78, 0.52, 0.86, 0.48, 0.92, 0.64, 0.72, 0.38, 0.68,
  0.54, 0.82, 0.46, 0.74, 0.6, 0.88, 0.42, 0.66, 0.5, 0.76, 0.38, 0.56,
];

/**
 * Downsamples or averages PCM channel sample amplitudes into normalized waveform bars in [0.15, 1.0].
 */
export function computeWaveformPeaksFromChannelData(
  samples: Float32Array,
  barCount = 24
): number[] {
  const safeCount = Math.max(4, Math.min(64, Math.round(barCount)));
  if (!samples || samples.length === 0) {
    return Array.from({ length: safeCount }, () => 0.2);
  }

  const blockSize = Math.max(1, Math.floor(samples.length / safeCount));
  const rawPeaks: number[] = [];
  let maxAmplitude = 0;

  for (let i = 0; i < safeCount; i++) {
    const start = i * blockSize;
    const end = i === safeCount - 1 ? samples.length : Math.min(samples.length, start + blockSize);
    let sumSq = 0;
    let peak = 0;
    let count = 0;

    // Step smoothly across huge PCM buffers while retaining transients
    const stride = Math.max(1, Math.floor((end - start) / 512));
    for (let j = start; j < end; j += stride) {
      const abs = Math.abs(samples[j]);
      if (abs > peak) peak = abs;
      sumSq += abs * abs;
      count++;
    }

    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    const blended = peak * 0.65 + rms * 0.35;
    if (blended > maxAmplitude) maxAmplitude = blended;
    rawPeaks.push(blended);
  }

  if (maxAmplitude <= 1e-5) {
    return Array.from({ length: safeCount }, () => 0.2);
  }

  return rawPeaks.map((val) => {
    const normalized = val / maxAmplitude;
    const clamped = Math.max(0.16, Math.min(1, normalized));
    return Number(clamped.toFixed(2));
  });
}

/**
 * Combines mono or multi-channel PCM buffers into unified normalized waveform bars.
 */
export function computeWaveformPeaksFromChannels(
  channels: Float32Array[],
  barCount = 24
): number[] {
  if (!channels.length || !channels[0]?.length) {
    return computeWaveformPeaksFromChannelData(new Float32Array(0), barCount);
  }
  if (channels.length === 1) {
    return computeWaveformPeaksFromChannelData(channels[0], barCount);
  }

  const len = channels[0].length;
  const mono = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    let maxAbs = 0;
    let signedVal = 0;
    for (let ch = 0; ch < channels.length; ch++) {
      const sample = channels[ch][i] || 0;
      if (Math.abs(sample) > maxAbs) {
        maxAbs = Math.abs(sample);
        signedVal = sample;
      }
    }
    mono[i] = signedVal;
  }
  return computeWaveformPeaksFromChannelData(mono, barCount);
}

/**
 * Resamples stored peak arrays smoothly when rendering narrower mini-cards (e.g. 24 bars -> 16 bars).
 */
export function resampleWaveformPeaks(
  peaks: number[] | undefined,
  targetBars: number
): number[] {
  const safeTarget = Math.max(4, targetBars);
  const source = peaks && peaks.length > 0 ? peaks : DEFAULT_WAVEFORM_PEAKS;
  if (source.length === safeTarget) return source;

  const out: number[] = [];
  for (let i = 0; i < safeTarget; i++) {
    const pos = (i / Math.max(1, safeTarget - 1)) * (source.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(source.length - 1, Math.ceil(pos));
    const weight = pos - lo;
    const val = source[lo] * (1 - weight) + source[hi] * weight;
    out.push(Number(Math.max(0.16, Math.min(1, val)).toFixed(2)));
  }
  return out;
}

function readDurationFromHtmlAudio(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || typeof URL === 'undefined') {
      resolve(0);
      return;
    }
    const url = URL.createObjectURL(blob);
    const audio = document.createElement('audio');
    audio.preload = 'metadata';

    let settled = false;
    const finish = (seconds: number) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(seconds) && seconds > 0 ? Number(seconds.toFixed(1)) : 0);
    };

    const timer = window.setTimeout(() => finish(0), 3000);
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      finish(audio.duration);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      finish(0);
    };
    audio.src = url;
  });
}

/**
 * Decodes an audio Blob via Web Audio API to extract accurate duration and 24-bar amplitude peaks,
 * gracefully falling back to HTMLAudioElement metadata duration when Web Audio cannot decode the container.
 */
export async function analyzeAudioBlob(
  blob: Blob,
  barCount = 24
): Promise<{ duration: number; peaks?: number[] }> {
  if (typeof window === 'undefined') {
    return { duration: 0 };
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (AudioCtx) {
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioCtx();
      const buffer = await blob.arrayBuffer();
      const decoded = await ctx.decodeAudioData(buffer.slice(0));
      const channels: Float32Array[] = [];
      for (let c = 0; c < Math.min(2, decoded.numberOfChannels); c++) {
        channels.push(decoded.getChannelData(c));
      }
      const peaks = computeWaveformPeaksFromChannels(channels, barCount);
      const duration =
        Number.isFinite(decoded.duration) && decoded.duration > 0
          ? Number(decoded.duration.toFixed(1))
          : 0;
      return { duration, peaks };
    } catch {
      // Fall through to <audio> metadata probe
    } finally {
      if (ctx) {
        void ctx.close().catch(() => {});
      }
    }
  }

  const duration = await readDurationFromHtmlAudio(blob);
  return { duration };
}
