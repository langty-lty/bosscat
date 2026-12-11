import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BossReportModal } from "./BossReportModal";
import { CHARACTER_IDS } from "../types/agent";
import { translations } from "../i18n";

describe("report character picker", () => {
  it.each(["zh-CN", "en"] as const)("groups all 14 characters in %s", (language) => {
    const markup = renderToStaticMarkup(<BossReportModal language={language} skin="sakura" character="qwen-girl" demo onSkin={vi.fn()} onClose={vi.fn()} onNotify={vi.fn()} />);
    const picker = markup.match(/<select[\s\S]*?<\/select>/)![0];
    expect(picker.match(/<optgroup/g)).toHaveLength(2);
    expect(picker.match(/<option/g)).toHaveLength(14);
    for (const id of CHARACTER_IDS) expect(picker).toContain(translations[language].characters[id]);
    expect(picker).toContain('value="qwen-girl" selected=""');
  });
});
