import HudInterface from "../../hud/interface.js";

const AddDvTokenHud = () => {
  /**
   * Add DV icon to token HUD to allow easy selection of DV table entries.
   *
   * @public
   * @memberof hookEvents
   * @param {TokenHUD} hud          - Instance of the TokenHUD (ApplicationV2)
   * @param {HTMLElement} html      - Native HTML DOM element of the HUD
   * @param {object} tokenData      - Token context data
   */
  Hooks.on("renderTokenHUD", async (hud, html, tokenData) => {
    const dvHudTemplate = `systems/${game.system.id}/templates/hud/dv.hbs`;
    const dvDisplay = await foundry.applications.handlebars.renderTemplate(
      dvHudTemplate,
      tokenData.flags
    );
    const leftColumn = html.querySelector("div.left");
    if (!leftColumn) return;

    leftColumn.insertAdjacentHTML("beforeend", dvDisplay);
    const selector = leftColumn.querySelector(".dv-table-selector");
    selector?.addEventListener("click", () => {
      HudInterface.SetDvTable(hud.document ?? tokenData);
      hud.close();
    });
  });
};

export default AddDvTokenHud;