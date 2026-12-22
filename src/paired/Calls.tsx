import { useDispatcher } from "./chat/schedule";
import { useMemo } from "react";
import { conversation, type Pair } from "./chat/model";
import { useReceipts } from "./chat/receipts";

// The header stays mounted at home, so delivery is independent of reading.
export function Calls({ pair }: { pair: Pair }) {
  const { list } = useMemo(() => conversation(pair.events), [pair.events]);
  useDispatcher(pair);
  useReceipts(pair, list, "delivered", true);
  return null;
}
