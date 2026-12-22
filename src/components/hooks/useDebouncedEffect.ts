import { DependencyList, EffectCallback, useEffect, useRef } from "react";

// https://dev.to/rajeshroyal/how-to-make-a-custom-debounce-hook-in-react-js-4gcc
export const useDebouncedEffect = (
  effect: EffectCallback,
  deps: DependencyList,
  delay: number,
): void => {
  const effectRef = useRef(effect);

  useEffect(() => {
    effectRef.current = effect;
  }, [effect]);

  // oxlint-disable react/exhaustive-effect-dependencies, react-hooks/exhaustive-deps -- deps is the caller-provided dependency list
  useEffect(() => {
    const handler = setTimeout(() => effectRef.current(), delay);

    return () => {
      clearTimeout(handler);
    };
  }, [...deps, delay]);
  // oxlint-enable react/exhaustive-effect-dependencies, react-hooks/exhaustive-deps
};
