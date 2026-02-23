#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import chalk from 'chalk';
import { Command } from 'commander';
import { TimelineSchema } from './types.js';
import { validateTimeline } from './validator.js';
import { renderTimeline } from './renderer.js';
import { probeFile, formatProbeResult } from './probe.js';
import { checkFfmpegAvailable, error, success, warn } from './utils.js';

const pkg = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../package.json'), 'utf-8')
);

const program = new Command();

program
  .name('vidai')
  .description('🎬 Terminal video editor for AI agents. JSON timeline → video.')
  .version(pkg.version);

// ── render ────────────────────────────────────────────────────────────────────

program
  .command('render <timeline>')
  .description('Render a video from a timeline JSON file')
  .option('-v, --verbose', 'Show ffmpeg commands and output')
  .action(async (timelinePath: string, opts: { verbose?: boolean }) => {
    checkFfmpegAvailable();

    const absPath = path.resolve(process.cwd(), timelinePath);
    if (!fs.existsSync(absPath)) {
      error(`Timeline file not found: ${timelinePath}`);
      process.exit(1);
    }

    let raw: unknown;
    try {
      raw = JSON.parse(fs.readFileSync(absPath, 'utf-8'));
    } catch (err) {
      error(`Failed to parse JSON: ${(err as Error).message}`);
      process.exit(1);
    }

    const parseResult = TimelineSchema.safeParse(raw);
    if (!parseResult.success) {
      error('Invalid timeline JSON:');
      for (const issue of parseResult.error.issues) {
        console.error(chalk.red(`  • ${issue.path.join('.')}: ${issue.message}`));
      }
      process.exit(1);
    }

    const timeline = parseResult.data;
    const timelineDir = path.dirname(absPath);

    // Validate
    const validation = validateTimeline(timeline, timelineDir);
    if (validation.warnings.length > 0) {
      for (const w of validation.warnings) warn(w);
    }
    if (!validation.valid) {
      error('Timeline validation failed:');
      for (const e of validation.errors) {
        console.error(chalk.red(`  • ${e}`));
      }
      process.exit(1);
    }

    console.log(chalk.bold('\n🎬 vidai render\n'));

    try {
      await renderTimeline(timeline, timelineDir, opts.verbose);
    } catch (err) {
      error((err as Error).message);
      if (opts.verbose) {
        console.error((err as Error).stack);
      }
      process.exit(1);
    }
  });

// ── validate ──────────────────────────────────────────────────────────────────

program
  .command('validate <timeline>')
  .description('Validate a timeline JSON file without rendering')
  .action((timelinePath: string) => {
    const absPath = path.resolve(process.cwd(), timelinePath);
    if (!fs.existsSync(absPath)) {
      error(`Timeline file not found: ${timelinePath}`);
      process.exit(1);
    }

    let raw: unknown;
    try {
      raw = JSON.parse(fs.readFileSync(absPath, 'utf-8'));
    } catch (err) {
      error(`Failed to parse JSON: ${(err as Error).message}`);
      process.exit(1);
    }

    const parseResult = TimelineSchema.safeParse(raw);
    if (!parseResult.success) {
      error('Schema validation failed:');
      for (const issue of parseResult.error.issues) {
        console.error(chalk.red(`  • ${issue.path.join('.')}: ${issue.message}`));
      }
      process.exit(1);
    }

    const timeline = parseResult.data;
    const timelineDir = path.dirname(absPath);
    const result = validateTimeline(timeline, timelineDir);

    if (result.warnings.length > 0) {
      console.log(chalk.yellow('\nWarnings:'));
      for (const w of result.warnings) {
        console.log(chalk.yellow(`  ⚠ ${w}`));
      }
    }

    if (!result.valid) {
      console.log(chalk.red('\nErrors:'));
      for (const e of result.errors) {
        console.log(chalk.red(`  ✗ ${e}`));
      }
      process.exit(1);
    }

    success('Timeline is valid ✓');
    console.log(chalk.gray(`  Output: ${timeline.output}`));
    console.log(chalk.gray(`  Size:   ${timeline.size}`));
    console.log(chalk.gray(`  FPS:    ${timeline.fps}`));
    console.log(chalk.gray(`  Tracks: ${timeline.tracks.length}`));
  });

// ── probe ─────────────────────────────────────────────────────────────────────

program
  .command('probe <file>')
  .description('Show media file info (duration, resolution, codecs)')
  .action((filePath: string) => {
    checkFfmpegAvailable();

    const absPath = path.resolve(process.cwd(), filePath);
    if (!fs.existsSync(absPath)) {
      error(`File not found: ${filePath}`);
      process.exit(1);
    }

    try {
      const result = probeFile(absPath);
      console.log('\n' + formatProbeResult(absPath, result) + '\n');
    } catch (err) {
      error(`Failed to probe file: ${(err as Error).message}`);
      process.exit(1);
    }
  });

// ── init ──────────────────────────────────────────────────────────────────────

program
  .command('init')
  .description('Generate an example timeline.json in the current directory')
  .option('-o, --output <file>', 'Output file name', 'timeline.json')
  .action((opts: { output: string }) => {
    const outputPath = path.resolve(process.cwd(), opts.output);

    if (fs.existsSync(outputPath)) {
      warn(`${opts.output} already exists — not overwriting`);
      console.log(chalk.gray('  Use --output to specify a different filename'));
      process.exit(1);
    }

    const example = {
      output: 'output.mp4',
      size: '1080x1920',
      fps: 30,
      tracks: [
        {
          type: 'video',
          clips: [
            { src: 'photo1.jpg', duration: 3, effect: 'ken-burns', fit: 'blur-pad' },
            { transition: 'flash', duration: 0.1 },
            { src: 'clip1.mp4', trim: [0, 5], mute: true, fit: 'blur-pad' },
            { transition: 'crossfade', duration: 0.5 },
            { src: 'photo2.jpg', duration: 2.5, effect: 'zoom-in', fit: 'blur-pad' },
          ],
        },
        {
          type: 'audio',
          clips: [
            { src: 'music.mp3', volume: 0.7, fadeIn: 1, fadeOut: 2, loop: true },
          ],
        },
        {
          type: 'text',
          clips: [
            { text: 'Hello World', at: 0, duration: 3, style: 'title' },
            { text: '@username', at: 0, duration: -1, style: 'watermark' },
          ],
        },
      ],
    };

    fs.writeFileSync(outputPath, JSON.stringify(example, null, 2));
    success(`Created ${opts.output}`);
    console.log(chalk.gray('\nEdit the file to point to your media files, then run:'));
    console.log(chalk.cyan(`  vidai render ${opts.output}`));
  });

// ── version ───────────────────────────────────────────────────────────────────

program
  .command('version')
  .description('Show version')
  .action(() => {
    console.log(`vidai v${pkg.version}`);
  });

program.parse(process.argv);
