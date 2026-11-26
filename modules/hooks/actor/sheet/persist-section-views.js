import SystemUtils from "../../../utils/cpr-systemUtils.js";

const PersistSectionViews = () => {
  /**
   * Persist collapsed sections of a character when its ActorSheetV2 is closed.
   */
  Hooks.on("closeActorSheetV2", (actorSheet) => {
    const collapsedSections =
      actorSheet.collapsedSections ?? actorSheet.options?.collapsedSections ?? [];
    SystemUtils.SetUserSetting(
      "sheetConfig",
      "sheetCollapsedSections",
      collapsedSections,
      actorSheet.id
    );
    // eslint-disable-next-line no-param-reassign
    actorSheet._setConfig = true;
  });
};

export default PersistSectionViews;