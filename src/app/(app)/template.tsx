import { ViewTransition } from "react";

export default function AppTemplate({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ViewTransition
      enter="sc-route"
      exit="sc-route"
      default="none"
    >
      <div className="sc-page-enter">{children}</div>
    </ViewTransition>
  );
}
