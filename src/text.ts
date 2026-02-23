import { TextClip } from './types.js';
import { resolveTextClip } from './presets.js';

type Position = NonNullable<TextClip['position']>;

function positionToXY(position: Position, fontSize: number): { x: string; y: string } {
  const pad = 20;
  switch (position) {
    case 'center':
      return { x: '(w-text_w)/2', y: '(h-text_h)/2' };
    case 'top':
      return { x: '(w-text_w)/2', y: `${pad}` };
    case 'bottom':
      return { x: '(w-text_w)/2', y: `h-text_h-${pad}` };
    case 'top-left':
      return { x: `${pad}`, y: `${pad}` };
    case 'top-right':
      return { x: `w-text_w-${pad}`, y: `${pad}` };
    case 'bottom-left':
      return { x: `${pad}`, y: `h-text_h-${pad}` };
    case 'bottom-right':
      return { x: `w-text_w-${pad}`, y: `h-text_h-${pad}` };
  }
}

function hexToFfmpegColor(hex: string): string {
  // Convert #RRGGBB or #RRGGBBAA to ffmpeg color format 0xRRGGBBAA
  const clean = hex.replace('#', '');
  if (clean.length === 6) return `0x${clean}FF`;
  if (clean.length === 8) return `0x${clean}`;
  return `0xFFFFFFFF`;
}

/**
 * Builds a single drawtext filter string for a text clip.
 * videoDuration is needed to resolve duration=-1 (full video).
 */
export function buildDrawtextFilter(clip: TextClip, videoDuration: number): string {
  const resolved = resolveTextClip(clip);

  const fontSize = resolved.fontSize;
  const fontColor = hexToFfmpegColor(resolved.fontColor);
  const fontFamily = resolved.fontFamily;
  const position = resolved.position;
  const { x, y } = positionToXY(position, fontSize);

  const startTime = resolved.at;
  const dur = resolved.duration < 0 ? videoDuration - startTime : resolved.duration;
  const endTime = startTime + dur;

  // Escape special characters in text for ffmpeg drawtext
  const escapedText = resolved.text
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/:/g, '\\:')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]');

  const parts: string[] = [
    `text='${escapedText}'`,
    `fontsize=${fontSize}`,
    `fontcolor=${fontColor}`,
    `fontfamily=${fontFamily}`,
    `x=${x}`,
    `y=${y}`,
    `enable='between(t,${startTime},${endTime})'`,
  ];

  // Background box
  if (resolved.background) {
    const bgColor = hexToFfmpegColor(resolved.background);
    parts.push(`box=1`);
    parts.push(`boxcolor=${bgColor}`);
    parts.push(`boxborderw=10`);
  }

  // Alpha fade-in
  if (resolved.fadeIn) {
    const fi = resolved.fadeIn;
    parts.push(`alpha='if(lt(t-${startTime},${fi}),(t-${startTime})/${fi},1)'`);
  }

  return `drawtext=${parts.join(':')}`;
}

/**
 * Builds a chained drawtext filter for all text clips.
 */
export function buildAllDrawtextFilters(clips: TextClip[], videoDuration: number): string {
  if (clips.length === 0) return '';
  return clips.map((clip) => buildDrawtextFilter(clip, videoDuration)).join(',');
}
