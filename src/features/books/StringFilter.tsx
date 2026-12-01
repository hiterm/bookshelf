import { TextInput } from "@mantine/core";
import { useDebouncedCallback } from "@mantine/hooks";
import { Column } from "@tanstack/react-table";
import { useEffect, useState } from "react";
import { bookTableFeatures } from "./bookTable";
import { Book } from "./entity/Book";

export type StringFilterProps = {
  column: Column<typeof bookTableFeatures, Book>;
};

export const StringFilter = ({
  column,
}: StringFilterProps): React.JSX.Element => {
  const filterValue = column.getFilterValue();
  const [value, setValue] = useState(
    typeof filterValue === "string" ? filterValue : "",
  );

  const applyFilter = useDebouncedCallback((nextValue: string) => {
    column.setFilterValue(nextValue);
  }, 1000);

  useEffect(() => {
    applyFilter.cancel();
    // Keep the debounced input in sync with externally-driven URL changes,
    // including resets and browser navigation.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValue(typeof filterValue === "string" ? filterValue : "");
  }, [applyFilter, filterValue]);

  return (
    <TextInput
      value={value}
      onChange={(event) => {
        const nextValue = event.currentTarget.value;
        setValue(nextValue);
        applyFilter(nextValue);
      }}
    />
  );
};
