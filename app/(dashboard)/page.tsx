import { OneSystemShell } from "@/components/onesystem/app-shell";
import { CommandCenterControlConsole } from "@/components/onesystem/command-center-control-console";
import { activeClient } from "@/data/onesystem";

export default function CommandCenterPage() {
  return (
    <OneSystemShell
      title="Owner Command Center"
      description={activeClient.copy.commandCenterDescription}
    >
      <CommandCenterControlConsole />
    </OneSystemShell>
  );
}
