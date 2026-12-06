# SUN Plugin

An editing toolkit that lives inside Adobe Premiere Pro, built for short-form video (Reels, TikTok, Shorts): a bundled asset library, animated text you design in the panel, motion presets, platform safe-zone guides, one-click editing shortcuts and a link downloader.

## What is in the panel

| Tab | What it does |
|---|---|
| **Library** | About 600 bundled assets: sound effects, elements (arrows, scribbles, badges, bubbles, icons, frames, animated stickers), overlays (light leaks, bokeh, film grain, dust, particles, VHS), transitions, backgrounds and LUTs. Search, favorites, recents, and **My Assets** for your own files. |
| **Captions** | Transcribe speech, import an SRT, or type captions; fix words and timing, style them like titles, then add them as one rendered clip, as live Premiere text, as a native caption track or as an .srt. |
| **Text** | Design animated text with a live preview: font, size, color or gradient, border, shadow/glow, background box, position, scale, rotation, in/out animation by line, word or letter, overshoot, bounce or a custom bezier curve. **Add to timeline** renders a transparent clip at sequence resolution. |
| **Motion** | Animate the selected clips: slide, pop, zoom, spin, drop, fade, with overshoot (amplitude, frequency, decay) or a custom curve; shake, pulse, float, wiggle and punch-zoom effects; and "apply curve to my keyframes". |
| **Guides** | Instagram Reels, TikTok and YouTube Shorts overlays showing the app's interface and safe zone, feed crops, and custom composition guides. Apply, hide/show and remove from the panel. |
| **Tools** | Adjustment layer over the selected clips (or one per clip, whole sequence, in/out range, at playhead), nest and unnest, fill/fit/center/reset, duplicate above, cut all tracks at playhead, and a live editor for Motion Graphics templates. |
| **Download** | Paste a YouTube, Instagram, TikTok or direct link to save video, audio or an image. Choose the folder, and optionally import into the project or place on the timeline. |

Everything the plugin adds to the timeline goes into **empty space**: a track with nothing in that time range, creating a new track when needed. Existing clips and audio are never overwritten. Dragging an asset from the Library works too; Premiere then places it where you drop it.

## Install

1. Close Premiere Pro.
2. Run `SUNPluginSetup.exe`. It installs the extension and unpacks the asset pack to `Documents\Sun Plugin\Library`. Nothing else needs to be downloaded.
3. Open Premiere Pro and choose **Window > Extensions > SUN Plugin**.

The installer contains everything, so it can be shared as a single file. Windows only for now (the helper programs are Windows builds).

## Things to know

- **Text and captions come out two ways.** *Rendered clip* (ProRes 4444 with alpha) keeps every effect. To change one later, select it on the timeline: the Text or Captions tab offers **Edit this clip**; adjust, then **Update clip** changes the same clip in place. *Live text* places native Premiere text you edit afterwards in Premiere's **Properties** panel (text, font, size, fill, stroke, shadow), like a title made with the Type tool; it keeps the font, colours, outline, shadow, position and entrance, but not gradients, 3D, glow or per-word animation. Live text is built from Premiere's own Basic Title template, and needs the SUN fonts installed (Text tab).
- **Captions** can come from speech (transcribe the selected clip), an imported **.srt / .vtt** file, or lines you type. Every caption's text and start/end time can be edited, added or deleted before it goes on the timeline, and styled with the same font, look and animation controls as the Text tab.
- **My Styles**: hover a saved style and press the pencil to change it; Save then updates that style.
- **Adjustment layers**: Premiere has no scripting call to create one from nothing. The first time, make one with **File > New > Adjustment Layer**; SUN then saves a template and brings it into every later project by itself.
- **Guides** are ordinary clips on the top track. Hide or remove them before exporting.
- **Unnest** restores the inner clips with their position, scale, rotation, opacity and blend mode. Other effects stay inside the nested sequence.
- **LUTs** are applied through Lumetri Color on the selected clips. If Premiere refuses the script, the message tells you where to pick the file by hand.
- **Shortcuts** (Shift+A, Shift+N, Shift+U, Shift+C) work while the panel has keyboard focus.
- **Downloads**: only download media you own or are allowed to use. Private or login-only posts cannot be fetched.
- Safe zones follow the published creator guidelines for a 1080×1920 frame; apps move their interface between versions, so leave some margin.

## Where files live

```
Documents\Sun Plugin\
  Library\     bundled pack (replaced on update)
  My Assets\   your own imports
  Renders\     text clips rendered by the plugin (+ a .sun.json design file each)
  Guides\      generated guide images
  Downloads\   default download folder
  Templates\   saved adjustment-layer template
  state.json   favorites, recents, saved styles and curves, preferences
```

Uninstalling removes the extension only; this folder stays because your projects reference it.

## Development

```bash
npm install
```

```bash
npm run dev
```

Opens the panel in a browser at http://localhost:4317 with a stand-in host, so the interface, previews and text engine can be worked on without Premiere.

```bash
npm run pack
```

Generates the asset pack into `pack/` (needs ffmpeg and Chrome or Edge). All assets are made by code: sounds are synthesized, visuals are drawn on a canvas, so the pack is original and free to redistribute.

```bash
npm run install:local
```

Builds, installs the extension for the current user and unpacks the pack.

```bash
npm run installer
```

Builds `installer/Output/SUNPluginSetup.exe` (needs Inno Setup). Put `yt-dlp.exe` in `vendor/bin/` first; ffmpeg is copied from `vendor/bin/` or from PATH.

With Premiere running, `node tools/ppro-eval.js "sunHost.status()"` runs JavaScript inside the live panel and `node tools/dev-sync.js` reloads the ExtendScript.

`npm run mogrts` builds optional After Effects title templates (needs After Effects; not yet run or verified).

### Layout

```
cep/                 panel shell, manifest, host-bridge.js (Node side), jsx/premiere.jsx (ExtendScript)
src/ui/src/          React UI: tabs/, components/, engine/ (easing, text, motion, guides)
tools/               pack generator, build, installer and live-test helpers
installer/           Inno Setup script
src/core, src/dev-ingestor   earlier library engine; only its sound and LUT generators are still used, by the pack generator
```
