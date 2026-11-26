import CPRMod from "./rolls/cpr-modifiers.js";
import CPR from "./system/config.js";
import LOGGER from "./utils/cpr-logger.js";
import SystemUtils from "./utils/cpr-systemUtils.js";

const { ActiveEffectConfig } = foundry.applications.sheets;

/**
 * Extend the base ActiveEffectConfig (ApplicationV2) to implement system-specific logic.
 */
export default class CPRActiveEffectSheet extends ActiveEffectConfig {
  static DEFAULT_OPTIONS = {
    classes: ["cpr", "sheet", "active-effect"],
    position: {
      width: 675,
      height: "auto",
    },
    window: {
      resizable: true,
    },
    form: {
      submitOnChange: false,
      submitOnClose: true,
      closeOnSubmit: true,
    },
    actions: {
      add: CPRActiveEffectSheet.#onAddChange,
      delete: CPRActiveEffectSheet.#onDeleteChange,
    },
  };

  static PARTS = {
    sheet: {
      template: "systems/cyberpunk-red-core/templates/effects/cpr-active-effect-sheet.hbs",
      scrollable: [""],
    },
  };

  static TABS = {
    primary: {
      tabs: [{ id: "details" }, { id: "effects" }],
      initial: "details",
    },
  };

  /** @inheritdoc */
  _initializeApplicationOptions(options) {
    const initialized = super._initializeApplicationOptions(options);
    if (game.settings.get(game.system.id, "resizeCPRSheets")) {
      initialized.position.height = 300;
    }
    return initialized;
  }

  /**
   * Prepares context data for the CPRActiveEffectSheet (ApplicationV2).
   *
   * @override
   * @param {object} options
   * @returns {Promise<object>}
   */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const effect = this.document;
    const modList = CPRMod.getAllModifiers([effect], true);

    modList.forEach((change, i) => {
      const name = `system.changes.${i}.key`;
      const selectClasses = ["key-key", "force-submit"];
      const value = change.key;
      switch (change.category) {
        case "skill": {
          const skillOptionConfigs = CPRActiveEffectSheet.getSkillOptionConfigs(effect);
          const select = foundry.applications.fields.createSelectInput({
            name,
            options: skillOptionConfigs,
            value,
          });
          select.classList.add(...selectClasses);
          change.keyInput = new Handlebars.SafeString(select.outerHTML);
          break;
        }
        case "custom": {
          const textInput = foundry.applications.fields.createTextInput({
            name,
            value,
          });
          textInput.classList.add("key-input");
          change.keyInput = new Handlebars.SafeString(textInput.outerHTML);
          break;
        }
        default: {
          const otherOptionConfigs = CPRActiveEffectSheet.getOtherOptionConfigs(effect);
          const select = foundry.applications.fields.createSelectInput({
            name,
            options: otherOptionConfigs[change.category],
            value,
          });
          select.classList.add(...selectClasses);
          change.keyInput = new Handlebars.SafeString(select.outerHTML);
          break;
        }
      }
    });

