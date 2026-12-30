// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import fixture from "./real-margins.fixture.json";

const adminFetch = vi.fn();
vi.mock("../../lib/adminFetch", () => ({ adminFetch: (...args) => adminFetch(...args) }));
vi.mock("../../components/ProductPhoto", () => ({ BesideProductPhoto: ({ children }) => <span>{children}</span>, ProductPhotoById: () => null }));

import RealMargins from "./RealMargins";
import { monthProduct, plannedProduct, shortProduct } from "./margin-heads";

const answer = (body, ok = true) => Promise.resolve({ ok, status: ok ? 200 : 500, json: () => Promise.resolve(body) });
const show = (lastPriceRequest = { current: Promise.resolve() }) => render(<MemoryRouter><RealMargins lastPriceRequest={lastPriceRequest} /></MemoryRouter>);

afterEach(cleanup);
beforeEach(() => { adminFetch.mockReset(); adminFetch.mockImplementation(() => answer(fixture)); });

it("shows what each service should keep beside what it made, red under the target", async () => {
  show();
  const list = within(await screen.findByRole("group", { name: "Margin before office" }));
  expect(list.getByRole("button", { name: /^Quarterly pest/ })).toHaveTextContent("Quarterly pest$110, 30 min78%63%");
  expect(list.getByRole("button", { name: /^12-visit lawn/ })).toHaveTextContent("12-visit lawn$90, 36 min49%25%");
  expect(list.getByText("25%")).toHaveClass("text-alert-fg");
  expect(list.getByText("49%")).not.toHaveClass("text-alert-fg");
  expect(list.getByRole("button", { name: /^Monthly mosquito/ })).toHaveTextContent("75%Few visits");
  expect(list.getByRole("button", { name: /^Flea/ })).toHaveTextContent("81%No visits");
});

it("names the missing fact of a service with no figure, which does not open", async () => {
  show();
  expect(await screen.findByText("No price for Wasp-Freeze")).toHaveClass("text-alert-fg");
  expect(screen.queryByRole("button", { name: /Bee and wasp/ })).not.toBeInTheDocument();
});

it("opens a service to both costs, its free visits and what its records miss", async () => {
  show();
  const pest = await screen.findByRole("button", { name: /^Quarterly pest/ });
  fireEvent.click(pest);
  expect(pest.parentElement).toHaveTextContent("Price$110.00$100.005 of 40 visits billed $0Time on site30 min28 min2 of 40 without timeLabor cost$17.50$16.33Drive time10 min24 minDrive cost$5.83$14.00Products$1.00$7.006 of 40 without productsKept$85.67$62.67Visits40Sample spray1.25 fl oz$1.00");
  expect(screen.getByText("5 of 40 visits billed $0")).toHaveClass("text-alert-fg");
  expect(screen.getByText("6 of 40 without products")).not.toHaveClass("text-alert-fg");
});

it("makes no average of a few visits", async () => {
  show();
  const mosquito = await screen.findByRole("button", { name: /^Monthly mosquito/ });
  fireEvent.click(mosquito);
  expect(mosquito.parentElement).toHaveTextContent("Price$108.001 of 3 visits billed $0Time on site30 minLabor cost");
  expect(mosquito.parentElement).toHaveTextContent("Visits3");
});

it("opens a lawn plan to its months, the lowest in the headline", async () => {
  show();
  const lawn = await screen.findByRole("button", { name: /^12-visit lawn/ });
  fireEvent.click(lawn);
  expect(screen.getByText("October should keep the least, 37%")).toBeInTheDocument();
  expect(lawn.parentElement).toHaveTextContent("JanuarySample-TECH, Sample Spot$10.00, 39 min");
  expect(screen.getAllByText("37%").at(-1)).toHaveClass("text-alert-fg");
});

it("opens the free visits to their costs", async () => {
  show();
  const free = await screen.findByRole("button", { name: /^Free return visits/ });
  expect(free).toHaveTextContent("Free return visits12 visits5 of 12 without products$130$240");
  fireEvent.click(free);
  expect(screen.getByText("4 hours on the job")).toBeInTheDocument();
  expect(free.parentElement).toHaveTextContent("Driving10 minutes a trip planned$70$70");
  expect(screen.getByRole("link", { name: "Price match" })).toHaveAttribute("href", "/admin/inventory?tab=price-match");
});

it("reads twelve months, and three when asked", async () => {
  show();
  await screen.findByRole("group", { name: "Margin before office" });
  expect(adminFetch).toHaveBeenLastCalledWith("/admin/job-costs/margins?months=12");
  fireEvent.change(screen.getByLabelText("Time"), { target: { value: "3" } });
  await waitFor(() => expect(adminFetch).toHaveBeenLastCalledWith("/admin/job-costs/margins?months=3"));
});

it("names the largest gap under plan and takes the office bills off one month", async () => {
  show();
  expect(await screen.findByText("12-visit lawn keeps 25% and should keep 49%")).toBeInTheDocument();
  expect(screen.getByText("November kept $1,600 after office bills")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("says when the services do not add up to the job costs", async () => {
  adminFetch.mockImplementation(() => answer({ ...fixture, reconciled: false }));
  show();
  expect(await screen.findByText("These services do not add up to the job costs.")).toBeInTheDocument();
});

it("says a failed read and reads again on Retry", async () => {
  adminFetch.mockImplementationOnce(() => answer({ error: "no" }, false));
  show();
  expect(await screen.findByText("The margins did not load.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByRole("group", { name: "Margin before office" })).toBeInTheDocument();
  expect(screen.queryByText("The margins did not load.")).not.toBeInTheDocument();
});

it("waits for a price that is still being saved", async () => {
  let saved;
  show({ current: new Promise((resolve) => { saved = resolve; }) });
  await Promise.resolve();
  expect(adminFetch).not.toHaveBeenCalled();
  saved();
  expect(await screen.findByRole("group", { name: "Margin before office" })).toBeInTheDocument();
});

it("says how many finished visits it leaves out, and nothing when there are none", async () => {
  adminFetch.mockImplementation(() => answer({ ...fixture, leftOut: 2 }));
  const { unmount } = show();
  expect(await screen.findByText("2 finished visits without costs are not counted here.")).toBeInTheDocument();
  unmount();
  adminFetch.mockImplementation(() => answer({ ...fixture, leftOut: 0 }));
  show();
  await screen.findByRole("button", { name: /^12-visit lawn/ });
  expect(screen.queryByText(/not counted here/)).toBeNull();
});

it("shortens a product to its grade", () => {
  expect(shortProduct("LESCO 10-0-22 50% PolyPlus Turfgrass Granular Fertilizer")).toBe("LESCO 10\u20110\u201122");
  expect(shortProduct("Yard sign stake 16in plastic (Sample)")).toBe("Yard sign stake 16in plastic");
});

it("shortens a planned product to what staff call it", () => {
  expect(plannedProduct("LESCO Stonewall 0.37% 18-0-10")).toBe("Stonewall 18\u20110\u201110");
  expect(["LESCO Nutra-TECH T&O Micronutrient Package", "Celsius WG", "Arena 50 WDG", "LESCO 24-0-11"].map(monthProduct)).toEqual(["Nutra-TECH", "Celsius", "Arena", "24\u20110\u201111"]);
});
