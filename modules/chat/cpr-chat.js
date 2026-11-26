import LOGGER from "../utils/cpr-logger.js";
import { CPRRoll, CPRDamageRoll, CPRInitiative } from "../rolls/cpr-rolls.js";
import SystemUtils from "../utils/cpr-systemUtils.js";
import CPRDialog from "../dialog/cpr-dialog-application.js";

/**
 * Wrapper class for Cyberpunk RED chat cards.
 */
export default class CPRChat {
  /**
   * Set up chat data in a manner similar to Foundry ChatMessages.
   *
   * @static
   * @param {string} content - HTML content of the chat message
   * @param {string} [modeOverride] - Roll mode override (blind, private, etc.)
   * @param {string} [forceWhisper] - Force whisper to specific recipients
   * @param {boolean} [isRoll=false] - Whether the message originates from a dice roll
   * @returns {object}
   */
  static ChatDataSetup(content, modeOverride, forceWhisper, isRoll = false) {
    const ChatMessageCls = foundry.documents.ChatMessage;
    const rawMode = modeOverride || game.settings.get("core", "messageMode");
    const legacyMap = {
      publicroll: "public",
      roll: "public",
      gmroll: "gm",
      blindroll: "blind",
      selfroll: "self",
    };
    const messageMode = legacyMap[rawMode] ?? rawMode ?? "public";

    const chatData = {
      author: game.user.id,
      content,
    };

    if (isRoll) {
      chatData.sound = CONFIG.sounds.dice;
    }

    if (["gm", "blind"].includes(messageMode)) {
      chatData.whisper = ChatMessageCls.getWhisperRecipients("GM").map(
        (u) => u.id
      );
    }

    if (messageMode === "blind") {
      chatData.blind = true;
    } else if (messageMode === "self") {
      chatData.whisper = [game.user.id];
    }

    if (forceWhisper) {
      chatData.speaker = ChatMessageCls.getSpeaker();
      chatData.whisper = ChatMessageCls.getWhisperRecipients(forceWhisper);
    }

    return chatData;
  }

  /**
   * Render a chat message meant to show dice results (Roll Cards).
   *
   * @static
   * @param {CPRRoll} incomingRoll
   * @returns {Promise<ChatMessage>}
   */
  static RenderRollCard(incomingRoll) {
    const cprRoll = incomingRoll;

    cprRoll.criticalCard = cprRoll.wasCritical();
    if (cprRoll instanceof CPRInitiative && !cprRoll.calculateCritical) {
      cprRoll.criticalCard = false;
    }

    return foundry.applications.handlebars
      .renderTemplate(cprRoll.rollCard, cprRoll)
      .then((html) => {
        const chatOptions = this.ChatDataSetup(html);

        if (cprRoll.entityData !== undefined && cprRoll.entityData !== null) {
          let actor;
          const actorId = cprRoll.entityData.actor;
          const tokenId = cprRoll.entityData.token;
          if (tokenId) {
            actor = Object.keys(game.actors.tokens).includes(tokenId)
              ? game.actors.tokens[tokenId]
              : game.actors.find((a) => a.id === actorId);
          } else {
            [actor] = game.actors.filter((a) => a.id === actorId);
          }
          if (actor) {
            chatOptions.speaker = { actor, alias: actor.name };
          }
        }
        return foundry.documents.ChatMessage.create(chatOptions);
      });
  }

  /**
   * Render an "item card" for an item linked to chat.
   *
   * @static
   * @param {CPRItem} item
   * @returns {Promise<ChatMessage>}
   */
  static RenderItemCard(item) {
    const trimmedItem = item;
    const itemTemplate = `systems/${game.system.id}/templates/item/cpr-item-roll-card.hbs`;

    const maxNameLen = 16;
    trimmedItem.trimName = item.name;
    if (trimmedItem.name === null || trimmedItem.trimName.length > maxNameLen) {
      trimmedItem.trimName = `${trimmedItem.trimName.slice(
        0,
        maxNameLen - 1
      )}…`;
    }
    const maxDescLen = 5000;
    trimmedItem.trimDesc = item.system.description.value;
    if (trimmedItem.trimDesc === null || trimmedItem.trimDesc.length === 0) {
      trimmedItem.trimDesc = "(No description)";
    } else if (trimmedItem.trimDesc.length > maxDescLen) {
      trimmedItem.trimDesc = `${trimmedItem.trimDesc.slice(
        0,
        maxDescLen - 1
      )}…`;
    }

    return foundry.applications.handlebars
      .renderTemplate(itemTemplate, trimmedItem)
      .then((html) => {
        const chatOptions = this.ChatDataSetup(html);
        if (item.entityData !== undefined && item.entityData !== null) {
          const actor = game.actors.find(
            (a) => a.id === item.entityData.actor
          );
          if (actor) {
            let alias = actor.name;
            if (item.entityData.token !== null) {
              const token = game.actors.tokens[item.entityData.token];
              if (token !== undefined) {
                alias = token.name;
              }
            }
            chatOptions.speaker = { actor, alias };
          }
        }
        return foundry.documents.ChatMessage.create(chatOptions);
      });
  }

