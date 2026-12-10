/* eslint-disable no-await-in-loop */
import CPR from "../system/config.js";
import CPRChat from "../chat/cpr-chat.js";
import CPRCharacterActorSheet from "./sheet/cpr-character-sheet.js";
import CPRMookActorSheet from "./sheet/cpr-mook-sheet.js";
import * as CPRRolls from "../rolls/cpr-rolls.js";
import LOGGER from "../utils/cpr-logger.js";
import Rules from "../utils/cpr-rules.js";
import CPRActorUtils from "../utils/ActorUtils.js";
import SystemUtils from "../utils/cpr-systemUtils.js";
import TextUtils from "../utils/TextUtils.js";
import CPRMod from "../rolls/cpr-modifiers.js";
import CPRDialog from "../dialog/cpr-dialog-application.js";
import Container from "../item/mixins/cpr-container.js";

/**
 * CPRActor contains common code between mooks and characters (NPCs and players).
 * @extends {foundry.documents.Actor}
 */
export default class CPRActor extends foundry.documents.Actor {
  /**
   * Pre-populate new characters/mooks with core skills and core cyberware.
   *
   * @async
   * @override
   * @static
   * @param {Object} data - Creation data
   * @param {Object} options - Creation operation options
   */

  /**
   * Convertit à la volée les anciens acteurs du module "cyberpunk-red-vehicles"
   * vers le type natif "vehicle" et transfère les flags (acteur + objets embarqués).
   * @override
   */
  static migrateData(source) {
    const OLD_SCOPE = "cyberpunk-red-vehicles";
    const NEW_SCOPE = "cyberpunk-red-core";

    if (source?.type === `${OLD_SCOPE}.vehicle`) {
      source.type = "vehicle";
      source.flags ??= {};
      const oldActorFlags = source.flags[OLD_SCOPE] ?? {};
      source.flags[NEW_SCOPE] = {
        ...(source.flags[NEW_SCOPE] ?? {}),
        ...oldActorFlags,
        _migratedFromVehiclesModule: true,
      };
      delete source.flags[OLD_SCOPE];

      if (Array.isArray(source.items)) {
        for (const item of source.items) {
          const oldItemFlags = item?.flags?.[OLD_SCOPE];
          if (!oldItemFlags) continue;
          item.flags[NEW_SCOPE] = {
            ...(item.flags[NEW_SCOPE] ?? {}),
            ...oldItemFlags,
          };
          delete item.flags[OLD_SCOPE];
        }
      }
    }
    return super.migrateData(source);
  }

  static async create(data, options) {
    if (Array.isArray(data)) {
      return super.create(data, options);
    }

    const createData = foundry.utils.deepClone(data);
    const newActor = typeof createData.system === "undefined";
    if (!newActor) {
      return super.create(createData, options);
    }

    const existingItems = Array.isArray(createData.items)
      ? createData.items
      : [];
    createData.items = [];
    const tmpItems = existingItems.concat(
      await SystemUtils.GetCoreSkills(),
      await SystemUtils.GetCoreCyberware()
    );
    const containerTypes = SystemUtils.getDocTypesFromMixin("container");
    tmpItems.forEach((item) => {
      const updatedSystem = foundry.utils.deepClone(item.system);
      if (containerTypes.includes(item.type)) {
        updatedSystem.installedItems.slots = 7;
        updatedSystem.installedItems.allowedTypes = [
          "itemUpgrade",
          "cyberware",
        ];
      }
      const cprItem = {
        name: item.name,
        img: item.img,
        type: item.type,
        system: updatedSystem,
      };
      createData.items.push(cprItem);
    });

    const actor = await super.create(createData, options);
    if (!actor) return actor;

    const installedItems = [];
    actor.itemTypes.cyberware.forEach((cw) => installedItems.push(cw.id));
    return actor.update({ "system.installedItems.list": installedItems });
  }

  /**
   * Load all mixins configured in the Item metadata.
   * @public
   */
  loadMixins() {
    const mixins = ["container"];
    for (let m = 0; m < mixins.length; m += 1) {
      switch (mixins[m]) {
        case "container": {
          Container.call(this);
          break;
        }
        default:
          LOGGER.warn(`Tried to load an unknown mixin, ${mixins[m]}`);
      }
    }
  }

  /** @override */
  prepareData() {
    super.prepareData();
    this.loadMixins();
    if (this.compendium === null || this.compendium === undefined) {
      if (this.isOwner || game.user.isGM) {
        this._calculateDerivedStats();
      }
    }
  }

  /** @override */
  prepareBaseData() {
    super.prepareBaseData();
    this.bonuses = {};
    const skills = this.items.filter((i) => i.type === "skill");
    skills.forEach((skill) => {
      this.bonuses[SystemUtils.slugify(skill.name)] = 0;
    });
    const roles = this.items.filter((i) => i.type === "role");
    roles.forEach((role) => {
      this.bonuses[SystemUtils.slugify(role.system.mainRoleAbility)] = 0;
      if (role.system.abilities.length > 0) {
        for (const ability of role.system.abilities) {
          this.bonuses[SystemUtils.slugify(ability.name)] = 0;
        }
      }
    });
    this.bonuses.run = 0;
    this.bonuses.walk = 0;
    this.bonuses.deathSavePenalty = 0;
    this.bonuses.hands = 0;
    this.bonuses.initiative = 0;
    this.bonuses.maxHp = 0;
    this.bonuses.maxHumanity = 0;
    this.bonuses.universalAttack = 0;
    this.bonuses.universalDamage = 0;
    this.bonuses.universalDamageReduction = 0;
    this.bonuses.hasPainSuppression = 0;
    // netrunning things
    this.bonuses.speed = 0;
    this.bonuses.perception_net = 0;
    this.bonuses.attack = 0;
    this.bonuses.defense = 0;
    this.bonuses.rez = 0;
    this.bonuses.brainDamageReduction = 0;
    // combat-related rolls
    this.bonuses.aimedShot = 0;
    this.bonuses.melee = 0;
    this.bonuses.ranged = 0;
    this.bonuses.autofire = 0;
    this.bonuses.suppressive = 0;
    this.bonuses.singleShot = 0;
    // Miscellaneous bonuses.
    this.bonuses.allActions = 0;
  }

