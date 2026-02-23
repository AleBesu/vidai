import { TextClip } from './types.js';

type Position = NonNullable<TextClip['position']>;

interface TextPreset {
  fontSize: number;
  fontColor: string;
  position: Position;
  fontFamily: string;
  background?: string;
}

export const TEXT_PRESETS: Record<string, TextPreset> = {
  title: {
    fontSize: 64,
    fontColor: '#FFFFFF',
    position: 'center',
    fontFamily: 'Helvetica',
  },
  subtitle: {
    fontSize: 36,
    fontColor: '#FFFFFF',
    position: 'bottom',
    fontFamily: 'Helvetica',
    background: '#00000080',
  },
  caption: {
    fontSize: 28,
    fontColor: '#FFFFFF',
    position: 'bottom',
    fontFamily: 'Helvetica',
    background: '#000000B0',
  },
  watermark: {
    fontSize: 20,
    fontColor: '#FFFFFF80',
    position: 'bottom-right',
    fontFamily: 'Helvetica',
  },
};

export function resolveTextClip(clip: TextClip): Required<Omit<TextClip, 'background' | 'fadeIn' | 'fadeOut'>> & Pick<TextClip, 'background' | 'fadeIn' | 'fadeOut'> {
  const preset = clip.style ? TEXT_PRESETS[clip.style] : TEXT_PRESETS['caption'];

  return {
    text: clip.text,
    at: clip.at,
    duration: clip.duration,
    style: clip.style ?? 'caption',
    position: clip.position ?? preset.position,
    fontSize: clip.fontSize ?? preset.fontSize,
    fontColor: clip.fontColor ?? preset.fontColor,
    fontFamily: clip.fontFamily ?? preset.fontFamily,
    background: clip.background ?? preset.background,
    fadeIn: clip.fadeIn,
    fadeOut: clip.fadeOut,
  };
}
