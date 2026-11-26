/* eslint-disable max-classes-per-file */
import CPRMod from "../rolls/cpr-modifiers.js";
import SystemUtils from "../utils/cpr-systemUtils.js";
import CPRDialog from "./cpr-dialog-application.js";

export class CPRRollDialog extends CPRDialog {
  /**
   * @param {CPRRoll} rollData - cprRoll data
   * @param {CPRActor} actor - actor that the roll came from
   * @param {CPRItem} item - item that the roll may have come from
   * @param {Object} options - options to change the nature of the dialog
   */
  constructor(rollData, actor, item, options = {}) {
    const mergedOptions = {
      ...options,
      template: rollData.rollPrompt,
      window: {
        ...(options.window ?? {}),
        title: rollData.rollTitle,
      },
    };
    super(rollData, mergedOptions);

    this.rollData = rollData;
    this.prototypeChain = SystemUtils.getPrototypeChain(rollData);
    this.actor = actor;
    this.item = item;

    // Situational modifiers from pg. 130
    this.defaultSituationalMods = CPRMod.getDefaultSituationalMods();
    this.showSituationalMods = true;
    this.showDefaultMods = false;
  }

  /**
   * Prepares context data for roll dialog sheet.
   * @override
   */
  async _prepareContext(options) {
    const data = await super._prepareContext(options);
    data.rollData = this.rollData;
    data.actor = this.actor;
    data.prototypeChain = this.prototypeChain;

    if (this.rollData.rollCardExtraArgs.program) {
      data.programDamageSelectOptions = this.getProgramDamageSelectOptions();
    }

    if (!this.prototypeChain.includes("CPRDeathSaveRoll")) {
      data.defaultSituationalMods = this.defaultSituationalMods;
    }
    data.showDefaultMods = this.showDefaultMods;
    data.showSituationalMods = this.showSituationalMods;

    data.filteredMods = CPRMod.getSituationalRollMods(
      this.rollData,
      Array.from(this.actor.allApplicableEffects()),
      this.item,
      this.actor
    );
    this.filteredMods = data.filteredMods;

    let totalMods = 0;
    this.rollData.mods.forEach((m) => {
      totalMods += parseInt(m.value, 10);
    });
    this.rollData.additionalMods.forEach((m) => {
      totalMods += parseInt(m, 10);
    });
    data.totalMods = totalMods;
    return data;
  }

  /**
   * Prepares the program damage select options.
   */
  getProgramDamageSelectOptions() {
    const { program } = this.rollData.rollCardExtraArgs;
    const standardDamage = program.system
      ? program.system.damage.standard
      : program.damage.standard;
    const blackIceDamage = program.system
      ? program.system.damage.blackIce
      : program.damage.blackIce;
    return [
      {
        value: standardDamage,
        label: `${SystemUtils.Format("CPR.itemSheet.program.damageTo", {
          programType: SystemUtils.Localize("CPR.itemSheet.program.nonBlackIce"),
        })}: (${standardDamage})`,
      },
      {
        value: blackIceDamage,
        label: `${SystemUtils.Format("CPR.itemSheet.program.damageTo", {
          programType: SystemUtils.Localize("CPR.itemSheet.program.blackIce"),
        })}: (${blackIceDamage})`,
      },
    ];
  }

  /**
   * Attach native DOM listeners after render.
   * @override
   */
  _onRender(context, options) {
    super._onRender(context, options);
    const html = this.element;

    html.querySelectorAll(".toggle-situational-mod").forEach((el) => {
      el.addEventListener("click", (event) => this._toggleSituationalMod(event));
    });

    html.querySelectorAll(".aimed-checkbox").forEach((el) => {
      el.addEventListener("click", () => this._aimedToggle());
    });

    html.querySelectorAll(".toggle-show-mods").forEach((el) => {
      el.addEventListener("click", (event) => this._toggleModsVisibility(event));
    });
  }

  _aimedToggle() {
    if (this.rollData.isAimed) {
      this.rollData.location = "body";
    } else {
      this.rollData.location = "head";
    }
  }

  _toggleSituationalMod(event) {
    const id = SystemUtils.GetEventDatum(event, "data-mod-id");
    const mod =
      this.filteredMods.find((m) => m.id === id) ||
      this.defaultSituationalMods.find((m) => m.id === id);

    if (this.rollData.mods.some((m) => m.id === id)) {
      this.rollData.removeMod(id);
    } else if (mod) {
      this.rollData.addMod([mod]);
    }

    this.render();
  }

