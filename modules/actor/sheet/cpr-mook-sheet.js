import CPRActorSheet from "./cpr-actor-sheet.js";
import LOGGER from "../../utils/cpr-logger.js";
import SystemUtils from "../../utils/cpr-systemUtils.js";
import CPRDialog from "../../dialog/cpr-dialog-application.js";

/**
 * Extend CPRActorSheet (ActorSheetV2) for Mook actors.
 */
export default class CPRMookActorSheet extends CPRActorSheet {
  static DEFAULT_OPTIONS = {
    classes: ["cpr", "sheet", "actor", "mook"],
    position: {
      width: 800,
      height: "auto",
    },
    window: {
      resizable: true,
    },
  };

  static PARTS = {
    sheet: {
      template: "systems/cyberpunk-red-core/templates/actor/cpr-mook-sheet.hbs",
      scrollable: [""],
    },
  };

  /** @inheritdoc */
  _initializeApplicationOptions(options) {
    const initialized = super._initializeApplicationOptions(options);
    if (game.settings.get(game.system.id, "resizeCPRSheets")) {
      initialized.position.height = 600;
    }
    return initialized;
  }

  /**
   * Switch to limited template when a non-GM user has LIMITED ownership.
   * @override
   */
  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    if (!game.user.isGM && this.actor.limited) {
      parts.sheet.template = `systems/${game.system.id}/templates/actor/cpr-mook-sheet-limited.hbs`;
    } else {
      parts.sheet.template = `systems/${game.system.id}/templates/actor/cpr-mook-sheet.hbs`;
    }
    return parts;
  }

  /**
   * Prepares context data for Mook sheet rendering.
   * @override
   */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const cprActorData = context.actor.system;

    cprActorData.equippedArmor = this.actor.itemTypes.armor.filter(
      (item) => item.system.equipped === "equipped"
    );
    cprActorData.equippedWeapons = this.actor.itemTypes.weapon.filter(
      (item) => item.system.equipped === "equipped"
    );

    const installedCyberware = this.actor.itemTypes.cyberware.filter(
      (cw) => cw.system.isInstalled
    );
    const installedWeapons = installedCyberware.filter(
      (c) => c.system.isWeapon === true
    );
    cprActorData.equippedWeapons =
      cprActorData.equippedWeapons.concat(installedWeapons);

    context.system = cprActorData;
    return context;
  }
  
  /**
   * Équipe automatiquement les armes/armures et installe le cybermatériel
   * lorsqu'un objet est glissé-déposé sur une fiche de PNJ (Sbire).
   * @override
   */
  async _onDropItem(event, item) {
    const isSameActor = this.actor.uuid === item.parent?.uuid;
    const created = await super._onDropItem(event, item);

    if (created && !isSameActor) {
      await this.actor.handleMookDraggedItem(created);
    }

    return created;
  }

  /**
   * Attach native DOM listeners for the Mook sheet.
   * @override
   */
  _onRender(context, options) {
    super._onRender(context, options);
    const html = this.element;

    html.querySelectorAll(".mod-mook-skill").forEach((el) => {
      el.addEventListener("click", () => this._modMookSkills());
    });

    html.querySelectorAll(".change-mook-name").forEach((el) => {
      el.addEventListener("click", () => this._changeMookName());
    });

    html.querySelectorAll(".mook-image-toggle").forEach((el) => {
      el.addEventListener("click", (event) => this._expandMookImage(event));
    });

    // Focus element on hover so DEL keypress can target it
    html.querySelectorAll(".changeable").forEach((el) => {
      el.addEventListener("mouseenter", (event) => event.currentTarget.focus());
      el.addEventListener("keydown", (event) => this._handleKeyPress(event));
    });

    html.querySelectorAll(".installable").forEach((el) => {
      el.addEventListener("click", (event) => this._handleInstallAction(event));
    });
  }

  /**
   * Open wizard for modifying mook skills quickly.
   */
  async _modMookSkills() {
    const skillObj = {};

    const sortedArray = SystemUtils.SortItemListByName(
      this.actor.itemTypes.skill
    );
    sortedArray.forEach((s) => {
      skillObj[s.id] = {
        id: s.id,
        name: s.name,
        level: s.system.level,
        stat: this.actor.system.stats[s.system.stat].value,
        mod: this.actor.bonuses[SystemUtils.slugify(s.name)],
      };
    });

    const formData = await CPRDialog.showDialog(
      foundry.utils.deepClone(skillObj),
      {
        title: SystemUtils.Localize("CPR.mookSheet.dialog.modSkillTitle"),
        template: `systems/${game.system.id}/templates/dialog/cpr-mod-mook-skill-prompt.hbs`,
      }
    ).catch((err) => LOGGER.debug(err));
    if (formData === undefined) return;

    const updatedSkills = [];
    for (const oldSkill of Object.values(skillObj)) {
      const newSkill = formData[oldSkill.id];
      if (newSkill && oldSkill.level !== newSkill.level) {
        LOGGER.debug(
          `you changed ${oldSkill.name} from ${oldSkill.level} to ${newSkill.level}`
        );
        const [updatedSkill] = this.actor.itemTypes.skill.filter(
          (s) => oldSkill.name === s.name
        );
        updatedSkill.setSkillLevel(newSkill.level);
        updatedSkills.push({
          _id: updatedSkill._id,
          system: {
            level: updatedSkill.system.level,
          },
        });
      }
    }
    if (!updatedSkills.length) return;

    await this.actor.updateEmbeddedDocuments("Item", updatedSkills);
    SystemUtils.DisplayMessage(
      "notify",
      `${updatedSkills.length} ${SystemUtils.Localize(
        "CPR.mookSheet.skills.updated"
      )}`
    );
  }

  /**
   * Pop up a dialog to edit the mook's name.
   */
  async _changeMookName() {
    const dialogData = await CPRDialog.showDialog(
      { name: this.actor.name },
      {
        title: SystemUtils.Localize("CPR.mookSheet.dialog.modNameTitle"),
        template: `systems/${game.system.id}/templates/dialog/cpr-mook-name-prompt.hbs`,
      }
    ).catch((err) => LOGGER.debug(err));
    if (dialogData === undefined) return;

    if (!this.isToken) {
      await this.actor.update(dialogData);
    } else {
      await this.token.update(dialogData);
    }
  }

  /**
   * Show or hide the profile icon on the mook sheet when clicked.
   */
  _expandMookImage(event) {
    const toggleBtn = event.currentTarget;
    const mookImageArea = toggleBtn.closest(".mook-image");
    const mookImageImg = mookImageArea?.querySelector(".mook-image-block");
    let collapsedImage = null;

    if (
      toggleBtn.getAttribute("data-text") ===
      SystemUtils.Localize("CPR.mookSheet.image.collapse")
    ) {
      toggleBtn.setAttribute(
        "data-text",
        SystemUtils.Localize("CPR.mookSheet.image.expand")
      );
      collapsedImage = true;
    } else {
      toggleBtn.setAttribute(
        "data-text",
        SystemUtils.Localize("CPR.mookSheet.image.collapse")
      );
      collapsedImage = false;
    }

    mookImageArea?.classList.toggle("mook-image-small-toggle");
    mookImageImg?.classList.toggle("hide");
    this.actor.setFlag(game.system.id, "collapsedImage", collapsedImage);
  }

  /**
   * Handle DEL / ALT keypresses on hovered changeable elements.
   */
  async _handleKeyPress(event) {
    if (event.key === "Delete" || event.keyCode === 46) {
      const itemId = SystemUtils.GetEventDatum(event, "data-item-id");
      const item = this.actor.getOwnedItem(itemId);
      if (!item) return;

      switch (item.type) {
        case "skill": {
          item.setSkillLevel(0);
          this._updateOwnedItem(item);
          break;
        }
        case "cyberware": {
          if (item.system.core === true) {
            SystemUtils.DisplayMessage(
              "error",
              SystemUtils.Localize("CPR.messages.cannotDeleteCoreCyberware")
            );
          } else {
            const foundationalId = SystemUtils.GetEventDatum(
              event,
              "data-foundational-id"
            );
            const dialogTitle = SystemUtils.Localize(
              "CPR.dialog.removeCyberware.title"
            );
            const dialogMessage = `${SystemUtils.Localize(
              "CPR.dialog.removeCyberware.text"
            )} ${item.name}?`;

            const confirmRemove = await CPRDialog.showDialog(
              { dialogMessage },
              { title: dialogTitle }
            ).catch((err) => LOGGER.debug(err));
            if (!confirmRemove) return;

            await this.actor.uninstallCyberware(itemId, foundationalId, true);
            this._deleteOwnedItem(item, true);
          }
          break;
        }
        default: {
          this._deleteOwnedItem(item);
          break;
        }
      }
    } else if (event.key === "Alt" || event.keyCode === 18) {
      this.element.querySelectorAll(".skill-name").forEach((el) => {
        el.style.display = "none";
      });
    }
  }

  /**
   * Handle shift-click install/uninstall on cyberware elements.
   */
  async _handleInstallAction(event) {
    const itemId = SystemUtils.GetEventDatum(event, "data-item-id");
    const item = this.actor.getOwnedItem(itemId);
    if (event.shiftKey && item?.type === "cyberware") {
      if (item.system.core === true) {
        SystemUtils.DisplayMessage(
          "error",
          SystemUtils.Localize("CPR.messages.cannotDeleteCoreCyberware")
        );
      } else if (item.system.isInstalled === false) {
        await this.actor.installCyberware(itemId);
      } else {
        const foundationalId = SystemUtils.GetEventDatum(
          event,
          "data-foundational-id"
        );
        const dialogTitle = SystemUtils.Localize(
          "CPR.dialog.removeCyberware.title"
        );
        const dialogMessage = `${SystemUtils.Localize(
          "CPR.dialog.removeCyberware.text"
        )} ${item.name}?`;

        const confirmRemove = await CPRDialog.showDialog(
          { dialogMessage },
          { title: dialogTitle }
        ).catch((err) => LOGGER.debug(err));
        if (!confirmRemove) return;

        await this.actor.uninstallCyberware(itemId, foundationalId, true);
      }
    }
  }
}