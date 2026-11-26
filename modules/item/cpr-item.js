import * as CPRRolls from "../rolls/cpr-rolls.js";
import LOGGER from "../utils/cpr-logger.js";
import SystemUtils from "../utils/cpr-systemUtils.js";

// Item mixins
import Attackable from "./mixins/cpr-attackable.js";
import Effects from "./mixins/cpr-effects.js";
import Electronic from "./mixins/cpr-electronic.js";
import Equippable from "./mixins/cpr-equippable.js";
import Loadable from "./mixins/cpr-loadable.js";
import Installable from "./mixins/cpr-installable.js";
import Physical from "./mixins/cpr-physical.js";
import Quality from "./mixins/cpr-quality.js";
import Stackable from "./mixins/cpr-stackable.js";
import Upgradable from "./mixins/cpr-upgradable.js";
import Valuable from "./mixins/cpr-valuable.js";
import Container, { ContainerUtils } from "./mixins/cpr-container.js";

/**
 * Extend the base Item document class provided by Foundry.
 * @extends {foundry.documents.Item}
 */
export default class CPRItem extends foundry.documents.Item {
  /** @override */
  static async create(data, options) {
    const item = await super.create(data, options);
    if (!item || !item.system.hasInstalled || item.pack) return item;

    if (!item.parent && item.flags.cprInstallTree) {
      await item.importInstalledToWorld(true);
    } else if (
      !item.parent &&
      item.system.hasInstalled &&
      !item.flags.cprInstallTree
    ) {
      const installedItemList = item.system.installedItems.list
        .map((id) => game.items.get(id))
        .filter(Boolean);
      await item.update({
        "system.installedItems": { list: [], usedSlots: 0 },
      });
      await item.installItems(installedItemList);
    }

    return item;
  }

  /** @override */
  update(data, options = {}) {
    const cprData = data;
    if (
      data["system.type"] === "cyberwareInternal" ||
      data["system.type"] === "cyberwareExternal" ||
      data["system.type"] === "fashionware"
    ) {
      cprData["system.isFoundational"] = false;
    }
    if (this.type === "weapon" && "system.dvTable" in data) {
      cprData["system.dvTable"] =
        data["system.dvTable"] === null ? "" : data["system.dvTable"];
    }

    const usage = data["system.usage"];
    if (usage && usage !== this.system.usage) {
      if (usage !== "toggled" && usage !== "snorted") {
        this.effects.forEach((e) => {
          if (e.disabled) {
            this.toggleEffect(e._id);
          }
        });
      }
    }
    return super.update(cprData, options);
  }

  /** @override */
  async delete(context) {
    if (!this.system.hasInstalled || this.pack) return super.delete(context);

    const formData = await ContainerUtils.confirmContainerDelete(this);
    if (!formData) {
      return LOGGER.debug("Form submission cancelled or dialog closed.");
    }
    if (formData.deleteInstalled) {
      const deleteItems = this.recursiveGetAllInstalledItems().map((i) => i.id);
      await foundry.documents.Item.implementation.deleteDocuments(deleteItems);

      const showInstallFlag = { [`-=${this.id}`]: null };
      deleteItems.forEach((id) => {
        showInstallFlag[`-=${id}`] = null;
      });
      await game.user.setFlag(
        game.system.id,
        "showInstalledList",
        showInstallFlag
      );
    }
    return super.delete(context);
  }

  /** @public */
  loadMixins() {
    const mixins = SystemUtils.getMixins(this.type);
    const cprItemData = this.system;
    for (let m = 0; m < mixins.length; m += 1) {
      switch (mixins[m]) {
        case "attackable":
          Attackable.call(this);
          break;
        case "effects":
          Effects.call(this);
          cprItemData.allowedUsage = this.getAllowedUsage();
          break;
        case "electronic":
          Electronic.call(this);
          break;
        case "equippable":
          Equippable.call(this);
          break;
        case "loadable":
          Loadable.call(this);
          break;
        case "installable":
          Installable.call(this);
          break;
        case "container":
          Container.call(this);
          break;
        case "physical":
          Physical.call(this);
          break;
        case "quality":
          Quality.call(this);
          break;
        case "stackable":
          Stackable.call(this);
          break;
        case "upgradable":
          Upgradable.call(this);
          break;
        case "valuable":
          Valuable.call(this);
          break;
        default:
          LOGGER.warn(`Tried to load an unknown mixin, ${mixins[m]}`);
      }
    }
  }

