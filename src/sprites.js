// Soft effect sprites: impact, smoke, splash, ember, all in one draw. view.tier.sprites of them at full quality, times step.sprites.
// Empty for now, but already connected: view.js makes one and calls it, so the session that fills it in never touches view.js.
//   react(e)       every event of the night, right after view.js has reacted    frame(dt, sim)  once a frame, before anything is drawn. sim is null outside a night
//   quality(step)  a step from tiers.js: change counts and uniforms only        newNight()      a clean street
//   restore()      the graphics chip is back: redraw what only it held          bytes()         what this takes on the graphics chip
// Add meshes to view.scene in the constructor, so that their shaders are built while the game loads.
export class Sprites {
  constructor(view) { this.view = view; }
  react(e) {}
  frame(dt, sim) {}
  quality(step) {}
  newNight() {}
  restore() {}
  bytes() { return 0; }
}
