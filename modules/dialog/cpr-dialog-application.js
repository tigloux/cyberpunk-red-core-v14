import LOGGER from "../utils/cpr-logger.js";
import SystemUtils from "../utils/cpr-systemUtils.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * ApplicationV2 form class to handle dialogs generally.
 */
export default class CPRDialog extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(dialogData = {}, options = {}) {
    const mergedOptions = foundry.utils.deepClone(options);
    mergedOptions.window ??= {};
    if (mergedOptions.title && !mergedOptions.window.title) {
      mergedOptions.window.title = mergedOptions.title;
    }
    if (mergedOptions.width || mergedOptions.height) {
      mergedOptions.position ??= {};
      if (mergedOptions.width) mergedOptions.position.width = mergedOptions.width;
      if (mergedOptions.height) mergedOptions.position.height = mergedOptions.height;
    }

    super(mergedOptions);

    this.dialogData = dialogData;
    this.object = dialogData;
    this.objectData = dialogData?.object;
    this._onConfirmCallback = null;
    this._onCloseCallback = null;

    // Overwrite default buttons if indicated
    if (mergedOptions.overwriteButtons && mergedOptions.buttons) {
      this._customButtons = mergedOptions.buttons;
    } else {
      this._customButtons = {
        confirm: {
          icon: "fas fa-check",
          label: SystemUtils.Localize("CPR.dialog.common.confirm"),
          callback: (dialog) => dialog.confirmDialog(),
        },
        cancel: {
          icon: "fas fa-xmark",
          label: SystemUtils.Localize("CPR.dialog.common.cancel"),
          callback: (dialog) => dialog.closeDialog(),
        },
        ...(mergedOptions.buttons ?? {}),
      };
    }

