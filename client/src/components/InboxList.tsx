import { useRef, useEffect, useState } from "react";
import { type Message } from "@shared/schema";
import { Mail, MailOpen, RefreshCw } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { GhostLogo } from "./GhostLogo";

interface InboxListProps {
  messages: Message[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Unix timestamp ms of last poll */
  lastChecked?: number;
  /** Whether currently fetching */
  isFetching?: boolean;
  /** Manual refresh callback */
  onRefresh?: () => void;
}

function isLikelyOTP(code: string): boolean {
  // Reject all-same-digit codes like 000000, 111111
  if (/^(\d)\1+$/.test(code)) return false;
  // Reject sequential runs like 123456, 654321
  const digits = code.split("").map(Number);
  const diffs = digits.slice(1).map((d, i) => d - digits[i]);
  if (diffs.every((d) => d === 1) || diffs.every((d) => d === -1)) return false;
  // Reject years (1900–2099) — copyright footers, dates, etc.
  const num = parseInt(code, 10);
  if (code.length === 4 && num >= 1900 && num <= 2099) return false;
  return true;
}

function extractOTP(text: string): string | null {
  // Strip any residual HTML tags first
  const plain = text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

  // Labelled patterns — highest confidence, match 4–8 digit codes with a keyword nearby
  const labelledPatterns = [
    /(?:code|OTP|otp|verification|passcode|one.?time)[\s:=]+(\d{4,8})/i,
    /\b(\d{4,8})\s+(?:is your|as your)\s+(?:code|OTP|verification)/i,
  ];
  for (const pattern of labelledPatterns) {
    const match = plain.match(pattern);
    if (match && isLikelyOTP(match[1])) return match[1];
  }

  // Unlabelled digit blocks — only 6 or 8 digits (distinctive enough without a label)
  // 4-digit codes are too ambiguous (years, prices, etc.) without a label
  for (const pattern of [/\b(\d{6})\b/, /\b(\d{8})\b/]) {
    const match = plain.match(pattern);
    if (match && isLikelyOTP(match[1])) return match[1];
  }

  return null;
}

function getPreview(text: string, maxLen = 80): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > maxLen ? clean.slice(0, maxLen) + "…" : clean;
}

/** Format "last checked" time: "Checked X seconds ago" */
function useLastCheckedLabel(lastChecked?: number) {
  const [label, setLabel] = useState("");

  useEffect(() => {
    if (!lastChecked) return;

    function update() {
      const diffMs = Date.now() - (lastChecked ?? 0);
      const secs = Math.floor(diffMs / 1000);
      if (secs < 5) setLabel("just now");
      else if (secs < 60) setLabel(`${secs} seconds ago`);
      else setLabel(`${Math.floor(secs / 60)}m ago`);
    }

    update();
    const id = setInterval(update, 5000);
    return () => clearInterval(id);
  }, [lastChecked]);

  return label;
}

/** Animated empty state — ghostly envelope floats */
function EmptyInbox() {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
      {/* Floating ghost envelope */}
      <div className="relative mb-6">
        {/* Floating ghost icon */}
        <div
          style={{
            animation: "ghost-float 3s ease-in-out infinite",
            willChange: "transform",
          }}
          className="relative"
        >
          <div className="w-20 h-20 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center relative">
            <Mail
              className="w-9 h-9 text-primary"
              strokeWidth={1.75}
              style={{ animation: "live-pulse 3s ease-in-out infinite" }}
            />
          </div>
        </div>

        {/* Shadow below the icon box */}
        <div
          className="mx-auto mt-1 rounded-full bg-foreground/10"
          style={{
            width: 40,
            height: 6,
            animation: "shadow-pulse 3s ease-in-out infinite",
            willChange: "transform, opacity",
          }}
          aria-hidden="true"
        />
      </div>

      <p className="font-display text-xl font-semibold text-foreground mb-2">
        Waiting for mail…
      </p>
      <p className="text-sm text-muted-foreground font-body max-w-[300px] leading-relaxed">
        Emails appear here in seconds. Your inbox is live and listening.
      </p>

      {/* Status chips */}
      <div className="flex items-center gap-2 mt-5 flex-wrap justify-center">
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-body font-medium bg-primary/5 border border-primary/20 text-foreground/80">
          <span className="w-1.5 h-1.5 rounded-full bg-primary live-dot" />
          Secure Connection
        </span>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-body font-medium bg-primary/5 border border-primary/20 text-foreground/80">
          <span className="w-1.5 h-1.5 rounded-full bg-primary live-dot" />
          Encrypted in transit
        </span>
      </div>
    </div>
  );
}

/** Skeleton loader for a single email card */
export function EmailCardSkeleton() {
  return (
    <div className="px-5 py-4 animate-pulse">
      <div className="flex items-start gap-3.5">
        <div className="mt-1 w-4 h-4 rounded-md bg-secondary shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="flex justify-between gap-4">
            <div className="h-3.5 bg-secondary rounded w-28" />
            <div className="h-3 bg-secondary rounded w-12" />
          </div>
          <div className="h-3.5 bg-secondary rounded w-48" />
          <div className="h-3 bg-secondary rounded w-64" />
        </div>
      </div>
    </div>
  );
}

