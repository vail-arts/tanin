import { describe, expect, it } from "vitest";
import { canMessage, messagesIn } from "@/core/domain/collab";
import { RoutineSchema, WorkspaceSnapshotSchema } from "@/core/domain/schemas";
import type { PlanRequest, WorkspaceSnapshot } from "@/core/domain/types";
import { calculatePlan, evaluateAssignments } from "@/core/workload";
import { applyWhatIf } from "@/core/workload/app";
import { createDemoSeed, DEMO_IDS as ids } from "@/data/demo/seed";
import { createDemoAdapter } from "@/data/demo/adapter";
import { createMemoryStorage } from "@/data/demo/storage";
import { respondToInvitation, sendInvitation } from "@/data/demo/services";
import { createLocalWorkspace } from "@/data/local/seed";
import { checkEntry, stepErrors } from "@/features/onboarding/validate";
import { localInputToIso } from "@/features/ui/forms";
import { at, member, request, task } from "./helpers/workload";
import { synthesize } from "./helpers/synthetic";
import { DEFAULT_WIDGETS, moveWidget, orderedWidgets, resizeWidget, setWidgetHeight, toggleWidget } from "@/core/layout";

const now = () => new Date("2026-12-19T08:53:00Z");
const demo = () => createDemoSeed({now: now()});
const plan = (req: PlanRequest) => {
  const r = calculatePlan(req);
  if (!r.ok) throw Error(JSON.stringify(r.errors));
  return r.value;
};
const student = member("a", {art: 3}, [["09:00","11:00"]]);

describe.each([5,10,30,100])("MG4 team of %i", size => {
  const people = Array.from({length:size},(_,i)=>({...student,id:String(i)}));
  const tasks = people.map(m=>task("job"+m.id,60,"10:00"));
  const req = request(people,tasks);
  it("spreads concurrent identical jobs equally and deterministically",()=>{
    const p = plan(req);
    expect(new Set(p.assignments.map(a=>a.memberId)).size).toBe(size);
    expect(p.metrics.every(m=>m.assignedMinutes===60)).toBe(true);
    expect(plan(request([...people].reverse(), [...tasks].reverse()))).toEqual(p);
  });
  it("reports long, blocked and impossible work without inventing time",()=>{
    const unavailable = people.map(m=>({...m, availableWindows:[]}));
    expect(plan(request(unavailable,tasks)).unassigned).toHaveLength(size);
    expect(plan(request(people,[task("too-long",121,"12:00"),task("late",15,"09:14")])).unassigned).toHaveLength(2);
    const dishonest = people.map(m=>({...m,availableWindows:[...m.availableWindows,...m.availableWindows],
      blockedWindows:[{start:at("09:00"), end:at("10:00")}]}));
    const p = plan(request(dishonest,tasks));
    expect(p.metrics.every(m=>m.capacityMinutes===60)).toBe(true);
    expect(p.unassigned).toHaveLength(size);
  });
  it("rejects out-of-range skills, missing data, duplicates and invalid durations",()=>{
    for (const bad of [0,-1,1.5,NaN,Infinity,10081,undefined,"60"]) {
      expect(calculatePlan({...req,tasks:[{...tasks[0],durationMinutes:bad}]}).ok).toBe(false);
    }
    for (const bad of [member("bad",{art:6},[]),{...student,skills:undefined},people[0]]) {
      expect(calculatePlan({...req,members:[...people,bad]}).ok).toBe(false);
    }
  });
  it("retains overlapping locks, blocks apply and exposes conflicts",()=>{
    const lockedAssignment={memberId:"0",start:at("09:00"),end:at("10:00")};
    const p=plan(request(people,tasks.map((t,i)=>i<2?{...t,lockedAssignment}:t)));
    expect(p.canApply).toBe(false);
    expect(p.assignments.filter(a=>a.locked)).toHaveLength(2);
    expect(p.conflicts.some(c=>c.code==="LOCK_OVERLAP")).toBe(true);
  });
  it("independently audits every generated assignment",()=>{
    const r=synthesize({ members:size,tasks:2*size,days:5,seed:4700+size });
    const p=plan(r);
    expect(evaluateAssignments(r,p.assignments).violations).toEqual([]);
    expect(p.assignments.length+p.unassigned.length).toBe(r.tasks.length);
  });
});

