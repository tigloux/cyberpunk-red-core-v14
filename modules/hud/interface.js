import CPRDialog from "../dialog/cpr-dialog-application.js";
import LOGGER from "../utils/cpr-logger.js";
import SystemUtils from "../utils/cpr-systemUtils.js";

/**
 * We implemented a tool in the hud interface to measure ranged attack DVs.
 */
export default class HudInterface {
  /**
   * SetDvTable looks up the right DV table to use and saves it to the token.
   *
   * @param {TokenDocument|object} tokenOrData - The TokenDocument or raw token data
   */
  static async SetDvTable(tokenOrData) {
    const dvTables = (await SystemUtils.GetDvTables()).filter(
      (table) => table.name !== "DV Generic"
    );

    const tokenId = tokenOrData.id ?? tokenOrData._id;
    const token =
      tokenOrData.object ??
      canvas.tokens.get(tokenId) ??
      canvas.tokens.controlled.find((x) => x.id === tokenId);

    const currentFlags = token?.document?.flags ?? tokenOrData.flags ?? {};

    // Show "Set DV" dialog
    const formData = await CPRDialog.showDialog(
      {
        dvTables,
        dvTable:
          currentFlags[game.system.id]?.cprDvTable?.name || dvTables[0].name,
      },
      {
        title: SystemUtils.Localize("CPR.dialog.dv.hudPromptTitle"),
        template: `systems/${game.system.id}/templates/dialog/hud/cpr-dv-prompt.hbs`,
      }
    ).catch((err) => LOGGER.debug(err));

    if (formData === undefined) return;
    if (formData.dvTable === null) {
      formData.dvTable = "";
    }

    if (!token) return;
    await SystemUtils.SetDvTable(token, formData.dvTable);
    if (token.actor?.sheet?.rendered) {
      token.actor.sheet.render();
    }
  }
}