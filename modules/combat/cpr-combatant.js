import SystemUtils from "../utils/cpr-systemUtils.js";
import * as CPRRolls from "../rolls/cpr-rolls.js";
import CPRMod from "../rolls/cpr-modifiers.js";

/**
 * Custom Combatant class for Cyberpunk RED initiative behaviors.
 * @extends {foundry.documents.Combatant}
 */
export default class CPRCombatant extends foundry.documents.Combatant {
  /**
   * Create an initiative roll for this combatant
   *
   * @param {String} formula - Roll formula to use for initiative
   * @returns {Promise<CPRInitiative>}
   */
  async getInitiativeRoll(formula) {
    let cprInitiative;
    const actor = this.actor ?? this.token?.actor;
    let statName = "";
    let statValue = 0;
    switch (actor?.type) {
      case "character":
      case "mook": {
        statName = SystemUtils.Localize("CPR.global.stats.ref");
        statValue = actor.getStat("ref");
        cprInitiative = new CPRRolls.CPRInitiative(
          actor.name,
          formula,
          statName,
          statValue
        );
        break;
      }
      case "demon": {
        statName = SystemUtils.Localize(
          "CPR.global.role.netrunner.ability.interface"
        );
        statValue = actor.getStat("interface");
        cprInitiative = new CPRRolls.CPRInitiative(
          actor.name,
          formula,
          statName,
          statValue
        );
        break;
      }
      case "blackIce": {
        statName = SystemUtils.Localize("CPR.global.generic.speed");
        statValue = actor.getStat("spd");
        cprInitiative = new CPRRolls.CPRInitiative(
          actor.name,
          formula,
          statName,
          statValue
        );
        break;
      }
      default:
        cprInitiative = new CPRRolls.CPRInitiative(
          actor?.name ?? this.name,
          formula,
          statName,
          statValue
        );
        break;
    }

    if (actor && actor.type !== "demon" && actor.type !== "blackIce") {
      const effects = Array.from(actor.allApplicableEffects());
      const allMods = CPRMod.getAllModifiers(effects);
      const filteredMods = allMods.filter(
        (m) => !m.isSituational || (m.isSituational && m.onByDefault)
      );

      const initiativeMods = CPRMod.getRelevantMods(filteredMods, "initiative");
      cprInitiative.addMod(initiativeMods);

      let roleMods = [];
      actor.itemTypes.role.forEach((r) => {
        roleMods = roleMods.concat(r.getRoleMods("initiative", true));
      });
      roleMods = roleMods.filter(
        (m) => !m.isSituational || (m.isSituational && m.onByDefault)
      );

      cprInitiative.addMod(roleMods);

      if (
        allMods.some((m) => m.key === "bonuses.initiative" && m.isSituational)
      ) {
        await cprInitiative.handleRollDialog({}, actor);
      }
    }

    await cprInitiative.roll();
    return cprInitiative;
  }
}