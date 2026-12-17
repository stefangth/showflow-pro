import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { BOOKING_FLOW_TEMPLATE_DEFAULTS, type BookingFlowTemplates } from "@/lib/bookingFlow";
// The workspace zone is read through useOrgTimeZone; held in a ref so a case can switch it.
const zoneRef = vi.hoisted(() => ({ value: "Europe/Berlin" }));
vi.mock("@/hooks/useTimeZones", () => ({ useOrgTimeZone: () => zoneRef.value }));

import { FlowPresets } from "./FlowPresets";

describe("FlowPresets", () => {
  it("shows the Custom chip inline on the selected template and has no Custom tile", () => {
    render(<FlowPresets active="fasttrack" customized onSelect={vi.fn()} />);
    const fastTrack = screen.getByRole("button", { name: /autopilot/i });
    expect(fastTrack).toHaveTextContent("Custom");
    expect(screen.queryByText("Your own combination of the steps below.")).not.toBeInTheDocument();
  });

  it("greys out every template when editing is not allowed", () => {
    render(<FlowPresets active="off" disabled onSelect={vi.fn()} />);
    for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled();
  });

  it("describes the current platform template values instead of a seeded preset", () => {
    const templates: BookingFlowTemplates = {
      ...BOOKING_FLOW_TEMPLATE_DEFAULTS,
      fasttrack: {
        flow: {
          ...BOOKING_FLOW_TEMPLATE_DEFAULTS.fasttrack.flow,
          auto_open_tier1: false,
          offer_delivery: "digest",
          producer_confirmation: true,
        },
        times: {
          ...BOOKING_FLOW_TEMPLATE_DEFAULTS.fasttrack.times,
          windowHours: 72,
          offerDigestHour: 7,
        },
      },
    };
    render(<FlowPresets active="fasttrack" templates={templates} onSelect={vi.fn()} />);

    const fastTrack = screen.getByRole("button", { name: /autopilot/i });
    expect(fastTrack).toHaveTextContent("You send each ask yourself");
    expect(fastTrack).toHaveTextContent("daily send at 07:00 Berlin time");
    expect(fastTrack).toHaveTextContent("answer by 72 h");
    expect(fastTrack).toHaveTextContent("you get the last word");
    expect(fastTrack).not.toHaveTextContent("immediate offers");
  });

  it("names the workspace zone's city in the daily send", () => {
    zoneRef.value = "America/New_York";
    try {
      render(<FlowPresets active="classic" onSelect={vi.fn()} />);
      expect(screen.getByRole("button", { name: /classic/i })).toHaveTextContent(/daily send at \d{2}:00 New York time/);
    } finally {
      zoneRef.value = "Europe/Berlin";
    }
  });
});