  /**
   * Apply active effects to the actor supporting phase identifiers.
   *
   * @override
   * @param {String} [phase="initial"] - The phase identifier for active effects
   * @returns {void}
   */
  applyActiveEffects(phase = "initial") {
    if (phase === "initial") {
      for (const e of this.allApplicableEffects()) {
        e.determineSuppression();
      }
    }
    return super.applyActiveEffects(phase);
  }

  /** @override */
  async createEmbeddedDocuments(
    embeddedName,
    items,
    context = { createInstalled: true }
  ) {
    const isMigration = !!(
      typeof context !== "undefined" && context.cprIsMigrating
    );
    if (isMigration || embeddedName !== "Item") {
      return super.createEmbeddedDocuments(embeddedName, items, context);
    }

    const coreItemIds = items.filter((i) => i.system?.core).map((i) => i._id);
    if (coreItemIds.length > 0) {
      Rules.lawyer(false, "CPR.messages.dontAddCoreItems");
      items = items.filter((i) => !coreItemIds.includes(i._id));
    }

    const canStack = Object.values(this.apps).some(
      (app) =>
        app instanceof CPRCharacterActorSheet ||
        app instanceof CPRMookActorSheet
    );
    const stackedItemReferences = [];
    if (canStack && !context.CPRsplitStack) {
      LOGGER.debug("Attempting to stack items on an actor sheet");
      const dontCreate = [];
      for (const doc of items) {
        // eslint-disable-next-line no-continue
        if (!doc.system) continue;
        const [returnValue] = await this.automaticallyStackItems(doc);
        if (returnValue) {
          dontCreate.push(doc._id);
          stackedItemReferences.push({ id: returnValue._id, system: {} });
        }
      }
      items = items.filter((i) => !dontCreate.includes(i._id));
    }

    const createdItems = await super.createEmbeddedDocuments(
      embeddedName,
      items,
      context
    );

    if (context.createInstalled) {
      for (const item of createdItems) {
        // eslint-disable-next-line no-continue
        if (!item.system.hasInstalled) continue;
        const imported = !!item.flags.cprInstallTree;
        await item.createInstalledItemsOnActor(imported);
      }
    }

    const isMookSheet = Object.values(this.apps).some(
      (app) => app instanceof CPRMookActorSheet
    );

    for (const item of createdItems) {
      if (isMookSheet) await this.handleMookDraggedItem(item);
    }

    return createdItems.concat(stackedItemReferences);
  }

  /** @override */
  async deleteEmbeddedDocuments(
    embeddedName,
    ids,
    options = {
      cprIsMigrating: false,
      unloadAmmo: true,
      deleteInstalled: false,
    }
  ) {
    const isMigration = !!options?.cprIsMigrating;
    if (isMigration) {
      return super.deleteEmbeddedDocuments(embeddedName, ids, options);
    }

    const uninstallPromises = [];
    for (const itemId of ids) {
      const item = this.getOwnedItem(itemId);
      if (item?.system.isInstalled) {
        uninstallPromises.push(item.uninstall({ skipDialog: true }));
      }

      if (item?.system.hasInstalled) {
        const installedItemIDs = item.system.installedItems.list;
        const installedItemsList = installedItemIDs.map((id) =>
          this.getOwnedItem(id)
        );
        if (!options.deleteInstalled) {
          uninstallPromises.push(
            item.uninstallItems(installedItemsList, {
              unloadAmmo: options.unloadAmmo,
            })
          );
        }
      }
    }
    await Promise.all(uninstallPromises);

    return super.deleteEmbeddedDocuments(embeddedName, ids, options);
  }

  _calculateDerivedStats() {
    const cprData = this.system;
    const { derivedStats } = cprData;

    derivedStats.walk.value = cprData.stats.move.value * 2;
    derivedStats.run.value = cprData.stats.move.value * 4;
    derivedStats.seriouslyWounded = Math.ceil(derivedStats.hp.max / 2);

    let basePenalty = 0;
    const critInjury = this.itemTypes.criticalInjury;
    critInjury.forEach((criticalInjury) => {
      const { deathSaveIncrease } = criticalInjury.system;
      if (deathSaveIncrease) {
        basePenalty += 1;
      }
    });
    derivedStats.deathSave.basePenalty = basePenalty;
    derivedStats.deathSave.value =
      derivedStats.deathSave.penalty + derivedStats.deathSave.basePenalty;
    this.system.derivedStats = derivedStats;

    derivedStats.hp.value = Math.min(
      derivedStats.hp.value,
      derivedStats.hp.max
    );

    derivedStats.humanity.value = Math.min(
      derivedStats.humanity.value,
      derivedStats.humanity.max
    );

    this._setWoundState();
    derivedStats.currentWoundState = this.system.derivedStats.currentWoundState;
  }

  getWoundState() {
    return this.system.derivedStats.currentWoundState;
  }

