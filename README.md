# Chordreps

A simple web app simplifying practicing chord progressions on the piano.

It builds to a static site, all state is stored in the client browser.

```sh
npm install
npm run dev      # Try it locally.
npm run build    # Check, test and build into dist/, ready for any static host.
npm run format   # Format the code with Prettier.
```

## Progressions

`src/progressions.json` holds common chord patterns from the McGill Billboard annotations
([CC0, copy on GitHub](https://github.com/boomerr1/The-McGill-Billboard-Project)), plus some textbook ones.
Each is stored once, in C. The app plays it in a random key that fits the chords you know.
To rebuild it, download that copy and run:

```sh
npm run progressions -- path/to/The-McGill-Billboard-Project
```

Source: Burgoyne, Wild and Fujinaga, "An Expert Ground Truth Set for Audio Chord Recognition and Music Analysis", ISMIR 2011.
