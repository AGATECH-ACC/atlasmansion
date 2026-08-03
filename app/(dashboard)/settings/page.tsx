import { OneSystemShell } from "@/components/onesystem/app-shell";
import { SettingsControlConsole } from "@/components/onesystem/settings-control-console";

export default function SettingsPage() {
  return (
    <OneSystemShell
      activeHref="/settings"
      title="Settings"
      description="Client configuration, outlets, modules, categories, approval thresholds and system defaults."
    >
      <SettingsControlConsole />
    </OneSystemShell>
  );
}
