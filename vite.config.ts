import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import songs from './src/songs.json' with { type: 'json' };

export default defineConfig({
  base: '/poe-anki/',
  plugins: [preact(), {
    name: 'song-index',
    generateBundle() {
      const index = songs.map(({id, title, cards}: {id:string; title:string; cards:unknown[]}) =>
        ({id: 'song:' + id, title, total: cards.length}));
      this.emitFile({type:'asset', fileName:'decks/songs.json', source:JSON.stringify(index)});
    },
  }],
});
