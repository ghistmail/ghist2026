const denied = () => Response.json({error:"Inbox unavailable"}, {status:403});
const ttl = 86400000;
export const randomHex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2,"0")).join("");
export function inbox(env,address) {
  return env.PRIVATE_INBOX.get(env.PRIVATE_INBOX.idFromName(address));
}

// Internal only. The public Worker selects the operation, never the request body.
export class PrivateInbox {
  constructor(state) { this.db = state.storage; }
  async alarm() { await this.db.deleteAll(); }
  async fetch(request) {
    const {op,address,token,record,id} = await request.json();
    const digest = token && new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
    const db = this.db;
    const owner = await db.get("owner");
    const now = Date.now();
    if (op === "create") {
      if (owner) return denied();
      const expires = now + ttl;
      await Promise.all([db.setAlarm(expires), db.put("owner",{digest,expires})]);
      return Response.json({address,expiresAt:new Date(expires).toISOString(),recoveryToken:token});
    }
    if (!owner || now >= owner.expires) return denied();
    const expiresAt = new Date(owner.expires).toISOString();
    if (op === "deliver") {
      const mail = {...record,expiresAt};
      if (new TextEncoder().encode(JSON.stringify(mail)).length > 110000)
        return new Response(null,{status:413});
      await db.put("m:"+mail.id,mail);
      return Response.json({ok:true});
    }
    if (!digest || !crypto.subtle.timingSafeEqual(owner.digest,digest)) return denied();
    if (op === "restore") return Response.json({address,expiresAt});
    if (op === "delete") {
      await db.deleteAll();
      return Response.json({ok:true});
    }
    if (op === "list") {
      const rows = await db.list({prefix:"m:"});
      return Response.json({messages:Array.from(rows.values()).sort((a,b)=>b.receivedAt.localeCompare(a.receivedAt))});
    }
    if (op !== "read") return denied();
    const mail = await db.get("m:"+id);
    if (!mail) return new Response(null,{status:404});
    if (!mail.isRead) {
      mail.isRead = true;
      await db.put("m:"+id,mail);
    }
    return Response.json(mail);
  }
}
