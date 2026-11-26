import LOGGER from "./cpr-logger.js";

/**
 * CPR-C utilities that are meant to have broad application across the whole system module.
 */
export default class CPRSystemUtils {
  /* COMPENDIA AND FOLDER UTILS */

  static GetWorldCompendia(ctype = null) {
    if (!game.packs) return [];
    const packs = game.packs.filter((p) => p.metadata.packageType === "world");
    if (ctype) {
      return packs.filter((p) => p.metadata.type === ctype);
    }
    return packs;
  }

  /**
   * Retrieve a specific document in a compendium
   */
  static async GetCompendiumDoc(cname, dname) {
    const comp = game.packs.get(cname);
    if (!comp || !dname) return null;
    if (comp.index.size === 0) {
      await comp.getIndex();
    }
    const entry = comp.index.contents.find((i) => i.name === dname);
    return entry ? comp.getDocument(entry._id) : null;
  }

  /**
   * Retrieve the documents packed up in a compendium
   */
  static async GetCompendiumDocs(cname) {
    return game.packs.get(cname).getDocuments();
  }

  /**
   * Given a compendium label, return its ID.
   */
  static GetCompendiumIdByLabel(label) {
    const comps = game.packs.filter((p) => p.metadata.label === label);
    if (comps.length > 1) {
      this.DisplayMessage(
        "warn",
        `${this.Localize("CPR.messages.duplicateCompendiumLabel")} "${label}"`
      );
    } else if (comps.length === 0) {
      this.DisplayMessage(
        "error",
        `${this.Localize("CPR.messages.noCompendiumLabel")} "${label}"`
      );
      return null;
    }
    return comps[0].metadata.id;
  }

  static GetThemes(themes) {
    const defaultThemes = themes;
    const moduleThemes = {};

    const themeModules = game.modules.filter((module) => {
      return module.active && module && module.cprcThemes;
    });

    for (const module of themeModules) {
      const moduleChoices = module.cprcThemes;
      Object.assign(moduleThemes, moduleChoices);
    }

    return { ...defaultThemes, ...moduleThemes };
  }

  static SetTheme(node) {
    const theme = game.settings.get(game.system.id, "theme")
      ? game.settings.get(game.system.id, "theme")
      : "default";

    if (node) {
      node.ownerDocument.documentElement.setAttribute("data-cpr-theme", theme);
    } else {
      document.documentElement.setAttribute("data-cpr-theme", theme);
    }
  }

  static async GetCoreSkills() {
    return CPRSystemUtils.GetCompendiumDocs(
      `${game.system.id}.internal_skills`
    );
  }

  static GetMartialArtSkills(actorData) {
    return new Set(
      actorData.itemTypes.skill.reduce((acc, item) => {
        if (item.system.skillType === "martialArt") {
          acc.push(this.slugify(item.name));
        }
        return acc;
      }, [])
    );
  }

  static GetAttackableSkills(actorData) {
    const defaultAttackSkills = new Set(
      actorData.itemTypes.skill.reduce((acc, item) => {
        const itemCategory = item.system.category;
        const itemName = this.slugify(item.name);
        const weaponSkills = ["rangedweaponSkills", "fightingSkills"];
        const excludeSkills = ["evasion"];
        if (
          weaponSkills.includes(itemCategory) &&
          !excludeSkills.includes(itemName)
        ) {
          acc.push(itemName);
        }
        return acc;
      }, [])
    );

    const martialArtSkills = this.GetMartialArtSkills(actorData);

    const weaponAttackSkills = new Set(
      actorData.system.weapons.available
        .map((weapon) => {
          if (weapon.system.weaponSkill !== "") {
            return this.slugify(weapon.system.weaponSkill);
          }
          return null;
        })
        .filter((skill) => skill !== null)
    );

    return new Set([
      ...defaultAttackSkills,
      ...weaponAttackSkills,
      ...martialArtSkills,
    ]);
  }

  static async GetCoreCyberware() {
    return CPRSystemUtils.GetCompendiumDocs(
      `${game.system.id}.internal_cyberware-core`
    );
  }

  static async GetDvTables() {
    const tableList = await CPRSystemUtils.GetCompendiumDocs(
      game.settings.get(game.system.id, "dvRollTableCompendium")
    );
    tableList.sort((a, b) => (a.name > b.name ? 1 : -1));
    return tableList;
  }

  static async SetDvTable(token, tableName) {
    const dvTables = await CPRSystemUtils.GetDvTables();
    const [selectedTable] = dvTables.filter(
      (table) => table.name === tableName
    );
    const dvSetting = selectedTable
      ? { name: selectedTable.name, table: {} }
      : null;
    if (selectedTable) {
      for (const result of selectedTable.results) {
        if (result.type === "text") {
          const { range } = result;
          const key = `${range[0]}_${range[1]}`;
          const dv = result.description ?? result.name ?? result.text;
          dvSetting.table[key.toString()] = dv;
        }
      }
    }
    await token.document.unsetFlag(game.system.id, "cprDvTable");
    await token.document.setFlag(game.system.id, "cprDvTable", dvSetting);
  }

