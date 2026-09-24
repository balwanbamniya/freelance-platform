import { apiClient } from "../../lib/api-client";

export type DemoOverview = {
  workspace: { name: string; ownerName: string };
  client: { name: string; company: string | null };
  project: { name: string; description: string | null; status: string };
  proposal: {
    title: string;
    status: string;
    timeline: string;
    amountMinor: number;
    currency: string;
  };
  conversion: { completedAt: number };
  milestones: Array<{ title: string; status: string }>;
  files: Array<{ name: string; contentType: string; size: number }>;
  activity: Array<{ eventType: string; createdAt: number }>;
};

export async function getDemoOverview() {
  const response = await apiClient.api.demo.overview.$get();
  const body = (await response.json()) as DemoOverview & { error?: { message?: string } };
  if (!response.ok) throw new Error(body.error?.message ?? "Unable to load the synthetic demo.");
  return body;
}
