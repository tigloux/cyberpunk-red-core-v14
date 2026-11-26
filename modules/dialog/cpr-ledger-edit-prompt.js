import SystemUtils from "../utils/cpr-systemUtils.js";

export default class LedgerEditPrompt {
  static async RenderPrompt(title) {
    const content = await foundry.applications.handlebars.renderTemplate(
      `systems/${game.system.id}/templates/dialog/cpr-ledger-edit-prompt.hbs`
    );

    const FormDataClass = foundry.applications.ux.FormDataExtended;
    const result = await foundry.applications.api.DialogV2.wait({
      window: { title: SystemUtils.Localize(title) },
      content,
      buttons: [
        {
          action: "confirm",
          icon: "fas fa-check",
          label: SystemUtils.Localize("CPR.dialog.common.confirm"),
          default: true,
          callback: (event, button) => {
            const form = button.form ?? button.closest("form");
            const fd = new FormDataClass(form);
            return foundry.utils.expandObject(fd.object);
          },
        },
        {
          action: "cancel",
          icon: "fas fa-xmark",
          label: SystemUtils.Localize("CPR.dialog.common.cancel"),
          callback: () => null,
        },
      ],
      rejectClose: false,
    });

    if (!result) {
      throw new Error("Promise rejected: Window Closed");
    }
    return result;
  }
}