  _setWoundState() {
    const { derivedStats } = this.system;
    let newState = "invalidState";
    if (derivedStats.hp.value < 1) {
      newState = "mortallyWounded";
    } else if (derivedStats.hp.value < derivedStats.seriouslyWounded) {
      newState = "seriouslyWounded";
    } else if (derivedStats.hp.value < derivedStats.hp.max) {
      newState = "lightlyWounded";
    } else if (derivedStats.hp.value === derivedStats.hp.max) {
      newState = "notWounded";
    }
    this.system.derivedStats.currentWoundState = newState;
  }

  getWoundStateMods() {
    let woundStateMod = 0;
    if (
      this.getWoundState() === "seriouslyWounded" &&
      this.bonuses.hasPainSuppression <= 0
    ) {
      woundStateMod = -2;
    }
    if (this.getWoundState() === "mortallyWounded") {
      woundStateMod = -4;
    }
    return woundStateMod;
  }

  async installCyberware(itemId) {
    const item = this.getOwnedItem(itemId);

    const baseCompatibleFoundationalCyberware = this.itemTypes.cyberware.filter(
      (cw) =>
        cw.system.isInstalled &&
        cw.system.isFoundational &&
        cw.system.type === item.system.type
    );

    if (
      baseCompatibleFoundationalCyberware.length < 1 &&
      !item.system.isFoundational
    ) {
      Rules.lawyer(
        false,
        "CPR.messages.warnNoFoundationalCyberwareOfCorrectType"
      );
      return false;
    }

    const compatibleTargetCyberware = [];
    baseCompatibleFoundationalCyberware.forEach((cyberware) => {
      compatibleTargetCyberware.push(cyberware);
      let idList = cyberware.system.installedItems.list;
      const containerTypes = SystemUtils.getDocTypesFromMixin("container");
      while (idList.length > 0) {
        const loopList = idList;
        idList = [];
        for (const id of loopList) {
          const itemLookup = this.getOwnedItem(id);
          if (containerTypes.includes(itemLookup.type)) {
            if (
              itemLookup.system.installedItems.allowed &&
              itemLookup.system.installedItems.allowedTypes.includes(
                item.type
              ) &&
              itemLookup.availableInstallSlots() >= item.system.size
            ) {
              compatibleTargetCyberware.push(itemLookup);
            }
            idList = idList.concat(itemLookup.system.installedItems.list);
          }
        }
      }
    });

    const installedCyberware = item
      .recursiveGetAllInstalledItems()
      .filter((i) => i.type === "cyberware");

    const rolledHumanityLoss = installedCyberware.reduce((accumulator, i) => {
      return `${accumulator} + ${i.system.humanityLoss.roll}`;
    }, item.system.humanityLoss.roll);

    const staticHumanityLoss = installedCyberware.reduce((accumulator, i) => {
      return accumulator + i.system.humanityLoss.static;
    }, item.system.humanityLoss.static);

    const humanityLossSelectOptions = {
      roll: SystemUtils.Format("CPR.dialog.installCyberware.roll", {
        loss: rolledHumanityLoss,
      }),
      static: SystemUtils.Format("CPR.dialog.installCyberware.static", {
        loss: staticHumanityLoss,
      }),
      none: SystemUtils.Localize("CPR.dialog.installCyberware.none"),
    };

    const formData = await CPRDialog.showDialog(
      {
        item,
        foundationalCyberware: compatibleTargetCyberware,
        foundationalId: compatibleTargetCyberware[0]?._id,
        humanityLossType: "rolled",
        humanityLossSelectOptions,
      },
      {
        title: SystemUtils.Localize("CPR.dialog.installCyberware.title"),
        template: `systems/${game.system.id}/templates/dialog/cpr-install-cyberware-prompt.hbs`,
      }
    ).catch((err) => LOGGER.debug(err));
    if (formData === undefined) {
      return false;
    }

    if (!item.system.isFoundational && !formData.foundationalId) {
      Rules.lawyer(
        false,
        "CPR.messages.warnNoFoundationalCyberwareOfCorrectType"
      );
      return false;
    }

    const target = item.system.isFoundational
      ? this
      : this.getOwnedItem(formData.foundationalId);

    const installationSuccess = await target.installItems([item]);
    if (installationSuccess) {
      await this.loseHumanityValue(
        [item].concat(installedCyberware),
        formData.humanityLossType
      );
    }
    return installationSuccess;
  }

  async uninstallCyberware(itemId, foundationalId, skipConfirm = false) {
    const item = this.getOwnedItem(itemId);
    let confirmRemove;
    if (!skipConfirm) {
      const dialogTitle = SystemUtils.Localize(
        "CPR.dialog.uninstallCyberware.title"
      );
      const dialogMessage = SystemUtils.Format(
        "CPR.dialog.uninstallCyberware.text",
        { item: item.name }
      );

      confirmRemove = await CPRDialog.showDialog(
        { dialogMessage },
        { title: dialogTitle }
      ).catch((err) => LOGGER.debug(err));
    } else {
      confirmRemove = true;
    }

    if (confirmRemove) {
      const target =
        this.id === item.system.installedIn[0]
          ? this
          : this.getOwnedItem(item.system.installedIn[0]);
      await target.uninstallItems([item]);
    }
    return this.setMaxHumanity();
  }

  getOwnedItem(itemId) {
    return this.items.find((i) => i._id === itemId || i.uuid === itemId);
  }

  getMultipleOwnedItems(itemIds) {
    const items = [];
    for (const id of itemIds) {
      const ownedItem = this.items.find((i) => i._id === id || i.uuid === id);
      items.push(ownedItem);
    }
    return items;
  }

