import LOGGER from "../utils/cpr-logger.js";

export default function enablePauseAnimation() {
  const setting = game.settings.get("core", "photosensitiveMode")
    ? false
    : game.settings.get(game.system.id, "enablePauseAnimation");

  if (setting) {
    LOGGER.log("Enabling pause animation");
    const figcaption = document.querySelector("#pause figcaption");
    if (figcaption) {
      figcaption.className = "pause-glitch";
      figcaption.dataset.text = game.i18n.localize("GAME.Paused");
    }
    const img = document.querySelector("#pause img");
    if (img) {
      img.className = "fa-spin pause-image";
    }
  }
}