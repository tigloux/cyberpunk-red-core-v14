/* eslint-disable no-await-in-loop */
import LOGGER from "../../utils/cpr-logger.js";
import SystemUtils from "../../utils/cpr-systemUtils.js";
import CPRDialog from "../../dialog/cpr-dialog-application.js";

export class ContainerUtils {
  static async confirmContainerDelete() {
    return CPRDialog.showDialog(
      { deleteInstalled: game.settings.get(game.system.id, "deleteContainer") },
      {
        title: SystemUtils.Localize("CPR.dialog.deleteContainer.title"),
        template: `systems/${game.system.id}/templates/dialog/cpr-delete-container-prompt.hbs`,
      }
    ).catch((err) => LOGGER.debug(err));
  }
}

const Container = function Container() {
  this.availableInstallSlots = function availableInstallSlots() {
    const itemTemplates = SystemUtils.getDocTypesFromMixin("upgradable");
    let totalSlots = this.system.installedItems.slots;
    if (itemTemplates.includes(this.type)) {
      const upgradeData = this.getTotalUpgradeValues("slots");
      totalSlots =
        upgradeData.type === "override"
          ? upgradeData.value
          : totalSlots + upgradeData.value;
    }
    return parseInt(totalSlots - this.system.installedItems.usedSlots, 10);
  };

  this.getInstalledItems = function getInstalledItems(type = false) {
    let actor = false;
    if (this.documentName === "Actor") {
      actor = this;
    } else if (this.isEmbedded) {
      actor = this.actor;
    }

    const installedItems = [];
    this.system.installedItems.list.forEach((id) => {
      const item = actor ? actor.getOwnedItem(id) : game.items.get(id);
      if (item && (!type || item?.type === type)) {
        installedItems.push(item);
      }
    });
    return installedItems;
  };

  this.getInstallableItems = function getInstallableItems(type = false) {
    let actor = false;
    if (this.documentName === "Actor") {
      actor = this;
    } else if (this.isEmbedded) {
      actor = this.actor;
    }

    const allowedTypes = type
      ? [type]
      : this.system.installedItems.allowedTypes;

    let installableItems = actor
      ? actor.items.filter((i) => allowedTypes.includes(i.type))
      : game.items.filter((i) => allowedTypes.includes(i.type));

    installableItems = installableItems.filter((i) => {
      if (i.type === "itemUpgrade" && this.type !== i.system.type) {
        return false;
      }
      return true;
    });

    return installableItems;
  };

  this.recursiveGetAllInstalledItems =
    function recursiveGetAllInstalledItems() {
      const installedItems = [];
      const containerTypes = SystemUtils.getDocTypesFromMixin("container");

      let actor = false;
      if (this.documentName === "Actor") {
        actor = this;
      } else if (this.isEmbedded) {
        actor = this.actor;
      }
      if (this.system.hasInstalled) {
        let idList = this.system.installedItems.list;
        while (idList.length > 0) {
          for (const id of idList) {
            const item = actor ? actor.getOwnedItem(id) : game.items.get(id);
            if (item) {
              if (containerTypes.includes(item.type)) {
                idList = idList.concat(item.system.installedItems.list);
              }
              installedItems.push(item);
            }
            idList = idList.filter((itemId) => itemId !== id);
          }
        }
      }
      return installedItems;
    };

  this.canInstallItems = function canInstallItems(itemList) {
    if (!Array.isArray(itemList)) {
      LOGGER.debug(
        `CPRActor.canInstallItems argument is not an array: ${itemList}`
      );
      return false;
    }

    let result = this.system.installedItems.allowed;
    let totalInstallationSize = 0;

    itemList.forEach((item) => {
      if (
        this.system.installedItems.allowedTypes.includes(item.type) &&
        SystemUtils.getMixins(item.type).includes("installable")
      ) {
        totalInstallationSize += item.system.size;
      } else {
        SystemUtils.DisplayMessage(
          "error",
          SystemUtils.Format("CPR.messages.installInvalidType", {
            target: this.name,
            item: item.name,
          })
        );
        result = false;
      }
    });

    if (this.documentName === "Item") {
      const availableSlots = this.availableInstallSlots();
      if (totalInstallationSize > availableSlots) {
        SystemUtils.DisplayMessage(
          "error",
          SystemUtils.Format("CPR.messages.installInsufficientSlots", {
            item: this.name,
          })
        );
        result = false;
      }
    }

    return result;
  };

  this.installItems = async function installItems(itemList) {
    if (!Array.isArray(itemList)) {
      Promise.reject(
        new Error(`CPRItem.installItems argument is not an array: ${itemList}`)
      );
      return false;
    }

    const updateList = [];
    if (!this.canInstallItems(itemList)) {
      SystemUtils.DisplayMessage(
        "warn",
        "CPR.messages.installableNotConfigured"
      );
      return false;
    }

    const actor = this.isOwned ? this.actor : false;
    const installedItems = foundry.utils.deepClone(this.system.installedItems);
    const equippableTypes = SystemUtils.getDocTypesFromMixin("equippable");

    for (const item of itemList) {
      // eslint-disable-next-line no-continue
      if (installedItems.list.includes(item.id)) continue;
      installedItems.list.push(item.id);
      installedItems.usedSlots += item.system.size;
      const itemData = { _id: item.id };

      if (equippableTypes.includes(item.type)) {
        itemData["system.equipped"] = equippableTypes.includes(this.type)
          ? this.system.equipped
          : "equipped";
      }
      updateList.push(itemData);
    }
    updateList.push({ _id: this.id, "system.installedItems": installedItems });

    if (actor) {
      return actor
        .updateEmbeddedDocuments("Item", updateList)
        .then((list) => list.length > 0);
    }

    const update =
      this.documentName === "Actor"
        ? !!(await this.update({ "system.installedItems": installedItems }))
        : !!(await this.installWorldItems(itemList, installedItems));

    if (!this.isEmbedded) ui.items?.render();
    return update;
  };

  this.installWorldItems = async function installWorldItems(
    itemList,
    installedItems
  ) {
    const ItemCls = foundry.documents.Item.implementation;
    const newItems = await ItemCls.createDocuments(itemList);
    const newItemIDs = newItems.map((i) => i.id);

    const oldItemIDs = itemList.map((i) => i.id);
    const currentInstalledIDs = installedItems.list;
    const difference = currentInstalledIDs.filter(
      (id) => !oldItemIDs.includes(id)
    );
    installedItems.list = [...difference, ...newItemIDs];

    for (const item of newItems) {
      // eslint-disable-next-line no-continue
      if (!item.system.hasInstalled) continue;
      const reinstallList = item.system.installedItems.list
        .map((id) => game.items.get(id))
        .filter(Boolean);
      await item.installWorldItems(reinstallList, item.system.installedItems);
    }
    return this.update({ "system.installedItems": installedItems });
  };

  this.uninstallItems = async function uninstallItems(
    uninstallList,
    options = { recursive: false, unloadAmmo: true }
  ) {
    if (!Array.isArray(uninstallList)) {
      return Promise.reject(
        new Error(
          `Container.uninstallItems argument is not an array: ${uninstallList}`
        )
      );
    }
    const containerTypes = SystemUtils.getDocTypesFromMixin("container");
    const actor = this.isOwned ? this.actor : false;
    const installedIds = foundry.utils.deepClone(
      this.system.installedItems.list
    );

    const uninstallPromises = [];
    for (const item of uninstallList) {
      const index = installedIds.indexOf(item.id);
      if (index !== -1) installedIds.splice(index, 1);

      if (options.recursive && containerTypes.includes(item.type)) {
        const recursiveUninstalled = item.getInstalledItems();
        if (recursiveUninstalled.length > 0) {
          uninstallPromises.push(
            item.uninstallItems(recursiveUninstalled, { recursive: true })
          );
        }
      }
    }
    await Promise.all(uninstallPromises);

    const uninstalledPrograms = uninstallList.filter(
      (i) => i.type === "program"
    );
    if (uninstalledPrograms.length > 0 && this.type === "cyberdeck") {
      await this.uninstallPrograms(uninstalledPrograms);
    }

    const loadableTypes = SystemUtils.getDocTypesFromMixin("loadable");
    const uninstalledMagUpgrade = uninstallList.find(
      (i) => i.type === "itemUpgrade" && i.system.modifiers.magazine.value
    );
    if (loadableTypes.includes(this.type) && uninstalledMagUpgrade) {
      await this.syncMagazine();
    }

    const uninstalledAmmo = uninstallList.filter((i) => i.type === "ammo");
    if (
      options.unloadAmmo &&
      uninstalledAmmo.length > 0 &&
      loadableTypes.includes(this.type)
    ) {
      await this.unload();
    }

    let usedSlots = 0;
    if (this.documentName === "Item") {
      installedIds.forEach((i) => {
        const item = actor ? actor.getOwnedItem(i) : game.items.get(i);
        if (item) usedSlots += item.system.size;
      });
    }

    const updates = await this.update({
      "system.installedItems.list": installedIds,
      "system.installedItems.usedSlots": usedSlots,
    });

    if (!this.isEmbedded) ui.items?.render();
    return updates;
  };

  this.resetInstalled = async function resetInstalled(all = false) {
    let actor = false;
    if (this.documentName === "Actor") {
      actor = this;
    } else if (this.isEmbedded) {
      actor = this.actor;
    }

    const installedItems =
      this.documentName === "Actor" && all
        ? this.items
        : this.recursiveGetAllInstalledItems();
    const containerTypes = SystemUtils.getDocTypesFromMixin("container");
    const installableTypes = SystemUtils.getDocTypesFromMixin("installable");
    const relevantItems = installedItems.filter(
      (i) =>
        containerTypes.includes(i.type) || installableTypes.includes(i.type)
    );
    const keepInstalledList = [];
    const updateList = [];
    for (const item of relevantItems) {
      const updateData = { _id: item.id };
      if (item.system.installedItems?.list) {
        updateData["system.installedItems.list"] = [];
      }
      if (item.system.installedItems?.slots) {
        updateData["system.installedItems.usedSlots"] = 0;
      }
      if (item.type === "program") {
        updateData["system.isRezzed"] = false;
      }
      if (item.system.core) {
        keepInstalledList.push(item.id);
      }
      updateList.push(updateData);
    }
    await this.update({ "system.installedItems.list": keepInstalledList });
    if (actor) {
      return actor.updateEmbeddedDocuments("Item", updateList);
    }
    return foundry.documents.Item.implementation.updateDocuments(updateList);
  };

  this.createInstalledItemsOnActor = async function createInstalledItemsOnActor(
    imported = false
  ) {
    const actor = this.parent;
    const creationList = [];

    if (imported) {
      for (const itemData of this.flags.cprInstallTree) {
        creationList.push(itemData);
      }
    } else {
      for (const installedId of this.system.installedItems.list) {
        const installedItem = game.items.get(installedId);
        if (installedItem) creationList.push(installedItem.toObject());
      }
    }

    const newInstalledList = [];
    if (creationList.length > 0) {
      const createdItems = await actor.createEmbeddedDocuments(
        "Item",
        creationList,
        { createInstalled: false }
      );

      for (const item of createdItems) {
        newInstalledList.push(item.id);
        if (item.system.hasInstalled) {
          await item.createInstalledItemsOnActor(!!item.flags.cprInstallTree);
        }
      }
    }

    const flags = foundry.utils.deepClone(this.flags);
    if (this.flags.cprInstallTree) {
      flags["-=cprInstallTree"] = null;
    }
    return actor.updateEmbeddedDocuments("Item", [
      { _id: this._id, flags, "system.installedItems.list": newInstalledList },
    ]);
  };

  this.importInstalledToWorld = async function importInstalledToWorld(
    recursive
  ) {
    const ItemCls = foundry.documents.Item.implementation;
    const newInstalledList = [];
    const flags = foundry.utils.deepClone(this.flags);
    const newItems = await ItemCls.createDocuments(flags.cprInstallTree);
    for (const newItem of newItems) {
      newInstalledList.push(newItem.id);
      if (recursive && newItem.flags.cprInstallTree) {
        await newItem.importInstalledToWorld(recursive);
      }
    }
    flags["-=cprInstallTree"] = null;
    await this.update({
      flags,
      "system.installedItems.list": newInstalledList,
    });
    ui.items?.render();
  };

  this.convertInstalledIdsToObjects = function convertInstalledIdsToObject(
    actor
  ) {
    const installedIds = this.system.installedItems.list;
    const installedItemData = installedIds
      .map((id) => {
        const doc = actor ? actor.getOwnedItem(id) : game.items.get(id);
        if (!doc) return null;
        const itemObject = doc.toObject();
        if (itemObject.type === "ammo") {
          itemObject.system.amount = 0;
        }
        return itemObject;
      })
      .filter(Boolean);
    return installedItemData.length > 0 ? installedItemData : undefined;
  };

  this.createInstalledObjectData = function createInstalledObjectData() {
    function nestItemObjects(parentItem) {
      const containerTypes = SystemUtils.getDocTypesFromMixin("container");
      const installedItems = parentItem.getInstalledItems();
      const cprInstallTree = parentItem.convertInstalledIdsToObjects(
        parentItem.actor
      );
      for (const childItem of installedItems) {
        if (
          containerTypes.includes(childItem.type) &&
          childItem.system.hasInstalled
        ) {
          const childObject = cprInstallTree.find(
            (o) => o._id === childItem._id
          );
          if (childObject) {
            childObject.flags.cprInstallTree = nestItemObjects(childItem);
          }
        }
      }
      return cprInstallTree;
    }

    return nestItemObjects(this);
  };

  this.flattenInstallTree = function flattenInstallTree(tree) {
    const masterList = [];
    for (const itemData of tree) {
      masterList.push(itemData);
      if (itemData.flags.cprInstallTree?.length > 0) {
        masterList.push(...this.flattenInstallTree(itemData.flags.cprInstallTree));
      }
    }
    return masterList;
  };
};

export default Container;