  getSkillLevel(skillName) {
    const skillList = this.itemTypes.skill.filter((s) => s.name === skillName);
    if (skillList.length > 0) {
      const relevantSkill = skillList[0];
      return parseInt(relevantSkill.system.level, 10);
    }
    return 0;
  }

  processDeathSave(cprRoll) {
    const success = SystemUtils.Localize("CPR.rolls.success");
    const failed = SystemUtils.Localize("CPR.rolls.failed");
    let saveResult =
      cprRoll.resultTotal < this.system.stats.body.value ? success : failed;
    if (cprRoll.initialRoll === 10) {
      saveResult = failed;
    }
    if (saveResult === success) {
      const deathPenalty = this.system.derivedStats.deathSave.penalty + 1;
      this.update({ "system.derivedStats.deathSave.penalty": deathPenalty });
    }
    return saveResult;
  }

  increaseDeathPenalty() {
    const deathPenalty = this.system.derivedStats.deathSave.penalty + 1;
    this.update({ "system.derivedStats.deathSave.penalty": deathPenalty });
  }

  resetDeathPenalty() {
    this.update({ "system.derivedStats.deathSave.penalty": 0 });
  }

  getStat(statName) {
    return parseInt(this.system.stats[statName].value, 10);
  }

  getUpgradeMods(baseName) {
    let modValue = 0;
    const equippableItemTypes = SystemUtils.getDocTypesFromMixin("equippable");
    const upgradableItemTypes = SystemUtils.getDocTypesFromMixin("upgradable");
    const itemTypes = equippableItemTypes.filter((value) =>
      upgradableItemTypes.includes(value)
    );
    let modType = "modifier";

    itemTypes.forEach((itemType) => {
      const itemList = this.itemTypes[itemType].filter(
        (i) => i.system.equipped === "equipped" && i.system.isUpgraded
      );
      itemList.forEach((i) => {
        const upgradeData = i.getTotalUpgradeValues(baseName);
        if (modType === "override") {
          if (upgradeData.type === "override" && upgradeData.value > modValue) {
            modValue = upgradeData.value;
          }
        } else {
          modValue =
            upgradeData.type === "override"
              ? upgradeData.value
              : modValue + upgradeData.value;
          modType = upgradeData.type;
        }
      });
    });

    return modValue;
  }

  clearLedger(prop) {
    if (this.isLedgerProperty(prop)) {
      const valProp = `system.${prop}.value`;
      const ledgerProp = `system.${prop}.transactions`;
      this.update({
        [valProp]: 0,
        [ledgerProp]: [],
      });
      return foundry.utils.getProperty(this.system, prop);
    }
    return null;
  }

  deltaLedgerProperty(prop, value, reason) {
    if (this.isLedgerProperty(prop)) {
      const valProp = `system.${prop}.value`;
      let newValue = foundry.utils.getProperty(this, valProp);
      newValue += value;
      const ledgerProp = `system.${prop}.transactions`;
      const ledger = foundry.utils.getProperty(this, ledgerProp);
      if (value > 0) {
        ledger.push([
          SystemUtils.Format("CPR.ledger.increaseSentence", {
            property: prop,
            amount: value,
            total: newValue,
          }),
          reason,
        ]);
      } else {
        ledger.push([
          SystemUtils.Format("CPR.ledger.decreaseSentence", {
            property: prop,
            amount: -1 * value,
            total: newValue,
          }),
          reason,
        ]);
      }
      this.update({
        [valProp]: newValue,
        [ledgerProp]: ledger,
      });
      return foundry.utils.getProperty(this.system, prop);
    }
    return null;
  }

  setLedgerProperty(prop, value, reason) {
    if (this.isLedgerProperty(prop)) {
      const valProp = `system.${prop}.value`;
      const ledgerProp = `system.${prop}.transactions`;
      const ledger = foundry.utils.getProperty(this, ledgerProp);
      ledger.push([
        SystemUtils.Format("CPR.ledger.setSentence", {
          property: prop,
          total: value,
        }),
        reason,
      ]);
      this.update({
        [valProp]: value,
        [ledgerProp]: ledger,
      });
      return foundry.utils.getProperty(this.system, prop);
    }
    return null;
  }

  listRecords(prop) {
    if (this.isLedgerProperty(prop)) {
      return foundry.utils.getProperty(this.system, `${prop}.transactions`);
    }
    return null;
  }

  isLedgerProperty(prop) {
    const ledgerData = foundry.utils.getProperty(this.system, prop);
    if (!foundry.utils.hasProperty(ledgerData, "value")) {
      SystemUtils.DisplayMessage(
        "error",
        SystemUtils.Format("CPR.ledger.errorMessage.missingValue", { prop })
      );
      return false;
    }
    if (!foundry.utils.hasProperty(ledgerData, "transactions")) {
      SystemUtils.DisplayMessage(
        "error",
        SystemUtils.Format("CPR.ledger.errorMessage.missingTransactions", {
          prop,
        })
      );
      return false;
    }
    return true;
  }

  getArmorPenaltyMods(stat) {
    const penaltyStats = ["ref", "dex", "move"];
    const penaltyMods = [0];
    if (penaltyStats.includes(stat)) {
      const coverage = ["head", "body"];
      coverage.forEach((location) => {
        const penaltyValue = Number(this._getArmorValue("penalty", location));
        if (penaltyValue > 0) {
          penaltyMods.push(0 - penaltyValue);
        }
      });
    }
    return Math.min(...penaltyMods);
  }

