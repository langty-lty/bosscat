# Customize BossCat · v0.9.12

## Import a character without writing code

1. Open **Settings → Cast → Custom → Import PNG character**. Name your character and choose an **idle** PNG. Optionally add **coding**, **codingAlt** (a second typing pose), and **alert** images.
2. Choose **Save & activate**. BossCat fits each image inside **256 × 256** without stretching it. Use transparent backgrounds and align the face and desk edge across frames to prevent jumps. You can keep **8 custom characters** on this computer.
3. Use **Export** on a custom character to share a single `.bosscat.json` file. On the receiving computer, select **Import skin pack** under **Custom**. Packs must contain PNG images and fit within **3 MB**.

Assign characters under **Settings → AIs → Recognized AIs**. BossCat remembers each AI’s character locally. With **One pet per AI** off, numbered slots can each remember a different character.

## Contribute a built-in portrait

The **13 built-in original characters (4 mascots + 9 original chibi girls)** use four styles each, for **52 Retina portraits (13 × 4)**. The Modeling Style and Character cards are separate. Each portrait keeps its original colors.

| Character ID | Original character / 原创角色 |
| --- | --- |
| `overtime-cat` | Overtime Cat / 加班猫 |
| `lobster` | Coding Lobster / 小龙虾 |
| `doubao` | Soy Milk / 豆奶 |
| `cyber-cat` | Cyber Cat / 赛博猫 |
| `whale` | Whale Maid / 鲸鱼娘 |
| `gpt-girl` | Silver Dragon / 银龙娘 |
| `claude-girl` | Scholar Girl / 学者娘 |
| `gemini-girl` | Starcat Girl / 星猫娘 |
| `grok-girl` | Gothic Girl / 哥特娘 |
| `glm-girl` | Ink Wolf / 墨狼娘 |
| `qwen-girl` | Cloud Hanfu / 青云娘 |
| `kimi-girl` | Moonlight Girl / 月光娘 |
| `ernie-girl` | Bamboo Ink / 竹墨娘 |

| Style | Asset directory under `public/models/` |
| --- | --- |
| Gacha Chibi · 原画立绘 | `gacha-chibi/` |
| Cel Sticker · 赛璐璐贴纸 | `live2d-cel/` |
| 3D Figurine · 3D 手办 | `figurine-3d/` |
| HD Pixel · 高精像素 | `hd-pixel/` |

1. Check character and style IDs in [agent.ts](../src/types/agent.ts). Supply a transparent, front-facing **576 × 544** PNG at `public/models/{gacha-chibi,live2d-cel,figurine-3d,hd-pixel}/<id>.png` for each style. Match the framing of a neighboring portrait and leave the desktop peripherals out of the image.
2. Map the character to a hand archetype in [characterHands.ts](../src/cat/characterHands.ts). Eight archetypes across four styles give **32 painted hand, paw, and claw sprites (8 × 4)** at `public/models/hands/<style>/<archetype>.png`. For example, Coding Lobster uses `lobster-claw.png` in every style.
3. Check the painted arm spans and shoulder alignment in [portraitMesh.ts](../src/cat/portraitMesh.ts). Preview both typing strokes and the raised hand in all four styles. Watch for sleeve gaps, facial distortion, or hands crossing the desk edge.

## Customize the desk and laptop emblem

[deskThemes.ts](../src/cat/deskThemes.ts) defines **Cyber Neon**, **Mac Silver & Black**, **Retro Cream HHKB**, and **Sakura Desk**, including keyboard, laptop, mouse, and mug materials. Edit `drawLaptopEmblem` there for a custom laptop mark. [skins.ts](../src/cat/skins.ts) provides the provider accents in `providerThemes` and a stable fallback through `getProviderTheme`.

To try your own tool, start the desktop app and send a **POST /event** with a distinct provider key. Use the port shown in **Settings → Prefs → Connect more AIs** if it differs from the default.

```sh
curl -X POST http://127.0.0.1:19283/event \
  -H 'Content-Type: application/json' \
  -d '{"id":"build-1","provider":"my-build","state":"coding"}'
```

Reuse the same ID and provider with `"state":"done"` to finish the session. A new key works with the fallback theme immediately. Send only metadata and keep prompts, credentials, and code out of events.

Before submitting artwork or code, run `npm test` and `npm run build`. Check the live desk, edge docking, and both report languages.
