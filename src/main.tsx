import { render } from 'preact';
import { App } from './ui/App';
// Шрифты кладём в сборку, а не тянем с Google Fonts: не зависят от сети и заработают офлайн (PWA).
import '@fontsource/cormorant-sc/500.css';
import '@fontsource/cormorant-sc/700.css';
import '@fontsource/eb-garamond/400.css';
import '@fontsource/eb-garamond/400-italic.css';
import '@fontsource/eb-garamond/500.css';
import '@fontsource/eb-garamond/600.css';
import './ui/styles.css';

render(<App />, document.getElementById('app')!);
