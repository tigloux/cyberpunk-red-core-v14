import CPRActorSheet from "./cpr-actor-sheet.js";
import LOGGER from "../../utils/cpr-logger.js";
import SystemUtils from "../../utils/cpr-systemUtils.js";
import CPRChat from "../../chat/cpr-chat.js";
import CPRItem from "../../item/cpr-item.js";
import CPRDialog from "../../dialog/cpr-dialog-application.js";

const { TextEditor } = foundry.applications.ux;

/**
 * Implement the sheet for containers and shop keepers (ActorSheetV2).
 */
export default class CPRContainerActorSheet extends CPRActorSheet {
  static DEFAULT_OPTIONS = {
    classes: ["cpr", "sheet", "actor", "container"],
    position: {
      width: 1000,
      height: "auto",
    },
    window: {
      resizable: true,
    },
  };

  static PARTS = {
    sheet: {
      template: "systems/cyberpunk-red-core/templates/actor/cpr-container-sheet.hbs",
      scrollable: [""],
    },
  };

  /** @inheritdoc */
  _initializeApplicationOptions(options) {
    const initialized = super._initializeApplicationOptions(options);
    if (game.settings.get(game.system.id, "resizeCPRSheets")) {
      initialized.position.height = 750;
    }
    return initialized;
  }

