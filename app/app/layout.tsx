import type { Metadata } from "next";
import { AppShell } from "@/features/workspace/AppShell";
import { WorkspaceProvider } from "@/features/workspace/WorkspaceProvider";

export const metadata: Metadata = { title: { default: "Your desk", template: "%s · TANIN" }, robots: { index: false } };

/** AccountGate selects authenticated or browser-only mode from the deployment configuration. */
export default function LocalLayout({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceProvider kind="local">
      <AppShell>{children}</AppShell>
    </WorkspaceProvider>
  );
}
