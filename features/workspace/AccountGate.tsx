"use client";
import { useEffect, useState, type ReactNode } from "react";
import { browserDb, LIVE_MODE_CONFIGURED, requestLive } from "@/data/live/adapter";
import { buttonClass } from "./ui";

type Access = {joining:boolean;name:string;role:string};
export function AccountGate({children,onboarding=false}:{children:(actor:string)=>ReactNode;onboarding?:boolean}) {
  const [actor,setActor] = useState<string|null>(null);
  const [access,setAccess] = useState<Access>();
  const [accepted,setAccepted] = useState(false);
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  useEffect(()=>{
    if (!LIVE_MODE_CONFIGURED) return;
    try {
      const {data:{subscription}} = browserDb().auth.onAuthStateChange((_event,session)=>{
        const next = session?.user.id ?? "";
        if (next !== actor) {
          setAccess(undefined);
          setAccepted(false);
          setMessage("");
          setActor(next);
        }
      });
      return ()=>subscription.unsubscribe();
    } catch { setMessage("Check the public Supabase settings."); }
  },[actor]);
  useEffect(()=>{
    if (!actor) return;
    let active = true;
    void requestLive<Access>(actor,"status").then(r=>{
      if (!active) return;
      if (!r.ok) return setMessage(r.error.message);
      if (onboarding && !r.value.joining) return window.location.replace("/app");
      if (!onboarding && r.value.joining) return window.location.replace("/onboarding");
      setAccess(r.value);
    });
    return ()=>{active=false};
  },[actor,onboarding]);
  if (!LIVE_MODE_CONFIGURED) return children("");
  if (actor && access && (!access.joining || accepted)) return <section key={actor} className="contents">{children(actor)}</section>;
  return <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-5 p-6">
    <h1 className="text-2xl font-semibold">TANIN · Your workspace</h1>
    {actor === "" ? <form className="grid gap-4" onSubmit={async e=>{
      e.preventDefault();
      const fields = new FormData(e.currentTarget);
      const signup = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value")==="signup";
      const credentials = {email:String(fields.get("email")).trim(),password:String(fields.get("password"))};
      setBusy(true);
      try {
        const auth = browserDb().auth;
        const result = signup ? await auth.signUp(credentials) : await auth.signInWithPassword(credentials);
        setMessage(result.error?.message ?? (signup && !result.data.session ? "Check your email to confirm your account." : ""));
      } catch { setMessage("Could not reach sign-in."); } finally { setBusy(false); }
    }}>
      <label>Email<input className="block w-full rounded border p-2" type="email" name="email" required /></label>
      <label>Password<input className="block w-full rounded border p-2" type="password" name="password" required /></label>
      <button disabled={busy} className={buttonClass("primary")}>Sign in</button>
      <button disabled={busy} value="signup" className={buttonClass()}>Create account</button>
    </form> : actor ? <>
      <p className="break-all">Account ID · {actor}</p>
      {access?.joining && <>
        <p>Join {access.name} as {access.role}? Classmates can see your name and skills. Teammates can see project availability.</p>
        <button className={buttonClass("primary")} onClick={()=>setAccepted(true)}>Accept invitation and set up</button>
      </>}
      <SignOut/>
    </> : !message && <p>Opening your workspace…</p>}
    {message && <p role="status">{message}</p>}
    <a href="/demo" className="underline">Try demo without signing in</a>
  </main>;
}

export function SignOut() {
  return <button className={buttonClass()} onClick={async()=>{
    const {error} = await browserDb().auth.signOut({scope:"local"});
    if (!error) window.location.replace("/app");
    else window.alert("Could not sign out. Retry when connected.");
  }}>Sign out</button>;
}
