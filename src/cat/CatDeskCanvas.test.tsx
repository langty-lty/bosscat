import { afterEach, describe, expect, it, vi } from "vitest";
import type { PointerEvent } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { CatDeskCanvas } from "./CatDeskCanvas";
import { createCat } from "../demo/scenarios";

vi.mock("react", () => ({ useEffect: vi.fn(), useRef: () => ({ current: null }) }));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: vi.fn() }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: vi.fn() }));
afterEach(() => vi.resetAllMocks());

describe("direct cat dragging", () => {
  it.each([[true, 0, false, true], [false, 0, false, false], [true, 2, false, false], [true, 0, true, false]])("guards desktop=%s button=%s interactive=%s", (desktop, button, interactive, expected) => {
    const startDragging = vi.fn().mockResolvedValue(undefined);
    vi.mocked(isTauri).mockReturnValue(desktop);
    vi.mocked(getCurrentWindow).mockReturnValue({ startDragging } as unknown as ReturnType<typeof getCurrentWindow>);
    const cat = createCat("drag");
    const wrapper = CatDeskCanvas({ ...cat, language: "zh-CN", onFocusSession: vi.fn() });
    wrapper.props.onPointerDown({ button, target: { closest: () => interactive ? {} : null } } as unknown as PointerEvent<HTMLDivElement>);
    expect(startDragging).toHaveBeenCalledTimes(expected ? 1 : 0);
  });
});
