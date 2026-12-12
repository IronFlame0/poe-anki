import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { songWord } from './src/normalize.ts';
import songs from './src/songs.json' with { type: 'json' };

export default defineConfig({
  base: '/poe-anki/',
  plugins: [preact(), {
    name: 'song-index',
    generateBundle() {
      const index = songs.map(({id, title, cards}: {id:string; title:string; cards:{word:string}[]}) =>
        ({id: 'song:' + id, title, total: new Set(cards.map(c => songWord(c.word))).size}));
      this.emitFile({type:'asset', fileName:'decks/songs.json', source:JSON.stringify(index)});
    },
  }],
});
