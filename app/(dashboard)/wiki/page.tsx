import { OneSystemShell } from "@/components/onesystem/app-shell";
import { WikiControlConsole } from "@/components/onesystem/wiki-control-console";

export default function WikiPage() {
  return (
    <OneSystemShell
      activeHref="/wiki"
      title="Ontology Wiki"
      description="The shared company language for finance, catering, operations, inventory, approvals and future AI."
      >
      <WikiControlConsole />
    </OneSystemShell>
  );
}
