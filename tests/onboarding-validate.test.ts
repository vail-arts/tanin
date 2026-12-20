import { describe, expect, it } from "vitest";
import { checkEntry, checkExamDate, checkName, checkSection, stepErrors } from "@/features/onboarding/validate";

const base = { displayName: "Riya", timeZone: "Asia/Kolkata", subjects: ["Physics"], chapters: [], skills: [], interests: [], freeTime: [], commitments: [], exams: [] };

describe("onboarding validation", () => {
  it("checks names without changing them", () => {
    expect(checkName("")).toMatch(/Add your name/);
    expect(checkName("   ")).toMatch(/Add your name/);
    expect(checkName("R")).toMatch(/at least 2/);
    expect(checkName("x".repeat(41))).toMatch(/40 characters/);
    expect(checkName("Riya123")).toMatch(/letters/);
    expect(checkName("<script>")).toMatch(/letters/);
    expect(checkName("Anne-Marie O'Neil")).toBeNull();
    expect(checkName("आरव")).toBeNull();
    expect(checkName("idiot")).toMatch(/different name/);
  });
  it("rejects empty, long, duplicate and symbol-only entries", () => {
    expect(checkEntry("", [], "subject")).toMatch(/Type a subject/);
    expect(checkEntry("physics", ["Physics"], "subject")).toMatch(/already/);
    expect(checkEntry("y".repeat(41), [], "skill", 40)).toMatch(/40 characters/);
    expect(checkEntry("!!!", [], "skill")).toMatch(/letter/);
    expect(checkEntry("Robotics", [], "interest")).toBeNull();
  });
  it("checks section format", () => {
    expect(checkSection("")).toBeNull();
    expect(checkSection("A")).toBeNull();
    expect(checkSection("A-2")).toBeNull();
    expect(checkSection("Section A long")).toMatch(/short/);
  });
  it("checks exam dates against today", () => {
    const today = "2026-12-19";
    expect(checkExamDate(undefined, today)).toBeNull();
    expect(checkExamDate("2026-12-18", today)).toMatch(/past/);
    expect(checkExamDate("2029-01-01", today)).toMatch(/two years/);
    expect(checkExamDate("2026-02-30", today)).toMatch(/real date/);
    expect(checkExamDate("2027-01-10", today)).toBeNull();
  });
  it("collects field errors per step", () => {
    expect(stepErrors(0, { ...base, displayName: "" }, "2026-12-19")).toHaveProperty("name");
    expect(stepErrors(1, { ...base, subjects: [] }, "2026-12-19")).toHaveProperty("subjects");
    const time = stepErrors(3, { ...base, freeTime: [{ weekdays: [], start: "18:00", end: "17:00" }] }, "2026-12-19");
    expect(time["free-0"]).toMatch(/after/);
    const ex = stepErrors(3, { ...base, freeTimeLater: true, exams: [{ subject: "Physics", title: "", date: "2027-01-02" }] }, "2026-12-19");
    expect(ex["exam-0"]).toMatch(/Name the exam/);
    expect(stepErrors(3, { ...base, freeTimeLater: true, commitments: [{ kind: "school", label: "School", weekdays: [1], start: "08:00", end: "14:00" }] }, "2026-12-19")).toEqual({});
  });
});
