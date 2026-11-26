/* eslint-disable class-methods-use-this */

const InitializeDragRulerIntegration = () => {
  /**
   * Optional DragRuler Module Integration (for users still running the module alongside native TokenRuler)
   *
   * @public
   * @memberof hookEvents
   */
  Hooks.once("dragRuler.ready", (SpeedProvider) => {
    class cprSpeedProvider extends SpeedProvider {
      get colors() {
        return [
          { id: "walk", default: 0x00ff00, name: "cprDragRuler.speeds.walk" },
          { id: "run", default: 0xff8000, name: "cprDragRuler.speeds.run" },
        ];
      }

      getRanges(token) {
        if (!token.actor?.system?.derivedStats) return [];
        const walkSpeed =
          token.actor.system.derivedStats.walk.value +
          (token.actor.bonuses?.walk ?? 0);
        const runSpeed =
          token.actor.system.derivedStats.run.value +
          (token.actor.bonuses?.run ?? 0);
        return [
          { range: walkSpeed, color: "walk" },
          { range: runSpeed, color: "run" },
        ];
      }
    }

    dragRuler.registerSystem(game.system.id, cprSpeedProvider);
  });
};

export default InitializeDragRulerIntegration;