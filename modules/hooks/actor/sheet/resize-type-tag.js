import SheetUtils from "../../../utils/SheetUtils.js";

const ResizeTypeTag = () => {
  /**
   * Adjusts the width of elements with the '.type-tag' class dynamically on ActorSheetV2.
   */
  Hooks.on("renderActorSheetV2", (_, html) => {
    window.requestAnimationFrame(() => {
      SheetUtils.setCssClassWidth(html, ".type-tag");
    });
  });

  /**
   * Adjusts the width of elements with the '.type-tag' class dynamically on ItemSheetV2.
   */
  Hooks.on("renderItemSheetV2", (_, html) => {
    window.requestAnimationFrame(() => {
      SheetUtils.setCssClassWidth(html, ".type-tag");
    });
  });
};

export default ResizeTypeTag;