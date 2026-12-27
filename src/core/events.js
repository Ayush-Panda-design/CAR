/** Names of all events sent over the EventBus. */
export const Events = Object.freeze({
  /** { label } A loading task has started. */
  LOADING_TASK: 'loading:task',
  /** { loaded, total, progress } Progress is 0 to 1. */
  LOADING_PROGRESS: 'loading:progress',
  /** No payload. Everything is loaded and the game loop is running. */
  GAME_READY: 'game:ready',
  /** { width, height, pixelRatio } Sizes are in CSS pixels. */
  RENDERER_RESIZED: 'renderer:resized',
  /** { name, preset } The graphics preset changed. */
  QUALITY_CHANGED: 'quality:changed',
});
