// @vitest-environment jsdom
import React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import StepCard from "./StepCard";

afterEach(cleanup);
const gear = Object.fromEntries(["flashlight", "headlamp", "screwdriver", "ladder", "gloves", "safety_glasses"].map((name) => [name, { name, photo: null }]));
const show = (tab, coverage = null) => {
  render(<StepCard of={{ termiteBond: { parts: ["Bring", "Check", "Inspect", "Finish"], gear, coverage } }} />);
  fireEvent.click(screen.getByRole("tab", { name: tab }));
};
const part = (title) => within(screen.getByRole("region", { name: title }));

it("shows the home's bond and the day it ends", () => {
  show("Check", { kind: "bond", years: 5, ends: "2030-06-01" });
  expect(part("This home").getByText("5 years")).toBeInTheDocument();
  expect(part("This home").getByText("June 1, 2030")).toBeInTheDocument();
});

it("says nothing about a bond when none is on record", () => {
  show("Check");
  expect(screen.queryByRole("region", { name: "This home" })).toBeNull();
});

it("treats subterranean termites again for free, and sends drywood to an estimate", () => {
  show("Inspect");
  expect(part("Termites found").getByText("Covered. Treat again, no charge")).toBeInTheDocument();
  expect(part("Termites found").getByText("Not covered. Estimate for a treatment")).toBeInTheDocument();
});

it("never promises repairs", () => {
  show("Finish");
  expect(part("Do not promise").getByText("Repairs")).toBeInTheDocument();
});
