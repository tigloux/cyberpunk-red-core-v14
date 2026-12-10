/**
 * CPRVehicleActorSheet
 * Adapted from cyberpunk-red-vehicles (MIT License) for cyberpunk-red-core.
 */
import { hasVehicleBaseStatField } from "../vehicle-upgrade-stats.mjs";

const { HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;
const { TextEditor } = foundry.applications.ux;
const { FilePicker, ImagePopout } = foundry.applications.apps;
const { renderTemplate } = foundry.applications.handlebars;

export default class CPRVehicleActorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static SYSTEM_ID = "cyberpunk-red-core";

  static DEFAULT_OPTIONS = {
    classes: ["cyberpunk-red-vehicles", "vehicle-sheet"],
    position: {
      width: 560,
      height: 500,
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
    form: {
      template: "systems/cyberpunk-red-core/templates/actor/vehicle/cpr-vehicle-sheet.hbs",
      scrollable: [""],
    },
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const system = this.actor.system;

    context.actor = this.actor;
    context.system = system;
    context.sdpPercent =
      system.sdp.max > 0 ? Math.round((system.sdp.value / system.sdp.max) * 100) : 0;
    context.vehicleTypeChoices = {
      land: game.i18n.localize("CPRVEHICLES.VehicleType.Land"),
      air: game.i18n.localize("CPRVEHICLES.VehicleType.Air"),
      sea: game.i18n.localize("CPRVEHICLES.VehicleType.Sea"),
    };
    context.installedVehicleUpgrades = [];
    context.storedItemsByType = {};
    context.mountedWeapons = [];

    const weaponBuckets = this.actor.getVehicleWeaponsForSheet();
    context.mountedWeapons = weaponBuckets.mounted;
    const mountedWeaponIds = new Set(context.mountedWeapons.map((weapon) => weapon.id));

    for (const item of this.actor.items) {
      if (item.type === "weapon" && mountedWeaponIds.has(item.id)) continue;

      const isVehicleUpgrade =
        item.type === "itemUpgrade" && item.system?.type === "vehicle";
      const isInstalled = isVehicleUpgrade && this.actor.isVehicleUpgradeInstalled(item);
      const enrichedItem = {
        id: item.id,
        img: item.img,
        name: item.name,
        type: item.type,
        amount: Number.isFinite(Number(item.system?.amount))
          ? Math.max(0, Number(item.system.amount))
          : 1,
        canEditAmount: item.type === "ammo",
        canToggleInstall: isVehicleUpgrade,
        isInstalled,
      };

      if (isInstalled) {
        context.installedVehicleUpgrades.push(enrichedItem);
        continue;
      }

      if (!context.storedItemsByType[item.type]) {
        context.storedItemsByType[item.type] = [];
      }
      context.storedItemsByType[item.type].push(enrichedItem);
    }

    context.typeLabels = {};
    for (const type of Object.keys(context.storedItemsByType)) {
      context.typeLabels[type] = game.i18n.localize(`TYPES.Item.${type}`);
    }

    context.hasItems = this.actor.items.size > 0;
    context.hasInstalledVehicleUpgrades = context.installedVehicleUpgrades.length > 0;
    context.hasStoredItems = Object.keys(context.storedItemsByType).length > 0;
    context.hasMountedWeapons = context.mountedWeapons.length > 0;
    context.editable = this.isEditable;
    context.sourceItemUuid =
      this.actor.getFlag(CPRVehicleActorSheet.SYSTEM_ID, "sourceItemUuid") || null;
    context.enrichedNotes = await TextEditor.implementation.enrichHTML(system.notes, {
      secrets: this.actor.isOwner,
      relativeTo: this.actor,
    });

    return context;
  }

  async _processSubmitData(event, form, submitData, options) {
    await super._processSubmitData(event, form, submitData, options);
    const flatData = foundry.utils.flattenObject(submitData);
    if (!hasVehicleBaseStatField(flatData)) return;

    await this.actor.updateVehicleBaseStatsFromCurrent();
    await this.actor.recalculateVehicleUpgrades();
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    const root = this.element;
    if (!root) return;

    root.querySelector(".vehicle-image")?.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      new ImagePopout({
        src: this.actor.img,
        uuid: this.actor.uuid,
        window: { title: this.actor.name },
      }).render({ force: true });
    });

    if (!this.isEditable) return;

    root.querySelector(".vehicle-image")?.addEventListener("click", () => {
      const fp = new FilePicker.implementation({
        type: "image",
        current: this.actor.img,
        callback: (path) => this.actor.update({ img: path }),
      });
      fp.browse();
    });

    root.querySelector(".configure-from-item")?.addEventListener("click", () => {
      this._configureFromItem();
    });

    root.querySelectorAll(".item-edit").forEach((el) => {
      el.addEventListener("click", (ev) => {
        const itemId = ev.currentTarget.closest("[data-item-id]")?.dataset.itemId;
        const item = this.actor.items.get(itemId);
        if (item) item.sheet.render({ force: true });
      });
    });

    root.querySelectorAll(".item-delete").forEach((el) => {
      el.addEventListener("click", async (ev) => {
        const itemId = ev.currentTarget.closest("[data-item-id]")?.dataset.itemId;
        const item = this.actor.items.get(itemId);
        if (!item) return;
        const confirmed = await DialogV2.confirm({
          window: {
            title: game.i18n.localize("CPRVEHICLES.Dialog.DeleteItem.Title"),
          },
          content: `<p>${game.i18n.format("CPRVEHICLES.Dialog.DeleteItem.Content", {
            name: item.name,
          })}</p>`,
        });
        if (confirmed) await item.delete();
      });
    });

    root.querySelectorAll(".item-toggle-install").forEach((el) => {
      el.addEventListener("click", async (ev) => {
        const row = ev.currentTarget.closest("[data-item-id]");
        if (!row?.dataset.itemId) return;
        const targetState = ev.currentTarget.dataset.install === "true";
        await this.actor.setVehicleUpgradeInstalled(row.dataset.itemId, targetState);
      });
    });

    root.querySelectorAll(".vehicle-weapon-install").forEach((el) => {
      el.addEventListener("click", async (ev) => {
        const itemId = ev.currentTarget.closest("[data-item-id]")?.dataset.itemId;
        if (!itemId) return;
        const result = await this.actor.installVehicleWeapon(itemId);
        this._notifyVehicleWeaponResult(result);
      });
    });

    root.querySelectorAll(".vehicle-weapon-uninstall").forEach((el) => {
      el.addEventListener("click", async (ev) => {
        const itemId = ev.currentTarget.closest("[data-item-id]")?.dataset.itemId;
        if (!itemId) return;
        const result = await this.actor.uninstallVehicleWeapon(itemId);
        this._notifyVehicleWeaponResult(result);
      });
    });

    root.querySelectorAll(".vehicle-weapon-action").forEach((el) => {
      el.addEventListener("click", async (ev) => {
        const itemId = ev.currentTarget.closest("[data-item-id]")?.dataset.itemId;
        const actionType = ev.currentTarget.dataset.actionType;
        if (!itemId || !actionType) return;
        const result = await this.actor.applyVehicleWeaponAction(itemId, actionType);
        this._notifyVehicleWeaponResult(result);
      });
    });

    root.querySelectorAll(".vehicle-weapon-fire").forEach((el) => {
      el.addEventListener("click", async (ev) => {
        const itemId = ev.currentTarget.closest("[data-item-id]")?.dataset.itemId;
        const fireMode = ev.currentTarget.dataset.fireMode;
        if (!itemId || !fireMode) return;
        const result = await this.actor.toggleVehicleWeaponFireMode(itemId, fireMode);
        this._notifyVehicleWeaponResult(result);
      });
    });

    root.querySelectorAll(".vehicle-weapon-roll").forEach((el) => {
      el.addEventListener("click", async (ev) => {
        const itemId = ev.currentTarget.closest("[data-item-id]")?.dataset.itemId;
        const rollType = ev.currentTarget.dataset.rollType;
        if (!itemId || !rollType) return;

        const result =
          rollType === "attack"
            ? await this.actor.rollVehicleWeaponAttack(itemId, { event: ev })
            : await this.actor.rollVehicleWeaponDamage(itemId, { event: ev });

        this._notifyVehicleWeaponResult(result);
      });
    });

    root.querySelectorAll(".trunk-item-amount").forEach((el) => {
      el.addEventListener("change", async (ev) => {
        ev.stopPropagation();
        const input = ev.currentTarget;
        const itemId = input.closest("[data-item-id]")?.dataset.itemId;
        if (!itemId) return;

        const item = this.actor.items.get(itemId);
        if (!item || item.type !== "ammo") {
          input.value = Number.isFinite(Number(item?.system?.amount))
            ? Number(item.system.amount)
            : 1;
          return;
        }

        const parsed = Number.parseInt(input.value, 10);
        const amount = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
        await item.update({ "system.amount": amount });
        input.value = amount;
      });
    });
  }

  _notifyVehicleWeaponResult(result) {
    if (!result || result.ok !== false) return;

    const keyMap = {
      weaponNotSupported: "CPRVEHICLES.Notifications.WeaponNotSupported",
      alreadyInstalled: "CPRVEHICLES.Notifications.WeaponAlreadyInstalled",
      notInstalled: "CPRVEHICLES.Notifications.WeaponNotInstalled",
      actionNotSupported: "CPRVEHICLES.Notifications.WeaponActionNotSupported",
      actorSelectionCancelled: "CPRVEHICLES.Notifications.ActorSelectionCancelled",
      rollUnavailable: "CPRVEHICLES.Notifications.RollUnavailable",
      damageNotAvailableForSuppressive:
        "CPRVEHICLES.Notifications.DamageUnavailableSuppressive",
      rollCancelled: "CPRVEHICLES.Notifications.RollCancelled",
    };

    const key = keyMap[result.reason];
    if (!key) return;
    ui.notifications.warn(game.i18n.localize(key));
  }

  async _onDropItem(event, item) {
    if (item.type === "itemUpgrade" && item.system.type !== "vehicle") {
      ui.notifications.warn(
        game.i18n.localize("CPRVEHICLES.Notifications.OnlyVehicleUpgrades")
      );
      return null;
    }
    return super._onDropItem(event, item);
  }

  async _configureFromItem() {
    const vehicleItems = game.items.filter((i) => i.type === "vehicle");
    if (vehicleItems.length === 0) {
      ui.notifications.warn(
        game.i18n.localize("CPRVEHICLES.Notifications.NoVehicleItems")
      );
      return;
    }

    const templatePath =
      "systems/cyberpunk-red-core/templates/dialog/cpr-vehicle-configure-from-item.hbs";
    const content = await renderTemplate(templatePath, {
      vehicles: vehicleItems.map((v) => ({ uuid: v.uuid, name: v.name })),
      currentUuid:
        this.actor.getFlag(CPRVehicleActorSheet.SYSTEM_ID, "sourceItemUuid") || "",
    });

    await DialogV2.wait({
      classes: ["cyberpunk-red-vehicles", "configure-dialog"],
      window: {
        title: game.i18n.localize("CPRVEHICLES.Dialog.ConfigureFromItem.Title"),
      },
      content,
      buttons: [
        {
          action: "apply",
          icon: "fa-solid fa-check",
          label: game.i18n.localize("CPRVEHICLES.Dialog.ConfigureFromItem.Apply"),
          default: true,
          callback: async (_event, _button, dialog) => {
            const uuid = dialog.element.querySelector(
              "select[name='vehicleItemUuid']"
            )?.value;
            if (!uuid) return;
            const item = await fromUuid(uuid);
            if (!item) return;

            await this.actor.update({
              name: item.name,
              img: item.img,
              "prototypeToken.texture.src": item.img,
              "system.sdp.value": item.system.sdp,
              "system.sdp.max": item.system.sdp,
              "system.sp.value": 0,
              "system.sp.max": 0,
              "system.seats": item.system.seats,
              "system.speedCombat": item.system.speedCombat,
              "system.speedNarrative": item.system.speedNarrative,
              "system.notes": item.system.description?.value ?? "",
            });
            await this.actor.setVehicleBaseStats({
              sdpMax: item.system.sdp,
              spMax: 0,
              seats: item.system.seats,
              speedCombat: item.system.speedCombat,
            });
            await this.actor.setFlag(
              CPRVehicleActorSheet.SYSTEM_ID,
              "sourceItemUuid",
              uuid
            );
            await this.actor.recalculateVehicleUpgrades();
            ui.notifications.info(
              game.i18n.format("CPRVEHICLES.Notifications.ConfiguredFromItem", {
                name: item.name,
              })
            );
          },
        },
        {
          action: "unlink",
          icon: "fa-solid fa-unlink",
          label: game.i18n.localize("CPRVEHICLES.Dialog.ConfigureFromItem.Unlink"),
          callback: async () => {
            await this.actor.unsetFlag(CPRVehicleActorSheet.SYSTEM_ID, "sourceItemUuid");
            ui.notifications.info(
              game.i18n.localize("CPRVEHICLES.Notifications.Unlinked")
            );
          },
        },
        {
          action: "cancel",
          icon: "fa-solid fa-times",
          label: game.i18n.localize("CPRVEHICLES.Dialog.ConfigureFromItem.Cancel"),
        },
      ],
    });
  }
}