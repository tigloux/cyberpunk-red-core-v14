import CPRChat from "../../chat/cpr-chat.js";

const AddGlyphs = () => {
  /**
   * Enables listeners so that clickable damage glyphs work.
   *
   * @public
   * @memberof hookEvents
   * @param {ChatMessage} message - An instance of the ChatMessage document
   * @param {HTMLElement} html    - The native HTMLElement of the chat card
   * @param {object} context      - Rendering context
   */
  Hooks.on("renderChatMessageHTML", async (message, html, context) => {
    CPRChat.chatListeners(html);
    CPRChat.addMessageTags(html, context);
  });
};

export default AddGlyphs;