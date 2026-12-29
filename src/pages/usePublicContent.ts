import { useEffect, useState } from "react";
import type { ContentStore } from "../services/platformContentService";

/** Contenido comercial público. `failed` permite no mostrar datos que podrían no ser los vigentes. */
export function usePublicContent<T>(store: ContentStore<T>): { content: T | null; failed: boolean } {
  const [state, setState] = useState<{ content: T | null; failed: boolean }>({ content: null, failed: false });
  useEffect(() => {
    let current = true;
    store.load().then(
      (content) => { if (current) setState({ content, failed: false }); },
      () => { if (current) setState({ content: null, failed: true }); }
    );
    return () => { current = false; };
  }, [store]);
  return state;
}
