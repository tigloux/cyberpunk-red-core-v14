/* eslint-disable no-await-in-loop */
import CombatUtils from "../utils/cpr-combatUtils.js";
import CPRChat from "../chat/cpr-chat.js";
import DiceHandler from "../extern/cpr-dice-handler.js";
import SystemUtils from "../utils/cpr-systemUtils.js";

/**
 * Custom Combat class for Cyberpunk RED initiative behaviors.
 * @extends {foundry.documents.Combat}
 */
export default class CPRCombat extends foundry.documents.Combat {
  static _getInitiativeFormula(combatant) {
    if (
      combatant.actor?.type === "blackIce" ||
      combatant.actor?.type === "demon"
    ) {
      const bestInit = CombatUtils.GetBestInit();
      if (!bestInit) return "30";
      if (bestInit !== combatant.initiative) {
        return String(bestInit + 1);
      }
      return String(combatant.initiative);
    }
    return "1d10";
  }

  /** @override */
  // eslint-disable-next-line no-unused-vars
  async rollInitiative(
    ids,
    { formula = null, updateTurn = true, messageOptions = {} } = {}
  ) {
    const combatantIds = typeof ids === "string" ? [ids] : ids;
    const currentId = this.combatant ? this.combatant.id : null;

    let update;
    for (const id of combatantIds) {
      const combatant = this.combatants.get(id);
      if (!combatant?.isOwner) return;
      const actor = combatant.actor ?? combatant.token?.actor;
      let cprRoll;

      if (actor?.constructor.name === "CPRContainerActor") {
        const warningMessage = `${SystemUtils.Localize(
          "CPR.messages.invalidCombatantType"
        )}: ${actor.name} (${actor.type})`;
        SystemUtils.DisplayMessage("warn", warningMessage);
        // eslint-disable-next-line no-continue
        continue;
      } else {
        cprRoll = await combatant.getInitiativeRoll(
          CPRCombat._getInitiativeFormula(combatant)
        );

        update = { _id: id, initiative: cprRoll.resultTotal };
        cprRoll.entityData = {
          actor: combatant.actor?.id,
          token: combatant.token?.id,
        };
      }

      const rollCriticals = game.settings.get(
        game.system.id,
        "criticalInitiative"
      );

      const roll = DiceHandler.handle3dDice(cprRoll._roll);
      let critRoll;
      if (rollCriticals && cprRoll.wasCritical()) {
        critRoll = DiceHandler.handle3dDice(cprRoll._critRoll);
      }
      await Promise.all([roll, critRoll]);

      CPRChat.RenderRollCard(cprRoll);

      await this.updateEmbeddedDocuments("Combatant", [update]);
    }

    if (updateTurn && currentId) {
      await this.update({
        turn: this.turns.findIndex((t) => t.id === currentId),
      });
    }
  }
}