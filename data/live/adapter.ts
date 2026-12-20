import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AdapterResponse, WorkspaceAdapter, WorkspaceChange } from "../adapter";
import type { CollectionKey, CollectionRecord } from "@/core/domain/types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const LIVE_MODE_CONFIGURED = Boolean(url || key);
let client: SupabaseClient | undefined;
export function browserDb() {
  if (!url || !key) throw Error("Missing public Supabase configuration.");
  return client ??= createClient(url, key);
}

export async function requestLive<T>(actor: string, op: string, args: unknown[] = []): AdapterResponse<T> {
  if (!LIVE_MODE_CONFIGURED) return {ok:false,error:{code:"LIVE_UNAVAILABLE",message:"Live mode is not configured."}};
  try {
    const {data:{session}} = await browserDb().auth.getSession();
    if (!session || session.user.id !== actor) return {ok:false,error:{code:"FORBIDDEN",message:"Sign in again."}};
    const response = await fetch("/api/workspace",{
      method:"POST", headers:{Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},
      body:JSON.stringify({actor,op,args}), signal:AbortSignal.timeout(20000),
    });
    return await response.json();
  } catch {
    return {ok:false,error:{code:"STORAGE",message:"Could not reach the workspace. Check the connection."}};
  }
}

export function createLiveAdapter(actor = ""): WorkspaceAdapter {
  const listeners = new Set<(change:WorkspaceChange)=>void>();
  const notify = () => listeners.forEach(listener => listener({type:"updated"}));
  const call = async <T>(op:string,args:unknown[]): AdapterResponse<T> => {
    const result = await requestLive<T>(actor,op,args);
    if (result.ok || result.error.code === "STALE_REVISION") notify();
    return result;
  };
  const forbidden = async () => ({ok:false,error:{code:"FORBIDDEN",message:"Demo only."}} as const);
  const adapter: WorkspaceAdapter = {
    mode:"live",
    reset:forbidden, switchDemoUser:forbidden,
    load:()=>requestLive(actor,"load"),
    async list<K extends CollectionKey>(collection:K):AdapterResponse<readonly CollectionRecord<K>[]> {
      const loaded = await adapter.load();
      if (!loaded.ok) return loaded;
      return {ok:true,value:loaded.value.snapshot[collection] as unknown as readonly CollectionRecord<K>[]};
    },
    async get(collection,id) {
      const list = await adapter.list(collection);
      if (!list.ok) return list;
      const value = list.value.find(r=>(r as {id:string}).id === id);
      return value ? {ok:true,value} : {ok:false,error:{code:"NOT_FOUND",message:"Record unavailable."}};
    },
    create:(...a)=>call("create",a),
    update:(...a)=>call("update",a),
    remove:(...a)=>call("remove",a),
    updateSettings:(...a)=>call("updateSettings",a),
    respondToInvitation:(...a)=>call("respondToInvitation",a),
    previewPlan:(...a)=>requestLive(actor,"previewPlan",a),
    applyPlan:(...a)=>call("applyPlan",a),
    setAssignment:(...a)=>call("setAssignment",a),
    sendInvitation:(...a)=>call("sendInvitation",a),
    cancelInvitation:(...a)=>call("cancelInvitation",a),
    createTeam:(...a)=>call("createTeam",a),
    submitAnnouncement:(...a)=>call("submitAnnouncement",a),
    reviewAnnouncement:(...a)=>call("reviewAnnouncement",a),
    processDue:()=>requestLive(actor,"processDue"),
    subscribe(listener) {
      if (!actor || !LIVE_MODE_CONFIGURED) return ()=>{};
      listeners.add(listener);
      const db = browserDb();
      const channel = db.channel("changes-"+actor).on("postgres_changes",{
        event:"*",schema:"public",table:"tanin_signals",filter:"user_id=eq."+actor,
      },notify).subscribe(status=>{if(status==="SUBSCRIBED") notify()});
      const timer = window.setInterval(()=>{if(!document.hidden) notify()},60000);
      return ()=>{listeners.delete(listener); window.clearInterval(timer); void db.removeChannel(channel)};
    },
  };
  return adapter;
}
