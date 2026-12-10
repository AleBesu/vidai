import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import chalk from 'chalk';
import {
  Timeline,
  VideoClip,
  AudioClip,
  TextClip,
  isVideoClip,
  isTransition,
  Transition,
} from './types.js';
import {
  createTempDir,
  removeTempDir,
  resolveMediaPath,
  getFileSize,
  formatBytes,
  formatDuration,
  runFfmpeg,
  warn,
  info,
  success,
  checkDrawtext,
} from './utils.js';
import { probeFile } from './probe.js';
import { getImageEffectFilter, getFitFilter, getBlurPadFilterComplex } from './effects.js';
import { generateTransitionClip, applyCrossfade } from './transitions.js';
import { buildAllDrawtextFilters } from './text.js';

interface PreparedClip {
  path: string;
  duration: number;
  isTransitionClip?: boolean;
  pendingCrossfade?: {
    duration: number;
    nextClip?: string;
  };
}

export async function renderTimeline(timeline: Timeline, timelineDir: string, verbose = false): Promise<void> {
  const [width, height] = timeline.size.split('x').map(Number);
  const fps = timeline.fps ?? 30;
  const tmpDir = createTempDir();

  try {
    info(`Target: ${timeline.size} @ ${fps}fps`);
    info(`Temp dir: ${tmpDir}`);

    // ── 1. Collect tracks ─────────────────────────────────────────────────────
    const videoTrack = timeline.tracks.find((t) => t.type === 'video');
    const audioTrack = timeline.tracks.find((t) => t.type === 'audio');
    const textTrack = timeline.tracks.find((t) => t.type === 'text');

    // ── 2. Prepare video segments ─────────────────────────────────────────────
    const preparedClips: PreparedClip[] = [];

    if (videoTrack && videoTrack.type === 'video') {
      const clips = videoTrack.clips;
      let videoClipIndex = 0;
      let totalClips = clips.filter(c => isVideoClip(c)).length;

      for (let i = 0; i < clips.length; i++) {
        const item = clips[i];

        if (isTransition(item)) {
          // Look ahead: crossfade needs to be merged with next clip
          if (item.transition === 'crossfade') {
            // Mark the last prepared clip as needing crossfade with next
            if (preparedClips.length > 0) {
              preparedClips[preparedClips.length - 1].pendingCrossfade = {
                duration: item.duration,
              };
            }
          } else if (item.transition !== 'cut') {
            // Flash or fade-black: generate a transition clip
            const transPath = path.join(tmpDir, `trans_${i}.mp4`);
            const generated = generateTransitionClip(
              item.transition,
              item.duration,
              width,
              height,
              fps,
              transPath,
              verbose,
            );
            if (generated) {
              preparedClips.push({
                path: generated,
                duration: item.duration,
                isTransitionClip: true,
              });
            }
          }
          // 'cut' transition: do nothing (clips are just concatenated)
          continue;
        }

        const clip = item as VideoClip;
        videoClipIndex++;
        console.log(chalk.cyan(`  Preparing clip ${videoClipIndex}/${totalClips}: ${path.basename(clip.src)}`));

        const resolvedSrc = resolveMediaPath(clip.src, timelineDir);
        const probe = probeFile(resolvedSrc);
        const outPath = path.join(tmpDir, `clip_${i}.mp4`);

        if (probe.isImage) {
          await prepareImageClip(clip, resolvedSrc, probe, outPath, width, height, fps, verbose);
          const duration = clip.duration ?? 3;
          preparedClips.push({ path: outPath, duration });
        } else {
          const duration = await prepareVideoClip(clip, resolvedSrc, probe, outPath, width, height, fps, verbose);
          preparedClips.push({ path: outPath, duration });
        }
      }
    }

    // ── 3. Apply crossfades ───────────────────────────────────────────────────
    const finalClips = await applyCrossfades(preparedClips, tmpDir, verbose);

    // ── 4. Calculate total video duration ─────────────────────────────────────
    const totalDuration = finalClips.reduce((acc, c) => acc + c.duration, 0);
    info(`Total video duration: ${formatDuration(totalDuration)}`);

    // ── 5. Concatenate video clips ─────────────────────────────────────────────
    let videoPath: string;
    if (finalClips.length === 0) {
      throw new Error('No video clips to render');
    } else if (finalClips.length === 1) {
      videoPath = finalClips[0].path;
    } else {
      videoPath = path.join(tmpDir, 'concat_video.mp4');
      await concatClips(finalClips.map((c) => c.path), videoPath, verbose);
    }

    // ── 6. Mix audio ──────────────────────────────────────────────────────────
    let audioPath: string | null = null;
    if (audioTrack && audioTrack.type === 'audio' && audioTrack.clips.length > 0) {
      console.log(chalk.cyan('  Mixing audio...'));
      audioPath = path.join(tmpDir, 'mixed_audio.m4a');
      await mixAudio(audioTrack.clips, audioPath, totalDuration, timelineDir, verbose);
    }

    // ── 7. Combine video + audio ───────────────────────────────────────────────
    let combinedPath = videoPath;
    if (audioPath) {
      combinedPath = path.join(tmpDir, 'combined.mp4');
      console.log(chalk.cyan('  Combining video + audio...'));
      runFfmpeg(
        [
          '-y',
          `-i "${videoPath}"`,
          `-i "${audioPath}"`,
          `-c:v copy -c:a aac`,
          `-shortest`,
          `"${combinedPath}"`,
        ],
        'combine',
        verbose,
      );
    }

    // ── 8. Apply text overlays ────────────────────────────────────────────────
    const outputPath = path.resolve(timelineDir, timeline.output);
    const textClips: TextClip[] = textTrack && textTrack.type === 'text' ? textTrack.clips : [];

    if (textClips.length > 0) {
      const hasDrawtext = checkDrawtext();
      if (hasDrawtext) {
        console.log(chalk.cyan('  Applying text overlays...'));
        const filterStr = buildAllDrawtextFilters(textClips, totalDuration);
        runFfmpeg(
          [
            '-y',
            `-i "${combinedPath}"`,
            `-vf "${filterStr}"`,
            `-c:v h264_videotoolbox -b:v 12M -pix_fmt yuv420p`,
            `-c:a copy`,
            `"${outputPath}"`,
          ],
          'text overlay',
          verbose,
        );
      } else {
        warn('drawtext filter not available in ffmpeg — skipping text overlays');
        fs.copyFileSync(combinedPath, outputPath);
      }
    } else {
      // Re-encode final output for consistent codec
      console.log(chalk.cyan('  Encoding final output...'));
      runFfmpeg(
        [
          '-y',
          `-i "${combinedPath}"`,
          `-c:v h264_videotoolbox -b:v 12M -pix_fmt yuv420p`,
          audioPath ? `-c:a copy` : '',
          `"${outputPath}"`,
        ].filter(Boolean),
        'final encode',
        verbose,
      );
    }

    // ── 9. Report ─────────────────────────────────────────────────────────────
    const fileSize = getFileSize(outputPath);
    success(`Done! ${timeline.output} (${formatBytes(fileSize)}, ${formatDuration(totalDuration)})`);

  } finally {
    if (!verbose) {
      removeTempDir(tmpDir);
    } else {
      info(`Temp files kept at: ${tmpDir}`);
    }
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function prepareImageClip(
  clip: VideoClip,
  resolvedSrc: string,
  _probe: ReturnType<typeof probeFile>,
  outPath: string,
  width: number,
  height: number,
  fps: number,
  verbose: boolean,
): Promise<void> {
  const duration = clip.duration ?? 3;
  const fit = clip.fit ?? 'cover';
  const effect = clip.effect ?? 'none';

  if (fit === 'blur-pad') {
    // For blur-pad images: apply the effect to create animation, then wrap with blur-pad
    // We do this in a single pass using filter_complex
    if (effect && effect !== 'none') {
      // Apply effect via zoompan on the foreground, blurred background separately
      // Step 1: Create foreground animated video from image
      const fgPath = outPath.replace('.mp4', '_fg.mp4');
      const effectFilter = getImageEffectFilter(effect, width, height, fps, duration);
      runFfmpeg(
        [
          '-y',
          `-loop 1 -i "${resolvedSrc}"`,
          `-t ${duration}`,
          `-vf "scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black,${effectFilter}"`,
          `-r ${fps} -c:v h264_videotoolbox -b:v 12M -pix_fmt yuv420p`,
          `"${fgPath}"`,
        ],
        'image effect fg',
        verbose,
      );

      // Step 2: Create blurred background from image (static)
      const bgPath = outPath.replace('.mp4', '_bg.mp4');
      runFfmpeg(
        [
          '-y',
          `-loop 1 -i "${resolvedSrc}"`,
          `-t ${duration}`,
          `-vf "scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},boxblur=20:20"`,
          `-r ${fps} -c:v h264_videotoolbox -b:v 12M -pix_fmt yuv420p`,
          `"${bgPath}"`,
        ],
        'image blur-bg',
        verbose,
      );

      // Step 3: Overlay fg on bg
      runFfmpeg(
        [
          '-y',
          `-i "${bgPath}"`,
          `-i "${fgPath}"`,
          `-filter_complex "[0:v][1:v]overlay=(W-w)/2:(H-h)/2[out]"`,
          `-map "[out]"`,
          `-c:v h264_videotoolbox -b:v 12M -pix_fmt yuv420p`,
          `"${outPath}"`,
        ],
        'image blur-pad overlay',
        verbose,
      );
      try { fs.unlinkSync(fgPath); fs.unlinkSync(bgPath); } catch { /* ignore */ }
    } else {
      // No effect: single-pass blur-pad
      const filterComplex = getBlurPadFilterComplex('[0:v]', width, height);
      runFfmpeg(
        [
          '-y',
          `-loop 1 -i "${resolvedSrc}"`,
          `-t ${duration}`,
          `-filter_complex "${filterComplex}"`,
          `-map "[out]"`,
          `-r ${fps} -c:v h264_videotoolbox -b:v 12M -pix_fmt yuv420p`,
          `"${outPath}"`,
        ],
        'image blur-pad',
        verbose,
      );
    }
  } else {
    // Non-blur-pad: apply fit filter + effect in one pass
    const fitFilter = getFitFilter(fit, width, height);
    const effectFilter = effect !== 'none' && effect
      ? getImageEffectFilter(effect, width, height, fps, duration)
      : '';

    const vfParts = [fitFilter, effectFilter].filter(Boolean).join(',');

    runFfmpeg(
      [
        '-y',
        `-loop 1 -i "${resolvedSrc}"`,
        `-t ${duration}`,
        `-vf "${vfParts || `scale=${width}:${height}`}"`,
        `-r ${fps} -c:v h264_videotoolbox -b:v 12M -pix_fmt yuv420p`,
        `"${outPath}"`,
      ],
      'image clip',
      verbose,
    );
  }
}

async function prepareVideoClip(
  clip: VideoClip,
  resolvedSrc: string,
  probe: ReturnType<typeof probeFile>,
  outPath: string,
  width: number,
  height: number,
  fps: number,
  verbose: boolean,
): Promise<number> {
  const fit = clip.fit ?? 'cover';
  const speed = clip.speed ?? 1;
  const mute = clip.mute ?? false;

  // Calculate duration
  let duration: number;
  if (clip.trim) {
    duration = (clip.trim[1] - clip.trim[0]) / speed;
  } else {
    duration = probe.duration / speed;
  }

  const trimArgs: string[] = [];
  if (clip.trim) {
    trimArgs.push(`-ss ${clip.trim[0]}`);
    trimArgs.push(`-to ${clip.trim[1]}`);
  }

  let vfParts: string[] = [];
  const audioArgs = mute ? ['-an'] : ['-c:a aac'];

  if (fit === 'blur-pad') {
    // Apply blur-pad via filter_complex
    const filterComplex = getBlurPadFilterComplex('[0:v]', width, height);

    const speedFilter = speed !== 1 ? `,setpts=${(1 / speed).toFixed(4)}*PTS` : '';

    runFfmpeg(
      [
        '-y',
        ...trimArgs,
        `-i "${resolvedSrc}"`,
        `-filter_complex "${filterComplex}${speedFilter}"`,
        `-map "[out]"`,
        ...audioArgs,
        `-r ${fps} -c:v h264_videotoolbox -b:v 12M -pix_fmt yuv420p`,
        `"${outPath}"`,
      ],
      'video blur-pad',
      verbose,
    );
  } else {
    const fitFilter = getFitFilter(fit, width, height);
    vfParts.push(fitFilter);

    if (speed !== 1) {
      vfParts.push(`setpts=${(1 / speed).toFixed(4)}*PTS`);
    }

    runFfmpeg(
      [
        '-y',
        ...trimArgs,
        `-i "${resolvedSrc}"`,
        `-vf "${vfParts.join(',')}"`,
        ...audioArgs,
        `-r ${fps} -c:v h264_videotoolbox -b:v 12M -pix_fmt yuv420p`,
        `"${outPath}"`,
      ],
      'video clip',
      verbose,
    );
  }

  return duration;
}

async function applyCrossfades(
  clips: PreparedClip[],
  tmpDir: string,
  verbose: boolean,
): Promise<PreparedClip[]> {
  const result: PreparedClip[] = [];

  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];

    if (clip.pendingCrossfade) {
      const nextClip = clips[i + 1];
      if (nextClip && !nextClip.isTransitionClip) {
        // Apply crossfade between this clip and next
        const outPath = path.join(tmpDir, `xfade_${i}.mp4`);
        applyCrossfade(
          clip.path,
          nextClip.path,
          clip.pendingCrossfade.duration,
          clip.duration,
          outPath,
          verbose,
        );
        const combinedDuration = clip.duration + nextClip.duration - clip.pendingCrossfade.duration;
        result.push({ path: outPath, duration: combinedDuration });
        i++; // Skip next clip (it was merged)
        continue;
      }
    }

    result.push(clip);
  }

  return result;
}

