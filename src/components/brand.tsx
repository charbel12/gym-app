import Image from "next/image";

/** The reversed logo, with the gym's name under it, for dark surfaces. */
export function Brand({ gymName }: { gymName: string }) {
  return (
    <div className="shrink-0 px-1 text-center">
      <Image
        src="/logo-mark-dark.png"
        alt=""
        width={436}
        height={246}
        unoptimized
        priority
        className="mx-auto h-auto w-32"
      />
      <p className="mt-2 font-heading text-lg font-bold leading-tight text-brand">
        {gymName}
      </p>
    </div>
  );
}
