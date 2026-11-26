const HideBlindRolls = () => {
  /**
   * Hide blind roll chat cards from non-GM users.
   *
   * @public
   * @memberof hookEvents
   * @param {ChatMessage} message - An instance of the ChatMessage document
   * @param {HTMLElement} html    - The native HTMLElement of the chat card
   */
  Hooks.on("renderChatMessageHTML", (message, html) => {
    if (html.classList.contains("blind") && !game.user.isGM) {
      html.querySelector(".message-header")?.remove();
      html.innerHTML = "";
      html.style.display = "none";
    }
  });
};

export default HideBlindRolls;