import CPRActorSheet from "./cpr-actor-sheet.js";
import LOGGER from "../../utils/cpr-logger.js";
import Rules from "../../utils/cpr-rules.js";
import SystemUtils from "../../utils/cpr-systemUtils.js";
import CPRDialog from "../../dialog/cpr-dialog-application.js";

/**
 * Extend CPRActorSheet (ActorSheetV2) with Character specific functionality.
 */
export default class CPRCharacterActorSheet extends CPRActorSheet {
  static DEFAULT_OPTIONS = {
    classes: ["cpr", "sheet", "actor", "character"],
    position: {
      width: 1050,
      height: "auto",
    },
    window: {
      resizable: true,
    },
  };

  static PARTS = {
    sheet: {
      template: "systems/cyberpunk-red-core/templates/actor/cpr-character-sheet.hbs",
      scrollable: [".right-content-section", ".top-pane-gear"],
    },
  };

  static TABS = {
    right: {
      tabs: [
        { id: "skills" },
        { id: "gear" },
        { id: "cyberware" },
        { id: "effects" },
      ],
      initial: "skills",
    },
    bottom: {
      tabs: [
        { id: "fight" },
        { id: "role" },
        { id: "lifepath" },
      ],
      initial: "fight",
    },
  };

  /** @inheritdoc */
  _initializeApplicationOptions(options) {
    const initialized = super._initializeApplicationOptions(options);
    if (game.settings.get(game.system.id, "resizeCPRSheets")) {
      initialized.position.height = 850;
    }
    return initialized;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);

    const netRoleSelectOptions = {};
    this.actor.itemTypes.role.forEach((role) => {
      netRoleSelectOptions[role.id] = role.system.mainRoleAbility;
    });
    context.netRoleSelectOptions = netRoleSelectOptions;

