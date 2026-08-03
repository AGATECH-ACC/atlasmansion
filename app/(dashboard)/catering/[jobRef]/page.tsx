import { CateringJobDetailConsole } from "@/components/onesystem/catering-job-detail-console";
import { OneSystemShell } from "@/components/onesystem/app-shell";

export default async function CateringJobPage({ params }: { params: Promise<{ jobRef: string }> }) {
  const { jobRef } = await params;
  const decodedJobRef = decodeURIComponent(jobRef);

  return (
    <OneSystemShell
      activeHref="/catering"
      title={decodedJobRef}
      description="Catering job control for quotation, payment milestones, production, delivery and invoice status."
      eyebrow="Catering Job"
    >
      <CateringJobDetailConsole jobRef={decodedJobRef} />
    </OneSystemShell>
  );
}
