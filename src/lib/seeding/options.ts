import type { OptionCopy } from "@/data/routineOptions";

export interface SelectionOption<T extends string> extends OptionCopy {
  readonly value: T;
}

export function toOptionList<T extends string>(
  order: readonly T[],
  copyByValue: Readonly<Record<T, OptionCopy>>,
): readonly SelectionOption<T>[] {
  return order.map((value) => ({
    value,
    ...copyByValue[value],
  }));
}
