import path from 'path';
import { Transition } from './types.js';
import { runFfmpeg } from './utils.js';

export type TransitionType = Transition['transition'];

/**
 * Generates a transition clip as an intermediate file.
 * For flash: a white frame for duration
 * For fade-black: a black frame for duration
 * For cut: no intermediate file needed
 * For crossfade: handled differently (xfade filter between two clips)
 */
export function generateTransitionClip(
  transition: TransitionType,
  duration: number,
  width: number,
  height: number,
  fps: number,
  outputPath: string,
  verbose = false,
): string | null {
  switch (transition) {
    case 'flash': {
      // White flash frame
      runFfmpeg(
        [
          '-y',
          `-f lavfi`,
          `-i color=c=white:s=${width}x${height}:r=${fps}`,
          `-t ${duration}`,
          `-c:v h264_videotoolbox -b:v 12M -pix_fmt yuv420p`,
          `"${outputPath}"`,
        ],
        'flash transition',
        verbose,
      );
      return outputPath;
    }

    case 'fade-black': {
      // Black frame
      runFfmpeg(
        [
          '-y',
          `-f lavfi`,
          `-i color=c=black:s=${width}x${height}:r=${fps}`,
          `-t ${duration}`,
          `-c:v h264_videotoolbox -b:v 12M -pix_fmt yuv420p`,
          `"${outputPath}"`,
        ],
        'fade-black transition',
        verbose,
      );
      return outputPath;
    }

    case 'cut':
      // No intermediate file
      return null;

    case 'crossfade':
      // Crossfade needs special handling — we trim overlap from clips
      // For the concat-based approach, we add a short black clip as placeholder
      // Real crossfade is applied via xfade when possible
      return null;

    default:
      return null;
  }
}

/**
 * Apply crossfade between two video files using the xfade filter.
 * Returns path to the combined output file.
 */
export function applyCrossfade(
  clipA: string,
  clipB: string,
  duration: number,
  clipADuration: number,
  outputPath: string,
  verbose = false,
): string {
  const offset = Math.max(0, clipADuration - duration);
  runFfmpeg(
    [
      '-y',
      `-i "${clipA}"`,
      `-i "${clipB}"`,
      `-filter_complex "[0:v][1:v]xfade=transition=fade:duration=${duration}:offset=${offset}[v]"`,
      `-map "[v]"`,
      `-c:v h264_videotoolbox -b:v 12M -pix_fmt yuv420p`,
      `"${outputPath}"`,
    ],
    'crossfade',
    verbose,
  );
  return outputPath;
}

/**
 * Get the name for a transition temp file.
 */
export function transitionFileName(index: number, tmpDir: string): string {
  return path.join(tmpDir, `transition_${index}.mp4`);
}