describe("decision integrity",()=>{
  it("a missed open lock cannot unlock dependent work",()=>{
    const lock={memberId:"a",start:at("07:00"),end:at("08:00")};
    const r=request([student],[task("past",60,"11:00",{lockedAssignment:lock}),task("next",20,"11:00",{dependencyIds:["past"]})]);
    expect(plan(r)).toMatchObject({canApply:false,conflicts:[{code:"LOCK_MISSED_SLOT"}],unassigned:[{taskId:"next",reasonCodes:["BLOCKED_DEPENDENCY"]}]});
  });
  it("audits unknown tasks, duplicate allocations and changes to locks",()=>{
    const fixed={memberId:"a",start:at("09:00"),end:at("10:00")};
    const r=request([student],[task("job",60,"11:00",{lockedAssignment:fixed})]);
    const a={...fixed,memberId:"b",taskId:"job",locked:false,reasonCodes:[]};
    const audit=evaluateAssignments(r,[a,a,{...a,taskId:"other"}]);
    expect(audit.violations.map(v=>v.code)).toEqual(["DUPLICATE_ASSIGNMENT","UNKNOWN_TASK","LOCK_MISMATCH"]);
    expect(audit.assignments[0]?.memberId).toBe("a");
  });
  it("does not trust a nonexistent scenario member or normalize an invalid date",()=>{
    const r=request([student],[]);
    expect(applyWhatIf(r,{unavailableMemberIds:["missing"]}).ok).toBe(false);
    expect(applyWhatIf(r,{projectDueAt:"2026-02-30T12:00Z"}).ok).toBe(false);
  });
  it("documents trust limits with plausible but unverified claims",()=>{
    const job=task("art",60,"10:00",{skills:{art:5}});
    expect(plan(request([student],[job])).assignments).toHaveLength(0);
    const claim=member("a",{art:5},[["09:00","10:00"]]);
    expect(plan(request([claim],[job])).assignments).toHaveLength(1);
    expect(plan(request([{...claim,availableWindows:[]}],[job])).assignments).toHaveLength(0);
  });
  it("invalidates another team's preview after editing a shared student's duration",async()=>{
    const a=createDemoAdapter({now});
    await a.load();
    expect((await a.update("tasks",ids.taskData,{durationMinutes:45})).ok).toBe(true);
    expect(await a.applyPlan(ids.impossibleTeam,1,{acknowledgeUnassigned:true})).toMatchObject({ok:false,error:{code:"STALE_REVISION"}});
  });
  it("refuses an older tab's plan and simultaneous stale assignment edits",async()=>{
    const storage=createMemoryStorage();
    const a=createDemoAdapter({now,storage}), b=createDemoAdapter({now,storage});
    await a.load(); await b.load();
    const slot={memberId:ids.aarav,start:at("19:00",20),end:at("20:00",20),locked:false};
    const writes=await Promise.all([a.setAssignment(ids.taskData,slot,1),a.setAssignment(ids.taskResearch,slot,1)]);
    expect(writes.map(w=>w.ok)).toEqual([true,false]);
    expect(await b.applyPlan(ids.physicsTeam,1,{acknowledgeUnassigned:true})).toMatchObject({ok:false,error:{code:"STALE_REVISION"}});
  });
});