  _toggleModsVisibility(event) {
    const target = SystemUtils.GetEventDatum(event, "data-target");
    if (target === "situational-mods") {
      this.showSituationalMods = !this.showSituationalMods;
    } else {
      this.showDefaultMods = !this.showDefaultMods;
    }
    this.render();
  }

  /**
   * Process Additional Mods added by the user in the dialog.
   * @override
   */
  async _processFormSubmission(event, formData) {
    const fd = foundry.utils.deepClone(formData);
    if (formData.additionalMods) {
      fd.additionalMods = String(formData.additionalMods).replace(/ +/g, ",");
      fd.additionalMods = fd.additionalMods.replace(/,+/g, ",");
      fd.additionalMods = fd.additionalMods.split(",");

      // eslint-disable-next-line no-restricted-globals
      if (fd.additionalMods.some((m) => isNaN(m))) {
        SystemUtils.DisplayMessage(
          "warn",
          "CPR.rolls.modifiers.additionalModWarning"
        );
      }
      fd.additionalMods = fd.additionalMods.filter(
        // eslint-disable-next-line no-restricted-globals
        (m) => m !== "" && !isNaN(m)
      );

      fd.additionalMods = fd.additionalMods.map(Number);
    } else {
      fd.additionalMods = [];
    }
    await super._processFormSubmission(event, fd);
  }
}

export class CPRRoleRollDialog extends CPRRollDialog {
  /**
   * Prepares any data unique to the Role Roll Dialog sheet.
   * @override
   */
  async _prepareContext(options) {
    const data = await super._prepareContext(options);

    const skillIsVarying =
      this.item.system.skill === "varying" ||
      this.item.system.abilities.find((a) => a.name === this.rollData.roleName)
        ?.skill === "varying";

    if (skillIsVarying) {
      data.isVarying = true;
      if (this.rollData.skillName === "varying") {
        const firstSkill = [...this.rollData.skillList].sort((a, b) =>
          a.name > b.name ? 1 : -1
        )[0];
        data.rollData.skillName = firstSkill.name;
        data.rollData.skillValue = firstSkill.system.level;
        data.rollData.statName = firstSkill.system.stat;
        data.rollData.statValue = this.actor.getStat(this.rollData.statName);
      }
    }

    return data;
  }

  /** @override */
  _onRender(context, options) {
    super._onRender(context, options);
    this.element.querySelectorAll(".skill-list-select").forEach((el) => {
      el.addEventListener("change", (event) => this._updateSkillValue(event));
    });
  }

  _updateSkillValue(event) {
    const skill = this.rollData.skillList.find(
      (s) => s.name === event.currentTarget.value
    );
    if (!skill) return;

    const previousSkillName = this.rollData.skillName;
    this.rollData.skillName = skill.name;
    this.rollData.skillValue = skill.system.level;
    this.rollData.statName = skill.system.stat;
    this.rollData.statValue = this.actor.getStat(this.rollData.statName);

    const effects = Array.from(this.actor.allApplicableEffects());
    const allMods = CPRMod.getAllModifiers(effects);
    const newSkillMods = CPRMod.getRelevantMods(allMods, [
      SystemUtils.slugify(skill.name),
      `${SystemUtils.slugify(skill.name)}Hearing`,
      `${SystemUtils.slugify(skill.name)}Sight`,
    ]);
    const previousSkillMods = CPRMod.getRelevantMods(allMods, [
      SystemUtils.slugify(previousSkillName),
      `${SystemUtils.slugify(previousSkillName)}Hearing`,
      `${SystemUtils.slugify(previousSkillName)}Sight`,
    ]);

    if (previousSkillMods) {
      previousSkillMods.forEach((previousMod) => {
        if (
          this.rollData.mods.some(
            (currentMod) => previousMod.id === currentMod.id
          )
        ) {
          this.rollData.removeMod(previousMod.id);
        }

        const modIndex = this.filteredMods.findIndex(
          (currentMod) => previousMod.id === currentMod.id
        );
        if (modIndex !== -1) {
          this.filteredMods.splice(modIndex, 1);
        }
      });
    }

    if (newSkillMods) {
      newSkillMods.forEach((m) => {
        if (!m.isSituational) {
          this.rollData.addMod([m]);
        } else if (m.isSituational && m.onByDefault) {
          this.rollData.addMod([m]);
          this.filteredMods.push(m);
        } else {
          this.filteredMods.push(m);
        }
      });
    }

    this.render();
  }
}