export function InboxList({
  messages,
  selectedId,
  onSelect,
  lastChecked,
  isFetching,
  onRefresh,
}: InboxListProps) {
  const checkedLabel = useLastCheckedLabel(lastChecked);
  const prevIdsRef = useRef<Set<string>>(new Set());
  const [newIds, setNewIds] = useState<Set<string>>(new Set());

  // Track newly arrived messages for slide-in animation
  useEffect(() => {
    const incoming = messages.filter((m) => !prevIdsRef.current.has(m.id));
    if (incoming.length > 0) {
      const ids = new Set(incoming.map((m) => m.id));
      setNewIds(ids);
      setTimeout(() => setNewIds(new Set()), 600);
    }
    prevIdsRef.current = new Set(messages.map((m) => m.id));
  }, [messages]);

  const empty = messages.length === 0;

  return (
    <div>
      {/* Live auto-refresh indicator */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-primary/15 bg-primary/5">
        <div className="flex items-center gap-1.5">
          <span
            className="w-1.5 h-1.5 rounded-full bg-primary live-dot"
            aria-hidden="true"
          />
          <span className="text-xs font-medium text-foreground/70 font-body">
            {isFetching ? "Checking for new mail…" : checkedLabel ? `Checked ${checkedLabel}` : "Auto-refreshing"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {messages.length > 0 && (
            <span className="text-xs bg-primary text-primary-foreground px-2.5 py-0.5 rounded-full font-body font-semibold tabular-nums">
              {messages.length}
            </span>
          )}
          <button
            onClick={onRefresh}
            disabled={isFetching}
            aria-label="Refresh inbox"
            data-testid="button-refresh-inbox"
            className="w-8 h-8 flex items-center justify-center rounded-lg border border-border bg-background text-primary hover:bg-primary/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <RefreshCw
              className={`w-4 h-4 ${isFetching ? "animate-spin" : ""}`}
              strokeWidth={1.8}
            />
          </button>
        </div>
      </div>

      {empty ? (
        <EmptyInbox />
      ) : (
        <div>
          {messages.map((msg) => {
            const otp = extractOTP(msg.subject + " " + msg.textBody);
            const isSelected = selectedId === msg.id;
            const isNew = newIds.has(msg.id);
            let timeAgo = "";
            try {
              timeAgo = formatDistanceToNow(new Date(msg.receivedAt), { addSuffix: true });
            } catch {
              timeAgo = "";
            }

            return (
              <button
                key={msg.id}
                onClick={() => onSelect(msg.id)}
                className={`
                  w-full text-left px-5 py-4 transition-colors border-l-4
                  border-b border-border/30 last:border-b-0
                  hover-elevate
                  ${isSelected ? "bg-primary/10 border-l-primary" : msg.isRead ? "border-l-transparent hover:bg-secondary/50" : "bg-primary/5 border-l-primary/60 hover:bg-primary/10"}
                  ${isNew ? "email-card-enter" : ""}
                `}
                data-testid={`button-message-${msg.id}`}
              >
                <div className="flex items-start gap-3.5">
                  {/* Read indicator */}
                  <div className="mt-0.5 shrink-0">
                    {msg.isRead ? (
                      <MailOpen className="w-4 h-4 text-muted-foreground" strokeWidth={1.5} />
                    ) : (
                      <div className="relative">
                        <Mail className="w-4 h-4 text-primary" strokeWidth={1.5} />
                        <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-primary" />
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    {/* Sender + time — one scan line */}
                    <div className="flex items-baseline justify-between gap-2 mb-0.5">
                      <span
                        className={`text-sm font-body truncate ${
                          msg.isRead ? "font-normal text-muted-foreground" : "font-semibold text-foreground"
                        }`}
                      >
                        {msg.fromName || msg.from}
                      </span>
                      <span className="text-[11px] text-muted-foreground shrink-0 tabular-nums font-body">
                        {timeAgo}
                      </span>
                    </div>

                    {/* Subject */}
                    <p
                      className={`text-sm font-body truncate mb-0.5 ${
                        msg.isRead ? "text-muted-foreground" : "text-foreground"
                      }`}
                    >
                      {msg.subject}
                    </p>

                    {/* Preview + OTP chip */}
                    <div className="flex items-center gap-2">
                      <p className="text-xs text-muted-foreground font-body truncate flex-1">
                        {getPreview(msg.textBody)}
                      </p>
                      {otp && (
                        <span
                          className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-md bg-primary/10 text-primary text-[11px] font-mono font-bold tracking-wider"
                          style={{ fontFamily: "'Geist Mono', monospace" }}
                        >
                          {otp}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
