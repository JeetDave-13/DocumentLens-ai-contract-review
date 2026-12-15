import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { StatusText } from "./StatusText";

describe("StatusText", () => {
  it("exposes the reason on hover and keyboard focus without using status color", async () => {
    const user = userEvent.setup();
    render(<StatusText reason="No matching evidence was found.">Not found</StatusText>);

    const label = screen.getByText("Not found");
    const tooltipId = label.getAttribute("aria-describedby");
    const tooltip = screen.getByRole("tooltip");
    expect(tooltipId).toBe(tooltip.id);
    expect(tooltip).toHaveTextContent("No matching evidence was found.");
    expect(label).toHaveAttribute("tabindex", "0");

    await user.hover(label);
    expect(tooltip.className).toContain("group-hover:visible");

    await user.tab();
    expect(label).toHaveFocus();
    expect(tooltip.className).toContain("group-focus-within:visible");
    expect(label.className).not.toMatch(/text-(green|red|amber|yellow)-/);
    expect(label.className).not.toMatch(/bg-(green|red|amber|yellow)-/);
  });
});
