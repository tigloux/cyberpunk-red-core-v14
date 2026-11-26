import enablePauseAnimation from "../../../system/pause-animation.js";

const PauseAnimation = () => {
  /**
   * In Foundry V13/V14, GamePause is an ApplicationV2 and emits `renderGamePause`.
   */
  Hooks.on("renderGamePause", () => {
    enablePauseAnimation();
  });
};

export default PauseAnimation;