  static GetRollTables(tableName, useRegExp) {
    if (useRegExp) {
      const searchString = new RegExp(tableName);
      return game.tables.filter((t) => t.name.match(searchString));
    }
    return game.tables.filter((t) => t.name === tableName);
  }

  static async GetFolder(
    type,
    name,
    options = { parent: null, forceCreate: false }
  ) {
    const folderList = game.folders.filter(
      (folder) => folder.name === name && folder.type === type
    );
    const FolderCls = foundry.documents.Folder.implementation;
    return folderList.length === 1 && !options.forceCreate
      ? folderList[0]
      : FolderCls.create({ name, type, folder: options.parent });
  }

  /* MESSAGE AND STRING UTILS */

  static async DisplayMessage(msgType, msg) {
    const localizedMessage = CPRSystemUtils.Localize(msg);
    switch (msgType) {
      case "warn":
        ui.notifications.warn(localizedMessage);
        LOGGER.warn(localizedMessage);
        break;
      case "error":
        ui.notifications.error(localizedMessage);
        LOGGER.error(localizedMessage);
        break;
      case "notify":
        ui.notifications.notify(localizedMessage);
        LOGGER.log(localizedMessage);
        break;
      default:
    }
  }

  static Localize(string) {
    return game.i18n.localize(string);
  }

  static Format(string, object) {
    return game.i18n.format(string, object);
  }

  static slugify(name) {
    const slug = name;
    const initialSplit = slug.split(" ").join("");
    const orCaseSplit = initialSplit.split("/").join("Or");
    const parenCaseSplit = initialSplit.split("(").join("").split(")").join("");
    const andCaseSplit = initialSplit
      .split("/")
      .join("And")
      .split("&")
      .join("And");
    if (
      slug === "Conceal/Reveal Object" ||
      slug === "Paint/Draw/Sculpt" ||
      slug === "Resist Torture/Drugs"
    ) {
      return orCaseSplit.charAt(0).toLowerCase() + orCaseSplit.slice(1);
    }
    if (slug === "Language (Streetslang)") {
      return parenCaseSplit.charAt(0).toLowerCase() + parenCaseSplit.slice(1);
    }
    return andCaseSplit.charAt(0).toLowerCase() + andCaseSplit.slice(1);
  }

  static SortItemListByName(itemList) {
    const itemDataList = itemList.map((o) => ({
      name: o.name,
      uuid: o.uuid,
      type: o.type,
    }));
    const sortedList = itemDataList.length > 0 ? [] : itemList;
    if (sortedList.length === 0) {
      const sortedDataList = [];
      itemDataList.forEach((itemData) => {
        const newItemData = foundry.utils.deepClone(itemData);
        const localizedValue =
          `CPR.global.itemType.${newItemData.type}.`.concat(
            this.slugify(newItemData.name)
          );
        if (this.Localize(localizedValue) !== localizedValue) {
          newItemData.name = this.Localize(localizedValue);
        }
        sortedDataList.push(newItemData);
      });

      sortedDataList.sort((a, b) => {
        let comparator = 0;
        if (a.name > b.name) {
          comparator = 1;
        } else if (b.name > a.name) {
          comparator = -1;
        }
        return comparator;
      });

      for (const itemData of sortedDataList) {
        const [item] = itemList.filter((i) => i.uuid === itemData.uuid);
        sortedList.push(item);
      }
    }
    return sortedList;
  }

  /* USER SETTING UTILS */

  static SetUserSetting(type, name, value, extraSettings) {
    const userSettings = game.settings.get(game.system.id, "userSettings")
      ? game.settings.get(game.system.id, "userSettings")
      : {};
    switch (type) {
      case "sheetConfig": {
        const settingKey = `${extraSettings}-${name}`;
        let sheetConfigData = userSettings.sheetConfig;
        if (sheetConfigData === undefined) {
          sheetConfigData = {};
        }
        sheetConfigData[settingKey] = value;
        userSettings.sheetConfig = sheetConfigData;
        break;
      }
      default: {
        userSettings[name] = value;
      }
    }
    game.settings.set(game.system.id, "userSettings", userSettings);
  }

  static GetUserSetting(type, name, extraSettings) {
    const userSettings = game.settings.get(game.system.id, "userSettings")
      ? game.settings.get(game.system.id, "userSettings")
      : {};
    let requestedValue;
    switch (type) {
      case "sheetConfig": {
        const settingKey = `${extraSettings}-${name}`;
        const sheetConfigData = userSettings.sheetConfig;
        if (sheetConfigData !== undefined) {
          requestedValue = sheetConfigData[settingKey];
        }
        break;
      }
      default: {
        requestedValue = userSettings[name];
      }
    }
    return requestedValue;
  }

