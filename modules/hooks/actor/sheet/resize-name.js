import SheetUtils from "../../../utils/SheetUtils.js";

const ResizeName = () => {
  /**
   * Resizes the font size of the 'name' input field on ActorSheetV2 without jQuery.
   */
  Hooks.on("renderActorSheetV2", (_, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    const inputElement = root?.querySelector('input[name="name"]');
    if (inputElement) {
      window.requestAnimationFrame(() => {
        SheetUtils.adjustFontSizeToFit(inputElement);
      });
    }
  });
};

export default ResizeName;