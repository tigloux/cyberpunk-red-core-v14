import SystemUtils from "../../utils/cpr-systemUtils.js";

const WarnOnMovingLockedContainer = () => {
  /**
   * The GM can set a flag that prevents players from moving containers.
   * Intercepts the V13/V14 token movement pipeline via `preMoveToken`.
   *
   * @public
   * @memberof hookEvents
   * @param {TokenDocument} tokenDocument - The TokenDocument being moved
   * @param {object} movement             - Movement data (origin, destination, waypoints)
   * @param {object} operation            - The database movement operation
   */
  Hooks.on("preMoveToken", (tokenDocument, movement, operation) => {
    if (tokenDocument.actor?.type === "container" && !game.user.isGM) {
      if (
        typeof tokenDocument.actor.getFlag(game.system.id, "players-move") ===
        "undefined"
      ) {
        SystemUtils.DisplayMessage(
          "warn",
          SystemUtils.Localize("CPR.messages.insufficientPermissions")
        );
        return false;
      }
    }
    return true;
  });
};

export default WarnOnMovingLockedContainer;