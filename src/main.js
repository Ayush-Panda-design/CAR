import { Game } from './core/Game.js';

const game = new Game({
  container: document.querySelector('#app'),
  loadingRoot: document.querySelector('#loading'),
});

// Lets you inspect the running game from the browser console during development.
if (import.meta.env.DEV) window.game = game;

game.start();
