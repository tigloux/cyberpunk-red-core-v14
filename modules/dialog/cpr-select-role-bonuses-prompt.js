/* eslint-disable max-classes-per-file */
/* eslint-disable no-shadow */
import SystemUtils from "../utils/cpr-systemUtils.js";
import CPRDialog from "./cpr-dialog-application.js";

export default class SelectRoleBonuses extends CPRDialog {
  /**
   * @param {Object} dialogData - Data for the form. Includes a skill list and information from the role.
   * @param {Object} [options={}]
   */
  constructor(dialogData, options = {}) {
    const mergedOptions = {
      ...options,
      template: `systems/${game.system.id}/templates/dialog/cpr-select-role-bonuses-prompt.hbs`,
      window: {
        ...(options.window ?? {}),
        title: SystemUtils.Localize("CPR.dialog.selectRoleBonuses.title"),
      },
    };
    super(dialogData, mergedOptions);
    this.skillList = dialogData.skillList;
    this.roleData = dialogData.roleData;
  }

  /** @override */
  async _prepareContext(options) {
    const data = await super._prepareContext(options);
    data.skillList = this.skillList;
    data.roleData = this.roleData;
    return data;
  }

  /** @override */
  async _processFormSubmission(event, formData) {
    const bonuses = [];
    const selectedSkills = Array.isArray(formData.selectedSkills)
      ? formData.selectedSkills
      : [formData.selectedSkills].filter(Boolean);

    selectedSkills.forEach((s) => {
      if (s) {
        const skillObj = this.skillList.find((a) => a.name === s);
        if (skillObj) bonuses.push(skillObj);
      }
    });

    const bonusRatio =
      !formData.bonusRatio || formData.bonusRatio === 0
        ? 1
        : formData.bonusRatio;

    const universalBonuses = Array.isArray(formData.universalBonuses)
      ? formData.universalBonuses.filter((b) => b)
      : [formData.universalBonuses].filter(Boolean);

    const updatedData = {
      bonusRatio,
      bonuses,
      universalBonuses,
    };

    foundry.utils.mergeObject(this.object.roleData, updatedData);
    this.render();
  }
}