  /**
   * Render a chat card indicating damage dealt and armor ablation.
   *
   * @param {object} damageData
   * @returns {Promise<ChatMessage>}
   */
  static RenderDamageApplicationCard(damageData) {
    const damageApplicationTemplate = `systems/${game.system.id}/templates/chat/cpr-damage-application-card.hbs`;

    return foundry.applications.handlebars
      .renderTemplate(damageApplicationTemplate, damageData)
      .then((html) => {
        const chatOptions = this.ChatDataSetup(html);

        if (
          damageData.entityData !== undefined &&
          damageData.entityData !== null
        ) {
          let actor;
          const actorId = damageData.entityData.actor;
          const tokenId = damageData.entityData.token;
          if (tokenId) {
            actor = Object.keys(game.actors.tokens).includes(tokenId)
              ? game.actors.tokens[tokenId]
              : game.actors.find((a) => a.id === actorId);
          } else {
            [actor] = game.actors.filter((a) => a.id === actorId);
          }
          if (actor) {
            chatOptions.speaker = { actor, alias: actor.name };
          }
        }
        return foundry.documents.ChatMessage.create(chatOptions);
      });
  }

  /**
   * Process a /red command typed into chat.
   *
   * @async
   * @static
   * @param {string} data
   */
  static async HandleCPRCommand(data) {
    const modifiersRegex = /[+-][0-9][0-9]*/;
    const diceRegex = /[0-9][0-9]*d[0-9][0-9]*/;
    const ablationRegex = /a[0-9][0-9]*/;
    let formula = "1d10";
    let rollDescription = "";
    if (data.includes("#")) {
      rollDescription = data.slice(data.indexOf("#") + 1);
    }
    if (data.match(diceRegex)) {
      [formula] = data.match(diceRegex);
    }
    if (data.match(modifiersRegex)) {
      const formulaModifiers = data.match(modifiersRegex);
      formula = `${formula}${formulaModifiers}`;
    }
    if (formula) {
      let cprRoll;
      if (formula.includes("d6")) {
        let ablation = 1;
        if (data.match(ablationRegex)) {
          [ablation] = data.match(ablationRegex);
          ablation = ablation.slice(1);
        }
        cprRoll = new CPRDamageRoll(
          SystemUtils.Localize("CPR.rolls.roll"),
          formula
        );
        cprRoll.rollCardExtraArgs.ablationValue = ablation;
      } else {
        cprRoll = new CPRRoll(SystemUtils.Localize("CPR.rolls.roll"), formula);
      }
      if (rollDescription !== "") {
        cprRoll.rollCardExtraArgs.rollDescription = rollDescription;
      }
      if (cprRoll.die !== "d6" && cprRoll.die !== "d10") {
        cprRoll.calculateCritical = false;
        cprRoll.die = "generic";
      }
      await cprRoll.roll();
      this.RenderRollCard(cprRoll);
    }
  }

  /**
   * Attach native DOM listeners to clickable elements inside a chat card.
   *
   * @async
   * @static
   * @param {HTMLElement} html - Native HTML element of the chat card
   */
  static async chatListeners(html) {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root) return;

