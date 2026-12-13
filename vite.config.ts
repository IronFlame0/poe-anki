import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { url,key } from './src/storage/endpoint.ts';
import { songWord } from './src/normalize.ts';
import songs from './src/songs.json' with { type: 'json' };

export default defineConfig({
  base: '/poe-anki/',
  plugins: [preact(), {
    name: 'song-index',
    generateBundle() {
      this.emitFile({type:'asset',fileName:'decks/music.json',source:JSON.stringify(songs)});
      this.emitFile({type:'asset',fileName:'decks/music-source.json',source:JSON.stringify({url,key})});
      const index = songs.map(({id, title, cards,thematic}) =>
        ({id: 'song:' + id, title:title+(thematic?' · тематическая лексика':''), total: new Set(cards.map(c => songWord(c.word))).size}));
      this.emitFile({type:'asset', fileName:'decks/songs.json', source:JSON.stringify(index)});
    },
  }],
});
