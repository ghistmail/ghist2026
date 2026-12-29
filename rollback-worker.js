export { default } from "./inkpost-worker.js";
// Keep existing expiry alarms isolated until the last private inbox expires.
export class PrivateInbox {
  constructor(state) { this.storage = state.storage; }
  async alarm() { await this.storage.deleteAll(); }
  async fetch() { return new Response(null, {status:410}); }
}