describe("browser workspace boundaries",()=>{
  it("same names, school and class fields confer no membership or invitation rights",()=>{
    const s=demo();
    const clone={...s.profiles.find(p=>p.id===s.currentUserId)!, id:"another"};
    const ws={...s,profiles:[...s.profiles,clone]};
    expect(canMessage(ws,clone.id)).toBe(false);
    expect(messagesIn({...ws,currentUserId:clone.id},"team",ids.physicsTeam)).toEqual([]);
    expect(sendInvitation(ws,{teamId:ids.physicsTeam,recipientId:clone.id,purpose:"Research"},+now()).ok).toBe(false);
  });
  it("requires the inviter to retain authority at acceptance and rejects conflicting classroom roles",()=>{
    const s=demo();
    const inv=s.invitations[0]!;
    const cut={...s,currentUserId:inv.recipientId,teamMembers:s.teamMembers.filter(m=>m.profileId!==inv.senderId)};
    expect(respondToInvitation(cut,inv.id,"accepted",+now())).toMatchObject({ok:false,error:{code:"FORBIDDEN"}});
    const m=s.classroomMembers[0]!;
    expect(WorkspaceSnapshotSchema.safeParse({...s,classroomMembers:[...s.classroomMembers,{...m,id:"second",role:"student"}]}).success).toBe(false);
  });
  it("guards settings, assignment and preview paths using the active member",async()=>{
    const a=createDemoAdapter({now});
    await a.load();
    expect((await a.updateSettings({currentUserId:ids.teacher} as never)).ok).toBe(false);
    for(const [memberId,start] of [[ids.kabir,at("17:00")],[ids.aarav,"bad"]] as const) {
      expect((await a.setAssignment(ids.taskData,{memberId,start,end:at("18:00"),locked:true},1)).ok).toBe(false);
    }
    await a.switchDemoUser(ids.kabir);
    expect((await a.previewPlan(ids.physicsTeam)).ok).toBe(false);
  });
  it("prevents new messages after shared membership ends",async()=>{
    const s=demo();
    const ws:WorkspaceSnapshot={...s,teamMembers:[],classroomMembers:[]};
    const a=createDemoAdapter({now,seed:()=>ws});
    await a.load();
    expect((await a.create("messages",{id:"msg-new",authorId:s.currentUserId,scope:"direct",scopeId:s.directThreads[0]!.id,body:"Hello",createdAt:now().toISOString()})).ok).toBe(false);
  });
});

describe("inputs and layout",()=>{
  const draft={displayName:"Maya",timeZone:"UTC",subjects:["कला","हिंदी"],skills:[],interests:[],chapters:[],exams:[],freeTime:[],commitments:[]};
  it("preserves different subject and skill names that share an ASCII slug",()=>{
    const ws=createLocalWorkspace({...draft,skills:draft.subjects.map(name=>({name,level:3}))},now());
    expect(WorkspaceSnapshotSchema.safeParse(ws).success).toBe(true);
    expect(ws.profiles[0]?.skills).toHaveLength(2);
  });
  it("rejects DST gaps, date rollover and duplicate days",()=>{
    expect(localInputToIso("2026-03-08T02:30","America/New_York")).toBeNull();
    expect(localInputToIso("2026-02-30T12:00","UTC")).toBeNull();
    expect(RoutineSchema.safeParse({id:"r",ownerId:"me",type:"free",weekdays:[1,1],start:"09:00",end:"10:00"}).success).toBe(false);
  });
  it("rejects copied times, stale exams and normalized duplicates",()=>{
    expect(checkEntry("  Art  CLUB ",["art club"],"interest")).toMatch(/already/);
    const block={weekdays:[1],start:"13:00",end:"14:00"};
    const errors=stepErrors(3,{...draft,freeTime:[block,block],exams:[{subject:"removed",title:"Test"}]},"2026-12-19");
    expect(errors).toHaveProperty("free-1");
    expect(errors).toHaveProperty("exam-0");
  });
  it("respects pin boundaries, moves to end, and ignores non-finite sizes",()=>{
    const list=toggleWidget(DEFAULT_WIDGETS,"w-notes","pinned");
    expect(orderedWidgets(moveWidget(list,"w-notes","end"))[0]?.widgetId).toBe("w-notes");
    expect(moveWidget(list,"w-today","end").at(-1)?.widgetId).toBe("w-today");
    expect(setWidgetHeight(list,"w-today",NaN)).toEqual(list);
    expect(resizeWidget(list,"w-today",Infinity)).toEqual(list);
  });
});
