import SystemUtils from "../../../utils/cpr-systemUtils.js";

/**
 * Helper to retrieve the item ID from a directory entry element across Foundry V12/V13/V14.
 * @param {HTMLElement} element
 * @returns {string|undefined}
 */
function _getEntryId(element) {
  return element?.dataset?.entryId || element?.dataset?.documentId;
}

/**
 * Recursively builds the nested HTML list of installed items.
 *
 * @param {CPRItem} parentItem - The parent item
 * @param {String} topLevelId - ID of the top-most item
 * @param {Number} [level = 0] - The amount of indentation
 * @returns {String}
 */
function recursiveHTML(parentItem, topLevelId, level = 0) {
  const installedItems = parentItem.getInstalledItems().sort((a, b) => {
    if (a.type === b.type) return a.name > b.name ? 1 : -1;

    let sortOrder = [];
    switch (parentItem.type) {
      case "weapon":
      case "itemUpgrade":
        sortOrder = ["ammo"];
        break;
      case "cyberdeck":
        sortOrder = ["program"];
        break;
      case "cyberware":
        sortOrder = ["cyberware"];
        break;
      default:
        break;
    }
    return sortOrder.indexOf(a.type) > sortOrder.indexOf(b.type) ? -1 : 1;
  });

  let listItem = "";
  for (const childItem of installedItems) {
    listItem += `<li class="item flexrow"`;
    listItem += `    data-row-level="${level}"`;
    listItem += `    data-top-level-parent="${topLevelId}"`;
    listItem += `    data-item-id="${childItem.id}">`;
    listItem += `  <a class="name item-view flex-center">${childItem.name}</a>`;
    listItem += `</li>`;
    if (childItem.system.hasInstalled) {
      listItem += recursiveHTML(childItem, topLevelId, level + 1);
    }
  }
  return listItem;
}

/**
 * Prepare the HTML for the install tree sub-list.
 *
 * @private
 * @param {HTMLElement} element - The directory entry element
 * @returns {String} - HTML of the element's install tree
 */
function _prepareSubList(element) {
  const itemId = _getEntryId(element);
  const item = game.items.get(itemId);
  if (item?.system.hasInstalled && !item.system.isInstalled) {
    const showInstallFlag = game.user.getFlag(
      game.system.id,
      "showInstalledList"
    );
    const showNested = showInstallFlag?.[item.id];
    const display = showNested ? "" : "item-hidden";
    const listItems = recursiveHTML(item, item.id);

    let html = "";
    html += `<div class="sub-list ${display}" data-items-wrapper-for-parent="${item.id}">`;
    html += `  <ol>`;
    html += `    <li class="sub-list-header flexrow">`;
    html += `     ${SystemUtils.Localize("CPR.global.generic.installedItems")}`;
    html += `    </li>`;
    html += `    ${listItems}`;
    html += `  </ol>`;
    html += `</div>`;
    return html;
  }
  return "";
}

/**
 * Prepare the HTML for the chevron button/icon.
 *
 * @private
 * @param {HTMLElement} element - The directory entry element
 * @returns {String} - HTML for the chevron button
 */
function _prepareChevron(element) {
  const itemID = _getEntryId(element);
  const showInstallFlag = game.user.getFlag(
    game.system.id,
    "showInstalledList"
  );
  const display = showInstallFlag?.[itemID] ? "fa-flip-vertical" : "";
  return `<a class="toggle-install-list-button"><i class="fas fa-chevron-down ${display}"></i></a>`;
}

/**
 * Render the sheet of an installed item in view-only mode.
 *
 * @private
 * @param {Event} event
 */
function _renderViewOnlyItemSheet(event) {
  event.preventDefault();
  event.stopPropagation();
  const itemId = SystemUtils.GetEventDatum(event, "data-item-id");
  const item = game.items.get(itemId);
  item?.sheet.render({ force: true, editable: false });
}

/**
 * Toggle display of nested installed items in the item directory.
 *
 * @private
 * @param {Event} event
 */
function _toggleInstalledVisibility(event) {
  event.preventDefault();
  event.stopPropagation();

  const entryElement = event.currentTarget.closest(
    "li[data-entry-id], li[data-document-id]"
  );
  const itemId = _getEntryId(entryElement);
  if (!itemId) return;

  const iconElement = event.currentTarget.querySelector("i");
  if (iconElement) {
    iconElement.classList.toggle("fa-flip-vertical");
  }

  const directoryList = event.currentTarget.closest(".directory-list");
  const installedRow = directoryList?.querySelector(
    `div[data-items-wrapper-for-parent="${itemId}"]`
  );
  if (!installedRow) return;

  installedRow.classList.toggle("item-hidden");

  installedRow.addEventListener(
    "transitionend",
    async () => {
      const showInstallFlag = game.user.getFlag(
        game.system.id,
        "showInstalledList"
      );
      const showNested = showInstallFlag?.[itemId];
      const flagUpdate = { [itemId]: !showNested };
      await game.user.setFlag(game.system.id, "showInstalledList", flagUpdate);
    },
    { once: true }
  );
}

/**
 * Inject HTML and listeners for the Item Tab directory list (ApplicationV2).
 */
const renderItemDirHooks = () => {
  Hooks.on("renderItemDirectory", (_, html) => {
    const root = html instanceof HTMLElement ? html : html[0];
    if (!root) return;

    const itemElements = Array.from(
      root.querySelectorAll("li.item, li.entry[data-entry-id], li[data-document-id]")
    );

    const hiddenElements = itemElements.filter((element) => {
      const item = game.items.get(_getEntryId(element));
      return item?.system?.isInstalled;
    });
    hiddenElements.forEach((el) => el.classList.toggle("directory-item-hidden"));

    const itemsWithInstalledElements = itemElements.filter((element) => {
      const item = game.items.get(_getEntryId(element));
      return item?.system?.hasInstalled;
    });

    for (const element of itemsWithInstalledElements) {
      const chevronIcon = _prepareChevron(element);
      element.insertAdjacentHTML("beforeend", chevronIcon);

      const installedListHTML = _prepareSubList(element);
      if (installedListHTML) {
        element.insertAdjacentHTML("afterend", installedListHTML);
      }
    }

    root.querySelectorAll(".sub-list .item-view").forEach((viewLink) => {
      viewLink.addEventListener("click", (event) =>
        _renderViewOnlyItemSheet(event)
      );
    });

    root
      .querySelectorAll(".toggle-install-list-button")
      .forEach((toggleButton) => {
        toggleButton.addEventListener("click", (event) =>
          _toggleInstalledVisibility(event)
        );
      });
  });
};

export default renderItemDirHooks;