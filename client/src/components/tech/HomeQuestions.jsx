// client/src/components/tech/HomeQuestions.jsx
//
// What only a person at the home can see, asked once: one line each on the job that needs it, never a hold.
import React, { useState } from 'react';
import { Chip, ChoiceSection } from './FastCompleteParts';
import { TalkLine } from './TalkVisitLines';

export const HOME_QUESTIONS = Object.freeze({
  attic: [
    { key: 'atticAccess', label: 'Attic access', choices: ['Garage', 'Hallway', 'Closet', 'Outside', 'No attic'] },
    { key: 'atticInsulation', label: 'Insulation', choices: ['Blown-in', 'Rolls', 'Spray foam', 'None'] },
  ],
  slab: [
    { key: 'slabType', label: 'Slab', choices: ['Standard', 'Post-tension', 'No slab'] },
    { key: 'well', label: 'Well', choices: ['Yes', 'No'] },
  ],
  gate: [{ key: 'gateWidth', label: 'Gate width', choices: ['Under 3 ft', '3 to 4 ft', 'Over 4 ft', 'No gate'] }],
});

export default function HomeQuestions({ ask, locked }) {
  const [answers, setAnswers] = useState({});
  return HOME_QUESTIONS[ask].map(({ key, label, choices }) => (
    <TalkLine key={key} label={label} value={answers[key] || 'Add'} locked={locked}>
      {(close) => (
        <ChoiceSection title={label} columns={2} quietTitle>
          {choices.map((choice) => (
            <Chip key={choice} label={choice} pressed={answers[key] === choice} disabled={locked} onClick={() => { setAnswers((was) => ({ ...was, [key]: choice })); close(); }} />
          ))}
        </ChoiceSection>
      )}
    </TalkLine>
  ));
}
