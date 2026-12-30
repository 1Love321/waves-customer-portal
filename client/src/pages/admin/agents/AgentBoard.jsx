// admin-ui-standard: v1
/** Under the requests in Agents, Waiting (owner "Yes" 2026-12-30): audits that found a problem, and what the AI saved from a call
 * that may be a mix-up, for him to say Right or Wrong. GET /admin/agents/board (server/services/agent-board.js). A tap is only
 * saved: it changes no record. */
import { useState } from "react";
import { Link } from "react-router-dom";
import { ActionFeedback, Button } from "../../../components/ui";
import { HoldUntilFresh } from "../../../hooks/usePhoneListReturn";
import useKeptRead from "../../../hooks/useKeptRead";
import useVisiblePageRefresh from "../../../hooks/useVisiblePageRefresh";
import { adminFetch } from "../../../utils/admin-fetch";
import { RowList, when } from "./AgentChecks";

export function useAgentBoard() {
  const read = useKeptRead("agents:board", () => adminFetch("/admin/agents/board"), { anyWidth: true });
  useVisiblePageRefresh(read.reread, { intervalMs: 120_000 });
  return read;
}

function BoardRow({ item, answers, onAnswered }) {
  const [busy, setBusy] = useState("");
  const [failed, setFailed] = useState("");
  const say = async (answer) => {
    setBusy(answer);
    setFailed("");
    try {
      await adminFetch("/admin/agents/board/answer", { method: "POST", body: JSON.stringify({ key: item.key, answer }) });
      onAnswered(item.key);
    } catch (err) { setFailed(err.message || "That was not saved."); setBusy(""); }
  };
  const pair = answers.length > 1; // two buttons go under the words on a phone
  return (
    <li className={`gap-3 px-4 py-3 ${pair ? "grid sm:flex sm:items-center" : "flex items-center"}`}>
      <span className="min-w-0 flex-1">
        <span className="block text-16 font-medium text-ink-primary [overflow-wrap:anywhere]">{item.title}</span>
        {item.fact && (item.customer_id
          ? <Link to={`/admin/customers?customerId=${encodeURIComponent(item.customer_id)}`} className="flex min-h-[44px] items-center text-14 text-ink-secondary underline [overflow-wrap:anywhere]">{item.fact}</Link>
          : <span className="mt-1 block text-14 text-ink-secondary [overflow-wrap:anywhere]">{item.fact}</span>)}
        {item.at && <span className="block text-14 text-ink-secondary">{when(item.at)}</span>}
        {failed && <ActionFeedback error>{failed}</ActionFeedback>}
      </span>
      <span className="flex shrink-0 gap-2">
        {answers.map(([answer, label]) => (
          <Button key={answer} variant={pair ? "secondary" : undefined} className="flex-1 sm:flex-none" loading={busy === answer} disabled={Boolean(busy)} aria-label={`${label}: ${item.title}, ${item.fact || ""}`} onClick={() => say(answer)}>{label}</Button>
        ))}
      </span>
    </li>
  );
}

function BoardSection({ title, items, answers, onAnswered }) {
  if (!items.length) return null;
  return (
    <section aria-label={title}>
      <h2 className="mb-2 mt-0 text-16 font-semibold text-ink-primary">{title}</h2>
      <RowList>{items.map((item) => <BoardRow key={item.key} item={item} answers={answers} onAnswered={onAnswered} />)}</RowList>
    </section>
  );
}

export const boardIsEmpty = (board) => !board.value?.questions.length && !board.value?.audits.length;

export function BoardLists({ board, noted }) {
  if (boardIsEmpty(board)) return null;
  const answered = (key) => board.change(({ questions, audits }) => ({ questions: questions.filter((item) => item.key !== key), audits: audits.filter((item) => item.key !== key) }));
  return (
    <HoldUntilFresh held={!board.known} noted={noted}>
      <div className="grid grid-cols-1 gap-4">
        <BoardSection title="Audits" items={board.value.audits} answers={[["done", "Done"]]} onAnswered={answered} />
        <BoardSection title="Did the AI get this right?" items={board.value.questions} answers={[["right", "Right"], ["wrong", "Wrong"]]} onAnswered={answered} />
      </div>
    </HoldUntilFresh>
  );
}
