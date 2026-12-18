import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Money, ProgressBar, StatusPill, ColorSwatchPicker } from "@/components/shared/atoms";
import { ThemeSegmented } from "@/components/shared/theme-controls";
import { ProductWalkthrough } from "@/features/landing/product-walkthrough";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe("shared UI primitives", () => {
  it("formats money in integer minor units with Indian grouping by default", () => {
    render(<Money amountMinor={12_000_000} currency="BDT" />);
    expect(screen.getByText("৳1,20,000")).toBeInTheDocument();
  });

  it("renders signed values for flows without hiding the sign", () => {
    render(<Money amountMinor={-45_000} currency="BDT" signDisplay="exceptZero" />);
    const node = screen.getByText(/450/);
    expect(node.textContent?.replace(/\s/g, "")).toMatch(/^[-−]৳450$/);
  });

  it("clamps progress values and exposes them to assistive tech", () => {
    const { rerender } = render(<ProgressBar value={150} label="Budget usage" />);
    const bar = screen.getByRole("progressbar", { name: "Budget usage" });
    expect(bar).toHaveAttribute("aria-valuenow", "100");
    rerender(<ProgressBar value={-20} label="Budget usage" />);
    expect(screen.getByRole("progressbar", { name: "Budget usage" })).toHaveAttribute("aria-valuenow", "0");
    rerender(<ProgressBar value={Number.NaN} label="Budget usage" />);
    expect(screen.getByRole("progressbar", { name: "Budget usage" })).toHaveAttribute("aria-valuenow", "0");
  });

  it("renders status pills with text content as well as tone styling", () => {
    render(<StatusPill tone="warning">Near limit</StatusPill>);
    const pill = screen.getByText("Near limit");
    expect(pill).toBeVisible();
    expect(pill.className).toContain("bg-warning/15");
  });

  it("reports colour selections from the swatch picker", () => {
    const onChange = vi.fn();
    render(<ColorSwatchPicker value="#111111" onChange={onChange} colors={["#111111", "#2F6F5E"]} />);
    expect(screen.getByRole("button", { name: "Colour #111111" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Colour #2F6F5E" }));
    expect(onChange).toHaveBeenCalledWith("#2F6F5E");
  });
});

describe("theme controls", () => {
  it("offers accessible light, dark, and system options", () => {
    const onChange = vi.fn();
    render(<ThemeSegmented value="system" onChange={onChange} />);
    expect(screen.getByRole("radiogroup", { name: "Theme" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "System" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(onChange).toHaveBeenCalledWith("dark");
  });
});

describe("product walkthrough", () => {
  it("switches panels when tabs are selected", () => {
    render(<ProductWalkthrough />);
    expect(screen.getByRole("heading", { name: /Record a purchase/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Organize/ }));
    expect(screen.getByRole("tab", { name: /Organize/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent(/seven-step wizard/i);

    fireEvent.click(screen.getByRole("tab", { name: /Understand/ }));
    expect(screen.getByRole("tabpanel")).toHaveTextContent(/deterministic functions/i);
    expect(screen.getByRole("tabpanel")).toHaveTextContent(/How this was calculated/i);
  });
});
