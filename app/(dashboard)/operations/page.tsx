import { OneSystemShell } from "@/components/onesystem/app-shell";
import { OperationsControlConsole } from "@/components/onesystem/operations-control-console";

export default function OperationsPage() {
  return (
    <OneSystemShell
      activeHref="/operations"
      title="Operation"
      description="Daily bake plan, production batch, outlet supply, kiosk transfer, receiving count and damaged goods control."
    >
      <OperationsControlConsole />
    </OneSystemShell>
  );
}