  _getArmorValue(valueType, location) {
    const armors = this.getEquippedArmors(location);
    let sps;
    let penalties;

    if (location === "body") {
      sps = armors.map((a) => a.system.bodyLocation.sp);
    } else if (location === "head") {
      sps = armors.map((a) => a.system.headLocation.sp);
    }

    penalties = armors.map((a) =>
      a.system.penalty < 0 ? Math.abs(a.system.penalty) : a.system.penalty
    );
    penalties = penalties.map(Math.abs);

    penalties.push(0);
    sps.push(0);

    if (valueType === "sp") {
      return Math.max(...sps);
    }
    if (valueType === "penalty") {
      return Math.max(...penalties);
    }
    return 0;
  }

  getEquippedArmors(location) {
    const armors = this.itemTypes.armor;
    const equipped = armors.filter(
      (item) => item.system.equipped === "equipped"
    );

    if (location === "body") {
      return equipped.filter((item) => item.system.isBodyLocation);
    }
    if (location === "head") {
      return equipped.filter((item) => item.system.isHeadLocation);
    }
    if (location === "shield") {
      return equipped.filter((item) => item.system.isShield);
    }
    throw new Error(`Bad location given: ${location}`);
  }

  async updateTrackedArmor(location, id = null) {
    const targetArmor = this.getOwnedItem(id);
    const armorLocation = TextUtils.toTitleCase(location);
    const currentArmor =
      this.system.externalData[`currentArmor${armorLocation}`];
    const armorPath = "system.externalData.currentArmor";
    const update = { value: 0, max: 0 };

    const calculateUpdate = (locationKey) => {
      if (!targetArmor) {
        return { value: 0, max: 0 };
      }
      if (location === "shield") {
        const { value = 0, max = 0 } = targetArmor.system.shieldHitPoints || {};
        return { value, max };
      }
      const sp = targetArmor.system[locationKey]?.sp ?? 0;
      const ablation = targetArmor.system[locationKey]?.ablation ?? 0;
      return { value: sp - ablation, max: sp };
    };

    Object.assign(update, calculateUpdate(`${location}Location`));

    if (currentArmor.id !== id) {
      await this.update({ [`${armorPath}${armorLocation}.id`]: id });
    }

    await this.update({
      [`${armorPath}${armorLocation}.value`]: update.value,
      [`${armorPath}${armorLocation}.max`]: update.max,
    });

    return true;
  }

  createRoll(type, name) {
    switch (type) {
      case CPRRolls.rollTypes.STAT:
        return this._createStatRoll(name);
      case CPRRolls.rollTypes.DEATHSAVE:
        return this._createDeathSaveRoll();
      case CPRRolls.rollTypes.FACEDOWN:
        return this._createFacedownRoll();
      default:
        return undefined;
    }
  }

  _createStatRoll(statName) {
    const niceStatName = SystemUtils.Localize(CPR.statList[statName]);
    const statValue = this.getStat(statName);
    const cprRoll = new CPRRolls.CPRStatRoll(niceStatName, statValue);

    const effects = Array.from(this.allApplicableEffects());
    const allMods = CPRMod.getAllModifiers(effects);
    const filteredMods = allMods.filter(
      (m) => !m.isSituational || (m.isSituational && m.onByDefault)
    );

    const allActionsMods = CPRMod.getRelevantMods(filteredMods, [
      "allActions",
      "allActionsSpeech",
      "allActionsHands",
    ]);

    cprRoll.addMod(allActionsMods);
    cprRoll.addMod([
      {
        value: this.getArmorPenaltyMods(statName),
        source: SystemUtils.Format("CPR.rolls.modifiers.sources.armorPenalty", {
          stat: niceStatName,
        }),
      },
    ]);
    cprRoll.addMod([
      {
        value: this.getWoundStateMods(),
        source: SystemUtils.Localize(
          "CPR.rolls.modifiers.sources.woundStatePenalty"
        ),
      },
    ]);
    return cprRoll;
  }

  _createFacedownRoll() {
    const statName = "cool";
    const niceStatName = SystemUtils.Localize(CPR.statList[statName]);
    const statValue = this.getStat(statName);
    const repValue = this.system.reputation.value;
    const cprRoll = new CPRRolls.CPRFacedownRoll(
      niceStatName,
      statValue,
      repValue
    );

    const effects = Array.from(this.allApplicableEffects());
    const allMods = CPRMod.getAllModifiers(effects);
    const filteredMods = allMods.filter(
      (m) => !m.isSituational || (m.isSituational && m.onByDefault)
    );

    const allActionsMods = CPRMod.getRelevantMods(filteredMods, [
      "allActions",
      "allActionsSpeech",
      "allActionsHands",
    ]);

    cprRoll.addMod(allActionsMods);

    return cprRoll;
  }

  _createDeathSaveRoll() {
    const deathSavePenalty = this.system.derivedStats.deathSave.penalty;
    const deathSaveBasePenalty = this.system.derivedStats.deathSave.basePenalty;
    const bodyStat = this.system.stats.body.value;
    const cprRoll = new CPRRolls.CPRDeathSaveRoll(
      deathSavePenalty,
      deathSaveBasePenalty,
      bodyStat
    );

    const effects = Array.from(this.allApplicableEffects());
    const allMods = CPRMod.getAllModifiers(effects);
    const filteredMods = allMods.filter(
      (m) => !m.isSituational || (m.isSituational && m.onByDefault)
    );

    const deathSavePenaltyMods = CPRMod.getRelevantMods(
      filteredMods,
      "deathSavePenalty"
    );
    cprRoll.addMod(deathSavePenaltyMods);
    return cprRoll;
  }

