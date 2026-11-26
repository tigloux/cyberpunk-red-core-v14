import LOGGER from "../utils/cpr-logger.js";
import SystemUtils from "../utils/cpr-systemUtils.js";
import CPRDialog from "./cpr-dialog-application.js";

/**
 * Dialog which extends CPRDialog (ApplicationV2) to display and modify the ledger property.
 */
export default class CPRLedger extends CPRDialog {
  constructor(actor, propName, options = {}) {
    const ledgername = "CPR.ledger.".concat(propName.toLowerCase());
    const mergedOptions = {
      ...options,
      template: `systems/${game.system.id}/templates/dialog/cpr-ledger-form.hbs`,
      window: {
        ...(options.window ?? {}),
        title: SystemUtils.Format("CPR.ledger.title", {
          property: SystemUtils.Localize(ledgername),
        }),
      },
    };
    super(actor.system[propName], mergedOptions);

    this.actor = actor;
    this.total = actor.system[propName].value;
    this.propName = propName;
    this.ledgername = ledgername;
    this.contents = actor.listRecords(propName);
    this._makeLedgerReadable(propName);
  }

  static DEFAULT_OPTIONS = {
    classes: ["cpr", "dialog", "ledger"],
    position: {
      width: 600,
      height: "auto",
    },
    form: {
      submitOnChange: false,
      closeOnSubmit: false,
    },
  };

  /** @inheritdoc */
  _initializeApplicationOptions(options) {
    const initialized = super._initializeApplicationOptions(options);
    if (game.settings.get(game.system.id, "resizeCPRSheets")) {
      initialized.position.height = 340;
    }
    return initialized;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    return {
      ...context,
      total: this.total,
      ledgername: this.ledgername,
      contents: this.contents,
      isGM: game.user.isGM,
    };
  }

  /** @override */
  _onRender(context, options) {
    super._onRender(context, options);
    const html = this.element;

    html.querySelectorAll(".delete-ledger-line").forEach((el) => {
      el.addEventListener("click", (event) => this._deleteLedgerLine(event));
    });

    html.querySelectorAll(".ledger-edit-button").forEach((el) => {
      el.addEventListener("click", (event) =>
        this._updateLedger(this.propName, event)
      );
    });
  }

  _updateLedger(ledgerProp, event) {
    const inputs = this.element.querySelectorAll("input");
    let value = inputs[0]?.value ?? "";
    const reason = inputs[1]?.value ?? "";
    let action = SystemUtils.GetEventDatum(event, "data-action");
    if (value !== "") {
      value = parseInt(value, 10);
      if (Number.isNaN(value)) {
        action = "error";
      }
      switch (action) {
        case "add": {
          this.actor.sheet._gainLedger(
            ledgerProp,
            value,
            `${reason} - ${game.user.name}`
          );
          this.total += value;
          break;
        }
        case "subtract": {
          this.actor.sheet._loseLedger(
            ledgerProp,
            value,
            `${reason} - ${game.user.name}`
          );
          if (value <= 0) {
            this.total += value;
          } else {
            this.total -= value;
          }
          break;
        }
        case "set": {
          this.actor.sheet._setLedger(
            ledgerProp,
            value,
            `${reason} - ${game.user.name}`
          );
          this.total = value;
          break;
        }
        default: {
          SystemUtils.DisplayMessage(
            "error",
            SystemUtils.Localize("CPR.messages.eurobucksModifyInvalidAction")
          );
          break;
        }
      }
      this.contents = foundry.utils.deepClone(
        this.actor.listRecords(this.propName)
      );
      this._makeLedgerReadable(this.propName);
      this.render();
    } else {
      SystemUtils.DisplayMessage(
        "warn",
        SystemUtils.Localize("CPR.messages.eurobucksModifyWarn")
      );
    }
  }

  _makeLedgerReadable() {
    this.contents.forEach((element, index) => {
      const tmp = element[0].replace(this.propName, "").trim();
      this.contents[index][0] = tmp[0].toUpperCase() + tmp.slice(1);
    });
  }

  async _deleteLedgerLine(event) {
    const lineId = SystemUtils.GetEventDatum(event, "data-line");
    this.contents = foundry.utils.deepClone(
      this.actor.listRecords(this.propName)
    );
    let numbers = this.contents[lineId][0].match(/\d+/g);
    if (numbers === null) {
      numbers = ["NaN"];
    }
    const promptContent = {
      transaction: this.contents[lineId][0],
      reason: this.contents[lineId][1],
      value: numbers[0],
    };

    const confirmDelete = await CPRDialog.showDialog(promptContent, {
      title: SystemUtils.Localize("CPR.dialog.ledgerDeletion.title"),
      template: `systems/${game.system.id}/templates/dialog/cpr-ledger-deletion-prompt.hbs`,
      buttons: {
        yesAdd: {
          icon: "fas fa-check",
          label: SystemUtils.Localize("CPR.dialog.ledgerDeletion.yesAdd"),
          callback: (dialog) => {
            foundry.utils.mergeObject(dialog.object, { action: true, sign: 1 });
            dialog.confirmDialog();
          },
        },
        yesSubtract: {
          icon: "fas fa-check",
          label: SystemUtils.Localize("CPR.dialog.ledgerDeletion.yesSubtract"),
          callback: (dialog) => {
            foundry.utils.mergeObject(dialog.object, {
              action: true,
              sign: -1,
            });
            dialog.confirmDialog();
          },
        },
        no: {
          icon: "fas fa-xmark",
          label: SystemUtils.Localize("CPR.dialog.common.no"),
          callback: (dialog) => {
            foundry.utils.mergeObject(dialog.object, { action: false });
            dialog.confirmDialog();
          },
        },
        cancel: {
          icon: "fas fa-xmark",
          label: SystemUtils.Localize("CPR.dialog.common.cancel"),
          callback: (dialog) => dialog.closeDialog(),
        },
      },
      buttonDefault: "cancel",
      overwriteButtons: true,
    }).catch((err) => LOGGER.debug(err));
    if (confirmDelete === undefined) return;

    this.contents.splice(lineId, 1);
    const dataPointTransactions = `system.${this.propName}.transactions`;
    const cprActorData = foundry.utils.deepClone(this.actor);
    foundry.utils.setProperty(
      cprActorData,
      dataPointTransactions,
      this.contents
    );
    if (confirmDelete.action && numbers[0] !== "NaN") {
      const dataPointValue = `system.${this.propName}.value`;
      const value = foundry.utils.getProperty(cprActorData, dataPointValue);
      foundry.utils.setProperty(
        cprActorData,
        dataPointValue,
        value + confirmDelete.sign * numbers[0]
      );
      this.total = value + confirmDelete.sign * numbers[0];
    }
    await this.actor.update(cprActorData);
    this._makeLedgerReadable(this.propName);
    this.render();
  }
}