import { describe, expect, it, vi } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { applyPreset, BOOKING_FLOW_DEFAULTS } from "@/lib/bookingFlow";
// The workspace zone is read through useOrgTimeZone; held in a ref so a case can switch it.
const zoneRef = vi.hoisted(() => ({ value: "Europe/Berlin" }));
vi.mock("@/hooks/useTimeZones", () => ({ useOrgTimeZone: () => zoneRef.value }));

import { FlowTimeline } from "./FlowTimeline";

const TIMES = { windowHours: 48, offerDigestHour: 19, confirmationDigestHour: 20 };
const noop = () => {};

describe("FlowTimeline", () => {
  it("can hide org-specific custom reference fields at platform scope", () => {
    renderWithProviders(
      <FlowTimeline flow={BOOKING_FLOW_DEFAULTS} times={TIMES} onFlowChange={noop} onTimesChange={noop} customFields={[]} referencePreview="x" allowCustomReference={false} />,
    );
    fireEvent.click(screen.getByRole("combobox", { name: "Reference field" }));
    expect(screen.queryByRole("option", { name: /custom field/i })).not.toBeInTheDocument();
  });
  it("renders all seven steps in classic mode with no skipped chips", () => {
    renderWithProviders(
      <FlowTimeline flow={BOOKING_FLOW_DEFAULTS} times={TIMES} onFlowChange={noop} onTimesChange={noop} customFields={[]} referencePreview="Offer: X · Apr 30" />,
    );
    expect(screen.getByText("Send the first ask")).toBeInTheDocument();
    expect(screen.getByText("Understudy promotion")).toBeInTheDocument();
    expect(screen.queryAllByText("Skipped")).toHaveLength(0);
  });

  it("direct mode dims offer steps, shows Skipped and Locked on chips", () => {
    renderWithProviders(
      <FlowTimeline flow={applyPreset(BOOKING_FLOW_DEFAULTS, "direct")} times={TIMES} onFlowChange={noop} onTimesChange={noop} customFields={[]} referencePreview="x" />,
    );
    expect(screen.getAllByText("Skipped").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Locked on")).toBeInTheDocument();
  });

  it("toggling artist acceptance calls onFlowChange", () => {
    const onFlowChange = vi.fn();
    renderWithProviders(
      <FlowTimeline flow={BOOKING_FLOW_DEFAULTS} times={TIMES} onFlowChange={onFlowChange} onTimesChange={noop} customFields={[]} referencePreview="x" />,
    );
    fireEvent.click(screen.getByRole("switch", { name: /artist acceptance/i }));
    expect(onFlowChange).toHaveBeenCalledWith({ artist_acceptance: false });
  });

  it("renders no em- or en-dashes anywhere", () => {
    const { container } = renderWithProviders(
      <FlowTimeline flow={BOOKING_FLOW_DEFAULTS} times={TIMES} onFlowChange={noop} onTimesChange={noop} customFields={[]} referencePreview="x" />,
    );
    expect(container.textContent).not.toMatch(/[—–]/);
  });

  it("direct mode disables the nested custom-field select and shows producer confirmation locked on", () => {
    renderWithProviders(
      <FlowTimeline
        flow={{ ...applyPreset(BOOKING_FLOW_DEFAULTS, "direct"), reference_field: { source: "custom", custom_field_id: "cf-1" } }}
        times={TIMES}
        onFlowChange={noop}
        onTimesChange={noop}
        customFields={[{ id: "cf-1", label: "Berechnung" }]}
        referencePreview="x"
      />,
    );
    const referenceSelects = screen.getAllByRole("combobox");
    expect(referenceSelects).toHaveLength(2);
    referenceSelects.forEach((select) => expect(select).toBeDisabled());

    const producerConfirmationSwitch = screen.getByRole("switch", { name: /the last word/i });
    expect(producerConfirmationSwitch).toHaveAttribute("aria-checked", "true");
  });

  it("producer confirmation switch shows checked when locked on even with a non-normalized flow", () => {
    renderWithProviders(
      <FlowTimeline
        flow={{
          ...applyPreset(BOOKING_FLOW_DEFAULTS, "direct"),
          artist_acceptance: false,
          producer_confirmation: false,
        }}
        times={TIMES}
        onFlowChange={noop}
        onTimesChange={noop}
        customFields={[]}
        referencePreview="x"
      />,
    );
    const producerConfirmationSwitch = screen.getByRole("switch", { name: /the last word/i });
    expect(producerConfirmationSwitch).toHaveAttribute("aria-checked", "true");
  });

  it("names the workspace zone on the daily send hours", () => {
    zoneRef.value = "Europe/London";
    try {
      renderWithProviders(
        <FlowTimeline flow={BOOKING_FLOW_DEFAULTS} times={TIMES} onFlowChange={noop} onTimesChange={noop} customFields={[]} referencePreview="x" />,
      );
      expect(screen.getByRole("button", { name: "Daily send · 19:00 London time" })).toBeInTheDocument();
      // Both hour inputs read "Daily send hour [19]:00, London time (the workspace time zone)".
      expect(screen.getAllByText(/:00, London time \(the workspace time zone\)/)).toHaveLength(2);
      expect(screen.queryByText(/Berlin/)).not.toBeInTheDocument();
    } finally {
      zoneRef.value = "Europe/Berlin";
    }
  });
});
