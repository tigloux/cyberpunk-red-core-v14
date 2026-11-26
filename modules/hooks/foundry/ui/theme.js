import SystemUtils from "../../../utils/cpr-systemUtils.js";

const SetTheme = () => {
  /**
   * Set the CSS theme once settings are registered during setup.
   *
   * @public
   * @memberof hookEvents
   */
  Hooks.once("setup", () => {
    SystemUtils.SetTheme();
  });
};

export default SetTheme;