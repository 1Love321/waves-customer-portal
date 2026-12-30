// admin-ui-standard: v1
// A termite trenching visit, step by step: Bring, Check, Mix, Treat and Finish. The same card is on the visit and in the SOP library. The
// product, the pictures and the feet sold come from server/services/trenching-card.js, the mix from the pre-treat card's outside wall.
import React, { useState } from "react";
import { HelpCircle } from "lucide-react";
import { useEquipmentSteps } from "../schedule/EquipmentSection";
import { ActionFeedback, Button, Field, Select, Tab, TabList, Tabs } from "../ui";
import { Icon, Item, MixOrder, MixRows, SizeBoxes, SprayRows, nozzleOf, number, pretreatMix } from "./PretreatCard";
import SheetRows, { OpenRow, RowCard } from "./SheetRows";

const STEPS = ["Bring", "Check", "Mix", "Treat", "Finish"];
const SIZES = { soil: "Soil ft", concrete: "Concrete ft", depth: "Depth ft" };
const AMOUNT = "4 gal per 10 ft, per ft deep";

/** Soil and concrete take the same gallons a foot, so one mix does both. */
export const trenchingMix = (product, { soil, concrete, depth }) =>
  pretreatMix(product, "Outside", { feet: String((Number(soil) || 0) + (Number(concrete) || 0)), depth });

// With no feet yet, both parts show. A house that is all soil never shows the drilling, and the reverse.
const partsOf = ({ soil, concrete }) => ({ soil: Number(soil) > 0 || !(Number(concrete) > 0), concrete: Number(concrete) > 0 || !(Number(soil) > 0) });

const NotPicked = ({ name }) => <OpenRow picture={<Icon of={HelpCircle} />} name={name} note="Not picked yet" />;

function Bring({ product, mix, parts, pictures, steps, layer }) {
  const [opens, page] = useEquipmentSteps(steps, layer);
  return <>
    <SprayRows {...{ product, mix, pictures, opens }} />
    <RowCard title="Safety">
      <Item url={pictures.gloves} name="Nitrile gloves" note="14 mil or thicker" />
      <Item url={pictures.glasses} name="Safety glasses" />
    </RowCard>
    <RowCard title="Dig">
      {parts.soil && <Item url={pictures.spade} name="Trenching spade" />}
      <Item url={pictures.tape} name="Tape measure" />
      <NotPicked name="Soil rod" />
      {parts.concrete && <NotPicked name="Hammer drill and masonry bit" />}
      {parts.concrete && <NotPicked name="Concrete patch" />}
    </RowCard>
    <RowCard title="Site">
      <Item url={product.labelPicture || product.picture} href={product.labelUrl || undefined} name={`${product.name} label`} />
      <Item url={pictures.sticker} name="Treatment sticker" />
    </RowCard>
    {page}
  </>;
}

const Check = ({ parts }) => <>
  <SheetRows title="Job" lines={["Subterranean termites, not drywood", "Customer notice signed", "Treated before? Only if termites are back or the soil was dug up", "Plants and stored things are off the wall"]} />
  <SheetRows title="Find first" lines={["Water, sewer and gas pipes, wires, air ducts and drains", "Cracks and holes in the wall, inside and out", "Top of the footing: measure the depth from the ground", parts.concrete && "No room or basement under the concrete"]} />
  <RowCard title="Before you dig"><OpenRow name="Call 811" note="Optional" /></RowCard>
  <SheetRows title="People" lines={["People and pets away from the work", "If they see a leak inside, everyone goes out", "14 mil gloves, glasses, long sleeves, long pants"]} />
  <RowCard title="Do not treat">
    <OpenRow name="Raining" />
    <OpenRow name="Soaked soil or standing water" />
    <OpenRow name="Near a well" value="Within 5 ft" />
    {parts.concrete && <OpenRow name="Drill near a French drain" value="Within 2 ft" />}
    <OpenRow name="Where it can run into a drain or water" />
    <OpenRow name="Fruit or nut trees" />
    <OpenRow name="Plants people eat" value="Within 1 ft of the leaves" />
    <OpenRow name="Walls filled with foam board" />
  </RowCard>
</>;

