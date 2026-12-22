"use client";

import { useState } from "react";
import Link from "next/link";

/** Preloads a page only once the pointer or keyboard focus shows intent. */
export function NavLink(props: Omit<React.ComponentProps<typeof Link>, "prefetch">) {
  const [intent, setIntent] = useState(false);
  return (
    <Link
      {...props}
      prefetch={intent ? null : false}
      onMouseEnter={() => setIntent(true)}
      onFocus={() => setIntent(true)}
    />
  );
}
