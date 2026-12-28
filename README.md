# Chordreps

A static web site for practicing chord progressions on the piano.

**Disclaimer:** This project was vibe coded.

```sh
npm install
npm run dev      # Try it locally.
npm run build    # Check, test and build into dist/, ready for any static host.
npm run format   # Format the code with Prettier.
```

## Offline use

After the first visit, a service worker (`src/sw.js`) keeps the whole app on the device, so it opens without a connection.
A new version is downloaded in the background and shows up the next time the page is loaded.
If the page is open, an Update button appears that loads it. The app looks for a new version when it opens and whenever you come back to it.
This needs HTTPS or localhost, and is off in `npm run dev`. Use `npm run build` and `npm run preview` to try it.

## Progressions

`src/progressions.json` holds common chord patterns from the McGill Billboard annotations
([CC0, copy on GitHub](https://github.com/boomerr1/The-McGill-Billboard-Project)), plus some textbook ones.
Each is stored once, in C. The app plays it in a random key that fits the chords you know, with the rhythm you choose.
To rebuild it, download that copy and run:

```sh
npm run progressions -- path/to/The-McGill-Billboard-Project
```

Source: Burgoyne, Wild and Fujinaga, "An Expert Ground Truth Set for Audio Chord Recognition and Music Analysis", ISMIR 2011.