const Mix = ({ product, mix, pictures, sizes, onSize }) => <>
  <SizeBoxes boxes={SIZES} sizes={sizes} onSize={onSize} />
  <MixRows {...{ product, mix, pictures }} />
  <RowCard title="Add to the total">
    <OpenRow name="Block walls, inside the blocks" value="2 gal per 10 ft" />
    <OpenRow name="Bath trap" value="1 to 4 gal per sq ft" />
  </RowCard>
  <MixOrder mix={mix} />
</>;

const Treat = ({ mix, parts, pictures }) => <>
  <RowCard title="Settings">
    <Item url={nozzleOf(mix, pictures)} name="At the nozzle" value="25 PSI or less" />
    <OpenRow name="Amount" value={AMOUNT} />
  </RowCard>
  {parts.soil && <SheetRows title="Soil" ordered lines={["Photo before", "Dig against the wall, 6 in wide and at least 6 in deep", "Footing top is deeper? Rod holes in the trench, 12 in apart or less, down to it", "Pour the mix in the trench", "Mix it into the soil as you put it back"]} />}
  {parts.concrete && <SheetRows title="Concrete" ordered lines={["Photo before", "Mark holes along the wall, 12 in apart or less", "Drill through the concrete", "Rod the mix into the soil below", "Plug and patch every hole"]} />}
  <SheetRows title="Limits" lines={["Never below the footing", "Footing deeper than 4 ft? Treat 4 ft", "No gaps", "Soil will not take it all? Call the office"]} />
  <SheetRows title="5 to 10 ft from a well, or beside a water pipe" ordered lines={["Dig the soil out onto plastic", "Mix it there, 1 gal per cubic ft", "Put it back once it soaks in"]} />
</>;

function Finish({ product, mix, sizes, parts }) {
  return <>
    <SheetRows title="Leaks" lines={["Look inside and out", "Clean up any leak before you leave"]} />
    <SheetRows title="Photos" lines={["Before", parts.soil && "Open trench", parts.concrete && "Drill holes, then patched", "After"]} />
    <RowCard title="Log">
      <OpenRow name="Product" value={product.name} />
      <OpenRow name="EPA number" value={product.epa} />
      <OpenRow name="Strength" value="0.06%" />
      {Object.entries(SIZES).map(([key, label]) => Number(sizes[key]) > 0 && <OpenRow key={key} name={label} value={sizes[key]} />)}
      {mix.gallons > 0 && <OpenRow name="Gallons mixed" value={number(mix.gallons)} />}
      <OpenRow name="Spots you could not reach" />
    </RowCard>
    <SheetRows title="Site" lines={["Put up the treatment sticker"]} />
    <SheetRows title="Tell the customer" lines={["Stay off until it dries", "Do not dig in the treated strip"]} />
  </>;
}

const BODY = { Bring, Check, Mix, Treat, Finish };
const sold = (value) => (value ? String(value) : "");

function Steps({ card, layer }) {
  const [step, setStep] = useState("Bring");
  const [name, setName] = useState(card.products[0].name);
  const [sizes, setSizes] = useState({ soil: sold(card.soilFeet), concrete: sold(card.concreteFeet), depth: sold(card.depthFt) });
  const product = card.products.find((p) => p.name === name) || card.products[0];
  const Body = BODY[step];
  const next = STEPS[STEPS.indexOf(step) + 1];
  return <>
    {card.products.length > 1 && <Field label="Product"><Select density="touch" value={product.name} onChange={(event) => setName(event.target.value)}>
      {card.products.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
    </Select></Field>}
    <Tabs value={step} onValueChange={setStep}><TabList aria-label="Steps" className="flex justify-between sm:justify-center sm:gap-8">{STEPS.map((each) => <Tab key={each} value={each}>{each}</Tab>)}</TabList></Tabs>
    <Body {...{ product, sizes, layer }} onSize={(key, value) => setSizes({ ...sizes, [key]: value })} mix={trenchingMix(product, sizes)} parts={partsOf(sizes)} pictures={card.pictures} steps={card.steps} />
    {next && <Button variant="primary" density="touch" className="w-full" onClick={() => setStep(next)}>{next}</Button>}
  </>;
}

export default function TrenchingCard({ card, layer }) {
  if (card.notReady) return <ActionFeedback error>{`${card.notReady} was sold on this job, and this card has no directions for it. Call the office before you mix.`}</ActionFeedback>;
  return <Steps card={card} layer={layer} />;
}
