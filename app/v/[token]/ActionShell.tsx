"use client";

import { useState } from "react";
import type { PublicCurrentOwner } from "@/lib/owner-visibility";
import TransferForm from "./TransferForm";
import CancelTransferForm from "./CancelTransferForm";

// Everything passed in here is readable by whoever scans the tag. Never add an
// owner's email or a private owner's name, or anything about a recipient.
export default function ActionShell({
  tagId,
  currentOwner,
  activeTransferId,
}: {
  tagId: string;
  currentOwner: PublicCurrentOwner;
  activeTransferId: string | null;
}) {
  const [transferId, setTransferId] = useState(activeTransferId);

  if (transferId) {
    return <CancelTransferForm transferId={transferId} onCancelled={() => setTransferId(null)} />;
  }

  return <TransferForm tagId={tagId} owner={currentOwner} />;
}
