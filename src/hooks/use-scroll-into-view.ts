import * as React from "react";

export function useActiveScrollIntoView(active: boolean) {
  const ref = React.useRef<HTMLAnchorElement | HTMLButtonElement>(null);

  React.useEffect(() => {
    if (active && ref.current) {
      ref.current.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
        inline: "center",
      });
    }
  }, [active]);

  return ref;
}
