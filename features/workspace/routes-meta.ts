/** Page titles for the catch-all workspace routes (server-safe, no client imports). */
export function titleForSlug(slug: readonly string[] | undefined): string {
  const [a] = slug ?? [];
  switch (a) {
    case undefined:
      return "Home";
    case "planner":
      return "Planner";
    case "teams":
      return slug!.length > 1 ? "Team" : "Teams";
    case "classroom":
      return "Classroom";
    case "calendar":
      return "Calendar";
    case "people":
      return "People";
    case "messages":
      return "Messages";
    case "opportunities":
      return "Opportunities and tools";
    case "settings":
      return "Settings";
    case "notifications":
      return "Notifications";
    default:
      return "Not found";
  }
}
