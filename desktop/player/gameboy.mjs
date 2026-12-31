/** Game Boy, Game Boy Color and Game Boy Advance games, played by mGBA. */
import start from './engine/mgba.wrapper.js';
const ROM = '/data/games/game', SAVE = '/data/saves/game.sav', SPOT = '/autosave/game_auto.ss';
export async function openGameBoy({ canvas, game, onSave, onCrash }) {
  const engine = await start({ canvas, print: () => {}, printErr: () => {} });
  await engine.FSInit();
  // Revive reads the keys itself, so a key can be let go when the menu opens.
  engine.toggleInput(false);
  engine.setCoreSettings({ rewindEnable: false, autoSaveStateEnable: false, restoreAutoSaveStateOnLoad: !!game.spot, allowOpposingDirections: false });
  const file = `${ROM}.${game.kind}`;
  engine.FS.writeFile(file, game.game);
  if (game.save) engine.FS.writeFile(SAVE, game.save);
  if (game.spot) engine.FS.writeFile(SPOT, game.spot);
  if (!engine.loadGame(file, SAVE)) throw Error('refused');
  engine.addCoreCallbacks({ saveDataUpdatedCallback: onSave, coreCrashedCallback: onCrash });
  return {
    size: game.kind === 'gba' ? { width: 240, height: 160 } : { width: 160, height: 144 },
    press: name => engine.buttonPress(name), release: name => engine.buttonUnpress(name),
    pause: () => engine.pauseGame(), resume: () => engine.resumeGame(),
    restart: () => { engine.setCoreSettings({ restoreAutoSaveStateOnLoad: false }); engine.quickReload(); },
    volume: value => engine.setVolume(value),
    /** The whole game at this moment, and the way back to it. */
    mark: () => engine.forceAutoSaveState() ? engine.getAutoSaveState()?.data : null,
    goTo: spot => { engine.FS.writeFile(engine.autoSaveStateName || SPOT, spot); return engine.loadAutoSaveState(); },
    keep: () => ({ spot: engine.forceAutoSaveState() ? engine.getAutoSaveState()?.data : null, save: engine.getSave() })
  };
}
