import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Access } from "./sharing";
import type { AdapterResponse, WorkspaceAdapter, WorkspaceChange } from "../adapter";
import type { CollectionKey, CollectionRecord } from "@/core/domain/types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const LIVE_MODE_CONFIGURED = Boolean(url && key);
let client: SupabaseClient | undefined;
function browserDb() {
  if (!url || !key) throw Error("Missing public Supabase configuration.");
  return client ??= createClient(url, key, {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
}

export async function requestLive<T>(actor: Access | undefined, op: string, args: unknown[] = []): AdapterResponse<T> {
  if (!LIVE_MODE_CONFIGURED) return {ok:false,error:{code:"LIVE_UNAVAILABLE",message:"Live mode is not configured."}};
  try {
    const response = await fetch("/api/share",{
      method:"POST", headers:{"Content-Type":"application/json"}, credentials:"omit",
      body:JSON.stringify({space:actor?.space,key:actor?.key,op,args}), signal:AbortSignal.timeout(20000),
    });
    return await response.json();
  } catch {
    return {ok:false,error:{code:"STORAGE",message:"Could not reach the workspace. Check the connection."}};
  }
}

export function createLiveAdapter(actor?: Access): WorkspaceAdapter {
  const listeners = new Set<(change:WorkspaceChange)=>void>();
  const notify = () => listeners.forEach(listener => listener({type:"updated"}));
  let broadcast = () => {};
  const call = async <T>(op:string,args:unknown[]): AdapterResponse<T> => {
    const result = await requestLive<T>(actor,op,args);
    if (result.ok) broadcast();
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
      // Send invalidations only. Every read still requires the private browser key.
      const channel = db.channel("share-"+actor.space).on("broadcast", {event:"refresh"}, notify)
        .subscribe(status=>{if(status==="SUBSCRIBED") { notify(); broadcast(); }});
      broadcast = () => { void channel.send({type:"broadcast",event:"refresh",payload:{}}).catch(()=>{}); };
      const timer = window.setInterval(()=>{if(!document.hidden) notify()},15000);
      return ()=>{listeners.delete(listener); window.clearInterval(timer); void db.removeChannel(channel)};
    },
  };
  return adapter;
}
