import { describe, expect, it, vi } from 'vitest';
import { COMPRESS_TIMEOUT_MS, compressImage, fitSize, IMAGE_PRESETS } from '@/features/ai/image';

describe('fitSize (pixel budget and 1080p, the stricter wins)', () => {
  it('keeps the pixel budget for a 12 MP phone photo', () => {
    expect(fitSize(4032, 3024, IMAGE_PRESETS.analysis.maxPixels)).toEqual({ width: 1155, height: 866 });
    expect(fitSize(4032, 3024, IMAGE_PRESETS.mealPhoto.maxPixels)).toEqual({ width: 894, height: 671 });
  });

  it('caps a label photo at 1080p although 2 MP would allow more', () => {
    expect(fitSize(4032, 3024, IMAGE_PRESETS.label.maxPixels)).toEqual({ width: 1440, height: 1080 });
    // Portrait: the short edge is the width.
    expect(fitSize(3024, 4032, IMAGE_PRESETS.label.maxPixels)).toEqual({ width: 1080, height: 1440 });
  });

  it('caps the long edge of a panorama at 1920', () => {
    expect(fitSize(8000, 2000, IMAGE_PRESETS.label.maxPixels)).toEqual({ width: 1920, height: 480 });
  });

  it('never upscales and stays at least 1 px', () => {
    expect(fitSize(640, 480, IMAGE_PRESETS.analysis.maxPixels)).toEqual({ width: 640, height: 480 });
    expect(fitSize(1, 1, 1)).toEqual({ width: 1, height: 1 });
    expect(fitSize(100_000, 1, IMAGE_PRESETS.analysis.maxPixels)).toEqual({ width: 1920, height: 1 });
  });

  it('every preset stays within 1080p and its budget for common camera sizes', () => {
    for (const preset of [IMAGE_PRESETS.analysis, IMAGE_PRESETS.mealPhoto, IMAGE_PRESETS.label])
      for (const [w, h] of [
        [4032, 3024],
        [3024, 4032],
        [4000, 2250],
        [1920, 1080],
        [5712, 4284],
      ] as const) {
        const { width, height } = fitSize(w, h, preset.maxPixels);
        expect(Math.max(width, height)).toBeLessThanOrEqual(1920);
        expect(Math.min(width, height)).toBeLessThanOrEqual(1080);
        expect(width * height).toBeLessThanOrEqual(preset.maxPixels * 1.01);
      }
  });
});

describe('compressImage', () => {
  it('fails when the photo never gets done, and leaves no timer behind when it fails at once', async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal('createImageBitmap', () => new Promise(() => {}));
      const never = expect(compressImage(new Blob(['x']))).rejects.toThrow('image timeout');
      await vi.advanceTimersByTimeAsync(COMPRESS_TIMEOUT_MS);
      await never;
      vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('unreadable')));
      await expect(compressImage(new Blob(['x']))).rejects.toThrow('unreadable');
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});

describe('compressImage behind a locked screen', () => {
  it('the time the app sleeps does not count: the photo is taken when it wakes', async () => {
    // Asleep no timer runs; awake again every overdue one fires once, before the decoding goes on.
    const timers: (() => void)[] = [];
    const later = (fn: () => void) => timers.push(fn);
    vi.stubGlobal('setTimeout', later);
    vi.stubGlobal('setInterval', later);
    let decoded!: (bitmap: unknown) => void;
    vi.stubGlobal('createImageBitmap', () => new Promise((resolve) => (decoded = resolve)));
    const canvas = {
      getContext: () => ({ drawImage: () => {} }),
      toBlob: (done: (b: Blob) => void) => done(new Blob(['small'])),
    };
    vi.stubGlobal('document', { createElement: () => canvas });
    try {
      const photo = compressImage(new Blob(['x']));
      for (const fire of timers) fire();
      decoded({ width: 40, height: 30, close: () => {} });
      expect((await photo).size).toBe(5);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('fitSize with a long edge (progress photos)', () => {
  it('scales the long edge to maxSide without the 1080p bound', () => {
    expect(fitSize(4032, 3024, IMAGE_PRESETS.progress)).toEqual({ width: 2560, height: 1920 });
    expect(fitSize(3024, 4032, IMAGE_PRESETS.progress)).toEqual({ width: 1920, height: 2560 });
    expect(fitSize(3024, 4032, IMAGE_PRESETS.progressThumb)).toEqual({ width: 480, height: 640 });
  });

  it('never upscales', () => {
    expect(fitSize(1200, 1600, IMAGE_PRESETS.progress)).toEqual({ width: 1200, height: 1600 });
  });

  it('takes a pixel preset like its budget', () => {
    expect(fitSize(4032, 3024, IMAGE_PRESETS.analysis)).toEqual(fitSize(4032, 3024, 1_000_000));
  });
});