    root.querySelectorAll(".clickable").forEach((el) => {
      el.addEventListener("click", async (event) => {
        const clickAction = SystemUtils.GetEventDatum(event, "data-action");

        switch (clickAction) {
          case "toggleVisibility": {
            const elementName = SystemUtils.GetEventDatum(
              event,
              "data-visible-element"
            );
            root.querySelectorAll(`.${elementName}`).forEach((targetEl) => {
              targetEl.classList.toggle("hide");
            });
            break;
          }
          case "rollDamage": {
            const actorId = SystemUtils.GetEventDatum(event, "data-actor-id");
            const itemId = SystemUtils.GetEventDatum(event, "data-item-id");
            const tokenId = SystemUtils.GetEventDatum(event, "data-token-id");
            const location = SystemUtils.GetEventDatum(
              event,
              "data-damage-location"
            );
            const attackType = SystemUtils.GetEventDatum(
              event,
              "data-attack-type"
            );
            const actor = Object.keys(game.actors.tokens).includes(tokenId)
              ? game.actors.tokens[tokenId]
              : game.actors.find((a) => a.id === actorId);
            const item = actor
              ? actor.items.find((i) => i.id === itemId)
              : null;
            const displayName = !actor ? "ERROR" : actor.name;
            if (!item) {
              SystemUtils.DisplayMessage(
                "warn",
                `[${displayName}] ${SystemUtils.Localize(
                  "CPR.actormissingitem"
                )} ${itemId}`
              );
              return;
            }

            let rollType =
              item.type !== "cyberdeck" ? "damage" : "cyberdeckProgram";
            let cprRoll;
            if (item.type !== "cyberdeck") {
              cprRoll = item.createRoll(rollType, actor, {
                damageType: attackType,
              });
            } else {
              const programId = SystemUtils.GetEventDatum(
                event,
                "data-program-id"
              );
              const program = actor.getOwnedItem(programId);
              if (
                programId !== "zap" &&
                typeof program === "object" &&
                !program.system?.damage.standard &&
                !program.system?.damage.blackIce
              ) {
                SystemUtils.DisplayMessage(
                  "warn",
                  SystemUtils.Localize("CPR.chat.rollDamage.warningProgramDmg")
                );
                return;
              }
              rollType = programId === "zap" ? "interfaceAbility" : rollType;
              const netRoleItem = actor.itemTypes.role.find(
                (r) => r.id === actor.system.roleInfo.activeNetRole
              );
              cprRoll = item.createRoll(rollType, actor, {
                cyberdeckId: itemId,
                interfaceAbility: "zap",
                programId,
                executionType: "damage",
                netRoleItem,
              });
            }

            if (location) {
              cprRoll.location = location;
            }

            const keepRolling = await cprRoll.handleRollDialog(
              event,
              actor,
              item
            );
            if (!keepRolling) return;

            cprRoll = await item.confirmRoll(cprRoll);
            await cprRoll.roll();

            const targetedTokens =
              SystemUtils.getUserTargetedOrSelected("targeted");
            cprRoll.entityData = {
              actor: actorId,
              token: tokenId,
              item: itemId,
              tokens: targetedTokens,
            };
            CPRChat.RenderRollCard(cprRoll);
            break;
          }
          case "itemEdit": {
            const itemId = SystemUtils.GetEventDatum(event, "data-item-id");
            const actorId = SystemUtils.GetEventDatum(event, "data-actor-id");
            const tokenId = SystemUtils.GetEventDatum(event, "data-token-id");
            const actor = Object.keys(game.actors.tokens).includes(tokenId)
              ? game.actors.tokens[tokenId]
              : game.actors.find((a) => a.id === actorId);
            const item = actor?.items.find((i) => i._id === itemId);
            item?.sheet.render({ force: true, editable: false });
            break;
          }
          case "displayInjury": {
            const injuryName = SystemUtils.GetEventDatum(
              event,
              "data-item-name"
            );
            const injuryComp = SystemUtils.GetEventDatum(
              event,
              "data-item-comp"
            );
            const injury = await SystemUtils.GetCompendiumDoc(
              injuryComp,
              injuryName
            );
            injury?.sheet.render({ force: true, editable: false });
            break;
          }
          case "applyDamage": {
            this.damageApplication(event);
            break;
          }
          case "reverseDamage": {
            const actorId = SystemUtils.GetEventDatum(event, "data-actor-id");
            const tokenId = SystemUtils.GetEventDatum(event, "data-token-id");
            const hpReduction = parseInt(
              SystemUtils.GetEventDatum(event, "data-hp-reduction"),
              10
            );
            const location = SystemUtils.GetEventDatum(event, "data-location");
            const ablation = parseInt(
              SystemUtils.GetEventDatum(event, "data-ablation"),
              10
            );
            const shieldAblation = parseInt(
              SystemUtils.GetEventDatum(event, "data-shield-ablation"),
              10
            );
            const actor = Object.keys(game.actors.tokens).includes(tokenId)
              ? game.actors.tokens[tokenId]
              : game.actors.find((a) => a.id === actorId);
            actor?._reverseDamage(
              hpReduction,
              location,
              ablation,
              shieldAblation
            );
            break;
          }
          default: {
            LOGGER.warn(`No action defined for ${clickAction}`);
          }
        }
      });
    });
  }

  /**
   * Inject tag elements into the chat message header to indicate whisper, blind, or self rolls.
   *
   * @param {HTMLElement} html - Native HTML element of the chat card
   * @param {object} messageData - Context or message data from renderChatMessageHTML
   */
  static addMessageTags(html, messageData) {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root) return;

    const timestampTag = root.querySelector(".message-timestamp");
    if (!timestampTag) return;

    const msg = messageData?.message ?? messageData ?? {};
    const whisperTargets = msg.whisper;
    const isBlind = msg.blind || false;
    const isWhisper = whisperTargets?.length > 0 || false;
    const authorId = typeof msg.author === "string" ? msg.author : msg.author?.id;
    const isSelf =
      isWhisper &&
      whisperTargets.length === 1 &&
      whisperTargets[0] === authorId;

    const indicatorElement = document.createElement("span");
    indicatorElement.classList.add("chat-mode-indicator");

    if (isBlind) {
      indicatorElement.textContent = SystemUtils.Localize("CPR.chat.blind");
      timestampTag.before(indicatorElement);
    } else if (isSelf) {
      indicatorElement.textContent = SystemUtils.Localize("CPR.chat.self");
      timestampTag.before(indicatorElement);
    } else if (isWhisper) {
      indicatorElement.textContent = SystemUtils.Localize("CPR.chat.whisper");
      timestampTag.before(indicatorElement);
    }
  }

  /**
   * Handle damage application from the chat message.
   *
   * @param {Event} event
   */
  static async damageApplication(event) {
    const parseSafeInt = (attr) => {
      const val = parseInt(SystemUtils.GetEventDatum(event, attr), 10);
      return Number.isFinite(val) ? val : 0;
    };
    const parseSafeFloat = (attr) => {
      const val = parseFloat(SystemUtils.GetEventDatum(event, attr));
      return Number.isFinite(val) ? val : 0;
    };

    const totalDamage = parseSafeInt("data-total-damage");
    const bonusDamage = parseSafeInt("data-bonus-damage");

    const damageLethal = /true/i.test(
      SystemUtils.GetEventDatum(event, "data-damage-lethal")
    );
    const ammoVariety = SystemUtils.GetEventDatum(event, "data-ammo-variety");
    let location = SystemUtils.GetEventDatum(event, "data-damage-location");
    if (location !== "head" && location !== "brain") {
      location = "body";
    }

    const ablation = parseSafeInt("data-ablation");
    const ignoreArmorPercent = parseSafeFloat("data-ignore-armor-percent");
    const ignoreBelowSP = parseSafeInt("data-ignore-below-sp");

    const showBrainDamageReduction = location === "brain";
    const allowedTypesMessage = `${SystemUtils.Format(
      "CPR.chat.damageApplication.prompt.allowedTypes",
      { location }
    )}`;
    const scope = SystemUtils.GetEventDatum(event, "data-scope");

    const dialogOptions = {
      title: SystemUtils.Localize("CPR.chat.damageApplication.prompt.title"),
      template: `systems/${game.system.id}/templates/dialog/cpr-damage-application-prompt.hbs`,
    };

    let dialogData = {
      damageReductionRole: true,
      damageReductionAE: true,
      useShield: true,
      brainDamageReduction: true,
      allowedTypesMessage,
      allowedActors: [],
      showBrainDamageReduction,
    };

    if (scope === "local") {
      const actorId = SystemUtils.GetEventDatum(event, "data-actor-id");
      const tokenId = SystemUtils.GetEventDatum(event, "data-token-id");
      const actor = Object.keys(game.actors.tokens).includes(tokenId)
        ? game.actors.tokens[tokenId]
        : game.actors.find((a) => a.id === actorId);

      dialogData.allowedActors.push(actor);
      if (!event.ctrlKey) {
        dialogData = await CPRDialog.showDialog(
          dialogData,
          dialogOptions
        ).catch((err) => LOGGER.debug(err));
      }
      if (!dialogData) return;

      actor._applyDamage(
        totalDamage,
        bonusDamage,
        location,
        ablation,
        ammoVariety,
        ignoreArmorPercent,
        ignoreBelowSP,
        damageLethal,
        dialogData
      );
    } else {
      const tokens = SystemUtils.getUserTargetedOrSelected("selected");
      if (tokens.length === 0) {
        SystemUtils.DisplayMessage(
          "warn",
          "CPR.chat.damageApplication.noTokenSelected"
        );
        return;
      }
      const allowedTypes = ["character", "mook", "demon", "blackIce"];
      const allowedActors = [];
      const forbiddenActors = [];
      tokens.forEach((t) => {
        const { actor } = t;
        if (allowedTypes.includes(actor.type)) {
          allowedActors.push(actor);
        } else {
          forbiddenActors.push(actor);
        }
      });
      allowedActors.sort((a, b) => (a.name > b.name ? 1 : -1));
      forbiddenActors.sort((a, b) => (a.name > b.name ? 1 : -1));

      let count = 0;
      while (count < allowedActors.length) {
        if (!dialogData) return;
        if (!event.ctrlKey) {
          dialogData.count = count;
          dialogData.allowedActors = allowedActors;
          dialogData.forbiddenActors = forbiddenActors;

          // eslint-disable-next-line no-await-in-loop
          dialogData = await CPRDialog.showDialog(
            dialogData,
            dialogOptions
          ).catch((err) => LOGGER.debug(err));
        }
        if (dialogData) {
          allowedActors[count]._applyDamage(
            totalDamage,
            bonusDamage,
            location,
            ablation,
            ammoVariety,
            ignoreArmorPercent,
            ignoreBelowSP,
            damageLethal,
            dialogData
          );
        }
        count += 1;
      }
    }
  }
}