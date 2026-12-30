// admin-ui-standard: v1
// A termite bond visit or a yearly warranty renewal, step by step: Bring, Check, Inspect and Finish. One card for the 1, 5 and 10 year
// bonds and the renewal, on the visit and in the SOP library. The equipment and the home's bond come from
// server/services/termite-bond-card.js. A bond covers treating again for subterranean termites, never repairs or drywood termites.
import React, { useState } from "react";
import { Package } from "lucide-react";
import { formatETDateOnly } from "../../lib/timezone";
import ProductPhoto from "../ProductPhoto";
import { Button, Tab, TabList, Tabs } from "../ui";
import SheetRows, { OpenRow, RowCard } from "./SheetRows";

const Picture = ({ url, name }) => (url ? <ProductPhoto url={url} size={56} enlarge={name} />
  : <span className="flex h-14 w-14 shrink-0 items-center justify-center text-ink-secondary"><Package size={28} aria-hidden /></span>);
const Piece = ({ of: { name, photo }, note }) => <OpenRow name={name} note={note} picture={<Picture url={photo} name={name} />} />;
const Names = ({ title, names }) => <RowCard title={title}>{names.map((name) => <OpenRow key={name} name={name} />)}</RowCard>;
const day = (value) => formatETDateOnly(value, { month: "long", day: "numeric", year: "numeric" });

const Bring = ({ gear }) => <>
  <RowCard title="Inspect">
    <Piece of={gear.flashlight} />
    <Piece of={gear.headlamp} note="Attic, crawlspace" />
    <Piece of={gear.screwdriver} note="To probe" />
    <Piece of={gear.ladder} note="Attic" />
  </RowCard>
  <RowCard title="Safety">
    <Piece of={gear.gloves} />
    <Piece of={gear.safety_glasses} note="Attic, crawlspace" />
  </RowCard>
</>;

const COVERAGE = { bond: "Bond", agreement: "Yearly agreement" };
const Home = ({ coverage: { kind, years, ends } }) => <RowCard title="This home">
  <OpenRow name={COVERAGE[kind]} value={years ? `${years} ${years === 1 ? "year" : "years"}` : undefined} />
  <OpenRow name="Ends" value={day(ends)} />
</RowCard>;

const Check = ({ coverage }) => <>
  {coverage && <Home coverage={coverage} />}
  <SheetRows title="Look at first" lines={["Photos and notes from the last visit", "Where the home was treated"]} />
  <SheetRows title="Ask" lines={["Seen any termites, wings or mud tubes?", "Any roof or plumbing leaks?", "Any digging, new patio, addition or landscaping?"]} />
</>;

const Inspect = () => <>
  <SheetRows title="Outside, all the way around" lines={["Foundation and slab edge: mud tubes", "Where a patio, lanai or addition meets the home", "Wood, mulch or stucco touching soil", "Water against the house"]} />
  <SheetRows title="Inside" lines={["Garage: door frames and slab edge", "Under sinks, around tubs and toilets", "Baseboards, window tracks and door frames", "Attic and crawlspace, if safe to go in"]} />
  <RowCard title="Termites found">
    <OpenRow name="Subterranean, mud tubes" note="Covered. Treat again, no charge" />
    <OpenRow name="Drywood, pellets" note="Not covered. Estimate for a treatment" />
    <OpenRow name="Not sure" note="Photo, then call the office" />
  </RowCard>
  <Names title="Photo, then call the office" names={["Treated soil dug up or covered", "New patio, slab or addition", "Damage in framing"]} />
</>;

const Finish = () => <>
  <SheetRows title="Photos" lines={["Each side of the home", "Each sign: the room, then close up", "What the customer needs to fix"]} />
  <SheetRows title="Say in your note" lines={["Live termites, old damage or no termites", "Anything that changed since the last visit", "What you could not check and why"]} />
  <SheetRows title="Tell the customer" lines={["What to fix: leaks, or wood and mulch touching the house", "Call us before digging next to the house"]} />
  <RowCard title="Last visit before it ends">
    <OpenRow name="Ask if they want to renew" note="Save Yes, No or Unsure" />
    <OpenRow name="The office gives the price" />
  </RowCard>
  <Names title="Do not promise" names={["Repairs", "Drywood termite treatment"]} />
</>;

const BODY = { Bring, Check, Inspect, Finish };

export default function TermiteBondCard({ card }) {
  const [step, setStep] = useState("Bring");
  const Body = BODY[step];
  const next = card.parts[card.parts.indexOf(step) + 1];
  return <>
    <Tabs value={step} onValueChange={setStep}><TabList aria-label="Steps" className="flex justify-between sm:justify-center sm:gap-8">{card.parts.map((each) => <Tab key={each} value={each}>{each}</Tab>)}</TabList></Tabs>
    <Body gear={card.gear} coverage={card.coverage} />
    {next && <Button variant="primary" density="touch" className="w-full" onClick={() => setStep(next)}>{next}</Button>}
  </>;
}
