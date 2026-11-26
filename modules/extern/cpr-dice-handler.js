/**
 * We use custom chat cards for dice rolls, so we have to override the dice card behaviours
 * provided by 3rd party dice rollers. We currently support Dice So Nice! and DDDice.
 *
 * See https://gitlab.com/riccisi/foundryvtt-dice-so-nice/-/wikis/API/Roll
 */
export default class DiceHandler {
  static async handle3dDice(roll, rollModeOverride) {
    if (
      (game.modules.get("dice-so-nice") &&
        game.modules.get("dice-so-nice").active) ||
      (game.modules.get("dddice") && game.modules.get("dddice").active)
    ) {
      await DiceHandler._passRoll(roll, rollModeOverride);
    }
  }

  /**
   * Massage the roll object with properties like the 3d dice rollers expect
   *
   * @param {Roll} roll - a Foundry Roll object
   * @param {string} [rollModeOverride] - optional messageMode override
   */
  static async _passRoll(roll, rollModeOverride) {
    let whisper = null;
    let blind = false;
    const rawMode =
      rollModeOverride || game.settings.get("core", "messageMode");
    const legacyMap = {
      publicroll: "public",
      roll: "public",
      gmroll: "gm",
      blindroll: "blind",
      selfroll: "self",
    };
    const messageMode = legacyMap[rawMode] ?? rawMode ?? "public";

    switch (messageMode) {
      case "blind": {
        // GM only
        blind = true;
        break;
      }
      case "gm": {
        // GM + rolling player
        whisper = game.users.filter((user) => user.isGM).map((gm) => gm.id);
        break;
      }
      case "self": {
        whisper = [game.user.id];
        break;
      }
      case "public":
      case "ic": {
        // everybody
        whisper = game.users.filter((user) => user.active).map((u) => u.id);
        break;
      }
      default:
        break;
    }
    await game.dice3d.showForRoll(roll, game.user, true, whisper, blind);
  }
}