const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Settings submenu to select which modules' compendia should be migrated by default (ApplicationV2).
 */
export default class ModuleMigrationSettings extends HandlebarsApplicationMixin(
  ApplicationV2
) {
  static DEFAULT_OPTIONS = {
    id: "module-migration-config",
    tag: "form",
    classes: ["cpr", "module-migration-settings"],
    position: {
      width: "auto",
      height: "auto",
    },
    window: {
      title: "CPR.settings.moduleMigrationMenu.name",
      resizable: false,
    },
    form: {
      handler: ModuleMigrationSettings.#onFormSubmit,
      closeOnSubmit: true,
    },
  };

  static PARTS = {
    form: {
      template:
        "systems/cyberpunk-red-core/templates/migration/module-migration-settings.hbs",
    },
  };

  /**
   * Prepare context data for the Handlebars template.
   *
   * @override
   * @param {object} options
   * @returns {Promise<object>}
   */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);

    const moduleIdSet = new Set(
      game.settings.get(game.system.id, "moduleMigrationIds")
    );
    context.selectedMods = Array.from(moduleIdSet);

    context.modules = {};
    const compendiaTypes = ["Actor", "Item", "Scene"];

    // Gather modules with relevant compendia.
    game.modules.forEach((module) => {
      const filteredPacks = module.packs.filter((p) =>
        compendiaTypes.includes(p.type)
      );
      if (filteredPacks.size === 0) return;
      context.modules[module.id] = module.title;
    });

    return context;
  }

  /**
   * Form submission handler for ApplicationV2.
   *
   * @param {SubmitEvent} event
   * @param {HTMLFormElement} form
   * @param {FormDataExtended} formData
   */
  static async #onFormSubmit(event, form, formData) {
    let modIds = formData.object.modIds;
    if (!Array.isArray(modIds)) modIds = [modIds];
    const modIdList = modIds.filter((id) => Boolean(id));
    await game.settings.set(game.system.id, "moduleMigrationIds", modIdList);
  }
}