    this._buttonDefault =
      mergedOptions.buttonDefault ??
      (this._customButtons.confirm ? "confirm" : Object.keys(this._customButtons)[0]);
  }

  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["cpr", "dialog"],
    position: {
      width: 400,
      height: "auto",
    },
    window: {
      resizable: true,
      title: "CPR.global.generic.title",
    },
    form: {
      handler: CPRDialog.#onFormSubmit,
      submitOnChange: true,
      closeOnSubmit: false,
    },
    actions: {
      confirm: CPRDialog.#onConfirmAction,
      cancel: CPRDialog.#onCancelAction,
    },
  };

  static PARTS = {
    content: {
      template: "systems/cyberpunk-red-core/templates/dialog/cpr-default-prompt.hbs",
      scrollable: [""],
    },
  };

  /**
   * Allow dynamic template override via options.template (used by CPRDialog.showDialog).
   */
  _configureRenderOptions(options) {
    super._configureRenderOptions(options);
    if (this.options.template) {
      options.parts = ["content"];
    }
  }

  /** @inheritdoc */
  async _renderHTML(context, options) {
    if (this.options.template) {
      const html = await foundry.applications.handlebars.renderTemplate(
        this.options.template,
        context
      );
      const container = document.createElement("div");
      container.innerHTML = html;

      // Évite l'imbrication <form> dans <form> (ApplicationV2 utilise déjà tag: "form")
      const innerForm = container.querySelector("form.dialog-sheet, form");
      if (innerForm) {
        const wrapper = document.createElement("div");
        wrapper.className = innerForm.className || "dialog-sheet";
        wrapper.append(...innerForm.childNodes);
        innerForm.replaceWith(wrapper);
      }

      // Injecte les boutons uniquement si le template n'a pas inclus cpr-dialog-buttons.hbs
      const hasExistingButton = container.querySelector("button") !== null;
      if (!hasExistingButton && this._customButtons) {
        const footer = document.createElement("div");
        footer.className = "dialog-footer flexrow";
        Object.entries(this._customButtons).forEach(([key, btnConfig]) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.name = key;
          btn.className = "cpr-dialog-button";
          if (this._buttonDefault === key) btn.autofocus = true;
          const iconHtml = btnConfig.icon ? `<i class="${btnConfig.icon}"></i> ` : "";
          btn.innerHTML = `${iconHtml}${btnConfig.label ?? key}`;
          footer.appendChild(btn);
        });
        const target = container.querySelector(".dialog-sheet") || container;
        target.appendChild(footer);
      }

      return { content: container };
    }
    return super._renderHTML(context, options);
  }

  /** @inheritdoc */
  _replaceHTML(result, content, options) {
    if (this.options.template && result.content) {
      content.replaceChildren(...result.content.childNodes);
      return;
    }
    super._replaceHTML(result, content, options);
  }

  /**
   * Prepares context data for the dialog template (including options.buttons for cpr-dialog-buttons.hbs).
   * @override
   */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    if (this.object && typeof this.object === "object") {
      Object.entries(this.object).forEach(([key, value]) => {
        context[key] = value;
      });
    }
    context.buttons = this._customButtons;
    context.options = {
      ...this.options,
      buttons: this._customButtons,
      buttonDefault: this._buttonDefault,
    };
    return context;
  }

  /**
   * Attach native DOM event listeners after render.
   * @override
   */
  _onRender(context, options) {
    super._onRender(context, options);
    const html = this.element;

    // Select all text when grabbing text or number inputs
    html.querySelectorAll("input[type=text], input[type=number]").forEach((input) => {
      input.addEventListener("focusin", () => input.select());
    });

    // Pseudo-checkbox toggles
    html.querySelectorAll(".item-checkbox").forEach((el) => {
      el.addEventListener("click", (event) => this._itemCheckboxToggle(event));
    });

    // Gestion unifiée des boutons du dialogue uniquement (sans intercepter la barre de titre)
    html.querySelectorAll(".window-content button").forEach((btn) => {
      btn.type = "button";
      btn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const buttonKey =
          btn.name || btn.dataset.button || btn.dataset.action || btn.id;

        const buttonConfig = this._customButtons?.[buttonKey];
        if (buttonConfig?.callback) {
          buttonConfig.callback(this);
        } else if (buttonKey === "confirm" || buttonKey === "yes") {
          this.confirmDialog(event);
        } else if (buttonKey === "cancel" || buttonKey === "no") {
          this.closeDialog(event);
        }
      });
    });
  }

  /**
   * Toggle a boolean property on this.object via pseudo-checkbox.
   */
  _itemCheckboxToggle(event) {
    const dialogData = this.object;
    const target = SystemUtils.GetEventDatum(event, "data-target");
    const value = !foundry.utils.getProperty(dialogData, target);
    if (foundry.utils.hasProperty(dialogData, target)) {
      foundry.utils.setProperty(dialogData, target, value);
    } else {
      LOGGER.error(
        `The target (${target}) does not exist in the dialogData.`,
        dialogData
      );
    }
    this.render();
  }

  static async #onConfirmAction(event) {
    event.preventDefault();
    return this.confirmDialog(event);
  }

  static async #onCancelAction(event) {
    event.preventDefault();
    return this.closeDialog(event);
  }

  /**
   * Confirm the dialog and resolve the Promise from showDialog.
   */
  async confirmDialog(event, options) {
    if (this.form) {
      await this.submit({ preventClose: true });
    }
    this._resolved = true;
    this._onConfirmCallback?.();
    return this.close(options);
  }

  /**
   * Cancel/close the dialog and reject the Promise from showDialog.
   */
  async closeDialog(event, options) {
    this._resolved = true;
    this._onCloseCallback?.();
    return this.close(options);
  }

  /** @inheritdoc */
  async close(options = {}) {
    if (!this._resolved) {
      this._resolved = true;
      if (this.options.submitOnClose) {
        if (this.form) await this.submit({ preventClose: true });
        this._onConfirmCallback?.();
      } else {
        this._onCloseCallback?.();
      }
    }
    return super.close(options);
  }

  /**
   * Creates a promise resolved when the dialog is confirmed.
   */
  static async showDialog(...args) {
    return new Promise((resolve, reject) => {
      const dialog = new this(...args);
      dialog._onConfirmCallback = () => resolve(args[0]);
      dialog._onCloseCallback = () => reject(args[0]);
      dialog.render({ force: true });
    });
  }

  /**
   * Form submission handler for ApplicationV2.
   */
  static async #onFormSubmit(event, form, formData) {
    await this._processFormSubmission(event, formData.object);
  }

  /**
   * Process form data updates (can be overridden by subclasses like CPRRollDialog).
   */
  async _processFormSubmission(event, formDataObject) {
    const fd = foundry.utils.deepClone(formDataObject);
    foundry.utils.mergeObject(this.object, fd);
  }
}