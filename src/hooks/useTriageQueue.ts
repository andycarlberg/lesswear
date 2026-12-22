import { useState } from "react";
import type { WardrobeItemPatch } from "@/hooks/useWardrobeStore";
import type { WardrobeItem } from "@/types/wardrobe";

export interface TriageQueuePosition {
  readonly current: number;
  readonly total: number;
  readonly hasNext: boolean;
}

interface UseTriageQueueParams {
  /** Current wardrobe items, used to filter the queue to existing ids. */
  readonly items: readonly WardrobeItem[];
  readonly selectedItemId: string | null;
  readonly updateItem: (id: string, updates: WardrobeItemPatch) => void;
  readonly setSelectedItemId: (id: string | null) => void;
  /** App-owned sheet-mode transitions the queue's handlers must compose with. */
  readonly openSheetEdit: () => void;
  readonly openSheetCreate: () => void;
  readonly closeSheet: () => void;
}

/**
 * Issue #159: the Save & next triage queue extracted from App. The queue is
 * only ever seeded by Profile's off-palette list (hard contract, brain.md #20)
 * and cleared on every plain select/add/close; App keeps the sheet-mode state
 * machine itself and hands in the transitions these handlers must compose with.
 */
export function useTriageQueue({
  items,
  selectedItemId,
  updateItem,
  setSelectedItemId,
  openSheetEdit,
  openSheetCreate,
  closeSheet,
}: UseTriageQueueParams) {
  const [triageQueueIds, setTriageQueueIds] = useState<string[]>([]);

  const activeTriageQueue = triageQueueIds.filter((id) =>
    items.some((entry) => entry.id === id),
  );
  const currentTriageIndex =
    selectedItemId !== null ? activeTriageQueue.indexOf(selectedItemId) : -1;
  const nextTriageItemId =
    currentTriageIndex >= 0
      ? (activeTriageQueue[currentTriageIndex + 1] ?? null)
      : null;
  const triagePosition: TriageQueuePosition | undefined =
    currentTriageIndex >= 0
      ? {
          current: currentTriageIndex + 1,
          total: activeTriageQueue.length,
          hasNext: nextTriageItemId !== null,
        }
      : undefined;

  function clearQueue() {
    setTriageQueueIds([]);
  }

  function handleSelectItem(item: WardrobeItem) {
    setSelectedItemId(item.id);
    openSheetEdit();
    clearQueue();
  }

  function handleSelectOffPaletteItem(
    item: WardrobeItem,
    queueIds?: readonly string[],
  ) {
    setSelectedItemId(item.id);
    openSheetEdit();
    setTriageQueueIds(queueIds ? [...queueIds] : []);
  }

  function handleAddItem() {
    setSelectedItemId(null);
    openSheetCreate();
    clearQueue();
  }

  function handleSheetOpenChange(open: boolean) {
    if (!open) {
      closeSheet();
      setSelectedItemId(null);
      clearQueue();
    }
  }

  function handleSaveAndNext(id: string, updates: WardrobeItemPatch) {
    updateItem(id, updates);
    if (nextTriageItemId !== null) {
      setSelectedItemId(nextTriageItemId);
    } else {
      closeSheet();
      setSelectedItemId(null);
      clearQueue();
    }
  }

  return {
    triagePosition,
    clearQueue,
    handleSelectItem,
    handleSelectOffPaletteItem,
    handleAddItem,
    handleSheetOpenChange,
    handleSaveAndNext,
  };
}
