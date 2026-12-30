// admin-ui-standard: v1
// A real-estate WDO inspection, step by step: Bring, Check, Inspect, Identify and Finish. The same card is on the visit and in the SOP
// library. The equipment comes from server/services/wdo-card.js. What the state asks for is in s. 482.226, F.S., Rule 5E-14.142, F.A.C.,
// and Form FDACS-13645 (Rev. 05/21). How far to go, and the sizes, are from the industry's "Baseline practices for performing 13645 WDO
// inspections" (2006), written with the state.
import React, { useState } from "react";
import { Package } from "lucide-react";
import ProductPhoto from "../ProductPhoto";
import { Button, Tab, TabList, Tabs } from "../ui";
import SheetRows, { OpenRow, RowCard } from "./SheetRows";

const Picture = ({ url, name }) => (url ? <ProductPhoto url={url} size={56} enlarge={name} />
  : <span className="flex h-14 w-14 shrink-0 items-center justify-center text-ink-secondary"><Package size={28} aria-hidden /></span>);
export const Piece = ({ of: { name, photo }, note }) => <OpenRow name={name} note={note} picture={<Picture url={photo} name={name} />} />;
export const Names = ({ title, names }) => <RowCard title={title}>{names.map((name) => <OpenRow key={name} name={name} />)}</RowCard>;

export const InspectGear = ({ gear }) => (
  <RowCard title="Inspect">
    <Piece of={gear.flashlight} />
    <Piece of={gear.headlamp} note="Attic, crawlspace" />
    <Piece of={gear.screwdriver} note="To probe" />
    <Piece of={gear.ladder} note="Attic" />
    <Piece of={gear.tape_measure} note="Shows size in close-up photos" />
    <Piece of={gear.gloves} />
    <Piece of={gear.safety_glasses} note="Attic, crawlspace" />
  </RowCard>
);

const Bring = ({ gear }) => <>
  <InspectGear gear={gear} />
  <RowCard title="Paper">
    <Piece of={gear.wdo_notice} note="Not the termite protection sticker" />
    <OpenRow name="Your pest control ID card" note="The report needs its number" />
  </RowCard>
</>;

const Check = () => <>
  <SheetRows title="Before you start" lines={["Which buildings: the home, with attached decks. Ask about sheds", "Who asked for it, and who else gets the report"]} />
  <SheetRows title="Ask" lines={["Any termite treatment, bond or bait stations?", "Any roof or plumbing leaks?", "Can we get into the attic?", "Anything added since the home was built?"]} />
  <Names title="Call the office before you inspect" names={["You or Waves have a stake in the home or the sale"]} />
</>;

export const Inspect = () => <>
  <SheetRows title="How" lines={["Look first. Probe or tap only where you see signs", "Open access panels. Do not move furniture or damage anything", "Blocked, locked, too hot or not safe: photo, place and reason. Then do the rest"]} />
  <RowCard title="Big enough to go in">
    <OpenRow name="Attic opening" note="20 by 20 in, no more than 8 ft up, nothing in the way" />
    <OpenRow name="Through the trusses" note="48 in high, 22 in wide" />
    <OpenRow name="Crawlspace opening" note="16 in high, 24 in wide" />
    <OpenRow name="Under the joists" note="24 in" />
    <OpenRow name="Smaller, or not safe" note="Look in with the light, and write down what you could not see" />
  </RowCard>
  <SheetRows title="Outside, clockwise, up to 10 ft" lines={["Foundation, slab edge and cracks", "Where an addition, patio, pool deck or lanai meets the home", "Stucco, mulch or wood touching soil", "Windows, doors, fascia and soffits", "Attached decks, and fences where they touch the home", "Pipes and wires through the wall", "Old drill holes and bait stations"]} />
  <SheetRows title="Garage" lines={["Bottom of the door frames", "Slab edge and shared walls", "Around the water heater", "Electrical panel: old treatment stickers"]} />
  <SheetRows title="Inside, every room and closet" lines={["Window tracks and spider webs: wings", "Under sinks, around tubs and toilets", "Baseboards, floors and door frames", "Ceilings: stains and small holes"]} />
  <SheetRows title="Attic" lines={["Trusses and roof wood", "Around roof pipes and old repairs", "AC platform and drain line", "Top of the insulation: pellets and wings"]} />
  <SheetRows title="Crawlspace" lines={["Piers and posts: mud tubes", "Beams, joists and subfloor", "Under the kitchen and bathrooms"]} />
</>;

// The state counts termites, powderpost beetles, old house borers and wood-decaying fungi (Form FDACS-13645, Section 2).
const Identify = () => <>
  <RowCard title="Goes on the report">
    <OpenRow name="Subterranean termites" note="Mud tubes, thin dirt in the wood. Formosan can nest up high, with no tubes at the ground" />
    <OpenRow name="Drywood termites" note="Six-sided pellets, small kick-out holes. Pellet color does not tell you how old they are" />
    <OpenRow name="Powderpost beetles" note="Small round holes, fine powder" />
    <OpenRow name="Old house borers" note="Oval holes in pine or other softwood" />
    <OpenRow name="Wood-decaying fungi" note="Brown wood that breaks in cubes, or pale stringy wood" />
  </RowCard>
  <RowCard title="Which box">
    <OpenRow name="Live" note="Insects you saw alive, or fungus still growing" />
    <OpenRow name="Evidence" note="Dead insects, wings, tubes, pellets" />
    <OpenRow name="Evidence and Damage" note="Exit holes go in both" />
    <OpenRow name="Damage" note="Eaten, hollow or rotted wood, even a little" />
    <OpenRow name="Old treatment" note="Bait stations, drill holes or stickers alone are not a finding. They go in part 4" />
  </RowCard>
  <RowCard title="Not a WDO">
    <OpenRow name="Surface mold" note="On sound wood" />
    <OpenRow name="Carpenter ants and carpenter bees" />
    <OpenRow name="Water stains and swollen particle board" note="With no rot" />
  </RowCard>
  <Names title="Call the office now" names={["Live insects or damage in framing", "Not sure what it is"]} />
</>;

const Finish = ({ gear }) => <>
  <SheetRows title="Photos, 2 or more" lines={["Each sign: the room, the part, then close up with the tape measure", "Each blocked area", "Signs of old treatment", "The notice where you put it"]} />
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
  <SheetRows title="Write it like this" lines={["Drywood termite pellets on the inside track of the living room sliding door, north end. No live termites seen.", "Garage attic seen from the opening and walkway. AC ducts blocked the area over the west bedrooms."]} />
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