  hasItemTypeEquipped(itemType) {
    let equipped = false;
    if (this.itemTypes[itemType]) {
      this.itemTypes[itemType].forEach((i) => {
        if (i.system.equipped === "equipped") {
          equipped = true;
        }
      });
    }
    return equipped;
  }

  getRoles() {
    return this.itemTypes.role;
  }

  _getHands() {
    return 2 + this.bonuses.hands;
  }

  _getFreeHands() {
    const equippedWeapons = this.system.weapons.equipped;
    const filteredWeapons = equippedWeapons.filter(
      (w) => w.system && w.system.handsReq !== undefined
    );
    const handsRequired = filteredWeapons.map((w) => w.system.handsReq);
    const totalHandsRequired = handsRequired.reduce((a, b) => a + b, 0);
    return this._getHands() - totalHandsRequired;
  }

  canHoldWeapon(weapon) {
    return weapon.system.handsReq <= this._getFreeHands();
  }

  getEquippedCyberdeck() {
    const cyberdecks = this.itemTypes.cyberdeck;
    const equipped = cyberdecks.filter(
      (item) => item.system.equipped === "equipped"
    );
    return equipped ? equipped[0] : null;
  }

  automaticallyStackItems(newItem) {
    const itemTemplates = SystemUtils.getMixins(newItem.type);
    if (itemTemplates.includes("stackable")) {
      const itemMatch = this.items.find(
        (i) => i.type === newItem.type && i.name === newItem.name
      );
      if (itemMatch) {
        const canStack = !(
          itemTemplates.includes("upgradable") &&
          itemMatch.system.installedUpgrades.length === 0
        );
        if (canStack) {
          let oldAmount = parseInt(itemMatch.system.amount, 10);
          let addedAmount = parseInt(newItem.system.amount, 10);
          if (Number.isNaN(oldAmount)) oldAmount = 1;
          if (Number.isNaN(addedAmount)) addedAmount = 1;
          const newAmount = oldAmount + addedAmount;
          return this.updateEmbeddedDocuments(
            "Item",
            [{ _id: itemMatch.id, "system.amount": newAmount }],
            { diff: false }
          );
        }
      }
    }
    return [];
  }

  async _applyDamage(
    damage,
    bonusDamage,
    location,
    ablation,
    ammoVariety,
    ignoreArmorPercent,
    ignoreBelowSP,
    damageLethal,
    formData
  ) {
    let rawDamageDealt = 0;
    let totalDamageDealt = 0;
    let totalDamageReduction = 0;
    let takenDamage = 0;
    let ignoreArmorEntirely = false;
    let armorSPRef = 0;
    const armors = location === "brain" ? [] : this.getEquippedArmors(location);
    const armorData = {
      value: 0,
      equipped: armors.length > 0,
    };

    if (formData.damageReductionRole) {
      let universalBonusDamageReduction = 0;
      this.itemTypes.role.forEach((r) => {
        if (r.system.universalBonuses.includes("damageReduction")) {
          universalBonusDamageReduction += Math.floor(
            r.system.rank / r.system.bonusRatio
          );
        }
        const subroleUniversalBonuses = r.system.abilities.filter((a) =>
          a.universalBonuses.includes("damageReduction")
        );
        if (subroleUniversalBonuses.length > 0) {
          subroleUniversalBonuses.forEach((b) => {
            universalBonusDamageReduction += Math.floor(b.rank / b.bonusRatio);
          });
        }
      });
      totalDamageReduction += universalBonusDamageReduction;
    }

    if (formData.damageReductionAE) {
      totalDamageReduction += this.bonuses.universalDamageReduction;
    }

    if (location === "brain") {
      const currentHp = this.system.derivedStats.hp.value;
      totalDamageDealt = damage;
      if (formData.brainDamageReduction) {
        totalDamageReduction += this.bonuses.brainDamageReduction;
      }
      takenDamage = Math.max(totalDamageDealt - totalDamageReduction, 0);
      await this.update({
        "system.derivedStats.hp.value": currentHp - takenDamage,
      });
      CPRChat.RenderDamageApplicationCard({
        actor: this,
        damage,
        bonusDamage,
        hpReduction: takenDamage,
        totalDamageDealt,
        location,
        totalDamageReduction,
        armorData,
        brainDamage: true,
      });
      return;
    }

    const shields = this.getEquippedArmors("shield");
    for (const a of armors) {
      if (location !== "head" && location !== "body") {
        // eslint-disable-next-line no-continue
        continue;
      }
      const newValue = await CPRActorUtils.calculateArmorSP(a, location, true);
      if (newValue > armorData.value) {
        armorData.value = newValue;
      }
    }

    if (armorData.value < ignoreBelowSP) {
      ignoreArmorEntirely = true;
    }

    if (ignoreArmorPercent !== 0 && ignoreArmorEntirely === false) {
      armorData.value = Math.round(
        armorData.value - armorData.value * (ignoreArmorPercent / 100)
      );
    }

    let shieldAblation = 0;
    if (shields.length > 0) {
      const shield = shields
        .sort((a, b) =>
          a.system.shieldHitPoints.value > b.system.shieldHitPoints.value
            ? 1
            : -1
        )
        .reverse()[0];
      if (formData.useShield && shield.system.shieldHitPoints.value > 0) {
        shieldAblation = Math.min(
          damage + bonusDamage,
          shield.system.shieldHitPoints.value
        );
        await this._ablateArmor("shield", shieldAblation);
        if (ammoVariety !== "grenade" && ammoVariety !== "rocket") {
          CPRChat.RenderDamageApplicationCard({
            actor: this,
            damage,
            bonusDamage,
            hpReduction: 0,
            totalDamageDealt,
            location,
            armorData,
            ablation: 0,
            shieldAblation,
          });
          return;
        }
        if (shield.system.shieldHitPoints.value > 0) {
          CPRChat.RenderDamageApplicationCard({
            actor: this,
            damage,
            bonusDamage,
            hpReduction: 0,
            totalDamageDealt,
            location,
            armorData,
            ablation: 0,
            shieldAblation,
          });
          return;
        }
      }
    }

    totalDamageDealt += bonusDamage;

    if (damage <= armorData.value && ignoreArmorEntirely === false) {
      takenDamage = Math.max(totalDamageDealt - totalDamageReduction, 0);
      const currentHp = this.system.derivedStats.hp.value;
      await this.update({
        "system.derivedStats.hp.value": currentHp - takenDamage,
      });
      CPRChat.RenderDamageApplicationCard({
        actor: this,
        damage,
        bonusDamage,
        hpReduction: takenDamage,
        rawDamageDealt,
        totalDamageDealt,
        location,
        totalDamageReduction,
        armorData,
        ablation: 0,
        shieldAblation,
      });
      return;
    }

    armorSPRef = ignoreArmorEntirely ? 0 : armorData.value;

    if (location === "head") {
      rawDamageDealt = 2 * (damage - armorSPRef);
      totalDamageDealt += rawDamageDealt;
    } else {
      rawDamageDealt = damage - armorSPRef;
      totalDamageDealt += rawDamageDealt;
    }

    takenDamage = Math.max(totalDamageDealt - totalDamageReduction, 0);

    const currentHp = this.system.derivedStats.hp.value;
    if (takenDamage >= currentHp && !damageLethal) {
      takenDamage = currentHp - 1;
      if (currentHp <= 0) {
        takenDamage = 0;
      }
    }

    await this.update({
      "system.derivedStats.hp.value": currentHp - takenDamage,
    });

    if (armors.length > 0) {
      await this._ablateArmor(location, ablation);
    }
    const cardDisplayAblation = armors.length > 0 ? ablation : 0;
    CPRChat.RenderDamageApplicationCard({
      actor: this,
      damage,
      bonusDamage,
      hpReduction: takenDamage,
      rawDamageDealt,
      totalDamageDealt,
      location,
      totalDamageReduction,
      armorData,
      ignoreArmorPercent,
      ignoreArmorEntirely,
      ignoreBelowSP,
      ablation: cardDisplayAblation,
      shieldAblation,
      damageLethal,
    });
  }

