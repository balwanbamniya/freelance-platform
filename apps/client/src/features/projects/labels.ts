type Copy = { title: string; description: string };

export const projectStatusLabels: Record<string, string> = {
  DRAFT: "Getting ready",
  ACTIVE: "In progress",
  DELIVERED: "Delivered",
  COMPLETED: "Completed",
  ARCHIVED: "Archived",
};

export const milestoneStatusLabels: Record<string, string> = {
  PLANNED: "Planned",
  IN_PROGRESS: "In progress",
  READY_FOR_REVIEW: "Ready for review",
  CHANGES_REQUESTED: "Changes requested",
  APPROVED: "Approved",
};

const nextActionCopy: Record<string, Copy> = {
  // Client-facing
  AWAIT_PROJECT_ACTIVATION: {
    title: "Waiting for kickoff",
    description:
      "Your project is set up. The team will start it shortly — nothing is needed from you yet.",
  },
  REVIEW_MILESTONE: {
    title: "Your review is needed",
    description: "A milestone is ready. Open Milestones to approve it or request changes.",
  },
  AWAIT_OWNER: {
    title: "The team is working",
    description: "Work is underway. You'll get an email when a milestone is ready for review.",
  },
  REVIEW_DELIVERY: {
    title: "Final delivery is ready",
    description: "Everything has been delivered. Check the delivery link and project files.",
  },
  // Owner-facing
  ACTIVATE_PROJECT: {
    title: "Activate the project",
    description: "The client sees “Waiting for kickoff” until you activate it.",
  },
  ADD_MILESTONE: {
    title: "Add a milestone",
    description: "Plan the first delivery checkpoint so the client can follow progress.",
  },
  AWAIT_CLIENT_REVIEW: {
    title: "Waiting on client review",
    description: "A milestone is with the client for approval.",
  },
  ADVANCE_MILESTONE: {
    title: "Move a milestone forward",
    description: "Start the next milestone or mark one ready for review.",
  },
  DELIVER_PROJECT: {
    title: "Deliver the project",
    description: "Every milestone is approved. Add a delivery URL and deliver.",
  },
  COMPLETE_PROJECT: {
    title: "Complete the project",
    description: "The project is delivered. Mark it complete to close the engagement.",
  },
  NONE: {
    title: "All done",
    description: "This project is complete. Files and history stay available here.",
  },
};

export function nextActionCopyFor(action: string): Copy {
  return (
    nextActionCopy[action] ?? { title: action.replaceAll("_", " ").toLowerCase(), description: "" }
  );
}
