import * as THREE from 'three';
import { Events } from './events.js';

/**
 * Runs start-up work and reports its progress through a THREE.LoadingManager.
 *
 * Procedural work is registered with the manager in the same way as files. Any three.js
 * loader created with `loader.manager` therefore counts towards the same progress bar.
 */
export class AssetLoader {
  constructor(bus) {
    this.bus = bus;
    this.failedItems = [];
    this.manager = new THREE.LoadingManager();

    this.manager.onProgress = (item, loaded, total) => {
      this.bus.emit(Events.LOADING_PROGRESS, { loaded, total, progress: loaded / total });
    };
    this.manager.onError = (item) => {
      this.failedItems.push(item);
    };
  }

  /** Runs tasks of the form { label, run } in order. Rejects if a task or a file fails. */
  async run(tasks) {
    // Register everything first so the manager knows the full total from the start.
    for (const task of tasks) this.manager.itemStart(task.label);

    for (const task of tasks) {
      this.bus.emit(Events.LOADING_TASK, { label: task.label });
      await nextTask();
      await task.run();
      this.manager.itemEnd(task.label);
    }

    if (this.failedItems.length > 0) {
      throw new Error(`Could not load: ${this.failedItems.join(', ')}`);
    }
  }
}

/** Gives the browser a chance to repaint the progress bar between blocking tasks. */
function nextTask() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
