import CPRChat from "../../chat/cpr-chat.js";
import SystemUtils from "../../utils/cpr-systemUtils.js";
import createImageContextMenu from "../../utils/cpr-imageContextMenu.js";

const { ActorSheetV2 } = foundry.applications.sheets;
const { HandlebarsApplicationMixin } = foundry.applications.api;
const { TextEditor } = foundry.applications.ux;

/**
 * Implement the Demon sheet using ActorSheetV2.
 */
export default class CPRDemonActorSheet extends HandlebarsApplicationMixin(
  ActorSheetV2
) {
  static DEFAULT_OPTIONS = {
    classes: ["cpr", "sheet", "actor", "demon"],
    position: {
      width: 600,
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
      template: "systems/cyberpunk-red-core/templates/actor/cpr-demon-sheet.hbs",
      scrollable: [""],
    },
  };

  /** @inheritdoc */
  _initializeApplicationOptions(options) {
    const initialized = super._initializeApplicationOptions(options);
    if (game.settings.get(game.system.id, "resizeCPRSheets")) {
      initialized.position.height = 275;
    }
    return initialized;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.actor = this.actor;
    context.system = this.actor.system;
    context.editable = this.isEditable;
    context.enrichedHTML = {
      notes: await TextEditor.implementation.enrichHTML(
        this.actor.system.notes ?? "",
        { async: true, relativeTo: this.actor }
      ),
    };
    return context;
  }

  /** @override */
  _onRender(context, options) {
    super._onRender(context, options);
    const html = this.element;

    html.querySelectorAll(".rollable").forEach((el) => {
      el.addEventListener("click", (event) => this._onRoll(event));
    });

    this._createDemonImageContextMenu(html);

    if (this.isEditable) {
      html.querySelectorAll("img[data-edit]").forEach((img) => {
        img.addEventListener("click", async (event) => {
          const field = event.currentTarget.dataset.edit || "img";
          const current = foundry.utils.getProperty(this.actor, field);
          const FP = foundry.applications.apps.FilePicker.implementation;
          const fp = new FP({
            type: "image",
            current,
            callback: (path) => this.actor.update({ [field]: path }),
          });
          await fp.browse();
        });
      });
    }
  }

  async _onRoll(event) {
    const rollName = SystemUtils.GetEventDatum(event, "data-roll-title");
    const cprRoll = this.actor.createStatRoll(rollName);

    const keepRolling = await cprRoll.handleRollDialog(event, this.actor);
    if (!keepRolling) return;

    await cprRoll.roll();

    const token = this.token === null ? null : this.token._id;
    cprRoll.entityData = { actor: this.actor.id, token };
    CPRChat.RenderRollCard(cprRoll);
  }

  _createDemonImageContextMenu(html) {
    return createImageContextMenu(html, ".demon-icon", this.actor);
  }
}