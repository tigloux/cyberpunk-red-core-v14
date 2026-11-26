import SystemUtils from "./cpr-systemUtils.js";

/**
 * Sets up a ContextMenu (V13/V14 native DOM) that appears when the provided selector is right clicked.
 * Enables the user to share an image with other players.
 *
 * @param {HTMLElement} html - The native DOM element of the sheet
 * @param {string} contextMenuTargetSelector - CSS selector for the target element
 * @param {{name: string, img: string}} data - Document or data containing name and img
 * @returns {foundry.applications.ux.ContextMenu}
 */
export default function createImageContextMenu(
  html,
  contextMenuTargetSelector,
  data
) {
  const menuItems = [
    {
      name: SystemUtils.Format("CPR.sheets.image.showPlayers"),
      icon: '<i class="fas fa-eye"></i>',
      callback: () => {
        const PopoutClass = foundry.applications.apps.ImagePopout;
        const popout = new PopoutClass({
          src: data.img,
          window: { title: data.name },
          shareable: true,
        });
        popout.render({ force: true });
        popout.shareImage();
      },
    },
  ];

  const ContextMenuClass = foundry.applications.ux.ContextMenu.implementation;
  return new ContextMenuClass(html, contextMenuTargetSelector, menuItems, {
    jQuery: false,
  });
}