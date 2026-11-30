import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWaveformPeaksFromChannelData,
  computeWaveformPeaksFromChannels,
  resampleWaveformPeaks,
} from './audio-analysis.ts';

describe('Audio Analysis & Waveform Peaks', () => {
  it('normalizes PCM peaks into [0.16, 1.0] matching loudest window', () => {
    const samples = new Float32Array(2400);
    // Quiet first half, loud spike in third quarter
    for (let i = 0; i < 600; i++) samples[i] = 0.05;
    for (let i = 1200; i < 1400; i++) samples[i] = 0.9;

    const peaks = computeWaveformPeaksFromChannelData(samples, 24);
    assert.equal(peaks.length, 24);
    assert.ok(peaks.every((p) => p >= 0.16 && p <= 1.0));
    assert.ok(peaks[12] >= 0.85, `Expected peak around bucket 12, got ${peaks[12]}`);
    assert.ok(peaks[0] < peaks[12], 'Quiet region should be visibly lower than peak');
  });

  it('returns calm baseline 0.2 bars for silent or empty audio', () => {
    const silent = new Float32Array(1024);
    const peaks = computeWaveformPeaksFromChannelData(silent, 16);
    assert.equal(peaks.length, 16);
    assert.ok(peaks.every((p) => p === 0.2));
  });

  it('merges multi-channel stereo audio cleanly', () => {
    const left = new Float32Array(800).fill(0.1);
    const right = new Float32Array(800);
    for (let i = 400; i < 600; i++) right[i] = 0.8;

    const peaks = computeWaveformPeaksFromChannels([left, right], 8);
    assert.equal(peaks.length, 8);
    assert.ok(peaks[4] >= 0.8);
    assert.ok(peaks[0] < peaks[4]);
  });

  it('resamples 24-bar peaks smoothly to 14-bar card mini-waveforms', () => {
    const src = Array.from({ length: 24 }, (_, i) => Number((0.2 + (i / 23) * 0.8).toFixed(2)));
    const mini = resampleWaveformPeaks(src, 14);
    assert.equal(mini.length, 14);
    assert.ok(mini[0] <= mini[mini.length - 1]);
  });
});
