// @vitest-environment jsdom
import React, { useState } from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import ServiceFields from "./ServiceFields";

afterEach(cleanup);

function Form({ saved }) {
  const [form, setForm] = useState(saved);
  return <ServiceFields form={form} saved={saved} set={(key, value) => setForm((f) => ({ ...f, [key]: value }))} closeoutSource="Set by hand" blankColor="" />;
}

it("leaves out a price range on a fixed price, and shows the license box with its switch", () => {
  render(<Form saved={{ billing_type: "one_time", pricing_type: "fixed" }} />);
  expect(screen.queryByLabelText("Price Range Min")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Visits/Year")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("License Category")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("switch", { name: "Requires License" }));
  expect(screen.getByLabelText("License Category")).toBeInTheDocument();
});

it("always shows a box with a saved value, also while it is being cleared", () => {
  render(<Form saved={{ billing_type: "one_time", pricing_type: "fixed", price_range_min: 80 }} />);
  fireEvent.change(screen.getByLabelText("Price Range Min"), { target: { value: "" } });
  expect(screen.getByLabelText("Price Range Min")).toBeInTheDocument();
});

it("saves an emptied photo count as 0", () => {
  render(<Form saved={{ required_photo_count: 2 }} />);
  fireEvent.change(screen.getByLabelText("Required Photos"), { target: { value: "" } });
  expect(screen.getByLabelText("Required Photos")).toHaveValue(0);
});
