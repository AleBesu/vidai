import fs from 'fs';
import path from 'path';
import { Timeline, isVideoClip, isTransition } from './types.js';
import { fileExists, resolveMediaPath } from './utils.js';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function validateTimeline(timeline: Timeline, timelineDir: string): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Check output path
  const outputDir = path.dirname(path.resolve(timelineDir, timeline.output));
  if (!fs.existsSync(outputDir)) {
    errors.push(`Output directory does not exist: ${outputDir}`);
  }

  // Validate size format
  const [w, h] = timeline.size.split('x').map(Number);
  if (!w || !h) {
    errors.push(`Invalid size format: ${timeline.size}. Use WxH e.g. 1080x1920`);
  }

  for (const track of timeline.tracks) {
    if (track.type === 'video') {
      let clipIndex = 0;
      for (const item of track.clips) {
        if (isTransition(item)) {
          if (clipIndex === 0) {
            warnings.push(`Transition at start of video track will be ignored`);
          }
          clipIndex++;
          continue;
        }

        const clip = item;
        const resolvedSrc = resolveMediaPath(clip.src, timelineDir);

        if (!fileExists(resolvedSrc)) {
          errors.push(`File not found: ${clip.src}`);
        }

        if (clip.trim) {
          const [start, end] = clip.trim;
          if (start < 0) errors.push(`Clip ${clip.src}: trim start cannot be negative`);
          if (end <= start) errors.push(`Clip ${clip.src}: trim end must be after start`);
        }

        if (clip.duration !== undefined && clip.duration <= 0) {
          errors.push(`Clip ${clip.src}: duration must be positive`);
        }

        if (clip.speed !== undefined && (clip.speed <= 0 || clip.speed > 10)) {
          warnings.push(`Clip ${clip.src}: speed ${clip.speed} is unusual (0.1–10 recommended)`);
        }

        clipIndex++;
      }

      const hasVideoClips = track.clips.some(c => isVideoClip(c));
      if (!hasVideoClips) {
        warnings.push('Video track has no video clips');
      }
    }

    if (track.type === 'audio') {
      for (const clip of track.clips) {
        const resolvedSrc = resolveMediaPath(clip.src, timelineDir);
        if (!fileExists(resolvedSrc)) {
          errors.push(`Audio file not found: ${clip.src}`);
        }
        if (clip.trim) {
          const [start, end] = clip.trim;
          if (start < 0) errors.push(`Audio ${clip.src}: trim start cannot be negative`);
          if (end <= start) errors.push(`Audio ${clip.src}: trim end must be after start`);
        }
      }
    }

    if (track.type === 'text') {
      for (const clip of track.clips) {
        if (!clip.text.trim()) {
          warnings.push('Text clip has empty text');
        }
        if (clip.at < 0) {
          errors.push(`Text clip "${clip.text}": start time cannot be negative`);
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
