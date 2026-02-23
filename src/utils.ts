import fs from 'fs';
import path from 'path';
import os from 'os';
import { execSync } from 'child_process';
import chalk from 'chalk';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  if (m === 0) return `${s}s`;
  return `${m}m ${s}s`;
}

export function createTempDir(): string {
  const tmpDir = path.join(os.tmpdir(), `vidai-${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  return tmpDir;
}

export function removeTempDir(dir: string): void {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // ignore cleanup errors
  }
}

export function fileExists(filePath: string): boolean {
  try {
    fs.accessSync(filePath, fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

export function resolveMediaPath(src: string, timelineDir: string): string {
  if (path.isAbsolute(src)) return src;
  // Try relative to timeline first, then cwd
  const relToTimeline = path.resolve(timelineDir, src);
  if (fileExists(relToTimeline)) return relToTimeline;
  return path.resolve(process.cwd(), src);
}

export function getFileSize(filePath: string): number {
  try {
    return fs.statSync(filePath).size;
  } catch {
    return 0;
  }
}

export function isImageFile(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp', '.tiff'].includes(ext);
}

export function checkFfmpegAvailable(): void {
  try {
    execSync('ffmpeg -version', { stdio: 'pipe' });
  } catch {
    console.error(chalk.red('✗ ffmpeg not found. Please install ffmpeg first.'));
    console.error(chalk.gray('  macOS: brew install ffmpeg'));
    console.error(chalk.gray('  Linux: sudo apt install ffmpeg'));
    process.exit(1);
  }
}

export function checkDrawtext(): boolean {
  try {
    const output = execSync('ffmpeg -filters 2>&1 | grep drawtext', { stdio: 'pipe' }).toString();
    return output.includes('drawtext');
  } catch {
    return false;
  }
}

export function runFfmpeg(args: string[], label?: string, verbose = false): void {
  const cmd = `ffmpeg ${args.join(' ')}`;
  if (verbose) {
    console.log(chalk.gray(`  $ ${cmd}`));
  }
  try {
    execSync(cmd, { stdio: verbose ? 'inherit' : 'pipe' });
  } catch (err: unknown) {
    const error = err as { stderr?: Buffer; message?: string };
    const stderr = error.stderr ? error.stderr.toString() : String(error.message ?? '');
    throw new Error(`ffmpeg failed${label ? ` (${label})` : ''}:\n${stderr.slice(-2000)}`);
  }
}

export function log(message: string): void {
  console.log(message);
}

export function info(message: string): void {
  console.log(chalk.cyan('  ') + message);
}

export function success(message: string): void {
  console.log(chalk.green('✓') + ' ' + message);
}

export function warn(message: string): void {
  console.log(chalk.yellow('⚠') + ' ' + message);
}

export function error(message: string): void {
  console.error(chalk.red('✗') + ' ' + message);
}
