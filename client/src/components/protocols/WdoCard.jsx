// admin-ui-standard: v1
// A real-estate WDO inspection, step by step: Bring, Check, Inspect, Identify and Finish. The same card is on the visit and in the SOP
// library. The equipment comes from server/services/wdo-card.js. What the state asks for is in s. 482.226, F.S., Rule 5E-14.142, F.A.C.,
// and Form FDACS-13645 (Rev. 05/21).
import React, { useState } from "react";
import { Package } from "lucide-react";
import ProductPhoto from "../ProductPhoto";
import { Button, Tab, TabList, Tabs } from "../ui";
import SheetRows, { OpenRow, RowCard } from "./SheetRows";

const Picture = ({ url, name }) => (url ? <ProductPhoto url={url} size={56} enlarge={name} />
  : <span className="flex h-14 w-14 shrink-0 items-center justify-center text-ink-secondary"><Package size={28} aria-hidden /></span>);
const Piece = ({ of: { name, photo }, note }) => <OpenRow name={name} note={note} picture={<Picture url={photo} name={name} />} />;
const Names = ({ title, names }) => <RowCard title={title}>{names.map((name) => <OpenRow key={name} name={name} />)}</RowCard>;

const Bring = ({ gear }) => <>
  <RowCard title="Inspect">
    <Piece of={gear.flashlight} />
    <Piece of={gear.headlamp} note="Attic, crawlspace" />
    <Piece of={gear.screwdriver} note="To probe" />
    <Piece of={gear.ladder} note="Attic" />
    <Piece of={gear.gloves} />
  </RowCard>
  <RowCard title="Paper">
    <Piece of={gear.wdo_notice} note="Not the termite protection sticker" />
    <OpenRow name="Your pest control ID card" note="The report needs its number" />
  </RowCard>
</>;

const Check = () => <>
  <SheetRows title="Before you start" lines={["Which buildings: home, garage, shed, addition", "Who asked for it, and who else gets the report"]} />
  <SheetRows title="Ask" lines={["Any termite treatment, bond or bait stations?", "Any roof or plumbing leaks?", "Can we get into the attic?", "Anything added since the home was built?"]} />
  <Names title="Call the office before you inspect" names={["You or Waves have a stake in the home or the sale"]} />
</>;

const Inspect = () => <>
  <SheetRows title="Outside" lines={["Foundation and slab edge, all the way around", "Windows and doors", "Expansion joints", "Pipes and wires through the wall", "Wood touching soil"]} />
  <SheetRows title="Garage" lines={["Slab edge and door frames", "Electrical panel: old treatment stickers"]} />
  <SheetRows title="Inside" lines={["Baseboards, windows and door frames", "Under sinks and around pipes", "Bath traps"]} />
  <SheetRows title="Attic and crawlspace" lines={["Every part you can reach", "Wood near roof leaks and pipes"]} />
  <SheetRows title="How" lines={["Look first. Probe or tap only where you see signs", "Do not open, move or damage anything", "Blocked or locked: photo, place and reason"]} />
</>;

// The state counts termites, powderpost beetles, old house borers and wood-decaying fungi (Form FDACS-13645, Section 2).
const Identify = () => <>
  <RowCard title="Goes on the report">
    <OpenRow name="Subterranean termites" note="Mud tubes, thin dirt in the wood" />
    <OpenRow name="Drywood termites" note="Six-sided pellets, small kick-out holes" />
    <OpenRow name="Powderpost beetles" note="Small round holes, fine powder" />
    <OpenRow name="Old house borers" note="Oval holes in pine or other softwood" />
    <OpenRow name="Wood-decaying fungi" note="Soft, crumbling or stringy wood" />
  </RowCard>
  <RowCard title="Which box">
    <OpenRow name="Live" note="You saw it alive" />
    <OpenRow name="Evidence" note="Dead insects, wings, tubes, pellets, holes" />
    <OpenRow name="Damage" note="Eaten, hollow or rotted wood" />
  </RowCard>
  <RowCard title="Not a WDO">
    <OpenRow name="Surface mold" note="On sound wood" />
    <OpenRow name="Carpenter ants and carpenter bees" />
  </RowCard>
  <Names title="Call the office now" names={["Live insects or damage in framing"]} />
</>;

const Finish = ({ gear }) => <>
  <SheetRows title="Photos, 2 or more" lines={["Each sign, wide and close", "Each blocked area", "The notice where you put it"]} />
  <RowCard title="Notice">
    <Piece of={gear.wdo_notice} note="By the attic or crawlspace opening, or on the electrical panel" />
    <OpenRow name="It must show" note="Company name, address and today’s date" />
  </RowCard>
  <RowCard title="Report">
    <OpenRow name="1. Property" note="Filled in. Check the address, the buildings and who gets it" />
    <OpenRow name="2. Findings" note="No signs, or what you saw, where, and which box" />
    <OpenRow name="3. Blocked areas" note="Attic, inside, outside, crawlspace, other: the place and why" />
    <OpenRow name="4. Notice and old treatment" note="Starts at Electrical Panel and No. Change it if that is wrong" />
    <OpenRow name="5. Comments" note="Then read it all and sign" />
  </RowCard>
  <Names title="Do not write" names={["Any guarantee or warranty", "Your own disclaimer"]} />
  <SheetRows title="Tell the customer" lines={["It covers what we could see and reach", "It is not a structural inspection", "Treatment is a separate estimate"]} />
</>;

const BODY = { Bring, Check, Inspect, Identify, Finish };

export default function WdoCard({ card }) {
  const [step, setStep] = useState("Bring");
  const Body = BODY[step];
  const next = card.parts[card.parts.indexOf(step) + 1];
  return <>
    <Tabs value={step} onValueChange={setStep}><TabList aria-label="Steps" className="flex justify-between sm:justify-center sm:gap-8">{card.parts.map((each) => <Tab key={each} value={each}>{each}</Tab>)}</TabList></Tabs>
    <Body gear={card.gear} />
    {next && <Button variant="primary" density="touch" className="w-full" onClick={() => setStep(next)}>{next}</Button>}
  </>;
}
