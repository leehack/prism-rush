import './styles.css';
import { PrismRushGame } from './game.js';

const ui = {
  scoreValue: document.querySelector('#score-value'),
  comboValue: document.querySelector('#combo-value'),
  speedValue: document.querySelector('#speed-value'),
  bestValue: document.querySelector('#best-value'),
  comboBadge: document.querySelector('#combo-badge'),
  startScreen: document.querySelector('#start-screen'),
  gameOver: document.querySelector('#game-over'),
  gameOverCopy: document.querySelector('#game-over-copy'),
  startButton: document.querySelector('#start-button'),
  restartButton: document.querySelector('#restart-button'),
};

const canvas = document.querySelector('#game-canvas');

new PrismRushGame({ canvas, ui });
