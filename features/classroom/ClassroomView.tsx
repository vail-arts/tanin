"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { formatDateTime, toMs } from "@/core/domain/time";
import type { Announcement, WorkspaceSnapshot } from "@/core/domain/types";
import type { WorkspaceAdapter } from "@/data/adapter";
import { requestLive } from "@/data/live/adapter";
import { Field, isoToLocalInput, localInputToIso, Modal, Select, TextArea, TextInput } from "@/features/ui/forms";
import { Icon } from "@/features/workspace/Icon";
import { buttonClass, Empty, Notice, PageHeader, Panel, Status } from "@/features/workspace/ui";
import { useMutation } from "@/features/workspace/useMutation";
import { WorkspaceGate } from "@/features/workspace/WorkspaceGate";
import { useMode, useRoute } from "@/features/workspace/WorkspaceProvider";

const KIND_LABEL = { exam: "Exam", project: "Project", hackathon: "Hackathon", practical: "Practical", general: "General" } as const;
type Kind = keyof typeof KIND_LABEL;
type Filter = "all" | "unconfirmed" | "confirmed";

export function ClassroomView({ classroomId }: { classroomId: string }) {
  const route = useRoute();
  return (
    <div className="px-4 py-6 md:px-8 md:py-8">
      <WorkspaceGate>
        {(ws, adapter) => {
          const classroom = ws.classrooms.find((c) => c.id === classroomId);
          const member = ws.classroomMembers.find((m) => m.classroomId === classroomId && m.profileId === ws.currentUserId);
          if (!classroom || !member) {
            return (
              <>
                <PageHeader title="Classroom not found" description="It may have been removed, or you have not joined it." />
                <Link href={route("home")} className="text-sm font-medium underline underline-offset-4">Back to your desk</Link>
              </>
            );
          }
          return <Classroom ws={ws} adapter={adapter} classroomId={classroomId} isTeacher={member.role === "teacher"} />;
        }}
      </WorkspaceGate>
    </div>
  );
}

function InviteStudent({actor}:{actor:string}) {
  const [id,setId] = useState("");
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("");
  return <form className="my-4 flex flex-wrap items-end gap-3" onSubmit={async e=>{
    e.preventDefault();
    setBusy(true);
    const res = await requestLive(actor,"inviteStudent",[id.trim()]);
    setBusy(false);
    if (res.ok) setId("");
    setNotice(res.ok ? "Invitation ready for 12 hours. Ask the student to check for it in TANIN." : res.error.message);
  }}>
    <Field label="Student account ID">{key=><TextInput id={key} required maxLength={36} value={id} onChange={e=>setId(e.target.value)}/>}</Field>
    <button disabled={busy} type="submit" className={buttonClass("secondary","sm")}>Invite student</button>
    {notice && <p role="status" className="w-full text-sm">{notice}</p>}
  </form>;
}

