import CPRChat from "../../chat/cpr-chat.js";
import LOGGER from "../../utils/cpr-logger.js";
import SystemUtils from "../../utils/cpr-systemUtils.js";
import createImageContextMenu from "../../utils/cpr-imageContextMenu.js";
import CPRDialog from "../../dialog/cpr-dialog-application.js";

const { ActorSheetV2 } = foundry.applications.sheets;
const { HandlebarsApplicationMixin } = foundry.applications.api;
const { TextEditor } = foundry.applications.ux;

/**
 * Implement the Black-ICE sheet using ActorSheetV2.
 */
export default class CPRBlackIceActorSheet extends HandlebarsApplicationMixin(
  ActorSheetV2
) {
  static DEFAULT_OPTIONS = {
    classes: ["cpr", "sheet", "actor", "black-ice"],
    position: {
      width: 575,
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
      template: "systems/cyberpunk-red-core/templates/actor/cpr-black-ice-sheet.hbs",
      scrollable: [""],
    },
  };

  /** @inheritdoc */
  _initializeApplicationOptions(options) {
    const initialized = super._initializeApplicationOptions(options);
    if (game.settings.get(game.system.id, "resizeCPRSheets")) {
      initialized.position.height = 250;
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

    const externalData = {
      programUUID: this.actor.token?.getFlag(game.system.id, "programUUID"),
      netrunnerTokenId: this.actor.token?.getFlag(
        game.system.id,
        "netrunnerTokenId"
      ),
      sceneId: this.actor.token?.getFlag(game.system.id, "sceneId"),
    };

    let program;
    if (externalData.netrunnerTokenId) {
      const sceneList = externalData.sceneId
        ? game.scenes.filter((s) => s.id === externalData.sceneId)
        : game.scenes;
      let netrunnerToken;
      sceneList.forEach((scene) => {
        const tokenList = scene.tokens.filter(
          (t) => t.id === externalData.netrunnerTokenId
        );
        if (tokenList.length === 1) {
          [netrunnerToken] = tokenList;
        }
      });
      if (netrunnerToken) {
        program = netrunnerToken.actor.getOwnedItem(externalData.programUUID);
      }
    } else {
      const programList = game.items.filter(
        (i) => i.uuid === externalData.programUUID
      );
      if (programList.length === 1) {
        [program] = programList;
      }
    }

    let damageFormula = SystemUtils.Localize(
      "CPR.global.generic.notApplicable"
    );
    if (program) {
      damageFormula =
        this.actor.system.class === "antiprogram"
          ? program.system.damage.blackIce
          : program.system.damage.standard;
    }
    context.externalData = externalData;
    context.damageFormula = damageFormula;

    return context;
  }

  /** @override */
  _onRender(context, options) {
    super._onRender(context, options);
    const html = this.element;

    html.querySelectorAll(".rollable").forEach((el) => {
      el.addEventListener("click", (event) => this._onRoll(event));
    });

    html.querySelectorAll(".configure-from-program").forEach((el) => {
      el.addEventListener("click", (event) => this._configureFromProgram(event));
    });

    this._createBlackIceImageContextMenu(html);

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
    const rollType = SystemUtils.GetEventDatum(event, "data-roll-type");
    const rollName = SystemUtils.GetEventDatum(event, "data-roll-title");
    let cprRoll;
    switch (rollType) {
      case "stat": {
        cprRoll = this.actor.createStatRoll(rollName);
        break;
      }
      case "damage": {
        const programUUID = SystemUtils.GetEventDatum(
          event,
          "data-program-uuid"
        );
        const netrunnerTokenId = SystemUtils.GetEventDatum(
          event,
          "data-netrunner-id"
        );
        const sceneId = SystemUtils.GetEventDatum(event, "data-scene-id");
        cprRoll = this.actor.createDamageRoll(
          programUUID,
          netrunnerTokenId,
          sceneId
        );
        break;
      }
      default:
    }
    cprRoll.setNetCombat(this.actor.name);

    const keepRolling = await cprRoll.handleRollDialog(event, this.actor);
    if (!keepRolling) return;

    await cprRoll.roll();

    const token = this.token === null ? null : this.token._id;
    cprRoll.entityData = { actor: this.actor.id, token };
    CPRChat.RenderRollCard(cprRoll);
  }

  async _configureFromProgram() {
    if (!this.actor.isToken) {
      SystemUtils.DisplayMessage(
        "error",
        SystemUtils.Localize("CPR.messages.linkBlackIceWithoutToken")
      );
      return;
    }
    const biPrograms = game.items.filter(
      (i) => i.type === "program" && i.system.class === "blackice"
    );
    biPrograms.sort((a, b) =>
      a.name.toUpperCase().localeCompare(b.name.toUpperCase())
    );

    const linkedProgramUUID = this.actor.token.getFlag(
      game.system.id,
      "programUUID"
    );

    let dialogData = {
      biProgramList: biPrograms,
      programUUID: linkedProgramUUID || "unlink",
    };
    dialogData = await CPRDialog.showDialog(dialogData, {
      title: SystemUtils.Localize(
        "CPR.dialog.configureBlackIceActorFromProgram.title"
      ),
      template: `systems/${game.system.id}/templates/dialog/cpr-configure-bi-actor-from-program-prompt.hbs`,
    }).catch((err) => LOGGER.debug(err));
    if (dialogData === undefined) return;

    const { programUUID } = dialogData;
    if (programUUID === "unlink") {
      await this.actor.token.unsetFlag(game.system.id, "programUUID");
    } else {
      const program = biPrograms.find((p) => p.uuid === dialogData.programUUID);
      await this.actor.update({
        name: program.name,
        img: program.img,
        "system.class": program.system.stats,
        "system.stats": {
          per: program.system.per,
          spd: program.system.spd,
          atk: program.system.atk,
          def: program.system.def,
          rez: program.system.rez,
        },
        "system.notes": program.system.description.value,
      });
      await this.actor.token.update({
        name: program.name,
        texture: {
          src: program.img,
        },
      });
      await this.actor.token.setFlag(
        game.system.id,
        "programUUID",
        program.uuid
      );
    }
    this.render();
  }

  _createBlackIceImageContextMenu(html) {
    return createImageContextMenu(html, ".bice-icon", this.actor);
  }
}