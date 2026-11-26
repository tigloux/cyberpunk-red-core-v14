import CPRSystemUtils from "../../utils/cpr-systemUtils.js";
import Progress from "../../utils/Progress.js";
import CPR from "../config.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export default class MigrationApp extends HandlebarsApplicationMixin(
  ApplicationV2
) {
  constructor(options = {}) {
    super(options);
    this.#migrationRunner = options.migrationRunner;
    /** @type {Object<string,Progress>} */
    this.progress = MigrationApp.prepareProgressBars();

    /** @type {string[]} */
    this.messages = [];

    /**
     * @type {Object<string,string[]>}
     */
    this.modPackOptions = MigrationApp.getModPackOptions();

    /** @type {array} */
    this.modPackChoiceIds = [];
  }

  static PHASES = {
    init: {},
    userConfirm: {
      statusChange: true,
      addMessage: true,
      buttons: {
        confirmMigration: {
          label: "CPR.migration.buttons.confirmMigration",
          icon: "fa-solid fa-diagram-next",
        },
        returnToSetup: {
          label: "CPR.migration.buttons.rejectMigration",
          icon: "fas fa-house",
        },
      },
    },
    prepareDocuments: {
      statusChange: true,
      addMessage: true,
    },
    documentsReady: {},
    migrateMisc: {
      statusChange: true,
    },
    migrateItems: {
      statusChange: true,
      docType: "items",
    },
    applyChangesItems: {},
    migrateActors: {
      statusChange: true,
      docType: "actors",
    },
    applyChangesActors: {},
    migrateScenes: {
      statusChange: true,
      docType: "scenesTokens",
    },
    migrateCompendia: {
      statusChange: true,
      docType: "packsDocs",
    },
    migrationComplete: {
      statusChange: true,
      addMessage: true,
      buttons: {
        refresh: {
          label: "CPR.migration.buttons.refresh",
          iconPre: "fas fa-file-signature",
          iconPost: "fas fa-xmark",
        },
      },
    },
    end: {},
    error: {
      statusChange: true,
      addMessage: true,
      buttons: {
        returnToSetup: {
          label: "CPR.migration.buttons.returnToSetup",
          iconPre: "fas fa-bug",
          iconPost: "fas fa-house",
        },
      },
    },
    userPrevented: {
      statusChange: true,
      addMessage: true,
      buttons: {
        returnToSetup: {
          label: "GAME.ReturnSetup",
          iconPre: "fas fa-house",
        },
      },
    },
  };

  #currentPhase = "init";
  #errorPhase;
  phaseContext = {};
  currentMessageIndex = 0;
  userChangedMessage = false;
  unreadMessages = new Set();
  #lastMsgTime = Date.now();
  #migrationRunner;
  confirmMigration;
  rejectMigration;

  get migrationRunner() {
    return this.#migrationRunner;
  }

  get currentPhase() {
    return this.#currentPhase;
  }

  get errorPhase() {
    return this.#errorPhase;
  }

  get buttons() {
    const phase = this.#currentPhase;
    return MigrationApp.PHASES[phase].buttons || null;
  }

  get currentStatus() {
    const phase = this.#currentPhase;
    const phaseData = MigrationApp.PHASES[phase];
    const { docType, statusChange } = phaseData;
    if (!statusChange) return null;
    let statusString = game.i18n.localize(`CPR.migration.status.${phase}`);
    if (docType) {
      statusString = game.i18n.format("CPR.migration.status.migratingDocs", {
        docType: game.i18n.localize(`CPR.migration.docType.${docType}`),
      });
    }
    return statusString;
  }

  get migrationSuccessful() {
    return this.migrationRunner.migrationSuccessful;
  }

  get devMode() {
    return this.migrationRunner.constructor.devMode.app;
  }

  static DEFAULT_OPTIONS = {
    id: "cpr-migration",
    classes: ["dialog", "cpr-migration-dialog"],
    tag: "dialog",
    window: {
      title: "CPR.migration.app.title",
    },
    position: {
      width: 650,
      height: 600,
    },
    actions: {
      returnToSetup: MigrationApp.returnToSetup,
      navigate: MigrationApp.navigateMessages,
      confirmMigration: MigrationApp.confirmMigration,
      togglePackSelection: MigrationApp.togglePackSelection,
      refresh: MigrationApp.refresh,
    },
    modal: true,
  };

  static PARTS = {
    body: {
      template: "systems/cyberpunk-red-core/templates/migration/migration-app.hbs",
    },
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.runner = this.migrationRunner;
    context.progress = this.progress;
    context.status = this.currentStatus;
    context.messages = this.messages;
    context.currentMessage = this.currentMessageIndex + 1;
    context.buttons = this.buttons;

    const defaultMods = game.settings.get(game.system.id, "moduleMigrationIds");
    context.packModules = {};
    Object.keys(this.modPackOptions).forEach((moduleId) => {
      const mod = game.modules.get(moduleId);
      context.packModules[moduleId] = {
        title: mod.title,
        selected: defaultMods.includes(moduleId),
      };
    });

    context.worldPacks = {};
    game.packs
      .filter(
        (p) =>
          ["Actor", "Item", "Scene"].includes(p.metadata.type) &&
          p.metadata.packageType === "world"
      )
      .forEach((p) => {
        context.worldPacks[p.metadata.id] = p.metadata.label;
      });
    return context;
  }

  /** @override */
  _onFirstRender(_context, _options) {
    const { element } = this;
    const devModeShowModal = this.devMode.modal;
    if (this.options.modal && devModeShowModal) element.showModal();
    else element.show();

    this.renderNav();

    const headerCloseButton = element.querySelector(
      ".window-header [data-action='close']"
    );
    if (headerCloseButton) headerCloseButton.style.display = "none";
  }

  /** @override */
  _onRender(context, options) {
    const dialog = this.element;
    dialog.addEventListener("keydown", this._preventEscape.bind(this));
  }

  _preventEscape(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  /** @override */
  close(options = {}) {
    // Prevent user from closing migration dialog
  }

  static refresh() {
    if (!this.migrationSuccessful) return;
    window.location.reload();
  }

  static getModPackOptions() {
    const compendiaTypes = ["Actor", "Item", "Scene"];
    const modPackOptions = {};
    game.modules.forEach((module) => {
      const filteredPacks = module.packs.filter((p) =>
        compendiaTypes.includes(p.type)
      );
      if (filteredPacks.size === 0) return;
      modPackOptions[module.id] = filteredPacks.map((p) => p.id);
    });
    return modPackOptions;
  }

  static togglePackSelection(event, target) {
    if (target === event.target) return;
    target.classList.toggle("text-pill");
  }

  confirmPackSelection() {
    const formElement = this.element.querySelector("form");
    const FormDataClass = foundry.applications.ux.FormDataExtended;
    const fd = new FormDataClass(formElement);
    const formData = foundry.utils.expandObject(fd.object);

    if (!Array.isArray(formData.moduleChoices)) {
      formData.moduleChoices = [formData.moduleChoices];
    }

    const moduleChoiceIds = formData.moduleChoices.filter((c) => c);

    if (formData.saveSelection) {
      game.settings.set(game.system.id, "moduleMigrationIds", moduleChoiceIds);
    }

    if (moduleChoiceIds.length === 0) return;

    const chosenPackIds = [];
    Object.entries(this.modPackOptions).forEach(([moduleId, packIdList]) => {
      if (!moduleChoiceIds.includes(moduleId)) return;
      chosenPackIds.push(...packIdList);
    });
    this.modPackChoiceIds = chosenPackIds;
  }

  static navigateMessages(event, target) {
    if (!this.userChangedMessage) this.userChangedMessage = true;
    const { direction } = target.dataset;
    const { currentMessageIndex } = this;

    const newIndex =
      direction === "back" ? currentMessageIndex - 1 : currentMessageIndex + 1;
    if (newIndex < 0 || newIndex >= this.messages.length) return;
    this.currentMessageIndex = newIndex;
    this.unreadMessages.delete(newIndex);

    const message = this.messages[newIndex];
    const messagesElement = this.element.querySelector(".messages");
    const messageElement = messagesElement.querySelector(".message");
    messageElement.innerHTML = message;
    this.renderNav();
  }

  static async showChangelog() {
    const changelog = await CPRSystemUtils.GetCompendiumDoc(
      CPR.changelogCompendium,
      `Changelog ${CONFIG.supportedLanguages[game.i18n.lang]}`
    );
    changelog?.sheet.render({ force: true });
  }

  userConfirm() {
    return new Promise((resolve) => {
      this.confirmMigration = () => resolve(true);
      this.rejectMigration = () => resolve(false);
    });
  }

  static confirmMigration() {
    this.confirmPackSelection();
    this.confirmMigration();
  }

  static returnToSetup() {
    if (this.currentPhase === "userConfirm") this.rejectMigration();
    if (this.errorPhase) MigrationApp.downloadReport();
    if (!this.devMode.returnToSetup) return;
    game.shutDown();
  }

  static downloadReport() {
    const { error } = game.cpr.MigrationRunner;
    const date = new Date();
    let monthString = date.getMonth() + 1;
    if (monthString < 10) monthString = `0${monthString}`;
    let dayString = date.getDate();
    if (dayString < 10) dayString = `0${dayString}`;

    const dateString = `${date.getFullYear()}${monthString}${dayString}`;
    const filename = `Migration Error Report - ${game.system.id} - ${dateString}`;

    function replacer(key, value) {
      if (!(value instanceof Set)) return value;
      return Array.from(value);
    }

    foundry.utils.saveDataToFile(
      JSON.stringify(error, replacer, 2),
      "text/json",
      `${filename}.json`
    );
  }

  static prepareProgressBars() {
    const progressBars = {};
    for (const [docType, label] of Object.entries(CPR.migrationDocTypes)) {
      const classes =
        docType === "tokens" || docType === "packDocuments"
          ? ["sub-category"]
          : [];
      progressBars[docType] = new Progress({
        id: `migration-progress-${docType}`,
        label,
        max: null,
        classes,
      });
    }
    return progressBars;
  }

  async setCurrentPhase(value, phaseContext) {
    if (!Object.keys(MigrationApp.PHASES).includes(value)) {
      throw new Error(`Invalid phase: ${value}`);
    }

    if (phaseContext) this.phaseContext = phaseContext;
    if (value === "error") {
      this.#errorPhase = this.#currentPhase;
      const { error } = this.migrationRunner;
      error.data.migrationData.errorPhase = this.#errorPhase;
    }
    this.#currentPhase = value;
    await this.onPhaseChange();
  }

  async onPhaseChange() {
    const phase = this.#currentPhase;
    const functionName = `on${phase.capitalize()}`;
    this.changeStatus();
    await this.addMessage();
    await this.addButtons();
    if (typeof this[functionName] !== "function") return;
    await this[functionName]();
  }

  async onUserConfirm() {
    const confirmButton = this.element.querySelector(
      ".migration-button[data-action='confirmMigration']"
    );
    confirmButton.style.position = "relative";
    confirmButton.setAttribute("data-tooltip", "Click and Hold");
    confirmButton.setAttribute("data-tooltip-direction", "DOWN");

    const stopImmediatePropagation = (event) => {
      event.stopImmediatePropagation();
    };
    confirmButton.addEventListener("click", stopImmediatePropagation);

    const holdMeter = document.createElement("div");
    holdMeter.classList.add("hold-meter");
    confirmButton.appendChild(holdMeter);

    confirmButton.addEventListener("mousedown", () => {
      holdMeter.classList.add("mouse-down");
    });

    const mouseUpListener = () => {
      holdMeter.classList.remove("mouse-down");
    };
    window.addEventListener("mouseup", mouseUpListener);

    holdMeter.addEventListener("transitionend", () => {
      if (holdMeter.classList.contains("mouse-down")) {
        confirmButton.removeEventListener("click", stopImmediatePropagation);
        confirmButton.click();
        window.removeEventListener("mouseup", mouseUpListener);
      }
    });
  }

  async onPrepareDocuments() {
    const userConfirmButtons = this.element.querySelector(".buttons");
    userConfirmButtons.remove();

    const progressTemplate = await foundry.applications.handlebars.renderTemplate(
      `systems/${game.system.id}/templates/migration/migration-progress.hbs`,
      { progress: this.progress }
    );

    const htmlTemplate = document.createElement("template");
    htmlTemplate.innerHTML = progressTemplate;
    const [progressElement] = htmlTemplate.content.children;

    progressElement.querySelectorAll(".progress-count").forEach((elem) => {
      elem.style.display = "none";
    });

    const compendiaChoiceSection = this.element.querySelector(".progress form");
    compendiaChoiceSection.replaceWith(progressElement);
  }

  async onDocumentsReady() {
    for (const [docType, progress] of Object.entries(this.progress)) {
      progress.element = this.element.querySelector(
        `#migration-progress-${docType}`
      );
      progress.max = this.migrationRunner.totalDocs[docType];
      progress.render();
    }
    const totalElement = this.element.querySelector(".total-docs");
    totalElement.innerHTML = `(${this.migrationRunner.totalDocs.total})`;

    this.element.querySelectorAll(".progress-count").forEach((elem) => {
      elem.style.display = "";
    });
  }

  async onError() {
    this.generateOverlay({ text: "CPR.migration.app.overlay.error" });
  }

  async onUserPrevented() {
    this.generateOverlay({
      text: "CPR.migration.app.overlay.warning",
      classes: ["warning"],
    });
  }

  async onMigrationComplete() {
    this.generateOverlay({
      text: "CPR.migration.app.overlay.success",
      classes: ["success"],
    });
  }

  generateOverlay({ text, classes = [] } = {}) {
    const { element } = this;
    const alertOverlay = element.querySelector(".alert-overlay");
    const alertText = alertOverlay.querySelector(".alert-text");

    if (text) alertText.innerHTML = game.i18n.localize(text);

    const container = element.querySelector("ol.dialog-list");
    const { height, width } = getComputedStyle(container);
    alertOverlay.style.height = height;
    alertOverlay.style.width = width;
    alertOverlay.style["line-height"] = height;

    alertOverlay.classList.add(...classes);
  }

  async onEnd() {
    const { element } = this;
    const spinner = element.querySelector(".spinner");
    spinner.style.display = "none";
  }

  changeStatus() {
    const { element } = this;
    const statusString = this.currentStatus;
    if (!statusString) return;
    const statusElement = element.querySelector(".progress-status");
    statusElement.innerHTML = statusString;
  }

  async addMessage() {
    const phase = this.#currentPhase;
    const { addMessage } = MigrationApp.PHASES[phase];
    const { messageData } = this.phaseContext;
    if (!addMessage) return;

    let message = game.i18n.localize(`CPR.migration.messages.${phase}`);
    if (messageData) {
      message = game.i18n.format(
        `CPR.migration.messages.${phase}`,
        messageData
      );
    }
    this.messages.push(message);

    const forceShowMessage = phase === "error" || phase === "userPrevented";
    if (forceShowMessage || !this.userChangedMessage) {
      this.currentMessageIndex = this.messages.length - 1;
      const messagesElement = this.element.querySelector(".messages");
      const messageElement = messagesElement.querySelector(".message");
      messageElement.innerHTML = message;

      const now = Date.now();
      if (this.messages.length > 1 && now - this.#lastMsgTime < 5000) {
        this.unreadMessages.add(this.messages.length - 2);
      }
      this.#lastMsgTime = Date.now();
    } else {
      this.unreadMessages.add(this.messages.length - 1);
    }

    this.renderNav();
  }

  renderNav() {
    const messageCount = this.messages.length;
    const { currentMessageIndex } = this;

    const messageCountElement = this.element.querySelector(".message-count");
    messageCountElement.innerHTML = `${currentMessageIndex + 1}/${messageCount}`;

    const notificationIcon = this.element.querySelector(".notification-icon");
    notificationIcon.style.display = "none";
    if (this.unreadMessages.size) {
      notificationIcon.style.display = "";
      notificationIcon.setAttribute(
        "data-tooltip",
        CPRSystemUtils.Format("CPR.migration.app.unreadMessages", {
          messages: Array.from(this.unreadMessages)
            .map((i) => i + 1)
            .join(", "),
        })
      );
    }

    const [prevIcon, nextIcon] =
      this.element.querySelectorAll(".message-nav > i");
    prevIcon.style.display = "";
    nextIcon.style.display = "";

    if (messageCount <= 1) {
      prevIcon.style.display = "none";
      nextIcon.style.display = "none";
      return;
    }

    const atFirst = currentMessageIndex === 0;
    const atLast = currentMessageIndex === messageCount - 1;
    if (atFirst) prevIcon.style.display = "none";
    if (atLast) nextIcon.style.display = "none";
  }

  async addButtons() {
    if (!this.buttons) return;
    const buttonsTemplate = await foundry.applications.handlebars.renderTemplate(
      `systems/${game.system.id}/templates/migration/migration-buttons.hbs`,
      this.buttons
    );
    const messagesElement = this.element.querySelector(".messages");
    const htmlTemplate = document.createElement("template");
    htmlTemplate.innerHTML = buttonsTemplate;
    const [element] = htmlTemplate.content.children;
    messagesElement.appendChild(element);
  }
}