  /** @override */
  prepareDerivedData() {
    super.prepareDerivedData();
    this.loadMixins();
  }

  /** @override */
  toCompendium(pack, options) {
    const data = super.toCompendium(pack, options);
    const containerTypes = SystemUtils.getDocTypesFromMixin("container");
    if (!containerTypes.includes(this.type)) {
      return data;
    }

    const cprInstallTree = this.createInstalledObjectData();
    const flags = foundry.utils.deepClone(data.flags ?? this.flags);
    flags.cprInstallTree = cprInstallTree;
    data.flags = flags;

    return data;
  }

  /** @override */
  static async fromDropData(data, options) {
    const item = await super.fromDropData(data, options);
    const containerTypes = SystemUtils.getDocTypesFromMixin("container");
    if (!containerTypes.includes(item.type) || !item.parent) {
      return item;
    }

    const cprInstallTree = item.createInstalledObjectData();
    const flags = foundry.utils.deepClone(item.flags);
    flags.cprInstallTree = cprInstallTree;

    await item.update({ flags });
    return item;
  }

  /** @override */
  async importFromJSON(json) {
    const item = await super.importFromJSON(json);
    if (item.flags.cprInstallTree) {
      return item.importInstalledToWorld(true);
    }
    return item;
  }

  doAction(actor, actionAttributes) {
    switch (this.type) {
      case "cyberware":
        return this._cyberwareAction(actor, actionAttributes);
      case "itemUpgrade":
        return this._itemUpgradeAction(actor, actionAttributes);
      case "weapon":
        return this._weaponAction(actor, actionAttributes);
      case "ammo":
        return this._ammoAction(actionAttributes);
      default:
        return Promise.resolve();
    }
  }

  _itemUpgradeAction(actor, actionAttributes) {
    if (
      this.system.type === "weapon" &&
      this.system.modifiers.secondaryWeapon.configured
    ) {
      return this._weaponAction(actor, actionAttributes);
    }
    return null;
  }

  confirmRoll(cprRoll) {
    const itemType = this.type;
    const cprItemData = this.system;
    const localCprRoll = cprRoll;

    if (SystemUtils.hasMixin(itemType, "loadable")) {
      if (localCprRoll instanceof CPRRolls.CPRAttackRoll && cprItemData.isRanged) {
        this.dischargeItem(localCprRoll);
        const ammoType = this._getLoadedAmmoProp("type");
        if (ammoType !== "undefined") {
          localCprRoll.rollCardExtraArgs.ammoType = ammoType;
        }
      }
      if (localCprRoll instanceof CPRRolls.CPRDamageRoll && localCprRoll.isAutofire) {
        localCprRoll.setAutofire();
      }
    }
    return localCprRoll;
  }

  toggleFavorite() {
    this.update({ "system.favorite": !this.system.favorite });
  }

  createRoll(type, actor, extraData = []) {
    switch (type) {
      case CPRRolls.rollTypes.SKILL:
        return this._createSkillRoll(actor);
      case CPRRolls.rollTypes.INTERFACEABILITY:
        return this._createInterfaceRoll(actor, extraData);
      case CPRRolls.rollTypes.ROLEABILITY:
        return this._createRoleRoll(type, actor, extraData);
      case CPRRolls.rollTypes.SUPPRESSIVE:
      case CPRRolls.rollTypes.AUTOFIRE:
      case CPRRolls.rollTypes.AIMED:
      case CPRRolls.rollTypes.ATTACK:
        return this._createAttackRoll(type, actor);
      case CPRRolls.rollTypes.DAMAGE: {
        const damageType = extraData.damageType ? extraData.damageType : type;
        return this._createDamageRoll(damageType, actor);
      }
      case CPRRolls.rollTypes.CYBERDECKPROGRAM:
        return this._createCyberdeckRoll(actor, extraData);
      default:
        return null;
    }
  }
}