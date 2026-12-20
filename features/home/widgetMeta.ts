import type { WidgetType } from "@/core/domain/types";

export const WIDGET_TITLES: Record<WidgetType, string> = {
  today_plan: "Today",
  nearest_deadline: "Next deadline",
  team_workload: "Team workload",
  notes: "Notes",
  exam_countdown: "Exams",
  subject_progress: "Subject progress",
  timetable: "Timetable",
  calendar: "This month",
  timer: "Timer",
  opportunities: "Opportunities",
  quick_links: "Quick links",
};

export const WIDGET_BLURBS: Record<WidgetType, string> = {
  today_plan: "Tasks, classes and project work for today",
  nearest_deadline: "Countdown to what is due next",
  team_workload: "Who is carrying how much in a team",
  notes: "Quick notes that save as you type",
  exam_countdown: "Days left before each exam",
  subject_progress: "Chapters done per subject",
  timetable: "Your week of school and free time",
  calendar: "A small month view",
  timer: "Focus timer and stopwatch",
  opportunities: "Saved competitions and deadlines",
  quick_links: "Shortcuts to the places you use",
};
