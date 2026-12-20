import { describe, expect, it } from "vitest";
import { createDemoAdapter, DEMO_STORAGE_KEY } from "@/data/demo/adapter";
import { createMemoryStorage } from "@/data/demo/storage";
import { DEMO_IDS } from "@/data/demo/seed";

const NOW = new Date("2026-12-19T08:53:00.000Z");
const make = (storage = createMemoryStorage()) => ({ storage, adapter: createDemoAdapter({ storage, now: () => NOW }) });

describe("demo adapter", () => {
  it("seeds a fresh workspace on first load and says so", async () => {
    const { adapter } = make();
    const loaded = await adapter.load();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.value.notice).toBe("seeded");
      expect(loaded.value.snapshot.tasks.length).toBeGreaterThan(0);
    }
  });

  it("persists a validated edit across adapter instances that share storage", async () => {
    const { storage, adapter } = make();
    await adapter.load();
    const updated = await adapter.update("tasks", DEMO_IDS.taskSlides, { durationMinutes: 75 });
    expect(updated.ok).toBe(true);

    const second = createDemoAdapter({ storage, now: () => NOW });
    const loaded = await second.load();
    expect(loaded.ok && loaded.value.notice).toBe("restored");
    const task = await second.get("tasks", DEMO_IDS.taskSlides);
    expect(task.ok && task.value.durationMinutes).toBe(75);
  });

  it("rejects an invalid edit with validation errors and does not persist it", async () => {
    const { adapter } = make();
    await adapter.load();
    const bad = await adapter.update("tasks", DEMO_IDS.taskSlides, { durationMinutes: -5 });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.error.code).toBe("VALIDATION");
      expect(bad.error.details?.length).toBeGreaterThan(0);
    }
    const task = await adapter.get("tasks", DEMO_IDS.taskSlides);
    expect(task.ok && task.value.durationMinutes).toBe(60);
  });

  it("does not allow an update to change a record's id", async () => {
    const { adapter } = make();
    await adapter.load();
    const res = await adapter.update("tasks", DEMO_IDS.taskSlides, { id: "hijack" } as never);
    expect(res.ok).toBe(false);
  });

  it("rejects creating a record with a duplicate id", async () => {
    const { adapter } = make();
    await adapter.load();
    const existing = await adapter.get("notes", DEMO_IDS.noteFirst);
    expect(existing.ok).toBe(true);
    if (!existing.ok) return;
    const dup = await adapter.create("notes", existing.value);
    expect(!dup.ok && dup.error.code).toBe("DUPLICATE_ID");
  });

  it("returns NOT_FOUND for an unknown id", async () => {
    const { adapter } = make();
    await adapter.load();
    const res = await adapter.get("teams", "nope");
    expect(!res.ok && res.error.code).toBe("NOT_FOUND");
  });

  it("reseeds when stored data is corrupt or fails validation, and reports why", async () => {
    const storage = createMemoryStorage();
    storage.setItem(DEMO_STORAGE_KEY, "{not json");
    const corrupt = await createDemoAdapter({ storage, now: () => NOW }).load();
    expect(corrupt.ok && corrupt.value.notice).toBe("reseeded_invalid");

    storage.setItem(DEMO_STORAGE_KEY, JSON.stringify({ schemaVersion: 2, snapshot: { tasks: "oops" } }));
    const invalid = await createDemoAdapter({ storage, now: () => NOW }).load();
    expect(invalid.ok && invalid.value.notice).toBe("reseeded_invalid");
  });

  it("reseeds when the stored schema version is outdated", async () => {
    const storage = createMemoryStorage();
    storage.setItem(DEMO_STORAGE_KEY, JSON.stringify({ schemaVersion: 0, snapshot: {} }));
    const res = await createDemoAdapter({ storage, now: () => NOW }).load();
    expect(res.ok && res.value.notice).toBe("reseeded_version");
  });

  it("reset restores the seed and clears demo notifications", async () => {
    const { adapter } = make();
    await adapter.load();
    await adapter.update("tasks", DEMO_IDS.taskSlides, { durationMinutes: 75 });
    const reset = await adapter.reset();
    expect(reset.ok).toBe(true);
    const task = await adapter.get("tasks", DEMO_IDS.taskSlides);
    expect(task.ok && task.value.durationMinutes).toBe(60);
    const notes = await adapter.list("notifications");
    expect(notes.ok && notes.value.every((n) => n.readAt === undefined)).toBe(true);
  });

  it("notifies subscribers after a committed change, and stops after unsubscribe", async () => {
    const { adapter } = make();
    await adapter.load();
    const seen: string[] = [];
    const unsubscribe = adapter.subscribe((change) => seen.push(`${change.type}:${change.collection ?? ""}`));
    await adapter.update("tasks", DEMO_IDS.taskSlides, { durationMinutes: 70 });
    await adapter.update("tasks", DEMO_IDS.taskSlides, { durationMinutes: -1 }); // rejected, no event
    unsubscribe();
    await adapter.update("tasks", DEMO_IDS.taskSlides, { durationMinutes: 65 });
    expect(seen).toEqual(["updated:tasks"]);
  });

  it("falls back to memory when browser storage throws (private mode)", async () => {
    const throwing = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
      removeItem: () => undefined,
    };
    const adapter = createDemoAdapter({ storage: throwing, now: () => NOW });
    const res = await adapter.load();
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.persistence).toBe("memory");
  });

});
