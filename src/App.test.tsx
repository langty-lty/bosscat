import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import App from "./App";

afterEach(() => vi.unstubAllGlobals());

describe("minimal automatic companion", () => {
  it("starts at rest with a single settings button and no demo console", () => {
    vi.stubGlobal("localStorage", { getItem: () => null });
    vi.stubGlobal("navigator", { language: "en" });
    const markup = renderToStaticMarkup(<App />);
    const toolbar = markup.match(/<nav.*?<\/nav>/)?.[0];
    expect(toolbar?.match(/<button/g)).toHaveLength(1);
    expect(toolbar).toContain('aria-label="Settings"');
    expect(toolbar).toContain('aria-pressed="false"');
    expect(toolbar).not.toContain('aria-label="Report"');
    expect(toolbar).not.toContain('aria-label="Pin"');
    expect(markup).toContain("Waiting for AI");
    expect(markup).toContain("Overtime Cat");
    expect(markup).not.toContain("demo-console");
    expect(markup).not.toContain("settings-panel");
    expect(markup).not.toContain("mode-badge");
    expect(markup).not.toContain("desktop-update-button");
    expect(markup).not.toContain("quick-menu");
    expect(markup.match(/<canvas/g)).toHaveLength(1);
  });
  it("keeps the settings gear enabled before any hover fade event arrives", () => {
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === "bosscat.hoverFade" ? "true" : null });
    vi.stubGlobal("navigator", { language: "en" });
    const markup = renderToStaticMarkup(<App />);
    expect(markup).toContain('class="desk-shell hover-fade-enabled"');
    expect(markup).not.toContain("is-hover-faded");
    expect(markup).not.toContain("quick-menu");
    expect(markup).toContain('class="mini-toolbar-trigger"');
  });
});
