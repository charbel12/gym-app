import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { faRotate } from "@fortawesome/free-solid-svg-icons";
import { PrintButton } from "@/components/closing/print-button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FaIcon } from "@/components/fa-icon";
import { replaceCodeAction } from "@/lib/actions";
import { getMember, getSettings } from "@/lib/queries";

export default async function MemberCardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const member = await getMember(Number(id));
  if (!member) notFound();
  const settings = await getSettings();
  // Made here from a code of our own alphabet, so the markup is safe to insert.
  const svg = member.checkInCode
    ? await QRCode.toString(member.checkInCode, { type: "svg", margin: 1 })
    : null;

  return (
    <div className="max-w-md">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/members/${member.id}`} className="text-sm underline">
          Back to {member.fullName}
        </Link>
        <div className="flex gap-2">
          <ConfirmDialog
            trigger={
              <>
                <FaIcon icon={faRotate} />
                New code
              </>
            }
            label={`New card code for ${member.fullName}`}
            title="Make a new code?"
            confirm="Make new code"
            action={replaceCodeAction}
            fields={{ memberId: String(member.id) }}
            success="New code made. Print the new card."
          >
            <p className="text-sm">The old card stops working at once.</p>
          </ConfirmDialog>
          {svg ? <PrintButton /> : null}
        </div>
      </div>
      {svg ? (
        <div className="mx-auto w-[85mm] rounded-xl border border-ink bg-surface p-4 text-center">
          <p className="font-heading text-lg font-bold">{settings.gymName}</p>
          <div
            role="img"
            aria-label={`QR code ${member.checkInCode}`}
            className="mx-auto my-2 w-40"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
          <p className="font-semibold">{member.fullName}</p>
          <p className="font-mono text-sm tracking-widest">
            {member.checkInCode}
          </p>
        </div>
      ) : (
        <p className="text-sm text-subtle">
          This member has no code yet. It arrives with the next sync, or make
          one now with “New code”.
        </p>
      )}
    </div>
  );
}
