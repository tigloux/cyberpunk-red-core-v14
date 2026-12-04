import * as CPRRolls from "../../rolls/cpr-rolls.js";
import CPRChat from "../../chat/cpr-chat.js";
import CPRLedger from "../../dialog/cpr-ledger-form.js";
import LOGGER from "../../utils/cpr-logger.js";
import Rules from "../../utils/cpr-rules.js";
import SystemUtils from "../../utils/cpr-systemUtils.js";
import createImageContextMenu from "../../utils/cpr-imageContextMenu.js";
import CPRMod from "../../rolls/cpr-modifiers.js";
import CPRDialog from "../../dialog/cpr-dialog-application.js";
import { ContainerUtils } from "../../item/mixins/cpr-container.js";

const { ActorSheetV2 } = foundry.applications.sheets;
const { HandlebarsApplicationMixin } = foundry.applications.api;
const { TextEditor } = foundry.applications.ux;

/**
 * Base ActorSheetV2 for Cyberpunk RED actor sheets.
 */
export default class CPRActorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  constructor(options = {}) {
    super(options);
    this.collapsedSections = [];
    const collapsedSections = SystemUtils.GetUserSetting(
      "sheetConfig",
      "sheetCollapsedSections",
      this.id
    );
    if (collapsedSections) {
      this.collapsedSections = collapsedSections;
    }
    this.cprContentFilter = "";
  }

  static DEFAULT_OPTIONS = {
    classes: ["cpr", "sheet", "actor"],
    position: {
      width: 800,
      height: "auto",
    },
    window: {
      resizable: true,
    },
    form: {
      submitOnChange: true,
      closeOnSubmit: false,
    },
  };

  static PARTS = {
    sheet: {
      template: "systems/cyberpunk-red-core/templates/actor/cpr-character-sheet.hbs",
      scrollable: [".right-content-section", ".top-pane-gear"],
    },
  };

  /**
   * Configuration des groupes d'onglets pour ApplicationV2 / ActorSheetV2.
   */
  static TABS = {
    right: {
      tabs: [{ id: "skills" }, { id: "gear" }, { id: "cyberware" }, { id: "effects" }],
      initial: "skills",
    },
    bottom: {
      tabs: [{ id: "fight" }, { id: "role" }, { id: "lifepath" }],
      initial: "fight",
    },
  };

  /** @inheritdoc */
  _initializeApplicationOptions(options) {
    const initialized = super._initializeApplicationOptions(options);
    if (game.settings.get(game.system.id, "resizeCPRSheets")) {
      initialized.position.height = 500;
    }
    return initialized;
  }

  /**
   * Prepare context data for ActorSheetV2 rendering.
   * @override
   */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.actor;

    context.actor = actor;
    context.system = actor.system;
    context.items = actor.items;
    context.effects = actor.effects;
    context.editable = this.isEditable;
    context.owner = actor.isOwner;
    context.isGM = game.user.isGM;
    context.isTokenSheet = !!this.token;
    context.options = {
      ...this.options,
      collapsedSections: this.collapsedSections,
      cprContentFilter: this.cprContentFilter,
    };

    context.fightData = {};
    if (actor.type === "mook" || actor.type === "character") {
      context.isHardened = actor.system.derivedStats.isHardened;
      context.fightData.fightOptions = actor.hasItemTypeEquipped("cyberdeck")
        ? "both"
        : "";
      let fightState = actor.getFlag(game.system.id, "fightState");
      if (!fightState || context.fightData.fightOptions !== "both") {
        fightState = "Meatspace";
      }
      context.fightData.fightState = fightState;
      context.fightData.cyberdeck =
        fightState === "Netspace" ? actor.getEquippedCyberdeck() : "";
      context.filteredEffects = await this.prepareActiveEffectCategories();
    }

    const enrichOpts = { async: true, relativeTo: actor };
    context.enrichedHTML = {};
    if (actor.type !== "container") {
      context.enrichedHTML.systemInformationNotes =
        await TextEditor.implementation.enrichHTML(
          actor.system.information.notes ?? "",
          enrichOpts
        );
    }
    if (actor.type === "demon") {
      context.enrichedHTML.systemNotes =
        await TextEditor.implementation.enrichHTML(
          actor.system.notes ?? "",
          enrichOpts
        );
    }
    if (actor.type === "character") {
      const lp = actor.system.lifepath;
      const lpFields = [
        "culturalOrigin",
        "languages",
        "personality",
        "clothingStyle",
        "hairStyle",
        "affectations",
        "valueMost",
        "aboutPeople",
        "valuedPerson",
        "valuedPossession",
        "familyBackground",
        "childhoodEnvironment",
        "familyCrisis",
        "lifeGoals",
        "roleLifepath",
        "friends",
        "tragicLoveAffairs",
        "enemies",
      ];
      for (const field of lpFields) {
        const key = `systemLifepath${field.charAt(0).toUpperCase()}${field.slice(1)}`;
        // eslint-disable-next-line no-await-in-loop
        context.enrichedHTML[key] = await TextEditor.implementation.enrichHTML(
          lp[field] ?? "",
          enrichOpts
        );
      }
    }

    return context;
  }

  /**
   * Prepare Active Effects categorized into permanent, situational, and inactive.
   */
  async prepareActiveEffectCategories() {
    const categories = {
      permanent: {
        type: "permanent",
        label: SystemUtils.Localize(
          "CPR.characterSheet.rightPane.effects.permanent"
        ),
        effects: [],
      },
      situational: {
        type: "situational",
        label: SystemUtils.Localize(
          "CPR.characterSheet.rightPane.effects.situational"
        ),
        effects: [],
      },
      inactive: {
        type: "inactive",
        label: SystemUtils.Localize(
          "CPR.characterSheet.rightPane.effects.inactive"
        ),
        effects: [],
      },
    };

    const setting = game.settings.get(
      game.system.id,
      "displayStatusAsActiveEffects"
    );

    for (const e of this.actor.allApplicableEffects()) {
      const simplifiedEffect = {
        name: e.name,
        sourceName: e.sourceName,
        parentName: e.parent.name,
        uuid: e.uuid,
        img: e.img,
        usage: e.usage,
        system: {
          isSuppressed: e.system.isSuppressed,
        },
        disabled: e.disabled,
      };
      if (
        !(
          typeof e.flags.core !== "undefined" &&
          typeof e.flags.core.statusId !== "undefined"
        ) ||
        setting
      ) {
        if (
          (e.system?.changes?.length ?? 0) === 0 &&
          !e.disabled &&
          !e.system.isSuppressed
        ) {
          categories.permanent.effects.push(simplifiedEffect);
        }

        if (!e.disabled && !e.system.isSuppressed) {
          const situationalMods = CPRMod.getAllModifiers([e]).filter(
            (m) => m.isSituational
          );
          const situationalEffect = foundry.utils.deepClone(simplifiedEffect);
          situationalEffect.changes = situationalMods;
          if (situationalEffect.changes.length > 0) {
            categories.situational.effects.push(situationalEffect);
          }
        }

        if (e.disabled || e.system.isSuppressed) {
          simplifiedEffect.changes = CPRMod.getAllModifiers([e], true);
          categories.inactive.effects.push(simplifiedEffect);
        } else if (CPRMod.getAllModifiers([e]).some((m) => !m.isSituational)) {
          const permanentMods = CPRMod.getAllModifiers([e]).filter(
            (m) => !m.isSituational
          );
          simplifiedEffect.changes = permanentMods;
          categories.permanent.effects.push(simplifiedEffect);
        }
      }
    }

    return categories;
  }

  /** @inheritdoc */
  _configureRenderOptions(options) {
    super._configureRenderOptions(options);
    options.actions ??= {};
  }

  /**
   * Attach native DOM listeners after render.
   * @override
   */
  _onRender(context, options) {
    super._onRender(context, options);
    const html = this.element;

    // Gestion native propre des onglets compatible ApplicationV2 (V13/V14)
    this._actorTabState ??= {};
    html.querySelectorAll("nav[data-group]").forEach((nav, navIndex) => {
      const group = nav.dataset.group;
      const navKey = nav.classList.contains("navtabs-right")
        ? "right"
        : nav.classList.contains("navtabs-bottom")
        ? "bottom"
        : `${group}-${navIndex}`;

      const contentContainer = nav.classList.contains("navtabs-right")
        ? html.querySelector(".right-content-section")
        : nav.classList.contains("navtabs-bottom")
        ? html.querySelector(".bottom-content-section")
        : nav.parentElement?.nextElementSibling || html;

      const activateTab = (tabId) => {
        if (!tabId) return;
        this._actorTabState[navKey] = tabId;
        if (this.constructor.TABS?.[navKey]) {
          this.tabGroups[navKey] = tabId;
        }

        nav.querySelectorAll("[data-tab]").forEach((tabBtn) => {
          tabBtn.classList.toggle("active", tabBtn.dataset.tab === tabId);
        });

        contentContainer?.querySelectorAll(":scope > .tab[data-tab], .tab[data-tab]").forEach((panel) => {
          if (!panel.dataset.group || panel.dataset.group === group) {
            panel.classList.toggle("active", panel.dataset.tab === tabId);
          }
        });
      };

      const initialTab =
        this._actorTabState[navKey] ||
        this.tabGroups[navKey] ||
        this.constructor.TABS?.[navKey]?.initial ||
        nav.querySelector("[data-tab]")?.dataset.tab;

      activateTab(initialTab);

      nav.querySelectorAll("[data-tab]").forEach((tabEl) => {
        tabEl.addEventListener("click", (event) => {
          event.preventDefault();
          activateTab(tabEl.dataset.tab);
        });
      });
    });

    // Make a roll
    html.querySelectorAll(".rollable").forEach((el) => {
      el.addEventListener("click", (event) => this._onRoll(event));
    });

    // Ablate Armor
    html.querySelectorAll(".ablate").forEach((el) => {
      el.addEventListener("click", (event) => this._ablateArmor(event));
    });

    // Track/Untrack armor
    html.querySelectorAll(".armor-current-untrack").forEach((el) => {
      el.addEventListener("click", (event) => this._makeArmorCurrentTrack(event));
    });
    html.querySelectorAll(".armor-current-track").forEach((el) => {
      el.addEventListener("click", (event) => this._makeArmorCurrentUntrack(event));
    });

    // Generic item action
    html.querySelectorAll(".item-action").forEach((el) => {
      el.addEventListener("click", (event) => this._itemAction(event));
    });

    // Read-only item card
    html.querySelectorAll(".item-view").forEach((el) => {
      el.addEventListener("click", (event) => this._renderReadOnlyItemCard(event));
    });

    // Create item in inventory
    html.querySelectorAll(".item-create").forEach((el) => {
      el.addEventListener("click", (event) => this._createInventoryItem(event));
    });

    // Death penalty controls
    html.querySelectorAll(".reset-deathsave-value").forEach((el) => {
      el.addEventListener("click", () => this._resetDeathSave());
    });
    html.querySelectorAll(".increase-deathsave-value").forEach((el) => {
      el.addEventListener("click", () => this._increaseDeathSave());
    });

    // Content filters
    html.querySelectorAll(".filter-contents").forEach((el) => {
      el.addEventListener("keyup", (event) => this._applyContentFilter(event));
    });
    html.querySelectorAll(".reset-content-filter").forEach((el) => {
      el.addEventListener("click", () => this._clearContentFilter());
    });

    // Expand/collapse skill and gear categories
    html.querySelectorAll(".expand-button").forEach((el) => {
      el.addEventListener("click", (event) => this._expandButton(event));
    });

    // Toggle nested installed items
    html.querySelectorAll(".toggle-installed-visibility").forEach((el) => {
      el.addEventListener("click", (event) => this._toggleInstalledVisibility(event));
    });

    // Uninstall single item
    html.querySelectorAll(".uninstall-single-item").forEach((el) => {
      el.addEventListener("click", (event) => this._uninstallSingleItem(event));
    });

    // Show/hide edit and delete buttons on hover
    html.querySelectorAll(".row.item").forEach((row) => {
      row.addEventListener("mouseenter", () => {
        row.querySelectorAll("* > *").forEach((child) => child.classList.add("show"));
      });
      row.addEventListener("mouseleave", () => {
        row.querySelectorAll("* > *").forEach((child) => child.classList.remove("show"));
      });
    });

    // Item Dragging
    html.querySelectorAll(".item").forEach((li) => {
      li.setAttribute("draggable", "true");
      li.addEventListener("dragstart", (ev) => this._onDragItemStart(ev), false);
    });

    // Right-click context menu on Actor's image (isolé pour ne pas bloquer les écouteurs suivants)
    try {
      this._createActorImageContextMenu(html);
    } catch (err) {
      LOGGER.warn("CPR | ContextMenu initialization skipped:", err);
    }

    if (!this.isEditable) return;

    // Image picker support for img[data-edit]
    html.querySelectorAll("img[data-edit]").forEach((img) => {
      img.addEventListener("click", (event) => this._onEditImage(event));
    });

    html.querySelectorAll("input[type=text]").forEach((input) => {
      input.addEventListener("focusin", () => input.select());
    });

    html.querySelectorAll(".item-edit").forEach((el) => {
      el.addEventListener("click", (event) => this._renderItemCard(event));
    });

    html.querySelectorAll(".roll-critical-injury").forEach((el) => {
      el.addEventListener("click", () => this._rollCriticalInjury());
    });

    html.querySelectorAll(".fire-checkbox").forEach((el) => {
      el.addEventListener("click", (event) => this._fireCheckboxToggle(event));
    });

    html.querySelectorAll(".reputation-open-ledger").forEach((el) => {
      el.addEventListener("click", () => this.showLedger("reputation"));
    });
  }

  /**
   * Handle clicking an editable image field via FilePicker.
   */
  async _onEditImage(event) {
    const field = event.currentTarget.dataset.edit || "img";
    const current = foundry.utils.getProperty(this.actor, field);
    const FP = foundry.applications.apps.FilePicker.implementation;
    const fp = new FP({
      type: "image",
      current,
      callback: (path) => this.actor.update({ [field]: path }),
    });
    return fp.browse();
  }

  _expandButton(event) {
    const collapsibleElement =
      event.currentTarget.closest(".collapsible:not(.items-header)") ||
      event.currentTarget.closest(".collapsible");
    if (!collapsibleElement) return;

    const sectionId = event.currentTarget.id;
    const isCollapsed = this.collapsedSections.includes(sectionId);
    if (isCollapsed) {
      this.collapsedSections = this.collapsedSections.filter((s) => s !== sectionId);
    } else if (sectionId) {
      this.collapsedSections.push(sectionId);
    }
    const nowCollapsed = !isCollapsed;

    collapsibleElement.querySelectorAll(".collapse-icon").forEach((icon) => {
      icon.classList.toggle("hide", !nowCollapsed);
    });
    collapsibleElement.querySelectorAll(".expand-icon").forEach((icon) => {
      icon.classList.toggle("hide", nowCollapsed);
    });
    collapsibleElement
      .querySelectorAll(":scope > ol > li.item:not(.favorite)")
      .forEach((li) => {
        li.classList.toggle("hide", nowCollapsed);
      });
  }

  async _toggleInstalledVisibility(event) {
    const itemId = SystemUtils.GetEventDatum(event, "data-item-id");
    const installFlags = this.actor.getFlag(game.system.id, "showInstalled");

    const iconElement = event.currentTarget.querySelector("i");
    if (iconElement) {
      iconElement.classList.toggle("fa-flip-vertical");
    }

    const collapsibleContainer = event.currentTarget.closest(".collapsible");
    const installedRow = collapsibleContainer.querySelector(
      `div[data-items-wrapper-for-parent="${itemId}"]`
    );

    installedRow.classList.toggle("item-hidden");

    installedRow.addEventListener(
      "transitionend",
      async () => {
        if (installFlags) {
          installFlags[itemId] = !installFlags[itemId];
          await this.actor.setFlag(
            game.system.id,
            "showInstalled",
            installFlags
          );
        } else {
          await this.actor.setFlag(game.system.id, "showInstalled", {
            [itemId]: true,
          });
        }
      },
      { once: true }
    );
  }

  async _onRoll(event) {
    event.preventDefault();
    try {
      let rollType = SystemUtils.GetEventDatum(event, "data-roll-type");
      let cprRoll;
      let item = null;
      switch (rollType) {
        case CPRRolls.rollTypes.DEATHSAVE:
        case CPRRolls.rollTypes.FACEDOWN:
        case CPRRolls.rollTypes.STAT: {
          const rollName = SystemUtils.GetEventDatum(event, "data-roll-title");
          cprRoll = this.actor.createRoll(rollType, rollName);
          break;
        }
        case CPRRolls.rollTypes.ROLEABILITY: {
          const itemId = CPRActorSheet._getItemId(event);
          const rollSubType = SystemUtils.GetEventDatum(event, "data-roll-subtype");
          const subRoleName = SystemUtils.GetEventDatum(event, "data-roll-title");
          item = this.actor.items.get(itemId);
          cprRoll = item?.createRoll(rollType, this.actor, { rollSubType, subRoleName });
          break;
        }
        case CPRRolls.rollTypes.SKILL: {
          const itemId = CPRActorSheet._getItemId(event);
          item = this.actor.items.get(itemId);
          cprRoll = item?.createRoll(rollType, this.actor);
          break;
        }
        case CPRRolls.rollTypes.DAMAGE: {
          const itemId = CPRActorSheet._getItemId(event);
          item = this.actor.items.get(itemId);
          const damageType = this._getFireCheckbox(event);
          cprRoll = item?.createRoll(rollType, this.actor, { damageType });
          if (rollType === CPRRolls.rollTypes.AIMED && cprRoll) {
            cprRoll.location =
              this.actor.getFlag(game.system.id, "aimedLocation") || "body";
          }
          break;
        }
        case CPRRolls.rollTypes.ATTACK: {
          const itemId = CPRActorSheet._getItemId(event);
          item = this.actor.items.get(itemId);
          rollType = this._getFireCheckbox(event);
          cprRoll = item?.createRoll(rollType, this.actor);
          break;
        }
        case CPRRolls.rollTypes.INTERFACEABILITY: {
          const interfaceAbility = SystemUtils.GetEventDatum(event, "data-interface-ability");
          const cyberdeckId = SystemUtils.GetEventDatum(event, "data-cyberdeck-id");
          const cyberdeck = this.actor.items.get(cyberdeckId);
          item = cyberdeck;
          const netRoleItem = this.actor.itemTypes.role.find(
            (r) => r.id === this.actor.system.roleInfo.activeNetRole
          );
          if (!netRoleItem) {
            SystemUtils.DisplayMessage(
              "error",
              SystemUtils.Localize("CPR.messages.noNetrunningRoleConfigured")
            );
            return;
          }
          cprRoll = cyberdeck.createRoll(rollType, this.actor, {
            interfaceAbility,
            cyberdeck,
            netRoleItem,
          });
          break;
        }
        case CPRRolls.rollTypes.CYBERDECKPROGRAM: {
          const programId = SystemUtils.GetEventDatum(event, "data-program-id");
          const cyberdeckId = SystemUtils.GetEventDatum(event, "data-cyberdeck-id");
          const executionType = SystemUtils.GetEventDatum(event, "data-execution-type");
          const cyberdeck = this.actor.items.get(cyberdeckId);
          item = cyberdeck;
          const netRoleItem = this.actor.itemTypes.role.find(
            (r) => r.id === this.actor.system.roleInfo.activeNetRole
          );
          if (!netRoleItem) {
            SystemUtils.DisplayMessage(
              "error",
              SystemUtils.Localize("CPR.messages.noNetrunningRoleConfigured")
            );
            return;
          }
          cprRoll = cyberdeck.createRoll(rollType, this.actor, {
            cyberdeckId,
            programId,
            executionType,
            netRoleItem,
          });
          break;
        }
        default:
          console.warn("CPR | Unhandled roll type:", rollType);
      }

      if (!cprRoll) {
        console.warn("CPR | Could not create roll for:", rollType, event.currentTarget);
        return;
      }

      const keepRolling = await cprRoll.handleRollDialog(event, this.actor, item);
      if (!keepRolling) return;

      if (item !== null) {
        cprRoll = await item.confirmRoll(cprRoll);
      }

      await cprRoll.roll();

      if (cprRoll instanceof CPRRolls.CPRDeathSaveRoll) {
        cprRoll.saveResult = this.actor.processDeathSave(cprRoll);
      }

      if (Number.isInteger(cprRoll.luck) && cprRoll.luck > 0) {
        const luckStat = this.actor.system.stats.luck.value;
        this.actor.update({
          "system.stats.luck.value":
            luckStat - (cprRoll.luck > luckStat ? luckStat : cprRoll.luck),
        });
      }

      const token = this.token === null ? null : this.token._id;
      const targetedTokens = SystemUtils.getUserTargetedOrSelected("targeted");

      cprRoll.entityData = {
        actor: this.actor.id,
        token,
        tokens: targetedTokens,
      };
      if (item) {
        cprRoll.entityData.item = item.id;
      }
      CPRChat.RenderRollCard(cprRoll);

      if (cprRoll instanceof CPRRolls.CPRAimedAttackRoll) {
        this.actor.setFlag(game.system.id, "aimedLocation", cprRoll.location);
      }
    } catch (err) {
      console.error("CPR | Error executing roll:", err);
    }
  }

  _getFireCheckbox(event) {
    const weaponID = SystemUtils.GetEventDatum(event, "data-item-id");
    const box = this.actor.getFlag(game.system.id, `firetype-${weaponID}`);
    return box || CPRRolls.rollTypes.ATTACK;
  }

  _increaseDeathSave() {
    this.actor.increaseDeathPenalty();
  }

  _resetDeathSave() {
    this.actor.resetDeathPenalty();
  }

  async _ablateArmor(event) {
    const location = SystemUtils.GetEventDatum(event, "data-location");
    this.actor._ablateArmor(location, 1);
  }

  async _itemAction(event) {
    const item = this.actor.items.get(CPRActorSheet._getItemId(event));
    const actionType = SystemUtils.GetEventDatum(event, "data-action-type");
    if (item) {
      switch (actionType) {
        case "delete": {
          await this._deleteOwnedItem(item);
          break;
        }
        case "ablate-armor": {
          item.ablateArmor();
          break;
        }
        case "favorite": {
          item.toggleFavorite();
          break;
        }
        case "manage-upgrades": {
          await item.sheet._manageInstalledItems("itemUpgrade");
          break;
        }
        case "manage-programs": {
          await item.sheet._manageInstalledItems("program");
          break;
        }
        case "split": {
          this._splitItem(item);
          break;
        }
        case "snort": {
          item.snort();
          break;
        }
        case "install-item": {
          item.install();
          break;
        }
        case "uninstall-item": {
          item.uninstall();
          break;
        }
        case "dv-ruler": {
          if (item.system?.dvTable !== "") {
            await item.doAction(this.actor, event.currentTarget.attributes);
            await this._setDvIconState(item);
          }
          break;
        }
        default: {
          item.doAction(this.actor, event.currentTarget.attributes);
        }
      }
      if (actionType !== "delete") {
        this._updateOwnedItem(item);
      }
    }
  }

  async _setDvIconState(item) {
    const dvGlyphs = this.element.querySelectorAll(".dv-glyph");
    const dvFlag = this.token?.getFlag(game.system.id, "cprDvTable");
    const dvFlagSet = dvFlag?.name !== "";

    dvGlyphs.forEach((glyphNode) => {
      const weaponId = glyphNode.getAttribute("data-item-id");
      if (weaponId === item._id && dvFlagSet) {
        glyphNode.classList.add("dv-active");
      } else {
        glyphNode.classList.remove("dv-active");
      }
    });

    return this.render();
  }

  _makeArmorCurrentTrack(event) {
    const location = SystemUtils.GetEventDatum(event, "data-location");
    const id = SystemUtils.GetEventDatum(event, "data-item-id");
    this.actor.updateTrackedArmor(location, id);
  }

  _makeArmorCurrentUntrack(event) {
    const location = SystemUtils.GetEventDatum(event, "data-location");
    this.actor.updateTrackedArmor(location);
  }

  _updateOwnedItemProp(item, prop, value) {
    if (!item || !prop) return null;
    return this.actor.updateEmbeddedDocuments("Item", [
      { _id: item.id, [prop]: value },
    ]);
  }

  _updateOwnedItem(item) {
    const systemData =
      typeof item.system?.toObject === "function"
        ? item.system.toObject()
        : foundry.utils.deepClone(item.system);
    return this.actor.updateEmbeddedDocuments("Item", [
      { _id: item.id, system: systemData },
    ]);
  }

  _renderItemCard(event) {
    const itemId = CPRActorSheet._getItemId(event);
    const item = this.actor.items.get(itemId);
    if (!item) return;
    if (event.ctrlKey) {
      CPRChat.RenderItemCard(item);
      return;
    }
    if (!event.shiftKey) {
      item.sheet.render({ force: true, editable: true });
    }
  }

  _renderReadOnlyItemCard(event) {
    const itemId = CPRActorSheet._getItemId(event);
    const item = this.actor.items.get(itemId);
    if (!item) return;
    if (event.ctrlKey) {
      CPRChat.RenderItemCard(item);
      return;
    }
    if (!event.shiftKey) {
      item.sheet.render({ force: true, editable: false });
    }
  }

  static _getItemId(event) {
    return (
      event.currentTarget?.dataset?.itemId ||
      event.currentTarget?.closest("[data-item-id]")?.dataset?.itemId ||
      SystemUtils.GetEventDatum(event, "data-item-id")
    );
  }

  static _getObjProp(event) {
    return SystemUtils.GetEventDatum(event, "data-item-prop");
  }

  async _deleteOwnedItem(item, skipConfirm = false) {
    const setting = game.settings.get(game.system.id, "deleteItemConfirmation");
    if (item.system.isInstalled && !skipConfirm) {
      const installedInSlug = item.system.installedIn
        .map((id) => this.actor.items.get(id))
        .filter(Boolean)
        .map((i) => i.name)
        .reduce((accumulator, name) => `${accumulator}, ${name}`);
      const dialogMessage = `${SystemUtils.Localize(
        "CPR.dialog.deleteInstalledConfirmation.message"
      )} ${installedInSlug}`;

      const confirmDelete = await CPRDialog.showDialog(
        { dialogMessage },
        {
          title: SystemUtils.Localize(
            "CPR.dialog.deleteInstalledConfirmation.title"
          ),
        }
      ).catch((err) => LOGGER.debug(err));

      if (!confirmDelete) return;
    } else if (setting && !skipConfirm) {
      const dialogMessage = `${SystemUtils.Localize(
        "CPR.dialog.deleteConfirmation.message"
      )} ${item.name}?`;

      const confirmDelete = await CPRDialog.showDialog(
        { dialogMessage },
        { title: SystemUtils.Localize("CPR.dialog.deleteConfirmation.title") }
      ).catch((err) => LOGGER.debug(err));

      if (!confirmDelete) return;
    }

    if (item.type === "armor" && this.actor.type !== "container") {
      if (item.system.isTracked) {
        if (item.system.isHeadLocation) {
          this.actor.updateTrackedArmor("head");
        } else if (item.system.isBodyLocation) {
          this.actor.updateTrackedArmor("body");
        } else if (item.system.isShield) {
          this.actor.updateTrackedArmor("shield");
        }
      }
    }

    if (item.type === "cyberdeck") {
      const programs = item.system.installedPrograms;
      const updateList = [];
      programs.forEach((p) => {
        const program = this.actor.items.get(p.id);
        if (program) {
          updateList.push({
            _id: program._id,
            "system.isRezzed": false,
          });
        }
      });
      await this.actor.updateEmbeddedDocuments("Item", updateList);
    }

    let deleteInstalled = false;
    let deleteList = [item.id];
    if (item.system.hasInstalled) {
      const formData = await ContainerUtils.confirmContainerDelete(item);
      if (!formData) return;
      deleteInstalled = formData.deleteInstalled;
      if (deleteInstalled) {
        const deleteItems = item
          .recursiveGetAllInstalledItems()
          .map((i) => i.id);
        deleteList = deleteList.concat(deleteItems);
      }
    }

    await this.actor.deleteEmbeddedDocuments("Item", deleteList, {
      deleteInstalled,
    });
  }

  async _fireCheckboxToggle(event) {
    const weaponID = SystemUtils.GetEventDatum(event, "data-item-id");
    const firemode = SystemUtils.GetEventDatum(event, "data-fire-mode");
    const flag = foundry.utils.getProperty(
      this.actor,
      `flags.${game.system.id}.firetype-${weaponID}`
    );
    if (this.token !== null && firemode === "autofire") {
      const weaponDvTable = this.actor.items.get(weaponID)?.system.dvTable;
      const currentDvTable =
        weaponDvTable === ""
          ? foundry.utils.getProperty(this.token, "flags.cprDvTable")
          : weaponDvTable;
      if (typeof currentDvTable !== "undefined") {
        const dvTable = currentDvTable.replace(" (Autofire)", "");
        const dvTables = await SystemUtils.GetDvTables();
        const afTable = dvTables.filter(
          (table) =>
            table.name.includes(dvTable) && table.name.includes("Autofire")
        );
        let newDvTable = currentDvTable;
        if (afTable.length > 0) {
          newDvTable = flag === firemode ? dvTable : afTable[0];
        }
        await this.token.update({ "flags.cprDvTable": newDvTable });
      }
    }
    if (flag === firemode) {
      await this.actor.unsetFlag(game.system.id, `firetype-${weaponID}`);
    } else {
      await this.actor.setFlag(
        game.system.id,
        `firetype-${weaponID}`,
        firemode
      );
    }
  }

  static async _setCriticalInjuryTable(tableSetting) {
    const critInjuryTables = await SystemUtils.GetCompendiumDocs(tableSetting);
    const tableNames = critInjuryTables.map((t) => t.name).sort();
    const currentTable = 0;

    const formData = await CPRDialog.showDialog(
      { tableNames, currentTable },
      {
        title: SystemUtils.Localize(
          "CPR.dialog.rollCriticalInjury.criticalinjurytitleprompt"
        ),
        template: `systems/${game.system.id}/templates/dialog/cpr-roll-critical-injury-prompt.hbs`,
      }
    ).catch((err) => LOGGER.debug(err));
    if (formData === undefined) return undefined;
    return tableNames[formData.currentTable];
  }

  async _rollCriticalInjury() {
    const tableSetting = game.settings.get(
      game.system.id,
      "criticalInjuryRollTableCompendium"
    );
    const tableName = await CPRActorSheet._setCriticalInjuryTable(tableSetting);
    if (tableName === undefined) return;
    const rollTable = await SystemUtils.GetCompendiumDoc(
      tableSetting,
      tableName
    );
    const injuryCompName = SystemUtils.GetCompendiumIdByLabel(tableName);
    this._drawCriticalInjuryTable(rollTable, injuryCompName, 0);
  }

  async _drawCriticalInjuryTable(table, injuryCompName, iteration) {
    const dupeSetting = game.settings.get(
      game.system.id,
      "preventDuplicateCriticalInjuries"
    );

    if (iteration > 1000) {
      SystemUtils.DisplayMessage(
        "error",
        SystemUtils.Localize("CPR.messages.criticalInjuryDuplicateLoopWarning")
      );
      return;
    }

    const getResultLabel = (r) =>
      (r?.name || r?.description || r?.text || "")
        .replace(/<[^>]*>/g, "")
        .trim();

    let hurts = 0;
    for (const injury of table.results) {
      const resultName = getResultLabel(injury);
      if (
        this.actor.itemTypes.criticalInjury.filter(
          (i) => i.name === resultName
        ).length > 0
      ) {
        hurts += 1;
      } else {
        break;
      }
    }
    if (hurts === table.results.size && dupeSetting === "reroll") {
      SystemUtils.DisplayMessage(
        "warn",
        SystemUtils.Localize("CPR.messages.criticalInjuryDuplicateAllWarning")
      );
      return;
    }

    table.draw({ displayChat: false }).then(async (res) => {
      if (res.results.length !== 1) return;
      const drawn = res.results[0];
      const injuryName = getResultLabel(drawn);
      const injury = drawn.documentUuid
        ? await fromUuid(drawn.documentUuid)
        : await SystemUtils.GetCompendiumDoc(injuryCompName, injuryName);
      if (!injury) {
        SystemUtils.DisplayMessage(
          "warn",
          SystemUtils.Localize(
            "CPR.dialog.rollCriticalInjury.criticalInjuryNoneWarning"
          )
        );
        return;
      }

      if (
        this.actor.itemTypes.criticalInjury.find((i) => i.name === injuryName)
      ) {
        if (dupeSetting === "reroll") {
          await this._drawCriticalInjuryTable(
            table,
            injuryCompName,
            iteration + 1
          );
          return;
        }
        if (dupeSetting === "warn") {
          SystemUtils.DisplayMessage(
            "warn",
            SystemUtils.Localize("CPR.messages.criticalInjuryDuplicateWarning")
          );
        }
      }

      const cprItemData = {
        name: injury.name,
        type: injury.type,
        img: injury.img,
        system: foundry.utils.deepClone(injury.system),
        effects: foundry.utils.deepClone(injury.effects),
      };
      const result = await this.actor.createEmbeddedDocuments("Item", [
        cprItemData,
      ]);
      const cprRoll = new CPRRolls.CPRTableRoll(
        injury.name,
        res.roll,
        `systems/${game.system.id}/templates/chat/cpr-critical-injury-rollcard.hbs`
      );

      cprRoll.rollCardExtraArgs.tableName = table.name;
      cprRoll.rollCardExtraArgs.itemName = result[0].name;
      cprRoll.rollCardExtraArgs.itemImg = result[0].img;
      if (this.token) {
        cprRoll.entityData = {
          actor: this.actor.id,
          token: this.token.id,
          item: injury.name,
          comp: injuryCompName,
        };
      } else {
        cprRoll.entityData = {
          actor: this.actor.id,
          item: injury.name,
          comp: injuryCompName,
        };
      }
      CPRChat.RenderRollCard(cprRoll);
    });
  }

  _listEbRecords() {
    return this.actor.listRecords("wealth");
  }

  _clearEbRecords() {
    return this.actor.clearLedger("wealth");
  }

  _setLedger(ledgerName, value, reason) {
    LOGGER.debug(`setting ${ledgerName} to ${value}`);
    return this.actor.setLedgerProperty(ledgerName, value, reason);
  }

  _gainLedger(ledgerName, value, reason) {
    return this.actor.deltaLedgerProperty(ledgerName, value, reason);
  }

  _loseLedger(ledgerName, value, reason) {
    const resultantValue = this.actor.system[ledgerName].value - value;
    let rulesWarning = "";
    switch (ledgerName) {
      case "improvementPoints":
        rulesWarning = "CPR.messages.warningNotEnoughIp";
        break;
      case "wealth":
        rulesWarning = "CPR.messages.warningNotEnoughEb";
        break;
      case "reputation":
        rulesWarning = "CPR.messages.warningNotEnoughReputation";
        break;
      default:
        break;
    }
    Rules.lawyer(resultantValue > 0, rulesWarning);
    const tempVal = value > 0 ? -value : value;
    return this.actor.deltaLedgerProperty(ledgerName, tempVal, reason);
  }

  async showLedger(prop) {
    if (this.actor.isLedgerProperty(prop)) {
      await CPRLedger.showDialog(this.actor, prop).catch((err) =>
        LOGGER.debug(err)
      );
    } else {
      SystemUtils.DisplayMessage(
        "error",
        SystemUtils.Localize("CPR.messages.ledgerErrorIsNoLedger")
      );
    }
  }

  _listIpRecords() {
    return this.actor.listRecords("improvementPoints");
  }

  _clearIpRecords() {
    return this.actor.clearLedger("improvementPoints");
  }

  _onDragItemStart(event) {
    const itemId = SystemUtils.GetEventDatum(event, "data-item-id");
    const item = this.actor.getEmbeddedDocument("Item", itemId);
    const tokenId = this.token === null ? null : this.token.id;
    event.dataTransfer.setData(
      "text/plain",
      JSON.stringify({
        type: "Item",
        uuid: item.uuid,
        system: {
          actorId: this.actor._id,
          tokenId,
          data: item,
          root: SystemUtils.GetEventDatum(event, "root"),
        },
      })
    );
  }

  /** @override */
  async _onDrop(event) {
    const dragData = TextEditor.implementation.getDragEventData(event);
    return dragData.type === "Item"
      ? this._cprOnItemDrop(event)
      : super._onDrop(event);
  }

  async _cprOnItemDrop(event) {
    const dragData = TextEditor.implementation.getDragEventData(event);
    let sourceActor;
    const sourceItem = await fromUuid(dragData.uuid);
    if (!sourceItem) return;

    if (sourceItem.type === "cyberware" && sourceItem.system?.isInstalled) {
      SystemUtils.DisplayMessage(
        "error",
        SystemUtils.Localize("CPR.messages.tradeDragInstalledCyberwareError")
      );
      return;
    }
    const transferItem =
      dragData.system && dragData.system.actorId !== undefined;
    if (transferItem) {
      sourceActor = Object.keys(game.actors.tokens).includes(
        dragData.system.tokenId
      )
        ? game.actors.tokens[dragData.system.tokenId]
        : game.actors.find((a) => a.id === dragData.system.actorId);
      if (sourceActor?.type === "container" && !game.user.isGM) {
        SystemUtils.DisplayMessage(
          "warn",
          SystemUtils.Localize("CPR.messages.tradeDragOutWarn")
        );
        return;
      }
      if (sourceActor) {
        if (sourceActor._id === this.actor._id) return;

        if (
          sourceItem.system.core === true ||
          (sourceItem.system.type === "cyberware" &&
            sourceItem.system.isInstalled)
        ) {
          SystemUtils.DisplayMessage(
            "error",
            SystemUtils.Localize("CPR.messages.cannotDropInstalledCyberware")
          );
          return;
        }
      }
    }

    const deleteList = transferItem ? [sourceItem._id] : [];
    const containerTypes = SystemUtils.getDocTypesFromMixin("container");

    const dropped = await super._onDrop(event);
    const newItem = Array.isArray(dropped) ? dropped[0] : dropped;

    if (
      newItem &&
      containerTypes.includes(sourceItem.type) &&
      sourceItem.isOwned &&
      sourceItem.system.hasInstalled
    ) {
      const deleteItemList = sourceItem.recursiveGetAllInstalledItems();
      for (const item of deleteItemList) {
        if (item.type !== "ammo") deleteList.push(item._id);
        if (item.type === "ammo" && item.system.amount === 0)
          deleteList.push(item._id);
      }
    }

    if (newItem && transferItem && sourceActor) {
      await sourceActor.deleteEmbeddedDocuments("Item", deleteList, {
        unloadAmmo: false,
        deleteInstalled: true,
      });
    }
  }

  async _splitItem(item) {
    if (item.system.installedUpgrades?.length !== 0) {
      SystemUtils.DisplayMessage(
        "warn",
        SystemUtils.Format("CPR.dialog.splitItem.warningUpgrade")
      );
    }

    const dialogData = {
      header: SystemUtils.Format("CPR.dialog.splitItem.text", {
        amount: item.system.amount,
        itemName: item.name,
      }),
      splitAmount: Math.ceil(item.system.amount / 2),
    };

    const formData = await CPRDialog.showDialog(dialogData, {
      title: SystemUtils.Localize("CPR.dialog.splitItem.title"),
      template: `systems/${game.system.id}/templates/dialog/cpr-split-item-prompt.hbs`,
    }).catch((err) => LOGGER.debug(err));
    if (formData === undefined) return;

    const oldAmount = parseInt(item.system.amount, 10);
    if (formData.splitAmount <= 0 || formData.splitAmount >= oldAmount) {
      const warningMessage = SystemUtils.Format(
        "CPR.dialog.splitItem.warningAmount",
        {
          amountSplit: formData.splitAmount,
          amountOld: oldAmount,
          itemName: item.name,
        }
      );
      SystemUtils.DisplayMessage("warn", warningMessage);
      return;
    }
    const newAmount = oldAmount - formData.splitAmount;
    const cprNewItemData = foundry.utils.deepClone(item.system);
    cprNewItemData.amount = formData.splitAmount;
    delete cprNewItemData._id;
    const cprNewItemEffects = foundry.utils.deepClone(item.effects);
    delete cprNewItemEffects._id;
    await this.actor.updateEmbeddedDocuments("Item", [
      { _id: item.id, "system.amount": newAmount },
    ]);
    await this.actor.createEmbeddedDocuments("Item", [
      {
        name: item.name,
        type: item.type,
        img: item.img,
        system: cprNewItemData,
        effects: cprNewItemEffects,
      },
    ]);
  }

  _createActorImageContextMenu(html) {
    return createImageContextMenu(html, ".image-block", this.actor);
  }

  async _applyContentFilter(event) {
    const filterValue = event.currentTarget.value;
    this.cprContentFilter = filterValue;
    await this.render();
    const input = this.element.querySelector(".filter-contents");
    if (input) {
      input.focus();
      input.value = "";
      input.value = filterValue;
    }
  }

  async _clearContentFilter() {
    if (this.cprContentFilter) {
      this.cprContentFilter = "";
      await this.render();
    }
  }

  async _createInventoryItem(event) {
    const itemType = SystemUtils.GetEventDatum(event, "data-item-type");
    const itemString = `TYPES.Item.${itemType}`;
    const itemName = SystemUtils.Format("CPR.actorSheets.commonActions.new", {
      item: SystemUtils.Localize(itemString),
    });
    const itemImage = SystemUtils.GetDefaultImage("Item", itemType);
    const itemData = { img: itemImage, name: itemName, type: itemType };
    await this.actor.createEmbeddedDocuments("Item", [itemData]);
  }

  async _uninstallSingleItem(event) {
    const installedItemId = SystemUtils.GetEventDatum(event, "data-item-id");
    const installedItem = this.actor.items.get(installedItemId);
    const containerId = SystemUtils.GetEventDatum(event, "data-direct-parent");
    const container = this.actor.items.get(containerId);

    return container
      ? installedItem.uninstall({ providedContainers: [container] })
      : installedItem.uninstall();
  }
}