    context.modList = modList;
    context.effect = effect;
    context.submitText = "EFFECT.Submit";
    return context;
  }

  /**
   * Attach native DOM listeners after rendering.
   *
   * @override
   * @param {object} context
   * @param {object} options
   */
  _onRender(context, options) {
    super._onRender(context, options);
    const html = this.element;

    // Synchronise l'état actif visuel des onglets details / effects
    const activeTab = this.tabGroups.primary || "details";
    html.querySelectorAll('[data-group="primary"][data-tab]').forEach((el) => {
      el.classList.toggle("active", el.dataset.tab === activeTab);
    });

    if (!this.isEditable) return;

    // QoL - Select all text when grabbing text input
    html.querySelectorAll("input[type=text]").forEach((input) => {
      input.addEventListener("focusin", () => input.select());
    });

    html.querySelectorAll(".force-submit").forEach((el) => {
      el.addEventListener("change", () => this._forceSubmit());
    });

    html.querySelectorAll(".effect-key-category").forEach((el) => {
      el.addEventListener("change", (event) => this._changeModKeyCategory(event));
    });

    html.querySelectorAll(".toggle-situational").forEach((el) => {
      el.addEventListener("change", (event) => this._toggleSituational(event));
    });

    html.querySelectorAll(".toggle-on-by-default").forEach((el) => {
      el.addEventListener("change", (event) => this._toggleOnByDefault(event));
    });
  }

  /**
   * Force form submission to persist changes without closing the sheet.
   */
  async _forceSubmit() {
    await this.submit({ preventClose: true });
  }

  /**
   * Change the key category flag on an active effect.
   */
  async _changeModKeyCategory(event) {
    const effect = this.document;
    const modnum = event.currentTarget.dataset.index;
    const keyCategory = event.target.value;

    await effect.setModKeyCategory(modnum, keyCategory);

    if (effect.getFlag(game.system.id, `changes.cats.${modnum}`) === "stat") {
      await effect.setFlag(
        game.system.id,
        `changes.situational.${modnum}.isSituational`,
        false
      );
      await effect.setFlag(
        game.system.id,
        `changes.situational.${modnum}.onByDefault`,
        false
      );
    }
    return this._forceSubmit();
  }

  static async #onAddChange(event, target) {
    event.preventDefault();
    return this._addEffectChange();
  }

  static async #onDeleteChange(event, target) {
    event.preventDefault();
    return this._deleteEffectChange(target);
  }

  /**
   * Toggles the change as situational or not.
   */
  async _toggleSituational(event) {
    const effect = this.document;
    const modnum = SystemUtils.GetEventDatum(event, "data-index");
    const isSituational = event.target.checked;

    await effect.setFlag(
      game.system.id,
      `changes.situational.${modnum}.isSituational`,
      isSituational
    );

    await this._forceSubmit();
  }

  /**
   * Toggle whether a situational change is on by default.
   */
  async _toggleOnByDefault(event) {
    const effect = this.document;
    const modnum = SystemUtils.GetEventDatum(event, "data-index");
    const onByDefault = event.target.checked;

    await effect.setFlag(
      game.system.id,
      `changes.situational.${modnum}.onByDefault`,
      onByDefault
    );

    await this._forceSubmit();
  }

  /**
   * Handle adding a new change to the system.changes array (Foundry V14).
   */
  async _addEffectChange() {
    const changes = foundry.utils.deepClone(this.document.system.changes ?? []);
    const idx = changes.length;
    LOGGER.debug(`adding change defaults for system.changes.${idx}`);
    changes.push({
      key: "",
      type: "add",
      value: "0",
      phase: "initial",
      priority: null,
    });
    return this.submit({
      preventClose: true,
      updateData: {
        "system.changes": changes,
        [`flags.${game.system.id}.changes.cats.${idx}`]: "skill",
        [`flags.${game.system.id}.changes.situational.${idx}`]: {
          isSituational: false,
          onByDefault: false,
        },
      },
    });
  }

  /**
   * Delete a change provided by an active effect and shift flag indices (Foundry V14).
   */
  async _deleteEffectChange(target) {
    const modnum = parseInt(target.dataset.index, 10);
    const effect = this.document;
    const changes = foundry.utils.deepClone(effect.system.changes ?? []);
    changes.splice(modnum, 1);

    const changeFlags = foundry.utils.getProperty(
      effect,
      `flags.${game.system.id}.changes`
    );
    const newFlags = { cats: {}, situational: {} };
    const flagArrayCats = Object.entries(changeFlags?.cats ?? {});
    const flagArraySituational = Object.entries(changeFlags?.situational ?? {});

    flagArrayCats.sort((a, b) => Number(a[0]) - Number(b[0]));
    flagArrayCats.forEach(([key, category]) => {
      const index = Number(key);
      if (index < modnum) {
        newFlags.cats[String(index)] = category;
      } else if (index > modnum) {
        newFlags.cats[String(index - 1)] = category;
      }
    });

    flagArraySituational.sort((a, b) => Number(a[0]) - Number(b[0]));
    flagArraySituational.forEach(([key, situationalSettings]) => {
      const index = Number(key);
      if (index < modnum) {
        newFlags.situational[String(index)] = situationalSettings;
      } else if (index > modnum) {
        newFlags.situational[String(index - 1)] = situationalSettings;
      }
    });

    const prop = `flags.${game.system.id}.changes`;
    const update = await effect.update({
      "system.changes": changes,
      [prop]: newFlags,
    });
    this.render();
    return update;
  }

  /**
   * Generate a mapping of skill names and bonus object references for the AE sheet.
   */
  static getSkillOptionConfigs(effect) {
    const skillMap = { ...CPR.activeEffectKeys.skill };
    let skillList = [];
    if (effect.parent?.documentName === "Item") {
      skillList = game.items.filter((i) => i.type === "skill");
    } else if (effect.parent?.documentName === "Actor") {
      const actor = effect.parent;
      skillList = actor.items.filter((i) => i.type === "skill");
    }

    for (const skill of skillList) {
      skillMap["bonuses.".concat(SystemUtils.slugify(skill.name))] = skill.name;
    }

    const existingChanges = effect.system.changes ?? [];
    const skillOptionConfigs = Object.entries(skillMap).map(([key, value]) => ({
      value: key,
      label: SystemUtils.Localize(value),
      disabled: existingChanges.some((change) => change.key === key),
    }));

    return skillOptionConfigs.sort((a, b) =>
      SystemUtils.Localize(a.label).localeCompare(game.i18n.localize(b.label))
    );
  }

  /**
   * Generates configuration options for all keys except those in the "skill" category.
   */
  static getOtherOptionConfigs(effect) {
    const configs = {};
    const existingChanges = effect.system.changes ?? [];
    const aeKeyEntries = Object.entries(CPR.activeEffectKeys);
    aeKeyEntries.forEach(([categoryKey, data]) => {
      configs[categoryKey] = Object.entries(data).map(([effectKey, value]) => ({
        value: effectKey,
        label: SystemUtils.Localize(value),
        disabled: existingChanges.some((change) => change.key === effectKey),
      }));
    });

    return configs;
  }
}