  async _reverseDamage(hpReduction, location, ablation, shieldAblation) {
    const currentHp = this.system.derivedStats.hp.value;
    const maxHp = this.system.derivedStats.hp.max;
    if (maxHp > currentHp + hpReduction) {
      await this.update({
        "system.derivedStats.hp.value": currentHp + hpReduction,
      });
    } else {
      await this.update({ "system.derivedStats.hp.value": maxHp });
    }
    await this._ablateArmor(location, -ablation);
    await this._ablateArmor("shield", -shieldAblation);
  }

  async _ablateArmor(location, ablation) {
    const armorList = this.getEquippedArmors(location);
    const updateList = [];
    let currentArmorValue;
    switch (location) {
      case "head": {
        for (const a of armorList) {
          const currentAblation = Number(a.system.headLocation.ablation) || 0;
          const armorSp = await CPRActorUtils.calculateArmorSP(a, "head");
          const newAblation =
            ablation < 0
              ? Math.max(currentAblation + ablation, 0)
              : Math.min(currentAblation + ablation, armorSp);
          updateList.push({
            _id: a.id,
            "system.headLocation.ablation": newAblation,
          });
        }
        if (updateList.length > 0) {
          await this.updateEmbeddedDocuments("Item", updateList);
        }
        currentArmorValue =
          ablation < 0
            ? Math.min(
                this.system.externalData.currentArmorHead.value - ablation,
                this.system.externalData.currentArmorHead.max
              )
            : Math.max(
                this.system.externalData.currentArmorHead.value - ablation,
                0
              );
        await this.update(
          { "system.externalData.currentArmorHead.value": currentArmorValue },
          { cprAblationUpdate: true }
        );
        break;
      }
      case "body": {
        for (const a of armorList) {
          const currentAblation = Number(a.system.bodyLocation.ablation) || 0;
          const armorSp = await CPRActorUtils.calculateArmorSP(a, "body");
          const newAblation =
            ablation < 0
              ? Math.max(currentAblation + ablation, 0)
              : Math.min(currentAblation + ablation, armorSp);
          updateList.push({
            _id: a.id,
            "system.bodyLocation.ablation": newAblation,
          });
        }
        if (updateList.length > 0) {
          await this.updateEmbeddedDocuments("Item", updateList);
        }
        currentArmorValue =
          ablation < 0
            ? Math.min(
                this.system.externalData.currentArmorBody.value - ablation,
                this.system.externalData.currentArmorBody.max
              )
            : Math.max(
                this.system.externalData.currentArmorBody.value - ablation,
                0
              );
        await this.update(
          { "system.externalData.currentArmorBody.value": currentArmorValue },
          { cprAblationUpdate: true }
        );
        break;
      }
      case "shield": {
        for (const a of armorList) {
          const currentVal = Number(a.system.shieldHitPoints.value) || 0;
          const maxVal = Number(a.system.shieldHitPoints.max) || 0;
          const newVal =
            ablation < 0
              ? Math.min(currentVal - ablation, maxVal)
              : Math.max(currentVal - ablation, 0);
          updateList.push({
            _id: a.id,
            "system.shieldHitPoints.value": newVal,
          });
        }
        if (updateList.length > 0) {
          await this.updateEmbeddedDocuments("Item", updateList);
        }
        currentArmorValue =
          ablation < 0
            ? Math.min(
                this.system.externalData.currentArmorShield.value - ablation,
                this.system.externalData.currentArmorShield.max
              )
            : Math.max(
                this.system.externalData.currentArmorShield.value - ablation,
                0
              );
        await this.update(
          { "system.externalData.currentArmorShield.value": currentArmorValue },
          { cprAblationUpdate: true }
        );
        break;
      }
      default:
    }
  }

