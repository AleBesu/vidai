import { z } from 'zod';

// ─── Zod Schemas ──────────────────────────────────────────────────────────────

export const VideoClipSchema = z.object({
  src: z.string(),
  trim: z.tuple([z.number(), z.number()]).optional(),
  duration: z.number().optional(),
  effect: z.enum(['ken-burns', 'zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'none']).optional(),
  speed: z.number().positive().optional(),
  mute: z.boolean().optional(),
  fit: z.enum(['cover', 'contain', 'blur-pad']).optional(),
});

export const TransitionSchema = z.object({
  transition: z.enum(['flash', 'crossfade', 'fade-black', 'cut']),
  duration: z.number().min(0).optional().default(0),
});

export const AudioClipSchema = z.object({
  src: z.string(),
  trim: z.tuple([z.number(), z.number()]).optional(),
  volume: z.number().min(0).max(1).optional(),
  fadeIn: z.number().optional(),
  fadeOut: z.number().optional(),
  loop: z.boolean().optional(),
});

export const TextClipSchema = z.object({
  text: z.string(),
  at: z.number(),
  duration: z.number(), // -1 means full video duration
  style: z.enum(['title', 'subtitle', 'caption', 'watermark']).optional(),
  position: z.enum([
    'center', 'top', 'bottom',
    'top-left', 'top-right',
    'bottom-left', 'bottom-right',
  ]).optional(),
  fontSize: z.number().optional(),
  fontColor: z.string().optional(),
  fontFamily: z.string().optional(),
  background: z.string().optional(),
  fadeIn: z.number().optional(),
  fadeOut: z.number().optional(),
});

export const VideoTrackSchema = z.object({
  type: z.literal('video'),
  clips: z.array(z.union([VideoClipSchema, TransitionSchema])),
});

export const AudioTrackSchema = z.object({
  type: z.literal('audio'),
  clips: z.array(AudioClipSchema),
});

export const TextTrackSchema = z.object({
  type: z.literal('text'),
  clips: z.array(TextClipSchema),
});

export const TrackSchema = z.union([VideoTrackSchema, AudioTrackSchema, TextTrackSchema]);

export const TimelineSchema = z.object({
  output: z.string(),
  size: z.string().regex(/^\d+x\d+$/, 'size must be in format WxH e.g. 1080x1920'),
  fps: z.number().positive().optional().default(30),
  tracks: z.array(TrackSchema),
});

// ─── TypeScript Types ──────────────────────────────────────────────────────────

export type VideoClip = z.infer<typeof VideoClipSchema>;
export type Transition = z.infer<typeof TransitionSchema>;
export type AudioClip = z.infer<typeof AudioClipSchema>;
export type TextClip = z.infer<typeof TextClipSchema>;
export type VideoTrack = z.infer<typeof VideoTrackSchema>;
export type AudioTrack = z.infer<typeof AudioTrackSchema>;
export type TextTrack = z.infer<typeof TextTrackSchema>;
export type Track = z.infer<typeof TrackSchema>;
export type Timeline = z.infer<typeof TimelineSchema>;

export function isVideoClip(item: VideoClip | Transition): item is VideoClip {
  return 'src' in item;
}

export function isTransition(item: VideoClip | Transition): item is Transition {
  return 'transition' in item;
}

export interface ProbeResult {
  duration: number;
  width: number;
  height: number;
  codec: string;
  audioCodec?: string;
  fps?: number;
  isImage: boolean;
}

export interface RenderOptions {
  timelinePath: string;
  verbose?: boolean;
}
