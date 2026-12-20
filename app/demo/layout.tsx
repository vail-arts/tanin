import type { Metadata } from "next";
import { AppShell } from "@/features/workspace/AppShell";
import { WorkspaceProvider } from "@/features/workspace/WorkspaceProvider";

export const metadata: Metadata = { title: { default: "Demo", template: "%s · TANIN demo" }, robots: { index: false } };

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceProvider kind="demo">
      <AppShell>{children}</AppShell>
    </WorkspaceProvider>
  );
}