function Classroom({ ws, adapter, classroomId, isTeacher }: { ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; classroomId: string; isTeacher: boolean }) {
  const focus = useSearchParams()?.get("announcement") ?? null;
  const mode = useMode();
  const [filter, setFilter] = useState<Filter>("all");
  const [posting, setPosting] = useState(false);
  const [editing, setEditing] = useState<Announcement | null>(null);
  const { run, error, busy } = useMutation();
  const classroom = ws.classrooms.find((c) => c.id === classroomId)!;
  const tz = ws.timeZone;
  const nameOf = (id: string) => ws.profiles.find((p) => p.id === id)?.displayName ?? "Unknown";
  const teacher = ws.classroomMembers.find((m) => m.classroomId === classroomId && m.role === "teacher");
  const students = ws.classroomMembers.filter((m) => m.classroomId === classroomId && m.role === "student").length;
  const all = ws.announcements.filter((a) => a.classroomId === classroomId).sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
  const unconfirmed = all.filter((a) => a.verification === "student_submitted" && a.status !== "cancelled");
  const shown = all.filter((a) => (filter === "all" ? true : filter === "unconfirmed" ? unconfirmed.includes(a) : a.verification === "teacher_confirmed"));

  return (
    <>
      <PageHeader
        title={classroom.name}
        description={`${students} students${teacher ? `, teacher: ${nameOf(teacher.profileId)}` : ""}.${classroom.subjects.length ? " Subjects: "+classroom.subjects.join(", ")+ "." : ""}`}
        actions={
          <button type="button" className={buttonClass("primary", "sm")} onClick={() => setPosting(true)}>
            <Icon name="plus" className="size-4" /> Post
          </button>
        }
      />
      {isTeacher && mode === "live" && <InviteStudent actor={ws.currentUserId}/>}
      {isTeacher ? (
        <Notice>You are this classroom&apos;s teacher. Confirming a date updates every student&apos;s calendar and exam list.</Notice>
      ) : mode === "demo" && unconfirmed.length && teacher ? (
        <Notice>
          Students can post dates, but only the teacher can confirm them. In this demo, switch &ldquo;Viewing as&rdquo; to {nameOf(teacher.profileId)} to try it.
        </Notice>
      ) : null}
      {error ? <div className="mt-3"><Notice tone="risk">{error}</Notice></div> : null}

      <div className="mt-4">
        <Panel
          title="Announcements"
          action={
            <div role="group" aria-label="Filter announcements" className="flex flex-wrap gap-1">
              {(
                [
                  ["all", `All ${all.length}`],
                  ["unconfirmed", `Waiting ${unconfirmed.length}`],
                  ["confirmed", "Confirmed"],
                ] as const
              ).map(([k, label]) => (
                <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`min-h-8 rounded-xl border px-2.5 text-xs font-medium ${filter === k ? "border-ink bg-ink text-surface" : "border-line text-muted hover:text-ink"}`}>
                  {label}
                </button>
              ))}
            </div>
          }
        >
          {shown.length === 0 ? (
            <Empty>{filter === "unconfirmed" ? "Nothing is waiting for the teacher." : "No announcements yet."}</Empty>
          ) : (
            <ul className="divide-y divide-dashed divide-line">
              {shown.map((a) => (
                <li key={a.id} id={`announcement-${a.id}`} className={`py-3 first:pt-0 last:pb-0 ${focus === a.id ? "-mx-2 rounded-xl bg-canvas px-2 outline-2 outline-ink" : ""}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className={`text-sm font-semibold ${a.status === "cancelled" ? "line-through" : ""}`}>{a.title}</h3>
                        {a.verification === "teacher_confirmed" ? <Status tone="success" icon="check">Teacher confirmed</Status> : <Status tone="warning">Student submitted, not confirmed</Status>}
                        {a.status !== "active" ? <Status tone="risk">{a.status === "changed" ? "Changed" : "Cancelled"}</Status> : null}
                      </div>
                      <p className="mt-1 text-sm text-muted">
                        {KIND_LABEL[a.kind]}
                        {a.eventAt ? <>, <time dateTime={a.eventAt} className="font-mono text-xs">{formatDateTime(a.eventAt, tz)}</time></> : ", date not set"}. Posted by {nameOf(a.authorId)}.
                      </p>
                      {a.sourceNote ? <p className="mt-1 break-words text-sm">{a.sourceNote}</p> : null}
                      {a.sourceUrl ? (
                        <a href={a.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs underline underline-offset-4">
                          Source <Icon name="external" className="size-3" />
                        </a>
                      ) : null}
                    </div>
                    {isTeacher && a.status !== "cancelled" ? (
                      <div className="flex flex-wrap gap-1.5">
                        {a.verification === "student_submitted" ? (
                          <button type="button" className={buttonClass("primary", "sm")} disabled={busy} onClick={() => void run(() => adapter.reviewAnnouncement(a.id, { action: "confirm" }))}>
                            Confirm
                          </button>
                        ) : null}
                        <button type="button" className={buttonClass("secondary", "sm")} disabled={busy} onClick={() => setEditing(a)}>Correct</button>
                        <button type="button" className={buttonClass("destructive", "sm")} disabled={busy} onClick={() => void run(() => adapter.reviewAnnouncement(a.id, { action: "cancel" }))}>
                          Cancel it
                        </button>
                      </div>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <PostDialog open={posting} onClose={() => setPosting(false)} ws={ws} adapter={adapter} classroomId={classroomId} isTeacher={isTeacher} />
      {editing ? <CorrectDialog key={editing.id} announcement={editing} ws={ws} adapter={adapter} onClose={() => setEditing(null)} /> : null}
    </>
  );
}

function PostDialog({ open, onClose, ws, adapter, classroomId, isTeacher }: { open: boolean; onClose: () => void; ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; classroomId: string; isTeacher: boolean }) {
  const [kind, setKind] = useState<Kind>("exam");
  const [title, setTitle] = useState("");
  const [when, setWhen] = useState("");
  const [note, setNote] = useState("");
  const [url, setUrl] = useState("");
  const { run, error, setError, busy } = useMutation();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const eventAt = when ? localInputToIso(when, ws.timeZone) : null;
    if (when && !eventAt) return setError("That date is not valid.");
    if (url && !/^https:\/\//i.test(url.trim())) return setError("Source links must start with https://");
    const ok = await run(() =>
      adapter.submitAnnouncement({
        classroomId,
        kind,
        title: title.trim(),
        ...(eventAt ? { eventAt } : {}),
        ...(note.trim() ? { sourceNote: note.trim() } : {}),
        ...(url.trim() ? { sourceUrl: url.trim() } : {}),
      }),
    );
    if (ok) {
      setTitle("");
      setWhen("");
      setNote("");
      setUrl("");
      onClose();
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Post to the classroom"
      footer={
        <>
          <button type="button" className={buttonClass("secondary")} onClick={onClose}>Cancel</button>
          <button type="submit" form="post-ann" className={buttonClass("primary")} disabled={busy || !title.trim()}>Post</button>
        </>
      }
    >
      <form id="post-ann" onSubmit={(e) => void submit(e)} className="grid gap-4">
        <p className="text-sm text-muted">
          {isTeacher ? "Your posts are confirmed straight away." : "Your post shows as student submitted until the teacher confirms it. Classmates see it marked that way."}
        </p>
        <Field label="Type">
          {(id) => (
            <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
              {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Title">{(id) => <TextInput id={id} value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} required />}</Field>
        <Field label="Date and time" hint="Optional">{(id, d) => <TextInput id={id} aria-describedby={d} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />}</Field>
        <Field label="Where did you hear it?" hint="Optional, such as a notice board photo or a message from class">
          {(id, d) => <TextArea id={id} aria-describedby={d} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
        <Field label="Source link" hint="Optional, https only">{(id, d) => <TextInput id={id} aria-describedby={d} type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} />}</Field>
        {error ? <Notice tone="risk">{error}</Notice> : null}
      </form>
    </Modal>
  );
}

function CorrectDialog({ announcement, ws, adapter, onClose }: { announcement: Announcement; ws: WorkspaceSnapshot; adapter: WorkspaceAdapter; onClose: () => void }) {
  const [title, setTitle] = useState(announcement.title);
  const [when, setWhen] = useState(announcement.eventAt ? isoToLocalInput(announcement.eventAt, ws.timeZone) : "");
  const { run, error, setError, busy } = useMutation();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const eventAt = when ? localInputToIso(when, ws.timeZone) : null;
    if (when && !eventAt) return setError("That date is not valid.");
    const ok = await run(() =>
      adapter.reviewAnnouncement(announcement.id, {
        action: "change",
        ...(title.trim() !== announcement.title ? { title: title.trim() } : {}),
        ...(eventAt && eventAt !== announcement.eventAt ? { eventAt } : {}),
      }),
    );
    if (ok) onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Correct the announcement"
      footer={
        <>
          <button type="button" className={buttonClass("secondary")} onClick={onClose}>Cancel</button>
          <button type="submit" form="correct-ann" className={buttonClass("primary")} disabled={busy}>Save and notify the class</button>
        </>
      }
    >
      <form id="correct-ann" onSubmit={(e) => void submit(e)} className="grid gap-4">
        <Field label="Title">{(id) => <TextInput id={id} value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} required />}</Field>
        <Field label="Date and time">{(id) => <TextInput id={id} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />}</Field>
        <p className="text-sm text-muted">Linked exams, calendar entries and blocked time move with the new date. The class gets one notification.</p>
        {error ? <Notice tone="risk">{error}</Notice> : null}
      </form>
    </Modal>
  );
}
