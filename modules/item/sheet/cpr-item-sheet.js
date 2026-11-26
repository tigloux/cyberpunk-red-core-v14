import LOGGER from "../../utils/cpr-logger.js";
import CPR from "../../system/config.js";
import { CPRRoll } from "../../rolls/cpr-rolls.js";
import SystemUtils from "../../utils/cpr-systemUtils.js";
import SelectRoleBonuses from "../../dialog/cpr-select-role-bonuses-prompt.js";
import createImageContextMenu from "../../utils/cpr-imageContextMenu.js";
import CPRDialog from "../../dialog/cpr-dialog-application.js";
import RoleAbilitySchema from "../../datamodels/item/components/role-ability-schema.js";

const { ItemSheetV2 } = foundry.applications.sheets;
const { HandlebarsApplicationMixin } = foundry.applications.api;
const { TextEditor } = foundry.applications.ux;

/**
 * Extend ItemSheetV2 for Cyberpunk RED items.
 */
export default class CPRItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["cpr", "sheet", "item"],
    position: {
      width: 715,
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
      template: "systems/cyberpunk-red-core/templates/item/cpr-item-sheet.hbs",
      scrollable: [".item-bottom-content-section"],
    },
  };

  static TABS = {
    primary: {
      tabs: [
        { id: "item-description" },
        { id: "item-settings" },
        { id: "item-effects" },
      ],
      initial: "item-description",
    },
  };

  /** @inheritdoc */
  _initializeApplicationOptions(options) {
    const initialized = super._initializeApplicationOptions(options);
    if (game.settings.get(game.system.id, "resizeCPRSheets")) {
      initialized.position.height = 400;
    }
    if (initialized.document?.type) {
      initialized.classes = [...initialized.classes, initialized.document.type];
    }
    return initialized;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const item = this.item;

    context.item = item;
    context.system = item.system;
    context.effects = item.effects;
    context.editable = this.isEditable;
    context.owner = item.isOwner;
    context.isGM = game.user.isGM;

    const itemType = item.type;
    const mixins = SystemUtils.getMixins(itemType);

    if (itemType === "role" || mixins.includes("attackable")) {
      if (item.isOwned && item.actor?.type !== "container") {
        context.relativeSkills = item.actor.itemTypes.skill;
        context.relativeAmmo = item.actor.itemTypes.ammo;
      } else {
        const coreSkills = await SystemUtils.GetCoreSkills();
        const worldSkills = game.items.filter((i) => i.type === "skill");
        context.relativeSkills = coreSkills.concat(worldSkills);
      }
    }

    if (mixins.includes("attackable")) {
      context.dvTableNames = await CPRItemSheet._getWeaponDVSelectOptions();
      context.weaponSkillSelectOptions =
        CPRItemSheet._getWeaponSkillSelectOptions(context.relativeSkills);
    }

    if (mixins.includes("effects")) {
      context.effectNames = item.getEffectNames();
      context.effectNames.push({
        label: SystemUtils.Localize("CPR.itemSheet.effects.none"),
        value: "none",
      });

      context.allowedUsages =
        item.system.allowedUsage &&
        item.system.allowedUsage.map((use) => ({
          value: use,
          label: CPR.effectUses[use],
        }));
    }

    if (itemType === "itemUpgrade") {
      const { upgradableSelectOptions, upgradableSheetData } =
        CPRItemSheet._getItemUpgradeData(item);
      context.upgradableTypes = upgradableSelectOptions;
      context.upgradableDataPoints = upgradableSheetData;
    }

    if (itemType === "role") {
      context.selectOptions = CPRItemSheet._getRoleSelectOptions(
        context.relativeSkills
      );
    }

    context.enrichedHTMLDescription =
      await TextEditor.implementation.enrichHTML(
        item.system.description?.value ?? "",
        { async: true, relativeTo: item }
      );

    return context;
  }

  static async _getWeaponDVSelectOptions() {
    const dvTablesNames = (await SystemUtils.GetDvTables()).map((t) => ({
      value: t.name,
      label: t.name,
    }));
    return [
      {
        value: "",
        label: SystemUtils.Localize("CPR.global.generic.notApplicable"),
      },
      ...dvTablesNames,
    ];
  }

  static _getWeaponSkillSelectOptions(skillsList) {
    const options = [];
    Object.entries(CPR.skillCategoriesForWeapons).forEach(([k, v]) => {
      const optionGroup = SystemUtils.Localize(v);
      const skillByCategory = skillsList.filter((s) => k === s.system.category);
      skillByCategory.forEach((s) => {
        options.push({
          value: s.name,
          label: s.name,
          group: optionGroup,
        });
      });
    });
    return options;
  }

  static _getRoleSelectOptions(skillList, { includeMultiplier = false } = {}) {
    const optionGroups = {
      specialOptions: SystemUtils.Localize(
        "CPR.dialog.createEditRoleAbility.specialOptions"
      ),
      list: SystemUtils.Localize("CPR.dialog.createEditRoleAbility.skillList"),
    };
    const skillOptions = [
      ...Object.entries(CPR.roleSpecialOptions).map(([k, v]) => ({
        value: k,
        label: SystemUtils.Localize(v),
        group: optionGroups.specialOptions,
      })),
      ...skillList.map((s) => ({
        value: s.name,
        label: s.name,
        group: optionGroups.list,
      })),
    ];
    const statOptions = [
      {
        value: "--",
        label: SystemUtils.Localize("CPR.global.generic.notApplicable"),
        group: optionGroups.specialOptions,
      },
      ...Object.entries(CPR.statList).map(([k, v]) => ({
        value: k,
        label: SystemUtils.Localize(v),
        group: optionGroups.list,
      })),
    ];

    const selectOptions = { statOptions, skillOptions };
    if (includeMultiplier) {
      selectOptions.multiplierOptions = [0.25, 0.5, 1, 2].map((v) => ({
        value: v,
      }));
    }
    return selectOptions;
  }

  static _getItemUpgradeData(item) {
    const upgradableTypes = SystemUtils.getDocTypesFromMixin("upgradable");
    const upgradableSelectOptions = upgradableTypes.map((type) => ({
      value: type,
      label: CPR.objectTypes[type],
    }));
    const upgradeType = item.system.type;
    const upgradableConfigData = CPR.upgradableDataPoints[upgradeType];
    const dataPointModTypes =
      CPR.upgradableDataPoints.upgradeConfig.configurableTypes;
    const upgradableSheetData = [];
    /* eslint-disable no-continue */
    for (const [key, value] of Object.entries(upgradableConfigData)) {
      const omitDataPoint = !Object.keys(dataPointModTypes).includes(value.type);
      if (omitDataPoint) continue;

      const modData = item.system.modifiers[key];
      const dataPoint = {
        key,
        localization: value.localization,
        selectOptions: foundry.utils.deepClone(dataPointModTypes),
        modData,
        disableSituational: typeof value.isSituational === "undefined",
        disableOnByDefault: !modData.isSituational,
      };
      if (upgradeType === "clothing") delete dataPoint.selectOptions.override;
      upgradableSheetData.push(dataPoint);
    }
    /* eslint-enable no-continue */

    return { upgradableSelectOptions, upgradableSheetData };
  }

  /**
   * Attach native DOM listeners after render.
   * @override
   */
  _onRender(context, options) {
    super._onRender(context, options);
    const html = this.element;

    // Bind primary tab navigation
    html.querySelectorAll("nav[data-group]").forEach((nav) => {
      const group = nav.dataset.group;
      const activateTab = (tabId) => {
        if (!tabId) return;
        this.tabGroups[group] = tabId;
        nav.querySelectorAll("[data-tab]").forEach((el) => {
          el.classList.toggle("active", el.dataset.tab === tabId);
        });
        html
          .querySelectorAll(`.tab[data-tab]`)
          .forEach((panel) => {
            if (!panel.dataset.group || panel.dataset.group === group) {
              panel.classList.toggle("active", panel.dataset.tab === tabId);
            }
          });
      };

      const initialTab =
        this.tabGroups[group] ||
        nav.querySelector("[data-tab]")?.dataset.tab;
      activateTab(initialTab);

      nav.querySelectorAll("[data-tab]").forEach((tabEl) => {
        tabEl.addEventListener("click", (event) => {
          event.preventDefault();
          activateTab(tabEl.dataset.tab);
        });
      });
    });

    // Set up right-click context menu on Item's image
    this._createItemImageContextMenu(html);

    if (!this.isEditable) return;

    html.querySelectorAll("img[data-edit]").forEach((img) => {
      img.addEventListener("click", (event) => this._onEditImage(event));
    });

    html.querySelectorAll("input[type=text]").forEach((input) => {
      input.addEventListener("focusin", () => input.select());
    });

    html.querySelectorAll(".item-checkbox").forEach((el) => {
      el.addEventListener("click", (event) => this._itemCheckboxToggle(event));
    });

    html.querySelectorAll(".item-multi-option").forEach((el) => {
      el.addEventListener("click", (event) => this._itemMultiOption(event));
    });

    html.querySelectorAll(".select-compatible-ammo").forEach((el) => {
      el.addEventListener("click", () => this._selectCompatibleAmmo());
    });

    html.querySelectorAll(".netarch-level-action").forEach((el) => {
      el.addEventListener("click", (event) => this._netarchLevelAction(event));
    });

    html.querySelectorAll(".netarch-roll-level").forEach((el) => {
      el.addEventListener("click", () => this._netarchGenerateFromTables());
    });

    html.querySelectorAll(".role-ability-action").forEach((el) => {
      el.addEventListener("click", (event) => this._roleAbilityAction(event));
    });

    html.querySelectorAll(".select-role-bonuses").forEach((el) => {
      el.addEventListener("click", (event) => this._selectRoleBonuses(event));
    });

    html.querySelectorAll(".manage-installed-programs").forEach((el) => {
      el.addEventListener("click", () => this._manageInstalledItems("program"));
    });

    html.querySelectorAll(".manage-installed-upgrades").forEach((el) => {
      el.addEventListener("click", () =>
        this._manageInstalledItems("itemUpgrade")
      );
    });

    html.querySelectorAll(".manage-installed-items").forEach((el) => {
      el.addEventListener("click", () => this._manageInstalledItems());
    });

    html.querySelectorAll(".uninstall-single-item").forEach((el) => {
      el.addEventListener("click", (event) => this._uninstallSingleItem(event));
    });

    html.querySelectorAll(".item-view").forEach((el) => {
      el.addEventListener("click", (event) =>
        this._renderReadOnlyItemCard(event)
      );
    });

    html.querySelectorAll(".manage-installable-types").forEach((el) => {
      el.addEventListener("click", (event) =>
        this._manageInstallableTypes(event)
      );
    });

    html.querySelectorAll(".netarch-generate-auto").forEach((el) => {
      el.addEventListener("click", () => {
        if (game.user.isGM) {
          this.item._generateNetarchScene();
        } else {
          SystemUtils.DisplayMessage(
            "error",
            SystemUtils.Localize("CPR.netArchitecture.generation.noGMError")
          );
        }
      });
    });

    html.querySelectorAll(".netarch-generate-custom").forEach((el) => {
      el.addEventListener("click", () => {
        if (game.user.isGM) {
          this.item._customize();
        } else {
          SystemUtils.DisplayMessage(
            "error",
            SystemUtils.Localize("CPR.netArchitecture.generation.noGMError")
          );
        }
      });
    });

    html.querySelectorAll(".netarch-item-link").forEach((el) => {
      el.addEventListener("click", (event) => this._openItemFromId(event));
    });

    html.querySelectorAll(".effect-control").forEach((el) => {
      el.addEventListener("click", (event) => this.item.manageEffects(event));
    });

    html.querySelectorAll(".set-usage").forEach((el) => {
      el.addEventListener("change", (event) => this._setUsage(event));
    });
  }

  async _onEditImage(event) {
    const field = event.currentTarget.dataset.edit || "img";
    const current = foundry.utils.getProperty(this.item, field);
    const FP = foundry.applications.apps.FilePicker.implementation;
    const fp = new FP({
      type: "image",
      current,
      callback: (path) => this.item.update({ [field]: path }),
    });
    return fp.browse();
  }

  _itemCheckboxToggle(event) {
    const target = SystemUtils.GetEventDatum(event, "data-target");
    if (!target) return;
    const value = !foundry.utils.getProperty(this.item, target);
    if (target === "system.concealable.concealable") {
      this.item.setConcealable(value);
    } else if (foundry.utils.hasProperty(this.item, target)) {
      this.item.update({ [target]: value });
      LOGGER.log(`Item ${this.item.id} ${target} set to ${value}`);
    }
  }

  async _itemMultiOption(event) {
    const multiSelectParent = event.currentTarget.closest(".item-multi-select");
    const target = multiSelectParent?.getAttribute("data-target");
    const value = SystemUtils.GetEventDatum(event, "data-value");
    if (target && foundry.utils.hasProperty(this.item, target)) {
      const current = foundry.utils.getProperty(this.item, target);
      const prop = Array.isArray(current) ? [...current] : [];
      if (prop.includes(value)) {
        prop.splice(prop.indexOf(value), 1);
      } else {
        prop.push(value);
      }
      await this.item.update({ [target]: prop });
    }
  }

  async _selectCompatibleAmmo() {
    const cprItemData = this.item.system;
    let formData = {
      header: SystemUtils.Format(
        "CPR.dialog.selectCompatibleAmmo.selectCompatibleAmmo",
        { name: this.item.name }
      ),
      selectedAmmo: cprItemData.ammoVariety,
    };
    formData = await CPRDialog.showDialog(formData, {
      title: SystemUtils.Localize("CPR.dialog.selectCompatibleAmmo.title"),
      template: `systems/${game.system.id}/templates/dialog/cpr-select-compatible-ammo-prompt.hbs`,
    }).catch((err) => LOGGER.debug(err));
    if (formData === undefined) return;
    if (formData.selectedAmmo) {
      const filteredSelectedAmmo = formData.selectedAmmo.filter((a) => a);
      await this.item.setCompatibleAmmo(filteredSelectedAmmo);
    }
  }

  async _selectRoleBonuses(event) {
    const cprRoleData = foundry.utils.deepClone(this.item.system);
    const roleType = SystemUtils.GetEventDatum(event, "data-role-type");
    const coreSkills = await SystemUtils.GetCoreSkills();
    const customSkills = game.items.filter((i) => i.type === "skill");
    const allSkills = this.item.isOwned
      ? this.actor.itemTypes.skill
      : coreSkills
          .concat(customSkills)
          .sort((a, b) => (a.name > b.name ? 1 : -1));
    const sortedAllSkills = SystemUtils.SortItemListByName(allSkills);

    const subRoleName = SystemUtils.GetEventDatum(event, "data-ability-name");
    const subRole = cprRoleData.abilities.find((a) => a.name === subRoleName);
    const abilityData = subRole || cprRoleData;

    let dialogData = {
      skillList: sortedAllSkills,
      roleData: abilityData,
    };

    dialogData = await SelectRoleBonuses.showDialog(dialogData).catch((err) =>
      LOGGER.debug(err)
    );
    if (dialogData === undefined) return;

    if (roleType === "mainRole") {
      this.item.update({ system: dialogData.roleData });
    } else {
      foundry.utils.mergeObject(
        cprRoleData.abilities.find((a) => a.name === subRole.name),
        dialogData.subRole
      );
      this.item.update({ "system.abilities": cprRoleData.abilities });
    }
  }

  async _netarchGenerateFromTables() {
    const formData = await CPRDialog.showDialog(
      {},
      {
        title: SystemUtils.Localize(
          "CPR.dialog.netArchitectureRolltableSelection.title"
        ),
        template: `systems/${game.system.id}/templates/dialog/cpr-netarch-rolltable-generation-prompt.hbs`,
      }
    ).catch((err) => LOGGER.debug(err));
    if (formData === undefined) return;

    const tableSetting = game.settings.get(
      game.system.id,
      "netArchRollTableCompendium"
    );
    const lobby = await SystemUtils.GetCompendiumDoc(
      tableSetting,
      "First Two Floors (The Lobby)"
    );
    const other = await SystemUtils.GetCompendiumDoc(
      tableSetting,
      "All Other Floors (".concat(formData.difficulty.capitalize(), ")")
    );
    const numberOfFloorsRoll = new CPRRoll(
      SystemUtils.Localize("CPR.rolls.roll"),
      "3d6"
    );
    await numberOfFloorsRoll.roll();
    const numberOfFloors = numberOfFloorsRoll.resultTotal;
    const branchCheck = new CPRRoll(
      SystemUtils.Localize("CPR.rolls.roll"),
      "1d10"
    );
    await branchCheck.roll();
    let branchCounter = 0;
    while (branchCheck.initialRoll >= 7) {
      branchCounter += 1;
      if (branchCounter > 7) break;
      // eslint-disable-next-line no-await-in-loop
      await branchCheck.roll();
    }
    let floors = await this._netarchDrawFromTableCustom(lobby, 2);
    if (numberOfFloors > 2) {
      floors = floors.concat(
        await this._netarchDrawFromTableCustom(other, numberOfFloors - 2)
      );
    }
    const prop = [];
    let index = 0;
    let floorIndex = 1;
    let minfloorIndexbranch = 3;
    let branch = "a";
    floors.forEach((floor) => {
      const resultObj = floor.results[0];
      const resultText =
        resultObj?.description ?? resultObj?.name ?? resultObj?.text ?? "";

      let content = "CPR.global.programClass.blackice";
      if (resultText.match("^Password")) {
        content = "CPR.netArchitecture.floor.options.password";
      }
      if (resultText.match("^File")) {
        content = "CPR.netArchitecture.floor.options.file";
      }
      if (resultText.match("^Control Node")) {
        content = "CPR.netArchitecture.floor.options.controlnode";
      }
      let dv = "N/A";
      const dvRegex = /DV([0-9]+)/g;
      const match = dvRegex.exec(resultText);
      if (match !== null && match.length > 1) {
        [, dv] = match;
      }
      let blackice = "--";
      if (content.match("blackice")) {
        const biKey = resultText.toLowerCase();
        if (biKey) {
          blackice = `CPR.netArchitecture.floor.options.blackIce.${biKey}`;
        }
      }
      if (
        branchCounter > 0 &&
        floorIndex > minfloorIndexbranch &&
        floorIndex > numberOfFloors / (branchCounter + 1) &&
        index !== numberOfFloors - 1
      ) {
        floorIndex = minfloorIndexbranch;
        minfloorIndexbranch += 1;
        branch = String.fromCharCode(branch.charCodeAt() + 1);
        branchCounter -= 1;
      }
      prop.push({
        index,
        floor: floorIndex.toString(),
        branch,
        dv,
        content,
        blackice,
        description: "Roll ".concat(
          floor.roll.total.toString(),
          ": ",
          resultText
        ),
      });
      index += 1;
      floorIndex += 1;
    });
    const cprItemData = foundry.utils.deepClone(this.item.system);
    foundry.utils.setProperty(cprItemData, "floors", prop);
    this.item.update({ system: cprItemData });
  }

  // eslint-disable-next-line class-methods-use-this
  async _netarchDrawFromTableCustom(table, number) {
    let abortCounter = 0;
    const drawDuplicatesRegex = "^File|^Control Node";
    const drawnNumbers = [];
    const drawnResults = [];
    while (drawnResults.length < number) {
      // eslint-disable-next-line no-await-in-loop
      const res = await table.draw({ displayChat: false });
      if (!drawnNumbers.includes(res.roll.total)) {
        const resultObj = res.results[0];
        const resultText =
          resultObj?.description ?? resultObj?.name ?? resultObj?.text ?? "";
        if (!resultText.match(drawDuplicatesRegex)) {
          drawnNumbers.push(res.roll.total);
        }
        drawnResults.push(res);
      }
      abortCounter += 1;
      if (abortCounter > 1000) break;
    }
    return drawnResults;
  }

  async _netarchLevelAction(event) {
    const target = Number(SystemUtils.GetEventDatum(event, "data-action-target"));
    const action = SystemUtils.GetEventDatum(event, "data-action-type");
    const cprItemData = foundry.utils.deepClone(this.item.system);

    const baseFloorOptions = {
      floornumbers: Array.from({ length: 18 }, (_, i) => String(i + 1)),
      branchlabels: ["a", "b", "c", "d", "e", "f", "g", "h"],
      dvoptions: [
        "N/A",
        ...Array.from({ length: 17 }, (_, i) => String(i + 4)),
      ],
      contentoptions: {
        "CPR.netArchitecture.floor.options.password": SystemUtils.Localize(
          "CPR.netArchitecture.floor.options.password"
        ),
        "CPR.netArchitecture.floor.options.file": SystemUtils.Localize(
          "CPR.netArchitecture.floor.options.file"
        ),
        "CPR.netArchitecture.floor.options.controlnode": SystemUtils.Localize(
          "CPR.netArchitecture.floor.options.controlnode"
        ),
        "CPR.global.programClass.blackice": SystemUtils.Localize(
          "CPR.global.programClass.blackice"
        ),
      },
      blackiceoptions: {
        "--": "--",
        "CPR.netArchitecture.floor.options.blackIce.asp": SystemUtils.Localize("CPR.netArchitecture.floor.options.blackIce.asp"),
        "CPR.netArchitecture.floor.options.blackIce.giant": SystemUtils.Localize("CPR.netArchitecture.floor.options.blackIce.giant"),
        "CPR.netArchitecture.floor.options.blackIce.hellhound": SystemUtils.Localize("CPR.netArchitecture.floor.options.blackIce.hellhound"),
        "CPR.netArchitecture.floor.options.blackIce.kraken": SystemUtils.Localize("CPR.netArchitecture.floor.options.blackIce.kraken"),
        "CPR.netArchitecture.floor.options.blackIce.liche": SystemUtils.Localize("CPR.netArchitecture.floor.options.blackIce.liche"),
        "CPR.netArchitecture.floor.options.blackIce.raven": SystemUtils.Localize("CPR.netArchitecture.floor.options.blackIce.raven"),
        "CPR.netArchitecture.floor.options.blackIce.scorpion": SystemUtils.Localize("CPR.netArchitecture.floor.options.blackIce.scorpion"),
        "CPR.netArchitecture.floor.options.blackIce.skunk": SystemUtils.Localize("CPR.netArchitecture.floor.options.blackIce.skunk"),
        "CPR.netArchitecture.floor.options.blackIce.wisp": SystemUtils.Localize("CPR.netArchitecture.floor.options.blackIce.wisp"),
        "CPR.netArchitecture.floor.options.blackIce.dragon": SystemUtils.Localize("CPR.netArchitecture.floor.options.blackIce.dragon"),
        "CPR.netArchitecture.floor.options.blackIce.killer": SystemUtils.Localize("CPR.netArchitecture.floor.options.blackIce.killer"),
        "CPR.netArchitecture.floor.options.blackIce.sabertooth": SystemUtils.Localize("CPR.netArchitecture.floor.options.blackIce.sabertooth"),
      },
      returnType: "string",
    };

    if (action === "delete") {
      const setting = game.settings.get(game.system.id, "deleteItemConfirmation");
      if (setting) {
        const dialogMessage = `${SystemUtils.Localize(
          "CPR.dialog.deleteConfirmation.message"
        )} ${SystemUtils.Localize(
          "CPR.netArchitecture.floor.deleteConfirmation"
        )}?`;
        const confirmDelete = await CPRDialog.showDialog(
          { dialogMessage },
          { title: SystemUtils.Localize("CPR.dialog.deleteConfirmation.title") }
        ).catch((err) => LOGGER.debug(err));
        if (!confirmDelete) return;
      }
      if (foundry.utils.hasProperty(cprItemData, "floors")) {
        const prop = foundry.utils.getProperty(cprItemData, "floors");
        const deleteElement = prop.find((floor) => floor.index === target);
        if (deleteElement) {
          prop.splice(prop.indexOf(deleteElement), 1);
          foundry.utils.setProperty(cprItemData, "floors", prop);
          this.item.update({ system: cprItemData });
        }
      }
    }

    if (action === "up" || action === "down") {
      if (foundry.utils.hasProperty(cprItemData, "floors")) {
        const prop = foundry.utils.getProperty(cprItemData, "floors");
        const indices = prop.map((floor) => floor.index);
        let swapPartner =
          action === "up" ? Math.min(...indices) : Math.max(...indices);
        if (target !== swapPartner) {
          indices.forEach((i) => {
            if (action === "up" && i < target && i > swapPartner) swapPartner = i;
            if (action === "down" && i > target && i < swapPartner) swapPartner = i;
          });
          const element1 = prop.find((floor) => floor.index === target);
          const element2 = prop.find((floor) => floor.index === swapPartner);
          const newElement1 = foundry.utils.deepClone(element1);
          const newElement2 = foundry.utils.deepClone(element2);
          prop.splice(prop.indexOf(element1), 1);
          prop.splice(prop.indexOf(element2), 1);
          newElement1.index = swapPartner;
          newElement2.index = target;
          prop.push(newElement1, newElement2);
          foundry.utils.setProperty(cprItemData, "floors", prop);
          this.item.update({ system: cprItemData });
        }
      }
    }

    if (action === "create") {
      let formData = {
        ...baseFloorOptions,
        floor: "1",
        branch: "a",
        dv: "N/A",
        content: "CPR.netArchitecture.floor.options.password",
        blackice: "--",
        description: "",
      };
      formData = await CPRDialog.showDialog(formData, {
        title: SystemUtils.Localize("CPR.dialog.netArchitectureNewFloor.title"),
        template: `systems/${game.system.id}/templates/dialog/cpr-netarch-level-prompt.hbs`,
        width: 330,
      }).catch((err) => LOGGER.debug(err));
      if (formData === undefined) return;

      const prop = foundry.utils.getProperty(cprItemData, "floors") ?? [];
      const maxIndex = prop.reduce((max, f) => Math.max(max, f.index), -1);
      prop.push({
        index: maxIndex + 1,
        floor: formData.floor,
        branch: formData.branch,
        dv: formData.dv,
        content: formData.content,
        blackice: formData.blackice,
        description: formData.description,
      });
      foundry.utils.setProperty(cprItemData, "floors", prop);
      this.item.update({ system: cprItemData });
    }

    if (action === "edit" && foundry.utils.hasProperty(cprItemData, "floors")) {
      const prop = foundry.utils.getProperty(cprItemData, "floors");
      const editElement = prop.find((floor) => floor.index === target);
      if (!editElement) return;

      let formData = {
        ...baseFloorOptions,
        floor: editElement.floor,
        branch: editElement.branch,
        dv: editElement.dv,
        content: editElement.content,
        blackice: editElement.blackice,
        description: editElement.description,
      };

      formData = await CPRDialog.showDialog(formData, {
        title: SystemUtils.Localize("CPR.dialog.netArchitectureNewFloor.title"),
        template: `systems/${game.system.id}/templates/dialog/cpr-netarch-level-prompt.hbs`,
      }).catch((err) => LOGGER.debug(err));
      if (formData === undefined) return;

      prop.splice(prop.indexOf(editElement), 1);
      prop.push({
        index: editElement.index,
        floor: formData.floor,
        branch: formData.branch,
        dv: formData.dv,
        content: formData.content,
        blackice: formData.blackice,
        description: formData.description,
      });
      foundry.utils.setProperty(cprItemData, "floors", prop);
      this.item.update({ system: cprItemData });
    }
  }

  // eslint-disable-next-line class-methods-use-this
  _openItemFromId(event) {
    const itemId = SystemUtils.GetEventDatum(event, "data-item-id");
    const itemEntity = game.items.get(itemId);
    if (itemEntity) {
      itemEntity.sheet.render({ force: true });
    } else {
      SystemUtils.DisplayMessage(
        "error",
        SystemUtils.Format("CPR.messages.itemDoesNotExistError", {
          itemid: itemId,
        })
      );
    }
  }

  async _manageInstalledItems(itemType) {
    const { item } = this;
    const promptResult = await this._selectInstallableItems(itemType);
    if (Object.keys(promptResult).length === 0) return;

    if (promptResult.uninstallItemList.length > 0) {
      await item.uninstallItems(promptResult.uninstallItemList);
    }
    if (promptResult.installItemList.length > 0) {
      await item.installItems(promptResult.installItemList);
    }
  }

  async _uninstallSingleItem(event) {
    if (this.item.pack) {
      return SystemUtils.DisplayMessage(
        "warn",
        SystemUtils.Localize("CPR.messages.warningCannotModifyInstalledInPack")
      );
    }
    const installedItemId = SystemUtils.GetEventDatum(event, "data-item-id");
    const actor = this.item.isEmbedded ? this.item.actor : null;
    const installedItem = actor
      ? actor.getOwnedItem(installedItemId)
      : game.items.get(installedItemId);
    return installedItem.uninstall();
  }

  async _roleAbilityAction(event) {
    const index = SystemUtils.GetEventDatum(event, "data-index");
    const action = SystemUtils.GetEventDatum(event, "data-action-type");

    const cprItemData = foundry.utils.deepClone(this.item.system);
    const { abilities } = cprItemData;

    const coreSkills = await SystemUtils.GetCoreSkills();
    const customSkills = game.items.filter((i) => i.type === "skill");
    const allSkills = this.item.isOwned
      ? this.actor.itemTypes.skill
      : coreSkills
          .concat(customSkills)
          .sort((a, b) => (a.name > b.name ? 1 : -1));

    const selectOptions = CPRItemSheet._getRoleSelectOptions(allSkills, {
      includeMultiplier: true,
    });

    let formData = {
      ...new RoleAbilitySchema(),
      ...selectOptions,
    };
    if (action === "create") {
      formData = await CPRDialog.showDialog(formData, {
        title: SystemUtils.Localize("CPR.dialog.createEditRoleAbility.title"),
        template: `systems/${game.system.id}/templates/dialog/cpr-role-ability-prompt.hbs`,
      }).catch((err) => LOGGER.debug(err));
      if (formData === undefined) return;

      // eslint-disable-next-line no-nested-ternary
      const skillObject =
        formData.skill !== "--" && formData.skill !== "varying"
          ? allSkills.find((a) => a.name === formData.skill)
          : formData.skill === "varying"
          ? "varying"
          : "--";
      formData.skill = skillObject;
      abilities.push(formData);
    }

    if (action === "delete") {
      const setting = game.settings.get(game.system.id, "deleteItemConfirmation");
      if (setting) {
        const dialogMessage = `${SystemUtils.Localize(
          "CPR.dialog.deleteConfirmation.message"
        )} ${SystemUtils.Localize("CPR.itemSheet.role.deleteConfirmation")}?`;

        const confirmDelete = await CPRDialog.showDialog(
          { dialogMessage },
          { title: SystemUtils.Localize("CPR.dialog.deleteConfirmation.title") }
        ).catch((err) => LOGGER.debug(err));
        if (!confirmDelete) return;
      }
      abilities.splice(index, 1);
    }

    if (action === "edit") {
      const abilityData = abilities[index];
      const abilityDataSkill =
        abilityData.skill !== "--" && abilityData.skill !== "varying"
          ? abilityData.skill.name
          : abilityData.skill;
      formData = {
        ...abilityData,
        ...selectOptions,
        skill: abilityDataSkill,
      };

      formData = await CPRDialog.showDialog(formData, {
        title: SystemUtils.Localize("CPR.dialog.createEditRoleAbility.title"),
        template: `systems/${game.system.id}/templates/dialog/cpr-role-ability-prompt.hbs`,
      }).catch((err) => LOGGER.debug(err));
      if (formData === undefined) return;

      // eslint-disable-next-line no-nested-ternary
      const skillObject =
        formData.skill !== "--" && formData.skill !== "varying"
          ? allSkills.find((a) => a.name === formData.skill)
          : formData.skill === "varying"
          ? "varying"
          : "--";
      formData.skill = skillObject;
      abilities.splice(
        index,
        1,
        foundry.utils.mergeObject(abilityData, formData)
      );
    }
    const sortedAbilities = abilities.sort((a, b) =>
      a.name > b.name ? -1 : 1
    );
    foundry.utils.setProperty(cprItemData, "abilities", sortedAbilities);
    this.item.update({ system: cprItemData });
  }

  async _selectInstallableItems(itemType = false) {
    const installTarget = this.item;
    const actor = installTarget.isOwned ? installTarget.actor : false;
    const installableItems = installTarget
      .getInstallableItems(itemType)
      .filter((i) => {
        if (i.id === installTarget.id) return false;
        if (
          i.system.isInstalled &&
          i.system.installedIn[0] !== installTarget.id
        ) {
          return false;
        }
        switch (i.type) {
          case "ammo":
            if (installTarget.system.loadedAmmo?.id !== i.id) return false;
            break;
          case "cyberware":
            if (
              installTarget.system.type !== i.system.type ||
              i.system.isFoundational
            ) {
              return false;
            }
            break;
          default:
            break;
        }
        return true;
      });
    const installedItems = installTarget.getInstalledItems(itemType);

    const availableSlots = installTarget.availableInstallSlots();
    const totalSlots =
      availableSlots + installTarget.system.installedItems.usedSlots;

    const typeList = [];
    for (const item of installableItems) {
      if (!typeList.includes(item.type)) {
        typeList.push(item.type);
      }
    }

    const dialogItemType = itemType
      ? SystemUtils.Localize(CPR.objectTypes[itemType])
      : SystemUtils.Localize("CPR.global.generic.item");

    const dialogPromptTitle = `${SystemUtils.Format(
      "CPR.dialog.selectInstallableItems.title",
      { type: dialogItemType }
    )}
    | ${SystemUtils.Localize("CPR.global.generic.item")} ${SystemUtils.Localize(
      "CPR.global.generic.slots"
    )}: ${totalSlots}`;

    const dialogPromptText =
      installableItems.length > 0
        ? SystemUtils.Format("CPR.dialog.selectInstallableItems.text", {
            type: dialogItemType,
            target: installTarget.name,
          })
        : `${SystemUtils.Format("CPR.dialog.selectInstallableItems.noOptions", {
            target: installTarget.name,
          })}`;

    let formData = {
      target: installTarget,
      header: dialogPromptText,
      typeList,
      itemsList: installableItems,
      selectedItems: installedItems.map((i) => i.id),
      itemType: dialogItemType,
    };

    formData = await CPRDialog.showDialog(formData, {
      title: dialogPromptTitle,
      template: `systems/${game.system.id}/templates/dialog/cpr-select-install-items-prompt.hbs`,
    }).catch((err) => LOGGER.debug(err));
    if (formData === undefined) return {};

    let filteredSelectedItems = [];
    if (typeof formData.selectedItems === "string") {
      filteredSelectedItems = [formData.selectedItems];
    } else if (formData.selectedItems) {
      filteredSelectedItems = formData.selectedItems.filter((i) => i);
    }

    const uninstallItemList = [];
    installedItems.forEach((item) => {
      if (!filteredSelectedItems.includes(item._id)) {
        uninstallItemList.push(item);
      }
    });

    const installItemList = [];
    filteredSelectedItems.forEach((itemId) => {
      if (installedItems.filter((item) => item._id === itemId).length === 0) {
        const installedItem = !actor
          ? game.items.get(itemId)
          : actor.getOwnedItem(itemId);
        installItemList.push(installedItem);
      }
    });

    return { uninstallItemList, installItemList };
  }

  _renderReadOnlyItemCard(event) {
    const itemId = SystemUtils.GetEventDatum(event, "data-item-id");
    let item = this.item.isEmbedded
      ? this.actor.items.find((i) => i._id === itemId)
      : game.items.get(itemId);

    if (this.item.pack) {
      const flattenedTree = this.item.flattenInstallTree(
        this.item.flags.cprInstallTree
      );
      const itemData = flattenedTree.find((i) => i._id === itemId);
      // eslint-disable-next-line new-cap
      item = new CONFIG.Item.documentClass(itemData);
    }
    item.sheet.render({ force: true, editable: false });
  }

  _createItemImageContextMenu(html) {
    return createImageContextMenu(html, ".item-image-block", this.item);
  }

  async _manageInstallableTypes() {
    const formData = await CPRDialog.showDialog(
      { selectedTypes: this.item.system.installedItems.allowedTypes },
      {
        title: SystemUtils.Localize("CPR.dialog.manageItemTypes.title"),
        template: `systems/${game.system.id}/templates/dialog/cpr-manage-installable-types-prompt.hbs`,
      }
    ).catch((err) => LOGGER.debug(err));
    if (formData === undefined) return;
    const allowedTypes = formData.selectedTypes.filter((t) => t);

    if (allowedTypes.length === 0 && this.item.system.hasInstalled) {
      SystemUtils.DisplayMessage(
        "error",
        "CPR.messages.hasInstalledItemsOfRemovedType"
      );
      return;
    }
    await this.item.update({
      "system.installedItems.allowedTypes": allowedTypes,
    });
  }

  async _setUsage(event) {
    this.item._setUsage(event.target.value);
  }
}