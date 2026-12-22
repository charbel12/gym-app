import {
  faBell,
  faBoxesStacked,
  faCartShopping,
  faCreditCard,
  faGaugeHigh,
  faGear,
  faReceipt,
  faUsers,
  faWallet,
} from "@fortawesome/free-solid-svg-icons";

export const NAV_GROUPS = [
  {
    label: "Front desk",
    links: [
      { href: "/", label: "Dashboard", icon: faGaugeHigh },
      { href: "/members", label: "Members", icon: faUsers },
      { href: "/sell", label: "Sell", icon: faCartShopping },
      { href: "/renewals", label: "Renewals", icon: faBell },
    ],
  },
  {
    label: "Manage",
    links: [
      { href: "/plans", label: "Plans", icon: faCreditCard },
      { href: "/inventory", label: "Inventory", icon: faBoxesStacked },
      { href: "/revenue", label: "Revenue", icon: faWallet },
      { href: "/expenses", label: "Expenses", icon: faReceipt },
      { href: "/settings", label: "Settings", icon: faGear },
    ],
  },
];

export const isActivePath = (pathname: string, href: string) =>
  href === "/" ? pathname === "/" : pathname.startsWith(href);