    return context;
  }

  /**
   * Attach native DOM listeners specific to the Character sheet.
   * @override
   */
  _onRender(context, options) {
    super._onRender(context, options);
    const html = this.element;

    html.querySelectorAll(".navtabs-right").forEach((el) => {
      el.addEventListener("click", () => this._clearContentFilter());
    });

    html.querySelectorAll(".calculate-hp").forEach((el) => {
      el.addEventListener("click", () => this._setMaxHp());
    });

    html.querySelectorAll(".calculate-humanity").forEach((el) => {
      el.addEventListener("click", () => this._setMaxHumanity());
    });

    html.querySelectorAll(".equip").forEach((el) => {
      el.addEventListener("click", (event) => this._cycleEquipState(event));
    });

    html.querySelectorAll(".repair").forEach((el) => {
      el.addEventListener("click", (event) => this._repairArmor(event));
    });

    html.querySelectorAll(".install-remove-cyberware").forEach((el) => {
      el.addEventListener("click", (event) =>
        this._installUninstallCyberwareAction(event)
      );
    });

    html.querySelectorAll(".set-lifepath").forEach((el) => {
      el.addEventListener("click", () => this._setLifepath());
    });

    html.querySelectorAll(".toggle-section-visibility").forEach((el) => {
      el.addEventListener("click", (event) =>
        this._toggleSectionVisibility(event)
      );
    });

    if (!this.isEditable) return;

    html.querySelectorAll(".skill-input").forEach((el) => {
      el.addEventListener("click", (event) => event.target.select());
      el.addEventListener("change", (event) => this._updateSkill(event));
    });

    html.querySelectorAll(".gear-amount-input").forEach((el) => {
      el.addEventListener("click", (event) => event.target.select());
      el.addEventListener("change", (event) => this._updateAmount(event));
    });

    html.querySelectorAll(".ability-input").forEach((el) => {
      el.addEventListener("click", (event) => event.target.select());
      el.addEventListener("change", (event) => this._updateRoleAbility(event));
    });

    html.querySelectorAll(".improvement-points-open-ledger").forEach((el) => {
      el.addEventListener("click", () => this.showLedger("improvementPoints"));
    });

    html.querySelectorAll(".eurobucks-input-button").forEach((el) => {
      el.addEventListener("click", (event) => this._updateEurobucks(event));
    });

    html.querySelectorAll(".eurobucks-open-ledger").forEach((el) => {
      el.addEventListener("click", () => this.showLedger("wealth"));
    });

    html.querySelectorAll(".weapon-input").forEach((el) => {
      el.addEventListener("click", (event) => event.target.select());
      el.addEventListener("change", (event) => this._updateWeaponAmmo(event));
    });

    html.querySelectorAll(".toggle-fight-state").forEach((el) => {
      el.addEventListener("click", (event) => this._toggleFightState(event));
    });

    html.querySelectorAll(".program-execution").forEach((el) => {
      el.addEventListener("click", (event) =>
        this._cyberdeckProgramExecution(event)
      );
    });

    html.querySelectorAll(".effect-control").forEach((el) => {
      el.addEventListener("click", (event) => this.manageEffect(event));
    });
  }

  _setMaxHp() {
    const maxHp = this.actor.calcMaxHp();
    const { hp } = this.actor.system.derivedStats;
    this.actor.update({
      "system.derivedStats.hp.max": maxHp,
      "system.derivedStats.hp.value": hp.max === hp.value ? maxHp : hp.value,
    });
  }

  _setMaxHumanity() {
    this.actor.setMaxHumanity();
  }

  _cycleEquipState(event) {
    const item = this.actor.items.get(CPRActorSheet._getItemId(event));
    if (!item) return;
    const prop = CPRActorSheet._getObjProp(event);
    let newValue = "owned";
    switch (item.system.equipped) {
      case "owned": {
        newValue = "carried";
        break;
      }
      case "carried": {
        if (item.type === "weapon") {
          Rules.lawyer(
            this.actor.canHoldWeapon(item),
            "CPR.messages.warningTooManyHands"
          );
        }
        if (item.type === "armor") {
          const actorData = this.actor.items.get(item.id);
          if (actorData?.system.isHeadLocation) {
            this.actor.updateTrackedArmor("head", item.id);
          } else if (actorData?.system.isBodyLocation) {
            this.actor.updateTrackedArmor("body", item.id);
          } else if (actorData?.system.isShield) {
            this.actor.updateTrackedArmor("shield", item.id);
          }
        }
        newValue = "equipped";
        if (item.type === "cyberdeck") {
          if (this.actor.hasItemTypeEquipped(item.type)) {
            Rules.lawyer(false, "CPR.messages.errorTooManyCyberdecks");
            newValue = "owned";
          }
        }
        break;
      }
      case "equipped": {
        const actorData = this.actor.items.get(item.id);
        if (item.type === "armor" && item.system.isTracked) {
          if (actorData?.system.isHeadLocation) {
            this.actor.updateTrackedArmor("head");
          } else if (actorData?.system.isBodyLocation) {
            this.actor.updateTrackedArmor("body");
          } else if (actorData?.system.isShield) {
            this.actor.updateTrackedArmor("shield");
          }
        }
        newValue = "owned";
        break;
      }
      default: {
        newValue = "carried";
        break;
      }
    }
    this._updateOwnedItemProp(item, prop, newValue);
    const containerTypes = SystemUtils.getDocTypesFromMixin("container");
    if (containerTypes.includes(item.type)) {
      const allInstalledItems = item.recursiveGetAllInstalledItems();
      if (allInstalledItems.length > 0) {
        for (const installedItem of allInstalledItems) {
          this._updateOwnedItemProp(installedItem, prop, newValue);
        }
      }
    }
  }

  _repairArmor(event) {
    const item = this.actor.items.get(CPRActorSheet._getItemId(event));
    if (!item) return;
    const upgradeData = item.getTotalUpgradeValues("shieldHp");
    const currentArmorBodyValue = item.system.bodyLocation.sp;
    const currentArmorHeadValue = item.system.headLocation.sp;
    const currentArmorShieldValue =
      upgradeData.type === "override"
        ? upgradeData.value
        : item.system.shieldHitPoints.max + upgradeData.value;
    this._updateOwnedItemProp(item, "system.headLocation.ablation", 0);
    this._updateOwnedItemProp(item, "system.bodyLocation.ablation", 0);
    this._updateOwnedItemProp(
      item,
      "system.shieldHitPoints.value",
      currentArmorShieldValue
    );
    if (
      CPRActorSheet._getItemId(event) ===
      this.actor.system.externalData.currentArmorBody.id
    ) {
      this.actor.update({
        "system.externalData.currentArmorBody.value": currentArmorBodyValue,
      });
    }
    if (
      CPRActorSheet._getItemId(event) ===
      this.actor.system.externalData.currentArmorHead.id
    ) {
      this.actor.update({
        "system.externalData.currentArmorHead.value": currentArmorHeadValue,
      });
    }
    if (
      CPRActorSheet._getItemId(event) ===
      this.actor.system.externalData.currentArmorShield.id
    ) {
      this.actor.update({
        "system.externalData.currentArmorShield.value": currentArmorShieldValue,
      });
    }
  }

  async _installUninstallCyberwareAction(event) {
    const itemId = CPRActorSheet._getItemId(event);
    const item = this.actor.items.get(itemId);
    if (!item) return;
    if (item.system.isInstalled) {
      const foundationalId = SystemUtils.GetEventDatum(
        event,
        "data-installation-id"
      );
      await this.actor.uninstallCyberware(itemId, foundationalId);
    } else {
      await this.actor.installCyberware(itemId);
    }
  }

  async _setLifepath() {
    const dialogData = await CPRDialog.showDialog(this.actor.system.lifepath, {
      title: SystemUtils.Localize("CPR.dialog.setLifepath.title"),
      template: `systems/${game.system.id}/templates/dialog/cpr-set-lifepath-prompt.hbs`,
      submitOnChange: false,
      submitOnClose: true,
    }).catch((err) => LOGGER.debug(err));
    if (dialogData === undefined) return;

    await this.actor.setLifepath(dialogData);
  }

  _toggleSectionVisibility(event) {
    event.preventDefault();
    const collapsibleElement = event.currentTarget.closest(".collapsible");
    if (!collapsibleElement) return;

    // Bascule l'affichage des icônes "afficher / masquer les favoris"
    collapsibleElement
      .querySelectorAll(".show-favorites, .hide-favorites")
      .forEach((el) => el.classList.toggle("hide"));

    // Masque ou affiche toutes les compétences épinglées (.favorite) de cette section
    collapsibleElement
      .querySelectorAll("ol li.item.favorite")
      .forEach((li) => li.classList.toggle("hide"));

    // Si la section est repliée et qu'on réaffiche les favoris, on déploie le bloc
    const showFavEl = collapsibleElement.querySelector(".show-favorites");
    const isFavoritesHidden = showFavEl?.classList.contains("hide");
    const collapseIcon = collapsibleElement.querySelector(".collapse-icon");

    if (isFavoritesHidden && collapseIcon?.classList.contains("hide")) {
      const expandTrigger =
        collapsibleElement.querySelector(".expand-button") || event.currentTarget;
      this._expandButton({ currentTarget: expandTrigger });
    }

    const sectionId = event.currentTarget.id;
    if (sectionId) {
      if (isFavoritesHidden) {
        if (!this.collapsedSections.includes(sectionId)) {
          this.collapsedSections.push(sectionId);
        }
      } else {
        this.collapsedSections = this.collapsedSections.filter(
          (sectionName) => sectionName !== sectionId
        );
      }
    }
  }

  _updateSkill(event) {
    const item = this.actor.items.get(CPRActorSheet._getItemId(event));
    if (!item) return;
    item.setSkillLevel(parseInt(event.target.value, 10));
    this._updateOwnedItem(item);
  }

  _updateWeaponAmmo(event) {
    const item = this.actor.items.get(CPRActorSheet._getItemId(event));
    if (!item) return;
    const updateType = SystemUtils.GetEventDatum(event, "data-item-prop");
    if (updateType === "system.magazine.value") {
      if (!Number.isNaN(parseInt(event.target.value, 10))) {
        item.setWeaponAmmo(event.target.value);
      } else {
        SystemUtils.DisplayMessage(
          "error",
          SystemUtils.Localize("CPR.amountnotnumber")
        );
      }
    }
    this._updateOwnedItem(item);
  }

  _updateAmount(event) {
    const item = this.actor.items.get(CPRActorSheet._getItemId(event));
    if (!item) return;
    if (!Number.isNaN(parseInt(event.target.value, 10))) {
      item.setItemAmount(event.target.value);
    } else {
      SystemUtils.DisplayMessage(
        "error",
        SystemUtils.Localize("CPR.messages.amountNotNumber")
      );
    }
    this._updateOwnedItem(item);
  }

  async _updateRoleAbility(event) {
    const item = this.actor.items.get(CPRActorSheet._getItemId(event));
    if (!item) return;
    const cprItemData = foundry.utils.deepClone(item.system);
    const subskill = SystemUtils.GetEventDatum(event, "data-subskill-name");
    const value = parseInt(event.target.value, 10);
    if (!Number.isNaN(value)) {
      if (foundry.utils.hasProperty(cprItemData, "rank")) {
        if (subskill) {
          const updateSubskill = cprItemData.abilities.filter(
            (a) => a.name === subskill
          );
          if (updateSubskill.length === 1) {
            updateSubskill[0].rank = value;
          } else {
            SystemUtils.DisplayMessage(
              "error",
              SystemUtils.Localize(
                "CPR.messages.multipleAbilitiesWithTheSameName"
              )
            );
          }
        } else {
          cprItemData.rank = value;
        }
        await item.update({ system: cprItemData });
      }
    } else {
      SystemUtils.DisplayMessage(
        "error",
        SystemUtils.Localize("CPR.messages.amountNotNumber")
      );
    }
  }

  async manageEffect(event) {
    event.preventDefault();
    const action = SystemUtils.GetEventDatum(event, "data-action");
    const effectUuid = SystemUtils.GetEventDatum(event, "data-effect-id");
    const effect = Array.from(this.actor.allApplicableEffects()).find(
      (e) => e.uuid === effectUuid
    );
    switch (action) {
      case "create":
        return this.actor.createEffect();
      case "edit":
        return effect.sheet.render({ force: true });
      case "copy":
        return this.actor.copyEffect(effect);
      case "delete":
        return this.actor.constructor.deleteEffect(effect);
      case "toggle":
        return effect.update({ disabled: !effect.disabled });
      default:
        return null;
    }
  }

  _updateEurobucks(event) {
    let { value } = event.currentTarget.parentElement.parentElement.children[1];
    const reason =
      event.currentTarget.parentElement.parentElement.nextElementSibling
        .lastElementChild.value;
    let action = SystemUtils.GetEventDatum(event, "data-action");
    if (value !== "") {
      value = parseInt(value, 10);
      if (Number.isNaN(value)) {
        action = "error";
      }
      switch (action) {
        case "add":
          this._gainLedger("wealth", value, `${reason} - ${game.user.name}`);
          break;
        case "subtract":
          this._loseLedger("wealth", value, `${reason} - ${game.user.name}`);
          break;
        case "set":
          this._setLedger("wealth", value, `${reason} - ${game.user.name}`);
          break;
        default:
          SystemUtils.DisplayMessage(
            "error",
            SystemUtils.Localize("CPR.messages.eurobucksModifyInvalidAction")
          );
          break;
      }
    } else {
      SystemUtils.DisplayMessage(
        "warn",
        SystemUtils.Localize("CPR.messages.eurobucksModifyWarn")
      );
    }
  }

  _toggleFightState(event) {
    const fightState = SystemUtils.GetEventDatum(event, "data-state");
    this.actor.setFlag(game.system.id, "fightState", fightState);
  }

  async _cyberdeckProgramExecution(event) {
    const executionType = SystemUtils.GetEventDatum(event, "data-execution-type");
    const programId = SystemUtils.GetEventDatum(event, "data-program-id");
    const program = this.actor.items.get(programId);
    const cyberdeckId = SystemUtils.GetEventDatum(event, "data-cyberdeck-id");
    const cyberdeck = this.actor.items.get(cyberdeckId);
    const { token } = this;
    switch (executionType) {
      case "rez": {
        if (!program.system.isRezzed) {
          await cyberdeck.rezProgram(program, token);
          this._updateOwnedItem(cyberdeck);
        }
        break;
      }
      case "derez": {
        if (program.system.isRezzed) {
          await cyberdeck.derezProgram(program);
          this._updateOwnedItem(cyberdeck);
        }
        break;
      }
      case "reduce-rez": {
        if (program.system.isRezzed) {
          await cyberdeck.reduceRezProgram(program);
          this._updateOwnedItem(cyberdeck);
        }
        break;
      }
      case "reset-rez": {
        if (program.system.isRezzed) {
          await cyberdeck.resetRezProgram(program);
          this._updateOwnedItem(cyberdeck);
        }
        break;
      }
      case "atk":
      case "def":
      case "damage": {
        await this._onRoll(event);
        break;
      }
      default:
    }

    const updateList = [];
    if (cyberdeck?.isOwned && cyberdeck?.isEmbedded) {
      updateList.push({ _id: cyberdeck.id, system: cyberdeck.system.toObject() });
    }
    if (program?.isOwned && program?.isEmbedded) {
      updateList.push({ _id: program.id, system: program.system.toObject() });
    }
    if (updateList.length > 0) {
      this.actor.updateEmbeddedDocuments("Item", updateList);
    }
  }
}