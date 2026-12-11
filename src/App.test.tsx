import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import App from "./App";

afterEach(() => vi.unstubAllGlobals());

describe("minimal automatic companion", () => {
  it("starts at rest with a collapsed toolbar trigger and no demo console", () => {
    vi.stubGlobal("localStorage", { getItem: () => null });
    vi.stubGlobal("navigator", { language: "en" });
    const markup = renderToStaticMarkup(<App />);
    const toolbar = markup.match(/<nav.*?<\/nav>/)?.[0];
    expect(toolbar?.match(/<button/g)).toHaveLength(1);
    expect(toolbar).toContain('aria-label="BossCat controls"');
    expect(toolbar).toContain('aria-expanded="false"');
    expect(toolbar).not.toContain('aria-label="Settings"');
    expect(toolbar).not.toContain('aria-label="Report"');
    expect(toolbar).not.toContain('aria-label="Pin"');
    expect(markup).toContain("Waiting for AI");
    expect(markup).toContain("Overtime Cat");
    expect(markup).not.toContain("demo-console");
    expect(markup).not.toContain("settings-panel");
    expect(markup).not.toContain("mode-badge");
    expect(markup.match(/<canvas/g)).toHaveLength(1);
  });
});
