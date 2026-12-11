import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SettingsPanel } from "./SettingsPanel";
import { DEFAULT_PROVIDER_CHARACTERS } from "../preferences";

describe("compact settings", () => {
  it.each(["zh-CN", "en"] as const)("keeps advanced controls collapsed in %s", (language) => {
    const noop = vi.fn();
    const markup = renderToStaticMarkup(<SettingsPanel language={language} scale={0.75} character="whale" skin="tuxedo" providerCharacters={DEFAULT_PROVIDER_CHARACTERS} sound={false} pinned windowBusy={false} reel={false} liveError="" onScale={noop} onCharacter={noop} onSkin={noop} onProviderCharacters={noop} onSound={noop} onPin={noop} onLanguage={noop} onReset={noop} onReel={noop} onClose={noop} onNotify={noop} />);
    expect(markup).toContain("75%");
    expect(markup).toContain('min="50" max="160"');
    expect(markup.match(/class="palette-dot"/g)).toHaveLength(4);
    expect(markup.match(/<details/g)).toHaveLength(3);
    expect(markup).not.toContain(" open");
    expect(markup).not.toContain("manual-controls");
    expect(markup).not.toContain("paw-power");
    expect(markup).toContain('role="switch" aria-checked="false"');
  });
});
