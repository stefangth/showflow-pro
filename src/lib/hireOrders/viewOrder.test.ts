import { afterEach, describe, expect, it, vi } from "vitest";
import { openViewedOrder, viewedOrderSrc, viewOrderRequest } from "./viewOrder";

describe("viewOrderRequest", () => {
  it("asks for the on-the-fly preview inside a sample workspace", () => {
    expect(viewOrderRequest(true, "org-1", "o-1")).toEqual({ action: "preview", org_id: "org-1", order_id: "o-1" });
  });

  it("asks for the stored PDF's signed URL in a real workspace", () => {
    expect(viewOrderRequest(false, "org-1", "o-1")).toEqual({ action: "download-url", org_id: "org-1", order_id: "o-1" });
  });
});

describe("openViewedOrder", () => {
  afterEach(() => vi.restoreAllMocks());

  it("opens a signed URL in a new tab", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    openViewedOrder({ url: "https://files.example/x.pdf" });
    expect(open).toHaveBeenCalledWith("https://files.example/x.pdf", "_blank", "noopener,noreferrer");
  });

  it("opens preview bytes as a PDF blob", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    URL.createObjectURL = vi.fn(() => "blob:pdf");
    URL.revokeObjectURL = vi.fn();
    openViewedOrder({ pdf_base64: "JVBERg==" });
    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(open).toHaveBeenCalledWith("blob:pdf", "_blank", "noopener,noreferrer");
  });

  it("does nothing for an empty response", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    openViewedOrder(null);
    expect(open).not.toHaveBeenCalled();
  });
});

describe("viewedOrderSrc", () => {
  it("prefers the signed URL, falls back to a data URI, else null", () => {
    expect(viewedOrderSrc({ url: "u" })).toBe("u");
    expect(viewedOrderSrc({ pdf_base64: "JVBERg==" })).toBe("data:application/pdf;base64,JVBERg==");
    expect(viewedOrderSrc({})).toBeNull();
  });
});
