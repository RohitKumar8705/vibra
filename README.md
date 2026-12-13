  # Vibra 🎵

**Vibra** is a private, offline-friendly music and video player that runs entirely in your browser. Pick a folder or add files from your device and play them with a 10-band equalizer, sound effects, a live visualizer and a floating video window. Nothing is uploaded to a server — your files never leave your computer.

## ✨ Features

- **Local library** — choose a whole music folder or individual files (MP3, WAV, OGG, FLAC, M4A, AAC, OPUS, MP4). Drag and drop works anywhere on the page.
- **Saved between visits** — your library, favorites, settings and playback position are kept on your device. After a reload, Vibra restores the same track at the same spot (press ▶ to continue).
- **Search and filters** — search by name, filter by Songs, Videos or Favorites, and remove tracks you no longer want.
- **Playback controls** — play/pause, next, previous, shuffle, repeat (off / all / one), seek bar, volume, playback speed (0.5× – 2×) and a sleep timer.
- **Sound lab**
  - 10 presets: Flat, Bass boost, Vocal, Treble, Rock, Electronic, Cinema, Pop, Jazz, Acoustic
  - 10-band equalizer with a custom mode
  - Deep bass, room reverb, stereo width and a loudness leveler
  - Output limiter to prevent distortion, plus a one-click reset
- **Visualizer** — 8 styles: Bars, Mirror, Wave, Area, Orb, Rings, Dots and Ribbon. The disc, cover and background pulse with the music.
- **11 color themes** — Sunset, Ocean, Forest, Candy, Night, Aurora, Neon, Sakura, Lava, Mint and Gold.
- **Floating video window** — MP4 files play in a movable, resizable window with the browser's native controls. Switch to **Listen only** to keep the sound and hide the picture.
- **Button sound effects** — optional short tones when you tap buttons and start tracks.
- **Media keys and lock screen** — works with the Media Session API (headset buttons, notifications, lock screen controls).
- **Keyboard shortcuts**

| Key | Action |
| --- | --- |
| `Space` | Play / pause |
| `N` / `P` | Next / previous |
| `S` | Shuffle |
| `L` | Favorite current track |
| `V` | Show / hide video window |
| `M` | Mute / unmute |

## 🚀 Getting started

No build step, no dependencies, no server required.

1. Clone or download this repository.
2. Open `index.html` in a modern browser (Chrome, Edge, Firefox, Safari).
3. Click **📁 Folder** or **＋ Files** and pick your music.

> **Tip:** Some browsers only allow folder selection through the file picker, so use the buttons rather than dragging a folder in. Serving the folder with any static server also works:
>
> ```bash
> npx serve .        # or: python3 -m http.server 8000
> ```

## 📁 Project structure

```
vibra/
├── index.html   # Layout: tabs, player bar, floating video window
├── style.css    # Themes, responsive layout, animations
├── script.js    # Playback, Web Audio engine, visualizers, storage
└── README.md
```

## 🧠 How it works

- **Playback** uses the native `<audio>` and `<video>` elements. Files are read locally through `URL.createObjectURL`, so nothing is uploaded.
- **Sound processing** uses the Web Audio API: a 10-band biquad equalizer, a low shelf for bass, a convolution reverb, a mid/side-style stereo widener, a dynamics compressor for leveling, and a limiter on the output.
- **Visualizers** read frequency and waveform data from an `AnalyserNode` and draw on a `<canvas>`.
- **Storage**
  - `localStorage` keeps settings, playback position, favorites and window layout.
  - `IndexedDB` keeps the audio and video files themselves, since `localStorage` can't hold large binary data.

## ⚠️ Limitations

- Audio can't keep playing through a page reload — browsers stop it. Vibra resumes the same track and position instead.
- Song titles come from file names; ID3 tags and cover art are not read yet.
- Files are stored per browser and per device. Clearing site data removes the library.
- Some formats (for example certain FLAC or M4A files) depend on what your browser supports.
- Playback through the Web Audio effects needs a user click or tap before the sound engine starts (browser autoplay rules).

## 🛣️ Roadmap

- [ ] Read ID3 tags and show album cover art
- [ ] Remember the chosen folder after reload (File System Access API)
- [ ] Draggable video window snapping to corners
- [ ] Synced lyrics from `.lrc` files
- [ ] Playlists and "add to queue"
- [ ] Installable PWA with offline support
- [ ] Listening statistics

## 🤝 Contributing

Contributions are welcome. Please open an issue to discuss larger changes first, then submit a pull request with a clear description.

## 📄 License

Choose a license for your project (for example MIT) and add it as a `LICENSE` file.

## 🙏 Acknowledgements

Built with plain HTML, CSS and JavaScript. Fonts and icons are system defaults and Unicode symbols, so the app has no external dependencies.