  static GetDefaultImage(foundryObject, objectType) {
    let imageLink = "";
    if (foundryObject === "Item") {
      switch (objectType) {
        case "ammo":
          imageLink = `systems/${game.system.id}/icons/compendium/default/Default_Ammo.svg`;
          break;
        case "armor":
          imageLink = `systems/${game.system.id}/icons/compendium/default/Default_Armor.svg`;
          break;
        case "clothing":
          imageLink = `systems/${game.system.id}/icons/compendium/default/Default_Clothing.svg`;
          break;
        case "criticalInjury":
          imageLink = `systems/${game.system.id}/icons/compendium/default/Default_Critical_Injury.svg`;
          break;
        case "cyberdeck":
          imageLink = `systems/${game.system.id}/icons/compendium/default/Default_Cyberdeck.svg`;
          break;
        case "cyberware":
          imageLink = `systems/${game.system.id}/icons/compendium/default/Default_Cyberware.svg`;
          break;
        case "gear":
          imageLink = `systems/${game.system.id}/icons/compendium/default/Default_Gear.svg`;
          break;
        case "netarch":
          imageLink = `systems/${game.system.id}/icons/compendium/default/Default_Net_Architecture.svg`;
          break;
        case "program":
          imageLink = `systems/${game.system.id}/icons/compendium/default/Default_Program.svg`;
          break;
        case "role":
          imageLink = `systems/${game.system.id}/icons/compendium/default/Default_Role.svg`;
          break;
        case "skill":
          imageLink = `systems/${game.system.id}/icons/compendium/default/Default_Skill.svg`;
          break;
        case "vehicle":
          imageLink = `systems/${game.system.id}/icons/compendium/default/Default_Vehicle.svg`;
          break;
        case "weapon":
          imageLink = `systems/${game.system.id}/icons/compendium/default/Default_Weapon.svg`;
          break;
        default:
          imageLink = `systems/${game.system.id}/icons/compendium/default/Default_Gear.svg`;
          break;
      }
    } else if (foundryObject === "Actor") {
      switch (objectType) {
        case "blackIce":
          imageLink = `systems/${game.system.id}/icons/compendium/default/default-blackice.svg`;
          break;
        case "container":
          imageLink = `systems/${game.system.id}/icons/compendium/default/Default_Container.svg`;
          break;
        case "demon":
          imageLink = `systems/${game.system.id}/icons/compendium/default/default-demon.svg`;
          break;
        case "mook":
          imageLink = `systems/${game.system.id}/icons/compendium/default/Default_Mook.svg`;
          break;
        default:
          imageLink = `systems/${game.system.id}/icons/compendium/default/Default_CPR_Mystery_Man.svg`;
      }
    }
    return imageLink;
  }

  static getPrototypeChain(objectData) {
    const prototypeChain = [];
    let currentPrototype = objectData;
    while (currentPrototype) {
      currentPrototype = Object.getPrototypeOf(currentPrototype);
      if (currentPrototype && currentPrototype.constructor.name !== "Object") {
        prototypeChain.push(currentPrototype.constructor.name);
      }
    }
    return prototypeChain;
  }

  static getUserTargetedOrSelected(targetedOrSelected) {
    const targets = new Set(game.user.targets);
    const tokens =
      targetedOrSelected === "selected"
        ? canvas.tokens.controlled
        : Array.from(targets);
    tokens.sort((a, b) => (a.name > b.name ? 1 : -1));
    return tokens;
  }

  /* DATA TEMPLATE UTILS */

  static getDocTypesFromMixin(mixinName, docClass = "Item") {
    const docTypes = [];
    const docDataModels = Object.entries(CONFIG[docClass].dataModels);
    docDataModels.forEach(([entityType, dataModel]) => {
      if (dataModel.mixins?.includes(mixinName)) {
        docTypes.push(entityType);
      }
    });
    return docTypes;
  }

  static getMixins(docType, docClass = "Item") {
    return CONFIG[docClass].dataModels[docType].mixins.filter(
      (t) => t !== "common"
    );
  }

  static hasMixin(docType, mixin, docClass = "Item") {
    return CPRSystemUtils.getMixins(docType, docClass).includes(mixin);
  }

  /* Everything else */

  /**
   * Inspect an event object for passed-in field specific to the target (link) that was clicked.
   * Uses native DOM methods (`getAttribute` and `closest`).
   *
   * @param {Event} event - Native or jQuery DOM event
   * @param {String} datum - Attribute name to retrieve
   * @returns {String|undefined}
   */
  static GetEventDatum(event, datum) {
    const current = event.currentTarget;
    if (!(current instanceof Element)) return undefined;

    let id = current.getAttribute(datum);
    if (id === null) {
      LOGGER.debug(
        `Could not find ${datum} in currentTarget trying .item parents`
      );
      const itemParent = current.closest(".item");
      id = itemParent ? itemParent.getAttribute(datum) : null;
      if (id === null) {
        LOGGER.debug(`Could not find ${datum} in the event data!`);
        return undefined;
      }
    }
    return id;
  }

  static isNumeric(numericVariable) {
    if (Number.isNaN(numericVariable)) {
      LOGGER.error("Expected a numeric, but received NaN");
      return false;
    }
    return true;
  }
}