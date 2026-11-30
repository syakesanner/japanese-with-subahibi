# japanese-with-subahibi
Learn Japanese characters with **Ayana Otonashi** and **Miu Iwata**, a small
visual-novel style quiz game built with plain HTML, CSS and JavaScript.

## Play

No build step needed. Either open `index.html` directly in a browser, or serve
the folder (recommended, so the sprite/background paths resolve cleanly):

```
python3 -m http.server 8000
```

then open `http://localhost:8000`.

## Features

- **Endless sessions**: the quiz never runs out. Each next question is drawn
  live from the pool, so you can play as long as you like.
- **Pause any time**: the `Menu` button in the HUD pauses the session and shows
  a summary. From there you can keep going or end the session and choose another
  teacher. The `Settings` button also freezes the game while it is open.
- **Two teachers**: Otonashi Ayana and Miu Iwata, each with emotion sprites that
  react to how you are doing.
- **Background picker**: if a teacher has more than one background (Ayana does),
  clicking the teacher shows buttons to choose a background before starting.
  Backgrounds are named by the set (`primary`, `secondary`) with the time of day
  last (for example `primary day`, `secondary sunset`).
- **Four question types**, toggled in Settings:
  - Hiragana (full set: base, voiced, semi-voiced, and yoon combinations)
  - Katakana (full set)
  - Kanji (JLPT N5 to N1)
  - Words (JLPT N5 to N1, over 7,000 words)
- **Word levels**: when Word questions are on, choose which JLPT levels (N5 to
  N1) may appear.
- **Spaced repetition**: questions you get right become less likely to come up
  again; questions you get wrong become more likely, but never before at least
  5 other questions have passed.
- **Teaching dialogue**: after each answer the teacher explains the character or
  word you just saw. Toggle it off in Settings for a faster, plain quiz.
- **Settings** are saved in your browser.

## Controls

- Click or tap to advance dialogue (or skip the typewriter).
- `Space` / `Enter` also advance.
- `Escape` closes the settings panel.
- The `Menu` button (top right HUD) pauses the session.

## Files

```
index.html              markup, screens and the settings panel
css/style.css           cartoony light blue UI, sprites, backgrounds, animations
js/game.js              game state, settings, typewriter, quiz, scoring, spaced repetition
js/data/teachers.js     teachers, sprite maps and backgrounds
js/data/emotions.js     emotion ladders used to pick sprites
js/data/hiragana.js     full hiragana set
js/data/katakana.js     full katakana set
js/data/kanji.js        JLPT N5-N1 kanji
js/data/words.js        JLPT N5-N1 vocabulary (7,000+ words)
main.jpg                main menu background
Otonashi Ayana/         Ayana sprites and backgrounds
Iwata Miu/              Miu sprites and backgrounds
```

## Customizing

- Add or edit kana in `js/data/hiragana.js` / `js/data/katakana.js`
  (fields: `char`, `romaji`, `teach`).
- Add or edit kanji in `js/data/kanji.js` (fields: `char`, `reading`,
  `meaning`, `level`).
- Add or edit words in `js/data/words.js` (fields: `word`, `reading`, `romaji`,
  `meaning`, `level`).
- Add a background for a teacher: add `{ file, label }` entries to that teacher's
  `backgrounds` array in `js/data/teachers.js`.

## Credits

Kanji and vocabulary data is adapted from the
[OpenJLPT](https://github.com/evanclan/OpenJLPT) dataset (CC BY-SA 4.0).
