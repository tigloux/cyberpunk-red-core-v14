import CPR from "../system/config.js";
import SystemUtils from "../utils/cpr-systemUtils.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Menu application for configuring rolltable compendia in system settings (ApplicationV2).
 */
export default class CPRCompendiaSettings extends HandlebarsApplicationMixin(
  ApplicationV2
) {
  static DEFAULT_OPTIONS = {
    id: "compendia-config",
    tag: "form",
    classes: ["cpr", "compendia-settings"],
    position: {
      width: "auto",
      height: "auto",
    },
    window: {
      title: "CPR.settings.compendiumMenu.title",
      resizable: false,
    },
    form: {
      handler: CPRCompendiaSettings.#onFormSubmit,
      closeOnSubmit: true,
    },
  };

  static PARTS = {
    form: {
      template: "systems/cyberpunk-red-core/templates/apps/compendia-settings.hbs",
    },
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const critCurr = game.settings.get(
      game.system.id,
      "criticalInjuryRollTableCompendium"
    );
    const netCurr = game.settings.get(
      game.system.id,
      "netArchRollTableCompendium"
    );
    const dvCurr = game.settings.get(
      game.system.id,
      "dvRollTableCompendium"
    );
    const choicesCrit = {
      [CPR.defaultCriticalInjuryTable]:
        "CPR.settings.criticalInjuryRollTableCompendium.default",
    };
    const choicesNet = {
      [CPR.defaultNetArchTable]:
        "CPR.settings.netArchRollTableCompendium.default",
    };
    const choicesDv = {
      [CPR.defaultDvTable]: "CPR.settings.dvRollTableCompendium.default",
    };
    const comps = SystemUtils.GetWorldCompendia("RollTable");
    for (const comp of comps) {
      choicesCrit[`world.${comp.metadata.name}`] = comp.metadata.label;
      choicesNet[`world.${comp.metadata.name}`] = comp.metadata.label;
      choicesDv[`world.${comp.metadata.name}`] = comp.metadata.label;
    }
    return {
      ...context,
      choicesCrit,
      choicesNet,
      choicesDv,
      critCurr,
      netCurr,
      dvCurr,
    };
  }

  /**
   * Form submission handler for ApplicationV2.
   */
  static async #onFormSubmit(event, form, formData) {
    const data = formData.object;
    await game.settings.set(
      game.system.id,
      "criticalInjuryRollTableCompendium",
      data.injuryChoice
    );
    await game.settings.set(
      game.system.id,
      "netArchRollTableCompendium",
      data.netArchChoice
    );
    await game.settings.set(
      game.system.id,
      "dvRollTableCompendium",
      data.dvChoice
    );
    SystemUtils.DisplayMessage(
      "notify",
      SystemUtils.Localize("CPR.settings.compendiumMenu.update")
    );
  }
}