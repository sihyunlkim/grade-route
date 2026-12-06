/**
 * Sends one message with the Gmail API (scope gmail.send: send only, cannot
 * read the mailbox).
 */
import { buildMime, toBase64Url } from "../notify";
import { DriveError, Fetch } from "./drive";

const SEND = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";

export class GmailClient {
  private fetchImpl: Fetch;

  constructor(
    private token: string,
    fetchImpl?: Fetch,
  ) {
    // Same reason as DriveClient: window.fetch must not be called as a method of another object.
    this.fetchImpl = fetchImpl ?? ((input, init) => fetch(input, init));
  }

  async send(m: { to: string; subject: string; body: string }): Promise<{ id: string }> {
    const res = await this.fetchImpl(SEND, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw: toBase64Url(buildMime(m)) }),
    });
    if (!res.ok) {
      let msg = `${res.status}`;
      try {
        msg = (await res.json()).error?.message ?? msg;
      } catch {}
      throw new DriveError(`Gmail send failed: ${msg}`, res.status);
    }
    return { id: (await res.json()).id };
  }
}