async function concatClips(clipPaths: string[], outputPath: string, verbose: boolean): Promise<void> {
  // Write concat list file
  const listPath = path.join(path.dirname(outputPath), 'concat_list.txt');
  const listContent = clipPaths.map((p) => `file '${p}'`).join('\n');
  fs.writeFileSync(listPath, listContent);

  runFfmpeg(
    [
      '-y',
      `-f concat -safe 0`,
      `-i "${listPath}"`,
      `-c:v h264_videotoolbox -b:v 12M -pix_fmt yuv420p`,
      `"${outputPath}"`,
    ],
    'concat',
    verbose,
  );
}

async function mixAudio(
  clips: AudioClip[],
  outputPath: string,
  videoDuration: number,
  timelineDir: string,
  verbose: boolean,
): Promise<void> {
  if (clips.length === 0) return;

  // For simplicity with single audio clip
  if (clips.length === 1) {
    const clip = clips[0];
    const resolvedSrc = resolveMediaPath(clip.src, timelineDir);
    const volume = clip.volume ?? 1;
    const fadeIn = clip.fadeIn ?? 0;
    const fadeOut = clip.fadeOut ?? 0;

    const filterParts: string[] = [];

    if (clip.trim) {
      // Trim handled via -ss -to
    }

    // Volume
    filterParts.push(`volume=${volume}`);

    // Fade in
    if (fadeIn > 0) {
      filterParts.push(`afade=t=in:st=0:d=${fadeIn}`);
    }

    // Fade out
    if (fadeOut > 0) {
      const fadeStart = Math.max(0, videoDuration - fadeOut);
      filterParts.push(`afade=t=out:st=${fadeStart}:d=${fadeOut}`);
    }

    const trimArgs: string[] = [];
    if (clip.trim) {
      trimArgs.push(`-ss ${clip.trim[0]}`);
      trimArgs.push(`-to ${clip.trim[1]}`);
    }

    // If loop, create a looped version first
    let inputFile = resolvedSrc;
    if (clip.loop) {
      const loopPath = outputPath.replace('.m4a', '_loop.m4a');
      runFfmpeg(
        [
          '-y',
          `-stream_loop -1`,
          ...trimArgs,
          `-i "${resolvedSrc}"`,
          `-t ${videoDuration}`,
          `-c:a aac`,
          `"${loopPath}"`,
        ],
        'audio loop',
        verbose,
      );
      inputFile = loopPath;
      trimArgs.length = 0; // Clear trim args
    }

    const afFilter = filterParts.join(',');

    runFfmpeg(
      [
        '-y',
        ...trimArgs,
        `-i "${inputFile}"`,
        `-t ${videoDuration}`,
        `-af "${afFilter}"`,
        `-c:a aac`,
        `"${outputPath}"`,
      ],
      'audio mix',
      verbose,
    );
    return;
  }

  // Multiple audio clips: use amix
  const inputs = clips
    .map((c) => `-i "${resolveMediaPath(c.src, timelineDir)}"`)
    .join(' ');
  const amixInputs = clips.map((_, i) => `[${i}:a]`).join('');
  const volumeFilters = clips
    .map((c, i) => `[${i}:a]volume=${c.volume ?? 1}[a${i}]`)
    .join(';');
  const mixInputs = clips.map((_, i) => `[a${i}]`).join('');

  runFfmpeg(
    [
      '-y',
      inputs,
      `-filter_complex "${volumeFilters};${mixInputs}amix=inputs=${clips.length}:duration=shortest[out]"`,
      `-map "[out]"`,
      `-t ${videoDuration}`,
      `-c:a aac`,
      `"${outputPath}"`,
    ],
    'audio mix',
    verbose,
  );
}
