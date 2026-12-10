import { VideoClip } from './types.js';

export type EffectName = NonNullable<VideoClip['effect']>;
export type FitMode = NonNullable<VideoClip['fit']>;

/**
 * Returns the ffmpeg video filter string for a given effect applied to an image.
 * The image is looped/converted to video by ffmpeg before filters are applied.
 */
export function getImageEffectFilter(
  effect: EffectName | undefined,
  width: number,
  height: number,
  fps: number,
  durationSeconds: number,
): string {
  const totalFrames = Math.ceil(durationSeconds * fps);

  switch (effect) {
    case 'ken-burns':
      // Slow zoom-in from center
      return (
        `scale=7680:-1,zoompan=z='1+0.08*on/max(1,${totalFrames}-1)':` +
        `d=${totalFrames}:` +
        `x='iw/2-(iw/zoom/2)':` +
        `y='ih/2-(ih/zoom/2)':` +
        `s=${width}x${height}:fps=${fps}`
      );

    case 'zoom-in':
      // More aggressive zoom-in
      return (
        `scale=7680:-1,zoompan=z='1+0.3*on/max(1,${totalFrames}-1)':` +
        `d=${totalFrames}:` +
        `x='iw/2-(iw/zoom/2)':` +
        `y='ih/2-(ih/zoom/2)':` +
        `s=${width}x${height}:fps=${fps}`
      );

    case 'zoom-out':
      // Start zoomed-in, zoom out
      return (
        `scale=7680:-1,zoompan=z='1.3-0.3*on/max(1,${totalFrames}-1)':` +
        `d=${totalFrames}:` +
        `x='iw/2-(iw/zoom/2)':` +
        `y='ih/2-(ih/zoom/2)':` +
        `s=${width}x${height}:fps=${fps},` +
        `scale=${width}:${height}`
      );

    case 'pan-left':
      // Pan left across image (image should be wider than target)
      return (
        `scale=7680:-1,zoompan=z='1':` +
        `d=${totalFrames}:` +
        `x='iw*on/${totalFrames}':` +
        `y='0':` +
        `s=${width}x${height}:fps=${fps}`
      );

    case 'pan-right':
      // Pan right across image
      return (
        `scale=7680:-1,zoompan=z='1':` +
        `d=${totalFrames}:` +
        `x='iw-iw*on/${totalFrames}':` +
        `y='0':` +
        `s=${width}x${height}:fps=${fps}`
      );

    case 'none':
    default:
      // Just scale to target size
      return `scale=${width}:${height},fps=${fps}`;
  }
}

/**
 * Returns the ffmpeg filter_complex chain for fitting a video/image to target dimensions.
 */
export function getFitFilter(
  fit: FitMode | undefined,
  width: number,
  height: number,
): string {
  switch (fit) {
    case 'cover':
      // Scale to cover, crop excess
      return (
        `scale=${width}:${height}:force_original_aspect_ratio=increase,` +
        `crop=${width}:${height}`
      );

    case 'contain':
      // Scale to fit, pad with black bars
      return (
        `scale=${width}:${height}:force_original_aspect_ratio=decrease,` +
        `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black`
      );

    case 'blur-pad':
      // Blurred background + sharp overlay — must be handled specially (split filter)
      // This marker is handled in renderer
      return 'blur-pad';

    default:
      // Default: cover behavior
      return (
        `scale=${width}:${height}:force_original_aspect_ratio=increase,` +
        `crop=${width}:${height}`
      );
  }
}

/**
 * Returns the full filter_complex string for blur-pad effect.
 * Input label is assumed to be [0:v] or a named label.
 */
export function getBlurPadFilterComplex(
  inputLabel: string,
  width: number,
  height: number,
): string {
  return (
    `${inputLabel}split[bg][fg];` +
    `[bg]scale=${width}:${height}:force_original_aspect_ratio=increase,` +
    `crop=${width}:${height},` +
    `boxblur=20:20[bg2];` +
    `[fg]scale=${width}:${height}:force_original_aspect_ratio=decrease[fg2];` +
    `[bg2][fg2]overlay=(W-w)/2:(H-h)/2[out]`
  );
}
