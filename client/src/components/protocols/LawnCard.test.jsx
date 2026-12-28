// @vitest-environment jsdom
import React from "react";
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { keepVisitRates } from "../../lib/visit-rates";
import { VisitRatesContext } from "../admin/useVisitRate";
import LawnCard from "./LawnCard";

afterEach(() => { cleanup(); localStorage.clear(); });
const piece = (name, steps) => ({ name, photo: null, steps });
const GEAR = Object.fromEntries(["weed_backpack", "bg_sprayer", "flowzone_battery", "gloves", "safety_glasses", "sprinkler_gauges"].map((key) => [key, piece(key)]));
const use = (product, more) => ({ product, when: null, rate: null, held: false, how: [], stop: [], tell: [], ...more });
const WEEDS = { alone: false, how: ["In the morning"], blindside: { name: "Blindside Herbicide", rate: { low: 0.149, unit: "oz", gal: 2 } },
  mix: [{ name: "Celsius WG", rate: { low: 0.085, unit: "oz", gal: 2 } }, { name: "Certainty Turf Herbicide", rate: { low: 0.028, unit: "oz", gal: 2 } }, { name: "LESCO 90/10 Nonionic Surfactant", rate: { percent: 0.25 } }] };
const NUTRA = "LESCO Nutra-TECH T&O Micronutrient Package";
const JAN = { ways: ["Spray"], whole: [{ way: "Spray", name: NUTRA, rate: { low: 6, unit: "fl oz", gal: 2 }, stains: true }], weeds: WEEDS, seen: { "Large patch": "Back, on file" }, nextDay: "2027-02-09", pictures: {},
  gear: { ...GEAR, lawn_rig: piece("Udor pump", [{ title: "Start", lines: ["Open the choke"], ordered: true }]), lawn_gun_tip: piece("Tip") },
  spots: [{ see: "Large patch", look: "Brown patches", uses: [use("Velista", { held: true, when: "Next visit" })] },
    { see: "Red, sticky blades", note: "Mealybug", look: "Red, sticky blades", uses: [use("Zylam Insecticide", { rate: { low: 1.8, unit: "fl oz", gal: 2 }, stop: ["Soaked ground"] })] }] };
const planned = { name: NUTRA, planned: { amount: 30, unit: "fl oz" }, lawnDose: { waterGal: 10, sqft: 5000 } };
const show = (card = JAN, props = {}) => render(<LawnCard card={card} {...props} />);
const tab = (name) => fireEvent.click(screen.getByRole("tab", { name }));
const card = (title) => within(screen.getByRole("region", { name: title }));

it("lists what to bring, and the pump opens how to run it", () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: /Udor pump/ }));
  expect(screen.getByText("Open the choke")).toBeInTheDocument();
});

it("on a stop says this lawn's amount and what a full tank takes; in the library the program's rate", () => {
  show(JAN, { products: [planned], lawnSqft: 5000 });
  tab("Spray");
  expect(card("This lawn").getByText("30 fl oz")).toBeInTheDocument();
  expect(card("This lawn").getByText("10 gal")).toBeInTheDocument();
  expect(card("Full tank").getByText("2 gal + 74 fl oz")).toBeInTheDocument();
  expect(card("Keep off").getByText("It stains")).toBeInTheDocument();
  cleanup();
  show();
  tab("Spray");
  expect(card("Rate").getByText("6 fl oz per 1,000 sq ft")).toBeInTheDocument();
  expect(card("Full tank").getByText("2 gal + 74 fl oz")).toBeInTheDocument();
});

it("gives no amount for a product the plan holds today or has no amount for", () => {
  show(JAN, { products: [{ ...planned, lawnDose: { ...planned.lawnDose, skip: "Fixture reason" } }] });
  tab("Spray");
  expect(card("This lawn").getByText("Not today")).toBeInTheDocument();
  expect(screen.queryByText("30 fl oz")).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Full tank" })).not.toBeInTheDocument();
  cleanup();
  show(JAN, { products: [{ ...planned, planned: null }] });
  tab("Spray");
  expect(screen.queryByRole("region", { name: "Full tank" })).not.toBeInTheDocument();
});

it("spreads at the dial, and asks for a weigh test until it is tested", () => {
  const spread = { ...JAN, ways: ["Spread"], gear: { ...GEAR, push_spreader: piece("LESCO spreader") }, whole: [{ way: "Spread", name: "LESCO 24-0-11", rate: { low: 2.1, unit: "lb" }, dial: { setting: 8, basis: "math_estimate" } }] };
  show(spread);
  tab("Spread");
  expect(card("Rate").getByText("2.1 lb per 1,000 sq ft")).toBeInTheDocument();
  expect(card("Rate").getByText("8")).toBeInTheDocument();
  expect(card("Rate").getByText("Weigh test at first use")).toBeInTheDocument();
});