  async createEffect(render = true) {
    const effectDoc = await this.createEmbeddedDocuments("ActiveEffect", [
      {
        name: SystemUtils.Localize("CPR.itemSheet.effects.newEffect"),
        icon: "icons/svg/aura.svg",
        origin: this.uuid,
        disabled: false,
      },
    ]);

    return effectDoc[0].sheet.render({ force: render });
  }

  copyEffect(effect) {
    const newEffect = foundry.utils.deepClone(effect);
    return this.createEmbeddedDocuments("ActiveEffect", [newEffect]);
  }

  static async deleteEffect(effect) {
    const setting = game.settings.get(game.system.id, "deleteItemConfirmation");
    if (setting) {
      const dialogMessage = `${SystemUtils.Localize(
        "CPR.dialog.deleteConfirmation.message"
      )} ${effect.name}?`;

      const confirmDelete = await CPRDialog.showDialog(
        { dialogMessage },
        { title: SystemUtils.Localize("CPR.dialog.deleteConfirmation.title") }
      ).catch((err) => LOGGER.debug(err));
      if (!confirmDelete) return;
    }
    effect.delete();
  }

  calcMaxHp() {
    const { stats } = this.system;
    let maxHp = 10 + 5 * Math.ceil((stats.will.value + stats.body.value) / 2);
    maxHp += this.bonuses.maxHp;
    return maxHp;
  }

  _calcMaxHumanity() {
    const cprData = this.system;
    const { stats } = cprData;
    let cyberwarePenalty = 0;
    const installedCyberware = this.itemTypes.cyberware.filter(
      (cw) => cw.system.isInstalledInActor
    );
    installedCyberware.forEach((cyberware) => {
      if (cyberware.system.type === "borgware") {
        cyberwarePenalty += 4;
      } else if (parseInt(cyberware.system.humanityLoss.static, 10) > 0) {
        cyberwarePenalty += 2;
      }
    });
    let maxHumanity = 10 * stats.emp.max - cyberwarePenalty;
    maxHumanity += this.bonuses.maxHumanity;
    return maxHumanity;
  }

  async setMaxHumanity() {
    const maxHumanity = this._calcMaxHumanity();
    const { humanity } = this.system.derivedStats;
    if (humanity.max === humanity.value && maxHumanity < humanity.max) {
      await this.update({
        "system.derivedStats.humanity.max": maxHumanity,
        "system.derivedStats.humanity.value": maxHumanity,
        "system.stats.emp.value": Math.floor(humanity.value / 10),
      });
    } else {
      await this.update({
        "system.derivedStats.humanity.max": maxHumanity,
        "system.stats.emp.value": Math.floor(humanity.value / 10),
      });
    }
  }

  async loseHumanityValue(itemArray, humanityLossType) {
    if (humanityLossType === "none") {
      return this.setMaxHumanity();
    }

    const { humanity } = this.system.derivedStats;
    let value = Number.isInteger(humanity.value)
      ? humanity.value
      : humanity.max;
    for (const item of itemArray) {
      const formula = `${item.system.humanityLoss[humanityLossType]}`;
      const humRoll = new CPRRolls.CPRHumanityLossRoll(item.name, formula);
      await humRoll.roll();
      value -= humRoll.resultTotal;
      humRoll.entityData = {
        actor: this.id,
        static: humanityLossType === "static",
      };
      CPRChat.RenderRollCard(humRoll);
    }

    if (value <= 0) {
      Rules.lawyer(false, "CPR.messages.youCyberpsycho");
    }

    await this.update({ "system.derivedStats.humanity.value": value });
    return this.setMaxHumanity();
  }

  setLifepath(lifepathData) {
    return this.update({ "system.lifepath": lifepathData });
  }

  async handleMookDraggedItem(item) {
    if (item.type === "criticalInjury") {
      return item;
    }

    const allInstalled = item.recursiveGetAllInstalledItems();

    if (item.type === "cyberware") {
      const installResult = await this.installCyberware(item._id);
      if (!installResult) {
        const deleteInstalled = allInstalled.map((i) => i._id);
        return this.deleteEmbeddedDocuments(
          "Item",
          [...deleteInstalled, item._id],
          {
            deleteInstalled: true,
          }
        );
      }
    }

    const updateData = [];
    if (SystemUtils.hasMixin(item.type, "equippable")) {
      updateData.push({ _id: item._id, "system.equipped": "equipped" });
    }
    allInstalled.forEach((i) => {
      if (SystemUtils.hasMixin(i.type, "equippable")) {
        updateData.push({ _id: i._id, "system.equipped": "equipped" });
      }
    });

    return this.updateEmbeddedDocuments("Item", updateData);
  }
}