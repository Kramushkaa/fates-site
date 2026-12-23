/* Canvas card renderer — mirrors render_cards_v2.py coordinates (900x1350). */
(function (global) {
  "use strict";

  // Layout is shared with the PIL renderer (render_cards_v2.py) through
  // card_layout.json, exposed as window.CARD_LAYOUT by card_layout.js so the
  // two renderers can never drift apart.
  const LAYOUT = global.CARD_LAYOUT;
  if (!LAYOUT) {
    throw new Error(
      "card-render.js: window.CARD_LAYOUT is missing — load card_layout.js before card-render.js."
    );
  }

  const W = LAYOUT.output.width;
  const H = LAYOUT.output.height;
  const ASSET_ROOT = (global.SITE_ROOT || "") + "assets/";

  const imageCache = new Map();
  const iconCache = new Map();
  let fontsReady = null;

  // Amrys and NotoSans carry no CJK/Thai glyphs, so those languages need the
  // game's own cut, subset by the site build to just the characters in use
  // (see LANG_FONTS in fates/site/assets.py).  Without it the browser falls
  // back to a system font and the card stops matching the PIL render.
  const LANG_FONT_FILES = {
    simplified_chinese: "site_simplified_chinese.ttf",
    traditional_chinese: "site_traditional_chinese.ttf",
    japanese: "site_japanese.ttf",
    korean: "site_korean.ttf",
    thai: "site_thai.ttf",
  };
  const LANG_FONT_FAMILIES = {
    simplified_chinese: "NotoSansSC",
    traditional_chinese: "NotoSansTC",
    japanese: "NotoSansJP",
    korean: "NotoSansKR",
    thai: "NotoSansThai",
  };

  let activeLang = null;
  let langFontReady = Promise.resolve();

  // Called by app.js before the first render: which language the cards are in.
  function useLanguage(lang) {
    if (lang === activeLang) return langFontReady;
    activeLang = lang;
    const file = LANG_FONT_FILES[lang];
    const family = LANG_FONT_FAMILIES[lang];
    if (!file || !family || !global.FontFace) {
      langFontReady = Promise.resolve();
      return langFontReady;
    }
    langFontReady = ensureFonts().then(() => {
      const face = new FontFace(family, `url("${ASSET_ROOT}fonts/${file}")`);
      return face.load().then((loaded) => {
        document.fonts.add(loaded);
        return document.fonts.ready;
      }).catch(() => {});
    });
    return langFontReady;
  }

  function loadImage(url) {
    if (!url) return Promise.resolve(null);
    if (imageCache.has(url)) return imageCache.get(url);
    const promise = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    imageCache.set(url, promise);
    return promise;
  }

  function ensureFonts() {
    if (fontsReady) return fontsReady;
    const defs = [
      ["Amrys", ASSET_ROOT + "fonts/Amrys-Medium.ttf"],
      ["NotoSans", ASSET_ROOT + "fonts/NotoSans.ttf"],
    ];
    const loads = defs.map(([family, url]) => {
      if (!global.FontFace) return Promise.resolve();
      const face = new FontFace(family, `url("${url}")`);
      return face.load().then((loaded) => {
        document.fonts.add(loaded);
      }).catch(() => {});
    });
    // Measurements must happen only after the faces are actually usable,
    // otherwise the text is measured with a fallback font and overflows.
    fontsReady = Promise.all(loads).then(() => document.fonts.ready).catch(() => {});
    return fontsReady;
  }

  function font(size, weight) {
    const languageFamily = LANG_FONT_FAMILIES[activeLang];
    const families = languageFamily
      ? `"${languageFamily}", "Amrys", "NotoSans", sans-serif`
      : '"Amrys", "NotoSans", sans-serif';
    return `${weight ? weight + " " : ""}${size}px ${families}`;
  }

  // Stat digits are not localized: the game draws them with its own font, and
  // the CJK faces carry wider digits and a much shorter ascender (1160 vs 1237
  // units per em), which shifted and stretched the numbers.  Stats therefore
  // stay on Amrys in every language.
  function statFont(size) {
    return `${size}px "Amrys", "NotoSans", sans-serif`;
  }

  // The PIL renderer positions text as `cy - th // 2` with the default "la"
  // anchor, i.e. the glyph box ends up shifted down by the gap between the
  // font ascender and the tallest glyph.  Reproduce that to stay identical.
  function pilBaseline(ctx, metrics, y) {
    const ascentFont = metrics.fontBoundingBoxAscent || metrics.actualBoundingBoxAscent || 0;
    const glyphHeight = (metrics.actualBoundingBoxAscent || 0)
      + (metrics.actualBoundingBoxDescent || 0);
    return y - glyphHeight / 2 + ascentFont;
  }

  function drawOutlined(ctx, text, x, y, size, color, outline, fontSpec) {
    if (text === null || text === undefined || text === "") return;
    ctx.font = fontSpec || font(size);
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    const metrics = ctx.measureText(String(text));
    const baseline = pilBaseline(ctx, metrics, y);
    const outlineWidth = outline === undefined ? 3 : outline;
    if (outlineWidth > 0) {
      ctx.lineJoin = "round";
      ctx.lineWidth = outlineWidth * 2;
      ctx.strokeStyle = "#000";
      ctx.strokeText(String(text), x, baseline);
    }
    ctx.fillStyle = color;
    ctx.fillText(String(text), x, baseline);
  }

  function drawIcon(ctx, img, cx, cy, scale) {
    if (!img) return;
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  }

  function substituteValues(text, card) {
    const values = (card && card.effect_values) || [];
    return String(text || "").replace(/\{[Ee]ffect_(\d+)\}/g, (match, index) => {
      const value = values[Number(index)];
      return value === undefined ? match : String(value);
    });
  }

  function parseRichLines(text) {
    let source = String(text || "");
    source = source.replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"').replace(/&#39;/gi, "'")
      .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">");
    source = source.replace(/<br\s*\/?>/gi, "\n");
    source = source.replace(/<[^>]+>/g, "");
    source = source.replace(/\[(\/?)([a-zA-Z]+)\]/g, (match, slash, tag) => {
      if (tag.toLowerCase() !== "k") return "";
      return slash ? "\u0001" : "\u0002";
    });

    const lines = [];
    for (const rawLine of source.split("\n")) {
      const words = [];
      let keyword = false;
      let buffer = "";
      const flush = () => {
        if (buffer) {
          words.push({ text: buffer, kw: keyword });
          buffer = "";
        }
      };
      for (const ch of rawLine) {
        if (ch === "\u0002") {
          flush();
          keyword = true;
        } else if (ch === "\u0001") {
          flush();
          keyword = false;
        } else if (/\s/.test(ch)) {
          flush();
        } else {
          buffer += ch;
        }
      }
      flush();
      if (words.length) lines.push(words);
    }
    return lines;
  }

  // Split a word into pieces no wider than ``maxWidth``, breaking between
  // characters but never inside a combining sequence.  CJK text has no spaces,
  // so a whole sentence arrives as one word wider than the description band;
  // without this it is drawn on a single line and spills out of the frame (see
  // ``_fit_word`` in fates/render/draw.py, which the PIL renderer uses).
  function fitWord(ctx, word, maxWidth) {
    if (ctx.measureText(word).width <= maxWidth) return [word];
    const pieces = [];
    let current = "";
    for (const ch of word) {
      if (current && ctx.measureText(current + ch).width > maxWidth) {
        pieces.push(current);
        current = ch;
      } else {
        current += ch;
      }
    }
    if (current) pieces.push(current);
    return pieces.length ? pieces : [word];
  }

  function wrapRich(ctx, richLines, maxWidth) {
    const wrapped = [];
    const spaceWidth = ctx.measureText(" ").width;
    for (const words of richLines) {
      let line = [];
      let width = 0;
      for (const word of words) {
        const pieces = fitWord(ctx, word.text, maxWidth);
        for (const piece of pieces) {
          const pieceWidth = ctx.measureText(piece).width;
          const extra = line.length ? spaceWidth + pieceWidth : pieceWidth;
          if (line.length && width + extra > maxWidth) {
            wrapped.push(line);
            line = [];
            width = 0;
          }
          if (line.length) width += spaceWidth;
          line.push({ text: piece, kw: word.kw });
          width += pieceWidth;
        }
      }
      wrapped.push(line);
    }
    return wrapped;
  }

  function drawRichLine(ctx, line, centerX, y, color, keywordColor) {
    if (!line.length) return;
    const spaceWidth = ctx.measureText(" ").width;
    let total = 0;
    for (let i = 0; i < line.length; i++) {
      total += ctx.measureText(line[i].text).width;
      if (i) total += spaceWidth;
    }
    // Vertically centre the line box on *y* the same way PIL does.
    let ascent = 0;
    let descent = 0;
    let ascentFont = 0;
    for (const word of line) {
      const metrics = ctx.measureText(word.text);
      ascent = Math.max(ascent, metrics.actualBoundingBoxAscent || 0);
      descent = Math.max(descent, metrics.actualBoundingBoxDescent || 0);
      ascentFont = Math.max(ascentFont, metrics.fontBoundingBoxAscent || 0);
    }
    const baseline = y - (ascent + descent) / 2 + ascentFont;
    let x = centerX - total / 2;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    for (let i = 0; i < line.length; i++) {
      const word = line[i];
      ctx.fillStyle = word.kw ? keywordColor : color;
      ctx.fillText(word.text, x, baseline);
      x += ctx.measureText(word.text).width + spaceWidth;
    }
  }

  function iconNames(card) {
    const keywords = card.keywords || [];
    const ranged = keywords.indexOf("ranged_keyword") >= 0;
    const noRetaliation = keywords.indexOf("immune_to_retaliation_keyword") >= 0;
    const names = { attack: null, health: null };
    if (card.type === "unit" || card.type === "hero") {
      if (ranged) {
        names.attack = "spr_ui_card_ranged_no_retaliation_value_background.png";
      } else if (noRetaliation) {
        names.attack = "spr_ui_card_attack_no_retaliation_value_background_01.png";
      } else {
        names.attack = "spr_ui_card_attack_value_background_01.png";
      }
      names.health = "spr_ui_card_health_value_background.png";
    } else if (card.type === "artifact") {
      if (card.durability !== null && card.durability !== undefined && card.durability > 0) {
        names.health = "spr_ui_card_artefact_charge_value_background.png";
      }
    } else if (card.type === "building") {
      if (card.health !== null && card.health !== undefined) {
        names.health = "spr_ui_card_building_resistance_value_background.png";
      }
    }
    return names;
  }

  // School ids come from the card data ("darkness", "primal"), while spell
  // name keys use the short forms ("dark", "prime") — map both to one sprite.
  const SCHOOL_SPRITES = {
    earth: "spr_ui_menu_icon_magic_schools_earth.png",
    fire: "spr_ui_menu_icon_magic_schools_fire.png",
    light: "spr_ui_menu_icon_magic_schools_light.png",
    dark: "spr_ui_menu_icon_magic_schools_darkness.png",
    darkness: "spr_ui_menu_icon_magic_schools_darkness.png",
    prime: "spr_ui_menu_icon_magic_schools_primal.png",
    primal: "spr_ui_menu_icon_magic_schools_primal.png",
    air: "spr_ui_menu_icon_magic_schools_wind.png",
    water: "spr_ui_menu_icon_magic_schools_water.png",
    nature: "spr_ui_menu_icon_magic_schools_nature.png",
    neutral: "spr_ui_menu_icon_magic_schools_neutral.png",
  };

  function schoolIconName(school) {
    return school ? (SCHOOL_SPRITES[school] || null) : null;
  }

  // The first school is the primary one; heroes stack the rest on top of it.
  function cardSchools(card) {
    const schools = card.schools || [];
    if (schools.length) return schools;
    return card.school ? [card.school] : [];
  }

  function factionIcon(card) {
    const map = {
      faction_academy: "spr_ui_menu_icon_faction_academy.png",
      faction_haven: "spr_ui_menu_icon_faction_haven.png",
      faction_inferno: "spr_ui_menu_icon_faction_inferno.png",
      faction_necropolis: "spr_ui_menu_icon_faction_necro.png",
      faction_neutral: "spr_ui_menu_icon_faction_neutral.png",
      faction_sanctuary: "spr_ui_menu_icon_faction_sanctuary.png",
      faction_stronghold: "spr_ui_menu_icon_faction_stronghold.png",
      faction_sylvan: "spr_ui_menu_icon_faction_sylvan.png",
    };
    return map[card.faction] || null;
  }

  function rarityIcon(card) {
    const map = {
      Rare: "spr_ui_icon_card_rarity_rare.png",
      Epic: "spr_ui_icon_card_rarity_epic.png",
      Legendary: "spr_ui_icon_card_rarity_legendary.png",
    };
    return map[card.rarity] || null;
  }

  async function renderCard(canvas, card, texts, i18n, options) {
    options = options || {};
    const quality = options.quality || "md";
    const scale = options.scale || 1;
    await ensureFonts();
    await useLanguage(options.lang || activeLang);

    const frameStem = card.frame || "tex_ui_card_front_alb_a";
    // ``options.illustration`` swaps the artwork (the limited pack edition of
    // the same card), everything else is drawn from the card itself.
    const illuKey = options.illustration || card.illustration || "";
    const icons = iconNames(card);
    const schoolNames = cardSchools(card).map(schoolIconName).filter(Boolean);
    const requested = [
      illuKey ? ASSET_ROOT + `illu/${quality}/${illuKey}.${quality === "hd" ? "png" : "webp"}` : null,
      ASSET_ROOT + `frames/${frameStem}.png`,
      ASSET_ROOT + `masks/${frameStem}.png`,
      ASSET_ROOT + "icons/spr_gold_icon_recycle.png",
      ASSET_ROOT + "icons/spr_ui_card_separator_line_01.png",
      icons.attack ? ASSET_ROOT + "icons/" + icons.attack : null,
      icons.health ? ASSET_ROOT + "icons/" + icons.health : null,
      factionIcon(card) ? ASSET_ROOT + "icons/" + factionIcon(card) : null,
      rarityIcon(card) ? ASSET_ROOT + "icons/" + rarityIcon(card) : null,
      ...schoolNames.map((name) => ASSET_ROOT + "icons/" + name),
    ];
    const loaded = await Promise.all(requested.map(loadImage));
    const illu = loaded[0];
    const frame = loaded[1];
    const mask = loaded[2];
    const gold = loaded[3];
    const separator = loaded[4];
    const attackBg = loaded[5];
    const healthBg = loaded[6];
    const faction = loaded[7];
    const rarity = loaded[8];
    const schools = loaded.slice(9);

    canvas.width = W * scale;
    canvas.height = H * scale;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // Illustration, clipped by the frame's alpha mask.
    ctx.save();
    if (illu) {
      const illuLayout = LAYOUT.illustration;
      const height = illuLayout.width * illu.height / illu.width;
      ctx.drawImage(illu, illuLayout.x, illuLayout.y, illuLayout.width, height);
    } else {
      ctx.fillStyle = "#28282d";
      ctx.fillRect(0, 0, W, H);
    }
    if (mask) {
      ctx.globalCompositeOperation = "destination-in";
      ctx.drawImage(mask, 0, 0, W, H);
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.restore();

    if (frame) ctx.drawImage(frame, 0, 0, W, H);

    // Icons.
    drawIcon(ctx, faction, LAYOUT.faction_icon.x, LAYOUT.faction_icon.y, LAYOUT.faction_icon.scale);
    drawIcon(ctx, rarity, LAYOUT.rarity_icon.x, LAYOUT.rarity_icon.y, LAYOUT.rarity_icon.scale);
    // Spells carry their school where the faction flag sits; heroes keep the
    // flag and stack their schools inside its upper part, going upwards.
    if (card.type === "spell") {
      const spellIcon = LAYOUT.spell_school_icon;
      drawIcon(ctx, schools[0], spellIcon.x, spellIcon.y, spellIcon.scale);
    } else if (card.type === "hero") {
      // Lowest icon slightly overlaps the flag's top edge and every next one
      // goes further up (step keeps them from overlapping each other).
      const heroIcon = LAYOUT.hero_school_icon;
      schools.forEach((icon, index) => {
        drawIcon(ctx, icon, heroIcon.x, heroIcon.y - index * heroIcon.step, heroIcon.scale);
      });
    }
    if (gold && card.type !== "hero" && card.type !== "hero_skills") {
      const goldX = LAYOUT.cost.x - LAYOUT.gold.center_top_x;
      const goldY = LAYOUT.cost.y - LAYOUT.gold.center_top_y;
      ctx.drawImage(gold, goldX, goldY, gold.width, gold.height);
    }
    if (icons.attack && attackBg && card.attack !== null && card.attack !== undefined) {
      drawIcon(ctx, attackBg, LAYOUT.attack.x, LAYOUT.attack.y, LAYOUT.bottom_icon_scale);
    }
    let healthValue = null;
    if (card.type === "artifact") {
      if (card.durability !== null && card.durability !== undefined && card.durability > 0) {
        healthValue = card.durability;
      }
    } else if (card.health !== null && card.health !== undefined) {
      healthValue = card.health;
    }
    if (healthBg && healthValue !== null) {
      drawIcon(ctx, healthBg, LAYOUT.health.x,
        LAYOUT.health.y + LAYOUT.health.icon_offset_y, LAYOUT.bottom_icon_scale);
    }

    const statColor = "rgb(255,245,230)";
    const nameColor = "rgb(235,225,200)";
    const subtypeColor = "rgb(186,176,158)";
    const descColor = "rgb(200,195,185)";
    const keywordColor = "rgb(255,210,122)";

    // Stats.
    if (card.type !== "hero" && card.type !== "hero_skills") {
      if (card.cost !== null && card.cost !== undefined) {
        drawOutlined(ctx, card.cost, LAYOUT.cost.x,
          LAYOUT.cost.y + LAYOUT.cost.text_offset_y, LAYOUT.cost.font_size,
          statColor, undefined, statFont(LAYOUT.cost.font_size));
      }
      if (card.payday !== null && card.payday !== undefined) {
        drawOutlined(ctx, "+" + card.payday,
          LAYOUT.payday.x + LAYOUT.payday.text_offset_x,
          LAYOUT.payday.y + LAYOUT.payday.text_offset_y, LAYOUT.payday.font_size,
          statColor, undefined, statFont(LAYOUT.payday.font_size));
      }
    }
    if (icons.attack && card.attack !== null && card.attack !== undefined) {
      drawOutlined(ctx, card.attack, LAYOUT.attack.x,
        LAYOUT.attack.y + LAYOUT.attack.text_offset_y, LAYOUT.attack.font_size,
        statColor, undefined, statFont(LAYOUT.attack.font_size));
    }
    if (healthValue !== null) {
      drawOutlined(ctx, healthValue, LAYOUT.health.x,
        LAYOUT.health.y + LAYOUT.health.text_offset_y, LAYOUT.health.font_size,
        statColor, undefined, statFont(LAYOUT.health.font_size));
    }

    // Name (uppercase, shrink to fit).
    const textsMap = (texts && texts.texts) || {};
    let name = textsMap[card.name_key] || card.name_key || "";
    name = String(name).toUpperCase();
    let nameSize = LAYOUT.name.font_size;
    ctx.font = font(nameSize);
    while (nameSize > 20 && ctx.measureText(name).width > LAYOUT.name.max_width) {
      nameSize -= 2;
      ctx.font = font(nameSize);
    }
    drawOutlined(ctx, name, W / 2, LAYOUT.name.y, nameSize, nameColor, 0);

    // Creature class (subtype) in the bottom band.
    const subtypeKey = card.subtype || "";
    const subtypeMap = (i18n && i18n.subtypes) || {};
    const subtypeText = subtypeKey ? (subtypeMap[subtypeKey] || "") : "";
    if (subtypeText) {
      // Same 540 px band as the PIL renderer, so long words shrink to fit.
      let subtypeSize = LAYOUT.subtype.font_size;
      ctx.font = font(subtypeSize);
      while (subtypeSize > 20 && ctx.measureText(subtypeText).width > LAYOUT.subtype.max_width) {
        subtypeSize -= 2;
        ctx.font = font(subtypeSize);
      }
      drawOutlined(ctx, subtypeText, W / 2, LAYOUT.subtype.y, subtypeSize, subtypeColor, 0);
    }

    // Separator.
    if (separator) {
      ctx.drawImage(separator, LAYOUT.separator.x, LAYOUT.separator.y,
        LAYOUT.separator.width, separator.height);
    }

    // Description (auto font size, keyword highlight).
    const description = substituteValues(textsMap[card.desc_key] || "", card);
    if (description) {
      const rich = parseRichLines(description);
      const descLayout = LAYOUT.description;
      const centerX = Math.floor((descLayout.x_start + descLayout.x_end) / 2);
      const maxWidth = descLayout.x_end - descLayout.x_start;
      const availH = descLayout.y_end - descLayout.y_start;
      let chosen = null;
      for (let size = descLayout.font_size_start; size >= 16; size -= 2) {
        ctx.font = font(size);
        const lines = wrapRich(ctx, rich, maxWidth);
        const lineHeight = size + descLayout.line_spacing;
        if (lines.length * lineHeight <= availH) {
          chosen = { size, lines, lineHeight };
          break;
        }
      }
      if (!chosen) {
        const lines = wrapRich(ctx, rich, maxWidth);
        chosen = { size: 16, lines, lineHeight: 24 };
      }
      const total = chosen.lines.length * chosen.lineHeight;
      const startY = descLayout.y_start + (availH - total) / 2;
      ctx.font = font(chosen.size);
      for (let i = 0; i < chosen.lines.length; i++) {
        drawRichLine(ctx, chosen.lines[i], centerX,
          startY + i * chosen.lineHeight, descColor, keywordColor);
      }
    }

    return canvas;
  }

  global.CardRender = {
    W,
    H,
    renderCard,
    ensureFonts,
    useLanguage,
    parseRichLines,
    substituteValues,
  };
})(window);
