// admin-ui-standard: v1
import React from "react";
import BeeWaspCard from "./BeeWaspCard";
import BoraCareCard from "./BoraCareCard";
import FleaCard from "./FleaCard";
import MosquitoCard from "./MosquitoCard";
import PretreatCard from "./PretreatCard";
import TreeShrubCard from "./TreeShrubCard";

// The step-by-step cards, by the key each has on a procedure and on an SOP (server/services/step-cards.js).
const CARDS = {
  pretreat: PretreatCard,
  treeShrub: TreeShrubCard,
  flea: FleaCard,
  mosquito: MosquitoCard,
  beeWasp: BeeWaspCard,
  boraCare: BoraCareCard,
};

/** The key of the step card a procedure or an SOP has, or undefined. */
export const stepCardKey = (of) => Object.keys(CARDS).find((key) => of?.[key]);

/** The step card of `of`, a procedure or an SOP that has one. The other props go to the card, which takes the ones it has a use for. */
export default function StepCard({ of, ...props }) {
  const key = stepCardKey(of);
  const Card = CARDS[key];
  return <Card card={of[key]} {...props} />;
}
