# 🎬 vidai — Video Editor for AI Agents

**Declarative video editing from the terminal. Write JSON, get video.**

AI agents shouldn't write raw ffmpeg commands. `vidai` gives them a clean, declarative interface: describe your video as a JSON timeline, and vidai figures out all the ffmpeg filter graphs, concat pipelines, and audio mixing.

```bash
npx vidai render timeline.json
# ✓ Done! output.mp4 (2.4 MB, 15s)
```

---

## Why?

FFmpeg is incredibly powerful but notoriously hard to script. Getting blur-pad + ken-burns + crossfade + audio mixing + text overlays all wired together correctly is dozens of filter_complex expressions that break in subtle ways.

`vidai` abstracts all of that. An AI agent (or human) just writes a JSON timeline — no ffmpeg knowledge required.

---

## Installation

```bash
npm install -g vidai
```

Or use without installing:

```bash
npx vidai render timeline.json
```

**Requires:** `ffmpeg` installed on your system.
- macOS: `brew install ffmpeg`
- Linux: `sudo apt install ffmpeg`

---

## Commands

| Command | Description |
|---------|-------------|
| `vidai render <timeline.json>` | Render video from timeline |
| `vidai validate <timeline.json>` | Validate timeline without rendering |
| `vidai probe <file>` | Show media info (duration, resolution, codecs) |
| `vidai init` | Generate an example `timeline.json` |
| `vidai version` | Show version |

---

## Timeline Format

```json
{
  "output": "output.mp4",
  "size": "1080x1920",
  "fps": 30,
  "tracks": [
    {
      "type": "video",
      "clips": [
        { "src": "photo1.jpg", "duration": 3, "effect": "ken-burns", "fit": "blur-pad" },
        { "transition": "flash", "duration": 0.1 },
        { "src": "clip1.mp4", "trim": [0, 5], "mute": true, "fit": "blur-pad" },
        { "transition": "crossfade", "duration": 0.5 },
        { "src": "photo2.jpg", "duration": 2.5, "effect": "zoom-in", "fit": "blur-pad" }
      ]
    },
    {
      "type": "audio",
      "clips": [
        { "src": "music.mp3", "volume": 0.7, "fadeIn": 1, "fadeOut": 2, "loop": true }
      ]
    },
    {
      "type": "text",
      "clips": [
        { "text": "Hello World", "at": 0, "duration": 3, "style": "title" },
        { "text": "@username", "at": 0, "duration": -1, "style": "watermark" }
      ]
    }
  ]
}
```

---

## Video Clips

| Field | Type | Description |
|-------|------|-------------|
| `src` | string | Path to video or image file |
| `trim` | [number, number] | Trim to `[start, end]` seconds |
| `duration` | number | For images: how long to display (seconds) |
| `effect` | string | Built-in animation effect |
| `speed` | number | Playback speed multiplier (0.5 = half speed) |
| `mute` | boolean | Mute original audio |
| `fit` | string | How to handle aspect ratio mismatch |

### Effects

| Effect | Description |
|--------|-------------|
| `ken-burns` | Slow zoom-in from center (classic documentary look) |
| `zoom-in` | More aggressive zoom-in |
| `zoom-out` | Start zoomed, zoom out |
| `pan-left` | Pan left across image |
| `pan-right` | Pan right across image |
| `none` | No animation |

### Fit Modes

| Fit | Description |
|-----|-------------|
| `cover` | Scale to fill, crop excess |
| `contain` | Scale to fit, black bars |
| `blur-pad` | Blurred background fill + sharp foreground (best for mixed aspect ratios) |

### Transitions

Place between video clips:

```json
{ "transition": "flash", "duration": 0.1 }
```

| Transition | Description |
|------------|-------------|
| `flash` | White flash |
| `fade-black` | Fade to black |
| `crossfade` | Crossfade between clips |
| `cut` | Hard cut (default) |

---

## Audio Clips

| Field | Type | Description |
|-------|------|-------------|
| `src` | string | Path to audio file |
| `trim` | [number, number] | Trim audio |
| `volume` | number | Volume 0–1 |
| `fadeIn` | number | Fade in duration (seconds) |
| `fadeOut` | number | Fade out duration (seconds) |
| `loop` | boolean | Loop audio to fill video duration |

---

## Text Overlays

> Requires ffmpeg built with `libfreetype` for drawtext support.

| Field | Type | Description |
|-------|------|-------------|
| `text` | string | Text content |
| `at` | number | Start time in seconds |
| `duration` | number | Display duration (-1 = full video) |
| `style` | string | Preset style |
| `position` | string | Position on screen |
| `fontSize` | number | Font size |
| `fontColor` | string | Hex color e.g. `#FFFFFF` |
| `background` | string | Background color with alpha e.g. `#00000080` |

### Text Styles

| Style | Description |
|-------|-------------|
| `title` | Large centered white text |
| `subtitle` | Medium text at bottom with semi-transparent bg |
| `caption` | Small text at bottom with darker bg |
| `watermark` | Small semi-transparent text at bottom-right |

### Text Positions

`center`, `top`, `bottom`, `top-left`, `top-right`, `bottom-left`, `bottom-right`

---

## Quick Start

```bash
# 1. Generate example timeline
vidai init

# 2. Edit timeline.json to point to your files

# 3. Validate before rendering
vidai validate timeline.json

# 4. Probe your media files
vidai probe myvideo.mp4

# 5. Render!
vidai render timeline.json
```

---

## For AI Agents

When prompting an AI agent to create a video:

```
Create a timeline.json for vidai that:
- Shows photo1.jpg for 3s with ken-burns effect
- Flash transition
- Then clip1.mp4 trimmed to 5s, muted
- Background music.mp3 at 70% volume, looped, fade out 2s
- Text "Hello World" as title for first 3s
- Size: 1080x1920 (vertical/Reels format)
```

The agent writes the JSON. You run `vidai render timeline.json`. Done.

---

## Architecture

```
src/
├── cli.ts          # Commander CLI entry
├── types.ts        # TypeScript types + Zod schemas
├── validator.ts    # Timeline validation
├── probe.ts        # ffprobe wrapper
├── renderer.ts     # Core render engine
├── effects.ts      # Ken-burns, zoom, blur-pad filters
├── transitions.ts  # Flash, crossfade, fade generators
├── text.ts         # drawtext filter builder
├── presets.ts      # Text style presets
└── utils.ts        # Helpers
```

The renderer:
1. Probes all source files
2. Validates the timeline
3. Renders each clip to temp files at target resolution
4. Applies transitions (flash/fade as clip segments, crossfade via xfade filter)
5. Concatenates via ffmpeg concat demuxer
6. Mixes audio with volume/fade controls
7. Overlays text via drawtext filter
8. Final H.264 encode

---

## License

MIT