it("mixes weeds for 4 gallons, with Celsius in ounces for its cup", () => {
  show();
  tab("Spots");
  fireEvent.click(screen.getByRole("button", { name: /^Weeds/ }));
  const mix = card("FlowZone #1, 4 gal, 2,000 sq ft");
  for (const amount of ["0.17 oz", "1.6 g", "Celsius cup", "Certainty measure"]) expect(mix.getByText(amount)).toBeInTheDocument();
  expect(card("Celsius used up this year").getByText("8.4 g")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.getByRole("region", { name: "Check these first" })).toBeInTheDocument();
});

it("puts what is on file first, gives a spot its 1 gallon amount, and keeps a held amount off", () => {
  show(JAN, { products: [{ name: "Velista", lawnDose: { rate: { ratePer1000: 0.5, unit: "oz", galPer1000: 2 } } }] });
  tab("Spots");
  fireEvent.click(card("Check these first").getByRole("button", { name: /Large patch/ }));
  expect(card("Next visit").getByText("Velista")).toBeInTheDocument();
  expect(screen.queryByText(/\d g/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  fireEvent.click(card("Anything else?").getByRole("button", { name: /Red, sticky blades/ }));
  expect(card("1 gal, 500 sq ft").getByText("0.9 fl oz")).toBeInTheDocument();
  expect(card("Do not use").getByText("Soaked ground")).toBeInTheDocument();
});

it("rounds half of a top rate down", () => {
  show({ ...JAN, seen: {}, spots: [{ see: "Root rot", look: "Soaked areas", uses: [use("Artavia 2 SC (Azoxy)", { rate: { low: 0.77, unit: "fl oz", gal: 2 } })] }] });
  tab("Spots");
  fireEvent.click(screen.getByRole("button", { name: /Root rot/ }));
  expect(card("1 gal, 500 sq ft").getByText("0.38 fl oz")).toBeInTheDocument();
});

it("takes a spot's rate from the stop when the program's line has none", () => {
  const spots = [{ see: "Chinch bugs", look: "Damage at sunny edges", uses: [use("LESCO Crosscheck Plus")] }];
  show({ ...JAN, seen: {}, spots }, { products: [{ name: "LESCO Crosscheck Plus", lawnDose: { rate: { ratePer1000: 1, unit: "fl oz", galPer1000: 2 } } }] });
  tab("Check");
  expect(screen.getByRole("region", { name: "Chinch bug count" })).toBeInTheDocument();
  tab("Spots");
  fireEvent.click(screen.getByRole("button", { name: /Chinch bugs/ }));
  expect(card("1 gal, 500 sq ft").getByText(/0\.5 fl oz|3 tsp/)).toBeInTheDocument();
});

it("has no spray step in July, and Nothing goes to Finish with the day of the next visit", () => {
  show({ ...JAN, ways: [], whole: [] });
  expect(screen.getAllByRole("tab").map(({ textContent }) => textContent)).toEqual(["Bring", "Check", "Spots", "Finish"]);
  tab("Spots");
  fireEvent.click(screen.getByRole("button", { name: "Nothing" }));
  expect(card("Next visit").getByText("February 9")).toBeInTheDocument();
});

it("has both steps when the plan adds a bag to a hose month, each with its own products", () => {
  const bag = { name: "LESCO Elite 0-0-28", way: "Spread", rate: { low: 1.8, unit: "lb" }, dial: null };
  show({ ...JAN, ways: ["Spray", "Spread"], whole: [...JAN.whole, bag], gear: { ...JAN.gear, push_spreader: piece("LESCO spreader") } });
  tab("Spray");
  expect(screen.queryByText("LESCO Elite 0-0-28")).not.toBeInTheDocument();
  tab("Spread");
  expect(card("Rate").getByText("LESCO Elite 0-0-28")).toBeInTheDocument();
  expect(card("Rate").queryByText(/Nutra/)).not.toBeInTheDocument();
});

it("goes by the strength this visit mixed, at once, and by the stop's own rate before that", () => {
  const celsius = { id: "p1", name: "Celsius WG", lawnDose: { rate: { ratePer1000: 0.085, unit: "oz", galPer1000: 1 } } };
  const alone = { ...JAN, weeds: { ...WEEDS, alone: true, blindside: null, mix: [WEEDS.mix[0]] } };
  const feed = { ...planned, id: "p2", lawnDose: { ...planned.lawnDose, rate: { ratePer1000: 6, unit: "fl oz", galPer1000: 2 } } };
  render(<VisitRatesContext.Provider value="v1"><LawnCard card={alone} products={[celsius, feed]} /></VisitRatesContext.Provider>);
  tab("Spots");
  fireEvent.click(screen.getByRole("button", { name: /^Weeds/ }));
  expect(card("FlowZone #1, 4 gal, 4,000 sq ft").getByText("0.34 oz")).toBeInTheDocument();
  act(() => keepVisitRates("v1", { p1: { label: "High", amount: 0.113, unit: "oz", per: "1000", carrier: 1 }, p2: { amount: 3, unit: "fl oz", per: "1000", carrier: 1 } }, true));
  expect(card("FlowZone #1, 4 gal, 4,000 sq ft").getByText("0.452 oz")).toBeInTheDocument();
  tab("Spray");
  expect(card("This lawn").getByText("15 fl oz")).toBeInTheDocument();
  expect(card("This lawn").getByText("5 gal")).toBeInTheDocument();
});
