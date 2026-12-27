# Chord reps

Piano practice progressions, one at a time, using only the chords and rhythms you know.
A static site: everything you save stays in your browser.

    npm install
    npm run dev      # try it locally
    npm run build    # check, test and build into dist/, ready for any static host
    npm run format   # format the code with Prettier

## Progressions

`src/progressions.json` holds common chord patterns from the McGill Billboard annotations
([CC0, copy on GitHub](https://github.com/boomerr1/The-McGill-Billboard-Project)), plus some textbook ones.
Each is stored once, in C. The app plays it in a random key that fits the chords you know.
To rebuild it from the [original file](https://www.dropbox.com/s/2lvny9ves8kns4o/billboard-2.0-salami_chords.tar.gz?dl=1):

    npm run progressions -- billboard-2.0-salami_chords.tar.gz

Source: Burgoyne, Wild and Fujinaga, "An Expert Ground Truth Set for Audio Chord Recognition and Music Analysis", ISMIR 2011.