  /**
   * Prepare context data for Container sheet rendering.
   * @override
   */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);

    context.userOwnedActors = [];
    game.actors
      .filter((a) => a.isOwner && a.type === "character")
      .forEach((a) => {
        context.userOwnedActors.push({ id: a.id, name: a.name });
      });
    context.userOwnedActors.unshift({ id: "", name: "--" });

    if (game.user.character !== undefined && game.user.character !== null) {
      context.userCharacter = game.user.character.id;
      if (!context.tradePartnerId) {
        context.tradePartnerId = game.user.character.id;
      }
      if (this.tradePartnerId) {
        context.tradePartnerId = this.tradePartnerId;
      }
    } else {
      context.userCharacter = "";
      context.tradePartnerId = this.tradePartnerId;
    }
    return context;
  }

  /**
   * Attach native DOM listeners specific to the Container sheet.
   * @override
   */
  _onRender(context, options) {
    super._onRender(context, options);
    const html = this.element;

    html.querySelectorAll('select[name="trade-with-dropdown"]').forEach((el) => {
      el.addEventListener("change", (event) => this._setTradePartner(event));
    });

    html.querySelectorAll(".container-type-dropdown").forEach((el) => {
      el.addEventListener("change", (event) => this._setContainerType(event));
    });

    html.querySelectorAll(".checkbox-toggle").forEach((el) => {
      el.addEventListener("click", (event) => this._checkboxToggle(event));
    });

    html.querySelectorAll(".eurobucks-input-button").forEach((el) => {
      el.addEventListener("click", (event) => this._updateEurobucks(event));
    });

    html.querySelectorAll(".eurobucks-open-ledger").forEach((el) => {
      el.addEventListener("click", () => this.showLedger("wealth"));
    });

    html.querySelectorAll(".vendor-configure-sell-to").forEach((el) => {
      el.addEventListener("click", () => this._configureSellTo());
    });
  }

  async _itemAction(event) {
    const itemId = SystemUtils.GetEventDatum(event, "data-item-id");
    const item = this.actor.getOwnedItem(itemId);
    const actionType = SystemUtils.GetEventDatum(event, "data-action-type");
    if (item) {
      switch (actionType) {
        case "delete": {
          await this._deleteOwnedItem(item);
          break;
        }
        case "purchase": {
          await this._purchaseItem(item, true);
          break;
        }
        case "purchaseFraction": {
          this._purchaseItem(item, false);
          break;
        }
        default: {
          item.doAction(this.actor, event.currentTarget.attributes);
        }
      }
      if (actionType !== "delete" && actionType !== "purchase") {
        this._updateOwnedItem(item);
      }
    }
  }

  _renderItemCard(event) {
    const itemId = CPRActorSheet._getItemId(event);
    const item = this.actor.items.find((i) => i._id === itemId);
    if (event.ctrlKey) {
      CPRChat.RenderItemCard(item);
    } else {
      const playersCanModify = foundry.utils.getProperty(
        this.actor,
        `flags.${game.system.id}.players-modify`
      );
      if (playersCanModify || game.user.isGM) {
        item.sheet.render({ force: true, editable: true });
      } else {
        item.sheet.render({ force: true, editable: false });
      }
    }
  }

  _setTradePartner(event) {
    this.tradePartnerId = event.currentTarget.value;
  }

  async _purchaseItem(item, all) {
    let { tradePartnerId } = this;
    if (tradePartnerId === undefined || tradePartnerId === "") {
      if (!game.user.isGM && game.user.character) {
        tradePartnerId = game.user.character._id;
      } else {
        SystemUtils.DisplayMessage(
          "warn",
          SystemUtils.Localize("CPR.messages.tradeWithWarn")
        );
        return;
      }
    }

    if (!this.actor.isOwner) {
      SystemUtils.DisplayMessage(
        "warn",
        SystemUtils.Localize("CPR.messages.insufficientPermissions")
      );
      return;
    }
    const containerTypes = SystemUtils.getDocTypesFromMixin("container");
    const transferredItemData = foundry.utils.deepClone(item);

    if (SystemUtils.hasMixin(item.type, "container")) {
      transferredItemData.flags.cprInstallTree = item.createInstalledObjectData();
    }

    let cost = 0;
    if (
      item.type === "ammo" &&
      item.system.variety !== "grenade" &&
      item.system.variety !== "rocket"
    ) {
      cost = item.system.price.market / 10;
    } else {
      cost = item.system.price.market;
    }

    if (!all) {
      let formData = {
        header: SystemUtils.Format("CPR.dialog.purchasePart.text", {
          itemName: item.name,
        }),
        purchaseAmount: Math.ceil(item.system.amount / 2),
      };

      formData = await CPRDialog.showDialog(formData, {
        title: SystemUtils.Localize("CPR.dialog.purchasePart.title"),
        template: `systems/${game.system.id}/templates/dialog/cpr-purchase-part-prompt.hbs`,
      }).catch((err) => LOGGER.debug(err));

      const inventoryAmount =
        typeof item.system.amount !== "undefined"
          ? parseInt(item.system.amount, 10)
          : 1;
      if (formData === undefined) return;

      const newAmount = parseInt(formData.purchaseAmount, 10);
      if (newAmount < 1 || newAmount >= inventoryAmount) {
        SystemUtils.DisplayMessage(
          "warn",
          SystemUtils.Localize("CPR.dialog.purchasePart.wrongAmountWarning")
        );
        return;
      }
      transferredItemData.system.amount = newAmount;
      cost *= newAmount;
    } else {
      cost *=
        typeof item.system.amount !== "undefined"
          ? parseInt(item.system.amount, 10)
          : 1;
    }

    const tradePartnerActor = game.actors.get(tradePartnerId);
    if (
      !foundry.utils.getProperty(
        this.actor,
        `flags.${game.system.id}.items-free`
      )
    ) {
      if (tradePartnerActor.system.wealth.value < cost) {
        SystemUtils.DisplayMessage(
          "warn",
          SystemUtils.Localize("CPR.messages.tradePriceWarn")
        );
        return;
      }
      const { amount } = transferredItemData.system;
      const username = game.user.name;
      const reason =
        amount > 1
          ? `${SystemUtils.Format(
              "CPR.containerSheet.tradeLog.multiplePurchased",
              { amount, name: item.name, price: cost }
            )} - ${username}`
          : `${SystemUtils.Format(
              "CPR.containerSheet.tradeLog.singlePurchased",
              { name: item.name, price: cost }
            )} - ${username}`;
      const vendorReason = `${SystemUtils.Format(
        "CPR.containerSheet.tradeLog.vendorSold",
        {
          name: item.name,
          quantity: amount,
          purchaser: tradePartnerActor.name,
          price: cost,
        }
      )} - ${username}`;
      await tradePartnerActor.deltaLedgerProperty("wealth", -1 * cost, reason);
      await this.actor.recordTransaction(cost, vendorReason, this.actor);
    }

    if (
      tradePartnerActor.automaticallyStackItems(
        new CPRItem(transferredItemData)
      ).length === 0
    ) {
      await tradePartnerActor.createEmbeddedDocuments("Item", [
        transferredItemData,
      ]);
    }

    if (
      !foundry.utils.getProperty(
        this.actor,
        `flags.${game.system.id}.infinite-stock`
      )
    ) {
      if (all) {
        const deleteList = [item._id];
        if (
          containerTypes.includes(item.type) &&
          item.isOwned === true &&
          item.system.hasInstalled
        ) {
          const deleteItemList = item.recursiveGetAllInstalledItems();
          for (const installedItem of deleteItemList) {
            deleteList.push(installedItem._id);
          }
        }
        await this.actor.deleteEmbeddedDocuments("Item", deleteList);
      } else {
        const keepAmount =
          item.system.amount - transferredItemData.system.amount;
        await this.actor.updateEmbeddedDocuments("Item", [
          { _id: item.id, "system.amount": keepAmount },
        ]);
      }
    }
  }

  async _sellItemTo(tradePartnerId, item) {
    if (!this.actor.isOwner) {
      SystemUtils.DisplayMessage(
        "warn",
        SystemUtils.Localize("CPR.messages.insufficientPermissions")
      );
      return;
    }

    const cprItemData = item.system;
    let cprItemName = item.name;
    const amount = cprItemData.amount ? parseInt(cprItemData.amount, 10) : 1;
    const vendorData = this.actor.system;
    const vendorConfig = vendorData.vendor;
    const tradePartnerActor = game.actors.get(tradePartnerId);
    const username = game.user.name;

    let cost = 0;
    if (
      item.type === "ammo" &&
      cprItemData.variety !== "grenade" &&
      cprItemData.variety !== "rocket"
    ) {
      cost = parseInt(parseInt(cprItemData.price.market, 10) / 10, 10);
    } else {
      cost = parseInt(cprItemData.price.market, 10);
    }
    const percent = parseInt(
      vendorConfig.itemTypes[item.type].purchasePercentage,
      10
    );

    const containerTypes = SystemUtils.getDocTypesFromMixin("container");
    let vendorOffer = parseInt((amount * cost * percent) / 100, 10);
    vendorOffer = Math.min(vendorOffer, vendorData.wealth.value);

    if (cprItemData.isUpgraded) {
      cprItemName = `${SystemUtils.Localize(
        "CPR.global.generic.upgraded"
      )} ${cprItemName}`;
    }

    const dialogMessage = `${SystemUtils.Format(
      "CPR.dialog.container.vendor.offerToBuy",
      {
        vendorName: this.actor.name,
        vendorOffer,
        itemName: cprItemName,
        percent,
      }
    )}`;

    const dialogData = await CPRDialog.showDialog(
      { dialogMessage },
      {
        title: SystemUtils.Localize(
          "CPR.dialog.container.vendor.purchaseOrderTitle"
        ),
      }
    ).catch((err) => LOGGER.debug(err));

    if (dialogData !== undefined) {
      const loadableTypes = SystemUtils.getDocTypesFromMixin("loadable");
      if (loadableTypes.includes(item.type) && item.system.hasAmmoLoaded) {
        await item.unload();
      }
      let createItems = [item];
      const deleteItems = [item._id];
      if (containerTypes.includes(item.type) && item.system.hasInstalled) {
        const deleteItemList = item.recursiveGetAllInstalledItems();
        for (const installedItem of deleteItemList) {
          deleteItems.push(installedItem._id);
        }
      }

      const infiniteStock = foundry.utils.getProperty(
        this.actor,
        `flags.${game.system.id}.infinite-stock`
      );

      if (infiniteStock) {
        createItems.forEach((infiniteItem) => {
          if (this.actor.items.find((i) => i.name === infiniteItem.name)) {
            createItems = createItems.filter(
              (ci) => ci._id !== infiniteItem._id
            );
          }
        });
      }

      if (createItems.length > 0) {
        const creationSuccess = await this.actor.createEmbeddedDocuments(
          "Item",
          createItems
        );
        if (creationSuccess.length > 0) {
          const deletionSuccess =
            await tradePartnerActor.deleteEmbeddedDocuments(
              "Item",
              deleteItems
            );
          if (deletionSuccess.length > 0) {
            const reason =
              amount > 1
                ? `${SystemUtils.Format(
                    "CPR.containerSheet.tradeLog.multipleSold",
                    {
                      amount,
                      name: item.name,
                      price: vendorOffer,
                      vendor: this.actor.name,
                    }
                  )} - ${username}`
                : `${SystemUtils.Format(
                    "CPR.containerSheet.tradeLog.singleSold",
                    {
                      name: item.name,
                      price: vendorOffer,
                      vendor: this.actor.name,
                    }
                  )} - ${username}`;
            const vendorReason = `${SystemUtils.Format(
              "CPR.containerSheet.tradeLog.vendorPurchased",
              {
                name: item.name,
                quantity: cprItemData.amount,
                seller: tradePartnerActor.name,
                price: vendorOffer,
              }
            )} - ${username}`;
            await tradePartnerActor.deltaLedgerProperty(
              "wealth",
              vendorOffer,
              reason
            );
            await this.actor.recordTransaction(
              vendorOffer,
              vendorReason,
              tradePartnerActor
            );
          }
        }
      }
    }
  }

  async _checkboxToggle(event) {
    const flagName = SystemUtils.GetEventDatum(event, "data-flag-name");
    const actor = this.token === null ? this.actor : this.token.actor;
    if (this.token === null) {
      SystemUtils.DisplayMessage(
        "error",
        SystemUtils.Localize("CPR.messages.containerSettingsOnToken")
      );
    } else {
      actor.toggleFlag(flagName);
    }
  }

  async _setContainerType(event) {
    const containerType = event.currentTarget.value;
    const actor = this.token === null ? this.actor : this.token.actor;
    if (this.token === null) {
      SystemUtils.DisplayMessage(
        "error",
        SystemUtils.Localize("CPR.messages.containerSettingsOnToken")
      );
    } else {
      await actor.setContainerType(containerType);
    }
  }

  /** @override */
  async _onDrop(event) {
    const containerType = foundry.utils.getProperty(
      this.actor,
      `flags.${game.system.id}.container-type`
    );
    if (!containerType) {
      await this.actor.setContainerType("shop");
    }
    const playersCanCreate = foundry.utils.getProperty(
      this.actor,
      `flags.${game.system.id}.players-create`
    );
    const playersCanSell = foundry.utils.getProperty(
      this.actor,
      `flags.${game.system.id}.players-sell`
    );
    if (game.user.isGM || playersCanCreate || playersCanSell) {
      if (!game.user.isGM && !playersCanCreate) {
        const dragData = TextEditor.implementation.getDragEventData(event);
        const tradePartnerId = dragData.system?.actorId;
        const vendorData = this.actor.system.vendor;
        if (dragData.type === "Item") {
          const item = await foundry.documents.Item.implementation.fromDropData(
            dragData
          );
          if (
            typeof vendorData.itemTypes[item.type] !== "undefined" &&
            vendorData.itemTypes[item.type].isPurchasing
          ) {
            await this._sellItemTo(tradePartnerId, item);
            return;
          }
          SystemUtils.DisplayMessage(
            "warn",
            SystemUtils.Localize("CPR.messages.tradeDragNotBuying")
          );
          return;
        }
      }
      return super._onDrop(event);
    }
    SystemUtils.DisplayMessage(
      "warn",
      SystemUtils.Localize("CPR.messages.tradeDragInWarn")
    );
    return null;
  }

  async _configureSellTo() {
    const cprActorData = foundry.utils.deepClone(this.actor.system);
    const promptData = {};
    promptData.itemTypes = SystemUtils.getDocTypesFromMixin("physical");
    promptData.currentConfig = cprActorData.vendor;

    promptData.itemTypes.forEach((itemType) => {
      if (typeof promptData.currentConfig.itemTypes[itemType] === "undefined") {
        promptData.currentConfig.itemTypes[itemType] = {
          isPurchasing: true,
          purchasePercentage: 100,
        };
      }
    });

    const formData = await CPRDialog.showDialog(promptData, {
      title: SystemUtils.Localize("CPR.dialog.container.vendor.sellToTitle"),
      template: `systems/${game.system.id}/templates/dialog/cpr-container-configure-sell-to-prompt.hbs`,
    }).catch((err) => LOGGER.debug(err));

    if (formData !== undefined) {
      const newConfig = foundry.utils.mergeObject(
        promptData.currentConfig,
        formData.currentConfig,
        { recursive: true }
      );
      await this.actor.update({ "system.vendor": newConfig });
    }
  }

  async _updateEurobucks(event) {
    const eurobucksInput = this.element.querySelector("#eurobucks");
    const value = parseInt(eurobucksInput?.value, 10);
    const action = event.currentTarget.getAttribute("data-action");
    if (Number.isNaN(value)) {
      SystemUtils.DisplayMessage(
        "warn",
        SystemUtils.Localize("CPR.messages.eurobucksModifyWarn")
      );
      return;
    }
    const reason = `Sheet update ${action} ${value}`;
    await this.actor.recordTransaction(value, reason);
  }
}