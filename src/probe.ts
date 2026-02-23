import { execSync } from 'child_process';
import { ProbeResult } from './types.js';
import { isImageFile } from './utils.js';

interface FFProbeStream {
  codec_type: string;
  codec_name: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  duration?: string;
}

interface FFProbeFormat {
  duration?: string;
}

interface FFProbeData {
  streams: FFProbeStream[];
  format: FFProbeFormat;
}

export function probeFile(filePath: string): ProbeResult {
  if (isImageFile(filePath)) {
    return probeImage(filePath);
  }
  return probeMedia(filePath);
}

function probeImage(filePath: string): ProbeResult {
  try {
    const output = execSync(
      `ffprobe -v quiet -print_format json -show_streams "${filePath}"`,
      { stdio: 'pipe' }
    ).toString();
    const data: FFProbeData = JSON.parse(output);
    const videoStream = data.streams.find((s) => s.codec_type === 'video');

    return {
      duration: 0,
      width: videoStream?.width ?? 0,
      height: videoStream?.height ?? 0,
      codec: videoStream?.codec_name ?? 'unknown',
      isImage: true,
    };
  } catch {
    return { duration: 0, width: 0, height: 0, codec: 'unknown', isImage: true };
  }
}

function probeMedia(filePath: string): ProbeResult {
  const output = execSync(
    `ffprobe -v quiet -print_format json -show_streams -show_format "${filePath}"`,
    { stdio: 'pipe' }
  ).toString();
  const data: FFProbeData = JSON.parse(output);

  const videoStream = data.streams.find((s) => s.codec_type === 'video');
  const audioStream = data.streams.find((s) => s.codec_type === 'audio');

  // Parse FPS from r_frame_rate like "30/1" or "24000/1001"
  let fps: number | undefined;
  if (videoStream?.r_frame_rate) {
    const [num, den] = videoStream.r_frame_rate.split('/').map(Number);
    if (den && den !== 0) fps = num / den;
  }

  const duration =
    parseFloat(videoStream?.duration ?? data.format?.duration ?? '0');

  return {
    duration,
    width: videoStream?.width ?? 0,
    height: videoStream?.height ?? 0,
    codec: videoStream?.codec_name ?? 'unknown',
    audioCodec: audioStream?.codec_name,
    fps,
    isImage: false,
  };
}

export function formatProbeResult(filePath: string, result: ProbeResult): string {
  const lines: string[] = [];
  lines.push(`File:     ${filePath}`);
  lines.push(`Type:     ${result.isImage ? 'Image' : 'Video'}`);
  if (result.width && result.height) {
    lines.push(`Size:     ${result.width}x${result.height}`);
  }
  if (!result.isImage) {
    lines.push(`Duration: ${result.duration.toFixed(2)}s`);
  }
  if (result.codec !== 'unknown') {
    lines.push(`Codec:    ${result.codec}`);
  }
  if (result.audioCodec) {
    lines.push(`Audio:    ${result.audioCodec}`);
  }
  if (result.fps) {
    lines.push(`FPS:      ${result.fps.toFixed(2)}`);
  }
  return lines.join('\n');
}
