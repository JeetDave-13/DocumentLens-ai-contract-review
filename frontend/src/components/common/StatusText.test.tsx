import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { ClauseStatusText, StatusText } from "./StatusText";

afterEach(cleanup);

describe("StatusText", () => {
  it("exposes the reason on hover and keyboard focus without using status color", async () => {
    const user = userEvent.setup();
    render(<StatusText reason="No matching evidence was found.">Not found</StatusText>);

    const label = screen.getByText("Not found");
    const tooltipId = label.getAttribute("aria-describedby");
    const tooltip = screen.getByRole("tooltip", { hidden: true });
    expect(tooltipId).toBe(tooltip.id);
    expect(tooltip).toHaveTextContent("No matching evidence was found.");
    expect(tooltip.parentElement).toBe(document.body);
    expect(tooltip.className).toContain("fixed");
    expect(label).toHaveAttribute("tabindex", "0");

    await user.hover(label);
    expect(tooltip.className).toContain("visible opacity-100");

    await user.tab();
    expect(label).toHaveFocus();
    expect(tooltip.className).toContain("visible opacity-100");
    expect(label.className).not.toMatch(/text-(green|red|amber|yellow)-/);
    expect(label.className).not.toMatch(/bg-(green|red|amber|yellow)-/);
  });

  it("uses compact, distinct text colors for found and missing clauses", () => {
    const { getByText } = render(
      <>
        <ClauseStatusText status="found" reason="Clause evidence was extracted." />
        <ClauseStatusText status="not_found" reason="No matching evidence was found." />
      </>
    );

    const found = getByText("Found");
    const notFound = getByText("Not found");
    expect(found).toHaveClass("text-xs", "text-[#166534]");
    expect(notFound).toHaveClass("text-xs", "text-[#B91C1C]");
  });
});
