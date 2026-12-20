import type { Metadata } from "next";
import { titleForSlug } from "@/features/workspace/routes-meta";
import { WorkspaceRouter } from "@/features/workspace/WorkspaceRouter";

type Props = { params: Promise<{ slug?: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: titleForSlug((await params).slug) };
}

export default async function LocalPage({ params }: Props) {
  return <WorkspaceRouter slug={(await params).slug ?? []} />;
}
