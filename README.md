# Pianola

Pick a style, play a melody on your MIDI keyboard, get a whole song.

1. Open https://kastenmaennchen.github.io/Pianola/ in Google Chrome (Safari cannot use MIDI keyboards). To use it offline, download the files and open `index.html` instead.
2. Press **Connect keyboard** and allow MIDI when Chrome asks.
3. Click the record cover of the music you want.
4. Press **Record melody** and play. It finishes by itself when you stop.

The **Colours** button at the top changes the colour theme.

Nothing you play leaves your computer.

| File | What it does |
| --- | --- |
| `styles.js` | The 23 styles, the instruments each can feature (`star`) and its regular band. Add or change styles here. |
| `composer.js` | Finds rhythm, key and chords in your melody and arranges the song. Writes MIDI files. |
| `sound.js` | The instruments, drums and mixing. |
| `covers.js`, `look.js` | The colour themes, album covers and the moving notes. |
| `app.js` | Keyboard input, recording, playback and the screen. |
